<?php
// This file is part of Moodle - http://moodle.org/
/**
 * Contest moderation: void marks, disqualify, undo via modlog.
 *
 * @package   local_nexcontest
 * @copyright 2026 NexAcademy
 * @license   http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

namespace local_nexcontest\local;

defined('MOODLE_INTERNAL') || die();

/**
 * Manager-only scoring interventions with full undo.
 */
class moderation {

    public const STATUS_REGISTERED = 'registered';
    public const STATUS_DQ = 'disqualified';

    public const ACTION_VOID = 'void_submission';
    public const ACTION_RESTORE = 'restore_submission';
    public const ACTION_DQ = 'disqualify';
    public const ACTION_REINSTATE = 'reinstate';
    public const ACTION_CONFIRM_PLAG = 'confirm_plag';
    public const ACTION_DISMISS_PLAG = 'dismiss_plag';
    public const ACTION_UNDO = 'undo';

    /**
     * Void a submission (take marks back) and recompute standings.
     *
     * @param int $submissionid
     * @param int $actorid
     * @param string $reason
     * @return array
     */
    public static function void_submission(int $submissionid, int $actorid, string $reason = ''): array {
        global $DB;

        $sub = $DB->get_record('local_nexcontest_submission', ['id' => $submissionid], '*', MUST_EXIST);
        manager::require_contest((int) $sub->contestid);

        if (!empty($sub->voided)) {
            return self::action_result('noop', (int) $sub->contestid, 'Already voided.');
        }

        $payload = [
            'submissionid' => (int) $sub->id,
            'userid' => (int) $sub->userid,
            'problemid' => (int) $sub->problemid,
            'prev' => [
                'voided' => (int) ($sub->voided ?? 0),
                'voidreason' => (string) ($sub->voidreason ?? ''),
                'voidedby' => (int) ($sub->voidedby ?? 0),
                'voidedat' => (int) ($sub->voidedat ?? 0),
            ],
        ];

        $now = time();
        $DB->update_record('local_nexcontest_submission', (object) [
            'id' => (int) $sub->id,
            'voided' => 1,
            'voidreason' => trim($reason) !== '' ? trim($reason) : 'plagiarism',
            'voidedby' => $actorid,
            'voidedat' => $now,
        ]);

        $logid = self::log(
            (int) $sub->contestid,
            self::ACTION_VOID,
            'submission',
            (int) $sub->id,
            $payload,
            $actorid
        );

        standings::recompute_entrant((int) $sub->contestid, (int) $sub->userid);
        stages::recompute_unlock((int) $sub->contestid, (int) $sub->userid);

        return self::action_result('voided', (int) $sub->contestid, 'Submission voided; marks recomputed.', $logid);
    }

    /**
     * Restore a voided submission.
     *
     * @param int $submissionid
     * @param int $actorid
     * @return array
     */
    public static function restore_submission(int $submissionid, int $actorid): array {
        global $DB;

        $sub = $DB->get_record('local_nexcontest_submission', ['id' => $submissionid], '*', MUST_EXIST);
        manager::require_contest((int) $sub->contestid);

        if (empty($sub->voided)) {
            return self::action_result('noop', (int) $sub->contestid, 'Submission is not voided.');
        }

        $payload = [
            'submissionid' => (int) $sub->id,
            'userid' => (int) $sub->userid,
            'prev' => [
                'voided' => 1,
                'voidreason' => (string) ($sub->voidreason ?? ''),
                'voidedby' => (int) ($sub->voidedby ?? 0),
                'voidedat' => (int) ($sub->voidedat ?? 0),
            ],
        ];

        $DB->update_record('local_nexcontest_submission', (object) [
            'id' => (int) $sub->id,
            'voided' => 0,
            'voidreason' => '',
            'voidedby' => 0,
            'voidedat' => 0,
        ]);

        $logid = self::log(
            (int) $sub->contestid,
            self::ACTION_RESTORE,
            'submission',
            (int) $sub->id,
            $payload,
            $actorid
        );

        standings::recompute_entrant((int) $sub->contestid, (int) $sub->userid);
        stages::recompute_unlock((int) $sub->contestid, (int) $sub->userid);

        return self::action_result('restored', (int) $sub->contestid, 'Submission restored; marks recomputed.', $logid);
    }

