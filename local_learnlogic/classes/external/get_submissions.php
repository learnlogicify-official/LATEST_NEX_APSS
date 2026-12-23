<?php
// This file is part of Moodle - http://moodle.org/
/**
 * AJAX: user submissions for a problem or all.
 *
 * @package    local_learnlogic
 * @copyright  2026 Nex Academy
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

namespace local_learnlogic\external;

defined('MOODLE_INTERNAL') || die();

use core_external\external_api;
use core_external\external_function_parameters;
use core_external\external_multiple_structure;
use core_external\external_single_structure;
use core_external\external_value;
use context_system;

/**
 * Submission history (LeetCode-style list + detail fields).
 */
class get_submissions extends external_api {

    public static function execute_parameters(): external_function_parameters {
        return new external_function_parameters([
            'problemid' => new external_value(PARAM_INT, 'Problem id (0 = all)', VALUE_DEFAULT, 0),
            'page' => new external_value(PARAM_INT, 'Page', VALUE_DEFAULT, 0),
            'perpage' => new external_value(PARAM_INT, 'Per page', VALUE_DEFAULT, 20),
            'submissionid' => new external_value(PARAM_INT, 'Single submission id (optional)', VALUE_DEFAULT, 0),
        ]);
    }

    public static function execute(
        int $problemid = 0,
        int $page = 0,
        int $perpage = 20,
        int $submissionid = 0
    ): array {
        global $DB, $USER;
        $context = context_system::instance();
        self::validate_context($context);
        require_capability('local/learnlogic:view', $context);

        $params = self::validate_parameters(
            self::execute_parameters(),
            compact('problemid', 'page', 'perpage', 'submissionid')
        );
        $page = max(0, (int) $params['page']);
        $perpage = max(1, min(50, (int) $params['perpage']));
        $submissionid = (int) $params['submissionid'];

        $where = 's.userid = :uid';
        $sqlparams = ['uid' => (int) $USER->id];
        if ((int) $params['problemid'] > 0) {
            $where .= ' AND s.problemid = :pid';
            $sqlparams['pid'] = (int) $params['problemid'];
        }
        if ($submissionid > 0) {
            $where .= ' AND s.id = :sid';
            $sqlparams['sid'] = $submissionid;
        }

        $total = (int) $DB->count_records_sql(
            "SELECT COUNT(1) FROM {local_learnlogic_submission} s WHERE {$where}",
            $sqlparams
        );
        $rows = $DB->get_records_sql(
            "SELECT s.*, p.name AS problemname, p.difficulty
               FROM {local_learnlogic_submission} s
               JOIN {local_learnlogic_problem} p ON p.id = s.problemid
              WHERE {$where}
           ORDER BY s.timecreated DESC",
            $sqlparams,
            $submissionid > 0 ? 0 : ($page * $perpage),
            $submissionid > 0 ? 1 : $perpage
        );

        // Peer runtimes / memory for beat % (accepted, same problem+language).
        $peercache = [];
        $items = [];
        foreach ($rows as $r) {
            $lang = (string) $r->language;
            $pid = (int) $r->problemid;
            $ckey = $pid . ':' . $lang;
            if (!isset($peercache[$ckey])) {
                $peercache[$ckey] = self::peer_metrics($pid, $lang);
            }
            $peers = $peercache[$ckey];
            $runtime = trim((string) ($r->runtime ?? ''));
            $memory = trim((string) ($r->memory ?? ''));
            $beatsruntime = self::beats_percent($runtime, $peers['runtimes'], true);
            $beatsmemory = self::beats_percent($memory, $peers['memories'], true);

            $items[] = [
                'id' => (int) $r->id,
                'problemid' => $pid,
                'problemname' => $r->problemname,
                'difficulty' => $r->difficulty,
                'language' => $lang,
                'status' => (string) $r->status,
                'passed' => (int) $r->passed,
                'total' => (int) $r->total,
                'runtime' => $runtime,
                'memory' => $memory,
                'beatsRuntime' => $beatsruntime,
                'beatsMemory' => $beatsmemory,
                'code' => (string) ($r->code ?? ''),
                'timecreated' => (int) $r->timecreated,
                'timestr' => userdate((int) $r->timecreated),
            ];
        }
        return ['submissions' => $items, 'total' => $total, 'page' => $page, 'perpage' => $perpage];
    }

