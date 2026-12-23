<?php
// This file is part of Moodle - http://moodle.org/
/**
 * ICPC standings computation with difficulty-weighted points.
 *
 * @package   local_nexcontest
 * @copyright 2026 NexAcademy
 * @license   http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

namespace local_nexcontest\local;

defined('MOODLE_INTERNAL') || die();

/**
 * Scoreboard service.
 *
 * Rank order: score DESC, penalty ASC, lasacceptedat ASC, id ASC.
 * Score = sum of contest problem points for each first accepted solve.
 * Penalty = same ICPC minutes + wrongs × penaltyminutes (waived wrongs excluded).
 */
class standings {

    /**
     * Recompute cached solved/score/penalty/rank for one entrant, then refresh ranks.
     *
     * @param int $contestid
     * @param int $userid
     */
    public static function recompute_entrant(int $contestid, int $userid): void {
        global $DB;

        $contest = manager::require_contest($contestid);
        $ent = $DB->get_record('local_nexcontest_entrant', [
            'contestid' => $contestid,
            'userid' => $userid,
        ]);
        if (!$ent) {
            return;
        }

        $start = (int) $contest->timestart;
        $penaltymin = max(0, (int) $contest->penaltyminutes);
        $pointsmap = $DB->get_records_menu(
            'local_nexcontest_problem',
            ['contestid' => $contestid],
            '',
            'problemid, points'
        );

        // First ACCEPTED per problem, counting prior non-accepted (non-waived) attempts.
        $subs = $DB->get_records(
            'local_nexcontest_submission',
            ['contestid' => $contestid, 'userid' => $userid],
            'timecreated ASC, id ASC'
        );

        $solved = 0;
        $score = 0;
        $penalty = 0;
        $lastac = 0;
        $seenac = [];
        $wrongbefore = [];

        // Disqualified entrants stay at zero on the board until reinstated.
        if (($ent->status ?? '') === moderation::STATUS_DQ) {
            $DB->update_record('local_nexcontest_entrant', (object) [
                'id' => (int) $ent->id,
                'solved' => 0,
                'score' => 0,
                'penalty' => 0,
                'lasacceptedat' => 0,
                'timemodified' => time(),
            ]);
            self::refresh_ranks($contestid);
            return;
        }

        foreach ($subs as $sub) {
            if (!empty($sub->voided)) {
                continue;
            }
            $pid = (int) $sub->problemid;
            if (!empty($seenac[$pid])) {
                continue;
            }
            if ($sub->status === 'ACCEPTED') {
                $seenac[$pid] = true;
                $solved++;
                $score += max(0, (int) ($pointsmap[$pid] ?? 0));
                $minutes = max(0, (int) floor(((int) $sub->timecreated - $start) / 60));
                $wrongs = (int) ($wrongbefore[$pid] ?? 0);
                $penalty += $minutes + ($wrongs * $penaltymin);
                $lastac = max($lastac, (int) $sub->timecreated);
            } else {
                // Runtime / compile errors and WA all count toward ICPC wrongs unless waived.
                if (empty($sub->penaltywaived)) {
                    $wrongbefore[$pid] = (int) ($wrongbefore[$pid] ?? 0) + 1;
                }
            }
        }

        $DB->update_record('local_nexcontest_entrant', (object) [
            'id' => (int) $ent->id,
            'solved' => $solved,
            'score' => $score,
            'penalty' => $penalty,
            'lasacceptedat' => $lastac,
            'timemodified' => time(),
        ]);

        self::refresh_ranks($contestid);
    }

    /**
     * Assign rankcache by score, then penalty.
     *
     * @param int $contestid
     */
    public static function refresh_ranks(int $contestid): void {
        global $DB;

        $rows = $DB->get_records_sql(
            "SELECT id, userid, score, penalty, lasacceptedat, rankcache, status
               FROM {local_nexcontest_entrant}
              WHERE contestid = ?
           ORDER BY score DESC, penalty ASC, lasacceptedat ASC, id ASC",
            [$contestid]
        );
        $rank = 0;
        foreach ($rows as $row) {
            if (($row->status ?? '') === moderation::STATUS_DQ) {
                if ((int) $row->rankcache !== 0) {
                    $DB->set_field('local_nexcontest_entrant', 'rankcache', 0, ['id' => $row->id]);
                }
                continue;
            }
            $rank++;
            if ((int) $row->rankcache !== $rank) {
                $DB->set_field('local_nexcontest_entrant', 'rankcache', $rank, ['id' => $row->id]);
            }
        }
    }

