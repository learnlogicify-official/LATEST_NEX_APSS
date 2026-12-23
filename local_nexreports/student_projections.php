<?php
// This file is part of Moodle - http://moodle.org/
/**
 * NexReports — Student projections (timed quizzes, courses, portfolio).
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
if (!\local_nexreports\local\access::has_capability('local/nexreports:viewstudents', $context)
        && !\local_nexreports\local\access::has_capability('local/nexreports:viewsite', $context)) {
    \local_nexreports\local\access::require_capability('local/nexreports:viewstudents', $context);
}

$userid = optional_param('userid', 0, PARAM_INT);

$PAGE->set_url(new moodle_url('/local/nexreports/student_projections.php', [
    'userid' => $userid ?: null,
]));
$PAGE->set_context($context);
$PAGE->set_title(get_string('studentprojections', 'local_nexreports'));
$PAGE->set_heading(get_string('pluginname', 'local_nexreports'));
local_nexreports_setup_page($PAGE);
$PAGE->requires->css('/local/nexreports/styles.css');
$PAGE->requires->js_call_amd('local_nexreports/student_projections', 'init', [
    ['userid' => $userid],
]);

$shell = local_nexreports_shell_context('studentprojections', false);
$exporturl = (new moodle_url('/local/nexreports/download.php', [
    'report' => 'student_projections',
    'format' => 'csv',
]))->out(false);

echo $OUTPUT->header();
echo $OUTPUT->render_from_template('local_nexreports/student_projections', array_merge($shell, [
    'exporturl' => $exporturl,
    'showcollege' => !\local_nexreports\local\access::is_scoped(),
    'showdepartment' => \local_nexreports\local\access::scoped_department() === null,
]));
echo $OUTPUT->footer();