    /**
     * Disqualify entrant from leaderboard (score zeroed on board; submissions kept).
     *
     * @param int $contestid
     * @param int $userid
     * @param int $actorid
     * @param string $reason
     * @return array
     */
    public static function disqualify(int $contestid, int $userid, int $actorid, string $reason = ''): array {
        global $DB;

        manager::require_contest($contestid);
        $ent = $DB->get_record('local_nexcontest_entrant', [
            'contestid' => $contestid,
            'userid' => $userid,
        ], '*', MUST_EXIST);

        if (($ent->status ?? '') === self::STATUS_DQ) {
            return self::action_result('noop', $contestid, 'Entrant already disqualified.');
        }

        $payload = [
            'userid' => $userid,
            'reason' => $reason,
            'prev' => [
                'status' => (string) $ent->status,
                'solved' => (int) $ent->solved,
                'score' => (int) $ent->score,
                'penalty' => (int) $ent->penalty,
                'lasacceptedat' => (int) $ent->lasacceptedat,
                'rankcache' => (int) $ent->rankcache,
            ],
        ];

        $DB->update_record('local_nexcontest_entrant', (object) [
            'id' => (int) $ent->id,
            'status' => self::STATUS_DQ,
            'solved' => 0,
            'score' => 0,
            'penalty' => 0,
            'lasacceptedat' => 0,
            'rankcache' => 0,
            'timemodified' => time(),
        ]);

        $logid = self::log($contestid, self::ACTION_DQ, 'entrant', (int) $ent->id, $payload, $actorid);
        standings::refresh_ranks($contestid);

        return self::action_result('disqualified', $contestid, 'Entrant removed from leaderboard.', $logid);
    }

    /**
     * Reinstate a disqualified entrant and recompute from submissions.
     *
     * @param int $contestid
     * @param int $userid
     * @param int $actorid
     * @return array
     */
    public static function reinstate(int $contestid, int $userid, int $actorid): array {
        global $DB;

        manager::require_contest($contestid);
        $ent = $DB->get_record('local_nexcontest_entrant', [
            'contestid' => $contestid,
            'userid' => $userid,
        ], '*', MUST_EXIST);

        if (($ent->status ?? '') !== self::STATUS_DQ) {
            return self::action_result('noop', $contestid, 'Entrant is not disqualified.');
        }

        $payload = [
            'userid' => $userid,
            'prev' => ['status' => self::STATUS_DQ],
        ];

        $DB->update_record('local_nexcontest_entrant', (object) [
            'id' => (int) $ent->id,
            'status' => self::STATUS_REGISTERED,
            'timemodified' => time(),
        ]);

        $logid = self::log($contestid, self::ACTION_REINSTATE, 'entrant', (int) $ent->id, $payload, $actorid);
        standings::recompute_entrant($contestid, $userid);
        stages::recompute_unlock($contestid, $userid);

        return self::action_result('reinstated', $contestid, 'Entrant reinstated on leaderboard.', $logid);
    }

    /**
     * Confirm a plagiarism match and optionally apply penalties.
     *
     * @param int $matchid
     * @param int $actorid
     * @param string $penalty none|void_both|void_a|void_b|dq_both|dq_a|dq_b
     * @param string $reason
     * @return array
     */
    public static function confirm_match(
        int $matchid,
        int $actorid,
        string $penalty = 'void_both',
        string $reason = 'plagiarism'
    ): array {
        global $DB;

        $match = $DB->get_record('local_nexcontest_plagmatch', ['id' => $matchid], '*', MUST_EXIST);
        $contestid = (int) $match->contestid;
        manager::require_contest($contestid);

        $payload = [
            'matchid' => $matchid,
            'penalty' => $penalty,
            'prevstatus' => (string) $match->status,
            'applied' => [],
        ];

        $DB->update_record('local_nexcontest_plagmatch', (object) [
            'id' => $matchid,
            'status' => plagiarism::STATUS_CONFIRMED,
            'reviewedby' => $actorid,
            'reviewedat' => time(),
        ]);

        $reason = trim($reason) !== '' ? trim($reason) : 'plagiarism';
        $applied = [];

        switch ($penalty) {
            case 'void_a':
                $applied[] = self::void_submission((int) $match->submissionida, $actorid, $reason);
                break;
            case 'void_b':
                $applied[] = self::void_submission((int) $match->submissionidb, $actorid, $reason);
                break;
            case 'void_both':
                $applied[] = self::void_submission((int) $match->submissionida, $actorid, $reason);
                $applied[] = self::void_submission((int) $match->submissionidb, $actorid, $reason);
                break;
            case 'dq_a':
                $applied[] = self::disqualify($contestid, (int) $match->userida, $actorid, $reason);
                break;
            case 'dq_b':
                $applied[] = self::disqualify($contestid, (int) $match->useridb, $actorid, $reason);
                break;
            case 'dq_both':
                $applied[] = self::disqualify($contestid, (int) $match->userida, $actorid, $reason);
                $applied[] = self::disqualify($contestid, (int) $match->useridb, $actorid, $reason);
                break;
            case 'none':
            default:
                break;
        }

        $payload['applied'] = $applied;
        $logid = self::log($contestid, self::ACTION_CONFIRM_PLAG, 'plagmatch', $matchid, $payload, $actorid);

        return self::action_result('confirmed', $contestid, 'Match confirmed.', $logid, ['applied' => $applied]);
    }

