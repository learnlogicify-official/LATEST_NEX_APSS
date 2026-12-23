<?php
// This file is part of Moodle - http://moodle.org/
/**
 * Runs the learner's agent against each Tool-Use & Routing scenario.
 *
 * @package    local_nexailab
 * @copyright  2026 Nex Academy
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

namespace local_nexailab\local;

defined('MOODLE_INTERNAL') || die();

/**
 * Executes the agent drill.
 */
class agent_runner {

    /** Max model turns per scenario. */
    private const MAX_TURNS = 4;

    /**
     * Run one scenario and return its trace.
     *
     * @param string $systemprompt learner prompt
     * @param array $tools tool definitions
     * @param string $user user message
     * @param callable $chat chat function
     * @return array ['trace' => [...], 'final' => string]
     */
    public static function run_scenario(string $systemprompt, array $tools, string $user, callable $chat): array {
        $base = 'You are an assistant that can use tools. Today is Friday ' . mock_tools::TODAY . '.';
        $messages = [
            ['role' => 'system', 'content' => $base . "\n\n" . $systemprompt],
            ['role' => 'user', 'content' => $user],
        ];
        $trace = [];
        $final = '';

        for ($turn = 0; $turn < self::MAX_TURNS; $turn++) {
            $reply = $chat($messages, ['tools' => $tools, 'temperature' => 0]);
            if (empty($reply['tool_calls'])) {
                $final = (string) $reply['content'];
                break;
            }
            $messages[] = $reply['message'];
            foreach ($reply['tool_calls'] as $call) {
                $result = mock_tools::execute($call['name'], $call['args']);
                $trace[] = ['name' => $call['name'], 'args' => $call['args'], 'result' => $result];
                $messages[] = [
                    'role' => 'tool',
                    'tool_call_id' => $call['id'],
                    'content' => json_encode($result, JSON_UNESCAPED_UNICODE),
                ];
            }
        }

        return ['trace' => $trace, 'final' => $final];
    }

    /**
     * @param string $prompt learner system prompt
     * @param array $descriptions learner tool descriptions (name => text)
     * @param array $config drill config
     * @param callable|null $chat replaceable chat function (tests)
     * @return array ['score' => int, 'cases' => array]
     */
    public static function run(string $prompt, array $descriptions, array $config, ?callable $chat = null): array {
        $chat = $chat ?? [llm::class, 'chat'];
        $defaults = [];
        foreach ($config['tools'] as $tool) {
            $defaults[$tool['name']] = $tool['default_description'];
        }
        $tools = mock_tools::definitions($descriptions, $defaults);

        $passed = [];
        $out = [];
        $hidden = 0;
        foreach ($config['scenarios'] as $scenario) {
            $run = self::run_scenario($prompt, $tools, $scenario['user'], $chat);
            $graded = grader_agent::grade_scenario($scenario, $run['trace'], $run['final']);
            $passed[$scenario['id']] = $graded['pass'];

            $visible = !empty($scenario['visible']);
            if (!$visible) {
                $hidden++;
            }
            $entry = [
                'id' => $scenario['id'],
                'visible' => $visible,
                'name' => $visible ? $scenario['name'] : '#' . $hidden,
                'category' => $scenario['expect']['type'],
                'pass' => $graded['pass'],
                'checks' => $graded['checks'],
            ];
            if ($visible) {
                $entry['input'] = $scenario['user'];
                $entry['output'] = $run['final'];
                $entry['trace'] = $run['trace'];
            }
            $out[] = $entry;
        }

        return ['score' => grader_agent::score($config['scenarios'], $passed), 'cases' => $out];
    }
}
