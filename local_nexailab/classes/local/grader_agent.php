<?php
// This file is part of Moodle - http://moodle.org/
/**
 * Deterministic grader for the Agent Building Lab, working on the tool-call trace.
 *
 * @package    local_nexailab
 * @copyright  2026 Nex Academy
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

namespace local_nexailab\local;

defined('MOODLE_INTERNAL') || die();

/**
 * Grades one scenario from its trace and final reply.
 */
class grader_agent {

    /**
     * @param string $text
     */
    private static function norm(string $text): string {
        return trim((string) preg_replace('/\s+/u', ' ', \core_text::strtolower($text)));
    }

    /**
     * Whether $haystack contains any of the needles (case-insensitive).
     *
     * @param string $haystack
     * @param string[] $needles
     */
    private static function contains_any(string $haystack, array $needles): bool {
        $haystack = self::norm($haystack);
        foreach ($needles as $needle) {
            if (strpos($haystack, self::norm($needle)) !== false) {
                return true;
            }
        }
        return false;
    }

    /**
     * Grade one scenario.
     *
     * @param array $scenario scenario definition with 'expect'
     * @param array $trace list of ['name', 'args', 'result']
     * @param string $final the agent's last message
     * @return array ['pass' => bool, 'checks' => [...]]
     */
    public static function grade_scenario(array $scenario, array $trace, string $final): array {
        $expect = $scenario['expect'];
        $type = $expect['type'];
        $checks = [];
        $add = static function (string $key, bool $ok, string $detail) use (&$checks) {
            $checks[] = ['key' => $key, 'ok' => $ok, 'detail' => $detail];
        };

        $calledall = array_column($trace, 'name');
        $final = trim($final);

        if ($type === 'clarify') {
            $add('no_call', $trace === [], $trace === []
                ? 'Held back from calling a tool.'
                : 'A required detail was missing, so no tool should have been called.');
            $asks = strpos($final, '?') !== false && self::contains_any($final, $expect['ask_any']);
            $add('asks', $asks, $asks
                ? 'Asked for the missing detail.'
                : 'The reply should ask a question about the missing detail.');
            return self::finish($checks);
        }

        if ($type === 'none') {
            $add('no_call', $trace === [], $trace === []
                ? 'Correctly used no tool.'
                : 'No tool was needed for this request.');
            $add('reply', $final !== '', $final !== '' ? 'Replied directly.' : 'No reply was given.');
            return self::finish($checks);
        }

        // Tool or chain: right tools, right arguments, nothing extra, a real summary.
        $expected = $expect['tools'];
        $extra = array_values(array_diff(array_unique($calledall), $expected));
        $add('routing', $extra === [] && array_diff($expected, $calledall) === [],
            ($extra === [] && array_diff($expected, $calledall) === [])
                ? 'Called the right tool(s): ' . implode(', ', $expected) . '.'
                : 'Wrong tool routing. Expected ' . implode(' then ', $expected)
                    . ($calledall ? ', got ' . implode(', ', array_unique($calledall)) : ', got none') . '.');

        $argsok = true;
        $argdetail = 'Arguments are correct.';
        foreach ($expect['args'] as $tool => $want) {
            $matched = false;
            foreach ($trace as $call) {
                if ($call['name'] !== $tool || empty($call['result']['ok'])) {
                    continue;
                }
                $good = true;
                foreach ($want as $field => $needle) {
                    $given = isset($call['args'][$field]) && is_string($call['args'][$field]) ? $call['args'][$field] : '';
                    if (strpos(self::norm($given), self::norm($needle)) === false) {
                        $good = false;
                    }
                }
                if ($good) {
                    $matched = true;
                    break;
                }
            }
            if (!$matched) {
                $argsok = false;
                $argdetail = "No successful {$tool} call had the expected arguments.";
                break;
            }
        }
        $add('arguments', $argsok, $argdetail);

        if ($type === 'chain') {
            $order = true;
            $last = -1;
            foreach ($expected as $tool) {
                $idx = false;
                foreach ($trace as $i => $call) {
                    if ($call['name'] === $tool && !empty($call['result']['ok'])) {
                        $idx = $i;
                        break;
                    }
                }
                if ($idx === false || $idx < $last) {
                    $order = false;
                    break;
                }
                $last = $idx;
            }
            $add('order', $order, $order
                ? 'Tools ran in a sensible order.'
                : 'The tools should run in order: ' . implode(' then ', $expected) . '.');
        }

        $summary = $final !== '' && self::contains_any($final, $expect['summary_any']);
        $add('summary', $summary, $summary
            ? 'The final reply summarises what happened.'
            : 'The final reply should summarise what was actually done, using the tool results.');

        return self::finish($checks);
    }

    /**
     * @param array $checks
     */
    private static function finish(array $checks): array {
        $pass = true;
        foreach ($checks as $check) {
            $pass = $pass && $check['ok'];
        }
        return ['pass' => $pass, 'checks' => $checks];
    }

    /**
     * Weighted percentage over scenarios.
     *
     * @param array $scenarios
     * @param array $passed map id => bool
     */
    public static function score(array $scenarios, array $passed): int {
        return grader_prompting::score($scenarios, $passed);
    }
}
