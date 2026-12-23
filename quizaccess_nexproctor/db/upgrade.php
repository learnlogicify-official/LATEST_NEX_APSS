<?php
// This file is part of Moodle - http://moodle.org/
/**
 * Capability upgrade for quizaccess_nexproctor.
 * @package quizaccess_nexproctor
 */

defined('MOODLE_INTERNAL') || die();

/**
 * @param int $oldversion
 * @return bool
 */
function xmldb_quizaccess_nexproctor_upgrade($oldversion) {
    global $DB;

    if ($oldversion < 2026080304) {
        // Revoke default ignoreproctoring from teacher/manager so admins are proctored.
        $cap = 'quizaccess/nexproctor:ignoreproctoring';
        $DB->delete_records('role_capabilities', ['capability' => $cap, 'permission' => CAP_ALLOW]);
        upgrade_plugin_savepoint(true, 2026080304, 'quizaccess', 'nexproctor');
    }

    return true;
}
