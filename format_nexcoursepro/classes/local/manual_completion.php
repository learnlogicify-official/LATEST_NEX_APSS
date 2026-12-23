<?php
// This file is part of Moodle - http://moodle.org/
/**
 * Apply manual activity completion for NexCoursePro (background-safe).
 *
 * @package   format_nexcoursepro
 * @copyright 2026 NexAcademy
 * @license   http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

namespace format_nexcoursepro\local;

defined('MOODLE_INTERNAL') || die();

use completion_info;
use context_module;

/**
 * Shared writer for manual completion updates.
 */
class manual_completion {

    /**
     * Stable key used to mark a shutdown worker as finished (adhoc no-op).
     *
     * @param int $cmid
     * @param int $userid
     * @param int $completed 1|0
     * @return string
     */
    public static function done_key(int $cmid, int $userid, int $completed): string {
        return 'nxpro_manual_complete_done_' . sha1($cmid . ':' . $userid . ':' . $completed);
    }

    /**
     * Latest requested completion intent for this user/cm (avoids toggle races).
     *
     * @param int $cmid
     * @param int $userid
     * @return string
     */
    public static function intent_key(int $cmid, int $userid): string {
        return 'nxpro_manual_complete_intent_' . $cmid . '_' . $userid;
    }

    /**
     * @param int $cmid
     * @param int $userid
     * @param int $completed 1|0
     * @return void
     */
    public static function set_intent(int $cmid, int $userid, int $completed): void {
        set_config(self::intent_key($cmid, $userid), (string) $completed . ':' . time(), 'format_nexcoursepro');
    }

    /**
     * @param int $cmid
     * @param int $userid
     * @param int $completed 1|0
     * @return bool
     */
    public static function intent_matches(int $cmid, int $userid, int $completed): bool {
        $raw = (string) get_config('format_nexcoursepro', self::intent_key($cmid, $userid));
        if ($raw === '') {
            return true;
        }
        $parts = explode(':', $raw, 2);
        return ((int) ($parts[0] ?? -1)) === $completed;
    }

    /**
     * Write manual completion for a course module.
     *
     * @param int $cmid
     * @param int $userid
     * @param bool $completed
     * @return void
     */
    public static function apply(int $cmid, int $userid, bool $completed): void {
        global $CFG;

        require_once($CFG->libdir . '/completionlib.php');

        $want = $completed ? 1 : 0;
        if (!self::intent_matches($cmid, $userid, $want)) {
            // A newer toggle superseded this job.
            return;
        }

        $cm = get_coursemodule_from_id(null, $cmid, 0, false, MUST_EXIST);
        $course = get_course((int) $cm->course);
        $completion = new completion_info($course);

        if (!$completion->is_enabled($cm)) {
            throw new \moodle_exception('completionnotenabled', 'completion');
        }
        if ((int) $cm->completion !== COMPLETION_TRACKING_MANUAL) {
            throw new \moodle_exception('completionnotmanual', 'format_nexcoursepro');
        }

        // Ensure module context still exists / user still has access path.
        context_module::instance((int) $cm->id);

        $state = $completed ? COMPLETION_COMPLETE : COMPLETION_INCOMPLETE;
        $completion->update_state($cm, $state, $userid);

        // Drop cached activity pane so the next open reflects the new badge.
        try {
            $cache = \cache::make('format_nexcoursepro', 'activitypane');
            $cache->delete((int) $course->id . '_' . $cmid . '_' . $userid);
        } catch (\Throwable $e) {
            // Cache is best-effort.
        }
    }
}
