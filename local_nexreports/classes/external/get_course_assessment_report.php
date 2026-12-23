<?php
// This file is part of Moodle - http://moodle.org/
/**
 * AJAX: Assessment report (quiz section / question marks).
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
use local_nexreports\local\assessment_report;

/**
 * Assessment report webservice.
 */
class get_course_assessment_report extends external_api {

    public static function execute_parameters(): external_function_parameters {
        return new external_function_parameters([
            'courseid' => new external_value(PARAM_INT, 'Course id', VALUE_DEFAULT, 0),
            'cmid' => new external_value(PARAM_INT, 'Quiz course module id', VALUE_DEFAULT, 0),
            'search' => new external_value(PARAM_TEXT, 'Learner search', VALUE_DEFAULT, ''),
            'limit' => new external_value(PARAM_INT, 'Max learner rows', VALUE_DEFAULT, 500),
            'year' => new external_value(PARAM_TEXT, 'Year of passing', VALUE_DEFAULT, ''),
            'department' => new external_value(PARAM_TEXT, 'Department', VALUE_DEFAULT, ''),
            'institution' => new external_value(PARAM_TEXT, 'College / institution', VALUE_DEFAULT, ''),
            'viewmode' => new external_value(PARAM_ALPHA, 'section or question', VALUE_DEFAULT, 'section'),
        ]);
    }

