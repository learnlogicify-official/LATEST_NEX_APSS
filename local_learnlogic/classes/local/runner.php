<?php
// This file is part of Moodle - http://moodle.org/
/**
 * CodeRunner-backed execution for NexPractice problems.
 *
 * Linked problems (sourcequestionid) run against the live CodeRunner question —
 * same template, grader, and testcases as in the quiz bank.
 *
 * @package    local_learnlogic
 * @copyright  2026 Nex Academy
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

namespace local_learnlogic\local;

defined('MOODLE_INTERNAL') || die();

/**
 * Run sample / all / custom tests via qtype_coderunner_jobrunner.
 */
class runner {

    /**
     * True when CodeRunner plugin files/tables are present (no class bootstrap).
     *
     * @return bool
     */
    public static function coderunner_installed(): bool {
        global $CFG, $DB;
        $question = $CFG->dirroot . '/question/type/coderunner/question.php';
        if (!is_readable($question)) {
            return false;
        }
        try {
            return $DB->get_manager()->table_exists('question_coderunner_options');
        } catch (\Throwable $e) {
            return false;
        }
    }

    /**
     * @return bool
     */
    public static function coderunner_available(): bool {
        if (!self::coderunner_installed()) {
            return false;
        }
        try {
            self::bootstrap_coderunner();
        } catch (\Throwable $e) {
            debugging('NexPractice CodeRunner bootstrap: ' . $e->getMessage(), DEBUG_DEVELOPER);
            return false;
        }
        return class_exists('qtype_coderunner_question') && class_exists('qtype_coderunner_jobrunner');
    }

    /**
     * Load question engine + CodeRunner classes if present.
     */
    public static function bootstrap_coderunner(): void {
        global $CFG;

        require_once($CFG->libdir . '/questionlib.php');
        require_once($CFG->dirroot . '/question/engine/lib.php');

        if (!class_exists('question_behaviour_with_multiple_tries', false)) {
            $behaviourbase = $CFG->dirroot . '/question/behaviour/behaviourbase.php';
            if (is_readable($behaviourbase)) {
                require_once($behaviourbase);
            }
        }

        if (!class_exists('qtype_coderunner_question', false)) {
            $path = $CFG->dirroot . '/question/type/coderunner/question.php';
            if (is_readable($path)) {
                require_once($path);
            }
        }
        if (!class_exists('qtype_coderunner_jobrunner', false)) {
            $path = $CFG->dirroot . '/question/type/coderunner/classes/jobrunner.php';
            if (is_readable($path)) {
                require_once($path);
            }
        }
    }

    /**
     * Load the live CodeRunner question for a NexPractice problem.
     *
     * Always follows the question-bank entry to the **latest version**, so edits
     * in CodeRunner (new Moodle question id) show up in NexPractice without re-import.
     *
     * @param \stdClass $problem
     * @return \qtype_coderunner_question
     */
    public static function load_problem_question($problem): \qtype_coderunner_question {
        if (!self::coderunner_available()) {
            throw new \moodle_exception('nocoderunner', 'local_learnlogic');
        }

        $qid = (int) ($problem->sourcequestionid ?? 0);
        if ($qid < 1) {
            // Legacy fallback: per-language prototype / site default.
            $lang = (string) ($problem->defaultlanguage ?? 'python3');
            $qid = self::prototype_id($lang, 0);
        }
        if ($qid < 1) {
            throw new \moodle_exception('importnotcoderunner', 'local_learnlogic');
        }

        // Moodle 4+ question bank: editing creates a new questionid. Follow the entry.
        $latest = self::latest_question_id($qid);
        if ($latest > 0 && $latest !== $qid) {
            $qid = $latest;
            // Keep the NexPractice link pointed at the current version.
            if (!empty($problem->id)) {
                self::touch_source_question_id((int) $problem->id, $qid);
                $problem->sourcequestionid = $qid;
            }
        }

        $question = \question_bank::load_question($qid);
        if (!($question instanceof \qtype_coderunner_question)) {
            throw new \moodle_exception('importnotcoderunner', 'local_learnlogic');
        }

        // Quiz attempts call get_prototype() during display before grading.
        // NexPractice runs straight into jobrunner, which requires $question->prototype.
        self::ensure_prototype($question);

        return $question;
    }

    /**
     * Resolve a CodeRunner question id to the latest version on the same bank entry.
     *
     * @param int $questionid
     * @return int Latest question id (or the original if versions table missing)
     */
    public static function latest_question_id(int $questionid): int {
        global $DB;

        if ($questionid < 1) {
            return 0;
        }
        if (!$DB->get_manager()->table_exists('question_versions')
                || !$DB->get_manager()->table_exists('question_bank_entries')) {
            return $questionid;
        }

        try {
            // Prefer the newest *ready* version (same as quizzes); fall back to any newest.
            $sql = "SELECT qv2.questionid
                      FROM {question_versions} qv1
                      JOIN {question_versions} qv2
                        ON qv2.questionbankentryid = qv1.questionbankentryid
                     WHERE qv1.questionid = :qid
                       AND qv2.status = :status
                  ORDER BY qv2.version DESC";
            $latest = (int) $DB->get_field_sql($sql, [
                'qid' => $questionid,
                'status' => 'ready',
            ], IGNORE_MISSING);
            if ($latest > 0) {
                return $latest;
            }
            $sqlany = "SELECT qv2.questionid
                         FROM {question_versions} qv1
                         JOIN {question_versions} qv2
                           ON qv2.questionbankentryid = qv1.questionbankentryid
                        WHERE qv1.questionid = :qid
                     ORDER BY qv2.version DESC";
            $latest = (int) $DB->get_field_sql($sqlany, ['qid' => $questionid], IGNORE_MISSING);
            return $latest > 0 ? $latest : $questionid;
        } catch (\Throwable $e) {
            return $questionid;
        }
    }

    /**
     * Persist an updated sourcequestionid after resolving a newer CR version.
     *
     * @param int $problemid
     * @param int $questionid
     */
    private static function touch_source_question_id(int $problemid, int $questionid): void {
        global $DB;
        if ($problemid < 1 || $questionid < 1) {
            return;
        }
        try {
            $DB->set_field('local_learnlogic_problem', 'sourcequestionid', $questionid, ['id' => $problemid]);
            $DB->set_field('local_learnlogic_problem', 'timemodified', time(), ['id' => $problemid]);
            // Linked problems must not keep stale copied local tests.
            if ($DB->get_manager()->table_exists('local_learnlogic_testcase')) {
                $DB->delete_records('local_learnlogic_testcase', ['problemid' => $problemid]);
            }
        } catch (\Throwable $e) {
            // Non-fatal — run still uses $questionid in-memory.
        }
    }