    /**
     * Export standings rows. During freeze, other users' post-freeze deltas are hidden.
     *
     * @param int $contestid
     * @param int $viewerid
     * @param int $limit
     * @param int $offset
     * @param string $institution College filter (exact match on user.institution); empty = all
     * @return array
     */
    public static function export(
        int $contestid,
        int $viewerid,
        int $limit = 100,
        int $offset = 0,
        string $institution = ''
    ): array {
        global $DB;

        $contest = manager::require_contest($contestid);
        $ismanager = has_capability('local/nexcontest:manage', \context_system::instance());
        $frozen = manager::is_frozen($contest, $ismanager);
        $freezetime = 0;
        if ($frozen) {
            // After contest end, freeze at end time; during live freeze window use end - freezeseconds.
            $end = (int) ($contest->timeend ?? 0);
            $freeze = (int) ($contest->freezeseconds ?? 0);
            if (manager::phase($contest) === 'past' && $end > 0) {
                $freezetime = $end;
            } else if ($end > 0 && $freeze > 0) {
                $freezetime = $end - $freeze;
            }
        }

        $problems = $DB->get_records('local_nexcontest_problem', ['contestid' => $contestid], 'sortorder ASC');
        $problemmeta = [];
        foreach ($problems as $p) {
            $problemmeta[(int) $p->problemid] = [
                'problemid' => (int) $p->problemid,
                'codeletter' => (string) $p->codeletter,
                'points' => (int) $p->points,
            ];
        }

        // Cap problem columns for huge contests in the board UI (still rank by all solves).
        $boardproblems = array_slice(array_values($problemmeta), 0, 40);

        $institution = trim($institution);
        $sqlparams = ['c' => $contestid];
        // Hide disqualified entrants from the public board (managers still see them below).
        $where = "e.contestid = :c AND e.status <> 'disqualified'";
        if ($institution !== '') {
            $where .= ' AND u.institution = :inst';
            $sqlparams['inst'] = $institution;
        }

        $total = (int) $DB->count_records_sql(
            "SELECT COUNT(1)
               FROM {local_nexcontest_entrant} e
               JOIN {user} u ON u.id = e.userid
              WHERE {$where}",
            $sqlparams
        );
        $entrants = $DB->get_records_sql(
            "SELECT e.*, u.firstname, u.lastname, u.username, u.institution
               FROM {local_nexcontest_entrant} e
               JOIN {user} u ON u.id = e.userid
              WHERE {$where}
           ORDER BY e.score DESC, e.penalty ASC, e.lasacceptedat ASC, e.id ASC",
            $sqlparams,
            $offset,
            $limit
        );

        $rows = [];
        foreach ($entrants as $ent) {
            $uid = (int) $ent->userid;
            $isyou = $uid === $viewerid;
            $cells = self::problem_cells(
                $contestid,
                $uid,
                $boardproblems,
                $frozen && !$isyou ? $freezetime : 0,
                (int) $contest->timestart
            );

            $solved = (int) $ent->solved;
            $score = (int) ($ent->score ?? 0);
            $penalty = (int) $ent->penalty;
            if ($frozen && !$isyou && $freezetime > 0) {
                $snap = self::snapshot_at(
                    $contestid,
                    $uid,
                    $freezetime,
                    (int) $contest->timestart,
                    (int) $contest->penaltyminutes
                );
                $solved = $snap['solved'];
                $score = $snap['score'];
                $penalty = $snap['penalty'];
            }

            $rows[] = [
                'rank' => (int) $ent->rankcache,
                'userid' => $uid,
                'displayname' => fullname($ent),
                'username' => (string) $ent->username,
                'institution' => trim((string) ($ent->institution ?? '')),
                'solved' => $solved,
                'score' => $score,
                'penalty' => $penalty,
                'isyou' => $isyou,
                'cells' => $cells,
            ];
        }

        // Re-rank displayed board when frozen or when filtering by college.
        if ($frozen || $institution !== '') {
            usort($rows, static function ($a, $b) {
                if ($a['score'] !== $b['score']) {
                    return $b['score'] <=> $a['score'];
                }
                if ($a['penalty'] !== $b['penalty']) {
                    return $a['penalty'] <=> $b['penalty'];
                }
                return $a['userid'] <=> $b['userid'];
            });
            $r = $offset;
            foreach ($rows as &$row) {
                $r++;
                $row['rank'] = $r;
            }
            unset($row);
        }

        return [
            'contestid' => $contestid,
            'frozen' => $frozen,
            'total' => $total,
            'offset' => $offset,
            'limit' => $limit,
            'institution' => $institution,
            'institutions' => self::institutions_for_contest($contestid),
            'problems' => $boardproblems,
            'rows' => array_values($rows),
            'servertime' => time(),
        ];
    }

