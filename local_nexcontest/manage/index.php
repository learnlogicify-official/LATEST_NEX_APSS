<?php
// This file is part of Moodle - http://moodle.org/
/**
 * Manage contests list.
 *
 * @package   local_nexcontest
 * @copyright 2026 NexAcademy
 * @license   http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

require_once(__DIR__ . '/../../../config.php');
require_once(__DIR__ . '/../lib.php');

require_login();
global $USER, $PAGE, $OUTPUT;

$context = context_system::instance();
require_capability('local/nexcontest:manage', $context);

$PAGE->set_url(new moodle_url('/local/nexcontest/manage/index.php'));
$PAGE->set_context($context);
$PAGE->set_title(get_string('manage', 'local_nexcontest'));
local_nexcontest_setup_page($PAGE);
$PAGE->requires->css('/local/learnlogic/styles.css');
$PAGE->requires->css('/local/nexcontest/styles.css');

$contests = \local_nexcontest\local\manager::list_contests('all', (int) $USER->id, true);
foreach ($contests as &$c) {
    $c['editurl'] = (new moodle_url('/local/nexcontest/manage/edit.php', ['id' => $c['id']]))->out(false);
    $c['plagurl'] = (new moodle_url('/local/nexcontest/manage/plagiarism.php', ['id' => $c['id']]))->out(false);
}
unset($c);

$headerctx = local_nexcontest_header_context((int) $USER->id);
$headerctx['eyebrow'] = get_string('manage', 'local_nexcontest');
$headerctx['subtitle'] = get_string('managehint', 'local_nexcontest');

$lobbyurl = (new moodle_url('/local/nexcontest/index.php'))->out(false);
$manageurl = (new moodle_url('/local/nexcontest/manage/index.php'))->out(false);

echo $OUTPUT->header();
echo $OUTPUT->render_from_template('local_nexcontest/manage_list', array_merge($headerctx, [
    'title' => get_string('manage', 'local_nexcontest'),
    'hint' => get_string('managehint', 'local_nexcontest'),
    'createurl' => (new moodle_url('/local/nexcontest/manage/edit.php'))->out(false),
    'lobbyurl' => $lobbyurl,
    'manageurl' => $manageurl,
    'navlobby' => false,
    'navmanage' => true,
    'contests' => $contests,
    'hascontests' => !empty($contests),
]));
echo $OUTPUT->footer();
