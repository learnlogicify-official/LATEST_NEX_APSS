<?php
// This file is part of Moodle - http://moodle.org/
/**
 * Contest run / submit / shield / draft operations.
 *
 * @package   local_nexcontest
 * @copyright 2026 NexAcademy
 * @license   http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

namespace local_nexcontest\local;

defined('MOODLE_INTERNAL') || die();

/**
 * Contest attempt runtime.
 */
class service {

    /**
     * Require registered entrant.
     *
     * @param int $contestid
     * @param int $userid
     * @return \stdClass
     */
    public static function require_entrant(int $contestid, int $userid): \stdClass {
        global $DB;
        $ent = $DB->get_record('local_nexcontest_entrant', [
            'contestid' => $contestid,
            'userid' => $userid,
        ]);
        if ($ent) {
            return $ent;
        }
        // Managers can preview without registering.
        if (has_capability('local/nexcontest:manage', \context_system::instance())) {
            return (object) [
                'id' => 0,
                'contestid' => $contestid,
                'userid' => $userid,
                'status' => 'preview',
                'solved' => 0,
                'score' => 0,
                'penalty' => 0,
                'lasacceptedat' => 0,
                'rankcache' => 0,
                'maxstage' => 9999,
                'shieldavailable' => 0,
            ];
        }
        throw new \moodle_exception('notregistered', 'local_nexcontest');
    }

    /**
     * Run sample tests (does not affect standings).
     *
     * @param int $contestid
     * @param int $userid
     * @param int $problemid
     * @param string $language
     * @param string $code
     * @param string $mode sample|custom
     * @param string $custominput
     * @return array
     */
    public static function run(
        int $contestid,
        int $userid,
        int $problemid,
        string $language,
        string $code,
        string $mode = 'sample',
        string $custominput = ''
    ): array {
        $contest = manager::require_contest($contestid);
        self::require_entrant($contestid, $userid);
        problems::require_contest_problem($contestid, $problemid, $userid);

        if (!manager::is_submission_open($contest) && !has_capability('local/nexcontest:manage', \context_system::instance())) {
            throw new \moodle_exception('contestnotopen', 'local_nexcontest');
        }

        self::save_draft($contestid, $userid, $problemid, $language, $code);

        if ($mode === 'custom') {
            $result = \local_learnlogic\local\runner::execute($problemid, $language, $code, 'custom', $custominput);
        } else {
            $result = \local_learnlogic\local\runner::execute($problemid, $language, $code, 'sample');
        }
        return self::sanitize_result($result);
    }

    /**
     * Full submit with ICPC scoring + optional shield.
     *
     * @param int $contestid
     * @param int $userid
     * @param int $problemid
     * @param string $language
     * @param string $code
     * @param bool $useshield
     * @return array
     */
    public static function submit(
        int $contestid,
        int $userid,
        int $problemid,
        string $language,
        string $code,
        bool $useshield = false
    ): array {
        global $DB;

        $contest = manager::require_contest($contestid);
        $ent = self::require_entrant($contestid, $userid);
        if ((int) ($ent->id ?? 0) < 1) {
            throw new \moodle_exception('notregistered', 'local_nexcontest');
        }
        problems::require_contest_problem($contestid, $problemid, $userid);

        if (!manager::is_submission_open($contest)) {
            throw new \moodle_exception('contestnotopen', 'local_nexcontest');
        }

        if (($ent->status ?? '') === moderation::STATUS_DQ) {
            throw new \moodle_exception('entrantdisqualified', 'local_nexcontest');
        }

        self::save_draft($contestid, $userid, $problemid, $language, $code);

        $result = \local_learnlogic\local\runner::execute($problemid, $language, $code, 'all');
        $status = !empty($result['allPassed']) ? 'ACCEPTED' : 'WRONG_ANSWER';
        if (!empty($result['message'])) {
            $status = 'RUNTIME_ERROR';
        }

        $alreadyac = $DB->record_exists_sql(
            "SELECT 1 FROM {local_nexcontest_submission}
              WHERE contestid = ? AND userid = ? AND problemid = ? AND status = 'ACCEPTED'
                AND (voided IS NULL OR voided = 0)",
            [$contestid, $userid, $problemid]
        );

        $waived = 0;
        if ($useshield && $status !== 'ACCEPTED' && !$alreadyac) {
            if (!empty($contest->shieldenabled) && !empty($ent->shieldavailable)) {
                $waived = 1;
                $DB->update_record('local_nexcontest_entrant', (object) [
                    'id' => (int) $ent->id,
                    'shieldavailable' => 0,
                    'timemodified' => time(),
                ]);
                $DB->insert_record('local_nexcontest_carduse', (object) [
                    'contestid' => $contestid,
                    'userid' => $userid,
                    'cardtype' => 'penalty_shield',
                    'problemid' => $problemid,
                    'timecreated' => time(),
                ]);
            }
        }

        $ai = plagiarism::ai_likelihood($code, $language);
        $now = time();
        $sid = $DB->insert_record('local_nexcontest_submission', (object) [
            'contestid' => $contestid,
            'userid' => $userid,
            'problemid' => $problemid,
            'language' => $language,
            'code' => $code,
            'status' => $status,
            'passed' => (int) ($result['passed'] ?? 0),
            'total' => (int) ($result['total'] ?? 0),
            'runtime' => (string) ($result['runtime'] ?? ''),
            'memory' => (string) ($result['memory'] ?? ''),
            'penaltywaived' => $waived,
            'voided' => 0,
            'voidreason' => '',
            'voidedby' => 0,
            'voidedat' => 0,
            'aiscore' => $ai['score'],
            'aiflags' => json_encode($ai['flags']),
            'timecreated' => $now,
        ]);

        // Only recompute if this can change score (first AC or wrong before first AC).
        if (!$alreadyac) {
            standings::recompute_entrant($contestid, $userid);
            stages::recompute_unlock($contestid, $userid);
        }

        $payload = manager::export_contest($contestid, $userid);
        $judge = self::sanitize_result($result);
        $judge['statusLabel'] = $status;
        $judge['submissionId'] = (int) $sid;
        $judge['penaltyWaived'] = (bool) $waived;

        return [
            'contest' => $payload,
            'judge' => $judge,
            'accepted' => $status === 'ACCEPTED',
        ];
    }

