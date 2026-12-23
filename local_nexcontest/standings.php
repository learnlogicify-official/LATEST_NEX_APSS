<?php
// This file is part of Moodle - http://moodle.org/
/**
 * Contest standings page.
 *
 * @package   local_nexcontest
 * @copyright 2026 NexAcademy
 * @license   http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

require_once(__DIR__ . '/../../config.php');
require_once(__DIR__ . '/lib.php');

require_login();
$context = context_system::instance();
require_capability('local/nexcontest:view', $context);

$id = required_param('id', PARAM_INT);
$contest = \local_nexcontest\local\manager::require_contest($id);

$PAGE->set_url(new moodle_url('/local/nexcontest/standings.php', ['id' => $id]));
$PAGE->set_context($context);
$PAGE->set_title(get_string('standings', 'local_nexcontest') . ': ' . format_string($contest->name));
local_nexcontest_setup_page($PAGE);
$PAGE->add_body_class('nxc-hub');
$PAGE->requires->css('/local/learnlogic/styles.css');
$PAGE->requires->css('/local/nexcontest/styles.css');

$lobbyurl = (new moodle_url('/local/nexcontest/index.php'))->out(false);
$huburl = (new moodle_url('/local/nexcontest/contest.php', ['id' => $id]))->out(false);
$standingsurl = (new moodle_url('/local/nexcontest/standings.php', ['id' => $id]))->out(false);

$PAGE->requires->js_call_amd('local_nexcontest/standings', 'init', [[
    'contestId' => $id,
    'contestUrl' => $huburl,
    'lobbyUrl' => $lobbyurl,
    'strings' => [
        'rank' => get_string('rank', 'local_nexcontest'),
        'entrant' => get_string('entrant', 'local_nexcontest'),
        'college' => get_string('college', 'local_nexcontest'),
        'allcolleges' => get_string('allcolleges', 'local_nexcontest'),
        'score' => get_string('score', 'local_nexcontest'),
        'solved' => get_string('solved', 'local_nexcontest'),
        'penalty' => get_string('penalty', 'local_nexcontest'),
        'norankings' => get_string('norankings', 'local_nexcontest'),
        'frozen' => get_string('frozen', 'local_nexcontest'),
        'loading' => get_string('loading', 'local_nexcontest'),
        'backtolobby' => get_string('backtolobby', 'local_nexcontest'),
        'enter' => get_string('enter', 'local_nexcontest'),
        'icpchint' => get_string('icpchint', 'local_nexcontest'),
    ],
]]);

$headerctx = local_nexcontest_contest_header_context($contest, (int) $USER->id);

echo $OUTPUT->header();
echo $OUTPUT->render_from_template('local_nexcontest/standings', array_merge($headerctx, [
    'contestid' => $id,
    'contestname' => format_string($contest->name),
    'lobbyurl' => $lobbyurl,
    'huburl' => $huburl,
    'standingsurl' => $standingsurl,
    'navcontest' => false,
    'navstandings' => true,
]));
echo $OUTPUT->footer();
