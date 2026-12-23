<?php
// This file is part of Moodle - http://moodle.org/
/**
 * Learner capstone workspace: evidence form, submission gate and review result.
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

use local_nexailab\form\project_form;
use local_nexailab\local\project_view;
use local_nexailab\local\projects;

$trackid = required_param('trackid', PARAM_INT);
$track = projects::get_track($trackid);
$userid = (int) $USER->id;
$project = $track ? projects::get_project($userid, $trackid) : null;
if (!$track || !$project) {
    redirect(new moodle_url('/local/nexailab/index.php'));
}

$url = new moodle_url('/local/nexailab/project.php', ['trackid' => $trackid]);
$PAGE->set_url($url);
$PAGE->set_title(format_string($track->title));
local_nexailab_setup_page($PAGE);

$editable = projects::is_editable($project) && has_capability('local/nexailab:submitproject', $context);
$fmoptions = project_form::filemanager_options();
$form = null;

if ($editable) {
    $form = new project_form($url->out(false));

    if ($data = $form->get_data()) {
        $data = file_postupdate_standard_filemanager($data, 'unhappyproof', $fmoptions, $context,
            'local_nexailab', 'unhappyproof', (int) $project->id);

        $milestones = [];
        foreach (projects::MILESTONES as $key) {
            if (!empty($data->{'ms_' . $key})) {
                $milestones[] = $key;
            }
        }
        $unhappy = [];
        foreach (projects::UNHAPPY as $key) {
            $unhappy[$key] = (string) ($data->{'unhappy_' . $key} ?? '');
        }
        $project = projects::save_fields($project, [
            'milestones' => $milestones,
            'promptlog' => $data->promptlog,
            'unhappy' => $unhappy,
            'walkthroughurl' => $data->walkthroughurl,
            'readme' => $data->readme,
            'repourl' => $data->repourl,
            'demourl' => $data->demourl,
        ]);

        if (!empty($data->submitreview)) {
            $missing = projects::missing_for_project($project);
            if ($missing) {
                $list = implode('; ', array_map(static function ($key) {
                    return get_string($key, 'local_nexailab');
                }, $missing));
                redirect($url, get_string('evidencemissing', 'local_nexailab', $list), null,
                    \core\output\notification::NOTIFY_ERROR);
            }
            projects::mark_submitted($project);
            redirect($url, get_string('projectsubmitted', 'local_nexailab'), null,
                \core\output\notification::NOTIFY_SUCCESS);
        }
        redirect($url, get_string('draftsaved', 'local_nexailab'), null,
            \core\output\notification::NOTIFY_SUCCESS);
    }

    $unhappy = projects::unhappy($project);
    $defaults = new stdClass();
    $defaults->trackid = $trackid;
    $defaults->promptlog = $project->promptlog;
    $defaults->walkthroughurl = $project->walkthroughurl;
    $defaults->readme = $project->readme;
    $defaults->repourl = $project->repourl;
    $defaults->demourl = $project->demourl;
    foreach (projects::MILESTONES as $key) {
        $defaults->{'ms_' . $key} = in_array($key, projects::milestones($project), true) ? 1 : 0;
    }
    foreach (projects::UNHAPPY as $key) {
        $defaults->{'unhappy_' . $key} = $unhappy[$key] ?? '';
    }
    $defaults = file_prepare_standard_filemanager($defaults, 'unhappyproof', $fmoptions, $context,
        'local_nexailab', 'unhappyproof', (int) $project->id);
    $form->set_data($defaults);
}

$reviewed = $project->status === 'reviewed';
$data = local_nexailab_chrome_context('hub', format_string($track->title), get_string('project_title', 'local_nexailab'));
$data += [
    'huburl' => (new moodle_url('/local/nexailab/index.php'))->out(false),
    'trackurl' => (new moodle_url('/local/nexailab/track.php', ['id' => $trackid]))->out(false),
    'statuslabel' => projects::status_label($project->status),
    'statusclass' => projects::status_class($project->status),
    'editable' => $editable,
    'formhtml' => $form ? $form->render() : '',
    'readonly' => !$editable,
    'needsrevision' => $project->status === 'needsrevision',
    'reviewed' => $reviewed,
    'waiting' => $project->status === 'submitted',
    'feedback' => (string) $project->feedback,
    'hasfeedback' => trim((string) $project->feedback) !== '',
    'score' => (int) $project->score,
    'reviewedon' => $reviewed ? get_string('reviewedon', 'local_nexailab',
        userdate((int) $project->timereviewed, get_string('strftimedatetimeshort', 'langconfig'))) : '',
    'rubricrows' => ($reviewed || $project->status === 'needsrevision') ? project_view::rubric_rows($project, $track) : [],
    'showrubric' => $reviewed,
    'evidence' => project_view::evidence($project),
];

echo $OUTPUT->header();
echo $OUTPUT->render_from_template('local_nexailab/project', $data);
echo $OUTPUT->footer();
