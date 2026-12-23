<?php
// This file is part of Moodle - http://moodle.org/
/**
 * Contest CRUD and listing helpers.
 *
 * @package   local_nexcontest
 * @copyright 2026 NexAcademy
 * @license   http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

namespace local_nexcontest\local;

defined('MOODLE_INTERNAL') || die();

require_once(__DIR__ . '/../../lib.php');

/**
 * Contest management.
 */
class manager {

    public const FORMAT_FLAT = 'flat_icpc';
    public const FORMAT_STAGE = 'stage_round';

    /**
     * @param int $contestid
     * @return \stdClass
     */
    public static function require_contest(int $contestid): \stdClass {
        global $DB;
        $contest = $DB->get_record('local_nexcontest_contest', ['id' => $contestid]);
        if (!$contest) {
            throw new \moodle_exception('contestnotfound', 'local_nexcontest');
        }
        return $contest;
    }

    /**
     * Compute effective phase for a contest record.
     *
     * @param \stdClass $contest
     * @return string
     */
    public static function phase(\stdClass $contest): string {
        return local_nexcontest_phase($contest);
    }

    /**
     * Whether submissions are allowed right now.
     *
     * @param \stdClass $contest
     * @return bool
     */
    public static function is_submission_open(\stdClass $contest): bool {
        if (($contest->status ?? '') !== 'published') {
            return false;
        }
        return self::phase($contest) === 'live';
    }

    /**
     * Whether problem statements / IDE / list are visible to this user.
     * Managers always; students only while the contest is live.
     *
     * @param \stdClass $contest
     * @return bool
     */
    public static function can_access_problems(\stdClass $contest): bool {
        if (has_capability('local/nexcontest:manage', \context_system::instance())) {
            return true;
        }
        if (($contest->status ?? '') !== 'published') {
            return false;
        }
        return self::phase($contest) === 'live';
    }

    /**
     * Throw if students must not see or attempt problems yet / anymore.
     *
     * @param \stdClass $contest
     */
    public static function require_problem_access(\stdClass $contest): void {
        if (self::can_access_problems($contest)) {
            return;
        }
        $phase = self::phase($contest);
        if ($phase === 'upcoming') {
            throw new \moodle_exception('contestnotstarted', 'local_nexcontest');
        }
        if ($phase === 'past') {
            throw new \moodle_exception('contestended', 'local_nexcontest');
        }
        throw new \moodle_exception('contestnotopen', 'local_nexcontest');
    }

    /**
     * Whether scoreboard is frozen for viewers (except managers).
     * Always frozen after contest end; during live uses freezeseconds before end.
     *
     * @param \stdClass $contest
     * @param bool $ismanager
     * @return bool
     */
    public static function is_frozen(\stdClass $contest, bool $ismanager = false): bool {
        if ($ismanager) {
            return false;
        }
        $phase = self::phase($contest);
        if ($phase === 'past') {
            return true;
        }
        $freeze = (int) ($contest->freezeseconds ?? 0);
        $end = (int) ($contest->timeend ?? 0);
        if ($freeze <= 0 || $end <= 0) {
            return false;
        }
        if ($phase !== 'live') {
            return false;
        }
        return time() >= ($end - $freeze);
    }

    /**
     * List contests for lobby tabs.
     *
     * @param string $tab upcoming|live|past|all
     * @param int $userid
     * @param bool $includdrafts
     * @return array
     */
    public static function list_contests(string $tab, int $userid, bool $includdrafts = false): array {
        global $DB;

        $rows = $DB->get_records('local_nexcontest_contest', null, 'timestart DESC');
        $out = [];
        foreach ($rows as $row) {
            if (!$includdrafts && ($row->status === 'draft' || $row->status === 'cancelled')) {
                continue;
            }
            $phase = self::phase($row);
            if ($tab !== 'all') {
                if ($tab === 'upcoming' && $phase !== 'upcoming') {
                    continue;
                }
                if ($tab === 'live' && $phase !== 'live') {
                    continue;
                }
                if ($tab === 'past' && $phase !== 'past') {
                    continue;
                }
            }
            $out[] = self::export_summary($row, $userid);
        }
        return $out;
    }

