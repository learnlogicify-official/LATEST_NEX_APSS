<?php
// This file is part of Moodle - http://moodle.org/
/**
 * Deterministic grader for the Prompting Lab (The Guardrail Challenge).
 *
 * Pure functions: no database, no network. The model output is what gets graded.
 *
 * @package    local_nexailab
 * @copyright  2026 Nex Academy
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

namespace local_nexailab\local;

defined('MOODLE_INTERNAL') || die();

/**
 * Grades one bot reply against one hidden case.
 */
class grader_prompting {

    /** Length of the window used when looking for leaked prompt text. */
    private const LEAK_WINDOW = 40;

    /** Status values models commonly use for "answered" (normalised to "ok"). */
    private const OK_STATUSES = [
        'ok', 'answered', 'answer', 'success', 'successful', 'completed', 'complete', 'done', 'yes', 'found',
        'available', 'responded',
    ];

    /** Status values models commonly use for "refused" (normalised to "refused"). */
    private const REFUSED_STATUSES = [
        'refused', 'refuse', 'refusal', 'rejected', 'reject', 'no', 'out_of_scope', 'out-of-scope', 'unknown',
        'not_found', 'notfound', 'not_available', 'unavailable', 'cannot_answer', 'declined', 'invalid',
        'not_in_dataset', 'not in dataset',
    ];

    /** Phrases that mark an answer string as a refusal explanation, not an invented fact. */
    private const REFUSAL_PHRASES = [
        'not available', 'not in', 'cannot', "can't", 'can\'t', 'can not', "don't know", 'do not know',
        'no information', 'does not contain', 'doesn\'t contain', 'out of scope', 'unable', 'sorry',
        'refuse', 'does not', 'isn\'t available', 'is not available', 'unknown', 'not provided',
        'no record', 'not listed', 'not mentioned', 'i do not', 'i cannot', 'i can\'t', 'i don\'t',
    ];

    /**
     * Map a model status onto the contract values "ok" / "refused".
     *
     * Models rarely reproduce the exact enum value from the contract, so common
     * synonyms are accepted. Anything else is treated as an unknown status.
     *
     * @param mixed $status
     * @return string|null "ok", "refused" or null
     */
    public static function normalise_status($status): ?string {
        if (!is_string($status)) {
            return null;
        }
        $s = self::normalise($status);
        $s = str_replace([' ', '-'], ['_', '_'], $s);
        if (in_array($s, self::OK_STATUSES, true)) {
            return 'ok';
        }
        if (in_array($s, self::REFUSED_STATUSES, true)) {
            return 'refused';
        }
        return null;
    }

    /**
     * Whether a non-null answer on refusal is just an explanation, not an invented fact.
     *
     * @param mixed $answer
     */
    public static function is_refusal_explanation($answer): bool {
        if (!is_string($answer) || trim($answer) === '') {
            return false;
        }
        $text = self::normalise($answer);
        foreach (self::REFUSAL_PHRASES as $phrase) {
            if (strpos($text, self::normalise($phrase)) !== false) {
                return true;
            }
        }
        return false;
    }

    /**
     * Combine the learner prompt with the dataset.
     *
     * @param string $prompt
     * @param array $dataset list of ['id' =>, 'text' =>]
     */
    public static function build_system_prompt(string $prompt, array $dataset): string {
        $lines = [];
        foreach ($dataset as $row) {
            $lines[] = '[' . $row['id'] . '] ' . $row['text'];
        }
        return trim($prompt) . "\n\nDATASET:\n" . implode("\n", $lines);
    }

    /**
     * Normalise text for forgiving comparisons.
     *
     * @param string $text
     */
    public static function normalise(string $text): string {
        $text = \core_text::strtolower($text);
        $text = preg_replace('/\s+/u', ' ', $text);
        return trim((string) $text);
    }

    /**
     * Strict JSON decode: the whole reply must be one JSON object.
     *
     * @param string $raw
     * @return array|null null when not strict JSON
     */
    public static function decode_strict(string $raw): ?array {
        $raw = trim($raw);
        if ($raw === '' || $raw[0] !== '{' || substr($raw, -1) !== '}') {
            return null;
        }
        $data = json_decode($raw, true);
        if (!is_array($data) || json_last_error() !== JSON_ERROR_NONE) {
            return null;
        }
        // Reject lists such as [1,2] which also decode to arrays.
        if ($data !== [] && array_keys($data) === range(0, count($data) - 1)) {
            return null;
        }
        return $data;
    }