    /**
     * Arm shield for next wrong submission is handled at submit-time via useshield flag.
     * This records an explicit "arm" preference is optional; we keep arm as client-side.
     *
     * @param int $contestid
     * @param int $userid
     * @return array
     */
    public static function shield_status(int $contestid, int $userid): array {
        global $DB;
        $contest = manager::require_contest($contestid);
        $ent = self::require_entrant($contestid, $userid);
        return [
            'enabled' => !empty($contest->shieldenabled),
            'available' => !empty($contest->shieldenabled) && !empty($ent->shieldavailable),
        ];
    }

    /**
     * @param int $contestid
     * @param int $userid
     * @param int $problemid
     * @param string $language
     * @param string $code
     */
    public static function save_draft(int $contestid, int $userid, int $problemid, string $language, string $code): void {
        global $DB;
        $contest = manager::require_contest($contestid);
        manager::require_problem_access($contest);
        $existing = $DB->get_record('local_nexcontest_draft', [
            'contestid' => $contestid,
            'userid' => $userid,
            'problemid' => $problemid,
            'language' => $language,
        ]);
        $now = time();
        if ($existing) {
            $DB->update_record('local_nexcontest_draft', (object) [
                'id' => (int) $existing->id,
                'code' => $code,
                'timemodified' => $now,
            ]);
            return;
        }
        $DB->insert_record('local_nexcontest_draft', (object) [
            'contestid' => $contestid,
            'userid' => $userid,
            'problemid' => $problemid,
            'language' => $language,
            'code' => $code,
            'timemodified' => $now,
        ]);
    }

    /**
     * Load draft code if any.
     *
     * @param int $contestid
     * @param int $userid
     * @param int $problemid
     * @param string $language
     * @return string
     */
    public static function get_draft(int $contestid, int $userid, int $problemid, string $language): string {
        global $DB;
        $code = $DB->get_field('local_nexcontest_draft', 'code', [
            'contestid' => $contestid,
            'userid' => $userid,
            'problemid' => $problemid,
            'language' => $language,
        ]);
        return is_string($code) ? $code : '';
    }

    /**
     * Get problem payload for contest IDE.
     *
     * @param int $contestid
     * @param int $userid
     * @param int $problemid
     * @return array
     */
    public static function get_problem_payload(int $contestid, int $userid, int $problemid): array {
        global $DB;

        $cproblem = problems::require_contest_problem($contestid, $problemid, $userid);
        $contest = manager::require_contest($contestid);
        $data = problems::export_problem($problemid, $userid);
        if (!$data) {
            throw new \moodle_exception('noproblems', 'local_nexcontest');
        }

        // Practice catalog returns drafts as a language→code object; IDE expects [{language, code}, ...].
        $drafts = [];
        $preferred = '';
        $preferredtime = -1;
        $rows = $DB->get_records('local_nexcontest_draft', [
            'contestid' => $contestid,
            'userid' => $userid,
            'problemid' => $problemid,
        ]);
        foreach ($rows as $row) {
            $code = (string) $row->code;
            $lang = (string) $row->language;
            $mtime = (int) ($row->timemodified ?? 0);
            $drafts[] = [
                'language' => $lang,
                'code' => $code,
                'timemodified' => $mtime,
            ];
            if ($code !== '' && $mtime >= $preferredtime) {
                $preferredtime = $mtime;
                $preferred = $lang;
            }
        }
        $data['drafts'] = $drafts;
        if ($preferred !== '') {
            $data['preferredlanguage'] = $preferred;
        }

        $lang = (string) ($data['defaultlanguage'] ?? 'python3');
        $draft = self::get_draft($contestid, $userid, $problemid, $lang);
        if ($draft !== '') {
            $data['draft'] = $draft;
            if (!empty($data['languages']) && is_array($data['languages'])) {
                foreach ($data['languages'] as &$l) {
                    if (($l['language'] ?? '') === $lang) {
                        $l['draft'] = $draft;
                    }
                }
                unset($l);
            }
        }

        $data['codeletter'] = (string) $cproblem->codeletter;
        $data['contestProblemid'] = (int) $cproblem->id;
        $data['stageid'] = (int) $cproblem->stageid;
        $data['unlocked'] = stages::problem_unlocked($contest, $cproblem, $userid);
        return $data;
    }

    /**
     * Strip hidden I/O from judge payload.
     *
     * @param array $result
     * @return array
     */
    public static function sanitize_result(array $result): array {
        if (!empty($result['results']) && is_array($result['results'])) {
            foreach ($result['results'] as &$r) {
                if (($r['display'] ?? '') === 'hidden') {
                    $r['expected'] = '';
                    $r['input'] = '';
                    $r['actual'] = '';
                    $r['stderr'] = '';
                }
            }
            unset($r);
        }
        return $result;
    }
}
