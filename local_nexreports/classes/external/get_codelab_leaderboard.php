<?php
// This file is part of Moodle - http://moodle.org/
/**
 * AJAX: NexCodeLab leaderboard report.
 *
 * @package    local_nexreports
 * @copyright  2026 Nex Academy
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

namespace local_nexreports\external;

defined('MOODLE_INTERNAL') || die();

use context_system;
use core_external\external_api;
use core_external\external_function_parameters;
use core_external\external_multiple_structure;
use core_external\external_single_structure;
use core_external\external_value;
use local_nexreports\local\access;
use local_nexreports\local\codelab_report;

/**
 * NexCodeLab tab — XP, missions completed, and challenge solves.
 */
class get_codelab_leaderboard extends external_api {

    public static function execute_parameters(): external_function_parameters {
        return new external_function_parameters([
            'cohortid' => new external_value(PARAM_INT, 'Cohort filter', VALUE_DEFAULT, 0),
            'search' => new external_value(PARAM_TEXT, 'Name/email search', VALUE_DEFAULT, ''),
            'limit' => new external_value(PARAM_INT, 'Max rows', VALUE_DEFAULT, 500),
            'institution' => new external_value(PARAM_TEXT, 'College filter', VALUE_DEFAULT, ''),
            'year' => new external_value(PARAM_TEXT, 'Year of passing', VALUE_DEFAULT, ''),
            'department' => new external_value(PARAM_TEXT, 'Department', VALUE_DEFAULT, ''),
            'metaonly' => new external_value(PARAM_BOOL, 'Return filter options only', VALUE_DEFAULT, false),
        ]);
    }

    public static function execute(
        int $cohortid = 0,
        string $search = '',
        int $limit = 500,
        string $institution = '',
        string $year = '',
        string $department = '',
        bool $metaonly = false
    ): array {
        $context = context_system::instance();
        self::validate_context($context);
        access::require_reports();
        access::require_capability('local/nexreports:viewsite', $context);

        $params = self::validate_parameters(self::execute_parameters(), [
            'cohortid' => $cohortid,
            'search' => $search,
            'limit' => $limit,
            'institution' => $institution,
            'year' => $year,
            'department' => $department,
            'metaonly' => $metaonly,
        ]);

        return codelab_report::leaderboard(
            (int) $params['cohortid'],
            (string) $params['search'],
            (int) $params['limit'],
            (string) $params['institution'],
            (string) $params['year'],
            (string) $params['department'],
            !empty($params['metaonly'])
        );
    }

    public static function execute_returns(): external_single_structure {
        $option = new external_single_structure([
            'id' => new external_value(PARAM_RAW, 'Id'),
            'name' => new external_value(PARAM_TEXT, 'Name'),
        ]);
        $row = new external_single_structure([
            'rank' => new external_value(PARAM_INT, 'Rank'),
            'userid' => new external_value(PARAM_INT, 'User id'),
            'firstname' => new external_value(PARAM_TEXT, 'First name'),
            'lastname' => new external_value(PARAM_TEXT, 'Last name'),
            'username' => new external_value(PARAM_TEXT, 'Username'),
            'fullname' => new external_value(PARAM_TEXT, 'Full name'),
            'email' => new external_value(PARAM_TEXT, 'Email'),
            'institution' => new external_value(PARAM_TEXT, 'College'),
            'yearofpassing' => new external_value(PARAM_TEXT, 'Year of passing'),
            'department' => new external_value(PARAM_TEXT, 'Department'),
            'url' => new external_value(PARAM_URL, 'Profile URL'),
            'codelabUrl' => new external_value(PARAM_URL, 'CodeLab leaderboard URL'),
            'lastaccess' => new external_value(PARAM_TEXT, 'Last access'),
            'xp' => new external_value(PARAM_INT, 'CodeLab XP'),
            'missionscompleted' => new external_value(PARAM_INT, 'Missions completed'),
            'missionsstarted' => new external_value(PARAM_INT, 'Missions started'),
            'missionrate' => new external_value(PARAM_INT, 'Mission completion percent'),
            'solved' => new external_value(PARAM_INT, 'Challenges solved'),
            'streak' => new external_value(PARAM_INT, 'Current streak'),
            'longest' => new external_value(PARAM_INT, 'Longest streak'),
            'attempts' => new external_value(PARAM_INT, 'Challenge submissions'),
            'lastactivity' => new external_value(PARAM_TEXT, 'Last CodeLab activity'),
        ]);
        return new external_single_structure([
            'generated' => new external_value(PARAM_INT, 'Generated'),
            'rows' => new external_multiple_structure($row),
            'summary' => new external_single_structure([
                'activelearners' => new external_value(PARAM_INT, 'Active learners'),
                'totalxp' => new external_value(PARAM_INT, 'Total XP'),
                'missionscompleted' => new external_value(PARAM_INT, 'Missions completed'),
                'missionsstarted' => new external_value(PARAM_INT, 'Missions started'),
                'missionrate' => new external_value(PARAM_INT, 'Mission completion percent'),
                'challengesolved' => new external_value(PARAM_INT, 'Challenges solved'),
                'avgstreak' => new external_value(PARAM_INT, 'Average active streak'),
                'totalsubmissions' => new external_value(PARAM_INT, 'Challenge submissions'),
                'publishedmissions' => new external_value(PARAM_INT, 'Published missions'),
            ]),
            'cohorts' => new external_multiple_structure(new external_single_structure([
                'id' => new external_value(PARAM_INT, 'Id'),
                'name' => new external_value(PARAM_TEXT, 'Name'),
            ])),
            'colleges' => new external_multiple_structure($option),
            'years' => new external_multiple_structure($option),
            'departments' => new external_multiple_structure($option),
            'selectedcohortid' => new external_value(PARAM_INT, 'Selected cohort'),
            'selectedinstitution' => new external_value(PARAM_TEXT, 'Selected college'),
            'selectedyear' => new external_value(PARAM_TEXT, 'Selected year'),
            'selecteddepartment' => new external_value(PARAM_TEXT, 'Selected department'),
            'showcollege' => new external_value(PARAM_INT, '1 when college filter is available'),
            'showdepartment' => new external_value(PARAM_INT, '1 when department filter is available'),
            'search' => new external_value(PARAM_TEXT, 'Search'),
            'total' => new external_value(PARAM_INT, 'Total matched'),
        ]);
    }
}
