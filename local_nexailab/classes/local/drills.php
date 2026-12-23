<?php
// This file is part of Moodle - http://moodle.org/
/**
 * Drill repository: lookup, attempts, progress and the capstone unlock gate.
 *
 * @package    local_nexailab
 * @copyright  2026 Nex Academy
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

namespace local_nexailab\local;

defined('MOODLE_INTERNAL') || die();

/**
 * Data access for drills and attempts.
 */
class drills {

    /** Max characters accepted for any submission. */
    public const MAX_SUBMISSION = 12000;

    /**
     * Configured pass mark (0-100).
     */
    public static function passmark(): int {
        $mark = (int) get_config('local_nexailab', 'passmark');
        return ($mark >= 1 && $mark <= 100) ? $mark : 70;
    }

    /**
     * Drills required before capstones unlock.
     */
    public static function required_drills(): int {
        $n = get_config('local_nexailab', 'requiredrills');
        return ($n === false || $n === '') ? 1 : max(0, (int) $n);
    }

    /**
     * All enabled drills in display order.
     *
     * @return \stdClass[]
     */
    public static function all_enabled(): array {
        global $DB;
        return array_values($DB->get_records('local_nexailab_drill', ['enabled' => 1], 'sortorder ASC, id ASC'));
    }

    /**
     * All drills including disabled ones (manage page).
     *
     * @return \stdClass[]
     */
    public static function all(): array {
        global $DB;
        return array_values($DB->get_records('local_nexailab_drill', null, 'sortorder ASC, id ASC'));
    }

    /**
     * Find an enabled drill by code.
     *
     * @param string $code
     */
    public static function get_by_code(string $code): ?\stdClass {
        global $DB;
        $rec = $DB->get_record('local_nexailab_drill', ['code' => $code, 'enabled' => 1]);
        return $rec ?: null;
    }

    /**
     * Decode the drill config.
     *
     * @param \stdClass $drill
     */
    public static function config(\stdClass $drill): array {
        $cfg = json_decode((string) $drill->configjson, true);
        return is_array($cfg) ? $cfg : [];
    }

    /**
     * Best score per drill id for a user.
     *
     * @param int $userid
     * @return array drillid => best score
     */
    public static function best_scores(int $userid): array {
        global $DB;
        $rows = $DB->get_records_sql(
            "SELECT drillid, MAX(score) AS best
               FROM {local_nexailab_attempt}
              WHERE userid = :u AND status = :s
           GROUP BY drillid",
            ['u' => $userid, 's' => 'graded']
        );
        $out = [];
        foreach ($rows as $row) {
            $out[(int) $row->drillid] = (int) $row->best;
        }
        return $out;
    }

    /**
     * Number of distinct drills the user has passed.
     *
     * @param int $userid
     */
    public static function passed_count(int $userid): int {
        $mark = self::passmark();
        $count = 0;
        foreach (self::best_scores($userid) as $best) {
            if ($best >= $mark) {
                $count++;
            }
        }
        return $count;
    }

    /**
     * Whether the user has unlocked the capstones.
     *
     * @param int $userid
     */
    public static function capstones_unlocked(int $userid): bool {
        return self::passed_count($userid) >= self::required_drills();
    }

    /**
     * Recent attempts for a user on one drill.
     *
     * @param int $userid
     * @param int $drillid
     * @param int $limit
     * @return \stdClass[]
     */
    public static function recent_attempts(int $userid, int $drillid, int $limit = 8): array {
        global $DB;
        return array_values($DB->get_records(
            'local_nexailab_attempt',
            ['userid' => $userid, 'drillid' => $drillid],
            'timecreated DESC, id DESC',
            'id, score, status, timecreated',
            0,
            $limit
        ));
    }

    /**
     * Number of attempts for a user on one drill.
     *
     * @param int $userid
     * @param int $drillid
     */
    public static function attempt_count(int $userid, int $drillid): int {
        global $DB;
        return $DB->count_records('local_nexailab_attempt', ['userid' => $userid, 'drillid' => $drillid]);
    }

    /**
     * Store a graded attempt.
     *
     * @param int $userid
     * @param int $drillid
     * @param string $submission
     * @param array $result
     * @param int $score
     * @return int attempt id
     */
    public static function save_attempt(int $userid, int $drillid, string $submission, array $result, int $score): int {
        global $DB;
        return (int) $DB->insert_record('local_nexailab_attempt', (object) [
            'userid' => $userid,
            'drillid' => $drillid,
            'submission' => $submission,
            'resultjson' => json_encode($result, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES),
            'score' => $score,
            'status' => 'graded',
            'timecreated' => time(),
        ]);
    }

    /**
     * The most recent submission text for a drill (to prefill the editor).
     *
     * @param int $userid
     * @param int $drillid
     */
    public static function last_submission(int $userid, int $drillid): string {
        global $DB;
        $rows = $DB->get_records(
            'local_nexailab_attempt',
            ['userid' => $userid, 'drillid' => $drillid],
            'timecreated DESC, id DESC',
            'id, submission',
            0,
            1
        );
        $row = reset($rows);
        return $row ? (string) $row->submission : '';
    }

    /**
     * Strip grading secrets from a case list for the browser.
     *
     * @param array $items cases or scenarios
     * @return array
     */
    public static function public_items(array $items): array {
        $out = [];
        foreach ($items as $item) {
            if (empty($item['visible'])) {
                continue;
            }
            $out[] = [
                'id' => (string) $item['id'],
                'name' => (string) $item['name'],
                'input' => (string) ($item['input'] ?? $item['user'] ?? ''),
            ];
        }
        return $out;
    }
}
