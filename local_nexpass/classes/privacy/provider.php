<?php
// This file is part of Moodle - http://moodle.org/
/**
 * Privacy provider for local_nexpass.
 *
 * @package    local_nexpass
 * @copyright  2026 Nex Academy
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

namespace local_nexpass\privacy;

defined('MOODLE_INTERNAL') || die();

use core_privacy\local\metadata\collection;
use core_privacy\local\request\approved_contextlist;
use core_privacy\local\request\approved_userlist;
use core_privacy\local\request\contextlist;
use core_privacy\local\request\userlist;
use core_privacy\local\request\writer;

/**
 * Privacy API implementation.
 */
class provider implements
    \core_privacy\local\metadata\provider,
    \core_privacy\local\request\plugin\provider,
    \core_privacy\local\request\core_userlist_provider {

    public static function get_metadata(collection $collection): collection {
        $collection->add_database_table('local_nexpass_user', [
            'userid' => 'privacy:metadata:local_nexpass_user:userid',
        ], 'privacy:metadata:local_nexpass_user');

        $collection->add_database_table('local_nexpass_payment', [
            'userid' => 'privacy:metadata:local_nexpass_payment:userid',
        ], 'privacy:metadata:local_nexpass_payment');

        $collection->add_database_table('local_nexpass_pass', [
            'userid' => 'privacy:metadata:local_nexpass_pass:userid',
        ], 'privacy:metadata:local_nexpass_pass');

        $collection->add_database_table('local_nexpass_entitlement', [
            'userid' => 'privacy:metadata:local_nexpass_entitlement:userid',
        ], 'privacy:metadata:local_nexpass_entitlement');

        return $collection;
    }

    public static function get_contexts_for_userid(int $userid): contextlist {
        $contextlist = new contextlist();
        $sql = "SELECT ctx.id
                  FROM {context} ctx
                 WHERE ctx.contextlevel = :level
                   AND (
                        EXISTS (SELECT 1 FROM {local_nexpass_user} u WHERE u.userid = :u1)
                     OR EXISTS (SELECT 1 FROM {local_nexpass_payment} p WHERE p.userid = :u2)
                     OR EXISTS (SELECT 1 FROM {local_nexpass_pass} x WHERE x.userid = :u3)
                     OR EXISTS (SELECT 1 FROM {local_nexpass_entitlement} e WHERE e.userid = :u4)
                   )";
        $contextlist->add_from_sql($sql, [
            'level' => CONTEXT_SYSTEM,
            'u1' => $userid,
            'u2' => $userid,
            'u3' => $userid,
            'u4' => $userid,
        ]);
        return $contextlist;
    }

    public static function get_users_in_context(userlist $userlist) {
        $context = $userlist->get_context();
        if (!$context instanceof \context_system) {
            return;
        }
        $userlist->add_from_sql('userid', 'SELECT userid FROM {local_nexpass_user}', []);
        $userlist->add_from_sql('userid', 'SELECT userid FROM {local_nexpass_payment}', []);
        $userlist->add_from_sql('userid', 'SELECT userid FROM {local_nexpass_pass}', []);
        $userlist->add_from_sql('userid', 'SELECT userid FROM {local_nexpass_entitlement}', []);
    }

    public static function export_user_data(approved_contextlist $contextlist) {
        global $DB;

        if (!$contextlist->count()) {
            return;
        }
        $userid = $contextlist->get_user()->id;
        $context = \context_system::instance();

        $users = $DB->get_records('local_nexpass_user', ['userid' => $userid]);
        $payments = $DB->get_records('local_nexpass_payment', ['userid' => $userid]);
        $passes = $DB->get_records('local_nexpass_pass', ['userid' => $userid]);
        $ents = $DB->get_records('local_nexpass_entitlement', ['userid' => $userid]);
        $reminders = $DB->get_records('local_nexpass_reminder', ['userid' => $userid]);

        writer::with_context($context)->export_data(
            [get_string('pluginname', 'local_nexpass')],
            (object) [
                'user_flags' => array_values($users),
                'payments' => array_values($payments),
                'passes' => array_values($passes),
                'entitlements' => array_values($ents),
                'reminders' => array_values($reminders),
            ]
        );
    }

    public static function delete_data_for_all_users_in_context(\context $context) {
        global $DB;
        if (!$context instanceof \context_system) {
            return;
        }
        $DB->delete_records('local_nexpass_reminder');
        $DB->delete_records('local_nexpass_entitlement');
        $DB->delete_records('local_nexpass_pass');
        $DB->delete_records('local_nexpass_payment');
        $DB->delete_records('local_nexpass_user');
    }

    public static function delete_data_for_user(approved_contextlist $contextlist) {
        global $DB;
        $userid = $contextlist->get_user()->id;
        $DB->delete_records('local_nexpass_reminder', ['userid' => $userid]);
        $DB->delete_records('local_nexpass_entitlement', ['userid' => $userid]);
        $DB->delete_records('local_nexpass_pass', ['userid' => $userid]);
        $DB->delete_records('local_nexpass_payment', ['userid' => $userid]);
        $DB->delete_records('local_nexpass_user', ['userid' => $userid]);
    }

    public static function delete_data_for_users(approved_userlist $userlist) {
        global $DB;
        $context = $userlist->get_context();
        if (!$context instanceof \context_system) {
            return;
        }
        $userids = $userlist->get_userids();
        if (!$userids) {
            return;
        }
        list($insql, $params) = $DB->get_in_or_equal($userids, SQL_PARAMS_NAMED);
        $DB->delete_records_select('local_nexpass_reminder', "userid {$insql}", $params);
        $DB->delete_records_select('local_nexpass_entitlement', "userid {$insql}", $params);
        $DB->delete_records_select('local_nexpass_pass', "userid {$insql}", $params);
        $DB->delete_records_select('local_nexpass_payment', "userid {$insql}", $params);
        $DB->delete_records_select('local_nexpass_user', "userid {$insql}", $params);
    }
}