    /**
     * Ensure $question->prototype is a usable CodeRunner question object.
     *
     * load_question() inherits template fields from the prototype but does not
     * attach the prototype object itself (it is set on questiondata during
     * get_question_options, then dropped when options are flattened). Quiz
     * attempts call get_prototype() during display; NexPractice must do the same
     * before run_tests() or CodeRunner reports a missing prototype.
     *
     * @param \qtype_coderunner_question $question
     */
    public static function ensure_prototype(\qtype_coderunner_question $question): void {
        // A prototype question has no parent prototype.
        if ((int) ($question->prototypetype ?? 0) !== 0) {
            $question->prototype = null;
            self::ensure_question_contextid($question);
            return;
        }

        $usable = is_object($question->prototype ?? null)
            && !is_array($question->prototype)
            && !empty($question->prototype->id);

        if (!$usable) {
            // Force CodeRunner to re-resolve (null / duplicate-array both fail run_tests).
            unset($question->prototype);
            if (method_exists($question, 'get_prototype')) {
                $question->get_prototype();
            }
        }

        $proto = $question->prototype ?? null;
        if ($proto === null || is_array($proto) || !is_object($proto) || empty($proto->id)) {
            $proto = self::resolve_prototype_fallback((string) ($question->coderunnertype ?? ''), $question);
            if ($proto !== null) {
                $question->prototype = $proto;
                $qtype = \question_bank::get_qtype('coderunner');
                if ($qtype && method_exists($qtype, 'set_inherited_fields')) {
                    $qtype->set_inherited_fields($question, $proto);
                }
            }
        }

        self::ensure_question_contextid($question);

        if (empty($question->prototype) || is_array($question->prototype)) {
            throw new \moodle_exception(
                'missingprototype',
                'local_learnlogic',
                '',
                (object) ['crtype' => (string) ($question->coderunnertype ?? '?')]
            );
        }
    }

    /**
     * Find a single prototype for $coderunnertype when context lookup fails.
     *
     * Prefers the question's bank context, then system/site, then lowest id.
     *
     * @param string $coderunnertype
     * @param \qtype_coderunner_question $question
     * @return \qtype_coderunner_question|null
     */
    private static function resolve_prototype_fallback(string $coderunnertype, $question) {
        global $DB;

        if ($coderunnertype === '' || !$DB->get_manager()->table_exists('question_coderunner_options')) {
            return null;
        }

        $sql = "SELECT q.id, qc.contextid
                  FROM {question_coderunner_options} qco
                  JOIN {question} q ON qco.questionid = q.id
                  JOIN {question_versions} qv ON qv.questionid = q.id
                  JOIN {question_bank_entries} qbe ON qv.questionbankentryid = qbe.id
                  JOIN {question_categories} qc ON qc.id = qbe.questioncategoryid
                 WHERE qco.prototypetype != 0
                   AND qco.coderunnertype = ?
                   AND qv.version = (
                        SELECT MAX(v.version)
                          FROM {question_versions} v
                          JOIN {question_bank_entries} be ON be.id = v.questionbankentryid
                         WHERE be.id = qbe.id
                   )
              ORDER BY q.id ASC";

        try {
            $rows = $DB->get_records_sql($sql, [$coderunnertype]);
        } catch (\Throwable $e) {
            // Older schema without question_versions — try legacy join.
            $rows = [];
            try {
                $sqllegacy = "SELECT q.id, qc.contextid
                                FROM {question_coderunner_options} qco
                                JOIN {question} q ON qco.questionid = q.id
                                JOIN {question_categories} qc ON qc.id = q.category
                               WHERE qco.prototypetype != 0
                                 AND qco.coderunnertype = ?
                            ORDER BY q.id ASC";
                $rows = $DB->get_records_sql($sqllegacy, [$coderunnertype]);
            } catch (\Throwable $e2) {
                return null;
            }
        }

        if (empty($rows)) {
            return null;
        }

        $prefercontext = 0;
        try {
            if (class_exists('qtype_coderunner') && method_exists('qtype_coderunner', 'question_contextid')) {
                $prefercontext = (int) \qtype_coderunner::question_contextid($question);
            }
        } catch (\Throwable $e) {
            $prefercontext = (int) ($question->contextid ?? 0);
        }

        $chosen = null;
        if ($prefercontext > 0) {
            foreach ($rows as $row) {
                if ((int) $row->contextid === $prefercontext) {
                    $chosen = $row;
                    break;
                }
            }
        }
        if ($chosen === null) {
            // Prefer system / site course context (1) when present.
            foreach ($rows as $row) {
                try {
                    $ctx = \context::instance_by_id((int) $row->contextid, IGNORE_MISSING);
                    if ($ctx && ((int) $ctx->contextlevel === CONTEXT_SYSTEM
                            || ((int) $ctx->contextlevel === CONTEXT_COURSE && (int) $ctx->instanceid === SITEID))) {
                        $chosen = $row;
                        break;
                    }
                } catch (\Throwable $e) {
                    continue;
                }
            }
        }
        if ($chosen === null) {
            $chosen = reset($rows);
        }

        try {
            $proto = \question_bank::load_question((int) $chosen->id);
            if ($proto instanceof \qtype_coderunner_question) {
                return $proto;
            }
        } catch (\Throwable $e) {
            return null;
        }
        return null;
    }

    /**
     * Attach contextid used by CodeRunner file/sandbox helpers.
     *
     * @param \qtype_coderunner_question $question
     */
    private static function ensure_question_contextid($question): void {
        if (!empty($question->contextid)) {
            return;
        }
        try {
            if (class_exists('qtype_coderunner') && method_exists('qtype_coderunner', 'question_contextid')) {
                $question->contextid = (int) \qtype_coderunner::question_contextid($question);
            }
        } catch (\Throwable $e) {
            // Leave unset; CodeRunner will look it up when needed.
        }
    }

    /**
     * Resolve prototype question id for a language (legacy / site default).
     *
     * @param string $language
     * @param int $override
     * @return int
     */
    public static function prototype_id(string $language, int $override = 0): int {
        if ($override > 0) {
            return $override;
        }
        return (int) (get_config('local_learnlogic', 'prototype_' . $language) ?: 0);
    }

    /**
     * Placeholders accepted in NexPractice answer templates.
     *
     * @return string[]
     */
    public static function student_answer_placeholders(): array {
        return [
            '{{STUDENT_ANSWER}}',
            '{{ STUDENT_ANSWER }}',
            '{{ STUDENT_ANSWER}}',
            '{{STUDENT_ANSWER }}',
        ];
    }

