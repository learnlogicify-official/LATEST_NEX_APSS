<?php
// This file is part of Moodle - http://moodle.org/
/**
 * Capstone tracks and projects repository, including the submission gate.
 *
 * @package    local_nexailab
 * @copyright  2026 Nex Academy
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

namespace local_nexailab\local;

defined('MOODLE_INTERNAL') || die();

/**
 * Data access and rules for capstones.
 */
class projects {

    /** Milestones every capstone passes through. */
    public const MILESTONES = ['spec', 'build', 'unhappy', 'walkthrough'];

    /** The three mandatory unhappy path tests. */
    public const UNHAPPY = ['empty', 'injection', 'missing'];

    public const MIN_PROMPTLOG = 200;
    public const MIN_UNHAPPY_NOTE = 20;
    public const MIN_README = 150;

    /**
     * Enabled tracks in display order.
     *
     * @return \stdClass[]
     */
    public static function tracks(bool $enabledonly = true): array {
        global $DB;
        return array_values($DB->get_records(
            'local_nexailab_track',
            $enabledonly ? ['enabled' => 1] : null,
            'sortorder ASC, id ASC'
        ));
    }

    /**
     * @param int $id
     */
    public static function get_track(int $id): ?\stdClass {
        global $DB;
        $rec = $DB->get_record('local_nexailab_track', ['id' => $id, 'enabled' => 1]);
        return $rec ?: null;
    }

    /**
     * @param \stdClass $track
     * @return array
     */
    public static function features(\stdClass $track): array {
        $data = json_decode((string) $track->featuresjson, true);
        return is_array($data) ? $data : [];
    }

    /**
     * @param \stdClass $track
     * @return array
     */
    public static function rubric(\stdClass $track): array {
        $data = json_decode((string) $track->rubricjson, true);
        return is_array($data) ? $data : [];
    }

    /**
     * @param int $userid
     * @param int $trackid
     */
    public static function get_project(int $userid, int $trackid): ?\stdClass {
        global $DB;
        $rec = $DB->get_record('local_nexailab_project', ['userid' => $userid, 'trackid' => $trackid]);
        return $rec ?: null;
    }

    /**
     * @param int $id
     */
    public static function get_project_by_id(int $id): ?\stdClass {
        global $DB;
        $rec = $DB->get_record('local_nexailab_project', ['id' => $id]);
        return $rec ?: null;
    }

    /**
     * All of a user's projects keyed by track id.
     *
     * @param int $userid
     * @return \stdClass[]
     */
    public static function user_projects(int $userid): array {
        global $DB;
        $out = [];
        foreach ($DB->get_records('local_nexailab_project', ['userid' => $userid]) as $p) {
            $out[(int) $p->trackid] = $p;
        }
        return $out;
    }

    /**
     * A project the learner is still working on (draft, submitted or sent back).
     *
     * @param int $userid
     */
    public static function active_project(int $userid): ?\stdClass {
        global $DB;
        [$insql, $params] = $DB->get_in_or_equal(['draft', 'submitted', 'needsrevision'], SQL_PARAMS_NAMED);
        $params['u'] = $userid;
        $rows = $DB->get_records_select('local_nexailab_project', "userid = :u AND status {$insql}", $params, 'timemodified DESC', '*', 0, 1);
        return $rows ? reset($rows) : null;
    }

    /**
     * Start a project, enforcing the drill gate and one active project at a time.
     *
     * @param int $userid
     * @param int $trackid
     * @return \stdClass
     * @throws \moodle_exception
     */
    public static function start(int $userid, int $trackid): \stdClass {
        global $DB;

        if (!self::get_track($trackid)) {
            throw new \moodle_exception('notracks', 'local_nexailab');
        }
        $existing = self::get_project($userid, $trackid);
        if ($existing) {
            return $existing;
        }
        if (!drills::capstones_unlocked($userid)) {
            throw new \moodle_exception('capstoneblocked', 'local_nexailab');
        }
        if (self::active_project($userid)) {
            throw new \moodle_exception('trackalreadyactive', 'local_nexailab');
        }

        $now = time();
        $id = $DB->insert_record('local_nexailab_project', (object) [
            'userid' => $userid,
            'trackid' => $trackid,
            'status' => 'draft',
            'milestonesjson' => '[]',
            'promptlog' => '',
            'unhappyjson' => '{}',
            'walkthroughurl' => '',
            'readme' => '',
            'repourl' => '',
            'demourl' => '',
            'timecreated' => $now,
            'timemodified' => $now,
        ]);
        return self::get_project_by_id($id);
    }

    /**
     * Whether the learner may still edit this project.
     *
     * @param \stdClass $project
     */
    public static function is_editable(\stdClass $project): bool {
        return in_array($project->status, ['draft', 'needsrevision'], true);
    }

    /**
     * @param \stdClass $project
     * @return string[] ticked milestone keys
     */
    public static function milestones(\stdClass $project): array {
        $data = json_decode((string) $project->milestonesjson, true);
        return is_array($data) ? array_values(array_intersect(self::MILESTONES, $data)) : [];
    }

