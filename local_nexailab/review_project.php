<?php
// This file is part of Moodle - http://moodle.org/
/**
 * Review one capstone submission against its rubric.
 *
 * @package    local_nexailab
 * @copyright  2026 Nex Academy
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

require_once(__DIR__ . '/../../config.php');
require_once(__DIR__ . '/lib.php');

require_login();
$context = context_system::instance();
require_capability('local/nexailab:review', $context);

use local_nexailab\local\llm;
use local_nexailab\local\project_view;
use local_nexailab\local\projects;

$id = required_param('id', PARAM_INT);
$project = projects::get_project_by_id($id);
if (!$project) {
    throw new moodle_exception('notracks', 'local_nexailab', new moodle_url('/local/nexailab/review.php'));
}
$track = $DB->get_record('local_nexailab_track', ['id' => $project->trackid], '*', MUST_EXIST);
$learner = core_user::get_user((int) $project->userid, '*', MUST_EXIST);
$rubric = projects::rubric($track);

$url = new moodle_url('/local/nexailab/review_project.php', ['id' => $id]);
$PAGE->set_url($url);
$PAGE->set_title(get_string('review_project_title', 'local_nexailab'));
local_nexailab_setup_page($PAGE);

$backurl = new moodle_url('/local/nexailab/review.php');
$canreview = $project->status === 'submitted';

if ($canreview && optional_param('publish', '', PARAM_ALPHA) !== '' && confirm_sesskey()) {
    $action = required_param('publish', PARAM_ALPHA);
    if (!in_array($action, ['publish', 'revision'], true)) {
        throw new moodle_exception('invalidscore', 'local_nexailab');
    }

    $scores = [];
    $stored = [];
    foreach ($rubric as $c) {
        $raw = optional_param('score_' . $c['key'], '', PARAM_RAW_TRIMMED);
        if ($raw === '' || !is_numeric($raw) || (int) $raw < 0 || (int) $raw > 100) {
            if ($action === 'publish') {
                redirect($url, get_string('invalidscore', 'local_nexailab'), null, \core\output\notification::NOTIFY_ERROR);
            }
            $raw = 0;
        }
        $scores[$c['key']] = (int) $raw;
        $stored[$c['key']] = [
            'score' => (int) $raw,
            'comment' => optional_param('comment_' . $c['key'], '', PARAM_TEXT),
        ];
    }

    $project->rubricjson = json_encode($stored, JSON_UNESCAPED_UNICODE);
    $project->score = projects::weighted_total($rubric, $scores);
    $project->feedback = optional_param('feedback', '', PARAM_TEXT);
    $project->reviewerid = (int) $USER->id;
    $project->timereviewed = time();
    $project->timemodified = time();
    $project->status = $action === 'publish' ? 'reviewed' : 'needsrevision';
    $DB->update_record('local_nexailab_project', $project);

    redirect($backurl, get_string($action === 'publish' ? 'reviewsaved' : 'revisionrequested', 'local_nexailab'), null,
        \core\output\notification::NOTIFY_SUCCESS);
}

$rows = project_view::rubric_rows($project, $track);
if ($canreview) {
    // Reviewer starts from blank scores.
    foreach ($rows as &$row) {
        $row['score'] = '';
        $row['comment'] = '';
    }
    unset($row);
}

$data = local_nexailab_chrome_context(
    'review',
    get_string('review_project_title', 'local_nexailab'),
    fullname($learner) . ' - ' . format_string($track->title)
);
$data += [
    'backurl' => $backurl->out(false),
    'posturl' => $url->out(false),
    'sesskey' => sesskey(),
    'projectid' => (int) $project->id,
    'statuslabel' => projects::status_label($project->status),
    'statusclass' => projects::status_class($project->status),
    'canreview' => $canreview,
    'alreadyreviewed' => !$canreview,
    'rows' => $rows,
    'finalscore' => (int) $project->score,
    'hasfinal' => in_array($project->status, ['reviewed', 'needsrevision'], true),
    'feedback' => $canreview ? '' : (string) $project->feedback,
    'aienabled' => llm::is_configured(),
    'evidence' => project_view::evidence($project),
];

$PAGE->requires->js_call_amd('local_nexailab/review', 'init', [[
    'projectid' => (int) $project->id,
    'labels' => [
        'drafting' => get_string('aidrafting', 'local_nexailab'),
        'draft' => get_string('aidraft', 'local_nexailab'),
    ],
]]);

echo $OUTPUT->header();
echo $OUTPUT->render_from_template('local_nexailab/review_project', $data);
echo $OUTPUT->footer();