    /**
     * Load per-language predefined wrapper and substitute student code.
     *
     * @param int $problemid
     * @param string $language
     * @param string $code raw editor code
     * @return array{code: string, wrapped: bool}
     */
    public static function apply_student_answer_template(int $problemid, string $language, string $code): array {
        global $DB;

        $row = $DB->get_record('local_learnlogic_lang', [
            'problemid' => $problemid,
            'language' => $language,
        ], 'id, template');
        $template = $row ? (string) ($row->template ?? '') : '';
        if (trim($template) === '') {
            return ['code' => $code, 'wrapped' => false];
        }

        $placeholders = self::student_answer_placeholders();
        $found = false;
        foreach ($placeholders as $token) {
            if (strpos($template, $token) !== false) {
                $found = true;
                break;
            }
        }
        if (!$found) {
            // Template without a marker — treat as prefix + student answer.
            return [
                'code' => rtrim($template) . "\n" . $code,
                'wrapped' => true,
            ];
        }

        $assembled = $template;
        foreach ($placeholders as $token) {
            $assembled = str_replace($token, $code, $assembled);
        }
        return ['code' => $assembled, 'wrapped' => true];
    }

    /**
     * When NexPractice already wrapped the answer, make the per-test template a passthrough.
     * Keep combinator / once_compile batching intact — disabling it forces one Jobe job per
     * testcase and makes Run/Submit dramatically slower.
     *
     * @param \qtype_coderunner_question $question
     */
    public static function force_passthrough_student_template($question): void {
        if (!is_object($question)) {
            return;
        }
        // CodeRunner Twig expects this token (with spaces).
        $question->template = "{{ STUDENT_ANSWER }}\n";
        // Do not clear iscombinatortemplate / combinatortemplate — batch runs must stay on.
    }

    /**
     * Default Jobe source filename for a NexPractice language key.
     *
     * @param string $language
     * @return string
     */
    public static function default_source_filename(string $language): string {
        $language = importer::normalize_language($language);
        $map = [
            'python3' => 'sol.py',
            'java' => 'Main.java',
            'cpp' => 'sol.cpp',
            'c' => 'sol.c',
            'javascript' => 'sol.js',
            'php' => 'sol.php',
        ];
        return $map[$language] ?? 'sol.py';
    }

    /**
     * Point the in-memory CodeRunner question at the IDE language (Jobe language_id).
     *
     * Linked single-language CR questions keep their original language (often python3).
     * Without this, Java/C++ starters are submitted as sol.py and fail with SyntaxError.
     *
     * Do not call this for multilanguage / multilanguage_once_compile — those keep an
     * outer python combinator and select the student language via answer_language.
     *
     * @param \qtype_coderunner_question $question
     * @param string $language UI language key
     */
    public static function apply_sandbox_language($question, string $language): void {
        if (!is_object($question)) {
            return;
        }
        $want = importer::normalize_language($language);
        if ($want === '') {
            return;
        }
        $question->language = $want;
        $question->sourcefilename = self::default_source_filename($want);
        // Ace highlight hint for any CR UI that still reads acelang (single value).
        $ace = trim((string) ($question->acelang ?? ''));
        if ($ace === '' || strpos($ace, ',') === false) {
            $question->acelang = $want;
        }
        if ($want === 'java') {
            self::ensure_java_jobe_memory_params($question);
        }
    }

    /**
     * Jobe cgroups cannot reserve the JVM default 1GB CompressedClassSpace.
     * Merge compact heap/class-space flags into sandboxparams (CodeRunner/Jobe).
     *
     * @param \qtype_coderunner_question $question
     */
    public static function ensure_java_jobe_memory_params($question): void {
        if (!is_object($question)) {
            return;
        }
        $params = [];
        $raw = $question->sandboxparams ?? '';
        if (is_string($raw) && trim($raw) !== '') {
            $decoded = json_decode($raw, true);
            if (is_array($decoded)) {
                $params = $decoded;
            }
        } else if (is_array($raw)) {
            $params = $raw;
        } else if (is_object($raw)) {
            $params = (array) $raw;
        }

        $jvm = [
            '-Xms8m',
            '-Xmx256m',
            '-Xss512k',
            '-XX:CompressedClassSpaceSize=64m',
            '-XX:MaxMetaspaceSize=128m',
            '-XX:ActiveProcessorCount=1',
        ];
        $existing = [];
        if (!empty($params['interpreterargs']) && is_array($params['interpreterargs'])) {
            $existing = array_values($params['interpreterargs']);
        }
        // Keep author flags; only inject missing CompressedClassSpace / heap caps.
        $joined = implode(' ', $existing);
        foreach ($jvm as $flag) {
            $key = explode('=', $flag, 2)[0];
            if ($joined === '' || strpos($joined, $key) === false) {
                $existing[] = $flag;
            }
        }
        $params['interpreterargs'] = $existing;

        // Compact javac memory too when compileargs absent.
        if (empty($params['compileargs']) || !is_array($params['compileargs'])) {
            $params['compileargs'] = [
                '-J-Xms8m',
                '-J-Xmx128m',
                '-J-XX:CompressedClassSpaceSize=64m',
            ];
        }

        $question->sandboxparams = json_encode($params);
    }

    /**
     * Resolve a CodeRunner question id whose template/sandbox match the IDE language.
     *
     * Prefers per-problem local_learnlogic_lang.prototype, then site prototype_{lang}.
     * Returns 0 when the linked source question should be used (with optional language override).
     *
     * @param int $problemid
     * @param string $language
     * @param int $sourceqid
     * @param string $sourcelang
     * @return int
     */
    public static function sandbox_question_id_for_run(
        int $problemid,
        string $language,
        int $sourceqid,
        string $sourcelang
    ): int {
        global $DB;

        $language = importer::normalize_language($language);
        $sourcelang = importer::normalize_language($sourcelang);

        $langproto = 0;
        if ($problemid > 0 && $DB->get_manager()->table_exists('local_learnlogic_lang')) {
            $langproto = (int) $DB->get_field('local_learnlogic_lang', 'prototype', [
                'problemid' => $problemid,
                'language' => $language,
            ], IGNORE_MISSING);
        }

        if ($langproto > 0 && $langproto !== $sourceqid) {
            return self::latest_question_id($langproto);
        }

        if ($language !== '' && $language !== $sourcelang) {
            $site = self::prototype_id($language, 0);
            if ($site > 0 && $site !== $sourceqid) {
                return self::latest_question_id($site);
            }
        }

        return 0;
    }

    /**
     * Copy sandbox / template fields from a language prototype onto the testcase-bearing question.
     *
     * @param \qtype_coderunner_question $target Linked CR question (keeps testcases)
     * @param \qtype_coderunner_question $sandbox Language-specific CR question
     */
    public static function overlay_execution_from_question($target, $sandbox): void {
        if (!is_object($target) || !is_object($sandbox)) {
            return;
        }
        $fields = [
            'language',
            'acelang',
            'sourcefilename',
            'template',
            'iscombinatortemplate',
            'combinatortemplate',
            'coderunnertype',
            'sandbox',
            'grader',
            'cputimelimitsecs',
            'memlimitmb',
            'sandboxparams',
            'templateparams',
            'hoisttemplateparams',
            'extractcodefromjson',
            'templateparamslang',
            'templateparamsevalpertry',
            'templateparamsevald',
            'uiparameters',
            'resultcolumns',
            'allornothing',
            'precheck',
            'answerboxlines',
            'answerpreload',
            'globalextra',
            'useace',
            'allowmultiplestdins',
        ];
        foreach ($fields as $field) {
            if (property_exists($sandbox, $field)) {
                $target->$field = $sandbox->$field;
            }
        }
        if (!empty($sandbox->prototype) && is_object($sandbox->prototype)) {
            $target->prototype = $sandbox->prototype;
        } else {
            unset($target->prototype);
        }
        self::ensure_prototype($target);
    }

