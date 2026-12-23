<?php
// This file is part of Moodle - http://moodle.org/
/**
 * NexPractice problem pack XML (CodeRunner Moodle XML + NP metadata).
 *
 * @package    local_learnlogic
 * @copyright  2026 Nex Academy
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

namespace local_learnlogic\local;

defined('MOODLE_INTERNAL') || die();

/**
 * Export / import a portable NexPractice problem pack.
 *
 * Format root: &lt;nexpractice version="1.0"&gt; containing one or more &lt;problem&gt; nodes.
 * Each problem embeds a full CodeRunner &lt;quiz&gt; Moodle XML document plus NexPractice
 * metadata (starter preload, predefined wrapper, sample explanations, difficulty, solutions).
 * Tags travel inside the embedded CodeRunner Moodle XML and sync on link.
 */
class nexpractice_xml {

    /** Pack format version. */
    public const VERSION = '1.0';

    /** Default question category name for imported CodeRunner questions. */
    public const BANK_CATEGORY_NAME = 'NexPractice';

    /**
     * Sample full pack (create CodeRunner + link NexPractice).
     *
     * @return string
     */
    public static function sample_full_xml(): string {
        return <<<'XML'
<?xml version="1.0" encoding="UTF-8"?>
<nexpractice version="1.0">
  <problem>
    <meta>
      <name>Two Sum</name>
      <slug>two-sum</slug>
      <difficulty>easy</difficulty>
      <status>ready</status>
      <defaultlanguage>python3</defaultlanguage>
      <idnumber>np-two-sum</idnumber>
    </meta>
    <languages>
      <language name="python3" enabled="1">
        <preload><![CDATA[def two_sum(nums, target):
    pass
]]></preload>
        <template><![CDATA[]]></template>
      </language>
    </languages>
    <sampleexplanations>
      <explanation index="0"><![CDATA[<p>Return indices that add up to target.</p>]]></explanation>
    </sampleexplanations>
    <solutions>
      <solution language="python3">
        <code><![CDATA[def two_sum(nums, target):
    seen = {}
    for i, n in enumerate(nums):
        if target - n in seen:
            return [seen[target - n], i]
        seen[n] = i
]]></code>
        <explanation format="html"><![CDATA[<p>Hash map.</p>]]></explanation>
      </solution>
    </solutions>
    <coderunner>
      <quiz>
        <question type="coderunner">
          <name><text>Two Sum</text></name>
          <questiontext format="html">
            <text><![CDATA[<p>Return indices of two numbers that add up to target.</p>]]></text>
          </questiontext>
          <generalfeedback format="html"><text></text></generalfeedback>
          <defaultgrade>1</defaultgrade>
          <penalty>0</penalty>
          <hidden>0</hidden>
          <idnumber>np-two-sum</idnumber>
          <coderunnertype>python3</coderunnertype>
          <prototypetype>0</prototypetype>
          <allornothing>1</allornothing>
          <language>python3</language>
          <testcases>
            <testcase testtype="0" useasexample="1" hiderestiffail="0" mark="1.0000000">
              <testcode><text><![CDATA[print(two_sum([2,7,11,15], 9))]]></text></testcode>
              <stdin><text></text></stdin>
              <expected><text><![CDATA[[0, 1]]]></text></expected>
              <extra><text></text></extra>
              <display><text>SHOW</text></display>
            </testcase>
          </testcases>
          <tags>
            <tag><text>arrays</text></tag>
            <tag><text>company:google</text></tag>
          </tags>
        </question>
      </quiz>
    </coderunner>
  </problem>
</nexpractice>
XML;
    }

    /**
     * Sample NP-only pack (update existing linked problem; CodeRunner untouched).
     *
     * @return string
     */
    public static function sample_nponly_xml(): string {
        return <<<'XML'
<?xml version="1.0" encoding="UTF-8"?>
<nexpractice version="1.0">
  <problem>
    <meta>
      <sourcequestionid>12345</sourcequestionid>
      <difficulty>hard</difficulty>
      <status>ready</status>
      <defaultlanguage>python3</defaultlanguage>
    </meta>
    <languages>
      <language name="python3" enabled="1">
        <preload><![CDATA[def two_sum(nums, target):
    # starter
    pass
]]></preload>
        <template><![CDATA[]]></template>
      </language>
    </languages>
    <sampleexplanations>
      <explanation index="0"><![CDATA[<p>Updated sample explanation.</p>]]></explanation>
    </sampleexplanations>
    <solutions>
      <solution language="python3">
        <code><![CDATA[def two_sum(nums, target):
    seen = {}
    for i, n in enumerate(nums):
        if target - n in seen:
            return [seen[target - n], i]
        seen[n] = i
]]></code>
        <explanation format="html"><![CDATA[<p>Updated solution notes.</p>]]></explanation>
      </solution>
    </solutions>
  </problem>
</nexpractice>
XML;
    }

    /**
     * Build XML for one or more problem ids.
     *
     * @param int[] $problemids
     * @return string
     */
    public static function export_problems(array $problemids): string {
        global $DB;

        $ids = array_values(array_unique(array_filter(array_map('intval', $problemids))));
        if (!$ids) {
            throw new \moodle_exception('xmlnoproblems', 'local_learnlogic');
        }

        $out = '<?xml version="1.0" encoding="UTF-8"?>' . "\n";
        $out .= '<nexpractice version="' . self::VERSION . '" generator="local_learnlogic">' . "\n";
        foreach ($ids as $pid) {
            $problem = $DB->get_record('local_learnlogic_problem', ['id' => $pid], '*', MUST_EXIST);
            $out .= self::export_problem_node($problem);
        }
        $out .= "</nexpractice>\n";
        return $out;
    }

    /**
     * Suggested download filename.
     *
     * @param int[] $problemids
     * @return string
     */
    public static function export_filename(array $problemids): string {
        global $DB;
        $ids = array_values(array_filter(array_map('intval', $problemids)));
        if (count($ids) === 1) {
            $slug = (string) $DB->get_field('local_learnlogic_problem', 'slug', ['id' => $ids[0]]);
            $slug = preg_replace('/[^a-z0-9\-]+/i', '-', $slug) ?: 'problem';
            return 'nexpractice-' . trim($slug, '-') . '.xml';
        }
        return 'nexpractice-pack-' . count($ids) . '-problems.xml';
    }