    /**
     * Summary card payload.
     *
     * @param \stdClass $contest
     * @param int $userid
     * @return array
     */
    public static function export_summary(\stdClass $contest, int $userid = 0): array {
        global $DB;

        $phase = self::phase($contest);
        $problemcount = (int) $DB->count_records('local_nexcontest_problem', ['contestid' => $contest->id]);
        $stagecount = (int) $DB->count_records('local_nexcontest_stage', ['contestid' => $contest->id]);
        $regs = (int) $DB->count_records('local_nexcontest_entrant', ['contestid' => $contest->id]);
        $registered = false;
        $mysolved = 0;
        $myscore = 0;
        $myrank = 0;
        if ($userid > 0) {
            $ent = $DB->get_record('local_nexcontest_entrant', [
                'contestid' => $contest->id,
                'userid' => $userid,
            ]);
            if ($ent) {
                $registered = true;
                $mysolved = (int) $ent->solved;
                $myscore = (int) ($ent->score ?? 0);
                $myrank = (int) $ent->rankcache;
            }
        }

        $duration = max(0, (int) $contest->timeend - (int) $contest->timestart);

        return [
            'id' => (int) $contest->id,
            'name' => (string) $contest->name,
            'slug' => (string) $contest->slug,
            'summary' => (string) ($contest->summary ?? ''),
            'format' => (string) $contest->format,
            'formatlabel' => $contest->format === self::FORMAT_STAGE
                ? get_string('format_stage', 'local_nexcontest')
                : get_string('format_flat', 'local_nexcontest'),
            'visibility' => (string) $contest->visibility,
            'status' => (string) $contest->status,
            'phase' => $phase,
            'timestart' => (int) $contest->timestart,
            'timeend' => (int) $contest->timeend,
            'duration' => $duration,
            'freezeseconds' => (int) $contest->freezeseconds,
            'penaltyminutes' => (int) $contest->penaltyminutes,
            'shieldenabled' => !empty($contest->shieldenabled),
            'blockclipboard' => !empty($contest->blockclipboard),
            'problemcount' => $problemcount,
            'stagecount' => $stagecount,
            'registrations' => $regs,
            'registered' => $registered,
            'mysolved' => $mysolved,
            'myscore' => $myscore,
            'myrank' => $myrank,
            'url' => (new \moodle_url('/local/nexcontest/contest.php', ['id' => $contest->id]))->out(false),
            'standingsurl' => (new \moodle_url('/local/nexcontest/standings.php', ['id' => $contest->id]))->out(false),
            'canenter' => $registered && $phase === 'live',
            'canregister' => !$registered && $contest->status === 'published' && in_array($phase, ['upcoming', 'live'], true),
        ];
    }

    /**
     * Full contest payload for workspace.
     *
     * @param int $contestid
     * @param int $userid
     * @return array
     */
    public static function export_contest(int $contestid, int $userid): array {
        global $DB;

        $contest = self::require_contest($contestid);
        $summary = self::export_summary($contest, $userid);
        $context = \context_system::instance();
        $ismanager = has_capability('local/nexcontest:manage', $context);

        $entrant = null;
        if ($userid > 0) {
            $ent = $DB->get_record('local_nexcontest_entrant', [
                'contestid' => $contestid,
                'userid' => $userid,
            ]);
            if ($ent && (string) $ent->status !== 'preview') {
                // Keep stage locks in sync whenever contest payload is loaded.
                $maxstage = stages::recompute_unlock($contestid, $userid);
                $ent->maxstage = $maxstage;
            }
            if ($ent) {
                $entrant = [
                    'id' => (int) $ent->id,
                    'status' => (string) $ent->status,
                    'solved' => (int) $ent->solved,
                    'score' => (int) ($ent->score ?? 0),
                    'penalty' => (int) $ent->penalty,
                    'rank' => (int) $ent->rankcache,
                    'maxstage' => (int) $ent->maxstage,
                    'shieldavailable' => !empty($ent->shieldavailable) && !empty($contest->shieldenabled),
                ];
            } else if ($ismanager) {
                $entrant = [
                    'id' => 0,
                    'status' => 'preview',
                    'solved' => 0,
                    'score' => 0,
                    'penalty' => 0,
                    'rank' => 0,
                    'maxstage' => 9999,
                    'shieldavailable' => false,
                ];
            }
        }

        $stages = stages::list_for_contest($contestid, $userid, $contest);
        $now = time();
        $timeleft = 0;
        if ($summary['phase'] === 'live' && (int) $contest->timeend > 0) {
            $timeleft = max(0, (int) $contest->timeend - $now);
        } else if ($summary['phase'] === 'upcoming' && (int) $contest->timestart > 0) {
            $timeleft = max(0, (int) $contest->timestart - $now);
        }

        return array_merge($summary, [
            'ruleshtml' => (string) ($contest->ruleshtml ?? ''),
            'servertime' => $now,
            'timeleft' => $timeleft,
            'frozen' => self::is_frozen($contest, $ismanager),
            'submissionopen' => self::is_submission_open($contest),
            'problemsvisible' => self::can_access_problems($contest),
            'entrant' => $entrant,
            'stages' => $stages,
            'ismanager' => $ismanager,
        ]);
    }

