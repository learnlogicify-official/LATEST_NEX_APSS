<?php
// This file is part of Moodle - http://moodle.org/
/**
 * A capstone track brief with its milestones, standards and rubric.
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

$id = required_param('id', PARAM_INT);
$track = projects::get_track($id);
if (!$track) {
    throw new moodle_exception('notracks', 'local_nexailab', new moodle_url('/local/nexailab/index.php'));
}

$userid = (int) $USER->id;
$url = new moodle_url('/local/nexailab/track.php', ['id' => $track->id]);
$PAGE->set_url($url);
$PAGE->set_title(format_string($track->title));
local_nexailab_setup_page($PAGE);

$project = projects::get_project($userid, (int) $track->id);

if (optional_param('start', 0, PARAM_BOOL) && confirm_sesskey()) {
    require_capability('local/nexailab:submitproject', $context);
    try {
        $project = projects::start($userid, (int) $track->id);
    } catch (moodle_exception $e) {
        redirect($url, $e->getMessage(), null, \core\output\notification::NOTIFY_WARNING);
    }
    redirect(new moodle_url('/local/nexailab/project.php', ['trackid' => $track->id]));
}

$unlocked = drills::capstones_unlocked($userid);
$cansubmit = has_capability('local/nexailab:submitproject', $context);

$ctaurl = '';
$ctalabel = '';
if ($project) {
    $ctaurl = (new moodle_url('/local/nexailab/project.php', ['trackid' => $track->id]))->out(false);
    $ctalabel = get_string($project->status === 'reviewed' ? 'viewresult' : 'continueproject', 'local_nexailab');
}

$features = projects::features($track);
$milestones = [];
foreach (projects::MILESTONES as $key) {
    $milestones[] = ['label' => get_string('milestone_' . $key, 'local_nexailab')];
}

$data = local_nexailab_chrome_context('hub', format_string($track->title), (string) $track->concept);
$data += [
    'huburl' => (new moodle_url('/local/nexailab/index.php'))->out(false),
    'concept' => (string) $track->concept,
    'skills' => (string) $track->skills,
    'features' => $features,
    'milestones' => $milestones,
    'rubric' => array_map(static function ($c) {
        return ['label' => $c['label'], 'hint' => $c['hint'], 'weight' => (int) $c['weight']];
    }, projects::rubric($track)),
    'hasproject' => $project !== null,
    'ctaurl' => $ctaurl,
    'ctalabel' => $ctalabel,
    'statuslabel' => $project ? projects::status_label($project->status) : '',
    'statusclass' => $project ? projects::status_class($project->status) : '',
    'canstart' => $project === null && $unlocked && $cansubmit,
    'locked' => $project === null && !$unlocked,
    'lockmessage' => get_string('capstonelocked', 'local_nexailab', (object) [
        'required' => drills::required_drills(),
        'passed' => drills::passed_count($userid),
    ]),
    'starturl' => $url->out(false),
    'sesskey' => sesskey(),
];

echo $OUTPUT->header();
echo $OUTPUT->render_from_template('local_nexailab/track', $data);
echo $OUTPUT->footer();