    /**
     * Import a NexPractice XML pack: CR → default bank, then link + NP metadata.
     *
     * @param string $xml
     * @param int $userid
     * @param array $options overwrite|status|difficulty|nponly
     *   nponly=true → resolve existing CodeRunner by id / idnumber, update NP metadata only
     *   (never import or modify the CodeRunner question).
     * @return array{imported:int,updated:int,failed:int,results:array}
     */
    public static function import_xml(string $xml, int $userid, array $options = []): array {
        global $CFG, $DB, $USER;

        require_once($CFG->dirroot . '/question/format.php');
        require_once($CFG->dirroot . '/question/format/xml/format.php');
        require_once($CFG->libdir . '/questionlib.php');

        if (!runner::coderunner_available()) {
            throw new \moodle_exception('nocoderunner', 'local_learnlogic');
        }

        $xml = trim($xml);
        if ($xml === '') {
            throw new \moodle_exception('xmlinvalid', 'local_learnlogic');
        }

        $prev = libxml_use_internal_errors(true);
        $doc = simplexml_load_string($xml, 'SimpleXMLElement', LIBXML_NONET);
        libxml_clear_errors();
        libxml_use_internal_errors($prev);
        if ($doc === false) {
            throw new \moodle_exception('xmlinvalid', 'local_learnlogic');
        }

        $rootname = strtolower($doc->getName());
        $problems = [];
        if ($rootname === 'nexpractice') {
            foreach ($doc->problem as $node) {
                $problems[] = $node;
            }
        } else if ($rootname === 'problem') {
            $problems[] = $doc;
        } else if ($rootname === 'quiz') {
            // Bare CodeRunner Moodle XML — wrap as a single problem with empty NP extras.
            $problems[] = self::wrap_quiz_as_problem_node($doc);
        } else {
            throw new \moodle_exception('xmlinvalid', 'local_learnlogic');
        }

        if (!$problems) {
            throw new \moodle_exception('xmlnoproblems', 'local_learnlogic');
        }

        $nponly = !empty($options['nponly']);
        $category = null;
        $contexts = null;
        $course = null;
        if (!$nponly) {
            $category = self::ensure_default_category();
            $context = \context::instance_by_id((int) $category->contextid);
            $category->context = $context;
            $contexts = new \core_question\local\bank\question_edit_contexts($context);
            $course = get_course($context->get_course_context(false)
                ? $context->get_course_context()->instanceid
                : SITEID);
        }

        $imported = 0;
        $updated = 0;
        $failed = 0;
        $results = [];

        foreach ($problems as $pnode) {
            $name = 'problem';
            try {
                $pack = self::parse_problem_node($pnode);
                $name = $pack['meta']['name'] !== '' ? $pack['meta']['name'] : 'problem';
                $idnumber = $pack['idnumber'] !== ''
                    ? $pack['idnumber']
                    : self::make_idnumber($pack['meta']['slug'] !== '' ? $pack['meta']['slug'] : $name);

                $qid = 0;
                if (!empty($pack['meta']['sourcequestionid'])) {
                    $qid = runner::latest_question_id((int) $pack['meta']['sourcequestionid'])
                        ?: (int) $pack['meta']['sourcequestionid'];
                }
                if ($qid < 1 && $idnumber !== '') {
                    $qid = self::find_question_by_idnumber_any($idnumber);
                }

                if ($nponly) {
                    if ($qid < 1) {
                        throw new \moodle_exception('xmlnponlymissingcr', 'local_learnlogic');
                    }
                    $existingnp = importer::find_problem_for_question($qid);
                    if (!$existingnp) {
                        throw new \moodle_exception('xmlnponlymissingnp', 'local_learnlogic');
                    }
                    $diff = $options['difficulty'] ?? $pack['meta']['difficulty'];
                    $status = $options['status'] ?? $pack['meta']['status'];
                    $link = importer::ensure_problem_link($qid, $userid > 0 ? $userid : (int) $USER->id, [
                        'difficulty' => $diff,
                        'status' => $status,
                        'name' => $pack['meta']['name'],
                    ]);
                    $pid = (int) ($link['problemid'] ?? 0);
                    if ($pid < 1) {
                        throw new \moodle_exception('xmlimportfailed', 'local_learnlogic');
                    }
                    self::apply_pack_metadata($pid, $pack);
                    $updated++;
                    $results[] = [
                        'ok' => true,
                        'name' => $name,
                        'problemid' => $pid,
                        'questionid' => $qid,
                        'message' => 'np_updated',
                    ];
                    continue;
                }

                $quizxml = $pack['quizxml'];
                if ($quizxml === '') {
                    throw new \moodle_exception('xmlnocoderunner', 'local_learnlogic');
                }
                $quizxml = self::ensure_quiz_idnumber($quizxml, $idnumber);

                // Reuse existing bank question when already present (any bank, then default).
                if ($qid < 1) {
                    $qid = self::find_question_by_idnumber((int) $category->id, $idnumber);
                }
                $crimported = false;
                if ($qid < 1) {
                    self::import_coderunner_quiz_xml($quizxml, $category, $contexts, $course);
                    $crimported = true;
                    $qid = self::find_question_by_idnumber((int) $category->id, $idnumber);
                    if ($qid < 1) {
                        $qid = self::find_newest_coderunner_in_category((int) $category->id, $name);
                    }
                }
                if ($qid < 1) {
                    throw new \moodle_exception('xmlimportfailed', 'local_learnlogic');
                }

                $diff = $options['difficulty'] ?? $pack['meta']['difficulty'];
                $status = $options['status'] ?? $pack['meta']['status'];
                $existingnp = importer::find_problem_for_question($qid);

                if ($crimported || !$existingnp) {
                    // New CR and/or first link — seed NP from CR, then overlay pack.
                    $link = importer::import_question($qid, $userid > 0 ? $userid : (int) $USER->id, [
                        'difficulty' => $diff,
                        'status' => $status,
                        'skipifexists' => false,
                    ]);
                } else {
                    // Existing CR + existing NP — update NP pack fields only (leave CR alone).
                    $link = importer::ensure_problem_link($qid, $userid > 0 ? $userid : (int) $USER->id, [
                        'difficulty' => $diff,
                        'status' => $status,
                        'name' => $pack['meta']['name'],
                    ]);
                }
                $pid = (int) ($link['problemid'] ?? 0);
                if ($pid < 1) {
                    throw new \moodle_exception('xmlimportfailed', 'local_learnlogic');
                }

                self::apply_pack_metadata($pid, $pack);

                if (!empty($link['created'])) {
                    $imported++;
                    $msg = 'created';
                } else {
                    $updated++;
                    $msg = $crimported ? 'updated' : 'np_updated';
                }
                $results[] = [
                    'ok' => true,
                    'name' => $name,
                    'problemid' => $pid,
                    'questionid' => $qid,
                    'message' => $msg,
                ];
            } catch (\Throwable $e) {
                $failed++;
                $results[] = [
                    'ok' => false,
                    'name' => $name,
                    'problemid' => 0,
                    'questionid' => 0,
                    'message' => $e->getMessage(),
                ];
                debugging('NexPractice XML import: ' . $e->getMessage(), DEBUG_DEVELOPER);
            }
        }

        return [
            'imported' => $imported,
            'updated' => $updated,
            'failed' => $failed,
            'results' => $results,
        ];
    }

