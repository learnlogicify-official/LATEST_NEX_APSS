<?php
// This file is part of Moodle - http://moodle.org/
/**
 * Editorial unlock + XP eligibility.
 *
 * @package    local_learnlogic
 * @copyright  2026 Nex Academy
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

namespace local_learnlogic\local;

defined('MOODLE_INTERNAL') || die();

/**
 * Locked editorial solutions until the learner unlocks (forgoes XP if unsolved).
 */
class editorial {

    /**
     * @return bool
     */
    public static function tables_exist(): bool {
        global $DB;
        return $DB->get_manager()->table_exists('local_learnlogic_editorial_unlock');
    }

    /**
     * @param int $problemid
     * @return bool
     */
    public static function has_content(int $problemid): bool {
        if ($problemid < 1 || !solutions::tables_exist()) {
            return false;
        }
        foreach (solutions::for_problem($problemid) as $sol) {
            if (trim((string) ($sol['code'] ?? '')) !== '' || trim((string) ($sol['explanation'] ?? '')) !== '') {
                return true;
            }
        }
        return false;
    }

    /**
     * @param int $userid
     * @param int $problemid
     * @return bool
     */
    public static function is_unlocked(int $userid, int $problemid): bool {
        global $DB;
        if ($userid < 1 || $problemid < 1 || !self::tables_exist()) {
            return false;
        }
        return $DB->record_exists('local_learnlogic_editorial_unlock', [
            'userid' => $userid,
            'problemid' => $problemid,
        ]);
    }

    /**
     * User already earned an ACCEPTED submission (may view editorial freely).
     *
     * @param int $userid
     * @param int $problemid
     * @return bool
     */
    public static function has_solved(int $userid, int $problemid): bool {
        global $DB;
        if ($userid < 1 || $problemid < 1) {
            return false;
        }
        return $DB->record_exists('local_learnlogic_submission', [
            'userid' => $userid,
            'problemid' => $problemid,
            'status' => 'ACCEPTED',
        ]);
    }

    /**
     * Whether the learner may see solution code/explanation.
     * Managers are not auto-unlocked — they use the same lock/unlock flow.
     *
     * @param int $userid
     * @param int $problemid
     * @param bool $canmanage Unused; kept for call-site compatibility.
     * @return bool
     */
    public static function can_view(int $userid, int $problemid, bool $canmanage = false): bool {
        unset($canmanage);
        if (self::has_solved($userid, $problemid)) {
            return true;
        }
        return self::is_unlocked($userid, $problemid);
    }

    /**
     * Unlocking before first ACCEPTED blocks XP for that problem permanently.
     * Compare unlock time to first accept — do not use has_solved() alone, because
     * award_accept() runs after the ACCEPTED row is already inserted.
     *
     * @param int $userid
     * @param int $problemid
     * @return bool
     */
    public static function xp_blocked(int $userid, int $problemid): bool {
        global $DB;

        if ($userid < 1 || $problemid < 1 || !self::tables_exist()) {
            return false;
        }
        $unlock = $DB->get_record('local_learnlogic_editorial_unlock', [
            'userid' => $userid,
            'problemid' => $problemid,
        ], 'id, timecreated', IGNORE_MISSING);
        if (!$unlock) {
            return false;
        }

        $firstaccept = $DB->get_field_sql(
            'SELECT MIN(timecreated) FROM {local_learnlogic_submission}
              WHERE userid = ? AND problemid = ? AND status = ?',
            [$userid, $problemid, 'ACCEPTED']
        );
        if ($firstaccept === false || $firstaccept === null || (int) $firstaccept < 1) {
            // Unlocked and not solved yet → XP will be blocked on first accept.
            return true;
        }
        // Blocked only when editorial was unlocked at or before the first ACCEPTED.
        return (int) $unlock->timecreated <= (int) $firstaccept;
    }

    /**
     * Record an unlock. Idempotent.
     *
     * @param int $userid
     * @param int $problemid
     * @return array{unlocked:bool,xpBlocked:bool,already:bool}
     */
    public static function unlock(int $userid, int $problemid): array {
        global $DB;

        if ($userid < 1 || $problemid < 1) {
            throw new \invalid_parameter_exception('Invalid unlock request');
        }
        if (!self::tables_exist()) {
            throw new \moodle_exception('errorloadingproblem', 'local_learnlogic');
        }
        if (!$DB->record_exists('local_learnlogic_problem', ['id' => $problemid])) {
            throw new \moodle_exception('errorloadingproblem', 'local_learnlogic');
        }
        if (!self::has_content($problemid)) {
            throw new \moodle_exception('nosolution', 'local_learnlogic');
        }

        $already = self::is_unlocked($userid, $problemid);
        if (!$already) {
            $DB->insert_record('local_learnlogic_editorial_unlock', (object) [
                'userid' => $userid,
                'problemid' => $problemid,
                'timecreated' => time(),
            ]);
        }

        return [
            'unlocked' => true,
            'xpBlocked' => self::xp_blocked($userid, $problemid),
            'already' => $already,
        ];
    }

    /**
     * Solutions for IDE when allowed; empty when locked.
     *
     * @param int $problemid
     * @param int $userid
     * @param bool $canmanage
     * @return array{available:bool,unlocked:bool,xpBlocked:bool,solved:bool,solutions:array}
     */
    public static function payload_for_user(int $problemid, int $userid, bool $canmanage = false): array {
        $available = self::has_content($problemid);
        $solved = self::has_solved($userid, $problemid);
        $unlocked = self::can_view($userid, $problemid, $canmanage);
        $xpblocked = self::xp_blocked($userid, $problemid);

        $solutions = [];
        if ($unlocked && $available) {
            foreach (solutions::for_problem($problemid) as $sol) {
                $solutions[] = [
                    'language' => (string) ($sol['language'] ?? ''),
                    'code' => (string) ($sol['code'] ?? ''),
                    'explanation' => self::format_html((string) ($sol['explanation'] ?? '')),
                ];
            }
        }

        return [
            'available' => $available,
            'unlocked' => $unlocked,
            'xpBlocked' => $xpblocked,
            'solved' => $solved,
            'solutions' => $solutions,
        ];
    }

    /**
     * @param string $text
     * @return string
     */
    private static function format_html(string $text): string {
        $text = trim($text);
        if ($text === '') {
            return '';
        }
        $format = preg_match('/<[a-z][\s\S]*>/i', $text) ? FORMAT_HTML : FORMAT_MOODLE;
        return format_text($text, $format, ['filter' => false, 'para' => false]);
    }
}
