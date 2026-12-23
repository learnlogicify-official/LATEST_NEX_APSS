<?php
// This file is part of Moodle - http://moodle.org/
/**
 * NexBattleGround arena — same IDE UI as NexPractice problem page + battle chrome.
 *
 * @package   local_nexbattleground
 * @copyright 2026 NexAcademy
 * @license   http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

require_once(__DIR__ . '/../../config.php');
require_once(__DIR__ . '/lib.php');

require_login();
$context = context_system::instance();
require_capability('local/nexbattleground:view', $context);

$id = required_param('id', PARAM_INT);

$PAGE->set_url(new moodle_url('/local/nexbattleground/battle.php', ['id' => $id]));
$PAGE->set_context($context);
$PAGE->set_title(get_string('pluginname', 'local_nexbattleground'));

// Reuse NexPractice full-screen IDE chrome + Ace when available.
$acebase = '';
$logourl = '';
$logoinvert = false;
$learllib = $CFG->dirroot . '/local/learnlogic/lib.php';
if (is_readable($learllib)) {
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
if ($acebase === '') {
    $acebase = local_nexbattleground_setup_battle_page($PAGE);
} else {
    $PAGE->add_body_class('path-local-nexbattleground');
    $PAGE->add_body_class('nbg-battle');
    $PAGE->add_body_class('ll-np-battle');
}
// Always mark battle arena pages for shell CSS, even if Ace setup path differed.
$PAGE->add_body_class('nbg-battle');
$PAGE->add_body_class('ll-np-battle');

$PAGE->requires->css('/local/learnlogic/styles.css');
$PAGE->requires->css('/local/nexbattleground/styles.css');

$lobbyurl = (new moodle_url('/local/nexbattleground/index.php'))->out(false);
$canbattle = has_capability('local/nexbattleground:battle', $context);
$problemdataurl = is_readable($learllib)
    ? (new moodle_url('/local/learnlogic/ajax/get_problem.php'))->out(false)
    : '';

// Full Practice string set so discussions / editorial / submissions / editor prefs match.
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

$PAGE->requires->js_call_amd('local_nexbattleground/battle', 'init', [[
    'battleId' => $id,
    'lobbyUrl' => $lobbyurl,
    'canBattle' => $canbattle,
    'aceBaseUrl' => $acebase,
    'problemDataUrl' => $problemdataurl,
    'strings' => [
        'forfeit' => get_string('forfeit', 'local_nexbattleground'),
        'forfeitconfirm' => get_string('forfeitconfirm', 'local_nexbattleground'),
        'youwin' => get_string('youwin', 'local_nexbattleground'),
        'youlose' => get_string('youlose', 'local_nexbattleground'),
        'itsatie' => get_string('itsatie', 'local_nexbattleground'),
        'battleover' => get_string('battleover', 'local_nexbattleground'),
        'timeleft' => get_string('timeleft', 'local_nexbattleground'),
        'backtolobby' => get_string('backtolobby', 'local_nexbattleground'),
        'waitingforopponent' => get_string('waitingforopponent', 'local_nexbattleground'),
        'waitingtitle' => get_string('waitingtitle', 'local_nexbattleground'),
        'sharecode' => get_string('sharecode', 'local_nexbattleground'),
        'you' => get_string('you', 'local_nexbattleground'),
        'opponent' => get_string('opponent', 'local_nexbattleground'),
        'opponentsolved' => get_string('opponentsolved', 'local_nexbattleground'),
        'timeouttie' => get_string('timeouttie', 'local_nexbattleground'),
        'victory' => get_string('victory', 'local_nexbattleground'),
        'xpearned' => get_string('xpearned', 'local_nexbattleground'),
        'returningtolobby' => get_string('returningtolobby', 'local_nexbattleground'),
        'difficulty' => get_string('difficulty', 'local_nexbattleground'),
        'anydifficulty' => get_string('anydifficulty', 'local_nexbattleground'),
        'easy' => get_string('easy', 'local_nexbattleground'),
        'medium' => get_string('medium', 'local_nexbattleground'),
        'hard' => get_string('hard', 'local_nexbattleground'),
        'veryhard' => get_string('veryhard', 'local_nexbattleground'),
    ],
    'practiceStrings' => $practicestrings,
]]);

echo $OUTPUT->header();
echo $OUTPUT->render_from_template('local_nexbattleground/battle', [
    'battleid' => $id,
    'lobbyurl' => $lobbyurl,
    'problemid' => 0,
    'listurl' => $lobbyurl,
    'logourl' => $logourl,
    'logoinvert' => $logoinvert,
]);
echo $OUTPUT->footer();