    /**
     * Find or create the default NexPractice question category.
     *
     * Moodle 5+ only allows question categories in module contexts (mod_qbank).
     * System/course contexts no longer get a usable top category.
     *
     * @return \stdClass question_categories row (with context attached)
     */
    public static function ensure_default_category(): \stdClass {
        global $DB, $CFG;

        require_once($CFG->libdir . '/questionlib.php');
        require_once($CFG->dirroot . '/course/modlib.php');

        // 1) Reuse an existing "NexPractice" category in any module bank.
        $existing = self::find_named_category(self::BANK_CATEGORY_NAME);
        if ($existing) {
            return $existing;
        }

        // 2) Resolve a mod_qbank module context on the site course (Moodle 5+).
        $modcontext = self::ensure_nexpractice_bank_context();
        if (!$modcontext) {
            // 3) Legacy fallback (pre–shared-bank Moodle): course or system context.
            $modcontext = self::legacy_bank_context();
        }
        if (!$modcontext) {
            throw new \moodle_exception('xmlnocategory', 'local_learnlogic');
        }

        $top = question_get_top_category($modcontext->id, true);
        if (!$top) {
            throw new \moodle_exception('xmlnocategory', 'local_learnlogic');
        }

        // Prefer existing same-named category in this bank.
        $existing = $DB->get_record('question_categories', [
            'contextid' => $modcontext->id,
            'parent' => $top->id,
            'name' => self::BANK_CATEGORY_NAME,
        ]);
        if ($existing) {
            $existing->context = $modcontext;
            return $existing;
        }
        $any = $DB->get_record_select(
            'question_categories',
            'contextid = ? AND name = ? AND parent <> 0',
            [$modcontext->id, self::BANK_CATEGORY_NAME],
            '*',
            IGNORE_MULTIPLE
        );
        if ($any) {
            $any->context = $modcontext;
            return $any;
        }

        // Create via core API when available (logs + capability checks).
        if (class_exists('\core_question\category_manager')) {
            try {
                $manager = new \core_question\category_manager();
                $catid = (int) $manager->add_category(
                    ((int) $top->id) . ',' . ((int) $modcontext->id),
                    self::BANK_CATEGORY_NAME,
                    'Default question bank category for NexPractice XML imports',
                    FORMAT_HTML,
                    'nexpractice'
                );
                if ($catid > 0) {
                    $cat = $DB->get_record('question_categories', ['id' => $catid], '*', MUST_EXIST);
                    $cat->context = $modcontext;
                    return $cat;
                }
            } catch (\Throwable $e) {
                debugging('NexPractice category_manager add failed: ' . $e->getMessage(), DEBUG_DEVELOPER);
            }
        }

        $idnumber = 'nexpractice';
        if ($DB->record_exists('question_categories', [
            'contextid' => $modcontext->id,
            'idnumber' => $idnumber,
        ])) {
            $idnumber = null;
        }

        $cat = (object) [
            'name' => self::BANK_CATEGORY_NAME,
            'contextid' => $modcontext->id,
            'info' => 'Default question bank category for NexPractice XML imports',
            'infoformat' => FORMAT_HTML,
            'parent' => (int) $top->id,
            'sortorder' => 999,
            'stamp' => make_unique_id_code(),
            'idnumber' => $idnumber,
        ];
        $cat->id = (int) $DB->insert_record('question_categories', $cat);
        $cat->context = $modcontext;
        return $cat;
    }

    /**
     * Find a non-top category by name in a module question bank.
     *
     * @param string $name
     * @return \stdClass|null
     */
    private static function find_named_category(string $name): ?\stdClass {
        global $DB;

        $sql = "SELECT qc.*
                  FROM {question_categories} qc
                  JOIN {context} ctx ON ctx.id = qc.contextid
                 WHERE qc.name = ?
                   AND qc.parent <> 0
                   AND ctx.contextlevel = ?
              ORDER BY qc.id ASC";
        $params = [$name, CONTEXT_MODULE];
        // Older installs may still have course/system banks.
        $row = $DB->get_record_sql($sql, $params, IGNORE_MULTIPLE);
        if (!$row) {
            $row = $DB->get_record_select(
                'question_categories',
                'name = ? AND parent <> 0',
                [$name],
                '*',
                IGNORE_MULTIPLE
            );
        }
        if (!$row) {
            return null;
        }
        $ctx = \context::instance_by_id((int) $row->contextid, IGNORE_MISSING);
        if (!$ctx) {
            return null;
        }
        $row->context = $ctx;
        return $row;
    }

    /**
     * Ensure a mod_qbank exists and return its module context (Moodle 5+).
     *
     * @return \context|null
     */
    private static function ensure_nexpractice_bank_context(): ?\context {
        if (!class_exists('\core_question\local\bank\question_bank_helper')) {
            return null;
        }

        $helper = \core_question\local\bank\question_bank_helper::class;
        try {
            $site = get_site();
        } catch (\Throwable $e) {
            return null;
        }

        $cm = null;
        try {
            // Prefer an existing bank activity already named NexPractice.
            $modinfo = get_fast_modinfo($site);
            $modname = $helper::get_default_question_bank_activity_name();
            foreach ($modinfo->get_instances_of($modname) as $candidate) {
                if (strcasecmp((string) $candidate->name, self::BANK_CATEGORY_NAME) === 0) {
                    $cm = $candidate;
                    break;
                }
            }
        } catch (\Throwable $e) {
            debugging('NexPractice bank lookup: ' . $e->getMessage(), DEBUG_DEVELOPER);
        }

        if (!$cm) {
            try {
                // Shared system-type bank on the site course (no manageactivities required).
                $cm = $helper::get_default_open_instance_system_type($site, true);
            } catch (\Throwable $e) {
                debugging('NexPractice system bank: ' . $e->getMessage(), DEBUG_DEVELOPER);
            }
        }

        if (!$cm) {
            try {
                $cm = $helper::create_default_open_instance(
                    $site,
                    self::BANK_CATEGORY_NAME,
                    $helper::TYPE_STANDARD
                );
            } catch (\Throwable $e) {
                debugging('NexPractice standard bank: ' . $e->getMessage(), DEBUG_DEVELOPER);
            }
        }

        if (!$cm || empty($cm->id)) {
            return null;
        }

        return \context_module::instance((int) $cm->id);
    }

