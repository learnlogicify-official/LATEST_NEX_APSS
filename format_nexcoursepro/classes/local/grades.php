<?php
// This file is part of Moodle - http://moodle.org/
/**
 * Course grade helpers — totals from visible activities only.
 *
 * @package   format_nexcoursepro
 * @copyright 2026 NexAcademy
 * @license   http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

namespace format_nexcoursepro\local;

defined('MOODLE_INTERNAL') || die();

/**
 * Visible-activity grade totals for NexCoursePro chrome / leaderboard.
 */
class grades {

    /**
     * Sum of marks (and optional user score) from visible, non-stealth mod grade items only.
     * Hidden / stealth activities are excluded even if they still count in the Moodle course total.
     *
     * @param int $courseid
     * @param int $userid 0 = max only (no obtained)
     * @return array{
     *   grademax: float,
     *   obtained: ?float,
     *   decimals: int,
     *   total: string,
     *   obtaineddisplay: string,
     *   percent: string
     * }|null
     */
    public static function visible_activities_parts(int $courseid, int $userid = 0): ?array {
        global $CFG;

        if ($courseid < 1) {
            return null;
        }

        try {
            require_once($CFG->libdir . '/gradelib.php');
            require_once($CFG->libdir . '/grade/constants.php');

            $modinfo = get_fast_modinfo($courseid);
            $items = \grade_item::fetch_all(['courseid' => $courseid]);
            if (empty($items)) {
                return null;
            }

            $grademax = 0.0;
            $obtained = 0.0;
            $hasobtained = false;
            $decimals = 2;
            $includedids = [];

            foreach ($items as $item) {
                if ((string) ($item->itemtype ?? '') !== 'mod') {
                    continue;
                }
                if ((int) ($item->gradetype ?? GRADE_TYPE_VALUE) !== GRADE_TYPE_VALUE) {
                    continue;
                }
                if (method_exists($item, 'is_hidden') && $item->is_hidden()) {
                    continue;
                }

                $modname = (string) ($item->itemmodule ?? '');
                $instance = (int) ($item->iteminstance ?? 0);
                if ($modname === '' || $instance < 1) {
                    continue;
                }
                if ($modname === 'label' || $modname === 'subsection') {
                    continue;
                }

                $cms = $modinfo->get_instances_of($modname);
                $cm = $cms[$instance] ?? null;
                if (!$cm || !self::cm_counts_toward_total($cm)) {
                    continue;
                }

                $max = (float) ($item->grademax ?? 0);
                if ($max <= 0) {
                    continue;
                }

                $grademax += $max;
                $includedids[] = (int) $item->id;

                if (method_exists($item, 'get_decimals')) {
                    $decimals = max($decimals, (int) $item->get_decimals());
                } else if (isset($item->decimals)) {
                    $decimals = max($decimals, (int) $item->decimals);
                }

                if ($userid > 0) {
                    $grade = \grade_grade::fetch([
                        'itemid' => (int) $item->id,
                        'userid' => $userid,
                    ]);
                    if ($grade && $grade->finalgrade !== null && $grade->finalgrade !== '') {
                        if (method_exists($grade, 'is_hidden') && $grade->is_hidden()) {
                            continue;
                        }
                        $obtained += (float) $grade->finalgrade;
                        $hasobtained = true;
                    }
                }
            }

            if ($grademax <= 0 || empty($includedids)) {
                return null;
            }

            $total = format_float($grademax, $decimals, true);
            if ($userid < 1 || !$hasobtained) {
                return [
                    'grademax' => $grademax,
                    'obtained' => null,
                    'decimals' => $decimals,
                    'total' => $total,
                    'obtaineddisplay' => '—',
                    'percent' => '—',
                ];
            }

            return [
                'grademax' => $grademax,
                'obtained' => $obtained,
                'decimals' => $decimals,
                'total' => $total,
                'obtaineddisplay' => format_float($obtained, $decimals, true),
                'percent' => (int) round(($obtained / $grademax) * 100) . '%',
            ];
        } catch (\Throwable $e) {
            return null;
        }
    }

