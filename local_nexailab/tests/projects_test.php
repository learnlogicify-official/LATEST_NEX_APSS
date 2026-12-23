<?php
// This file is part of Moodle - http://moodle.org/
/**
 * Tests for the capstone gate, scoring and AI draft parsing.
 *
 * @package    local_nexailab
 * @copyright  2026 Nex Academy
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

namespace local_nexailab;

use local_nexailab\local\drills;
use local_nexailab\local\projects;
use local_nexailab\local\review_draft;
use local_nexailab\local\seed;

/**
 * @covers \local_nexailab\local\projects
 * @covers \local_nexailab\local\review_draft
 * @covers \local_nexailab\local\seed
 */
final class projects_test extends \advanced_testcase {

    private function complete(): array {
        return [
            'milestones' => projects::MILESTONES,
            'promptlog' => str_repeat('Initial spec and prompts. ', 12),
            'unhappy' => ['empty' => str_repeat('a', 25), 'injection' => str_repeat('b', 25), 'missing' => str_repeat('c', 25)],
            'walkthroughurl' => 'https://example.com/video',
            'readme' => '',
        ];
    }

    public function test_complete_submission_passes_gate(): void {
        $this->assertSame([], projects::missing_evidence($this->complete(), 1));
    }

    public function test_each_missing_item_is_reported(): void {
        $data = $this->complete();
        $this->assertContains('missing_proof', projects::missing_evidence($data, 0));

        $data['milestones'] = ['spec'];
        $this->assertContains('missing_milestones', projects::missing_evidence($data, 1));

        $data = $this->complete();
        $data['promptlog'] = 'too short';
        $this->assertContains('missing_promptlog', projects::missing_evidence($data, 1));

        $data = $this->complete();
        $data['unhappy']['injection'] = '';
        $this->assertContains('missing_unhappy', projects::missing_evidence($data, 1));

        $data = $this->complete();
        $data['walkthroughurl'] = 'not a link';
        $this->assertContains('missing_walkthrough', projects::missing_evidence($data, 1));
        $data['readme'] = str_repeat('Architecture notes. ', 10);
        $this->assertSame([], projects::missing_evidence($data, 1));
    }

    public function test_weighted_total(): void {
        $rubric = [['key' => 'a', 'weight' => 75], ['key' => 'b', 'weight' => 25]];
        $this->assertSame(80, projects::weighted_total($rubric, ['a' => 80, 'b' => 80]));
        $this->assertSame(75, projects::weighted_total($rubric, ['a' => 100, 'b' => 0]));
        $this->assertSame(100, projects::weighted_total($rubric, ['a' => 500, 'b' => 100]));
    }

    public function test_seed_is_idempotent_and_complete(): void {
        global $DB;
        $this->resetAfterTest();
        seed::run();
        seed::run();
        $this->assertSame(3, $DB->count_records('local_nexailab_drill'));
        $this->assertSame(5, $DB->count_records('local_nexailab_track'));
        foreach (projects::tracks() as $track) {
            $weights = array_sum(array_column(projects::rubric($track), 'weight'));
            $this->assertSame(100, $weights);
            $this->assertCount(3, projects::features($track));
        }
    }

    public function test_capstones_unlock_after_passed_drill(): void {
        global $DB;
        $this->resetAfterTest();
        $user = $this->getDataGenerator()->create_user();
        seed::run();
        set_config('requiredrills', 1, 'local_nexailab');
        $this->assertFalse(drills::capstones_unlocked((int) $user->id));

        $drill = $DB->get_record('local_nexailab_drill', ['code' => 'prompting']);
        drills::save_attempt((int) $user->id, (int) $drill->id, 'p', ['cases' => []], 50);
        $this->assertFalse(drills::capstones_unlocked((int) $user->id));
        drills::save_attempt((int) $user->id, (int) $drill->id, 'p', ['cases' => []], 90);
        $this->assertTrue(drills::capstones_unlocked((int) $user->id));
    }

    public function test_start_requires_unlock_and_one_active_project(): void {
        global $DB;
        $this->resetAfterTest();
        $user = $this->getDataGenerator()->create_user();
        seed::run();
        set_config('requiredrills', 1, 'local_nexailab');
        $tracks = projects::tracks();

        try {
            projects::start((int) $user->id, (int) $tracks[0]->id);
            $this->fail('Should be locked');
        } catch (\moodle_exception $e) {
            $this->assertSame('capstoneblocked', $e->errorcode);
        }

        $drill = $DB->get_record('local_nexailab_drill', ['code' => 'prompting']);
        drills::save_attempt((int) $user->id, (int) $drill->id, 'p', ['cases' => []], 95);
        $first = projects::start((int) $user->id, (int) $tracks[0]->id);
        $this->assertSame('draft', $first->status);
        $this->assertSame($first->id, projects::start((int) $user->id, (int) $tracks[0]->id)->id);

        $this->expectException(\moodle_exception::class);
        projects::start((int) $user->id, (int) $tracks[1]->id);
    }

    public function test_review_draft_parse(): void {
        $rubric = [['key' => 'features'], ['key' => 'promptlog']];
        $good = json_encode([
            'criteria' => [
                'features' => ['score' => 88.4, 'comment' => 'Solid.'],
                'promptlog' => ['score' => 140, 'comment' => 'Great log.'],
            ],
            'feedback' => 'Nice work.',
        ]);
        $parsed = review_draft::parse($good, $rubric);
        $this->assertSame(88, $parsed['criteria']['features']['score']);
        $this->assertSame(100, $parsed['criteria']['promptlog']['score']);

        $this->assertNull(review_draft::parse('not json', $rubric));
        $missing = json_encode(['criteria' => ['features' => ['score' => 50]]]);
        $this->assertNull(review_draft::parse($missing, $rubric));
        $fenced = "```json\n" . $good . "\n```";
        $this->assertNotNull(review_draft::parse($fenced, $rubric));
    }
}