    /**
     * Pre–shared-bank fallback: course then system context.
     *
     * @return \context|null
     */
    private static function legacy_bank_context(): ?\context {
        $candidates = [];
        try {
            $candidates[] = \context_course::instance(SITEID);
        } catch (\Throwable $e) {
            // Ignore.
        }
        $candidates[] = \context_system::instance();

        foreach ($candidates as $context) {
            $top = question_get_top_category($context->id, true);
            if ($top) {
                return $context;
            }
        }
        return null;
    }

    /**
     * @param \stdClass $problem
     * @return string
     */
    private static function export_problem_node(\stdClass $problem): string {
        global $DB;

        $pid = (int) $problem->id;
        $slug = (string) ($problem->slug ?? '');
        $idnumber = self::make_idnumber($slug !== '' ? $slug : (string) $problem->name);

        $xml = "  <problem>\n";
        $xml .= "    <meta>\n";
        $xml .= '      <name>' . self::esc((string) $problem->name) . "</name>\n";
        $xml .= '      <slug>' . self::esc($slug) . "</slug>\n";
        $xml .= '      <difficulty>' . self::esc((string) $problem->difficulty) . "</difficulty>\n";
        $xml .= '      <status>' . self::esc((string) $problem->status) . "</status>\n";
        $xml .= '      <defaultlanguage>' . self::esc((string) $problem->defaultlanguage) . "</defaultlanguage>\n";
        $xml .= '      <idnumber>' . self::esc($idnumber) . "</idnumber>\n";
        $sqid = (int) ($problem->sourcequestionid ?? 0);
        if ($sqid > 0) {
            $sqid = runner::latest_question_id($sqid) ?: $sqid;
            $xml .= '      <sourcequestionid>' . $sqid . "</sourcequestionid>\n";
        }
        $xml .= "    </meta>\n";

        $xml .= "    <languages>\n";
        $langs = $DB->get_records('local_learnlogic_lang', ['problemid' => $pid], 'language ASC');
        foreach ($langs as $row) {
            $enabled = (int) ($row->enabled ?? 1) ? 1 : 0;
            $xml .= '      <language name="' . self::esc((string) $row->language) . '" enabled="' . $enabled . "\">\n";
            $xml .= '        <preload>' . self::cdata((string) ($row->preload ?? '')) . "</preload>\n";
            $xml .= '        <template>' . self::cdata((string) ($row->template ?? '')) . "</template>\n";
            $xml .= "      </language>\n";
        }
        $xml .= "    </languages>\n";

        $xml .= "    <sampleexplanations>\n";
        if (solutions::tables_exist()) {
            foreach (solutions::sample_explanations($pid) as $idx => $html) {
                if (trim($html) === '') {
                    continue;
                }
                $xml .= '      <explanation index="' . (int) $idx . '">' . self::cdata($html) . "</explanation>\n";
            }
        }
        $xml .= "    </sampleexplanations>\n";

        $xml .= "    <solutions>\n";
        if (solutions::tables_exist()) {
            foreach (solutions::for_problem($pid) as $sol) {
                $xml .= '      <solution language="' . self::esc((string) $sol['language']) . "\">\n";
                $xml .= '        <code>' . self::cdata((string) ($sol['code'] ?? '')) . "</code>\n";
                $xml .= '        <explanation format="html">' . self::cdata((string) ($sol['explanation'] ?? ''))
                    . "</explanation>\n";
                $xml .= "      </solution>\n";
            }
        }
        $xml .= "    </solutions>\n";

        $quiz = self::build_coderunner_quiz_xml($problem, $idnumber);
        $xml .= "    <coderunner>\n";
        // Indent quiz for readability (quiz itself starts with <?xml or <quiz>).
        $quiz = preg_replace('/^<\?xml[^>]*>\s*/', '', $quiz) ?? $quiz;
        foreach (preg_split("/\r\n|\n|\r/", trim($quiz)) ?: [] as $line) {
            $xml .= '      ' . $line . "\n";
        }
        $xml .= "    </coderunner>\n";
        $xml .= "  </problem>\n";
        return $xml;
    }

    /**
     * Build a Moodle &lt;quiz&gt; XML document for the linked (or synthesized) CodeRunner question.
     *
     * @param \stdClass $problem
     * @param string $idnumber
     * @return string
     */
    private static function build_coderunner_quiz_xml(\stdClass $problem, string $idnumber): string {
        global $DB;

        $qid = (int) ($problem->sourcequestionid ?? 0);
        if ($qid > 0) {
            $qid = runner::latest_question_id($qid) ?: $qid;
        }

        if ($qid > 0 && $DB->record_exists('question', ['id' => $qid])) {
            return self::serialize_coderunner_question($qid, $idnumber);
        }

        // Manual (unlinked) problem — synthesize a minimal python3 CR question from local data.
        return self::synthesize_manual_coderunner_quiz($problem, $idnumber);
    }