    /**
     * Retarget linked CR execution to the student's IDE language.
     *
     * When a dedicated language prototype exists, overlays it before prepare.
     * Otherwise, after prepare, overrides $question->language so Jobe does not
     * keep the linked question's language (e.g. python3 / sol.py for Java code).
     *
     * @param \qtype_coderunner_question $question
     * @param int $problemid
     * @param string $language
     * @param bool $afterprepare When true, only apply in-place language override
     * @return bool True when the CR template was replaced with a passthrough (language mismatch)
     */
    public static function retarget_question_for_language(
        $question,
        int $problemid,
        string $language,
        bool $afterprepare = false
    ): bool {
        $want = importer::normalize_language($language);
        $sourcelang = importer::language_from_question($question);
        $sourceqid = (int) ($question->id ?? 0);
        $crtype = strtolower(trim((string) ($question->coderunnertype ?? '')));

        // multilanguage / multilanguage_once_compile: keep the CR combinator (outer
        // python3 + ANSWER_LANGUAGE). Never swap language=java or passthrough the template —
        // that caused CompressedClassSpace 1GB failures and lost compile-once speed.
        if (importer::is_multilanguage_type($crtype)) {
            return false;
        }

        if (!$afterprepare) {
            $sandboxqid = self::sandbox_question_id_for_run($problemid, $want, $sourceqid, $sourcelang);
            if ($sandboxqid > 0 && $sandboxqid !== $sourceqid) {
                try {
                    $sandbox = \question_bank::load_question($sandboxqid);
                    if ($sandbox instanceof \qtype_coderunner_question) {
                        self::ensure_prototype($sandbox);
                        self::overlay_execution_from_question($question, $sandbox);
                        if (importer::language_from_question($question) !== $want) {
                            self::apply_sandbox_language($question, $want);
                        }
                        return false;
                    }
                } catch (\Throwable $e) {
                    debugging('NexPractice sandbox prototype load: ' . $e->getMessage(), DEBUG_DEVELOPER);
                }
            }
            return false;
        }

        // After prepare_question_for_run — prototype merge may have restored python3.
        $current = importer::language_from_question($question);
        if ($want !== '' && $want !== $current) {
            self::apply_sandbox_language($question, $want);
            // Python/Java/C++ CR templates are not interchangeable — pass student code through.
            self::force_passthrough_student_template($question);
            return true;
        }

        return false;
    }

    /**
     * Execute against the linked CodeRunner question (CodeRunner-native path).
     *
     * @param int $problemid
     * @param string $language
     * @param string $code
     * @param string $mode sample|all|custom
     * @param string $customstdin
     * @param string $customexpected
     * @return array
     */
    public static function execute(
        int $problemid,
        string $language,
        string $code,
        string $mode = 'sample',
        string $customstdin = '',
        string $customexpected = ''
    ): array {
        global $DB, $USER;

        $problem = $DB->get_record('local_learnlogic_problem', ['id' => $problemid], '*', MUST_EXIST);
        $question = self::load_problem_question($problem);

        // Prefer a per-language CR prototype (template/sandbox) when configured.
        self::retarget_question_for_language($question, $problemid, $language, false);

        // Mirror quiz start_attempt(): expand template params / twig fields and
        // finalise the prototype before jobrunner runs.
        self::prepare_question_for_run($question);

        // Linked CR is often python3-only; IDE may be java/cpp/… — force Jobe language.
        $retargeted = self::retarget_question_for_language($question, $problemid, $language, true);

        // Multi-lang Ace / ANSWER_LANGUAGE for combinator prototypes.
        $runlang = self::answer_language_for_run($question, $language);

        // Optional NexPractice per-language wrapper: substitute {{STUDENT_ANSWER}}.
        $wrap = self::apply_student_answer_template($problemid, $language, $code);
        $code = $wrap['code'];
        // Never replace multilanguage_once_compile / combinator templates with a
        // passthrough — that leaves Java source running under python3 (sol.py).
        if ((!empty($wrap['wrapped']) || $retargeted)
                && !self::must_keep_coderunner_template($question)) {
            self::force_passthrough_student_template($question);
        }

        $testcases = [];
        if ($mode === 'custom') {
            $testcases[] = self::make_testcase($customstdin, $customexpected, 'SHOW', '');
        } else {
            $testcases = self::testcases_for_mode($question, $mode === 'sample' ? 'sample' : 'all');
        }

        if (empty($testcases)) {
            return [
                'success' => false,
                'message' => get_string('importnoneinbank', 'local_learnlogic'),
                'results' => [],
                'allPassed' => false,
                'passed' => 0,
                'total' => 0,
            ];
        }

        // Attach a student object some Twig templates expect (quiz sets this in start_attempt).
        if (empty($question->student) && class_exists('qtype_coderunner_student') && !empty($USER)) {
            try {
                $question->student = new \qtype_coderunner_student($USER);
            } catch (\Throwable $e) {
                // Optional.
            }
        }

        // Prefer one Jobe job for all tests. Isolated per-test runs are a fallback only —
        // they make Run/Submit N× slower (and worse with retries).
        jobe_metrics::enable_wrap();
        try {
            $retrybudget = ($mode === 'all') ? 2 : 1;
            $t0 = microtime(true);
            $outcome = self::run_tests_with_retry($question, $code, $testcases, $runlang, $retrybudget);
            $runtimeMs = (int) round((microtime(true) - $t0) * 1000);
            $trcount = (is_object($outcome) && !empty($outcome->testresults) && is_array($outcome->testresults))
                ? count($outcome->testresults) : 0;
            if ($trcount < count($testcases) && count($testcases) > 1
                    && !self::is_transient_jobe_failure($outcome)
                    && !self::supports_batch_test_run($question)) {
                // Per-test templates that cannot batch: fall back to isolated calls.
                $t0 = microtime(true);
                $outcome = self::run_tests_isolated($question, $code, $testcases, $runlang, $retrybudget);
                $runtimeMs = (int) round((microtime(true) - $t0) * 1000);
            }
        } finally {
            jobe_metrics::disable_wrap();
        }

        $normalized = self::normalize_outcome($outcome, $testcases);
        $metrics = self::extract_sandbox_metrics($outcome);
        // Prefer real /usr/bin/time metrics from the jobesandbox wrap; else wall-clock.
        $normalized['runtimeMs'] = $metrics['runtimeMs'] ?? max(1, $runtimeMs);
        $normalized['runtime'] = $normalized['runtimeMs'] . ' ms';
        $normalized['memory'] = $metrics['memory'] ?? '';
        $normalized['memorySource'] = $metrics['memory'] !== '' ? 'sandbox' : 'unavailable';
        // Do not call jobe_metrics::measure() here — that is a second full compile/run on Jobe.

        return $normalized;
    }

