<?php
// This file is part of Moodle - http://moodle.org/
/**
 * Template context builders for showing a project and its review.
 *
 * @package    local_nexailab
 * @copyright  2026 Nex Academy
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

namespace local_nexailab\local;

defined('MOODLE_INTERNAL') || die();

/**
 * Read-only presentation helpers.
 */
class project_view {

    /**
     * Evidence the learner submitted.
     *
     * @param \stdClass $project
     * @return array
     */
    public static function evidence(\stdClass $project): array {
        $done = projects::milestones($project);
        $milestones = [];
        foreach (projects::MILESTONES as $key) {
            $milestones[] = [
                'label' => get_string('milestone_' . $key, 'local_nexailab'),
                'done' => in_array($key, $done, true),
            ];
        }

        $unhappy = projects::unhappy($project);
        $tests = [];
        foreach (projects::UNHAPPY as $key) {
            $tests[] = [
                'label' => get_string('unhappy_' . $key, 'local_nexailab'),
                'text' => (string) ($unhappy[$key] ?? ''),
            ];
        }

        $context = \context_system::instance();
        $files = [];
        $fs = get_file_storage();
        foreach ($fs->get_area_files($context->id, 'local_nexailab', 'unhappyproof', $project->id, 'filename', false) as $file) {
            $files[] = [
                'name' => $file->get_filename(),
                'url' => \moodle_url::make_pluginfile_url(
                    $context->id, 'local_nexailab', 'unhappyproof', $project->id,
                    $file->get_filepath(), $file->get_filename(), true
                )->out(false),
            ];
        }

        return [
            'milestones' => $milestones,
            'promptlog' => (string) $project->promptlog,
            'tests' => $tests,
            'files' => $files,
            'hasfiles' => !empty($files),
            'walkthroughurl' => (string) $project->walkthroughurl,
            'haswalkthrough' => $project->walkthroughurl !== '',
            'readme' => (string) $project->readme,
            'hasreadme' => trim((string) $project->readme) !== '',
            'repourl' => (string) $project->repourl,
            'hasrepo' => $project->repourl !== '',
            'demourl' => (string) $project->demourl,
            'hasdemo' => $project->demourl !== '',
        ];
    }

    /**
     * Stored rubric scores as rows.
     *
     * @param \stdClass $project
     * @param \stdClass $track
     * @return array
     */
    public static function rubric_rows(\stdClass $project, \stdClass $track): array {
        $stored = json_decode((string) $project->rubricjson, true);
        $stored = is_array($stored) ? $stored : [];
        $rows = [];
        foreach (projects::rubric($track) as $criterion) {
            $entry = $stored[$criterion['key']] ?? [];
            $rows[] = [
                'key' => $criterion['key'],
                'label' => $criterion['label'],
                'hint' => $criterion['hint'],
                'weight' => (int) $criterion['weight'],
                'score' => isset($entry['score']) ? (int) $entry['score'] : 0,
                'comment' => (string) ($entry['comment'] ?? ''),
            ];
        }
        return $rows;
    }
}