    /**
     * @param int $questionid
     * @param string $idnumber
     * @return string
     */
    private static function serialize_coderunner_question(int $questionid, string $idnumber): string {
        global $DB;

        $q = $DB->get_record('question', ['id' => $questionid], '*', MUST_EXIST);
        $opt = $DB->get_record('question_coderunner_options', ['questionid' => $questionid]);
        if (!$opt) {
            throw new \moodle_exception('importnotcoderunner', 'local_learnlogic');
        }

        $tests = [];
        if ($DB->get_manager()->table_exists('question_coderunner_tests')) {
            $tests = $DB->get_records('question_coderunner_tests', ['questionid' => $questionid], 'id ASC');
        }

        $xml = "<quiz>\n";
        $xml .= "  <question type=\"coderunner\">\n";
        $xml .= "    <name>\n      <text>" . self::esc(format_string($q->name)) . "</text>\n    </name>\n";
        $xml .= "    <questiontext format=\"html\">\n      <text>" . self::cdata((string) $q->questiontext)
            . "</text>\n    </questiontext>\n";
        $xml .= "    <generalfeedback format=\"html\">\n      <text>"
            . self::cdata((string) ($q->generalfeedback ?? '')) . "</text>\n    </generalfeedback>\n";
        $xml .= '    <defaultgrade>' . self::esc((string) ((float) ($q->defaultmark ?? 1))) . "</defaultgrade>\n";
        $xml .= '    <penalty>' . self::esc((string) ((float) ($q->penalty ?? 0))) . "</penalty>\n";
        $xml .= "    <hidden>0</hidden>\n";
        $xml .= '    <idnumber>' . self::esc($idnumber) . "</idnumber>\n";

        $fields = [
            'coderunnertype', 'prototypetype', 'allornothing', 'penaltyregime', 'precheck', 'hidecheck',
            'showsource', 'answerboxlines', 'answerboxcolumns', 'answerpreload', 'globalextra', 'useace',
            'resultcolumns', 'template', 'iscombinatortemplate', 'allowmultiplestdins', 'answer',
            'validateonsave', 'testsplitterre', 'language', 'acelang', 'sandbox', 'grader',
            'cputimelimitsecs', 'memlimitmb', 'sandboxparams', 'templateparams', 'hoisttemplateparams',
            'extractcodefromjson', 'templateparamslang', 'templateparamsevalpertry', 'templateparamsevald',
            'twigall', 'uiplugin', 'uiparameters', 'attachments', 'attachmentsrequired', 'maxfilesize',
            'filenamesregex', 'filenamesexplain', 'displayfeedback', 'giveupallowed', 'prototypeextra',
        ];
        foreach ($fields as $field) {
            if (!property_exists($opt, $field)) {
                continue;
            }
            $val = (string) ($opt->$field ?? '');
            if (in_array($field, ['answerpreload', 'template', 'answer', 'globalextra', 'uiparameters',
                'templateparams', 'sandboxparams', 'resultcolumns', 'prototypeextra'], true)) {
                $xml .= "    <{$field}>" . self::cdata($val) . "</{$field}>\n";
            } else {
                $xml .= "    <{$field}>" . self::esc($val) . "</{$field}>\n";
            }
        }

        $xml .= "    <testcases>\n";
        foreach ($tests as $tc) {
            $useasexample = !empty($tc->useasexample) ? 1 : 0;
            $hiderest = !empty($tc->hiderestiffail) ? 1 : 0;
            $mark = sprintf('%.7f', (float) ($tc->mark ?? 1));
            $testtype = (int) ($tc->testtype ?? 0);
            $display = (string) ($tc->display ?? 'SHOW');
            $xml .= "      <testcase testtype=\"{$testtype}\" useasexample=\"{$useasexample}\""
                . " hiderestiffail=\"{$hiderest}\" mark=\"{$mark}\">\n";
            $xml .= "        <testcode>\n          <text>" . self::cdata((string) ($tc->testcode ?? ''))
                . "</text>\n        </testcode>\n";
            $xml .= "        <stdin>\n          <text>" . self::cdata((string) ($tc->stdin ?? ''))
                . "</text>\n        </stdin>\n";
            $xml .= "        <expected>\n          <text>" . self::cdata((string) ($tc->expected ?? ''))
                . "</text>\n        </expected>\n";
            $xml .= "        <extra>\n          <text>" . self::cdata((string) ($tc->extra ?? ''))
                . "</text>\n        </extra>\n";
            $xml .= "        <display>\n          <text>" . self::esc($display) . "</text>\n        </display>\n";
            $xml .= "      </testcase>\n";
        }
        $xml .= "    </testcases>\n";
        $xml .= self::moodle_tags_xml(importer::question_tag_names($questionid));
        $xml .= "  </question>\n";
        $xml .= "</quiz>\n";
        return $xml;
    }

