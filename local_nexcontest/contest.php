<?php
// This file is part of Moodle - http://moodle.org/
/**
 * NexContest arena — problem list hub, then Practice IDE for a selected problem.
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
$problemid = optional_param('problemid', 0, PARAM_INT);
$hubmode = $problemid < 1;

$contest = \local_nexcontest\local\manager::require_contest($id);
$ismanager = has_capability('local/nexcontest:manage', $context);
if ($contest->status === 'draft' && !$ismanager) {
    throw new moodle_exception('contestnotfound', 'local_nexcontest');
}

// Students may not open the IDE (or see statements) before start.
$phase = \local_nexcontest\local\manager::phase($contest);
$problemsvisible = \local_nexcontest\local\manager::can_access_problems($contest);
if (!$problemsvisible && !$hubmode) {
    redirect(new moodle_url('/local/nexcontest/contest.php', ['id' => $id]));
}
if (!$hubmode) {
    // Defense in depth if redirect is skipped.
    \local_nexcontest\local\manager::require_problem_access($contest);
}

$urlparams = ['id' => $id];
if (!$hubmode) {
    $urlparams['problemid'] = $problemid;
}
$PAGE->set_url(new moodle_url('/local/nexcontest/contest.php', $urlparams));
$PAGE->set_context($context);
$PAGE->set_title(format_string($contest->name));

$acebase = '';
$logourl = '';
$logoinvert = false;
$learllib = $CFG->dirroot . '/local/learnlogic/lib.php';

if ($hubmode) {
    local_nexcontest_setup_page($PAGE);
    $PAGE->add_body_class('nxc-hub');
} else if (is_readable($learllib)) {
    require_once($learllib);
    if (function_exists('local_learnlogic_setup_ide_page')) {
        $acebase = local_learnlogic_setup_ide_page($PAGE);
    }
    if (function_exists('local_learnlogic_ide_logo')) {
        $logo = local_learnlogic_ide_logo();
        $logourl = $logo['url'] ?? '';
        $logoinvert = !empty($logo['invert']);
    }
}
if (!$hubmode && $acebase === '') {
    $acebase = local_nexcontest_setup_contest_page($PAGE);
} else if (!$hubmode) {
    $PAGE->add_body_class('path-local-nexcontest');
}
if (!$hubmode) {
    $PAGE->add_body_class('nxc-contest');
    $PAGE->add_body_class('ll-np-contest');
    $PAGE->add_body_class('ll-np-battle');
}

$PAGE->requires->css('/local/learnlogic/styles.css');
$PAGE->requires->css('/local/nexcontest/styles.css');

$lobbyurl = (new moodle_url('/local/nexcontest/index.php'))->out(false);
$huburl = (new moodle_url('/local/nexcontest/contest.php', ['id' => $id]))->out(false);
$standingsurl = (new moodle_url('/local/nexcontest/standings.php', ['id' => $id]))->out(false);
$canattempt = has_capability('local/nexcontest:attempt', $context);

$practicestrings = [];
if (!$hubmode) {
    $practicestrings = [
        'run' => get_string('run', 'local_learnlogic'),
        'runcode' => get_string('runcode', 'local_learnlogic'),
        'submit' => get_string('submit', 'local_learnlogic'),
        'submitcode' => get_string('submitcode', 'local_learnlogic'),
        'running' => get_string('running', 'local_learnlogic'),
        'submitting' => get_string('submitting', 'local_learnlogic'),
        'accepted' => get_string('accepted', 'local_learnlogic'),
        'wronganswer' => get_string('wronganswer', 'local_learnlogic'),
        'nooutput' => get_string('nooutput', 'local_learnlogic'),
        'input' => get_string('input', 'local_learnlogic'),
        'expected' => get_string('expected', 'local_learnlogic'),
        'output' => get_string('output', 'local_learnlogic'),
        'youroutput' => get_string('youroutput', 'local_learnlogic'),
        'xpearned' => get_string('xpearned', 'local_learnlogic', '{xp}'),
        'sampletests' => get_string('sampletests', 'local_learnlogic'),
        'hiddentests' => get_string('hiddentests', 'local_learnlogic'),
        'customtest' => get_string('customtest', 'local_learnlogic'),
        'custominput' => get_string('custominput', 'local_learnlogic'),
        'explanation' => get_string('explanation', 'local_learnlogic'),
        'completions' => get_string('completions', 'local_learnlogic'),
        'successrate' => get_string('successrate', 'local_learnlogic'),
        'acceptance' => get_string('acceptance', 'local_learnlogic'),
        'solvers' => get_string('solvers', 'local_learnlogic'),
        'light' => get_string('editorlight', 'local_learnlogic'),
        'dark' => get_string('editordark', 'local_learnlogic'),
        'contrast' => get_string('editorcontrast', 'local_learnlogic'),
        'changetheme' => get_string('changetheme', 'local_learnlogic'),
        'practice' => get_string('practice', 'local_learnlogic'),
        'history' => get_string('history', 'local_learnlogic'),
        'resetcode' => get_string('resetcode', 'local_learnlogic'),
        'resetconfirm' => get_string('resetconfirm', 'local_learnlogic'),
        'nohistory' => get_string('nohistory', 'local_learnlogic'),
        'fspage' => get_string('fullscreen', 'local_learnlogic'),
        'fsexit' => get_string('exitfullscreen', 'local_learnlogic'),
        'fsdesc' => get_string('fs_desc', 'local_learnlogic'),
        'fsright' => get_string('fs_right', 'local_learnlogic'),
        'fseditor' => get_string('fs_editor', 'local_learnlogic'),
        'nosamples' => get_string('nosamples', 'local_learnlogic'),
        'nosolution' => get_string('nosolution', 'local_learnlogic'),
        'editoriallocked' => get_string('editoriallocked', 'local_learnlogic'),
        'editoriallocked_desc' => get_string('editoriallocked_desc', 'local_learnlogic'),
        'editorialunlock' => get_string('editorialunlock', 'local_learnlogic'),
        'editorialunlockconfirm' => get_string('editorialunlockconfirm', 'local_learnlogic'),
        'editorialunlockfail' => get_string('editorialunlockfail', 'local_learnlogic'),
        'editorialxpwarn' => get_string('editorialxpwarn', 'local_learnlogic'),
        'editorialsolved' => get_string('editorialsolved', 'local_learnlogic'),
        'editorialnoxp' => get_string('editorialnoxp', 'local_learnlogic'),
        'solutionlang' => get_string('solutionlang', 'local_learnlogic'),
        'nodiscussion' => get_string('nodiscussion', 'local_learnlogic'),
        'nodiscussion_desc' => get_string('nodiscussion_desc', 'local_learnlogic'),
        'discussionplaceholder' => get_string('discussionplaceholder', 'local_learnlogic'),
        'discussiontitleph' => get_string('discussiontitleph', 'local_learnlogic'),
        'discussionpost' => get_string('discussionpost', 'local_learnlogic'),
        'discussionreply' => get_string('discussionreply', 'local_learnlogic'),
        'discussionreplyph' => get_string('discussionreplyph', 'local_learnlogic'),
        'discussionreplying' => get_string('discussionreplying', 'local_learnlogic'),
        'discussiondelete' => get_string('discussiondelete', 'local_learnlogic'),
        'discussiondeleteconfirm' => get_string('discussiondeleteconfirm', 'local_learnlogic'),
        'discussionedit' => get_string('discussionedit', 'local_learnlogic'),
        'discussionsave' => get_string('discussionsave', 'local_learnlogic'),
        'discussionedited' => get_string('discussionedited', 'local_learnlogic'),
        'discussionerror' => get_string('discussionerror', 'local_learnlogic'),
        'discussionstart' => get_string('discussionstart', 'local_learnlogic'),
        'discussionhot' => get_string('discussionhot', 'local_learnlogic'),
        'discussionnew' => get_string('discussionnew', 'local_learnlogic'),
        'discussionold' => get_string('discussionold', 'local_learnlogic'),
        'discussionthreads' => get_string('discussionthreads', 'local_learnlogic'),
        'discussionupvote' => get_string('discussionupvote', 'local_learnlogic'),
        'discussionyou' => get_string('discussionyou', 'local_learnlogic'),
        'discussionreplies' => get_string('discussionreplies', 'local_learnlogic'),
        'discussionshowreplies' => get_string('discussionshowreplies', 'local_learnlogic'),
        'discussionhidereplies' => get_string('discussionhidereplies', 'local_learnlogic'),
        'discussionmdhint' => get_string('discussionmdhint', 'local_learnlogic'),
        'discussions' => get_string('discussions', 'local_learnlogic'),
        'loading' => get_string('loading', 'local_learnlogic'),
        'cancel' => get_string('cancel', 'local_learnlogic'),
        'nohidden' => get_string('nohidden', 'local_learnlogic'),
        'aceunavailable' => get_string('aceunavailable', 'local_learnlogic'),
        'nexeditor' => get_string('nexeditor', 'local_learnlogic'),
    ];
}

$PAGE->requires->js_call_amd('local_nexcontest/contest', 'init', [[
    'contestId' => $id,
    'initialProblemId' => $problemid,
    'hubMode' => $hubmode,
    'lobbyUrl' => $lobbyurl,
    'hubUrl' => $huburl,
    'standingsUrl' => $standingsurl,
    'canAttempt' => $canattempt,
    'canManage' => $ismanager,
    'aceBaseUrl' => $acebase,
    'strings' => [
        'register' => get_string('register', 'local_nexcontest'),
        'notregistered' => get_string('notregistered', 'local_nexcontest'),
        'backtolobby' => get_string('backtolobby', 'local_nexcontest'),
        'backtoproblems' => get_string('backtoproblems', 'local_nexcontest'),
        'viewstandings' => get_string('viewstandings', 'local_nexcontest'),
        'timeremaining' => get_string('timeremaining', 'local_nexcontest'),
        'solved' => get_string('solved', 'local_nexcontest'),
        'penalty' => get_string('penalty', 'local_nexcontest'),
        'yourrank' => get_string('yourrank', 'local_nexcontest'),
        'frozen' => get_string('frozen', 'local_nexcontest'),
        'shield' => get_string('shield', 'local_nexcontest'),
        'shieldhint' => get_string('shieldhint', 'local_nexcontest'),
        'useshield' => get_string('useshield', 'local_nexcontest'),
        'shieldarmed' => get_string('shieldarmed', 'local_nexcontest'),
        'shieldused' => get_string('shieldused', 'local_nexcontest'),
        'shieldconsumed' => get_string('shieldconsumed', 'local_nexcontest'),
        'searchproblems' => get_string('searchproblems', 'local_nexcontest'),
        'statusany' => get_string('statusany', 'local_nexcontest'),
        'statusunsolved' => get_string('statusunsolved', 'local_nexcontest'),
        'statusattempted' => get_string('statusattempted', 'local_nexcontest'),
        'statusaccepted' => get_string('statusaccepted', 'local_nexcontest'),
        'stagelocked' => get_string('stagelocked', 'local_nexcontest'),
        'stagelockedhint' => get_string('stagelockedhint', 'local_nexcontest'),
        'unlockneedprogress' => get_string('unlockneedprogress', 'local_nexcontest'),
        'loading' => get_string('loading', 'local_nexcontest'),
        'problems' => get_string('problems', 'local_nexcontest'),
        'stages' => get_string('stages', 'local_nexcontest'),
        'showstages' => get_string('showstages', 'local_nexcontest'),
        'hidestages' => get_string('hidestages', 'local_nexcontest'),
        'noproblems' => get_string('noproblems', 'local_nexcontest'),
        'openproblem' => get_string('openproblem', 'local_nexcontest'),
        'problemlisthub' => get_string('problemlisthub', 'local_nexcontest'),
        'showingrange' => get_string('showingrange', 'local_nexcontest'),
        'prevpage' => get_string('prevpage', 'local_nexcontest'),
        'nextpage' => get_string('nextpage', 'local_nexcontest'),
        'diffany' => get_string('diffany', 'local_nexcontest'),
        'contestnotstarted' => get_string('contestnotstarted', 'local_nexcontest'),
        'contestended' => get_string('contestended', 'local_nexcontest'),
        'startsIn' => get_string('startsin', 'local_nexcontest'),
        'clipboardlocked' => get_string('clipboardlocked', 'local_nexcontest'),
    ],
    'practiceStrings' => $practicestrings,
]]);

echo $OUTPUT->header();

$templatecontext = [
    'contestid' => $id,
    'contestname' => format_string($contest->name),
    'lobbyurl' => $lobbyurl,
    'huburl' => $huburl,
    'standingsurl' => $standingsurl,
    'problemid' => $problemid,
    'hubmode' => $hubmode,
    'listurl' => $huburl,
    'logourl' => $logourl,
    'logoinvert' => $logoinvert,
];

if ($hubmode) {
    global $USER;
    $templatecontext = array_merge(
        local_nexcontest_contest_header_context($contest, (int) $USER->id),
        $templatecontext,
        [
            'navcontest' => true,
            'navstandings' => false,
        ]
    );
}

echo $OUTPUT->render_from_template('local_nexcontest/contest', $templatecontext);
echo $OUTPUT->footer();
