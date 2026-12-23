<?php
// This file is part of Moodle - http://moodle.org/
/**
 * Web service definitions for local_nexcontest.
 *
 * @package   local_nexcontest
 * @copyright 2026 NexAcademy
 * @license   http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

defined('MOODLE_INTERNAL') || die();

$functions = [
    'local_nexcontest_list_contests' => [
        'classname' => 'local_nexcontest\\external\\list_contests',
        'methodname' => 'execute',
        'description' => 'List contests for lobby tabs',
        'type' => 'read',
        'ajax' => true,
        'loginrequired' => true,
    ],
    'local_nexcontest_get_contest' => [
        'classname' => 'local_nexcontest\\external\\get_contest',
        'methodname' => 'execute',
        'description' => 'Get contest workspace payload',
        'type' => 'read',
        'ajax' => true,
        'loginrequired' => true,
    ],
    'local_nexcontest_register' => [
        'classname' => 'local_nexcontest\\external\\register',
        'methodname' => 'execute',
        'description' => 'Register for a contest',
        'type' => 'write',
        'ajax' => true,
        'loginrequired' => true,
    ],
    'local_nexcontest_list_problems' => [
        'classname' => 'local_nexcontest\\external\\list_problems',
        'methodname' => 'execute',
        'description' => 'Paginated contest problem list',
        'type' => 'read',
        'ajax' => true,
        'loginrequired' => true,
    ],
    'local_nexcontest_get_problem' => [
        'classname' => 'local_nexcontest\\external\\get_problem',
        'methodname' => 'execute',
        'description' => 'Get contest problem IDE payload',
        'type' => 'read',
        'ajax' => true,
        'loginrequired' => true,
    ],
    'local_nexcontest_run_code' => [
        'classname' => 'local_nexcontest\\external\\run_code',
        'methodname' => 'execute',
        'description' => 'Run sample/custom tests in a contest',
        'type' => 'write',
        'ajax' => true,
        'loginrequired' => true,
    ],
    'local_nexcontest_submit_code' => [
        'classname' => 'local_nexcontest\\external\\submit_code',
        'methodname' => 'execute',
        'description' => 'Submit contest solution',
        'type' => 'write',
        'ajax' => true,
        'loginrequired' => true,
    ],
    'local_nexcontest_save_draft' => [
        'classname' => 'local_nexcontest\\external\\save_draft',
        'methodname' => 'execute',
        'description' => 'Save contest draft',
        'type' => 'write',
        'ajax' => true,
        'loginrequired' => true,
    ],
    'local_nexcontest_get_standings' => [
        'classname' => 'local_nexcontest\\external\\get_standings',
        'methodname' => 'execute',
        'description' => 'Contest standings',
        'type' => 'read',
        'ajax' => true,
        'loginrequired' => true,
    ],
    'local_nexcontest_search_practice_problems' => [
        'classname' => 'local_nexcontest\\external\\search_practice_problems',
        'methodname' => 'execute',
        'description' => 'Search NexPractice problems to attach to a contest',
        'type' => 'read',
        'ajax' => true,
        'loginrequired' => true,
    ],
    'local_nexcontest_scan_plagiarism' => [
        'classname' => 'local_nexcontest\\external\\scan_plagiarism',
        'methodname' => 'execute',
        'description' => 'Scan contest accepted submissions for plagiarism',
        'type' => 'write',
        'ajax' => true,
        'loginrequired' => true,
    ],
    'local_nexcontest_list_plagiarism' => [
        'classname' => 'local_nexcontest\\external\\list_plagiarism',
        'methodname' => 'execute',
        'description' => 'List plagiarism matches for a contest',
        'type' => 'read',
        'ajax' => true,
        'loginrequired' => true,
    ],
    'local_nexcontest_get_plagiarism_match' => [
        'classname' => 'local_nexcontest\\external\\get_plagiarism_match',
        'methodname' => 'execute',
        'description' => 'Get side-by-side plagiarism match detail',
        'type' => 'read',
        'ajax' => true,
        'loginrequired' => true,
    ],
    'local_nexcontest_plagiarism_action' => [
        'classname' => 'local_nexcontest\\external\\plagiarism_action',
        'methodname' => 'execute',
        'description' => 'Confirm, dismiss, void, DQ, or undo plagiarism actions',
        'type' => 'write',
        'ajax' => true,
        'loginrequired' => true,
    ],
];
