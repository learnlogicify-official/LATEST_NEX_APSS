<?php
// This file is part of Moodle - http://moodle.org/
//
// Moodle is free software: you can redistribute it and/or modify
// it under the terms of the GNU General Public License as published by
// the Free Software Foundation, either version 3 of the License, or
// (at your option) any later version.
//
// Moodle is distributed in the hope that it will be useful,
// but WITHOUT ANY WARRANTY; without even the implied warranty of
// MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE.  See the
// GNU General Public License for more details.
//
// You should have received a copy of the GNU General Public License
// along with Moodle.  If not, see <http://www.gnu.org/licenses/>.

/**
 * Resolve best-mark CodeRunner submissions for quiz review.
 *
 * Adaptive CodeRunner keeps the highest mark but review normally shows the
 * last answer. This helper finds the graded Check step with the best raw
 * fraction so the review UI can show that code + test results.
 *
 * @package    local_llassessment
 * @copyright  2026 Nex Academy
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

namespace local_llassessment\local;

defined('MOODLE_INTERNAL') || die();

/**
 * CodeRunner review helpers.
 */
final class coderunner_review {

    /**
     * Build slot → best submission payload for the current review attempt.
     *
     * @return array<string,array>
     */
    public static function best_submissions_for_page(): array {
        if (!function_exists('local_llassessment_is_review_page')
                || !local_llassessment_is_review_page()) {
            return [];
        }

        $attemptid = optional_param('attempt', 0, PARAM_INT);
        $cmid = optional_param('cmid', 0, PARAM_INT);
        if ($attemptid < 1) {
            return [];
        }

        try {
            global $CFG;
            require_once($CFG->dirroot . '/mod/quiz/locallib.php');
            $attemptobj = \quiz_create_attempt_handling_errors($attemptid, $cmid ?: null);
        } catch (\Throwable $e) {
            return [];
        }

        $out = [];
        foreach ($attemptobj->get_slots() as $slot) {
            try {
                $qa = $attemptobj->get_question_attempt($slot);
            } catch (\Throwable $e) {
                continue;
            }
            $payload = self::best_for_qa($qa);
            if ($payload) {
                $out[(string) $slot] = $payload;
            }
        }
        return $out;
    }

    /**
     * @param \question_attempt $qa
     * @return array|null
     */
    public static function best_for_qa(\question_attempt $qa): ?array {
        $question = $qa->get_question();
        if (!$question || $question->get_type_name() !== 'coderunner') {
            return null;
        }

        $authoranswer = isset($question->answer) ? (string) $question->answer : '';
        // CodeRunner renderer sometimes stores a leading newline for Ace.
        if ($authoranswer !== '' && $authoranswer[0] === "\n") {
            $authoranswer = substr($authoranswer, 1);
        }
        $authorlang = self::language_from_question($question);
        $awarded = null;
        $maxmark = null;
        try {
            $awarded = $qa->get_mark();
            $maxmark = $qa->get_max_mark();
        } catch (\Throwable $e) {
            $awarded = null;
            $maxmark = null;
        }

        $beststep = null;
        $bestraw = -1.0;

        foreach ($qa->get_step_iterator() as $step) {
            // Only graded Check attempts (ignore Precheck / saves).
            if (!$step->has_behaviour_var('_try')) {
                continue;
            }
            if ((int) $step->get_behaviour_var('_precheck', 0) === 1) {
                continue;
            }
            if ($step->has_behaviour_var('precheck') && !$step->has_behaviour_var('_rawfraction')) {
                continue;
            }

            $raw = $step->get_behaviour_var('_rawfraction', null);
            if ($raw === null || $raw === '') {
                // Fall back to step fraction when raw is missing.
                $raw = $step->get_fraction();
            }
            if ($raw === null || $raw === '') {
                continue;
            }
            $rawf = (float) $raw;
            // Prefer higher raw mark; on ties keep the earliest best.
            if ($beststep === null || $rawf > $bestraw + 1e-9) {
                $bestraw = $rawf;
                $beststep = $step;
            }
        }

        if ($beststep === null) {
            $answer = (string) $qa->get_last_qt_var('answer', '');
            $lang = self::language_from_step_vars($qa->get_last_qt_data());
            if ($lang === '') {
                $lang = $authorlang;
            }
            if (trim($answer) === '' && trim($authoranswer) === '') {
                return [
                    'answer' => '',
                    'language' => $lang,
                    'authorAnswer' => '',
                    'authorLanguage' => $authorlang,
                    'rawfraction' => null,
                    'markpct' => null,
                    'tests' => [],
                    'isbest' => false,
                    'differsFromLast' => false,
                    'awarded' => is_numeric($awarded) ? (float) $awarded : null,
                    'maxmark' => is_numeric($maxmark) ? (float) $maxmark : null,
                    'penalty' => isset($question->penalty) && is_numeric($question->penalty)
                        ? (float) $question->penalty : null,
                    'bestTry' => null,
                ];
            }
            return [
                'answer' => $answer,
                'language' => $lang,
                'authorAnswer' => $authoranswer,
                'authorLanguage' => $authorlang,
                'rawfraction' => null,
                'markpct' => null,
                'tests' => self::tests_from_outcome((string) $qa->get_last_qt_var('_testoutcome', '')),
                'isbest' => false,
                'differsFromLast' => false,
                'awarded' => is_numeric($awarded) ? (float) $awarded : null,
                'maxmark' => is_numeric($maxmark) ? (float) $maxmark : null,
                'penalty' => isset($question->penalty) && is_numeric($question->penalty)
                    ? (float) $question->penalty : null,
                'bestTry' => null,
            ];
        }

        $qtdata = $beststep->get_qt_data();
        $answer = isset($qtdata['answer']) ? (string) $qtdata['answer'] : '';
        if ($answer === '' && $beststep->has_qt_var('answer')) {
            $answer = (string) $beststep->get_qt_var('answer');
        }
        $lastanswer = (string) $qa->get_last_qt_var('answer', '');
        $lang = self::language_from_step_vars($qtdata);
        if ($lang === '') {
            $lang = $authorlang;
        }

        $serial = '';
        if ($beststep->has_qt_var('_testoutcome')) {
            $serial = (string) $beststep->get_qt_var('_testoutcome');
        } else if (isset($qtdata['_testoutcome'])) {
            $serial = (string) $qtdata['_testoutcome'];
        }
        $tests = self::tests_from_outcome($serial);
        $besttry = $beststep->has_behaviour_var('_try')
            ? (int) $beststep->get_behaviour_var('_try') : null;

        return [
            'answer' => $answer,
            'language' => $lang,
            'authorAnswer' => $authoranswer,
            'authorLanguage' => $authorlang,
            'rawfraction' => $bestraw,
            'markpct' => (int) round(max(0, min(1, $bestraw)) * 100),
            'tests' => $tests,
            'isbest' => true,
            // True when last editor/check state may not match this best step.
            'differsFromLast' => trim($answer) !== trim($lastanswer)
                || trim($serial) !== trim((string) $qa->get_last_qt_var('_testoutcome', '')),
            'awarded' => is_numeric($awarded) ? (float) $awarded : null,
            'maxmark' => is_numeric($maxmark) ? (float) $maxmark : null,
            'penalty' => isset($question->penalty) && is_numeric($question->penalty)
                ? (float) $question->penalty : null,
            'bestTry' => $besttry,
        ];
    }

