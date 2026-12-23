<?php
// This file is part of Moodle - http://moodle.org/
/**
 * Delete a NexPractice problem.
 *
 * @package    local_learnlogic
 * @copyright  2026 Nex Academy
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

require_once(__DIR__ . '/../../../config.php');
require_once(__DIR__ . '/../lib.php');

use local_learnlogic\local\manage;

require_login();
$context = context_system::instance();
require_capability('local/learnlogic:manageproblems', $context);

$id = required_param('id', PARAM_INT);
$confirm = optional_param('confirm', 0, PARAM_BOOL);
$problem = $DB->get_record('local_learnlogic_problem', ['id' => $id], '*', MUST_EXIST);

$PAGE->set_url(new moodle_url('/local/learnlogic/manage/delete.php', ['id' => $id]));
$PAGE->set_context($context);
$PAGE->set_title(get_string('delete', 'local_learnlogic'));
local_learnlogic_setup_manage_page($PAGE);

if ($confirm && confirm_sesskey()) {
    manage::delete_problem($id);
    redirect(new moodle_url('/local/learnlogic/manage/index.php'));
}

$shell = local_learnlogic_manage_shell_context('manage');
echo $OUTPUT->header();
echo html_writer::start_div('ll-app ll-list-page ll-app--bleed ll-manage ll-manage--modern');
echo $OUTPUT->render_from_template('local_learnlogic/header', $shell);
echo $OUTPUT->render_from_template('local_learnlogic/manage_nav', $shell);
echo html_writer::start_div('ll-layout ll-layout--full');
echo html_writer::start_div('ll-layout__main');
echo html_writer::start_tag('section', ['class' => 'll-panel']);
echo html_writer::tag('h2', get_string('delete', 'local_learnlogic'), ['class' => 'll-panel__title']);
echo $OUTPUT->confirm(
    get_string('confirmdelete', 'local_learnlogic') . ' (' . format_string($problem->name) . ')',
    new moodle_url('/local/learnlogic/manage/delete.php', ['id' => $id, 'confirm' => 1, 'sesskey' => sesskey()]),
    new moodle_url('/local/learnlogic/manage/index.php')
);
echo html_writer::end_tag('section');
echo html_writer::end_div();
echo html_writer::end_div();
echo html_writer::end_div();
echo $OUTPUT->footer();