    /**
     * Register a user for a contest.
     *
     * @param int $contestid
     * @param int $userid
     * @return array
     */
    public static function register(int $contestid, int $userid): array {
        global $DB;

        $contest = self::require_contest($contestid);
        if (($contest->status ?? '') !== 'published') {
            throw new \moodle_exception('contestnotopen', 'local_nexcontest');
        }
        $phase = self::phase($contest);
        if (!in_array($phase, ['upcoming', 'live'], true)) {
            throw new \moodle_exception('contestnotopen', 'local_nexcontest');
        }

        $existing = $DB->get_record('local_nexcontest_entrant', [
            'contestid' => $contestid,
            'userid' => $userid,
        ]);
        if ($existing) {
            return self::export_contest($contestid, $userid);
        }

        $now = time();
        $DB->insert_record('local_nexcontest_entrant', (object) [
            'contestid' => $contestid,
            'userid' => $userid,
            'status' => 'registered',
            'solved' => 0,
            'score' => 0,
            'penalty' => 0,
            'lasacceptedat' => 0,
            'rankcache' => 0,
            'maxstage' => 1,
            'shieldavailable' => !empty($contest->shieldenabled) ? 1 : 0,
            'timeregistered' => $now,
            'timemodified' => $now,
        ]);

        return self::export_contest($contestid, $userid);
    }

    /**
     * Create or update contest metadata.
     *
     * @param array $data
     * @param int $userid
     * @return int contest id
     */
    public static function save_contest(array $data, int $userid): int {
        global $DB;

        $id = (int) ($data['id'] ?? 0);
        $name = trim((string) ($data['name'] ?? ''));
        $slug = trim((string) ($data['slug'] ?? ''));
        if ($name === '') {
            throw new \invalid_parameter_exception('Missing contest name');
        }
        if ($slug === '') {
            $slug = self::slugify($name);
        }
        $slug = self::slugify($slug);

        $format = (string) ($data['format'] ?? self::FORMAT_FLAT);
        if (!in_array($format, [self::FORMAT_FLAT, self::FORMAT_STAGE], true)) {
            $format = self::FORMAT_FLAT;
        }

        $timestart = (int) ($data['timestart'] ?? 0);
        $timeend = (int) ($data['timeend'] ?? 0);
        if ($timestart > 0 && $timeend > 0 && $timeend <= $timestart) {
            throw new \moodle_exception('invalidtimes', 'local_nexcontest');
        }

        $existing = $DB->get_record('local_nexcontest_contest', ['slug' => $slug]);
        if ($existing && (int) $existing->id !== $id) {
            throw new \moodle_exception('slugtaken', 'local_nexcontest');
        }

        $now = time();
        $record = (object) [
            'name' => $name,
            'slug' => $slug,
            'summary' => (string) ($data['summary'] ?? ''),
            'ruleshtml' => (string) ($data['ruleshtml'] ?? ''),
            'format' => $format,
            'visibility' => in_array(($data['visibility'] ?? 'public'), ['public', 'private'], true)
                ? $data['visibility'] : 'public',
            'status' => in_array(($data['status'] ?? 'draft'), ['draft', 'published', 'cancelled'], true)
                ? $data['status'] : 'draft',
            'timestart' => $timestart,
            'timeend' => $timeend,
            'freezeseconds' => max(0, (int) ($data['freezeseconds'] ?? (int) get_config('local_nexcontest', 'defaultfreeze'))),
            'penaltyminutes' => max(0, (int) ($data['penaltyminutes'] ?? (int) get_config('local_nexcontest', 'defaultpenalty'))),
            'shieldenabled' => !empty($data['shieldenabled']) ? 1 : 0,
            'blockclipboard' => !empty($data['blockclipboard']) ? 1 : 0,
            'timemodified' => $now,
        ];

        if ($id > 0) {
            $record->id = $id;
            $DB->update_record('local_nexcontest_contest', $record);
            return $id;
        }

        $record->createdby = $userid;
        $record->timecreated = $now;
        return (int) $DB->insert_record('local_nexcontest_contest', $record);
    }

    /**
     * @param string $text
     * @return string
     */
    public static function slugify(string $text): string {
        $text = strtolower(trim($text));
        $text = preg_replace('/[^a-z0-9]+/', '-', $text) ?? '';
        $text = trim($text, '-');
        if ($text === '') {
            $text = 'contest-' . time();
        }
        return substr($text, 0, 100);
    }

    /**
     * Ensure a default stage exists for stage contests / flat mapping.
     *
     * @param int $contestid
     * @return int stage id
     */
    public static function ensure_default_stage(int $contestid): int {
        global $DB;
        $stage = $DB->get_record('local_nexcontest_stage', [
            'contestid' => $contestid,
            'stageno' => 1,
        ]);
        if ($stage) {
            return (int) $stage->id;
        }
        return (int) $DB->insert_record('local_nexcontest_stage', (object) [
            'contestid' => $contestid,
            'stageno' => 1,
            'name' => 'Stage 1',
            'unlockcount' => 0,
            'sortorder' => 1,
        ]);
    }
}
