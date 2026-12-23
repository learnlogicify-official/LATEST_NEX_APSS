<?php
// This file is part of Moodle - http://moodle.org/
/**
 * Grade and store a Vibe Coding drill submission.
 *
 * @package    local_nexailab
 * @copyright  2026 Nex Academy
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

namespace local_nexailab\external;

defined('MOODLE_INTERNAL') || die();

use core_external\external_api;
use core_external\external_function_parameters;
use core_external\external_single_structure;
use core_external\external_value;
use local_nexailab\local\drills;
use local_nexailab\local\grader_vibe;

/**
 * Receives the fixed code, audit notes and the sandbox harness report.
 */
class save_vibe_result extends external_api {

    /** Max characters of submitted code. */
    private const MAX_CODE = 40000;

    public static function execute_parameters() {
        return new external_function_parameters([
            'code' => new external_value(PARAM_RAW, 'The learner HTML'),
            'notes' => new external_value(PARAM_RAW, 'Audit notes'),
            'report' => new external_value(PARAM_RAW, 'Sandbox harness report as JSON'),
        ]);
    }

    /**
     * @param string $code
     * @param string $notes
     * @param string $report
     * @return array
     */
    public static function execute($code, $notes, $report) {
        global $USER;

        $params = self::validate_parameters(self::execute_parameters(), [
            'code' => $code,
            'notes' => $notes,
            'report' => $report,
        ]);

        $context = \context_system::instance();
        self::validate_context($context);
        require_capability('local/nexailab:attempt', $context);

        $drill = drills::get_by_code('vibe');
        if (!$drill) {
            throw new \moodle_exception('drillnotfound', 'local_nexailab');
        }

        $html = (string) $params['code'];
        if (trim($html) === '') {
            throw new \moodle_exception('emptysubmission', 'local_nexailab');
        }
        if (\core_text::strlen($html) > self::MAX_CODE) {
            throw new \moodle_exception('submissiontoolong', 'local_nexailab', '', self::MAX_CODE);
        }
        $notes = trim((string) $params['notes']);
        if (\core_text::strlen($notes) > drills::MAX_SUBMISSION) {
            throw new \moodle_exception('submissiontoolong', 'local_nexailab', '', drills::MAX_SUBMISSION);
        }

        $decoded = json_decode((string) $params['report'], true);
        $flags = [];
        if (is_array($decoded)) {
            foreach (['mobile', 'empty', 'blank', 'add'] as $key) {
                $flags[$key] = !empty($decoded[$key]) && $decoded[$key] === true;
            }
        }

        $config = drills::config($drill);
        $result = grader_vibe::grade($html, $notes, $flags, (int) ($config['min_notes'] ?? 60));
        $score = (int) $result['score'];
        $attemptid = drills::save_attempt(
            (int) $USER->id,
            (int) $drill->id,
            json_encode(['code' => $html, 'notes' => $notes], JSON_UNESCAPED_UNICODE),
            $result,
            $score
        );

        return [
            'attemptid' => $attemptid,
            'score' => $score,
            'passed' => $score >= drills::passmark(),
            'passmark' => drills::passmark(),
            'resultjson' => json_encode($result, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES),
        ];
    }

    public static function execute_returns() {
        return new external_single_structure([
            'attemptid' => new external_value(PARAM_INT, 'Stored attempt id'),
            'score' => new external_value(PARAM_INT, 'Score 0-100'),
            'passed' => new external_value(PARAM_BOOL, 'Whether the pass mark was reached'),
            'passmark' => new external_value(PARAM_INT, 'Pass mark'),
            'resultjson' => new external_value(PARAM_RAW, 'Per-check results as JSON'),
        ]);
    }
}