    /**
     * Batch scores for many users from visible activities only.
     *
     * @param int $courseid
     * @param int[] $userids
     * @return array<int, float|null> userid => score (null if no grades yet)
     */
    public static function visible_activities_scores(int $courseid, array $userids): array {
        global $CFG, $DB;

        $out = [];
        foreach ($userids as $uid) {
            $out[(int) $uid] = null;
        }
        if ($courseid < 1 || empty($userids)) {
            return $out;
        }

        try {
            require_once($CFG->libdir . '/gradelib.php');
            require_once($CFG->libdir . '/grade/constants.php');

            $modinfo = get_fast_modinfo($courseid);
            $items = \grade_item::fetch_all(['courseid' => $courseid]);
            if (empty($items)) {
                return $out;
            }

            $itemids = [];
            foreach ($items as $item) {
                if ((string) ($item->itemtype ?? '') !== 'mod') {
                    continue;
                }
                if ((int) ($item->gradetype ?? GRADE_TYPE_VALUE) !== GRADE_TYPE_VALUE) {
                    continue;
                }
                if (method_exists($item, 'is_hidden') && $item->is_hidden()) {
                    continue;
                }
                $modname = (string) ($item->itemmodule ?? '');
                $instance = (int) ($item->iteminstance ?? 0);
                if ($modname === '' || $instance < 1 || $modname === 'label' || $modname === 'subsection') {
                    continue;
                }
                $cms = $modinfo->get_instances_of($modname);
                $cm = $cms[$instance] ?? null;
                if (!$cm || !self::cm_counts_toward_total($cm)) {
                    continue;
                }
                if ((float) ($item->grademax ?? 0) <= 0) {
                    continue;
                }
                $itemids[] = (int) $item->id;
            }
            if (empty($itemids)) {
                return $out;
            }

            list($isql, $iparams) = $DB->get_in_or_equal($itemids, SQL_PARAMS_NAMED, 'gi');
            list($usql, $uparams) = $DB->get_in_or_equal(array_map('intval', $userids), SQL_PARAMS_NAMED, 'u');
            $sql = "SELECT userid, SUM(finalgrade) AS score
                      FROM {grade_grades}
                     WHERE itemid $isql
                       AND userid $usql
                       AND finalgrade IS NOT NULL
                  GROUP BY userid";
            $rows = $DB->get_records_sql($sql, $iparams + $uparams);
            foreach ($rows as $row) {
                $uid = (int) $row->userid;
                if (array_key_exists($uid, $out) && $row->score !== null && $row->score !== '') {
                    $out[$uid] = (float) $row->score;
                }
            }
        } catch (\Throwable $e) {
            // Keep nulls.
        }

        return $out;
    }

    /**
     * Score for one user from visible activities only (for leaderboard / avatar unlock).
     *
     * @param int $courseid
     * @param int $userid
     * @return float|null
     */
    public static function visible_activities_score(int $courseid, int $userid): ?float {
        $parts = self::visible_activities_parts($courseid, $userid);
        if ($parts === null) {
            return null;
        }
        return $parts['obtained'];
    }

    /**
     * Max marks from visible activities only.
     *
     * @param int $courseid
     * @return float
     */
    public static function visible_activities_max(int $courseid): float {
        $parts = self::visible_activities_parts($courseid, 0);
        return $parts ? (float) $parts['grademax'] : 0.0;
    }

    /**
     * Whether a CM should contribute to the Pro visible grade total.
     *
     * @param \cm_info $cm
     * @return bool
     */
    private static function cm_counts_toward_total($cm): bool {
        if (!$cm) {
            return false;
        }
        if (!empty($cm->deletioninprogress)) {
            return false;
        }
        if (empty($cm->visible)) {
            return false;
        }
        if (method_exists($cm, 'is_stealth') && $cm->is_stealth()) {
            return false;
        }
        return true;
    }
}
