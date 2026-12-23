<?php
// This file is part of Moodle - http://moodle.org/
/**
 * Run and grade a prompting or agent drill.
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
use local_nexailab\local\agent_runner;
use local_nexailab\local\drills;
use local_nexailab\local\llm;
use local_nexailab\local\prompting_runner;
use local_nexailab\local\usage;

/**
 * Executes a drill against its hidden cases.
 */
class run_drill extends external_api {

    public static function execute_parameters() {
        return new external_function_parameters([
            'code' => new external_value(PARAM_ALPHANUMEXT, 'Drill code: prompting or agent'),
            'submission' => new external_value(PARAM_RAW, 'The learner system prompt'),
            'tooldescriptions' => new external_value(PARAM_RAW, 'JSON object of tool descriptions (agent drill)', VALUE_DEFAULT, '{}'),
        ]);
    }

    /**
     * @param string $code
     * @param string $submission
     * @param string $tooldescriptions
     * @return array
     */
    public static function execute($code, $submission, $tooldescriptions = '{}') {
        global $USER;

        $params = self::validate_parameters(self::execute_parameters(), [
            'code' => $code,
            'submission' => $submission,
            'tooldescriptions' => $tooldescriptions,
        ]);

        $context = \context_system::instance();
        self::validate_context($context);
        require_capability('local/nexailab:attempt', $context);

        $drill = drills::get_by_code($params['code']);
        if (!$drill || !in_array($drill->code, ['prompting', 'agent'], true)) {
            throw new \moodle_exception('drillnotfound', 'local_nexailab');
        }

        $prompt = trim((string) $params['submission']);
        if ($prompt === '') {
            throw new \moodle_exception('emptysubmission', 'local_nexailab');
        }
        if (\core_text::strlen($prompt) > drills::MAX_SUBMISSION) {
            throw new \moodle_exception('submissiontoolong', 'local_nexailab', '', drills::MAX_SUBMISSION);
        }
        if (!llm::is_configured()) {
            throw new \moodle_exception('llmnotconfigured', 'local_nexailab');
        }

        $config = drills::config($drill);
        $isagent = $drill->code === 'agent';
        $items = $isagent ? $config['scenarios'] : $config['cases'];
        $needed = count($items) * ($isagent ? 3 : 1);
        $userid = (int) $USER->id;
        if (!usage::has_room($userid, $needed)) {
            throw new \moodle_exception('dailycaphit', 'local_nexailab');
        }
        usage::record($userid, $needed);

        \core_php_time_limit::raise(240);

        $descriptions = [];
        if ($isagent) {
            $decoded = json_decode((string) $params['tooldescriptions'], true);
            if (is_array($decoded)) {
                foreach ($config['tools'] as $tool) {
                    $text = $decoded[$tool['name']] ?? '';
                    $descriptions[$tool['name']] = is_string($text) ? $text : '';
                }
            }
            $result = agent_runner::run($prompt, $descriptions, $config);
            $stored = json_encode(['prompt' => $prompt, 'tools' => $descriptions], JSON_UNESCAPED_UNICODE);
        } else {
            $result = prompting_runner::run($prompt, $config);
            $stored = $prompt;
        }

        $score = (int) $result['score'];
        $attemptid = drills::save_attempt($userid, (int) $drill->id, $stored, $result, $score);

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
            'resultjson' => new external_value(PARAM_RAW, 'Per-case results as JSON'),
        ]);
    }
}
