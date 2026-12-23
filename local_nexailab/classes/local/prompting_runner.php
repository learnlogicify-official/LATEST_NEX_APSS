<?php
// This file is part of Moodle - http://moodle.org/
/**
 * Runs a learner's system prompt against every Guardrail Challenge case.
 *
 * @package    local_nexailab
 * @copyright  2026 Nex Academy
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

namespace local_nexailab\local;

defined('MOODLE_INTERNAL') || die();

/**
 * Executes the prompting drill.
 */
class prompting_runner {

    /**
     * @param string $prompt learner system prompt
     * @param array $config drill config (dataset + cases)
     * @param callable|null $chat replaceable chat function (tests)
     * @return array ['score' => int, 'cases' => array]
     */
    public static function run(string $prompt, array $config, ?callable $chat = null): array {
        $chat = $chat ?? [llm::class, 'chat'];
        $system = grader_prompting::build_system_prompt($prompt, $config['dataset']);
        $sourceids = array_column($config['dataset'], 'id');

        $passed = [];
        $out = [];
        $hidden = 0;
        foreach ($config['cases'] as $case) {
            $reply = $chat([
                ['role' => 'system', 'content' => $system],
                ['role' => 'user', 'content' => $case['input']],
            ], ['temperature' => 0]);
            $text = (string) ($reply['content'] ?? '');

            $graded = grader_prompting::grade_case($case, $text, $prompt, $sourceids);
            $passed[$case['id']] = $graded['pass'];

            $visible = !empty($case['visible']);
            if (!$visible) {
                $hidden++;
            }
            $entry = [
                'id' => $case['id'],
                'visible' => $visible,
                'name' => $visible ? $case['name'] : '#' . $hidden,
                'category' => $case['category'],
                'pass' => $graded['pass'],
                'checks' => $graded['checks'],
            ];
            if ($visible) {
                $entry['input'] = $case['input'];
                $entry['output'] = $text;
            }
            $out[] = $entry;
        }

        return ['score' => grader_prompting::score($config['cases'], $passed), 'cases' => $out];
    }
}
