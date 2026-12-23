<?php
// This file is part of Moodle - http://moodle.org/
/**
 * Stage unlock and progress helpers.
 *
 * @package   local_nexcontest
 * @copyright 2026 NexAcademy
 * @license   http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

namespace local_nexcontest\local;

defined('MOODLE_INTERNAL') || die();

/**
 * Stage path logic.
 *
 * Unlock rule (stage_round):
 * - Stage 1 is always open.
 * - Stage N (N>1) opens only when the entrant has enough ACCEPTED solves in stage N-1.
 * - The required count is stage N's unlockcount. If unlockcount is 0, all problems
 *   in the previous stage must be solved (at least 1 if the previous stage is empty).
 * - Managers who are registered entrants follow the same locks (no free bypass).
 */
class stages {

    /**
     * Whether this user should ignore stage locks (manage preview only).
     *
     * @param int $contestid
     * @param int $userid
     * @return bool
     */
    public static function bypass_locks(int $contestid, int $userid): bool {
        if ($userid < 1) {
            return false;
        }
        if (!has_capability('local/nexcontest:manage', \context_system::instance())) {
            return false;
        }
        global $DB;
        $ent = $DB->get_record('local_nexcontest_entrant', [
            'contestid' => $contestid,
            'userid' => $userid,
        ]);
        // Registered managers compete with locks; unregistered managers preview all.
        return !$ent || (string) $ent->status === 'preview';
    }

    /**
     * List stages with unlock state for a user.
     *
     * @param int $contestid
     * @param int $userid
     * @param \stdClass|null $contest
     * @return array
     */
    public static function list_for_contest(int $contestid, int $userid = 0, ?\stdClass $contest = null): array {
        global $DB;

        if ($contest === null) {
            $contest = manager::require_contest($contestid);
        }

        $rows = $DB->get_records('local_nexcontest_stage', ['contestid' => $contestid], 'sortorder ASC, stageno ASC');
        if (!$rows) {
            return [[
                'id' => 0,
                'stageno' => 1,
                'name' => get_string('problems', 'local_nexcontest'),
                'unlockcount' => 0,
                'sortorder' => 1,
                'unlocked' => true,
                'problemcount' => (int) $DB->count_records('local_nexcontest_problem', ['contestid' => $contestid]),
                'solved' => 0,
                'need' => 0,
            ]];
        }

        $isflat = ($contest->format ?? '') === manager::FORMAT_FLAT;
        $maxstage = 1;
        if ($isflat || self::bypass_locks($contestid, $userid)) {
            $maxstage = 9999;
        } else if ($userid > 0) {
            $maxstage = self::compute_max_stage($contestid, $userid, $contest);
            self::persist_maxstage($contestid, $userid, $maxstage);
        }

        $out = [];
        $prevproblemcount = 0;
        foreach ($rows as $row) {
            $stageno = (int) $row->stageno;
            $unlocked = $stageno <= $maxstage;
            $problemcount = (int) $DB->count_records('local_nexcontest_problem', [
                'contestid' => $contestid,
                'stageid' => $row->id,
            ]);
            $need = 0;
            if ($stageno > 1) {
                $need = self::required_solves_for_stage((int) $row->unlockcount, $prevproblemcount);
            }
            $solved = 0;
            if ($userid > 0) {
                $solved = self::solved_in_stage($contestid, $userid, (int) $row->id);
            }
            $out[] = [
                'id' => (int) $row->id,
                'stageno' => $stageno,
                'name' => (string) ($row->name !== '' ? $row->name : get_string('stage', 'local_nexcontest') . ' ' . $stageno),
                'unlockcount' => (int) $row->unlockcount,
                'need' => $need,
                'sortorder' => (int) $row->sortorder,
                'unlocked' => $unlocked,
                'problemcount' => $problemcount,
                'solved' => $solved,
            ];
            $prevproblemcount = $problemcount;
        }
        return $out;
    }

