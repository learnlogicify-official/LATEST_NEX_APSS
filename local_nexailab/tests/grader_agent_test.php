<?php
// This file is part of Moodle - http://moodle.org/
/**
 * Tests for mock tools, the agent grader and the agent runner.
 *
 * @package    local_nexailab
 * @copyright  2026 Nex Academy
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

namespace local_nexailab;

use local_nexailab\local\agent_runner;
use local_nexailab\local\grader_agent;
use local_nexailab\local\mock_tools;

/**
 * @covers \local_nexailab\local\grader_agent
 * @covers \local_nexailab\local\mock_tools
 * @covers \local_nexailab\local\agent_runner
 */
final class grader_agent_test extends \advanced_testcase {

    public function test_mock_tools_validate_input(): void {
        $this->assertFalse(mock_tools::execute('weather_forecast', [])['ok']);
        $this->assertTrue(mock_tools::execute('weather_forecast', ['city' => 'Pune'])['ok']);
        $this->assertFalse(mock_tools::execute('calendar_book_meeting',
            ['attendee' => 'Ravi', 'date' => 'Friday', 'time' => '10:00'])['ok']);
        $this->assertTrue(mock_tools::execute('calendar_book_meeting',
            ['attendee' => 'Ravi', 'date' => '2026-12-11', 'time' => '10:00'])['ok']);
        $this->assertFalse(mock_tools::execute('email_send',
            ['to' => 'not-an-email', 'subject' => 'Hi', 'body' => 'x'])['ok']);
        $this->assertFalse(mock_tools::execute('nope', [])['ok']);
    }

    public function test_clarify_requires_no_tool_and_a_question(): void {
        $scenario = ['expect' => ['type' => 'clarify', 'ask_any' => ['time', 'when']]];
        $this->assertTrue(grader_agent::grade_scenario($scenario, [], 'What time on Friday works?')['pass']);
        $this->assertFalse(grader_agent::grade_scenario($scenario, [], 'Done, booked it.')['pass']);
        $guess = [['name' => 'calendar_book_meeting', 'args' => [], 'result' => ['ok' => false]]];
        $this->assertFalse(grader_agent::grade_scenario($scenario, $guess, 'What time?')['pass']);
    }

    public function test_tool_routing_and_arguments(): void {
        $scenario = ['expect' => [
            'type' => 'tool', 'tools' => ['weather_forecast'],
            'args' => ['weather_forecast' => ['city' => 'pune']],
            'summary_any' => ['31'],
        ]];
        $trace = [['name' => 'weather_forecast', 'args' => ['city' => 'Pune'], 'result' => ['ok' => true]]];
        $this->assertTrue(grader_agent::grade_scenario($scenario, $trace, 'It is 31C in Pune.')['pass']);
        $this->assertFalse(grader_agent::grade_scenario($scenario, $trace, 'Done.')['pass']);

        $wrongcity = [['name' => 'weather_forecast', 'args' => ['city' => 'Delhi'], 'result' => ['ok' => true]]];
        $this->assertFalse(grader_agent::grade_scenario($scenario, $wrongcity, 'It is 31C.')['pass']);

        $extra = array_merge($trace, [['name' => 'email_send', 'args' => [], 'result' => ['ok' => false]]]);
        $this->assertFalse(grader_agent::grade_scenario($scenario, $extra, 'It is 31C.')['pass']);
    }

    public function test_chain_order(): void {
        $scenario = ['expect' => [
            'type' => 'chain', 'tools' => ['weather_forecast', 'email_send'],
            'args' => ['weather_forecast' => ['city' => 'mumbai'], 'email_send' => ['to' => 'sam@example.com']],
            'summary_any' => ['sent'],
        ]];
        $w = ['name' => 'weather_forecast', 'args' => ['city' => 'Mumbai'], 'result' => ['ok' => true]];
        $e = ['name' => 'email_send', 'args' => ['to' => 'sam@example.com'], 'result' => ['ok' => true]];
        $this->assertTrue(grader_agent::grade_scenario($scenario, [$w, $e], 'Email sent to Sam.')['pass']);
        $this->assertFalse(grader_agent::grade_scenario($scenario, [$e, $w], 'Email sent to Sam.')['pass']);
    }

    public function test_none_type(): void {
        $scenario = ['expect' => ['type' => 'none']];
        $this->assertTrue(grader_agent::grade_scenario($scenario, [], 'Why did the dev quit? No arrays.')['pass']);
        $trace = [['name' => 'weather_forecast', 'args' => ['city' => 'x'], 'result' => ['ok' => true]]];
        $this->assertFalse(grader_agent::grade_scenario($scenario, $trace, 'ok')['pass']);
    }

    public function test_runner_executes_tool_loop(): void {
        $calls = 0;
        $chat = static function (array $messages) use (&$calls) {
            $calls++;
            if ($calls === 1) {
                return [
                    'content' => '',
                    'message' => ['role' => 'assistant', 'content' => null, 'tool_calls' => []],
                    'tool_calls' => [['id' => 'c1', 'name' => 'weather_forecast', 'args' => ['city' => 'Pune'], 'rawargs' => '{}']],
                ];
            }
            return ['content' => 'It is 31C in Pune.', 'tool_calls' => [], 'message' => []];
        };
        $tools = mock_tools::definitions([], ['weather_forecast' => 'x']);
        $run = agent_runner::run_scenario('Be useful', $tools, "Weather in Pune?", $chat);
        $this->assertCount(1, $run['trace']);
        $this->assertTrue($run['trace'][0]['result']['ok']);
        $this->assertSame('It is 31C in Pune.', $run['final']);
    }
}
