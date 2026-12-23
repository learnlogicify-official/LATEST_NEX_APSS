<?php
// This file is part of Moodle - http://moodle.org/
/**
 * Privacy provider for local_nexailab.
 *
 * @package    local_nexailab
 * @copyright  2026 Nex Academy
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

namespace local_nexailab\privacy;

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

    /** @var string[] Tables keyed by their user column. */
    private const TABLES = [
        'local_nexailab_attempt' => 'userid',
        'local_nexailab_project' => 'userid',
        'local_nexailab_usage' => 'userid',
    ];

    public static function get_metadata(collection $collection): collection {
        $collection->add_database_table('local_nexailab_attempt', [
            'userid' => 'privacy:metadata:attempt:userid',
            'submission' => 'privacy:metadata:attempt:submission',
            'score' => 'privacy:metadata:attempt:score',
        ], 'privacy:metadata:attempt');

        $collection->add_database_table('local_nexailab_project', [
            'userid' => 'privacy:metadata:project:userid',
            'promptlog' => 'privacy:metadata:project:promptlog',
            'unhappyjson' => 'privacy:metadata:project:unhappyjson',
            'readme' => 'privacy:metadata:project:readme',
            'score' => 'privacy:metadata:project:score',
            'feedback' => 'privacy:metadata:project:feedback',
        ], 'privacy:metadata:project');

        $collection->add_database_table('local_nexailab_usage', [
            'userid' => 'privacy:metadata:usage:userid',
            'calls' => 'privacy:metadata:usage:calls',
        ], 'privacy:metadata:usage');

        $collection->add_external_location_link('llm', [
            'submission' => 'privacy:metadata:llm:submission',
        ], 'privacy:metadata:llm');

        return $collection;
    }

    public static function get_contexts_for_userid(int $userid): contextlist {
        $contextlist = new contextlist();
        $sql = "SELECT ctx.id
                  FROM {context} ctx
                 WHERE ctx.contextlevel = :level
                   AND (
                        EXISTS (SELECT 1 FROM {local_nexailab_attempt} a WHERE a.userid = :u1)
                     OR EXISTS (SELECT 1 FROM {local_nexailab_project} p WHERE p.userid = :u2)
                     OR EXISTS (SELECT 1 FROM {local_nexailab_usage} x WHERE x.userid = :u3)
                   )";
        $contextlist->add_from_sql($sql, [
            'level' => CONTEXT_SYSTEM,
            'u1' => $userid,
            'u2' => $userid,
            'u3' => $userid,
        ]);
        return $contextlist;
    }

    public static function get_users_in_context(userlist $userlist) {
        if (!$userlist->get_context() instanceof \context_system) {
            return;
        }
        foreach (self::TABLES as $table => $column) {
            $userlist->add_from_sql($column, "SELECT {$column} FROM {{$table}}", []);
        }
    }

    public static function export_user_data(approved_contextlist $contextlist) {
        global $DB;

        if (!$contextlist->count()) {
            return;
        }
        $userid = $contextlist->get_user()->id;
        $context = \context_system::instance();

        writer::with_context($context)->export_data(
            [get_string('pluginname', 'local_nexailab')],
            (object) [
                'attempts' => array_values($DB->get_records('local_nexailab_attempt', ['userid' => $userid])),
                'projects' => array_values($DB->get_records('local_nexailab_project', ['userid' => $userid])),
            ]
        );

        foreach ($DB->get_records('local_nexailab_project', ['userid' => $userid], '', 'id') as $project) {
            writer::with_context($context)->export_area_files(
                [get_string('pluginname', 'local_nexailab'), 'unhappyproof', $project->id],
                'local_nexailab',
                'unhappyproof',
                $project->id
            );
        }
    }

    public static function delete_data_for_all_users_in_context(\context $context) {
        global $DB;

        if (!$context instanceof \context_system) {
            return;
        }
        get_file_storage()->delete_area_files($context->id, 'local_nexailab', 'unhappyproof');
        foreach (array_keys(self::TABLES) as $table) {
            $DB->delete_records($table);
        }
    }

    public static function delete_data_for_user(approved_contextlist $contextlist) {
        global $DB;

        $userid = $contextlist->get_user()->id;
        self::delete_users([$userid]);
    }

    public static function delete_data_for_users(approved_userlist $userlist) {
        if (!$userlist->get_context() instanceof \context_system) {
            return;
        }
        self::delete_users($userlist->get_userids());
    }

    /**
     * Remove everything held for the given users.
     *
     * @param int[] $userids
     */
    private static function delete_users(array $userids): void {
        global $DB;

        if (!$userids) {
            return;
        }
        $context = \context_system::instance();
        $fs = get_file_storage();
        list($insql, $params) = $DB->get_in_or_equal($userids, SQL_PARAMS_NAMED);

        $projectids = $DB->get_fieldset_select('local_nexailab_project', 'id', "userid {$insql}", $params);
        foreach ($projectids as $pid) {
            $fs->delete_area_files($context->id, 'local_nexailab', 'unhappyproof', $pid);
        }
        foreach (self::TABLES as $table => $column) {
            $DB->delete_records_select($table, "{$column} {$insql}", $params);
        }
    }
}
