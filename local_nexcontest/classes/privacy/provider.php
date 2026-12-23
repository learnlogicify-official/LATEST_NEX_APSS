<?php
// This file is part of Moodle - http://moodle.org/
/**
 * Privacy provider for local_nexcontest.
 *
 * @package   local_nexcontest
 * @copyright 2026 NexAcademy
 * @license   http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

namespace local_nexcontest\privacy;

defined('MOODLE_INTERNAL') || die();

use core_privacy\local\metadata\collection;
use core_privacy\local\request\approved_contextlist;
use core_privacy\local\request\approved_userlist;
use core_privacy\local\request\contextlist;
use core_privacy\local\request\userlist;
use core_privacy\local\request\writer;

/**
 * Privacy API.
 */
class provider implements
    \core_privacy\local\metadata\provider,
    \core_privacy\local\request\plugin\provider,
    \core_privacy\local\request\core_userlist_provider {

    public static function get_metadata(collection $collection): collection {
        $collection->add_database_table('local_nexcontest_entrant', [
            'userid' => 'privacy:metadata:userid',
            'timeregistered' => 'privacy:metadata:timecreated',
        ], 'privacy:metadata:entrant');
        $collection->add_database_table('local_nexcontest_submission', [
            'userid' => 'privacy:metadata:userid',
            'code' => 'privacy:metadata:code',
            'status' => 'privacy:metadata:status',
            'timecreated' => 'privacy:metadata:timecreated',
        ], 'privacy:metadata:submission');
        $collection->add_database_table('local_nexcontest_carduse', [
            'userid' => 'privacy:metadata:userid',
            'timecreated' => 'privacy:metadata:timecreated',
        ], 'privacy:metadata:carduse');
        $collection->add_database_table('local_nexcontest_draft', [
            'userid' => 'privacy:metadata:userid',
            'code' => 'privacy:metadata:code',
        ], 'privacy:metadata:draft');
        $collection->add_database_table('local_nexcontest_plagmatch', [
            'userida' => 'privacy:metadata:userid',
            'useridb' => 'privacy:metadata:userid',
            'timecreated' => 'privacy:metadata:timecreated',
        ], 'privacy:metadata:plagmatch');
        $collection->add_database_table('local_nexcontest_modlog', [
            'userid' => 'privacy:metadata:userid',
            'timecreated' => 'privacy:metadata:timecreated',
        ], 'privacy:metadata:modlog');
        return $collection;
    }

    public static function get_contexts_for_userid(int $userid): contextlist {
        $list = new contextlist();
        $list->add_system_context();
        return $list;
    }

    public static function get_users_in_context(userlist $userlist): void {
        if ($userlist->get_context()->contextlevel != CONTEXT_SYSTEM) {
            return;
        }
        $userlist->add_from_sql('userid', 'SELECT DISTINCT userid FROM {local_nexcontest_entrant}', []);
        $userlist->add_from_sql('userid', 'SELECT DISTINCT userid FROM {local_nexcontest_submission}', []);
        $userlist->add_from_sql('userid', 'SELECT DISTINCT userid FROM {local_nexcontest_carduse}', []);
        $userlist->add_from_sql('userid', 'SELECT DISTINCT userid FROM {local_nexcontest_draft}', []);
        $userlist->add_from_sql('userid', 'SELECT DISTINCT userida AS userid FROM {local_nexcontest_plagmatch}', []);
        $userlist->add_from_sql('userid', 'SELECT DISTINCT useridb AS userid FROM {local_nexcontest_plagmatch}', []);
        $userlist->add_from_sql('userid', 'SELECT DISTINCT userid FROM {local_nexcontest_modlog}', []);
    }

    public static function export_user_data(approved_contextlist $contextlist): void {
        global $DB;
        if (empty($contextlist->get_contexts())) {
            return;
        }
        $userid = (int) $contextlist->get_user()->id;
        $ctx = \context_system::instance();
        $subs = $DB->get_records('local_nexcontest_submission', ['userid' => $userid]);
        if ($subs) {
            writer::with_context($ctx)->export_data(
                [get_string('pluginname', 'local_nexcontest')],
                (object) ['submissions' => array_values($subs)]
            );
        }
    }

    public static function delete_data_for_all_users_in_context(\context $context): void {
        if ($context->contextlevel != CONTEXT_SYSTEM) {
            return;
        }
        global $DB;
        $DB->delete_records('local_nexcontest_submission');
        $DB->delete_records('local_nexcontest_carduse');
        $DB->delete_records('local_nexcontest_draft');
        $DB->delete_records('local_nexcontest_entrant');
        $DB->delete_records('local_nexcontest_plagmatch');
        $DB->delete_records('local_nexcontest_modlog');
    }

    public static function delete_data_for_user(approved_contextlist $contextlist): void {
        global $DB;
        $userid = (int) $contextlist->get_user()->id;
        $DB->delete_records('local_nexcontest_submission', ['userid' => $userid]);
        $DB->delete_records('local_nexcontest_carduse', ['userid' => $userid]);
        $DB->delete_records('local_nexcontest_draft', ['userid' => $userid]);
        $DB->delete_records('local_nexcontest_entrant', ['userid' => $userid]);
        $DB->delete_records_select(
            'local_nexcontest_plagmatch',
            'userida = ? OR useridb = ?',
            [$userid, $userid]
        );
        $DB->delete_records('local_nexcontest_modlog', ['userid' => $userid]);
    }

    public static function delete_data_for_users(approved_userlist $userlist): void {
        global $DB;
        $users = $userlist->get_userids();
        if (!$users) {
            return;
        }
        list($insql, $params) = $DB->get_in_or_equal($users);
        $DB->delete_records_select('local_nexcontest_submission', "userid {$insql}", $params);
        $DB->delete_records_select('local_nexcontest_carduse', "userid {$insql}", $params);
        $DB->delete_records_select('local_nexcontest_draft', "userid {$insql}", $params);
        $DB->delete_records_select('local_nexcontest_entrant', "userid {$insql}", $params);
        $DB->delete_records_select(
            'local_nexcontest_plagmatch',
            "userida {$insql} OR useridb {$insql}",
            array_merge($params, $params)
        );
        $DB->delete_records_select('local_nexcontest_modlog', "userid {$insql}", $params);
    }
}
