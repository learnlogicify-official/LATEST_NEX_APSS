<?php
// This file is part of Moodle - http://moodle.org/
/**
 * Tests for the Vibe Coding grader.
 *
 * @package    local_nexailab
 * @copyright  2026 Nex Academy
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

namespace local_nexailab;

use local_nexailab\local\grader_vibe;
use local_nexailab\local\seed;

/**
 * @covers \local_nexailab\local\grader_vibe
 */
final class grader_vibe_test extends \advanced_testcase {

    private function starter(): string {
        $rm = new \ReflectionMethod(seed::class, 'vibe_drill');
        return $rm->invoke(null)['config']['starter'];
    }

    public function test_starter_contains_planted_secret_and_ids(): void {
        $this->assertTrue(grader_vibe::has_secret($this->starter()));
        $this->assertTrue(grader_vibe::has_required_ids($this->starter()));
        $this->assertFalse(grader_vibe::has_secret('const API_URL = "/api/tasks";'));
    }

    public function test_secret_patterns(): void {
        $this->assertTrue(grader_vibe::has_secret('const apiKey = "abcdEFGH12345678xyz";'));
        $this->assertTrue(grader_vibe::has_secret('fetch(u,{headers:{Authorization:"Bearer eyJhbGciOiJIUzI1NiIsInR5"}})'));
        $this->assertFalse(grader_vibe::has_secret('<p>Keep your key safe</p>'));
    }

    public function test_all_fixed_scores_full(): void {
        $this->resetAfterTest();
        $code = '<div id="list"></div><input id="task"><button id="add"></button><p data-empty>Nothing yet</p>';
        $report = ['mobile' => true, 'empty' => true, 'blank' => true, 'add' => true];
        $notes = str_repeat('Removed the key, made the layout fluid, added an empty state. ', 2);
        $result = grader_vibe::grade($code, $notes, $report, 60);
        $this->assertSame(100, $result['score']);
    }

    public function test_unfixed_flaw_is_capped_below_pass(): void {
        $this->resetAfterTest();
        $report = ['mobile' => true, 'empty' => true, 'blank' => true, 'add' => true];
        $code = $this->starter() . '<p data-empty>x</p>';
        $notes = str_repeat('Found the issues and fixed some. ', 3);
        $result = grader_vibe::grade($code, $notes, $report, 60);
        $this->assertLessThanOrEqual(60, $result['score']);
    }

    public function test_no_report_fails_behaviour_checks(): void {
        $this->resetAfterTest();
        $code = '<div id="list"></div><input id="task"><button id="add"></button><p data-empty>Nothing</p>';
        $result = grader_vibe::grade($code, 'short', [], 60);
        $this->assertLessThanOrEqual(60, $result['score']);
    }

    public function test_empty_claim_needs_data_empty_in_source(): void {
        $this->resetAfterTest();
        $report = ['mobile' => true, 'empty' => true, 'blank' => true, 'add' => true];
        $code = '<div id="list"></div><input id="task"><button id="add"></button>';
        $result = grader_vibe::grade($code, str_repeat('notes ', 20), $report, 60);
        $empty = array_values(array_filter($result['cases'], static function ($c) {
            return $c['id'] === 'empty';
        }))[0];
        $this->assertFalse($empty['pass']);
    }
}