    /**
     * Distinct non-empty colleges (user.institution) among contest entrants.
     *
     * @param int $contestid
     * @return string[]
     */
    public static function institutions_for_contest(int $contestid): array {
        global $DB;
        $rows = $DB->get_records_sql(
            "SELECT DISTINCT u.institution
               FROM {local_nexcontest_entrant} e
               JOIN {user} u ON u.id = e.userid
              WHERE e.contestid = ?
                AND u.institution IS NOT NULL
                AND u.institution <> ''
           ORDER BY u.institution ASC",
            [$contestid]
        );
        $out = [];
        foreach ($rows as $row) {
            $name = trim((string) ($row->institution ?? ''));
            if ($name !== '') {
                $out[] = $name;
            }
        }
        return $out;
    }

    /**
     * Per-problem cell for ICPC scoreboard.
     *
     * @param int $contestid
     * @param int $userid
     * @param array $boardproblems
     * @param int $asof 0 = now; otherwise ignore submissions after this time
     * @param int $start Contest start (for solve minutes)
     * @return array
     */
    protected static function problem_cells(
        int $contestid,
        int $userid,
        array $boardproblems,
        int $asof = 0,
        int $start = 0
    ): array {
        global $DB;

        $params = ['c' => $contestid, 'u' => $userid];
        $timesql = '';
        if ($asof > 0) {
            $timesql = ' AND timecreated <= :asof';
            $params['asof'] = $asof;
        }
        $subs = $DB->get_records_sql(
            "SELECT * FROM {local_nexcontest_submission}
              WHERE contestid = :c AND userid = :u {$timesql}
           ORDER BY timecreated ASC, id ASC",
            $params
        );

        $state = [];
        foreach ($boardproblems as $meta) {
            $state[(int) $meta['problemid']] = [
                'problemid' => (int) $meta['problemid'],
                'codeletter' => $meta['codeletter'],
                'points' => (int) ($meta['points'] ?? 0),
                'accepted' => false,
                'attempts' => 0,
                'wrongs' => 0,
                'acceptedat' => 0,
                'solveminutes' => null,
            ];
        }

        foreach ($subs as $sub) {
            if (!empty($sub->voided)) {
                continue;
            }
            $pid = (int) $sub->problemid;
            if (!isset($state[$pid])) {
                continue;
            }
            if ($state[$pid]['accepted']) {
                continue;
            }
            if ($sub->status === 'ACCEPTED') {
                $state[$pid]['accepted'] = true;
                $state[$pid]['acceptedat'] = (int) $sub->timecreated;
                $state[$pid]['attempts'] = $state[$pid]['wrongs'] + 1;
                if ($start > 0) {
                    $state[$pid]['solveminutes'] = max(
                        0,
                        (int) floor(((int) $sub->timecreated - $start) / 60)
                    );
                }
            } else if (empty($sub->penaltywaived)) {
                $state[$pid]['wrongs']++;
                $state[$pid]['attempts'] = $state[$pid]['wrongs'];
            }
        }

        return array_values($state);
    }

    /**
     * Frozen snapshot of solved/score/penalty for a user.
     *
     * @param int $contestid
     * @param int $userid
     * @param int $asof
     * @param int $start
     * @param int $penaltymin
     * @return array{solved:int,score:int,penalty:int}
     */
    protected static function snapshot_at(int $contestid, int $userid, int $asof, int $start, int $penaltymin): array {
        global $DB;
        $pointsmap = $DB->get_records_menu(
            'local_nexcontest_problem',
            ['contestid' => $contestid],
            '',
            'problemid, points'
        );
        $subs = $DB->get_records_sql(
            "SELECT * FROM {local_nexcontest_submission}
              WHERE contestid = ? AND userid = ? AND timecreated <= ?
           ORDER BY timecreated ASC, id ASC",
            [$contestid, $userid, $asof]
        );
        $solved = 0;
        $score = 0;
        $penalty = 0;
        $seenac = [];
        $wrongbefore = [];
        foreach ($subs as $sub) {
            if (!empty($sub->voided)) {
                continue;
            }
            $pid = (int) $sub->problemid;
            if (!empty($seenac[$pid])) {
                continue;
            }
            if ($sub->status === 'ACCEPTED') {
                $seenac[$pid] = true;
                $solved++;
                $score += max(0, (int) ($pointsmap[$pid] ?? 0));
                $minutes = max(0, (int) floor(((int) $sub->timecreated - $start) / 60));
                $wrongs = (int) ($wrongbefore[$pid] ?? 0);
                $penalty += $minutes + ($wrongs * $penaltymin);
            } else if (empty($sub->penaltywaived)) {
                $wrongbefore[$pid] = (int) ($wrongbefore[$pid] ?? 0) + 1;
            }
        }
        return ['solved' => $solved, 'score' => $score, 'penalty' => $penalty];
    }
}