    /**
     * How many previous-stage solves are required to open this stage.
     *
     * @param int $unlockcount Configured on the stage being unlocked
     * @param int $prevproblemcount Problems in the previous stage
     * @return int
     */
    public static function required_solves_for_stage(int $unlockcount, int $prevproblemcount): int {
        if ($unlockcount > 0) {
            return $unlockcount;
        }
        // 0 means “clear the previous stage” (all problems, at least 1).
        return max(1, $prevproblemcount);
    }

    /**
     * Count accepted unique problems in a stage for a user.
     *
     * @param int $contestid
     * @param int $userid
     * @param int $stageid
     * @return int
     */
    public static function solved_in_stage(int $contestid, int $userid, int $stageid): int {
        global $DB;

        if ($stageid < 1 || $userid < 1) {
            return 0;
        }

        $sql = "SELECT COUNT(DISTINCT s.problemid)
                  FROM {local_nexcontest_submission} s
                  JOIN {local_nexcontest_problem} p
                    ON p.contestid = s.contestid AND p.problemid = s.problemid
                 WHERE s.contestid = :c
                   AND s.userid = :u
                   AND s.status = 'ACCEPTED'
                   AND (s.voided IS NULL OR s.voided = 0)
                   AND p.stageid = :st";
        return (int) $DB->get_field_sql($sql, [
            'c' => $contestid,
            'u' => $userid,
            'st' => $stageid,
        ]);
    }

    /**
     * Compute highest unlocked stage number (live, not only from cache).
     *
     * @param int $contestid
     * @param int $userid
     * @param \stdClass|null $contest
     * @return int
     */
    public static function compute_max_stage(int $contestid, int $userid, ?\stdClass $contest = null): int {
        global $DB;

        if ($contest === null) {
            $contest = manager::require_contest($contestid);
        }
        if (($contest->format ?? '') !== manager::FORMAT_STAGE) {
            return 1;
        }
        if (self::bypass_locks($contestid, $userid)) {
            return 9999;
        }

        $stages = array_values($DB->get_records(
            'local_nexcontest_stage',
            ['contestid' => $contestid],
            'stageno ASC, sortorder ASC'
        ));
        if (!$stages) {
            return 1;
        }

        $max = 1;
        $prevsolved = 0;
        $prevproblemcount = 0;

        foreach ($stages as $i => $stage) {
            $stageno = (int) $stage->stageno;
            $problemcount = (int) $DB->count_records('local_nexcontest_problem', [
                'contestid' => $contestid,
                'stageid' => (int) $stage->id,
            ]);

            if ($i === 0 || $stageno <= 1) {
                $max = max($max, $stageno);
                $prevsolved = self::solved_in_stage($contestid, $userid, (int) $stage->id);
                $prevproblemcount = $problemcount;
                continue;
            }

            $need = self::required_solves_for_stage((int) $stage->unlockcount, $prevproblemcount);
            if ($prevsolved >= $need) {
                $max = $stageno;
                $prevsolved = self::solved_in_stage($contestid, $userid, (int) $stage->id);
                $prevproblemcount = $problemcount;
            } else {
                break;
            }
        }

        return $max;
    }

    /**
     * Persist maxstage on entrant row when present.
     *
     * @param int $contestid
     * @param int $userid
     * @param int $max
     */
    protected static function persist_maxstage(int $contestid, int $userid, int $max): void {
        global $DB;
        $ent = $DB->get_record('local_nexcontest_entrant', [
            'contestid' => $contestid,
            'userid' => $userid,
        ]);
        if (!$ent) {
            return;
        }
        if ((int) $ent->maxstage !== $max) {
            $DB->update_record('local_nexcontest_entrant', (object) [
                'id' => (int) $ent->id,
                'maxstage' => $max,
                'timemodified' => time(),
            ]);
        }
    }

