<?php
// This file is part of Moodle - http://moodle.org/
/**
 * Contest problem mapping and listing (supports large catalogs).
 *
 * @package   local_nexcontest
 * @copyright 2026 NexAcademy
 * @license   http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

namespace local_nexcontest\local;

defined('MOODLE_INTERNAL') || die();

/**
 * Problem helpers.
 */
class problems {

    /**
     * Contest points awarded for an accepted solve, by LearnLogic difficulty.
     *
     * @param string $difficulty easy|medium|hard|veryhard
     * @return int
     */
    public static function points_for_difficulty(string $difficulty): int {
        $key = strtolower(trim($difficulty));
        if ($key === 'very_hard') {
            $key = 'veryhard';
        }
        $defaults = [
            'easy' => 100,
            'medium' => 200,
            'hard' => 300,
            'veryhard' => 400,
        ];
        $cfgkey = 'points' . $key;
        $cfg = get_config('local_nexcontest', $cfgkey);
        if ($cfg !== false && $cfg !== '' && (int) $cfg > 0) {
            return (int) $cfg;
        }
        return $defaults[$key] ?? $defaults['medium'];
    }

    /**
     * @return bool
     */
    public static function learnlogic_available(): bool {
        global $CFG, $DB;
        if (!is_readable($CFG->dirroot . '/local/learnlogic/version.php')) {
            return false;
        }
        try {
            return $DB->get_manager()->table_exists('local_learnlogic_problem');
        } catch (\Throwable $e) {
            return false;
        }
    }

    /**
     * Paginated contest problem list with status filters.
     *
     * @param int $contestid
     * @param int $userid
     * @param array $opts stageid, status, search, page, perpage
     * @return array{items: array, total: int, page: int, perpage: int}
     */
    public static function list_problems(int $contestid, int $userid, array $opts = []): array {
        global $DB;

        $page = max(0, (int) ($opts['page'] ?? 0));
        $perpage = min(100, max(1, (int) ($opts['perpage'] ?? 40)));
        $stageid = (int) ($opts['stageid'] ?? 0);
        $status = (string) ($opts['status'] ?? 'any');
        $search = trim((string) ($opts['search'] ?? ''));
        $difficulty = strtolower(trim((string) ($opts['difficulty'] ?? '')));
        if ($difficulty === 'very_hard') {
            $difficulty = 'veryhard';
        }

        $contest = manager::require_contest($contestid);
        if (!manager::can_access_problems($contest)) {
            return [
                'items' => [],
                'total' => 0,
                'page' => $page,
                'perpage' => $perpage,
                'locked' => false,
                'blocked' => true,
                'phase' => manager::phase($contest),
                'stageid' => $stageid,
            ];
        }

        // Locked stage requests must not leak problem metadata (inspect / forced tab).
        $stagelocked = false;
        if ($stageid > 0 && !stages::stage_unlocked($contest, $stageid, $userid)) {
            return [
                'items' => [],
                'total' => 0,
                'page' => 0,
                'perpage' => $perpage,
                'locked' => true,
                'stageid' => $stageid,
            ];
        }

        $params = ['c' => $contestid];
        $wheres = ['cp.contestid = :c'];
        if ($stageid > 0) {
            $wheres[] = 'cp.stageid = :sid';
            $params['sid'] = $stageid;
        }
        if ($search !== '') {
            $wheres[] = '(cp.codeletter LIKE :q1 OR lp.name LIKE :q2 OR lp.slug LIKE :q3)';
            $params['q1'] = '%' . $DB->sql_like_escape($search) . '%';
            $params['q2'] = '%' . $DB->sql_like_escape($search) . '%';
            $params['q3'] = '%' . $DB->sql_like_escape($search) . '%';
        }
        if ($difficulty !== '' && in_array($difficulty, ['easy', 'medium', 'hard', 'veryhard'], true)) {
            $wheres[] = 'lp.difficulty = :diff';
            $params['diff'] = $difficulty;
        }

        $from = "{local_nexcontest_problem} cp
            LEFT JOIN {local_learnlogic_problem} lp ON lp.id = cp.problemid
            LEFT JOIN {local_nexcontest_stage} st ON st.id = cp.stageid";

        $where = implode(' AND ', $wheres);

        // Status filter needs per-user submission aggregates — load ids then filter in PHP for correctness at scale-ish MVP.
        $sql = "SELECT cp.*, lp.name AS problemname, lp.difficulty, lp.slug, lp.status AS pstatus,
                       st.stageno, st.name AS stagename
                  FROM {$from}
                 WHERE {$where}
              ORDER BY cp.sortorder ASC, cp.id ASC";
        $all = $DB->get_records_sql($sql, $params);

        $accepted = [];
        $attempted = [];
        if ($userid > 0 && $all) {
            $subs = $DB->get_records_sql(
                "SELECT problemid,
                        MAX(CASE WHEN status = 'ACCEPTED' AND (voided IS NULL OR voided = 0) THEN 1 ELSE 0 END) AS ac,
                        COUNT(1) AS attempts
                   FROM {local_nexcontest_submission}
                  WHERE contestid = ? AND userid = ?
               GROUP BY problemid",
                [$contestid, $userid]
            );
            foreach ($subs as $s) {
                $pid = (int) $s->problemid;
                $attempted[$pid] = true;
                if (!empty($s->ac)) {
                    $accepted[$pid] = true;
                }
            }
        }

        $items = [];
        foreach ($all as $row) {
            $pid = (int) $row->problemid;
            $ustatus = 'unsolved';
            if (!empty($accepted[$pid])) {
                $ustatus = 'accepted';
            } else if (!empty($attempted[$pid])) {
                $ustatus = 'attempted';
            }
            if ($status !== 'any' && $status !== $ustatus) {
                continue;
            }

            $unlocked = stages::problem_unlocked($contest, $row, $userid);
            // Never expose locked-stage problems in list payloads.
            if (!$unlocked) {
                continue;
            }

            $items[] = [
                'id' => (int) $row->id,
                'problemid' => $pid,
                'codeletter' => (string) $row->codeletter,
                'name' => (string) ($row->problemname ?? ''),
                'slug' => (string) ($row->slug ?? ''),
                'difficulty' => (string) ($row->difficulty ?? 'medium'),
                'stageid' => (int) $row->stageid,
                'stageno' => (int) ($row->stageno ?? 1),
                'stagename' => (string) ($row->stagename ?? ''),
                'sortorder' => (int) $row->sortorder,
                'ismandatory' => !empty($row->ismandatory),
                'points' => (int) $row->points,
                'status' => $ustatus,
                'unlocked' => true,
            ];
        }

        $total = count($items);
        $slice = array_slice($items, $page * $perpage, $perpage);

        return [
            'items' => array_values($slice),
            'total' => $total,
            'page' => $page,
            'perpage' => $perpage,
            'locked' => $stagelocked,
            'stageid' => $stageid,
        ];
    }