    /**
     * @param \stdClass $problem
     * @param string $idnumber
     * @return string
     */
    private static function synthesize_manual_coderunner_quiz(\stdClass $problem, string $idnumber): string {
        global $DB;

        $pid = (int) $problem->id;
        $lang = importer::normalize_language((string) ($problem->defaultlanguage ?? 'python3'));
        $preload = '';
        $row = $DB->get_record('local_learnlogic_lang', ['problemid' => $pid, 'language' => $lang]);
        if ($row) {
            $preload = (string) ($row->preload ?? '');
        }

        $tests = $DB->get_records('local_learnlogic_testcase', ['problemid' => $pid], 'sortorder ASC, id ASC');
        $type = $lang === 'python3' ? 'python3' : $lang;

        $xml = "<quiz>\n  <question type=\"coderunner\">\n";
        $xml .= "    <name>\n      <text>" . self::esc((string) $problem->name) . "</text>\n    </name>\n";
        $xml .= "    <questiontext format=\"html\">\n      <text>" . self::cdata((string) ($problem->statement ?? ''))
            . "</text>\n    </questiontext>\n";
        $xml .= "    <generalfeedback format=\"html\">\n      <text></text>\n    </generalfeedback>\n";
        $xml .= "    <defaultgrade>1</defaultgrade>\n    <penalty>0</penalty>\n    <hidden>0</hidden>\n";
        $xml .= '    <idnumber>' . self::esc($idnumber) . "</idnumber>\n";
        $xml .= '    <coderunnertype>' . self::esc($type) . "</coderunnertype>\n";
        $xml .= "    <prototypetype>0</prototypetype>\n    <allornothing>1</allornothing>\n";
        $xml .= "    <penaltyregime>10, 20, ...</penaltyregime>\n    <precheck>2</precheck>\n";
        $xml .= "    <hidecheck>0</hidecheck>\n    <showsource>0</showsource>\n";
        $xml .= "    <answerboxlines>18</answerboxlines>\n    <answerboxcolumns>100</answerboxcolumns>\n";
        $xml .= '    <answerpreload>' . self::cdata($preload) . "</answerpreload>\n";
        $xml .= "    <globalextra></globalextra>\n    <useace></useace>\n    <resultcolumns></resultcolumns>\n";
        $xml .= "    <template></template>\n    <iscombinatortemplate></iscombinatortemplate>\n";
        $xml .= "    <allowmultiplestdins></allowmultiplestdins>\n    <answer></answer>\n";
        $xml .= "    <validateonsave>1</validateonsave>\n    <testsplitterre></testsplitterre>\n";
        $xml .= '    <language>' . self::esc($lang) . "</language>\n    <acelang></acelang>\n";
        $xml .= "    <sandbox></sandbox>\n    <grader></grader>\n";
        $xml .= "    <cputimelimitsecs></cputimelimitsecs>\n    <memlimitmb></memlimitmb>\n";
        $xml .= "    <sandboxparams></sandboxparams>\n    <templateparams></templateparams>\n";
        $xml .= "    <hoisttemplateparams>1</hoisttemplateparams>\n    <extractcodefromjson>1</extractcodefromjson>\n";
        $xml .= "    <templateparamslang>None</templateparamslang>\n";
        $xml .= "    <templateparamsevalpertry>0</templateparamsevalpertry>\n";
        $xml .= "    <templateparamsevald>{}</templateparamsevald>\n    <twigall>0</twigall>\n";
        $xml .= "    <uiplugin></uiplugin>\n    <uiparameters></uiparameters>\n";
        $xml .= "    <attachments>0</attachments>\n    <attachmentsrequired>0</attachmentsrequired>\n";
        $xml .= "    <maxfilesize>10240</maxfilesize>\n    <filenamesregex></filenamesregex>\n";
        $xml .= "    <filenamesexplain></filenamesexplain>\n    <displayfeedback>1</displayfeedback>\n";
        $xml .= "    <giveupallowed>0</giveupallowed>\n    <prototypeextra></prototypeextra>\n";
        $xml .= "    <testcases>\n";
        foreach ($tests as $tc) {
            $display = strtoupper((string) ($tc->display ?? 'SHOW'));
            $useasexample = ($display === 'SHOW' || $display === 'SAMPLE') ? 1 : 0;
            $xml .= "      <testcase testtype=\"0\" useasexample=\"{$useasexample}\" hiderestiffail=\"0\" mark=\"1.0000000\">\n";
            $xml .= "        <testcode>\n          <text></text>\n        </testcode>\n";
            $xml .= "        <stdin>\n          <text>" . self::cdata((string) ($tc->stdin ?? '')) . "</text>\n        </stdin>\n";
            $xml .= "        <expected>\n          <text>" . self::cdata((string) ($tc->expected ?? ''))
                . "</text>\n        </expected>\n";
            $xml .= "        <extra>\n          <text></text>\n        </extra>\n";
            $xml .= "        <display>\n          <text>SHOW</text>\n        </display>\n";
            $xml .= "      </testcase>\n";
        }
        $xml .= "    </testcases>\n";
        $xml .= self::moodle_tags_xml(self::problem_tag_names_for_moodle($pid));
        $xml .= "  </question>\n</quiz>\n";
        return $xml;
    }

    /**
     * Moodle XML &lt;tags&gt; block for a question.
     *
     * @param string[] $tagnames
     * @return string
     */
    private static function moodle_tags_xml(array $tagnames): string {
        $names = [];
        foreach ($tagnames as $tag) {
            $tag = trim((string) $tag);
            if ($tag === '') {
                continue;
            }
            $names[$tag] = $tag;
        }
        if (!$names) {
            return '';
        }
        $xml = "    <tags>\n";
        foreach ($names as $tag) {
            $xml .= "      <tag>\n        <text>" . self::esc($tag) . "</text>\n      </tag>\n";
        }
        $xml .= "    </tags>\n";
        return $xml;
    }

    /**
     * NP topic/company tags as Moodle question tag strings (company → company:name).
     *
     * @param int $problemid
     * @return string[]
     */
    private static function problem_tag_names_for_moodle(int $problemid): array {
        global $DB;
        $sql = "SELECT t.name, t.kind
                  FROM {local_learnlogic_problem_tag} pt
                  JOIN {local_learnlogic_tag} t ON t.id = pt.tagid
                 WHERE pt.problemid = ?
              ORDER BY t.kind ASC, t.name ASC";
        $out = [];
        foreach ($DB->get_records_sql($sql, [$problemid]) as $tag) {
            $name = trim((string) ($tag->name ?? ''));
            if ($name === '') {
                continue;
            }
            $kind = manage::normalize_tag_kind((string) ($tag->kind ?? 'topic'));
            if ($kind === 'company' && strpos($name, 'company:') !== 0 && strpos($name, 'co:') !== 0) {
                $name = 'company:' . $name;
            }
            $out[] = $name;
        }
        return $out;
    }

    /**
     * @param \SimpleXMLElement $pnode
     * @return array
     */
    private static function parse_problem_node(\SimpleXMLElement $pnode): array {
        $diffraw = trim((string) ($pnode->meta->difficulty ?? 'medium'));
        $statusraw = trim((string) ($pnode->meta->status ?? 'ready'));
        $meta = [
            'name' => trim((string) ($pnode->meta->name ?? $pnode->name ?? '')),
            'slug' => trim((string) ($pnode->meta->slug ?? '')),
            'difficulty' => in_array($diffraw, ['easy', 'medium', 'hard', 'veryhard'], true) ? $diffraw : 'medium',
            'status' => ($statusraw === 'draft') ? 'draft' : 'ready',
            'defaultlanguage' => importer::normalize_language((string) ($pnode->meta->defaultlanguage ?? 'python3')),
            'sourcequestionid' => (int) ($pnode->meta->sourcequestionid ?? 0),
        ];

        $idnumber = trim((string) ($pnode->meta->idnumber ?? ''));

        $languages = [];
        if (isset($pnode->languages->language)) {
            foreach ($pnode->languages->language as $langnode) {
                $attrs = $langnode->attributes();
                $key = importer::normalize_language((string) ($attrs['name'] ?? ''));
                if ($key === '') {
                    continue;
                }
                $enabled = 1;
                if (isset($attrs['enabled'])) {
                    $enabled = ((string) $attrs['enabled'] === '0') ? 0 : 1;
                }
                $languages[$key] = [
                    'language' => $key,
                    'enabled' => $enabled,
                    'preload' => (string) ($langnode->preload ?? ''),
                    'template' => (string) ($langnode->template ?? ''),
                ];
            }
        }

        $samples = [];
        if (isset($pnode->sampleexplanations->explanation)) {
            foreach ($pnode->sampleexplanations->explanation as $enode) {
                $attrs = $enode->attributes();
                $idx = (int) ($attrs['index'] ?? count($samples));
                $samples[$idx] = (string) $enode;
            }
        }

        $solutions = [];
        if (isset($pnode->solutions->solution)) {
            foreach ($pnode->solutions->solution as $snode) {
                $attrs = $snode->attributes();
                $lang = importer::normalize_language((string) ($attrs['language'] ?? ''));
                if ($lang === '') {
                    continue;
                }
                $solutions[$lang] = [
                    'language' => $lang,
                    'code' => (string) ($snode->code ?? ''),
                    'explanation' => (string) ($snode->explanation ?? ''),
                ];
            }
        }

        $quizxml = '';
        if (isset($pnode->coderunner)) {
            // Prefer nested <quiz>.
            if (isset($pnode->coderunner->quiz)) {
                $quizxml = $pnode->coderunner->quiz->asXML();
            } else {
                $inner = '';
                foreach ($pnode->coderunner->children() as $child) {
                    $inner .= $child->asXML();
                }
                $quizxml = $inner;
            }
        }
        if ($quizxml !== '' && strpos($quizxml, '<quiz') === false) {
            $quizxml = "<quiz>\n" . $quizxml . "\n</quiz>";
        }
        if ($quizxml !== '' && strpos($quizxml, '<?xml') === false) {
            $quizxml = '<?xml version="1.0" encoding="UTF-8"?>' . "\n" . $quizxml;
        }

        if ($meta['name'] === '' && $quizxml !== '') {
            if (preg_match('/<name>\s*<text>(.*?)<\/text>\s*<\/name>/s', $quizxml, $m)) {
                $meta['name'] = html_entity_decode(strip_tags($m[1]), ENT_QUOTES | ENT_XML1, 'UTF-8');
            }
        }

        return [
            'meta' => $meta,
            'idnumber' => $idnumber,
            'languages' => $languages,
            'sampleexplanations' => $samples,
            'solutions' => $solutions,
            'quizxml' => $quizxml,
        ];
    }

