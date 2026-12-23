<?php
// This file is part of Moodle - http://moodle.org/
/**
 * NexContest lobby.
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

$PAGE->set_url(new moodle_url('/local/nexcontest/index.php'));
$PAGE->set_context($context);
$PAGE->set_title(get_string('pluginname', 'local_nexcontest'));
local_nexcontest_setup_page($PAGE);
$PAGE->requires->css('/local/learnlogic/styles.css');
$PAGE->requires->css('/local/nexcontest/styles.css');

$canmanage = has_capability('local/nexcontest:manage', $context);
$canattempt = has_capability('local/nexcontest:attempt', $context);

$PAGE->requires->js_call_amd('local_nexcontest/lobby', 'init', [[
    'canAttempt' => $canattempt,
    'canManage' => $canmanage,
    'strings' => [
        'register' => get_string('register', 'local_nexcontest'),
        'registered' => get_string('registered', 'local_nexcontest'),
        'enter' => get_string('enter', 'local_nexcontest'),
        'viewstandings' => get_string('viewstandings', 'local_nexcontest'),
        'nocontests' => get_string('nocontests', 'local_nexcontest'),
        'problems' => get_string('problems', 'local_nexcontest'),
        'stages' => get_string('stages', 'local_nexcontest'),
        'registrations' => get_string('registrations', 'local_nexcontest'),
        'upcoming' => get_string('upcoming', 'local_nexcontest'),
        'live' => get_string('live', 'local_nexcontest'),
        'past' => get_string('past', 'local_nexcontest'),
        'loading' => get_string('loading', 'local_nexcontest'),
        'allcontests' => get_string('allcontests', 'local_nexcontest'),
        'contestsfound' => get_string('contestsfound', 'local_nexcontest'),
        'opencontest' => get_string('opencontest', 'local_nexcontest'),
        'waitingstart' => get_string('waitingstart', 'local_nexcontest'),
    ],
]]);

echo $OUTPUT->header();
// Contest lobby uses Practice banner chrome, but only NexContest stats (no in-banner Practice metrics).
$contextdata = local_nexcontest_header_context((int) $USER->id);
$contextdata['hidemetrics'] = true;
$contextdata['statcount'] = count($contextdata['stats'] ?? []);
$contextdata['canmanage'] = $canmanage;
$contextdata['lobbyurl'] = (new moodle_url('/local/nexcontest/index.php'))->out(false);
$contextdata['manageurl'] = (new moodle_url('/local/nexcontest/manage/index.php'))->out(false);
$contextdata['standingsurl'] = '#';
$contextdata['navlobby'] = true;
$contextdata['navmanage'] = false;
echo $OUTPUT->render_from_template('local_nexcontest/lobby', $contextdata);
echo $OUTPUT->footer();