    /**
     * Pull runtime/memory from CodeRunner/Jobe outcome when a sandbox exposes them.
     * With the NexPractice jobesandbox wrap, sandboxinfo includes ll_cpu_ms / ll_mem_kb.
     *
     * @param mixed $outcome
     * @return array{runtimeMs: ?int, memory: string}
     */
    private static function extract_sandbox_metrics($outcome): array {
        $runtimeMs = null;
        $memory = '';
        if (!is_object($outcome)) {
            return ['runtimeMs' => null, 'memory' => ''];
        }

        // Prefer explicit probe fields from patched jobesandbox.
        if (!empty($outcome->sandboxinfo) && is_array($outcome->sandboxinfo)) {
            $info = $outcome->sandboxinfo;
            if (isset($info['ll_cpu_ms']) && is_numeric($info['ll_cpu_ms'])) {
                $runtimeMs = max(1, (int) $info['ll_cpu_ms']);
            } else if (isset($info['ll_cpu_sec']) && is_numeric($info['ll_cpu_sec'])) {
                $runtimeMs = max(1, (int) round(((float) $info['ll_cpu_sec']) * 1000));
            }
            if (isset($info['ll_mem_kb']) && is_numeric($info['ll_mem_kb']) && (int) $info['ll_mem_kb'] > 0) {
                $memory = number_format(((int) $info['ll_mem_kb']) / 1024, 1, '.', '') . ' MB';
            }
            if ($runtimeMs !== null && $memory !== '') {
                return ['runtimeMs' => $runtimeMs, 'memory' => $memory];
            }
        }

        $candidates = [$outcome];
        if (!empty($outcome->sandboxinfo) && is_array($outcome->sandboxinfo)) {
            $candidates[] = (object) $outcome->sandboxinfo;
        }
        if (!empty($outcome->testresults) && is_array($outcome->testresults)) {
            foreach ($outcome->testresults as $tr) {
                if (is_object($tr)) {
                    $candidates[] = $tr;
                }
            }
        }

        foreach ($candidates as $obj) {
            if ($runtimeMs === null) {
                foreach (['ll_cpu_ms', 'cputime', 'time', 'runtime', 'executiontime', 'walltime'] as $key) {
                    if ($runtimeMs !== null || !isset($obj->{$key})) {
                        continue;
                    }
                    $raw = $obj->{$key};
                    if ($key === 'll_cpu_ms' && is_numeric($raw)) {
                        $runtimeMs = max(1, (int) $raw);
                        break;
                    }
                    if (is_numeric($raw)) {
                        $n = (float) $raw;
                        // Values under 30 are almost certainly seconds (unless ll_* ms).
                        $runtimeMs = (int) round($n < 30 ? $n * 1000 : $n);
                    } else if (is_string($raw) && preg_match('/([\d.]+)/', $raw, $m)) {
                        $n = (float) $m[1];
                        $runtimeMs = (int) round(stripos($raw, 'ms') !== false ? $n : ($n < 30 ? $n * 1000 : $n));
                    }
                }
            }
            if ($memory === '') {
                if (isset($obj->ll_mem_kb) && is_numeric($obj->ll_mem_kb) && (int) $obj->ll_mem_kb > 0) {
                    $memory = number_format(((int) $obj->ll_mem_kb) / 1024, 1, '.', '') . ' MB';
                }
            }
            foreach (['memory', 'mem', 'maxrss', 'memoryused', 'peakmemory'] as $key) {
                if ($memory !== '' || !isset($obj->{$key})) {
                    continue;
                }
                $raw = $obj->{$key};
                if (is_numeric($raw)) {
                    $n = (float) $raw;
                    // Heuristic: large ints are KB/bytes; small floats are MB.
                    if ($n > 1024 * 1024) {
                        $memory = number_format($n / (1024 * 1024), 1, '.', '') . ' MB';
                    } else if ($n > 2048) {
                        $memory = number_format($n / 1024, 1, '.', '') . ' MB';
                    } else {
                        $memory = number_format($n, 1, '.', '') . ' MB';
                    }
                } else if (is_string($raw) && trim($raw) !== '') {
                    $memory = trim($raw);
                    if (!preg_match('/mb|kb|gb/i', $memory) && preg_match('/^[\d.]+$/', $memory)) {
                        $memory .= ' MB';
                    }
                }
            }
        }

        return ['runtimeMs' => $runtimeMs, 'memory' => $memory];
    }

    /**
     * Whether this question can run all testcases in one Jobe job (compile once).
     *
     * Combinator / once_compile prototypes (e.g. multilanguage_once_compile) match
     * CodeRunner preview behaviour. Per-test isolation defeats that optimisation.
     *
     * @param \qtype_coderunner_question $question
     * @return bool
     */
    public static function supports_batch_test_run($question): bool {
        if (self::question_uses_batch_template($question)) {
            return true;
        }
        if (!empty($question->prototype) && is_object($question->prototype)) {
            return self::question_uses_batch_template($question->prototype);
        }
        return false;
    }

    /**
     * @param \qtype_coderunner_question|object $question
     * @return bool
     */
    private static function question_uses_batch_template($question): bool {
        if (method_exists($question, 'get_is_combinator') && $question->get_is_combinator()) {
            return true;
        }
        if (!empty($question->iscombinatortemplate)) {
            return true;
        }
        $crtype = strtolower((string) ($question->coderunnertype ?? ''));
        if ($crtype !== '' && strpos($crtype, 'once_compile') !== false) {
            return true;
        }
        return false;
    }

    /**
     * Per-test Jobe calls are only needed for legacy per-test templates with stdin.
     *
     * @param \qtype_coderunner_question $question
     * @param array $testcases
     * @return bool
     */
    private static function should_run_tests_isolated($question, array $testcases): bool {
        if (count($testcases) <= 1 || self::supports_batch_test_run($question)) {
            return false;
        }
        foreach ($testcases as $tc) {
            if (trim((string) ($tc->stdin ?? '')) !== '') {
                return true;
            }
        }
        return false;
    }