    /**
     * @param int $problemid
     * @param array $pack
     */
    private static function apply_pack_metadata(int $problemid, array $pack): void {
        global $DB;

        $meta = $pack['meta'];
        $update = (object) [
            'id' => $problemid,
            'timemodified' => time(),
        ];
        if ($meta['name'] !== '') {
            $update->name = $meta['name'];
        }
        if ($meta['difficulty'] !== '') {
            $update->difficulty = $meta['difficulty'];
        }
        if ($meta['status'] !== '') {
            $update->status = $meta['status'];
        }
        if ($meta['defaultlanguage'] !== '') {
            $update->defaultlanguage = $meta['defaultlanguage'];
        }
        if (!empty($meta['slug'])) {
            $slug = preg_replace('/[^a-z0-9\-]+/', '-', \core_text::strtolower($meta['slug'])) ?? '';
            $slug = trim($slug, '-');
            if ($slug !== '' && !$DB->record_exists_select(
                'local_learnlogic_problem',
                'slug = ? AND id <> ?',
                [$slug, $problemid]
            )) {
                $update->slug = $slug;
            }
        }
        $DB->update_record('local_learnlogic_problem', $update);

        // Overlay language starters / wrappers (preserve CR link prototype when missing).
        $sourceqid = (int) $DB->get_field('local_learnlogic_problem', 'sourcequestionid', ['id' => $problemid]);
        foreach ($pack['languages'] as $lang => $row) {
            $existing = $DB->get_record('local_learnlogic_lang', [
                'problemid' => $problemid,
                'language' => $lang,
            ]);
            if ($existing) {
                $existing->preload = (string) ($row['preload'] ?? '');
                $existing->template = (string) ($row['template'] ?? '');
                $existing->enabled = !empty($row['enabled']) ? 1 : 0;
                if ((int) ($existing->prototype ?? 0) < 1 && $sourceqid > 0) {
                    $existing->prototype = $sourceqid;
                }
                $DB->update_record('local_learnlogic_lang', $existing);
            } else {
                $DB->insert_record('local_learnlogic_lang', (object) [
                    'problemid' => $problemid,
                    'language' => $lang,
                    'preload' => (string) ($row['preload'] ?? ''),
                    'template' => (string) ($row['template'] ?? ''),
                    'enabled' => !empty($row['enabled']) ? 1 : 0,
                    'prototype' => $sourceqid,
                ]);
            }
        }

        // Tags come from the embedded CodeRunner question (Moodle XML) via importer::sync_problem_tags.

        if (solutions::tables_exist()) {
            if (!empty($pack['sampleexplanations'])) {
                solutions::save_sample_explanations($problemid, $pack['sampleexplanations']);
            }
            if (!empty($pack['solutions'])) {
                $payload = [];
                foreach ($pack['solutions'] as $lang => $sol) {
                    $payload[$lang] = [
                        'code' => (string) ($sol['code'] ?? ''),
                        'explanation' => (string) ($sol['explanation'] ?? ''),
                    ];
                }
                solutions::save_for_problem($problemid, $payload);
            }
        }
    }

    /**
     * @param string $quizxml
     * @param \stdClass $category
     * @param \core_question\local\bank\question_edit_contexts $contexts
     * @param \stdClass $course
     */
    private static function import_coderunner_quiz_xml(
        string $quizxml,
        \stdClass $category,
        $contexts,
        \stdClass $course
    ): void {
        $tmpdir = make_request_directory();
        $filename = 'nexpractice_coderunner_import.xml';
        $path = $tmpdir . '/' . $filename;
        file_put_contents($path, $quizxml);

        $qformat = new \qformat_xml();
        $qformat->setCategory($category);
        $qformat->setContexts($contexts);
        $qformat->setCourse($course);
        $qformat->setFilename($path);
        $qformat->setRealfilename($filename);
        $qformat->setMatchgrades('error');
        $qformat->setCatfromfile(false);
        $qformat->setContextfromfile(false);
        $qformat->setStoponerror(true);

        if (!$qformat->importpreprocess()) {
            throw new \moodle_exception('xmlimportfailed', 'local_learnlogic');
        }
        if (!$qformat->importprocess()) {
            throw new \moodle_exception('xmlimportfailed', 'local_learnlogic');
        }
        if (!$qformat->importpostprocess()) {
            throw new \moodle_exception('xmlimportfailed', 'local_learnlogic');
        }
    }