    /**
     * Attach problems to a contest. Supports bulk IDs.
     *
     * @param int $contestid
     * @param array $problemidlist
     * @param int $stageid
     * @param bool $replace
     * @return int number added
     */
    public static function attach_problems(int $contestid, array $problemidlist, int $stageid = 0, bool $replace = false): int {
        global $DB;

        if (!self::learnlogic_available()) {
            throw new \moodle_exception('nolearnlogic', 'local_nexcontest');
        }

        manager::require_contest($contestid);
        if ($stageid < 1) {
            $stageid = manager::ensure_default_stage($contestid);
        }

        if ($replace) {
            $DB->delete_records('local_nexcontest_problem', ['contestid' => $contestid]);
        }

        $existing = $DB->get_records_menu('local_nexcontest_problem', ['contestid' => $contestid], '', 'problemid, id');
        $maxorder = (int) $DB->get_field_sql(
            "SELECT COALESCE(MAX(sortorder), 0) FROM {local_nexcontest_problem} WHERE contestid = ?",
            [$contestid]
        );

        $added = 0;
        $letterindex = $maxorder;
        foreach ($problemidlist as $pid) {
            $pid = (int) $pid;
            if ($pid < 1 || isset($existing[$pid])) {
                continue;
            }
            $ready = $DB->record_exists('local_learnlogic_problem', ['id' => $pid, 'status' => 'ready']);
            if (!$ready) {
                continue;
            }
            $letterindex++;
            $code = self::code_letter($letterindex);
            $difficulty = (string) $DB->get_field('local_learnlogic_problem', 'difficulty', ['id' => $pid]);
            $DB->insert_record('local_nexcontest_problem', (object) [
                'contestid' => $contestid,
                'stageid' => $stageid,
                'problemid' => $pid,
                'codeletter' => $code,
                'sortorder' => $letterindex,
                'ismandatory' => 0,
                'points' => self::points_for_difficulty($difficulty ?: 'medium'),
            ]);
            $existing[$pid] = true;
            $added++;
        }
        return $added;
    }

    /**
     * A, B, … Z, AA, AB …
     *
     * @param int $n 1-based
     * @return string
     */
    public static function code_letter(int $n): string {
        $n = max(1, $n);
        $s = '';
        while ($n > 0) {
            $n--;
            $s = chr(65 + ($n % 26)) . $s;
            $n = intdiv($n, 26);
        }
        return $s;
    }

    /**
     * Export a NexPractice problem for the contest IDE (no editorial).
     *
     * @param int $problemid
     * @param int $userid
     * @return array|null
     */
    public static function export_problem(int $problemid, int $userid): ?array {
        if (!self::learnlogic_available()) {
            return null;
        }
        $data = \local_learnlogic\local\catalog::get_problem($problemid, $userid, true);
        if (!$data) {
            return null;
        }
        unset($data['hidden'], $data['editorial'], $data['solutions']);
        return $data;
    }

    /**
     * Require contest problem mapping and unlock.
     *
     * @param int $contestid
     * @param int $problemid
     * @param int $userid
     * @return \stdClass contest problem row
     */
    public static function require_contest_problem(int $contestid, int $problemid, int $userid): \stdClass {
        global $DB;
        $contest = manager::require_contest($contestid);
        manager::require_problem_access($contest);
        $row = $DB->get_record('local_nexcontest_problem', [
            'contestid' => $contestid,
            'problemid' => $problemid,
        ]);
        if (!$row) {
            throw new \moodle_exception('problemnotincontest', 'local_nexcontest');
        }
        if (!stages::problem_unlocked($contest, $row, $userid)) {
            throw new \moodle_exception('problemlocked', 'local_nexcontest');
        }
        return $row;
    }
}
