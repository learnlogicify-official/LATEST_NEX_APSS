<?php
// This file is part of Moodle - http://moodle.org/
/**
 * AJAX: Student projections report.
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
use local_nexreports\local\student_projections_report;

/**
 * Per-student timed quiz / course practice / portfolio projections.
 */
class get_student_projections extends external_api {

    public static function execute_parameters(): external_function_parameters {
        return new external_function_parameters([
            'userid' => new external_value(PARAM_INT, 'Learner user id', VALUE_DEFAULT, 0),
            'year' => new external_value(PARAM_TEXT, 'Year of passing', VALUE_DEFAULT, ''),
            'department' => new external_value(PARAM_TEXT, 'Department', VALUE_DEFAULT, ''),
            'learnersearch' => new external_value(PARAM_TEXT, 'Learner picker search', VALUE_DEFAULT, ''),
            'metaonly' => new external_value(PARAM_BOOL, 'Return filter options only', VALUE_DEFAULT, false),
            'institution' => new external_value(PARAM_TEXT, 'College / institution', VALUE_DEFAULT, ''),
        ]);
    }

    public static function execute(
        int $userid = 0,
        string $year = '',
        string $department = '',
        string $learnersearch = '',
        bool $metaonly = false,
        string $institution = ''
    ): array {
        $context = context_system::instance();
        self::validate_context($context);
        access::require_reports();
        if (!access::has_capability('local/nexreports:viewstudents', $context)
                && !access::has_capability('local/nexreports:viewsite', $context)) {
            access::require_capability('local/nexreports:viewstudents', $context);
        }
        $params = self::validate_parameters(self::execute_parameters(), [
            'userid' => $userid,
            'year' => $year,
            'department' => $department,
            'learnersearch' => $learnersearch,
            'metaonly' => $metaonly,
            'institution' => $institution,
        ]);
        return student_projections_report::report(
            (int) $params['userid'],
            (string) $params['year'],
            (string) $params['department'],
            (string) $params['learnersearch'],
            !empty($params['metaonly']),
            (string) $params['institution']
        );
    }