    /**
     * True when CodeRunner failed to reach Jobe (connection / cold-start), not a code error.
     *
     * @param mixed $outcome
     * @return bool
     */
    public static function is_transient_jobe_failure($outcome): bool {
        if (!is_object($outcome)) {
            return false;
        }
        $parts = [];
        foreach (['errormessage', 'errorMessage', 'message', 'sandboxmessage'] as $key) {
            if (!empty($outcome->$key)) {
                $parts[] = (string) $outcome->$key;
            }
        }
        if (method_exists($outcome, 'get_error_message')) {
            try {
                $parts[] = (string) $outcome->get_error_message();
            } catch (\Throwable $e) {
                // Ignore.
            }
        }
        if (!empty($outcome->testresults) && is_array($outcome->testresults)) {
            foreach ($outcome->testresults as $tr) {
                if (is_object($tr)) {
                    foreach (['stderr', 'got', 'output', 'message'] as $key) {
                        if (!empty($tr->$key) && is_string($tr->$key)) {
                            $parts[] = $tr->$key;
                        }
                    }
                }
            }
        }
        $hay = \core_text::strtolower(implode("\n", $parts));
        if ($hay === '') {
            // Empty results + run_failed often means sandbox never answered.
            if (method_exists($outcome, 'run_failed') && $outcome->run_failed()
                    && empty($outcome->testresults)) {
                return true;
            }
            return false;
        }
        // Permanent blocks — do not retry.
        if (strpos($hay, 'url is blocked') !== false || strpos($hay, 'url blocked') !== false) {
            return false;
        }
        $needles = [
            'jobe server request failed',
            'http response from jobe was 0',
            'http response from jobe was -1',
            'sandbox may be down',
            'sandbox server may be down',
            'could not connect',
            'connection refused',
            'connection timed out',
            'failed to connect',
            'operation timed out',
            'empty reply from server',
        ];
        foreach ($needles as $n) {
            if (strpos($hay, $n) !== false) {
                return true;
            }
        }
        return false;
    }

    /**
     * Call jobrunner once; on transient Jobe failures, warm briefly and retry.
     *
     * @param \qtype_coderunner_question $question
     * @param string $code
     * @param array $testcases
     * @param string $runlang
     * @param int $maxattempts
     * @return mixed
     */
    private static function run_tests_with_retry($question, string $code, array $testcases, string $runlang, int $maxattempts = 3) {
        $maxattempts = max(1, min(4, $maxattempts));
        $outcome = null;
        for ($attempt = 1; $attempt <= $maxattempts; $attempt++) {
            if ($attempt > 1) {
                // Cold Jobe / first TCP often needs a beat before the next connect.
                usleep(350000 * ($attempt - 1)); // 0.35s, 0.7s, …
                self::warmup_jobe();
            }
            $runner = new \qtype_coderunner_jobrunner();
            $outcome = $runner->run_tests($question, $code, [], $testcases, false, $runlang, false);
            if (!self::is_transient_jobe_failure($outcome)) {
                return $outcome;
            }
            debugging(
                'NexPractice: transient Jobe failure on attempt ' . $attempt . '/' . $maxattempts,
                DEBUG_DEVELOPER
            );
        }
        return $outcome;
    }

    /**
     * Best-effort GET to Jobe /languages to wake a cold sandbox before retry.
     */
    private static function warmup_jobe(): void {
        try {
            if (!class_exists('\qtype_coderunner_jobe_sandbox', false)) {
                $path = null;
                global $CFG;
                $candidates = [
                    $CFG->dirroot . '/question/type/coderunner/classes/jobesandbox.php',
                    $CFG->dirroot . '/question/type/coderunner/sandbox/jobesandbox.php',
                ];
                foreach ($candidates as $c) {
                    if (is_readable($c)) {
                        require_once($c);
                        break;
                    }
                }
            }
            $host = get_config('qtype_coderunner', 'jobe_host');
            if ($host === false || $host === null || trim((string) $host) === '') {
                $host = get_config('qtype_coderunner', 'jobesandbox_host');
            }
            $host = trim((string) $host);
            if ($host === '') {
                return;
            }
            if (!preg_match('#^https?://#i', $host)) {
                $host = 'http://' . $host;
            }
            $host = rtrim($host, '/');
            $url = $host . '/jobe/index.php/restapi/languages';
            $curl = new \curl(['timeout' => 3, 'connecttimeout' => 2]);
            $curl->get($url);
        } catch (\Throwable $e) {
            // Warmup is optional.
        }
    }

    /**
     * Prepare a loaded CodeRunner question the same way a quiz attempt does.
     *
     * @param \qtype_coderunner_question $question
     */
    public static function prepare_question_for_run($question): void {
        self::ensure_prototype($question);
        if (method_exists($question, 'evaluate_question_for_display')) {
            try {
                $question->evaluate_question_for_display(mt_rand(), null);
            } catch (\Throwable $e) {
                debugging('NexPractice evaluate_question_for_display: ' . $e->getMessage(), DEBUG_DEVELOPER);
            }
        }
        // Re-ensure after evaluate (it calls get_prototype again).
        self::ensure_prototype($question);
    }

    /**
     * True when the CodeRunner template must stay intact (combinator / multilanguage).
     *
     * Jobrunner always executes $question->get_language() (usually python3 for
     * multilanguage_once_compile). The Twig template uses ANSWER_LANGUAGE to
     * compile/run the student language. Replacing that template with
     * {{ STUDENT_ANSWER }} submits Java as sol.py.
     *
     * @param \qtype_coderunner_question $question
     * @return bool
     */
    public static function must_keep_coderunner_template($question): bool {
        if (!is_object($question)) {
            return false;
        }
        $crtype = strtolower(trim((string) ($question->coderunnertype ?? '')));
        if (importer::is_multilanguage_type($crtype)) {
            return true;
        }
        if (self::supports_batch_test_run($question)) {
            return true;
        }
        $ace = trim((string) ($question->acelang ?? ''));
        return $ace !== '' && strpos($ace, ',') !== false;
    }

    /**
     * Ace/answer language for multilanguage questions; empty for single-lang.
     *
     * @param \qtype_coderunner_question $question
     * @param string $uilang
     * @return string
     */
    public static function answer_language_for_run($question, string $uilang): string {
        $ace = trim((string) ($question->acelang ?? ''));
        $crtype = strtolower(trim((string) ($question->coderunnertype ?? '')));
        $multilang = importer::is_multilanguage_type($crtype)
            || self::supports_batch_test_run($question)
            || ($ace !== '' && strpos($ace, ',') !== false);

        $uilang = strtolower(trim($uilang));
        $map = [
            'python3' => 'python3',
            'python' => 'python3',
            'java' => 'java',
            'cpp' => 'cpp',
            'c++' => 'cpp',
            'c' => 'c',
            'javascript' => 'javascript',
            'nodejs' => 'javascript',
            'js' => 'javascript',
            'php' => 'php',
        ];
        $want = $map[$uilang] ?? $uilang;

        // Single-language question — jobrunner uses $question->get_language().
        if (!$multilang) {
            return '';
        }

        if ($ace !== '' && strpos($ace, ',') !== false) {
            foreach (preg_split('/\s*,\s*/', $ace) as $opt) {
                $opt = trim($opt);
                if ($opt === '') {
                    continue;
                }
                if (strtolower(rtrim($opt, '*')) === $want || strtolower($opt) === $want) {
                    return rtrim($opt, '*');
                }
            }
        }

        // multilanguage / multilanguage_once_compile: always pass IDE selection
        // (empty ANSWER_LANGUAGE makes the combinator treat code as python3).
        return $want !== '' ? $want : 'python3';
    }