    /**
     * Collect numeric peer metrics for accepted submissions.
     *
     * @param int $problemid
     * @param string $language
     * @return array{runtimes: float[], memories: float[]}
     */
    private static function peer_metrics(int $problemid, string $language): array {
        global $DB;
        $rows = $DB->get_records_select(
            'local_learnlogic_submission',
            'problemid = ? AND language = ? AND status = ?',
            [$problemid, $language, 'ACCEPTED'],
            'id ASC',
            'id, runtime, memory',
            0,
            500
        );
        $runtimes = [];
        $memories = [];
        foreach ($rows as $row) {
            $rt = self::parse_metric((string) ($row->runtime ?? ''));
            $mem = self::parse_metric((string) ($row->memory ?? ''));
            if ($rt !== null) {
                $runtimes[] = $rt;
            }
            if ($mem !== null) {
                $memories[] = $mem;
            }
        }
        return ['runtimes' => $runtimes, 'memories' => $memories];
    }

    /**
     * Parse "45 ms" / "16.8 MB" / "45" into a float.
     *
     * @param string $raw
     * @return float|null
     */
    private static function parse_metric(string $raw): ?float {
        $raw = trim($raw);
        if ($raw === '' || !preg_match('/([\d.]+)/', $raw, $m)) {
            return null;
        }
        return (float) $m[1];
    }

    /**
     * Percent of peers that are worse (higher) than this value.
     *
     * @param string $raw
     * @param float[] $peers
     * @param bool $lowerisbetter
     * @return int -1 when unknown
     */
    private static function beats_percent(string $raw, array $peers, bool $lowerisbetter): int {
        $val = self::parse_metric($raw);
        if ($val === null || count($peers) < 2) {
            return -1;
        }
        $better = 0;
        foreach ($peers as $p) {
            if ($lowerisbetter ? ($p > $val) : ($p < $val)) {
                $better++;
            }
        }
        return (int) round(($better / count($peers)) * 100);
    }

    public static function execute_returns(): external_single_structure {
        return new external_single_structure([
            'submissions' => new external_multiple_structure(new external_single_structure([
                'id' => new external_value(PARAM_INT, 'id'),
                'problemid' => new external_value(PARAM_INT, 'problemid'),
                'problemname' => new external_value(PARAM_TEXT, 'problemname'),
                'difficulty' => new external_value(PARAM_ALPHA, 'difficulty'),
                'language' => new external_value(PARAM_TEXT, 'language'),
                'status' => new external_value(PARAM_TEXT, 'status'),
                'passed' => new external_value(PARAM_INT, 'passed'),
                'total' => new external_value(PARAM_INT, 'total'),
                'runtime' => new external_value(PARAM_TEXT, 'runtime', VALUE_DEFAULT, ''),
                'memory' => new external_value(PARAM_TEXT, 'memory', VALUE_DEFAULT, ''),
                'beatsRuntime' => new external_value(PARAM_INT, 'beatsRuntime', VALUE_DEFAULT, -1),
                'beatsMemory' => new external_value(PARAM_INT, 'beatsMemory', VALUE_DEFAULT, -1),
                'code' => new external_value(PARAM_RAW, 'code', VALUE_DEFAULT, ''),
                'timecreated' => new external_value(PARAM_INT, 'timecreated'),
                'timestr' => new external_value(PARAM_TEXT, 'timestr'),
            ])),
            'total' => new external_value(PARAM_INT, 'total'),
            'page' => new external_value(PARAM_INT, 'page'),
            'perpage' => new external_value(PARAM_INT, 'perpage'),
        ]);
    }
}