    public static function execute(
        int $courseid = 0,
        int $cmid = 0,
        string $search = '',
        int $limit = 500,
        string $year = '',
        string $department = '',
        string $institution = '',
        string $viewmode = 'section'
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
            'cmid' => $cmid,
            'search' => $search,
            'limit' => $limit,
            'year' => $year,
            'department' => $department,
            'institution' => $institution,
            'viewmode' => $viewmode,
        ]);
        return assessment_report::report(
            (int) $params['courseid'],
            (int) $params['cmid'],
            (string) $params['search'],
            (int) $params['limit'],
            (string) $params['year'],
            (string) $params['department'],
            (string) $params['institution'],
            (string) $params['viewmode']
        );
    }

    public static function execute_returns(): external_single_structure {
        $option = new external_single_structure([
            'id' => new external_value(PARAM_RAW, 'Id'),
            'name' => new external_value(PARAM_TEXT, 'Name'),
        ]);
        $kpi = new external_single_structure([
            'key' => new external_value(PARAM_ALPHANUMEXT, 'KPI key'),
            'label' => new external_value(PARAM_TEXT, 'Label'),
            'value' => new external_value(PARAM_TEXT, 'Value'),
        ]);
        $section = new external_single_structure([
            'key' => new external_value(PARAM_ALPHANUMEXT, 'Section key'),
            'name' => new external_value(PARAM_TEXT, 'Section name'),
            'firstslot' => new external_value(PARAM_INT, 'First slot', VALUE_OPTIONAL),
            'lastslot' => new external_value(PARAM_INT, 'Last slot', VALUE_OPTIONAL),
            'count' => new external_value(PARAM_INT, 'Question count'),
            'maxmark' => new external_value(PARAM_FLOAT, 'Max marks'),
        ]);
        $question = new external_single_structure([
            'key' => new external_value(PARAM_ALPHANUMEXT, 'Question key'),
            'slot' => new external_value(PARAM_INT, 'Quiz slot'),
            'name' => new external_value(PARAM_TEXT, 'Full label'),
            'shortname' => new external_value(PARAM_TEXT, 'Short label'),
            'sectionkey' => new external_value(PARAM_ALPHANUMEXT, 'Section key'),
            'sectionname' => new external_value(PARAM_TEXT, 'Section name'),
            'maxmark' => new external_value(PARAM_FLOAT, 'Max marks'),
        ]);
        $sectionavg = new external_single_structure([
            'key' => new external_value(PARAM_ALPHANUMEXT, 'Section key'),
            'name' => new external_value(PARAM_TEXT, 'Section name'),
            'maxmark' => new external_value(PARAM_TEXT, 'Max marks display'),
            'avgmark' => new external_value(PARAM_TEXT, 'Average marks display'),
            'avgpercent' => new external_value(PARAM_FLOAT, 'Average percent (-1 if none)'),
            'questioncount' => new external_value(PARAM_INT, 'Question count'),
        ]);
        $questionavg = new external_single_structure([
            'key' => new external_value(PARAM_ALPHANUMEXT, 'Question key'),
            'name' => new external_value(PARAM_TEXT, 'Question short name'),
            'sectionname' => new external_value(PARAM_TEXT, 'Section name'),
            'maxmark' => new external_value(PARAM_TEXT, 'Max marks display'),
            'avgmark' => new external_value(PARAM_TEXT, 'Average marks display'),
            'avgpercent' => new external_value(PARAM_FLOAT, 'Average percent (-1 if none)'),
            'questioncount' => new external_value(PARAM_INT, 'Always 1'),
        ]);
        $sectioncell = new external_single_structure([
            'key' => new external_value(PARAM_ALPHANUMEXT, 'Section key'),
            'label' => new external_value(PARAM_TEXT, 'Section label'),
            'slot' => new external_value(PARAM_INT, 'First slot in section', VALUE_DEFAULT, 0),
            'earned' => new external_value(PARAM_TEXT, 'Earned marks display'),
            'earnednum' => new external_value(PARAM_FLOAT, 'Earned marks (-1 if none)'),
            'maxmark' => new external_value(PARAM_TEXT, 'Max marks display'),
            'percent' => new external_value(PARAM_FLOAT, 'Percent (-1 if none)'),
            'reviewquestionurl' => new external_value(PARAM_RAW, 'Question review URL', VALUE_DEFAULT, ''),
        ]);
        $questioncell = new external_single_structure([
            'key' => new external_value(PARAM_ALPHANUMEXT, 'Question key'),
            'label' => new external_value(PARAM_TEXT, 'Question label'),
            'slot' => new external_value(PARAM_INT, 'Quiz slot', VALUE_DEFAULT, 0),
            'sectionkey' => new external_value(PARAM_ALPHANUMEXT, 'Section key'),
            'sectionname' => new external_value(PARAM_TEXT, 'Section name'),
            'earned' => new external_value(PARAM_TEXT, 'Earned marks display'),
            'earnednum' => new external_value(PARAM_FLOAT, 'Earned marks (-1 if none)'),
            'maxmark' => new external_value(PARAM_TEXT, 'Max marks display'),
            'percent' => new external_value(PARAM_FLOAT, 'Percent (-1 if none)'),
            'reviewquestionurl' => new external_value(PARAM_RAW, 'Question review URL', VALUE_DEFAULT, ''),
        ]);
        $learner = new external_single_structure([
            'rank' => new external_value(PARAM_INT, 'Rank'),
            'userid' => new external_value(PARAM_INT, 'User id'),
            'firstname' => new external_value(PARAM_TEXT, 'First name'),
            'lastname' => new external_value(PARAM_TEXT, 'Last name'),
            'fullname' => new external_value(PARAM_TEXT, 'Full name'),
            'username' => new external_value(PARAM_TEXT, 'Username'),
            'email' => new external_value(PARAM_TEXT, 'Email'),
            'institution' => new external_value(PARAM_TEXT, 'Institution'),
            'department' => new external_value(PARAM_TEXT, 'Department'),
            'yearofpassing' => new external_value(PARAM_TEXT, 'Year of passing'),
            'url' => new external_value(PARAM_URL, 'Profile URL'),
            'status' => new external_value(PARAM_TEXT, 'Attempt status'),
            'attemptid' => new external_value(PARAM_INT, 'Best finished attempt id', VALUE_DEFAULT, 0),
            'reviewurl' => new external_value(PARAM_RAW, 'Full attempt review URL', VALUE_DEFAULT, ''),
            'attempttime' => new external_value(PARAM_TEXT, 'Attempt finished'),
            'attempttimestamp' => new external_value(PARAM_INT, 'Attempt timestamp'),
            'grade' => new external_value(PARAM_TEXT, 'Grade display'),
            'gradenum' => new external_value(PARAM_FLOAT, 'Grade number (-1 if none)'),
            'percent' => new external_value(PARAM_TEXT, 'Percent display'),
            'percentnum' => new external_value(PARAM_FLOAT, 'Percent number (-1 if none)'),
            'passed' => new external_value(PARAM_INT, 'Passed flag'),
            'sections' => new external_multiple_structure($sectioncell),
            'questions' => new external_multiple_structure($questioncell, 'Question cells', VALUE_DEFAULT, []),
        ]);
        return new external_single_structure([
            'generated' => new external_value(PARAM_INT, 'Generated timestamp'),
            'rows' => new external_multiple_structure($learner),
            'sections' => new external_multiple_structure($section),
            'questions' => new external_multiple_structure($question, 'Question outline', VALUE_DEFAULT, []),
            'sectionavgs' => new external_multiple_structure($sectionavg, 'Section averages', VALUE_DEFAULT, []),
            'questionavgs' => new external_multiple_structure($questionavg, 'Question averages', VALUE_DEFAULT, []),
            'kpis' => new external_multiple_structure($kpi),
            'courses' => new external_multiple_structure($option),
            'quizzes' => new external_multiple_structure($option),
            'colleges' => new external_multiple_structure($option),
            'years' => new external_multiple_structure($option),
            'departments' => new external_multiple_structure($option),
            'selectedcourseid' => new external_value(PARAM_INT, 'Selected course'),
            'selectedcmid' => new external_value(PARAM_INT, 'Selected quiz cmid'),
            'selectedinstitution' => new external_value(PARAM_TEXT, 'Selected college'),
            'selectedyear' => new external_value(PARAM_TEXT, 'Selected year'),
            'selecteddepartment' => new external_value(PARAM_TEXT, 'Selected department'),
            'selectedviewmode' => new external_value(PARAM_ALPHA, 'Active view mode'),
            'showcollege' => new external_value(PARAM_INT, 'Show college filter'),
            'showdepartment' => new external_value(PARAM_INT, 'Show department filter', VALUE_DEFAULT, 1),
            'search' => new external_value(PARAM_TEXT, 'Search text'),
            'quizname' => new external_value(PARAM_TEXT, 'Quiz name'),
            'quizurl' => new external_value(PARAM_RAW, 'Quiz URL'),
            'grademax' => new external_value(PARAM_FLOAT, 'Grade max'),
            'gradepass' => new external_value(PARAM_FLOAT, 'Pass grade', VALUE_DEFAULT, 0),
        ]);
    }
}