    /**
     * Native CodeRunner testcase objects for Run (samples) or Submit (all).
     *
     * @param \qtype_coderunner_question $question
     * @param string $mode sample|all
     * @return \stdClass[]
     */
    public static function testcases_for_mode($question, string $mode): array {
        $precheckonly = 1; // qtype_coderunner\constants::TESTTYPE_PRECHECK

        if ($mode === 'sample' && method_exists($question, 'example_testcases')) {
            $raw = array_values($question->example_testcases());
            if (!empty($raw)) {
                return self::clone_testcases($raw);
            }
        }

        $parts = self::partition_testcases($question);
        if ($mode === 'sample') {
            return $parts['samples'];
        }

        // Submit = normal + both (exclude precheck-only), matching Check (not Precheck).
        $merged = array_merge($parts['samples'], $parts['hidden']);
        $merged = array_values(array_filter($merged, static function ($tc) use ($precheckonly) {
            return (int) ($tc->testtype ?? 0) !== $precheckonly;
        }));
        return $merged;
    }

    /**
     * @param array $raw
     * @return \stdClass[]
     */
    private static function clone_testcases(array $raw): array {
        $out = [];
        foreach ($raw as $t) {
            $tc = is_object($t) ? clone $t : (object) $t;
            foreach (['stdin', 'expected', 'testcode', 'extra'] as $field) {
                if (isset($tc->$field) && is_string($tc->$field)) {
                    $tc->$field = self::normalise_newlines($tc->$field);
                }
            }
            if (!isset($tc->mark) || $tc->mark === '' || $tc->mark === null) {
                $tc->mark = 1.0;
            } else {
                $tc->mark = (float) $tc->mark;
            }
            if (!isset($tc->display) || $tc->display === '') {
                $tc->display = !empty($tc->useasexample) ? 'SHOW' : 'HIDE';
            }
            if (!isset($tc->testtype)) {
                $tc->testtype = 0;
            }
            if (!isset($tc->hiderestiffail)) {
                $tc->hiderestiffail = 0;
            }
            // Drop ids so CodeRunner cache keys stay stable (jobrunner does this too).
            unset($tc->id, $tc->questionid);
            $out[] = $tc;
        }
        // Honour author ordering when present.
        usort($out, static function ($a, $b) {
            $oa = isset($a->ordering) ? (int) $a->ordering : 0;
            $ob = isset($b->ordering) ? (int) $b->ordering : 0;
            if ($oa === $ob) {
                return 0;
            }
            return $oa < $ob ? -1 : 1;
        });
        return $out;
    }

    /**
     * @param string $s
     * @return string
     */
    private static function normalise_newlines(string $s): string {
        return str_replace(["\r\n", "\r"], "\n", $s);
    }

    /**
     * Run each testcase in its own jobrunner call and merge outcomes.
     *
     * @param \qtype_coderunner_question $question
     * @param string $code
     * @param array $testcases
     * @param string $runlang
     * @param int $maxattempts
     * @return object
     */
    private static function run_tests_isolated(
        $question,
        string $code,
        array $testcases,
        string $runlang,
        int $maxattempts = 1
    ) {
        $maxmark = 0.0;
        foreach ($testcases as $tc) {
            $maxmark += (float) ($tc->mark ?? 1);
        }
        if ($maxmark <= 0) {
            $maxmark = 1.0;
        }
        $outcome = new \qtype_coderunner_testing_outcome($maxmark, count($testcases), false);
        foreach ($testcases as $tc) {
            $one = self::run_tests_with_retry($question, $code, [$tc], $runlang, $maxattempts);
            if (!is_object($one)) {
                continue;
            }
            if (self::is_transient_jobe_failure($one)) {
                return $one;
            }
            if (method_exists($one, 'run_failed') && $one->run_failed()) {
                return $one;
            }
            if (method_exists($one, 'has_syntax_error') && $one->has_syntax_error()) {
                return $one;
            }
            if (!empty($one->testresults) && is_array($one->testresults)) {
                foreach ($one->testresults as $tr) {
                    if (is_object($tr)) {
                        $outcome->add_test_result($tr);
                    }
                }
            }
        }
        return $outcome;
    }

    /**
     * Split CodeRunner tests into sample (example) vs hidden suites.
     *
     * Samples = useasexample (author examples). SHOW alone is NOT a sample —
     * CodeRunner often marks many cases SHOW for quiz feedback.
     * If no examples are marked, the first case becomes the sample; the rest are hidden.
     *
     * @param \qtype_coderunner_question $question
     * @return array{samples:\stdClass[], hidden:\stdClass[]}
     */
    public static function partition_testcases($question): array {
        $raw = self::raw_test_rows($question);
        $samples = [];
        $hidden = [];

        foreach ($raw as $t) {
            if (self::is_example_case($t)) {
                $samples[] = $t;
            } else {
                $hidden[] = $t;
            }
        }

        // No author examples — promote the first case to sample only.
        if (empty($samples) && !empty($raw)) {
            $rows = array_values($raw);
            $samples[] = array_shift($rows);
            $hidden = $rows;
        }

        return [
            'samples' => self::mark_testcase_roles(self::clone_testcases($samples), 'sample'),
            'hidden' => self::mark_testcase_roles(self::clone_testcases($hidden), 'hidden'),
        ];
    }

    /**
     * Stamp sample vs hidden role for result redaction (CodeRunner SHOW ≠ sample).
     *
     * @param \stdClass[] $cases
     * @param string $role sample|hidden
     * @return \stdClass[]
     */
    private static function mark_testcase_roles(array $cases, string $role): array {
        foreach ($cases as $tc) {
            $tc->ll_role = $role;
            if ($role === 'sample') {
                $tc->useasexample = 1;
            } else {
                $tc->useasexample = 0;
            }
        }
        return $cases;
    }

    /**
     * True when this CodeRunner row is an author example (sample testcase).
     *
     * @param \stdClass $t
     * @return bool
     */
    public static function is_example_case($t): bool {
        if (!empty($t->useasexample)) {
            return true;
        }
        // Explicit NexPractice / legacy marker only — not plain SHOW.
        $display = strtoupper(trim((string) ($t->display ?? '')));
        return $display === 'SAMPLE' || $display === 'EXAMPLE';
    }

