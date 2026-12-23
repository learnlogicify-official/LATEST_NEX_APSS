<?php
// This file is part of Moodle - http://moodle.org/
/**
 * Plagiarism review for a contest.
 *
 * @package   local_nexcontest
 * @copyright 2026 NexAcademy
 * @license   http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

require_once(__DIR__ . '/../../../config.php');
require_once(__DIR__ . '/../lib.php');

require_login();
global $USER, $PAGE, $OUTPUT, $DB;

$context = context_system::instance();
require_capability('local/nexcontest:manage', $context);

$id = required_param('id', PARAM_INT);
$contest = \local_nexcontest\local\manager::require_contest($id);

$PAGE->set_url(new moodle_url('/local/nexcontest/manage/plagiarism.php', ['id' => $id]));
$PAGE->set_context($context);
$PAGE->set_title(get_string('plagiarism', 'local_nexcontest') . ': ' . format_string($contest->name));
local_nexcontest_setup_page($PAGE);
$PAGE->requires->css('/local/learnlogic/styles.css');
$PAGE->requires->css('/local/nexcontest/styles.css');

$headerctx = local_nexcontest_header_context((int) $USER->id);
$headerctx['eyebrow'] = get_string('plagiarism', 'local_nexcontest');
$headerctx['subtitle'] = format_string($contest->name);

$lobbyurl = (new moodle_url('/local/nexcontest/index.php'))->out(false);
$manageurl = (new moodle_url('/local/nexcontest/manage/index.php'))->out(false);
$editurl = (new moodle_url('/local/nexcontest/manage/edit.php', ['id' => $id]))->out(false);

$problems = $DB->get_records('local_nexcontest_problem', ['contestid' => $id], 'sortorder ASC');
$problemopts = [['id' => 0, 'label' => get_string('allproblems', 'local_nexcontest')]];
foreach ($problems as $p) {
    $problemopts[] = [
        'id' => (int) $p->problemid,
        'label' => (string) $p->codeletter . ' (#' . (int) $p->problemid . ')',
    ];
}

$cfg = [
    'contestid' => (int) $id,
    'threshold' => 70,
    'strings' => [
        'scanning' => get_string('plagscanning', 'local_nexcontest'),
        'scanok' => get_string('plagscanok', 'local_nexcontest'),
        'loading' => get_string('loading', 'local_nexcontest'),
        'nomatches' => get_string('plagnomatches', 'local_nexcontest'),
        'similarity' => get_string('plagsimilarity', 'local_nexcontest'),
        'aiscore' => get_string('plagaiscore', 'local_nexcontest'),
        'voided' => get_string('plagvoided', 'local_nexcontest'),
        'disqualified' => get_string('plagdisqualified', 'local_nexcontest'),
        'confirm' => get_string('plagconfirm', 'local_nexcontest'),
        'dismiss' => get_string('plagdismiss', 'local_nexcontest'),
        'undo' => get_string('plagundo', 'local_nexcontest'),
        'sidebyside' => get_string('plagsidebyside', 'local_nexcontest'),
        'voidmarks' => get_string('plagvoidmarks', 'local_nexcontest'),
        'dqentrant' => get_string('plagdq', 'local_nexcontest'),
        'restore' => get_string('plagrestore', 'local_nexcontest'),
        'reinstate' => get_string('plagreinstate', 'local_nexcontest'),
        'penaltyvoidboth' => get_string('plagpenaltyvoidboth', 'local_nexcontest'),
        'penaltyvoida' => get_string('plagpenaltyvoida', 'local_nexcontest'),
        'penaltyvoidb' => get_string('plagpenaltyvoidb', 'local_nexcontest'),
        'penaltydqboth' => get_string('plagpenaltydqboth', 'local_nexcontest'),
        'penaltydqa' => get_string('plagpenaltydqa', 'local_nexcontest'),
        'penaltydqb' => get_string('plagpenaltydqb', 'local_nexcontest'),
        'penaltynone' => get_string('plagpenaltynone', 'local_nexcontest'),
        'aihint' => get_string('plagaihint', 'local_nexcontest'),
        'closereview' => get_string('plagclosereview', 'local_nexcontest'),
        'apply' => get_string('plagapply', 'local_nexcontest'),
        'statusopen' => get_string('plagstatusopen', 'local_nexcontest'),
        'statusconfirmed' => get_string('plagstatusconfirmed', 'local_nexcontest'),
        'statusdismissed' => get_string('plagstatusdismissed', 'local_nexcontest'),
    ],
];

$PAGE->requires->js_call_amd('local_nexcontest/manage_plagiarism', 'init', [$cfg]);

echo $OUTPUT->header();
echo $OUTPUT->render_from_template('local_nexcontest/manage_plagiarism', array_merge($headerctx, [
    'title' => get_string('plagiarism', 'local_nexcontest'),
    'hint' => get_string('plagiarismhint', 'local_nexcontest'),
    'contestname' => format_string($contest->name),
    'contestid' => (int) $id,
    'lobbyurl' => $lobbyurl,
    'manageurl' => $manageurl,
    'editurl' => $editurl,
    'navlobby' => false,
    'navmanage' => true,
    'problems' => $problemopts,
    'threshold' => 70,
]));
echo $OUTPUT->footer();
