<?php
// This file is part of Moodle - http://moodle.org/
/**
 * NexPractice problem IDE — full-screen split pane with CodeRunner Ace.
 *
 * @package    local_learnlogic
 * @copyright  2026 Nex Academy
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

require_once(__DIR__ . '/../../config.php');
require_once(__DIR__ . '/lib.php');

require_login();
$context = context_system::instance();
require_capability('local/learnlogic:view', $context);

$id = required_param('id', PARAM_INT);

require_once($CFG->libdir . '/accesslib.php');
$prow = $DB->get_record('local_learnlogic_problem', ['id' => $id], 'id, status', IGNORE_MISSING);
$canmanage = has_capability('local/learnlogic:manageproblems', $context);
if (!$prow || ($prow->status !== 'ready' && !$canmanage)) {
    throw new moodle_exception('notfound', 'local_learnlogic');
}

$PAGE->set_url(new moodle_url('/local/learnlogic/problem.php', ['id' => $id]));
$PAGE->set_context($context);
$PAGE->set_title(get_string('pluginname', 'local_learnlogic'));
$acebase = local_learnlogic_setup_ide_page($PAGE);
$logo = local_learnlogic_ide_logo();

$PAGE->requires->js_call_amd('local_learnlogic/problem', 'init', [[
    'problemId' => $id,
    'listUrl' => (new moodle_url('/local/learnlogic/index.php'))->out(false),
    'problemDataUrl' => (new moodle_url('/local/learnlogic/ajax/get_problem.php'))->out(false),
    'canAttempt' => has_capability('local/learnlogic:attempt', $context),
    'canManage' => $canmanage,
    'aceBaseUrl' => $acebase,
    'strings' => [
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
    ],
]]);

echo $OUTPUT->header();
echo $OUTPUT->render_from_template('local_learnlogic/problem', [
    'problemid' => $id,
    'listurl' => (new moodle_url('/local/learnlogic/index.php'))->out(false),
    'logourl' => $logo['url'],
    'logoinvert' => !empty($logo['invert']),
]);
echo $OUTPUT->footer();
