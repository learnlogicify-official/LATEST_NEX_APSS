<?php
// This file is part of Moodle - http://moodle.org/
/**
 * AJAX: submit all tests + award XP.
 *
 * @package    local_learnlogic
 * @copyright  2026 Nex Academy
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

namespace local_learnlogic\external;

defined('MOODLE_INTERNAL') || die();

use core_external\external_api;
use core_external\external_function_parameters;
use core_external\external_single_structure;
use core_external\external_value;
use context_system;
use local_learnlogic\local\gamification;
use local_learnlogic\local\runner;

/**
 * Submit against all tests.
 */
class submit_code extends external_api {

    public static function execute_parameters(): external_function_parameters {
        return new external_function_parameters([
            'problemid' => new external_value(PARAM_INT, 'Problem id'),
            'language' => new external_value(PARAM_TEXT, 'Language key'),
            'code' => new external_value(PARAM_RAW, 'Source code'),
        ]);
    }

    public static function execute(int $problemid, string $language, string $code): array {
        global $DB, $USER;

        $context = context_system::instance();
        self::validate_context($context);
        require_capability('local/learnlogic:attempt', $context);

        $params = self::validate_parameters(self::execute_parameters(), compact('problemid', 'language', 'code'));
        if ($params['code'] === '') {
            throw new \invalid_parameter_exception('Empty code');
        }

        $problem = $DB->get_record('local_learnlogic_problem', [
            'id' => $params['problemid'],
            'status' => 'ready',
        ], '*', MUST_EXIST);

        $t0 = microtime(true);
        $result = runner::execute(
            (int) $params['problemid'],
            (string) $params['language'],
            (string) $params['code'],
            'all'
        );
        // Prefer sandbox/judge metrics from runner; fall back to outer wall clock.
        $elapsedms = (int) ($result['runtimeMs'] ?? max(1, (int) round((microtime(true) - $t0) * 1000)));

        $status = !empty($result['allPassed']) ? 'ACCEPTED' : 'WRONG_ANSWER';
        if (!empty($result['message'])) {
            $status = 'RUNTIME_ERROR';
        }

        // Memory/runtime from sandbox probe (/usr/bin/time) or fallback Jobe probe.
        $memory = trim((string) ($result['memory'] ?? ''));

        $sid = $DB->insert_record('local_learnlogic_submission', (object) [
            'userid' => (int) $USER->id,
            'problemid' => (int) $problem->id,
            'language' => (string) $params['language'],
            'code' => (string) $params['code'],
            'status' => $status,
            'passed' => (int) ($result['passed'] ?? 0),
            'total' => (int) ($result['total'] ?? 0),
            'runtime' => $elapsedms . ' ms',
            'memory' => $memory,
            'timecreated' => time(),
        ]);

        $result['runtime'] = $elapsedms . ' ms';
        $result['runtimeMs'] = $elapsedms;
        $result['memory'] = $memory;

        $xp = 0;
        $editorialblocked = false;
        if ($status === 'ACCEPTED') {
            $award = gamification::award_accept((int) $USER->id, $problem);
            $xp = (int) ($award['awarded'] ?? 0);
            $editorialblocked = !empty($award['editorialBlocked']);
        }

        // Never send hidden case I/O (or stderr) to the browser.
        foreach ($result['results'] as &$r) {
            if (($r['display'] ?? '') === 'hidden') {
                $r['expected'] = '';
                $r['input'] = '';
                $r['actual'] = '';
                $r['stderr'] = '';
            }
        }
        unset($r);

        $result['submissionId'] = (int) $sid;
        $result['xpAwarded'] = $xp;
        $result['editorialBlocked'] = $editorialblocked;
        $result['statusLabel'] = $status;
        return $result;
    }

    public static function execute_returns(): external_single_structure {
        return run_code::result_structure();
    }
}
