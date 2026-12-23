<?php
// This file is part of Moodle - http://moodle.org/
/**
 * Daily LLM call cap per learner.
 *
 * @package    local_nexailab
 * @copyright  2026 Nex Academy
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

namespace local_nexailab\local;

defined('MOODLE_INTERNAL') || die();

/**
 * Tracks and limits LLM calls per user per day.
 */
class usage {

    /**
     * Day key as an integer, e.g. 20261204.
     *
     * @param int|null $time
     */
    public static function day_key(?int $time = null): int {
        return (int) gmdate('Ymd', $time ?? time());
    }

    /**
     * Calls the user has made today.
     *
     * @param int $userid
     */
    public static function today(int $userid): int {
        global $DB;
        return (int) $DB->get_field('local_nexailab_usage', 'calls', [
            'userid' => $userid,
            'day' => self::day_key(),
        ]);
    }

    /**
     * The configured daily cap.
     */
    public static function cap(): int {
        $cap = (int) get_config('local_nexailab', 'dailycap');
        return $cap > 0 ? $cap : 120;
    }

    /**
     * Whether the user has room for $needed more calls today.
     *
     * @param int $userid
     * @param int $needed
     */
    public static function has_room(int $userid, int $needed = 1): bool {
        return self::today($userid) + $needed <= self::cap();
    }

    /**
     * Record calls that were made.
     *
     * @param int $userid
     * @param int $calls
     */
    public static function record(int $userid, int $calls = 1): void {
        global $DB;

        if ($calls < 1) {
            return;
        }
        $day = self::day_key();
        $row = $DB->get_record('local_nexailab_usage', ['userid' => $userid, 'day' => $day]);
        if ($row) {
            $row->calls = (int) $row->calls + $calls;
            $DB->update_record('local_nexailab_usage', $row);
            return;
        }
        try {
            $DB->insert_record('local_nexailab_usage', (object) [
                'userid' => $userid,
                'day' => $day,
                'calls' => $calls,
            ]);
        } catch (\dml_exception $e) {
            // Lost a race with a parallel request; add to the row that won.
            $DB->execute(
                'UPDATE {local_nexailab_usage} SET calls = calls + :c WHERE userid = :u AND day = :d',
                ['c' => $calls, 'u' => $userid, 'd' => $day]
            );
        }
    }

    /**
     * Total calls made by everyone today (for the manage page).
     */
    public static function total_today(): int {
        global $DB;
        return (int) $DB->get_field_sql(
            'SELECT COALESCE(SUM(calls), 0) FROM {local_nexailab_usage} WHERE day = :d',
            ['d' => self::day_key()]
        );
    }
}
