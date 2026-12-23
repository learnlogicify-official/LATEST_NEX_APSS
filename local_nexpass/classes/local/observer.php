<?php
// This file is part of Moodle - http://moodle.org/
/**
 * Event observers for local_nexpass.
 *
 * @package    local_nexpass
 * @copyright  2026 Nex Academy
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

namespace local_nexpass\local;

defined('MOODLE_INTERNAL') || die();

/**
 * Mark new self-registered users as requiring a pass.
 */
class observer {

    /**
     * On user_created: gate only self-registration auth after cutoff.
     *
     * @param \core\event\user_created $event
     */
    public static function user_created(\core\event\user_created $event): void {
        global $CFG, $DB;

        if (get_config('local_nexpass', 'enablegate') !== '1') {
            return;
        }

        $userid = (int) $event->objectid;
        if ($userid <= 0) {
            return;
        }

        $user = $DB->get_record('user', ['id' => $userid], 'id, auth, timecreated, deleted', IGNORE_MISSING);
        if (!$user || !empty($user->deleted)) {
            return;
        }

        $registerauth = (string) ($CFG->registerauth ?? '');
        if ($registerauth === '') {
            return;
        }

        // Only accounts created via the configured self-registration auth plugin.
        if ((string) $user->auth !== $registerauth) {
            return;
        }

        $cutoff = (int) get_config('local_nexpass', 'cutofftime');
        if ($cutoff <= 0) {
            $cutoff = time();
            set_config('cutofftime', $cutoff, 'local_nexpass');
        }

        $created = (int) ($user->timecreated ?: time());
        if ($created < $cutoff) {
            return;
        }

        if ($DB->record_exists('local_nexpass_user', ['userid' => $userid])) {
            return;
        }

        $record = (object) [
            'userid' => $userid,
            'requires_pass' => 1,
            'timecreated' => time(),
        ];
        $DB->insert_record('local_nexpass_user', $record);
    }
}
