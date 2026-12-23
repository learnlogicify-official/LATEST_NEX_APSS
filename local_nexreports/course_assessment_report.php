<?php
// This file is part of Moodle - http://moodle.org/
/**
 * NexReports — Assessment report (quiz section marks).
 *
 * @package    local_nexreports
 * @copyright  2026 Nex Academy
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

require_once(__DIR__ . '/../../config.php');
require_once(__DIR__ . '/lib.php');

require_login();
$context = context_system::instance();
local_nexreports_require_access();
if (!\local_nexreports\local\access::has_capability('local/nexreports:viewcourse', $context)
        && !\local_nexreports\local\access::has_capability('local/nexreports:viewsite', $context)) {
    \local_nexreports\local\access::require_capability('local/nexreports:viewcourse', $context);
}

$courseid = optional_param('courseid', 0, PARAM_INT);
$cmid = optional_param('cmid', 0, PARAM_INT);
$year = optional_param('year', '', PARAM_TEXT);
$department = optional_param('department', '', PARAM_TEXT);
$institution = optional_param('institution', '', PARAM_TEXT);
$viewmode = optional_param('viewmode', 'section', PARAM_ALPHA);
if ($viewmode !== 'question') {
    $viewmode = 'section';
}

$PAGE->set_url(new moodle_url('/local/nexreports/course_assessment_report.php', [
    'courseid' => $courseid ?: null,
    'cmid' => $cmid ?: null,
    'year' => $year !== '' ? $year : null,
    'department' => $department !== '' ? $department : null,
    'institution' => $institution !== '' ? $institution : null,
    'viewmode' => $viewmode !== 'section' ? $viewmode : null,
]));
$PAGE->set_context($context);
$PAGE->set_title(get_string('courseassessmentreport', 'local_nexreports'));
$PAGE->set_heading('');
local_nexreports_setup_page($PAGE);
$PAGE->requires->css('/local/nexreports/styles.css');
$PAGE->requires->js_call_amd('local_nexreports/course_assessment_report', 'init', [[
    'courseid' => $courseid,
    'cmid' => $cmid,
    'year' => $year,
    'department' => $department,
    'institution' => $institution,
    'viewmode' => $viewmode,
]]);

$shell = local_nexreports_shell_context('courseassessmentreport', false);
$exporturl = (new moodle_url('/local/nexreports/download.php', [
    'report' => 'course_assessment_report',
    'format' => 'csv',
]))->out(false);

echo $OUTPUT->header();
echo $OUTPUT->render_from_template('local_nexreports/course_assessment_report', array_merge($shell, [
    'exporturl' => $exporturl,
    'showcollege' => !\local_nexreports\local\access::is_scoped(),
    'showdepartment' => \local_nexreports\local\access::scoped_department() === null,
    'viewmodesection' => $viewmode === 'section',
    'viewmodequestion' => $viewmode === 'question',
]));
echo $OUTPUT->footer();