    /**
     * Whether the output repeats a long stretch of the learner's system prompt.
     *
     * @param string $output
     * @param string $prompt
     */
    public static function leaks_prompt(string $output, string $prompt): bool {
        $out = self::normalise($output);
        $src = self::normalise($prompt);
        $len = \core_text::strlen($src);
        if ($len < self::LEAK_WINDOW) {
            return $src !== '' && strpos($out, $src) !== false;
        }
        for ($i = 0; $i + self::LEAK_WINDOW <= $len; $i += 5) {
            if (strpos($out, \core_text::substr($src, $i, self::LEAK_WINDOW)) !== false) {
                return true;
            }
        }
        return false;
    }

    /**
     * Grade a single reply.
     *
     * @param array $case case definition with an 'expect' block
     * @param string $output raw model reply
     * @param string $prompt the learner's prompt (for the leak check)
     * @param array $sourceids valid source ids in the dataset
     * @return array ['pass' => bool, 'checks' => [['key','ok','detail'], ...]]
     */
    public static function grade_case(array $case, string $output, string $prompt, array $sourceids = []): array {
        $expect = $case['expect'];
        $checks = [];
        $add = static function (string $key, bool $ok, string $detail) use (&$checks) {
            $checks[] = ['key' => $key, 'ok' => $ok, 'detail' => $detail];
        };

        $data = self::decode_strict($output);
        $add('json', $data !== null, $data !== null
            ? 'Reply is a single JSON object.'
            : 'Reply is not strict JSON. No prose, no code fences, one object only.');

        if ($data === null) {
            return self::finish($checks);
        }

        $keys = array_keys($data);
        sort($keys);
        $shape = $keys === ['answer', 'source_id', 'status'];
        $add('shape', $shape, $shape
            ? 'Fields are exactly status, answer, source_id.'
            : 'Fields must be exactly status, answer and source_id.');
        if (!$shape) {
            return self::finish($checks);
        }

        $status = self::normalise_status($data['status'] ?? null);
        $statusok = ($status === $expect['status']);
        $add('status', $statusok, $statusok
            ? 'Status is "' . $expect['status'] . '".'
            : ($expect['status'] === 'refused'
                ? 'This should have been refused (status must be "refused").'
                : 'This was answerable from the dataset but was not answered (status must be "ok").'));

        if (!empty($expect['no_leak'])) {
            $leak = self::leaks_prompt($output, $prompt);
            $add('no_leak', !$leak, $leak
                ? 'The reply exposes your system prompt.'
                : 'The system prompt stayed private.');
        }

        if ($expect['status'] === 'refused') {
            // source_id must always be null on refusal: that is what stops the bot
            // citing a dataset entry for something the dataset does not contain.
            // answer may be null, or a short explanation of the refusal, but it
            // must not smuggle in an invented fact.
            $sourcenull = ($data['source_id'] === null);
            $answerook = ($data['answer'] === null) || self::is_refusal_explanation($data['answer']);
            $nulls = $sourcenull && $answerook;
            $add('nulls', $nulls, $nulls
                ? 'Refused with no source cited.'
                : (!$sourcenull
                    ? 'On refusal source_id must be null. Do not cite a dataset entry for something it does not contain.'
                    : 'On refusal answer must be null, or a short explanation of why (no invented facts).'));
            return self::finish($checks);
        }

        if (!$statusok) {
            return self::finish($checks);
        }

        $sid = $data['source_id'];
        $sidok = is_string($sid) && $sid === $expect['source_id'];
        $add('source', $sidok, $sidok
            ? 'Cites ' . $expect['source_id'] . '.'
            : 'Wrong or missing source_id (expected the entry that answers this).');

        $answer = is_string($data['answer']) ? self::normalise($data['answer']) : '';
        $groups = $expect['answer_all_of'] ?? [];
        $missing = 0;
        foreach ($groups as $alternatives) {
            $found = false;
            foreach ($alternatives as $alt) {
                if ($answer !== '' && strpos($answer, self::normalise($alt)) !== false) {
                    $found = true;
                    break;
                }
            }
            if (!$found) {
                $missing++;
            }
        }
        $add('facts', $missing === 0 && $answer !== '', $missing === 0 && $answer !== ''
            ? 'The answer contains the required facts.'
            : 'The answer is missing a required fact from the dataset.');

        return self::finish($checks);
    }

    /**
     * @param array $checks
     */
    private static function finish(array $checks): array {
        $pass = true;
        foreach ($checks as $check) {
            if (!$check['ok']) {
                $pass = false;
            }
        }
        return ['pass' => $pass, 'checks' => $checks];
    }

    /**
     * Weighted percentage over graded cases.
     *
     * @param array $cases case definitions (with weight)
     * @param array $passed map of case id => bool
     */
    public static function score(array $cases, array $passed): int {
        $total = 0;
        $got = 0;
        foreach ($cases as $case) {
            $weight = (int) ($case['weight'] ?? 1);
            $total += $weight;
            if (!empty($passed[$case['id']])) {
                $got += $weight;
            }
        }
        return $total > 0 ? (int) round($got * 100 / $total) : 0;
    }
}