    /**
     * Default language for a CodeRunner question definition.
     *
     * @param object $question
     * @return string
     */
    private static function language_from_question(object $question): string {
        if (!empty($question->language) && is_scalar($question->language)) {
            return (string) $question->language;
        }
        $acelang = isset($question->acelang) ? (string) $question->acelang : '';
        if ($acelang === '') {
            return '';
        }
        // Prefer starred default in multilanguage lists: "c,python3*,java".
        if (preg_match('/([^,\s]+)\*/', $acelang, $m)) {
            return $m[1];
        }
        $parts = preg_split('/\s*,\s*/', $acelang);
        return $parts && $parts[0] !== '' ? (string) $parts[0] : '';
    }

    /**
     * @param array $qtdata
     * @return string
     */
    private static function language_from_step_vars(array $qtdata): string {
        foreach (['language', 'answer_language', 'coderunner_language', 'lang'] as $key) {
            if (!empty($qtdata[$key]) && is_scalar($qtdata[$key])) {
                return (string) $qtdata[$key];
            }
        }
        return '';
    }

    /**
     * Whether a CodeRunner test row should be treated as hidden in review.
     *
     * Mirrors qtype_coderunner_testing_outcome::should_display_result().
     * Important: do NOT cast display strings like "SHOW" to int — (int)"SHOW" === 0.
     *
     * @param object $row
     * @return bool
     */
    private static function is_test_hidden(object $row): bool {
        if (!empty($row->ishidden) || !empty($row->is_hidden)) {
            return true;
        }
        if (!isset($row->display) || $row->display === '' || $row->display === null) {
            return false;
        }
        if (is_numeric($row->display)) {
            return (int) $row->display === 0;
        }

        $display = strtoupper(trim((string) $row->display));
        if ($display === 'SHOW') {
            return false;
        }
        if ($display === 'HIDE') {
            return true;
        }

        $passed = !empty($row->iscorrect) || !empty($row->is_correct);
        if ($display === 'HIDE_IF_FAIL') {
            return !$passed;
        }
        if ($display === 'HIDE_IF_SUCCEED') {
            return $passed;
        }
        return false;
    }

    /**
     * Convert a serialized CodeRunner testing outcome into review test cards.
     *
     * @param string $serialised
     * @return array
     */
    private static function tests_from_outcome(string $serialised): array {
        $serialised = trim($serialised);
        if ($serialised === '') {
            return [];
        }

        $outcome = null;
        try {
            // Allow CodeRunner outcome / test_result / html_table classes.
            $outcome = @unserialize($serialised, ['allowed_classes' => true]);
        } catch (\Throwable $e) {
            $outcome = false;
        }
        if ($outcome === false || $outcome === null || !is_object($outcome)) {
            return [];
        }

        $results = [];
        if (!empty($outcome->testresults) && is_array($outcome->testresults)) {
            $results = $outcome->testresults;
        } else if (!empty($outcome->results) && is_array($outcome->results)) {
            $results = $outcome->results;
        }

        $tests = [];
        foreach ($results as $tr) {
            if (!is_object($tr) && !is_array($tr)) {
                continue;
            }
            $row = (object) $tr;
            $passed = null;
            if (isset($row->iscorrect)) {
                $passed = (bool) $row->iscorrect;
            } else if (isset($row->is_correct)) {
                $passed = (bool) $row->is_correct;
            } else if (isset($row->awarded) && isset($row->mark) && (float) $row->mark > 0) {
                $passed = ((float) $row->awarded) + 1e-9 >= (float) $row->mark;
            }

            $input = '';
            if (isset($row->stdin) && (string) $row->stdin !== '') {
                $input = (string) $row->stdin;
            } else if (isset($row->testcode)) {
                $input = (string) $row->testcode;
            }

            $tests[] = [
                'hidden' => self::is_test_hidden($row),
                'passed' => $passed === null ? false : (bool) $passed,
                'input' => $input,
                'expected' => isset($row->expected) ? (string) $row->expected : '',
                'got' => isset($row->got) ? (string) $row->got : '',
            ];
        }
        return $tests;
    }
}
