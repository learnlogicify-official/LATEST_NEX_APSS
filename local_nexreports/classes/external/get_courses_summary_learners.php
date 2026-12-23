<?php
// This file is part of Moodle - http://moodle.org/
/**
 * AJAX: learners in one All Courses Summary completion bucket.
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
use local_nexreports\local\courses_report;

/**
 * Learner list for completed / in-progress / not-started ACS popups.
 */
class get_courses_summary_learners extends external_api {

    public static function execute_parameters(): external_function_parameters {
        return new external_function_parameters([
            'courseid' => new external_value(PARAM_INT, 'Course id'),
            'status' => new external_value(PARAM_ALPHA, 'completed|inprogress|notstarted'),
            'enrolment' => new external_value(PARAM_TEXT, 'Enrolment period filter', VALUE_DEFAULT, 'all'),
            'exclude' => new external_value(PARAM_TEXT, 'Exclude flags CSV', VALUE_DEFAULT, ''),
            'limit' => new external_value(PARAM_INT, 'Max rows', VALUE_DEFAULT, 2000),
            'institution' => new external_value(PARAM_TEXT, 'College filter', VALUE_DEFAULT, ''),
            'year' => new external_value(PARAM_TEXT, 'Year of passing filter', VALUE_DEFAULT, ''),
            'department' => new external_value(PARAM_TEXT, 'Department filter', VALUE_DEFAULT, ''),
            'search' => new external_value(PARAM_TEXT, 'Search text', VALUE_DEFAULT, ''),
        ]);
    }

    public static function execute(
        int $courseid,
        string $status,
        string $enrolment = 'all',
        string $exclude = '',
        int $limit = 2000,
        string $institution = '',
        string $year = '',
        string $department = '',
        string $search = ''
    ): array {
        $context = context_system::instance();
        self::validate_context($context);
        access::require_reports();
        if (!access::has_capability('local/nexreports:viewsite', $context)
                && !access::has_capability('local/nexreports:viewcourse', $context)) {
            throw new \required_capability_exception($context, 'local/nexreports:viewcourse', 'nopermissions', '');
        }
        $params = self::validate_parameters(self::execute_parameters(), [
            'courseid' => $courseid,
            'status' => $status,
            'enrolment' => $enrolment,
            'exclude' => $exclude,
            'limit' => $limit,
            'institution' => $institution,
            'year' => $year,
            'department' => $department,
            'search' => $search,
        ]);
        return courses_report::summary_learners(
            (int) $params['courseid'],
            (string) $params['status'],
            (string) $params['enrolment'],
            (string) $params['exclude'],
            (int) $params['limit'],
            (string) $params['institution'],
            (string) $params['year'],
            (string) $params['department'],
            (string) $params['search']
        );
    }

    public static function execute_returns(): external_single_structure {
        $option = new external_single_structure([
            'id' => new external_value(PARAM_RAW, 'Option id'),
            'name' => new external_value(PARAM_RAW, 'Option label'),
        ]);
        $row = new external_single_structure([
            'userid' => new external_value(PARAM_INT, 'User id'),
            'username' => new external_value(PARAM_RAW, 'Register number'),
            'firstname' => new external_value(PARAM_RAW, 'First name'),
            'lastname' => new external_value(PARAM_RAW, 'Last name'),
            'fullname' => new external_value(PARAM_RAW, 'Full name'),
            'email' => new external_value(PARAM_RAW, 'Email'),
            'institution' => new external_value(PARAM_RAW, 'College'),
            'department' => new external_value(PARAM_RAW, 'Department'),
            'yearofpassing' => new external_value(PARAM_RAW, 'Year of passing'),
            'progress' => new external_value(PARAM_FLOAT, 'Progress %'),
            'timespent' => new external_value(PARAM_INT, 'Time spent seconds'),
            'completiontime' => new external_value(PARAM_INT, 'Completion unix time'),
        ]);
        return new external_single_structure([
            'courseid' => new external_value(PARAM_INT, 'Course id'),
            'coursename' => new external_value(PARAM_RAW, 'Course name'),
            'status' => new external_value(PARAM_ALPHA, 'Bucket key'),
            'statuslabel' => new external_value(PARAM_RAW, 'Bucket label'),
            'count' => new external_value(PARAM_INT, 'Learner count'),
            'rows' => new external_multiple_structure($row),
            'colleges' => new external_multiple_structure($option),
            'years' => new external_multiple_structure($option),
            'departments' => new external_multiple_structure($option),
            'selectedinstitution' => new external_value(PARAM_TEXT, 'Selected college'),
            'selectedyear' => new external_value(PARAM_TEXT, 'Selected year'),
            'selecteddepartment' => new external_value(PARAM_TEXT, 'Selected department'),
            'showcollege' => new external_value(PARAM_INT, 'Show college filter'),
            'showdepartment' => new external_value(PARAM_INT, 'Show department filter'),
            'search' => new external_value(PARAM_TEXT, 'Search text'),
        ]);
    }
}