    public static function execute_returns(): external_single_structure {
        $option = new external_single_structure([
            'id' => new external_value(PARAM_RAW, 'Option id'),
            'name' => new external_value(PARAM_TEXT, 'Option name'),
        ]);
        $chart = new external_single_structure([
            'labels' => new external_multiple_structure(new external_value(PARAM_TEXT, 'Label')),
            'values' => new external_multiple_structure(new external_value(PARAM_FLOAT, 'Value')),
            'names' => new external_multiple_structure(
                new external_value(PARAM_TEXT, 'Point name'),
                'Contest names',
                VALUE_OPTIONAL
            ),
        ]);
        $quiz = new external_single_structure([
            'quizid' => new external_value(PARAM_INT, 'Quiz id'),
            'cmid' => new external_value(PARAM_INT, 'CM id'),
            'name' => new external_value(PARAM_TEXT, 'Quiz name'),
            'shortname' => new external_value(PARAM_TEXT, 'Short label'),
            'assessmentlabel' => new external_value(PARAM_TEXT, 'Assessment N label', VALUE_OPTIONAL),
            'coursename' => new external_value(PARAM_TEXT, 'Course'),
            'courseid' => new external_value(PARAM_INT, 'Course id'),
            'grade' => new external_value(PARAM_FLOAT, 'Grade'),
            'grademax' => new external_value(PARAM_FLOAT, 'Max grade'),
            'percent' => new external_value(PARAM_FLOAT, 'Percent of 100'),
            'timeclose' => new external_value(PARAM_INT, 'Close timestamp'),
            'timecloselabel' => new external_value(PARAM_TEXT, 'Close date'),
            'quizurl' => new external_value(PARAM_URL, 'Quiz URL'),
        ]);
        $course = new external_single_structure([
            'courseid' => new external_value(PARAM_INT, 'Course id'),
            'coursename' => new external_value(PARAM_TEXT, 'Course name'),
            'courseshort' => new external_value(PARAM_TEXT, 'Short name'),
            'courseurl' => new external_value(PARAM_URL, 'Course URL'),
            'practicetests' => new external_value(PARAM_INT, 'Practice tests'),
            'practicecompleted' => new external_value(PARAM_INT, 'Completed practice'),
            'codingsolved' => new external_value(PARAM_INT, 'Coding solved'),
            'codingtotal' => new external_value(PARAM_INT, 'Coding total'),
            'mcqattended' => new external_value(PARAM_INT, 'MCQ attended'),
            'mcqtotal' => new external_value(PARAM_INT, 'MCQ total'),
        ]);
        $platform = new external_single_structure([
            'platform' => new external_value(PARAM_ALPHANUMEXT, 'Platform key'),
            'label' => new external_value(PARAM_TEXT, 'Label'),
            'connected' => new external_value(PARAM_INT, 'Connected'),
            'handle' => new external_value(PARAM_TEXT, 'Handle'),
            'rating' => new external_value(PARAM_INT, 'Rating'),
            'bestrating' => new external_value(PARAM_INT, 'Best rating'),
            'contests' => new external_value(PARAM_INT, 'Contests'),
            'solved' => new external_value(PARAM_INT, 'Solved'),
            'easy' => new external_value(PARAM_INT, 'Easy solved', VALUE_DEFAULT, 0),
            'medium' => new external_value(PARAM_INT, 'Medium solved', VALUE_DEFAULT, 0),
            'hard' => new external_value(PARAM_INT, 'Hard solved', VALUE_DEFAULT, 0),
            'chart' => $chart,
        ]);
        $project = new external_single_structure([
            'name' => new external_value(PARAM_TEXT, 'Repo name'),
            'fullname' => new external_value(PARAM_TEXT, 'Full name'),
            'url' => new external_value(PARAM_URL, 'URL'),
            'description' => new external_value(PARAM_TEXT, 'Description'),
            'language' => new external_value(PARAM_TEXT, 'Language'),
            'stars' => new external_value(PARAM_INT, 'Stars'),
            'forks' => new external_value(PARAM_INT, 'Forks'),
            'pinned' => new external_value(PARAM_INT, 'Pinned'),
            'lastpush' => new external_value(PARAM_TEXT, 'Last push'),
        ]);

        return new external_single_structure([
            'generated' => new external_value(PARAM_INT, 'Generated time'),
            'learners' => new external_multiple_structure($option),
            'years' => new external_multiple_structure($option),
            'departments' => new external_multiple_structure($option),
            'colleges' => new external_multiple_structure($option),
            'selecteduserid' => new external_value(PARAM_INT, 'Selected user'),
            'selectedyear' => new external_value(PARAM_TEXT, 'Selected year'),
            'selecteddepartment' => new external_value(PARAM_TEXT, 'Selected department'),
            'selectedinstitution' => new external_value(PARAM_TEXT, 'Selected college'),
            'showcollege' => new external_value(PARAM_INT, 'Show college filter'),
            'showdepartment' => new external_value(PARAM_INT, 'Show department filter'),
            'learnersearch' => new external_value(PARAM_TEXT, 'Learner search'),
            'learner' => new external_single_structure([
                'userid' => new external_value(PARAM_INT, 'User id'),
                'fullname' => new external_value(PARAM_TEXT, 'Full name'),
                'firstname' => new external_value(PARAM_TEXT, 'First name'),
                'lastname' => new external_value(PARAM_TEXT, 'Last name'),
                'username' => new external_value(PARAM_TEXT, 'Username'),
                'email' => new external_value(PARAM_TEXT, 'Email'),
                'institution' => new external_value(PARAM_TEXT, 'Institution'),
                'department' => new external_value(PARAM_TEXT, 'Department'),
                'yearofpassing' => new external_value(PARAM_TEXT, 'Year'),
                'url' => new external_value(PARAM_RAW, 'Profile URL'),
                'portfolioUrl' => new external_value(PARAM_RAW, 'Portfolio URL'),
            ]),
            'timedquizzes' => new external_multiple_structure($quiz),
            'timedquizchart' => new external_single_structure([
                'labels' => new external_multiple_structure(new external_value(PARAM_TEXT, 'Label')),
                'values' => new external_multiple_structure(new external_value(PARAM_FLOAT, 'Percent')),
                'names' => new external_multiple_structure(
                    new external_value(PARAM_TEXT, 'Original quiz name'),
                    'Original names',
                    VALUE_OPTIONAL
                ),
            ]),
            'courses' => new external_multiple_structure($course),
            'coursetotals' => new external_single_structure([
                'coursecount' => new external_value(PARAM_INT, 'Courses'),
                'practicetests' => new external_value(PARAM_INT, 'Practice tests'),
                'practicecompleted' => new external_value(PARAM_INT, 'Completed'),
                'codingsolved' => new external_value(PARAM_INT, 'Coding solved'),
                'codingtotal' => new external_value(PARAM_INT, 'Coding total'),
                'mcqattended' => new external_value(PARAM_INT, 'MCQ attended'),
                'mcqtotal' => new external_value(PARAM_INT, 'MCQ total'),
            ]),
            'portfolio' => new external_single_structure([
                'available' => new external_value(PARAM_INT, 'Portfolio plugin available'),
                'leetcode' => $platform,
                'codechef' => $platform,
                'github' => new external_single_structure([
                    'connected' => new external_value(PARAM_INT, 'Connected'),
                    'login' => new external_value(PARAM_TEXT, 'Login'),
                    'profileurl' => new external_value(PARAM_RAW, 'Profile URL'),
                    'avatarurl' => new external_value(PARAM_RAW, 'Avatar URL'),
                    'publicrepos' => new external_value(PARAM_INT, 'Public repos'),
                    'contributionsyear' => new external_value(PARAM_INT, 'Contributions'),
                    'starsreceived' => new external_value(PARAM_INT, 'Stars'),
                    'followers' => new external_value(PARAM_INT, 'Followers'),
                    'projectcount' => new external_value(PARAM_INT, 'Projects'),
                    'projects' => new external_multiple_structure($project),
                ]),
            ]),
        ]);
    }
}