    /**
     * @param \stdClass $project
     * @return array key => text
     */
    public static function unhappy(\stdClass $project): array {
        $data = json_decode((string) $project->unhappyjson, true);
        return is_array($data) ? $data : [];
    }

    /**
     * How many proof files the project has.
     *
     * @param int $projectid
     */
    public static function proof_file_count(int $projectid): int {
        $fs = get_file_storage();
        $files = $fs->get_area_files(\context_system::instance()->id, 'local_nexailab', 'unhappyproof', $projectid, 'id', false);
        return count($files);
    }

    /**
     * Mandatory evidence still missing (the submission gate).
     *
     * Pure given its inputs so it can be unit tested.
     *
     * @param array $data milestones[], promptlog, unhappy[], walkthroughurl, readme
     * @param int $proofcount number of uploaded proof files
     * @return string[] lang string keys describing what is missing
     */
    public static function missing_evidence(array $data, int $proofcount): array {
        $missing = [];

        $ticked = array_intersect(self::MILESTONES, $data['milestones'] ?? []);
        if (count($ticked) < count(self::MILESTONES)) {
            $missing[] = 'missing_milestones';
        }
        if (\core_text::strlen(trim((string) ($data['promptlog'] ?? ''))) < self::MIN_PROMPTLOG) {
            $missing[] = 'missing_promptlog';
        }
        $notes = $data['unhappy'] ?? [];
        foreach (self::UNHAPPY as $key) {
            if (\core_text::strlen(trim((string) ($notes[$key] ?? ''))) < self::MIN_UNHAPPY_NOTE) {
                $missing[] = 'missing_unhappy';
                break;
            }
        }
        if ($proofcount < 1) {
            $missing[] = 'missing_proof';
        }
        $url = trim((string) ($data['walkthroughurl'] ?? ''));
        $hasurl = $url !== '' && (bool) preg_match('#^https?://\S+$#i', $url);
        $hasreadme = \core_text::strlen(trim((string) ($data['readme'] ?? ''))) >= self::MIN_README;
        if (!$hasurl && !$hasreadme) {
            $missing[] = 'missing_walkthrough';
        }
        return $missing;
    }

    /**
     * Gate check for a stored project.
     *
     * @param \stdClass $project
     * @return string[]
     */
    public static function missing_for_project(\stdClass $project): array {
        return self::missing_evidence([
            'milestones' => self::milestones($project),
            'promptlog' => $project->promptlog,
            'unhappy' => self::unhappy($project),
            'walkthroughurl' => $project->walkthroughurl,
            'readme' => $project->readme,
        ], self::proof_file_count((int) $project->id));
    }

    /**
     * Persist learner-edited fields.
     *
     * @param \stdClass $project
     * @param array $fields
     */
    public static function save_fields(\stdClass $project, array $fields): \stdClass {
        global $DB;

        $project->milestonesjson = json_encode(array_values(array_intersect(self::MILESTONES, $fields['milestones'] ?? [])));
        $project->promptlog = (string) ($fields['promptlog'] ?? '');
        $unhappy = [];
        foreach (self::UNHAPPY as $key) {
            $unhappy[$key] = (string) ($fields['unhappy'][$key] ?? '');
        }
        $project->unhappyjson = json_encode($unhappy, JSON_UNESCAPED_UNICODE);
        $project->walkthroughurl = (string) ($fields['walkthroughurl'] ?? '');
        $project->readme = (string) ($fields['readme'] ?? '');
        $project->repourl = (string) ($fields['repourl'] ?? '');
        $project->demourl = (string) ($fields['demourl'] ?? '');
        $project->timemodified = time();
        $DB->update_record('local_nexailab_project', $project);
        return $project;
    }

    /**
     * Mark a project as submitted. Callers must have checked the gate.
     *
     * @param \stdClass $project
     */
    public static function mark_submitted(\stdClass $project): void {
        global $DB;
        $project->status = 'submitted';
        $project->timesubmitted = time();
        $project->timemodified = time();
        $DB->update_record('local_nexailab_project', $project);
    }

    /**
     * Weighted total from per-criterion scores.
     *
     * @param array $rubric criteria with key + weight
     * @param array $scores key => 0-100
     */
    public static function weighted_total(array $rubric, array $scores): int {
        $total = 0.0;
        $weights = 0;
        foreach ($rubric as $criterion) {
            $weight = (int) $criterion['weight'];
            $weights += $weight;
            $total += max(0, min(100, (int) ($scores[$criterion['key']] ?? 0))) * $weight;
        }
        return $weights > 0 ? (int) round($total / $weights) : 0;
    }

    /**
     * Human label for a status.
     *
     * @param string $status
     */
    public static function status_label(string $status): string {
        $known = ['draft', 'submitted', 'reviewed', 'needsrevision'];
        return get_string('status_' . (in_array($status, $known, true) ? $status : 'notstarted'), 'local_nexailab');
    }

    /**
     * Pill modifier for a status.
     *
     * @param string $status
     */
    public static function status_class(string $status): string {
        return [
            'draft' => 'nxa-pill--info',
            'submitted' => 'nxa-pill--warn',
            'reviewed' => 'nxa-pill--ok',
            'needsrevision' => 'nxa-pill--bad',
        ][$status] ?? '';
    }
}