    /**
     * Dismiss a plagiarism match (false positive).
     *
     * @param int $matchid
     * @param int $actorid
     * @return array
     */
    public static function dismiss_match(int $matchid, int $actorid): array {
        global $DB;

        $match = $DB->get_record('local_nexcontest_plagmatch', ['id' => $matchid], '*', MUST_EXIST);
        $contestid = (int) $match->contestid;

        $payload = [
            'matchid' => $matchid,
            'prevstatus' => (string) $match->status,
        ];

        $DB->update_record('local_nexcontest_plagmatch', (object) [
            'id' => $matchid,
            'status' => plagiarism::STATUS_DISMISSED,
            'reviewedby' => $actorid,
            'reviewedat' => time(),
        ]);

        $logid = self::log($contestid, self::ACTION_DISMISS_PLAG, 'plagmatch', $matchid, $payload, $actorid);
        return self::action_result('dismissed', $contestid, 'Match dismissed.', $logid);
    }

    /**
     * Undo a prior moderation action by modlog id.
     *
     * @param int $modlogid
     * @param int $actorid
     * @return array
     */
    public static function undo(int $modlogid, int $actorid): array {
        global $DB;

        $log = $DB->get_record('local_nexcontest_modlog', ['id' => $modlogid], '*', MUST_EXIST);
        if (!empty($log->undone)) {
            return self::action_result('noop', (int) $log->contestid, 'Action already undone.');
        }
        if (($log->actiontype ?? '') === self::ACTION_UNDO) {
            return self::action_result('noop', (int) $log->contestid, 'Cannot undo an undo entry.');
        }

        $payload = json_decode((string) ($log->payload ?? '{}'), true) ?: [];
        $contestid = (int) $log->contestid;
        $msg = 'Undone.';

        switch ($log->actiontype) {
            case self::ACTION_VOID:
                $sid = (int) ($payload['submissionid'] ?? $log->targetid);
                $sub = $DB->get_record('local_nexcontest_submission', ['id' => $sid]);
                if ($sub) {
                    $prev = $payload['prev'] ?? ['voided' => 0, 'voidreason' => '', 'voidedby' => 0, 'voidedat' => 0];
                    $DB->update_record('local_nexcontest_submission', (object) [
                        'id' => $sid,
                        'voided' => (int) ($prev['voided'] ?? 0),
                        'voidreason' => (string) ($prev['voidreason'] ?? ''),
                        'voidedby' => (int) ($prev['voidedby'] ?? 0),
                        'voidedat' => (int) ($prev['voidedat'] ?? 0),
                    ]);
                    standings::recompute_entrant($contestid, (int) $sub->userid);
                    stages::recompute_unlock($contestid, (int) $sub->userid);
                }
                $msg = 'Void undone; marks restored.';
                break;

            case self::ACTION_RESTORE:
                $sid = (int) ($payload['submissionid'] ?? $log->targetid);
                $sub = $DB->get_record('local_nexcontest_submission', ['id' => $sid]);
                if ($sub && !empty($payload['prev'])) {
                    $prev = $payload['prev'];
                    $DB->update_record('local_nexcontest_submission', (object) [
                        'id' => $sid,
                        'voided' => (int) ($prev['voided'] ?? 1),
                        'voidreason' => (string) ($prev['voidreason'] ?? ''),
                        'voidedby' => (int) ($prev['voidedby'] ?? 0),
                        'voidedat' => (int) ($prev['voidedat'] ?? 0),
                    ]);
                    standings::recompute_entrant($contestid, (int) $sub->userid);
                    stages::recompute_unlock($contestid, (int) $sub->userid);
                }
                $msg = 'Restore undone.';
                break;

            case self::ACTION_DQ:
                $ent = $DB->get_record('local_nexcontest_entrant', ['id' => (int) $log->targetid]);
                if ($ent) {
                    $DB->update_record('local_nexcontest_entrant', (object) [
                        'id' => (int) $ent->id,
                        'status' => self::STATUS_REGISTERED,
                        'timemodified' => time(),
                    ]);
                    standings::recompute_entrant($contestid, (int) $ent->userid);
                    stages::recompute_unlock($contestid, (int) $ent->userid);
                }
                $msg = 'Disqualification undone.';
                break;

            case self::ACTION_REINSTATE:
                $ent = $DB->get_record('local_nexcontest_entrant', ['id' => (int) $log->targetid]);
                if ($ent) {
                    $DB->update_record('local_nexcontest_entrant', (object) [
                        'id' => (int) $ent->id,
                        'status' => self::STATUS_DQ,
                        'solved' => 0,
                        'score' => 0,
                        'penalty' => 0,
                        'lasacceptedat' => 0,
                        'rankcache' => 0,
                        'timemodified' => time(),
                    ]);
                    standings::refresh_ranks($contestid);
                }
                $msg = 'Reinstate undone.';
                break;

            case self::ACTION_CONFIRM_PLAG:
            case self::ACTION_DISMISS_PLAG:
                $prev = (string) ($payload['prevstatus'] ?? plagiarism::STATUS_OPEN);
                $DB->update_record('local_nexcontest_plagmatch', (object) [
                    'id' => (int) $log->targetid,
                    'status' => $prev,
                    'reviewedby' => 0,
                    'reviewedat' => 0,
                ]);
                // Also reverse nested void/DQ if recorded in applied (best-effort: undo those logs).
                if (!empty($payload['applied']) && is_array($payload['applied'])) {
                    foreach (array_reverse($payload['applied']) as $child) {
                        if (!empty($child['logid'])) {
                            $childlog = $DB->get_record('local_nexcontest_modlog', ['id' => (int) $child['logid']]);
                            if ($childlog && empty($childlog->undone)) {
                                self::undo((int) $child['logid'], $actorid);
                            }
                        }
                    }
                }
                $msg = 'Plagiarism review undone.';
                break;

            default:
                return self::action_result('noop', $contestid, 'Unknown action type.');
        }

        $DB->set_field('local_nexcontest_modlog', 'undone', 1, ['id' => $modlogid]);
        $undolog = self::log(
            $contestid,
            self::ACTION_UNDO,
            (string) $log->targettype,
            (int) $log->targetid,
            ['undid' => $modlogid, 'actiontype' => $log->actiontype],
            $actorid,
            $modlogid
        );

        return self::action_result('undone', $contestid, $msg, $undolog);
    }