    /**
     * @param \qtype_coderunner_question $question
     * @return \stdClass[]
     */
    public static function raw_test_rows($question): array {
        global $DB;

        $raw = [];
        if (!empty($question->testcases) && is_iterable($question->testcases)) {
            foreach ($question->testcases as $t) {
                $raw[] = is_object($t) ? $t : (object) $t;
            }
        } else if ($DB->get_manager()->table_exists('question_coderunner_tests')) {
            $raw = array_values($DB->get_records(
                'question_coderunner_tests',
                ['questionid' => (int) $question->id],
                'id ASC'
            ));
        }

        // Prefer author ordering when available (matches CodeRunner quiz).
        usort($raw, static function ($a, $b) {
            $oa = isset($a->ordering) ? (int) $a->ordering : 0;
            $ob = isset($b->ordering) ? (int) $b->ordering : 0;
            if ($oa === $ob) {
                $ida = isset($a->id) ? (int) $a->id : 0;
                $idb = isset($b->id) ? (int) $b->id : 0;
                return $ida <=> $idb;
            }
            return $oa <=> $ob;
        });

        return $raw;
    }

    /**
     * @param \stdClass $t
     * @param string $display SHOW|HIDE
     * @return \stdClass
     */
    private static function testcase_from_row($t, string $display): \stdClass {
        return self::make_testcase(
            (string) ($t->stdin ?? ''),
            (string) ($t->expected ?? ''),
            $display,
            (string) ($t->testcode ?? ''),
            (string) ($t->extra ?? ''),
            isset($t->mark) ? (float) $t->mark : 1.0,
            !empty($t->hiderestiffail) ? 1 : 0,
            isset($t->testtype) ? (int) $t->testtype : 0
        );
    }

    /**
     * Native CodeRunner testcases from the question object / DB.
     *
     * @param \qtype_coderunner_question $question
     * @param bool $samplesonly
     * @return \stdClass[]
     */
    public static function question_testcases($question, bool $samplesonly = false): array {
        $parts = self::partition_testcases($question);
        if ($samplesonly) {
            return $parts['samples'];
        }
        return array_merge($parts['samples'], $parts['hidden']);
    }

    /**
     * @param string $stdin
     * @param string $expected
     * @param string $display SHOW|HIDE
     * @param string $testcode
     * @param string $extra
     * @param float $mark
     * @param int $hiderestiffail
     * @param int $testtype
     * @return \stdClass
     */
    private static function make_testcase(
        string $stdin,
        string $expected,
        string $display,
        string $testcode = '',
        string $extra = '',
        float $mark = 1.0,
        int $hiderestiffail = 0,
        int $testtype = 0
    ): \stdClass {
        return (object) [
            'testtype' => $testtype,
            'testcode' => $testcode,
            'stdin' => $stdin,
            'expected' => $expected,
            'extra' => $extra,
            'display' => $display,
            'useasexample' => ($display === 'SHOW') ? 1 : 0,
            'hiderestiffail' => $hiderestiffail,
            'mark' => $mark,
        ];
    }

    /**
     * @param mixed $outcome
     * @param array $testcases
     * @return array
     */
    private static function normalize_outcome($outcome, array $testcases): array {
        $results = [];
        $passed = 0;
        $total = count($testcases);

        $testresults = [];
        if (is_object($outcome) && !empty($outcome->testresults) && is_array($outcome->testresults)) {
            $testresults = $outcome->testresults;
        }

        $message = '';
        if (is_object($outcome)) {
            if (!empty($outcome->errorcode) || !empty($outcome->errormessage)) {
                $message = (string) ($outcome->errormessage ?? 'Execution error');
            }
        }
        if ($message === '' && self::is_transient_jobe_failure($outcome)) {
            $message = is_object($outcome) && !empty($outcome->errormessage)
                ? (string) $outcome->errormessage
                : 'Jobe server request failed.';
        }

        // Sandbox / global failure: do not invent per-case rows (would leak hidden I/O).
        if ($message !== '' && empty($testresults)) {
            return [
                'success' => false,
                'message' => $message,
                'results' => [],
                'allPassed' => false,
                'passed' => 0,
                'total' => $total,
            ];
        }

        foreach ($testcases as $i => $tc) {
            $issample = self::testcase_is_sample($tc);
            $tr = $testresults[$i] ?? null;
            $iscorrect = false;
            $actual = '';
            $stderr = '';
            $status = 'error';

            if (is_object($tr)) {
                if (isset($tr->iscorrect)) {
                    $iscorrect = (bool) $tr->iscorrect;
                } else if (isset($tr->mark) && isset($tr->awarded)) {
                    $iscorrect = ((float) $tr->awarded + 0.0001) >= (float) $tr->mark;
                }
                $got = $tr->got ?? ($tr->output ?? '');
                if (is_object($got)) {
                    if (method_exists($got, 'value')) {
                        $got = $got->value();
                    } else if (isset($got->value)) {
                        $got = $got->value;
                    } else {
                        $got = (string) $got;
                    }
                }
                $actual = (string) $got;
                $stderr = (string) ($tr->stderr ?? '');
                // Prefer per-result stdin/expected from CodeRunner (already tidied).
                if ($issample) {
                    if (isset($tr->stdin) && is_string($tr->stdin)) {
                        $tc->stdin = $tr->stdin;
                    }
                    if (isset($tr->expected) && is_string($tr->expected)) {
                        $tc->expected = $tr->expected;
                    }
                }
                $status = $iscorrect ? 'accepted' : 'wrong_answer';
                if ($stderr !== '' && $actual === '') {
                    $status = 'runtime_error';
                }
            } else if (is_object($outcome) && $issample) {
                // Only attach global sandbox output to sample rows — never to hidden.
                $actual = (string) ($outcome->actualoutput ?? '');
                if (method_exists($outcome, 'all_correct')) {
                    $iscorrect = (bool) $outcome->all_correct();
                }
                $status = $iscorrect ? 'accepted' : 'wrong_answer';
            }

            if ($iscorrect) {
                $passed++;
            }

            $row = [
                'input' => $issample ? (string) ($tc->stdin ?? '') : '',
                'expected' => $issample ? (string) ($tc->expected ?? '') : '',
                'actual' => $issample ? $actual : '',
                'isCorrect' => $iscorrect,
                'stderr' => $issample ? $stderr : '',
                'status' => $status,
                'display' => $issample ? 'sample' : 'hidden',
            ];
            $results[] = $row;
        }

        if (empty($testresults) && is_object($outcome) && method_exists($outcome, 'all_correct') && $total > 0) {
            $ok = (bool) $outcome->all_correct();
            if ($ok) {
                $passed = $total;
                foreach ($results as &$r) {
                    $r['isCorrect'] = true;
                    $r['status'] = 'accepted';
                }
                unset($r);
            }
        }

        $allpassed = ($total > 0 && $passed === $total);

        return [
            'success' => $message === '',
            'message' => $message,
            'results' => $results,
            'allPassed' => $allpassed,
            'passed' => $passed,
            'total' => $total,
        ];
    }

    /**
     * Whether a run-time testcase object is a public sample (vs hidden).
     *
     * @param \stdClass $tc
     * @return bool
     */
    private static function testcase_is_sample($tc): bool {
        if (isset($tc->ll_role)) {
            return $tc->ll_role === 'sample';
        }
        return !empty($tc->useasexample) || self::is_example_case($tc);
    }
}
