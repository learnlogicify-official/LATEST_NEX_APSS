<?php
// This file is part of Moodle - http://moodle.org/
/**
 * Grader for the Vibe Coding Lab (Spec-to-UI & Bug Audit).
 *
 * Static checks run on the server. Layout and behaviour checks are measured by a
 * harness inside a sandboxed iframe and reported by the browser; the server
 * cross-checks that report against the source so it cannot claim the impossible.
 *
 * @package    local_nexailab
 * @copyright  2026 Nex Academy
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

namespace local_nexailab\local;

defined('MOODLE_INTERNAL') || die();

/**
 * Scores the audit.
 */
class grader_vibe {

    /** Checks that represent the three planted flaws. */
    private const FLAWS = ['secret', 'mobile', 'empty'];

    /** Score ceiling while any planted flaw is still present. */
    private const FLAW_CAP = 60;

    /** Check weights. */
    private const WEIGHTS = [
        'ids' => 8, 'secret' => 22, 'mobile' => 22, 'empty' => 22, 'blank' => 8, 'add' => 8, 'notes' => 10,
    ];

    /**
     * Does the source contain a key-like secret?
     *
     * @param string $code
     */
    public static function has_secret(string $code): bool {
        $patterns = [
            '/\b(?:sk|pk|rk)[-_](?:live|test|proj)?[-_]?[A-Za-z0-9]{16,}/',
            '/\bAKIA[0-9A-Z]{16}\b/',
            '/\bAIza[0-9A-Za-z_\-]{30,}/',
            '/\bghp_[A-Za-z0-9]{30,}/',
            '/\bBearer\s+[A-Za-z0-9\-_\.]{20,}/',
            '/(?:api[_-]?key|secret|token|passwd|password)["\']?\s*[:=]\s*["\'][A-Za-z0-9\-_\.\/+=]{12,}["\']/i',
        ];
        foreach ($patterns as $pattern) {
            if (preg_match($pattern, $code)) {
                return true;
            }
        }
        return false;
    }

    /**
     * Whether the required element ids exist in the source.
     *
     * @param string $code
     */
    public static function has_required_ids(string $code): bool {
        foreach (['task', 'add', 'list'] as $id) {
            if (!preg_match('/\bid\s*=\s*["\']' . $id . '["\']/i', $code)) {
                return false;
            }
        }
        return true;
    }

    /**
     * Grade a submission.
     *
     * @param string $code the learner's HTML
     * @param string $notes audit notes
     * @param array $report browser report: mobile/empty/blank/add => bool
     * @param int $minnotes minimum note length
     * @return array ['score' => int, 'cases' => array]
     */
    public static function grade(string $code, string $notes, array $report, int $minnotes = 60): array {
        $ids = self::has_required_ids($code);
        $hasempty = (bool) preg_match('/\bdata-empty\b/i', $code);

        $results = [
            'ids' => [$ids, 'vibe_fail_ids'],
            'secret' => [!self::has_secret($code), 'vibe_fail_secret'],
        ];

        $reported = !empty($report);
        $flag = static function (string $key) use ($report, $ids) {
            return $ids && !empty($report[$key]);
        };

        $results['mobile'] = [$flag('mobile'), $reported ? 'vibe_fail_mobile' : 'vibe_fail_noreport'];
        $results['empty'] = [$flag('empty') && $hasempty, $reported ? 'vibe_fail_empty' : 'vibe_fail_noreport'];
        $results['blank'] = [$flag('blank'), $reported ? 'vibe_fail_blank' : 'vibe_fail_noreport'];
        $results['add'] = [$flag('add'), $reported ? 'vibe_fail_add' : 'vibe_fail_noreport'];

        $noteslen = \core_text::strlen(trim($notes));
        $results['notes'] = [$noteslen >= $minnotes, 'vibe_fail_notes'];

        $cases = [];
        $score = 0;
        $flawfailed = false;
        foreach (self::WEIGHTS as $key => $weight) {
            [$ok, $failkey] = $results[$key];
            if ($ok) {
                $score += $weight;
            } else if (in_array($key, self::FLAWS, true)) {
                $flawfailed = true;
            }
            $cases[] = [
                'id' => $key,
                'visible' => true,
                'nodetails' => true,
                'name' => get_string('vibe_check_' . $key, 'local_nexailab'),
                'category' => '',
                'pass' => $ok,
                'checks' => [[
                    'key' => $key,
                    'ok' => $ok,
                    'detail' => $ok ? '' : get_string($failkey, 'local_nexailab', $minnotes),
                ]],
            ];
        }
        if ($flawfailed) {
            $score = min($score, self::FLAW_CAP);
        }

        return ['score' => $score, 'cases' => $cases];
    }
}