    /**
     * Recent moderation log for a contest.
     *
     * @param int $contestid
     * @param int $limit
     * @return array
     */
    public static function list_log(int $contestid, int $limit = 40): array {
        global $DB;

        $rows = $DB->get_records_sql(
            "SELECT l.*, u.firstname, u.lastname, u.username
               FROM {local_nexcontest_modlog} l
          LEFT JOIN {user} u ON u.id = l.userid
              WHERE l.contestid = ?
           ORDER BY l.timecreated DESC, l.id DESC",
            [$contestid],
            0,
            $limit
        );

        $out = [];
        foreach ($rows as $row) {
            $actor = '';
            if (!empty($row->userid) && !empty($row->firstname)) {
                $actor = fullname($row);
            }
            $out[] = [
                'id' => (int) $row->id,
                'actiontype' => (string) $row->actiontype,
                'targettype' => (string) $row->targettype,
                'targetid' => (int) $row->targetid,
                'undone' => !empty($row->undone),
                'undoesid' => (int) $row->undoesid,
                'userid' => (int) $row->userid,
                'actor' => $actor,
                'timecreated' => (int) $row->timecreated,
                'canundo' => empty($row->undone) && ($row->actiontype !== self::ACTION_UNDO),
            ];
        }
        return $out;
    }

    /**
     * @param int $contestid
     * @param string $actiontype
     * @param string $targettype
     * @param int $targetid
     * @param array $payload
     * @param int $actorid
     * @param int $undoesid
     * @return int
     */
    protected static function log(
        int $contestid,
        string $actiontype,
        string $targettype,
        int $targetid,
        array $payload,
        int $actorid,
        int $undoesid = 0
    ): int {
        global $DB;
        return (int) $DB->insert_record('local_nexcontest_modlog', (object) [
            'contestid' => $contestid,
            'actiontype' => $actiontype,
            'targettype' => $targettype,
            'targetid' => $targetid,
            'payload' => json_encode($payload),
            'undone' => 0,
            'undoesid' => $undoesid,
            'userid' => $actorid,
            'timecreated' => time(),
        ]);
    }

    /**
     * @param string $ok
     * @param int $contestid
     * @param string $message
     * @param int $logid
     * @param array $extra
     * @return array
     */
    protected static function action_result(
        string $ok,
        int $contestid,
        string $message,
        int $logid = 0,
        array $extra = []
    ): array {
        return array_merge([
            'ok' => $ok,
            'contestid' => $contestid,
            'message' => $message,
            'logid' => $logid,
        ], $extra);
    }
}
