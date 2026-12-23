<?php
// This file is part of Moodle - http://moodle.org/
/**
 * NexAiLab hub: drills (layer 1) and capstone tracks (layer 2).
 *
 * @package    local_nexailab
 * @copyright  2026 Nex Academy
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

require_once(__DIR__ . '/../../config.php');
require_once(__DIR__ . '/lib.php');

require_login();
$context = context_system::instance();
require_capability('local/nexailab:view', $context);

use local_nexailab\local\drills;
use local_nexailab\local\projects;

$PAGE->set_url(new moodle_url('/local/nexailab/index.php'));
$PAGE->set_title(get_string('hub_title', 'local_nexailab'));
local_nexailab_setup_page($PAGE);

$userid = (int) $USER->id;
$mark = drills::passmark();
$best = drills::best_scores($userid);

$tones = ['blue', 'green', 'indigo', 'teal', 'amber', 'rose', 'orange', 'slate'];
$drillcards = [];
$drillidx = 0;
foreach (drills::all_enabled() as $drill) {
    $drilltone = $tones[$drillidx % count($tones)];
    $drillidx++;
    $score = $best[(int) $drill->id] ?? null;
    $text = shorten_text(strip_tags(format_text((string) $drill->brief, FORMAT_MARKDOWN, ['context' => $context])), 150);
    $drillcards[] = [
        'title' => format_string($drill->title),
        'text' => $text,
        'url' => (new moodle_url('/local/nexailab/drill.php', ['code' => $drill->code]))->out(false),
        'initial' => core_text::strtoupper(core_text::substr($drill->code, 0, 1)),
        'codeclass' => $drilltone,
        'difficulty' => get_string('difficulty_' . $drill->difficulty, 'local_nexailab'),
        'minutes' => get_string('minutes', 'local_nexailab', (int) $drill->duration),
        'attempted' => $score !== null,
        'bestlabel' => $score !== null ? get_string('bestscore', 'local_nexailab', $score) : get_string('notattempted', 'local_nexailab'),
        'passed' => $score !== null && $score >= $mark,
    ];
}

$passedcount = drills::passed_count($userid);
$required = drills::required_drills();
$unlocked = drills::capstones_unlocked($userid);
$myprojects = projects::user_projects($userid);
$totalbest = array_sum($best);
$bestavg = !empty($best) ? (int) round($totalbest / count($best)) : 0;
$submittedcount = 0;
foreach ($myprojects as $p) {
    if (in_array($p->status, ['submitted', 'reviewed'], true)) {
        $submittedcount++;
    }
}

$trackcards = [];
$trackidx = 0;
foreach (projects::tracks() as $track) {
    $tracktone = $tones[$trackidx % count($tones)];
    $trackidx++;
    $project = $myprojects[(int) $track->id] ?? null;
    $trackcards[] = [
        'title' => format_string($track->title),
        'codeclass' => $tracktone,
        'concept' => (string) $track->concept,
        'skills' => (string) $track->skills,
        'url' => (new moodle_url('/local/nexailab/track.php', ['id' => $track->id]))->out(false),
        'hasstatus' => $project !== null,
        'statuslabel' => $project ? projects::status_label($project->status) : '',
        'statusclass' => $project ? projects::status_class($project->status) : '',
        'featurecount' => count(projects::features($track)),
    ];
}

$data = local_nexailab_chrome_context(
    'hub',
    get_string('hub_title', 'local_nexailab'),
    get_string('hub_subtitle', 'local_nexailab')
);
$data += [
    'drills' => $drillcards,
    'hasdrills' => !empty($drillcards),
    'tracks' => $trackcards,
    'hastracks' => !empty($trackcards),
    'unlocked' => $unlocked,
    'unlocklabel' => $unlocked ? get_string('unlocked', 'local_nexailab') : get_string('locked', 'local_nexailab'),
    'kpidrillspassed' => $passedcount . ' / ' . count($drillcards),
    'kpidrillsnote' => get_string('kpidrillsnote', 'local_nexailab', $required),
    'kpibest' => $bestavg . '%',
    'kpiunlock' => $unlocked ? get_string('unlocked', 'local_nexailab') : get_string('locked', 'local_nexailab'),
    'kpiunlocknote' => $unlocked
        ? get_string('capstoneunlocked', 'local_nexailab')
        : get_string('capstonelocked', 'local_nexailab', (object) ['required' => $required, 'passed' => $passedcount]),
    'kpiprojects' => $submittedcount . ' / ' . count($trackcards),
    'lockmessage' => $unlocked
        ? get_string('capstoneunlocked', 'local_nexailab')
        : get_string('capstonelocked', 'local_nexailab', (object) ['required' => $required, 'passed' => $passedcount]),
];

echo $OUTPUT->header();
echo $OUTPUT->render_from_template('local_nexailab/index', $data);
echo $OUTPUT->footer();