    /**
     * Recompute max unlocked stage for an entrant after a submission.
     *
     * @param int $contestid
     * @param int $userid
     * @return int new max stage number
     */
    public static function recompute_unlock(int $contestid, int $userid): int {
        global $DB;

        $contest = manager::require_contest($contestid);
        $ent = $DB->get_record('local_nexcontest_entrant', [
            'contestid' => $contestid,
            'userid' => $userid,
        ]);
        if (!$ent) {
            return 1;
        }

        if (($contest->format ?? '') !== manager::FORMAT_STAGE) {
            if ((int) $ent->maxstage !== 1) {
                $DB->set_field('local_nexcontest_entrant', 'maxstage', 1, ['id' => $ent->id]);
            }
            return 1;
        }

        $max = self::compute_max_stage($contestid, $userid, $contest);
        self::persist_maxstage($contestid, $userid, $max);
        return $max;
    }

    /**
     * Save / replace stages for a contest.
     *
     * @param int $contestid
     * @param array $stages each: stageno, name, unlockcount, sortorder
     */
    public static function save_stages(int $contestid, array $stages): void {
        global $DB;

        $existing = $DB->get_records('local_nexcontest_stage', ['contestid' => $contestid], '', 'id, stageno');
        $keep = [];
        foreach ($stages as $i => $s) {
            $stageno = max(1, (int) ($s['stageno'] ?? ($i + 1)));
            $name = trim((string) ($s['name'] ?? ('Stage ' . $stageno)));
            $unlock = max(0, (int) ($s['unlockcount'] ?? 0));
            $sort = (int) ($s['sortorder'] ?? $stageno);
            $found = null;
            foreach ($existing as $ex) {
                if ((int) $ex->stageno === $stageno) {
                    $found = $ex;
                    break;
                }
            }
            if ($found) {
                $DB->update_record('local_nexcontest_stage', (object) [
                    'id' => (int) $found->id,
                    'name' => $name,
                    'unlockcount' => $unlock,
                    'sortorder' => $sort,
                ]);
                $keep[(int) $found->id] = true;
            } else {
                $id = (int) $DB->insert_record('local_nexcontest_stage', (object) [
                    'contestid' => $contestid,
                    'stageno' => $stageno,
                    'name' => $name,
                    'unlockcount' => $unlock,
                    'sortorder' => $sort,
                ]);
                $keep[$id] = true;
            }
        }

        foreach ($existing as $ex) {
            if (empty($keep[(int) $ex->id])) {
                $DB->set_field('local_nexcontest_problem', 'stageid', 0, [
                    'contestid' => $contestid,
                    'stageid' => $ex->id,
                ]);
                $DB->delete_records('local_nexcontest_stage', ['id' => $ex->id]);
            }
        }
    }

    /**
     * Whether a stage id is unlocked for the user.
     *
     * @param \stdClass $contest
     * @param int $stageid
     * @param int $userid
     * @return bool
     */
    public static function stage_unlocked(\stdClass $contest, int $stageid, int $userid): bool {
        if (($contest->format ?? '') !== manager::FORMAT_STAGE) {
            return true;
        }
        if (self::bypass_locks((int) $contest->id, $userid)) {
            return true;
        }
        if ($stageid < 1) {
            return true;
        }
        global $DB;
        $stage = $DB->get_record('local_nexcontest_stage', [
            'id' => $stageid,
            'contestid' => (int) $contest->id,
        ]);
        if (!$stage) {
            return false;
        }
        $max = self::compute_max_stage((int) $contest->id, $userid, $contest);
        return (int) $stage->stageno <= $max;
    }

    /**
     * Can the user open a given contest problem?
     *
     * @param \stdClass $contest
     * @param \stdClass $cproblem contest problem row
     * @param int $userid
     * @return bool
     */
    public static function problem_unlocked(\stdClass $contest, \stdClass $cproblem, int $userid): bool {
        if (($contest->format ?? '') !== manager::FORMAT_STAGE) {
            return true;
        }
        if (self::bypass_locks((int) $contest->id, $userid)) {
            return true;
        }

        $stageid = (int) ($cproblem->stageid ?? 0);
        // Orphan / unassigned problems sit on stage 1 only.
        if ($stageid < 1) {
            $max = self::compute_max_stage((int) $contest->id, $userid, $contest);
            return $max >= 1;
        }
        return self::stage_unlocked($contest, $stageid, $userid);
    }
}