    /**
     * @param int $categoryid
     * @param string $idnumber
     * @return int
     */
    private static function find_question_by_idnumber(int $categoryid, string $idnumber): int {
        global $DB;
        if ($categoryid < 1 || $idnumber === '') {
            return 0;
        }
        if (!$DB->get_manager()->table_exists('question_bank_entries')) {
            return (int) $DB->get_field('question', 'id', ['idnumber' => $idnumber], IGNORE_MULTIPLE);
        }
        $sql = "SELECT qv.questionid
                  FROM {question_bank_entries} qbe
                  JOIN {question_versions} qv ON qv.questionbankentryid = qbe.id
                 WHERE qbe.questioncategoryid = ?
                   AND qbe.idnumber = ?
              ORDER BY qv.version DESC";
        return (int) $DB->get_field_sql($sql, [$categoryid, $idnumber], IGNORE_MULTIPLE);
    }

    /**
     * Find a CodeRunner question by idnumber in any bank category.
     *
     * @param string $idnumber
     * @return int
     */
    private static function find_question_by_idnumber_any(string $idnumber): int {
        global $DB;
        if ($idnumber === '') {
            return 0;
        }
        if (!$DB->get_manager()->table_exists('question_bank_entries')) {
            $qid = (int) $DB->get_field_sql(
                "SELECT q.id
                   FROM {question} q
                   JOIN {question_coderunner_options} opt ON opt.questionid = q.id
                  WHERE q.idnumber = ?
               ORDER BY q.id DESC",
                [$idnumber],
                IGNORE_MULTIPLE
            );
            return $qid > 0 ? (runner::latest_question_id($qid) ?: $qid) : 0;
        }
        $sql = "SELECT qv.questionid
                  FROM {question_bank_entries} qbe
                  JOIN {question_versions} qv ON qv.questionbankentryid = qbe.id
                  JOIN {question} q ON q.id = qv.questionid AND q.qtype = 'coderunner'
                 WHERE qbe.idnumber = ?
              ORDER BY qv.version DESC";
        $qid = (int) $DB->get_field_sql($sql, [$idnumber], IGNORE_MULTIPLE);
        return $qid > 0 ? (runner::latest_question_id($qid) ?: $qid) : 0;
    }

    /**
     * @param int $categoryid
     * @param string $name
     * @return int
     */
    private static function find_newest_coderunner_in_category(int $categoryid, string $name): int {
        global $DB;
        if ($categoryid < 1 || !$DB->get_manager()->table_exists('question_bank_entries')) {
            return 0;
        }
        $sql = "SELECT qv.questionid
                  FROM {question} q
                  JOIN {question_versions} qv ON qv.questionid = q.id
                  JOIN {question_bank_entries} qbe ON qbe.id = qv.questionbankentryid
                  JOIN {question_coderunner_options} opt ON opt.questionid = q.id
                 WHERE qbe.questioncategoryid = ?
                   AND q.qtype = 'coderunner'
                   AND q.name = ?
              ORDER BY qv.version DESC, q.id DESC";
        $qid = (int) $DB->get_field_sql($sql, [$categoryid, $name], IGNORE_MULTIPLE);
        if ($qid > 0) {
            return $qid;
        }
        // Fallback: newest CR in category.
        $sql2 = "SELECT qv.questionid
                   FROM {question_versions} qv
                   JOIN {question_bank_entries} qbe ON qbe.id = qv.questionbankentryid
                   JOIN {question} q ON q.id = qv.questionid
                  WHERE qbe.questioncategoryid = ?
                    AND q.qtype = 'coderunner'
               ORDER BY q.id DESC";
        return (int) $DB->get_field_sql($sql2, [$categoryid], IGNORE_MULTIPLE);
    }

    /**
     * @param string $quizxml
     * @param string $idnumber
     * @return string
     */
    private static function ensure_quiz_idnumber(string $quizxml, string $idnumber): string {
        if (preg_match('/<idnumber>\s*<\/idnumber>/', $quizxml)
                || !preg_match('/<idnumber>/', $quizxml)) {
            if (preg_match('/<idnumber>.*?<\/idnumber>/s', $quizxml)) {
                return preg_replace(
                    '/<idnumber>.*?<\/idnumber>/s',
                    '<idnumber>' . self::esc($idnumber) . '</idnumber>',
                    $quizxml,
                    1
                ) ?? $quizxml;
            }
            return preg_replace(
                '/<\/hidden>/',
                "</hidden>\n    <idnumber>" . self::esc($idnumber) . '</idnumber>',
                $quizxml,
                1
            ) ?? $quizxml;
        }
        // Replace existing idnumber with ours so lookup is deterministic.
        return preg_replace(
            '/<idnumber>.*?<\/idnumber>/s',
            '<idnumber>' . self::esc($idnumber) . '</idnumber>',
            $quizxml,
            1
        ) ?? $quizxml;
    }

    /**
     * @param \SimpleXMLElement $quiz
     * @return \SimpleXMLElement
     */
    private static function wrap_quiz_as_problem_node(\SimpleXMLElement $quiz): \SimpleXMLElement {
        $name = '';
        if (isset($quiz->question->name->text)) {
            $name = (string) $quiz->question->name->text;
        }
        $wrapper = new \SimpleXMLElement(
            '<?xml version="1.0"?><problem><meta><name>' . self::esc($name)
            . '</name><difficulty>medium</difficulty><status>ready</status></meta><languages/>'
            . '<sampleexplanations/><solutions/><coderunner/></problem>'
        );
        // Attach quiz via DOM for fidelity.
        $dom = dom_import_simplexml($wrapper->coderunner);
        $quizdom = dom_import_simplexml($quiz);
        $dom->appendChild($dom->ownerDocument->importNode($quizdom, true));
        return $wrapper;
    }

    /**
     * @param string $seed
     * @return string
     */
    private static function make_idnumber(string $seed): string {
        $slug = preg_replace('/[^a-z0-9\-]+/', '-', \core_text::strtolower(trim($seed))) ?? 'problem';
        $slug = trim($slug, '-');
        if ($slug === '') {
            $slug = 'problem';
        }
        $slug = \core_text::substr($slug, 0, 80);
        return 'np-' . $slug;
    }

    /**
     * @param string $s
     * @return string
     */
    private static function esc(string $s): string {
        return htmlspecialchars($s, ENT_QUOTES | ENT_XML1, 'UTF-8');
    }

    /**
     * @param string $s
     * @return string
     */
    private static function cdata(string $s): string {
        if ($s === '') {
            return '';
        }
        // Split CDATA terminators if present.
        $s = str_replace(']]>', ']]]]><![CDATA[>', $s);
        return '<![CDATA[' . $s . ']]>';
    }
}
