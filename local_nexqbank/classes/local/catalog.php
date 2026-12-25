<?php
// This file is part of Moodle - http://moodle.org/
/**
 * Catalogue of all question bank contexts with MCQ and CodeRunner stats.
 *
 * @package    local_nexqbank
 * @copyright  2026 Nex Academy
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

namespace local_nexqbank\local;

defined('MOODLE_INTERNAL') || die();

/**
 * Build a site-wide list of question banks with overall and bank-wise stats.
 */
class catalog {

    public const LEVEL_ALL = 'all';
    public const LEVEL_SYSTEM = 'system';
    public const LEVEL_COURSECAT = 'coursecat';
    public const LEVEL_COURSE = 'course';
    public const LEVEL_ACTIVITY = 'activity';

    public const QTYPE_ALL = 'all';
    public const QTYPE_MCQ = 'mcq';
    public const QTYPE_CODING = 'coding';

    /**
     * @return array<string,string>
     */
    public static function level_options(): array {
        return [
            self::LEVEL_ALL => get_string('all', 'local_nexqbank'),
            self::LEVEL_SYSTEM => get_string('system', 'local_nexqbank'),
            self::LEVEL_COURSECAT => get_string('coursecat', 'local_nexqbank'),
            self::LEVEL_COURSE => get_string('course', 'local_nexqbank'),
            self::LEVEL_ACTIVITY => get_string('activity', 'local_nexqbank'),
        ];
    }

    /**
     * @return array<string,string>
     */
    public static function qtype_options(): array {
        return [
            self::QTYPE_ALL => get_string('qtype_all', 'local_nexqbank'),
            self::QTYPE_MCQ => get_string('qtype_mcq', 'local_nexqbank'),
            self::QTYPE_CODING => get_string('qtype_coding', 'local_nexqbank'),
        ];
    }

    /**
     * Map filter key → contextlevel.
     *
     * @param string $level
     * @return int[]|null null = all
     */
    public static function contextlevels_for_filter(string $level): ?array {
        switch ($level) {
            case self::LEVEL_SYSTEM:
                return [CONTEXT_SYSTEM];
            case self::LEVEL_COURSECAT:
                return [CONTEXT_COURSECAT];
            case self::LEVEL_COURSE:
                return [CONTEXT_COURSE];
            case self::LEVEL_ACTIVITY:
                return [CONTEXT_MODULE];
            default:
                return null;
        }
    }

    /**
     * Aggregate question counts (total, multichoice, coderunner) per contextid.
     *
     * @return array<int, array{total:int, mcq:int, coding:int}>
     */
    private static function question_counts_by_context(): array {
        global $DB;

        $dbman = $DB->get_manager();
        $hasentries = $dbman->table_exists('question_bank_entries') && $dbman->table_exists('question_versions');

        if ($hasentries) {
            $sql = "SELECT qc.contextid,
                           COUNT(DISTINCT qbe.id) AS questioncount,
                           COUNT(DISTINCT CASE WHEN q.qtype = 'multichoice' THEN qbe.id END) AS mcqcount,
                           COUNT(DISTINCT CASE WHEN q.qtype = 'coderunner' THEN qbe.id END) AS codingcount
                      FROM {question_categories} qc
                      JOIN {question_bank_entries} qbe ON qbe.questioncategoryid = qc.id
                 LEFT JOIN (
                            SELECT questionbankentryid, MAX(version) AS maxver
                              FROM {question_versions}
                          GROUP BY questionbankentryid
                           ) qvmax ON qvmax.questionbankentryid = qbe.id
                 LEFT JOIN {question_versions} qv
                        ON qv.questionbankentryid = qbe.id AND qv.version = qvmax.maxver
                 LEFT JOIN {question} q ON q.id = qv.questionid
                     WHERE qc.parent <> 0
                  GROUP BY qc.contextid";
        } else {
            $sql = "SELECT qc.contextid,
                           COUNT(DISTINCT q.id) AS questioncount,
                           COUNT(DISTINCT CASE WHEN q.qtype = 'multichoice' THEN q.id END) AS mcqcount,
                           COUNT(DISTINCT CASE WHEN q.qtype = 'coderunner' THEN q.id END) AS codingcount
                      FROM {question_categories} qc
                      JOIN {question} q ON q.category = qc.id
                     WHERE qc.parent <> 0
                       AND q.parent = 0
                  GROUP BY qc.contextid";
        }

        $out = [];
        $rs = $DB->get_recordset_sql($sql);
        foreach ($rs as $r) {
            $out[(int) $r->contextid] = [
                'total' => (int) $r->questioncount,
                'mcq' => (int) $r->mcqcount,
                'coding' => (int) $r->codingcount,
            ];
        }
        $rs->close();
        return $out;
    }

    /**
     * @param string $level
     * @param string $search
     * @param string $qtype
     * @return array{banks: array, totals: array}
     */
    public static function get_banks(
        string $level = self::LEVEL_ALL,
        string $search = '',
        string $qtype = self::QTYPE_ALL
    ): array {
        global $DB;

        $search = trim($search);
        $levels = self::contextlevels_for_filter($level);

        $params = [];
        if ($levels !== null) {
            list($insql, $inparams) = $DB->get_in_or_equal($levels, SQL_PARAMS_NAMED, 'lvl');
            $levelsql = " AND ctx.contextlevel {$insql}";
            $params += $inparams;
        } else {
            list($insql, $inparams) = $DB->get_in_or_equal(
                [CONTEXT_SYSTEM, CONTEXT_COURSECAT, CONTEXT_COURSE, CONTEXT_MODULE],
                SQL_PARAMS_NAMED,
                'lvl'
            );
            $levelsql = " AND ctx.contextlevel {$insql}";
            $params += $inparams;
        }

        $sql = "SELECT ctx.id AS contextid,
                       ctx.contextlevel,
                       ctx.instanceid,
                       ctx.path,
                       (SELECT COUNT(1)
                          FROM {question_categories} qc
                         WHERE qc.contextid = ctx.id
                           AND qc.parent <> 0) AS categorycount,
                       (SELECT MIN(qc3.id)
                          FROM {question_categories} qc3
                         WHERE qc3.contextid = ctx.id
                           AND qc3.parent <> 0) AS firstcategoryid,
                       (SELECT MIN(qc4.id)
                          FROM {question_categories} qc4
                         WHERE qc4.contextid = ctx.id
                           AND qc4.parent = 0) AS topcategoryid
                  FROM {context} ctx
                 WHERE EXISTS (
                        SELECT 1 FROM {question_categories} qx WHERE qx.contextid = ctx.id
                       )
                       $levelsql
              ORDER BY ctx.contextlevel ASC, ctx.id ASC";

        $rows = $DB->get_records_sql($sql, $params);
        $qcounts = self::question_counts_by_context();

        $banks = [];
        $totals = [
            'banks' => 0,
            'nonemptybanks' => 0,
            'questions' => 0,
            'mcq' => 0,
            'coding' => 0,
            'other' => 0,
            'categories' => 0,
        ];

        foreach ($rows as $row) {
            $counts = $qcounts[(int) $row->contextid] ?? ['total' => 0, 'mcq' => 0, 'coding' => 0];
            $bank = self::hydrate_bank($row, $counts);

            if ($search !== '' && !self::matches_search($bank, $search)) {
                continue;
            }
            if ($qtype === self::QTYPE_MCQ && $bank['mcqcount'] === 0) {
                continue;
            }
            if ($qtype === self::QTYPE_CODING && $bank['codingcount'] === 0) {
                continue;
            }

            $banks[] = $bank;
            $totals['banks']++;
            if ($bank['questioncount'] > 0) {
                $totals['nonemptybanks']++;
            }
            $totals['questions'] += $bank['questioncount'];
            $totals['mcq'] += $bank['mcqcount'];
            $totals['coding'] += $bank['codingcount'];
            $totals['other'] += $bank['othercount'];
            $totals['categories'] += $bank['categorycount'];
        }

        return ['banks' => $banks, 'totals' => $totals];
    }

    /**
     * @param \stdClass $row
     * @param array{total:int, mcq:int, coding:int} $counts
     * @return array
     */
    private static function hydrate_bank(\stdClass $row, array $counts): array {
        global $DB;

        $contextid = (int) $row->contextid;
        $level = (int) $row->contextlevel;
        $instanceid = (int) $row->instanceid;

        $levelkey = self::LEVEL_SYSTEM;
        $levellabel = get_string('system', 'local_nexqbank');
        $name = get_string('system', 'local_nexqbank');
        $pathlabel = get_string('system', 'local_nexqbank');
        $courseid = SITEID;
        $cmid = 0;
        $extra = '';

        try {
            $context = \context::instance_by_id($contextid, MUST_EXIST);
        } catch (\Throwable $e) {
            $context = null;
        }

        if ($level === CONTEXT_SYSTEM) {
            $levelkey = self::LEVEL_SYSTEM;
            $levellabel = get_string('system', 'local_nexqbank');
            $name = get_string('system', 'local_nexqbank');
            $pathlabel = $context ? $context->get_context_name(true, true) : $name;
            $courseid = SITEID;
        } else if ($level === CONTEXT_COURSECAT) {
            $levelkey = self::LEVEL_COURSECAT;
            $levellabel = get_string('coursecat', 'local_nexqbank');
            $cat = $DB->get_record('course_categories', ['id' => $instanceid]);
            $name = $cat ? format_string($cat->name) : ('Category #' . $instanceid);
            $pathlabel = $context ? $context->get_context_name(true, true) : $name;
            $courseid = SITEID;
        } else if ($level === CONTEXT_COURSE) {
            $levelkey = self::LEVEL_COURSE;
            $levellabel = get_string('course', 'local_nexqbank');
            $course = $DB->get_record('course', ['id' => $instanceid]);
            $name = $course ? format_string($course->fullname) : ('Course #' . $instanceid);
            $pathlabel = $course
                ? ($course->shortname . ' · ' . format_string($course->fullname))
                : $name;
            $courseid = $instanceid > 0 ? $instanceid : SITEID;
        } else if ($level === CONTEXT_MODULE) {
            $levelkey = self::LEVEL_ACTIVITY;
            $levellabel = get_string('activity', 'local_nexqbank');
            $cm = $DB->get_record('course_modules', ['id' => $instanceid]);
            if ($cm) {
                $courseid = (int) $cm->course;
                $cmid = (int) $cm->id;
                $modname = (string) ($DB->get_field('modules', 'name', ['id' => $cm->module]) ?: '');
                $activityname = '';
                if ($modname && $DB->get_manager()->table_exists($modname)) {
                    $activityname = (string) $DB->get_field($modname, 'name', ['id' => $cm->instance]);
                }
                $coursename = (string) $DB->get_field('course', 'shortname', ['id' => $courseid]);
                $name = $activityname !== '' ? format_string($activityname) : ($modname . ' #' . $cm->instance);
                $pathlabel = trim($coursename . ' → ' . ($modname ? $modname . ': ' : '') . $name);
                $extra = $modname;
            } else {
                $name = 'CM #' . $instanceid;
                $pathlabel = $name;
            }
        }

        $catid = (int) ($row->firstcategoryid ?: $row->topcategoryid ?: 0);
        $openurl = self::bank_url($level, $courseid, $cmid, $catid, $contextid);

        $total = (int) $counts['total'];
        $mcq = (int) $counts['mcq'];
        $coding = (int) $counts['coding'];
        $other = max(0, $total - $mcq - $coding);

        return [
            'contextid' => $contextid,
            'contextlevel' => $level,
            'levelkey' => $levelkey,
            'levellabel' => $levellabel,
            'name' => $name,
            'path' => $pathlabel,
            'modname' => $extra,
            'categorycount' => (int) $row->categorycount,
            'questioncount' => $total,
            'mcqcount' => $mcq,
            'codingcount' => $coding,
            'othercount' => $other,
            'courseid' => $courseid,
            'cmid' => $cmid,
            'openurl' => $openurl->out(false),
            'isempty' => ($total === 0),
            'searchblob' => strtolower($name . ' ' . $pathlabel . ' ' . $extra . ' ' . $contextid . ' ' . $levellabel),
        ];
    }

    /**
     * @param array $bank
     * @param string $search
     * @return bool
     */
    private static function matches_search(array $bank, string $search): bool {
        $q = strtolower($search);
        return strpos((string) $bank['searchblob'], $q) !== false;
    }

    /**
     * Build a Moodle question bank edit URL for a context.
     *
     * @param int $level
     * @param int $courseid
     * @param int $cmid
     * @param int $categoryid
     * @param int $contextid
     * @return \moodle_url
     */
    public static function bank_url(
        int $level,
        int $courseid,
        int $cmid,
        int $categoryid,
        int $contextid
    ): \moodle_url {
        $params = [];
        if ($level === CONTEXT_MODULE && $cmid > 0) {
            $params['cmid'] = $cmid;
        } else {
            $params['courseid'] = $courseid > 0 ? $courseid : SITEID;
        }
        if ($categoryid > 0 && $contextid > 0) {
            $params['cat'] = $categoryid . ',' . $contextid;
        }
        return new \moodle_url('/question/edit.php', $params);
    }

    /**
     * Compact number format for banner rings (e.g. 65744 -> 65.7k, 980 -> 980).
     *
     * @param int $n
     * @return string
     */
    private static function compact_number(int $n): string {
        if ($n >= 1000000) {
            return rtrim(rtrim(number_format($n / 1000000, 1), '0'), '.') . 'M';
        }
        if ($n >= 10000) {
            return rtrim(rtrim(number_format($n / 1000, 1), '0'), '.') . 'k';
        }
        return number_format($n);
    }

    /**
     * Mustache-ready export.
     *
     * @param array $banks
     * @param array $totals
     * @param string $level
     * @param string $search
     * @param string $qtype
     * @return array
     */
    public static function export_for_template(
        array $banks,
        array $totals,
        string $level,
        string $search,
        string $qtype = self::QTYPE_ALL
    ): array {
        $filters = [];
        foreach (self::level_options() as $key => $label) {
            $filters[] = [
                'key' => $key,
                'label' => $label,
                'selected' => ($key === $level),
                'url' => (new \moodle_url('/local/nexqbank/index.php', [
                    'level' => $key,
                    'qtype' => $qtype,
                    'q' => $search,
                ]))->out(false),
            ];
        }

        $qtypefilters = [];
        foreach (self::qtype_options() as $key => $label) {
            $qtypefilters[] = [
                'key' => $key,
                'label' => $label,
                'selected' => ($key === $qtype),
                'url' => (new \moodle_url('/local/nexqbank/index.php', [
                    'level' => $level,
                    'qtype' => $key,
                    'q' => $search,
                ]))->out(false),
            ];
        }

        $rows = [];
        foreach ($banks as $b) {
            $rows[] = [
                'contextid' => $b['contextid'],
                'levelkey' => $b['levelkey'],
                'levellabel' => $b['levellabel'],
                'name' => $b['name'],
                'path' => $b['path'],
                'modname' => $b['modname'],
                'hasmodname' => $b['modname'] !== '',
                'categorycount' => number_format($b['categorycount']),
                'questioncount' => number_format($b['questioncount']),
                'mcqcount' => number_format($b['mcqcount']),
                'codingcount' => number_format($b['codingcount']),
                'othercount' => number_format($b['othercount']),
                'hasmcq' => $b['mcqcount'] > 0,
                'hascoding' => $b['codingcount'] > 0,
                'openurl' => $b['openurl'],
                'isempty' => $b['isempty'],
            ];
        }

        $totalq = (int) $totals['questions'];
        $mcqq = (int) $totals['mcq'];
        $codingq = (int) $totals['coding'];
        $otherq = (int) $totals['other'];
        $totalbanks = (int) $totals['banks'];
        $nonempty = (int) $totals['nonemptybanks'];

        $ringc = 2 * M_PI * 42;
        $mkring = static function (string $key, int $raw, string $label, int $pct) use ($ringc): array {
            $pct = max(0, min(100, $pct));
            $len = ($pct / 100) * $ringc;
            return [
                'key' => $key,
                'value' => self::compact_number($raw),
                'tooltip' => number_format($raw) . ' ' . $label,
                'label' => $label,
                'pct' => $pct,
                'dash' => number_format($len, 2, '.', ''),
            ];
        };

        $mcqpct = $totalq > 0 ? (int) round(($mcqq / $totalq) * 100) : 0;
        $codingpct = $totalq > 0 ? (int) round(($codingq / $totalq) * 100) : 0;
        $bankpct = $totalbanks > 0 ? (int) round(($nonempty / $totalbanks) * 100) : 0;

        $stats = [
            $mkring('questions', $totalq, get_string('totalquestions', 'local_nexqbank'), $totalq > 0 ? 100 : 0),
            $mkring('mcq', $mcqq, get_string('mcqquestions', 'local_nexqbank'), $mcqpct),
            $mkring('coding', $codingq, get_string('codingquestions', 'local_nexqbank'), $codingpct),
            $mkring('banks', $totalbanks, get_string('banks', 'local_nexqbank'), $bankpct),
        ];

        $formattedtotals = (object) [
            'banks' => number_format($totalbanks),
            'categories' => number_format((int) $totals['categories']),
            'questions' => number_format($totalq),
            'mcq' => number_format($mcqq),
            'coding' => number_format($codingq),
            'other' => number_format($otherq),
        ];

        return [
            'eyebrow' => get_string('eyebrow', 'local_nexqbank'),
            'title' => get_string('pagetitle', 'local_nexqbank'),
            'subtitle' => get_string('pagesubtitle', 'local_nexqbank'),
            'hasstats' => true,
            'stats' => $stats,
            'search' => $search,
            'searchplaceholder' => get_string('searchplaceholder', 'local_nexqbank'),
            'searchlabel' => get_string('search', 'local_nexqbank'),
            'formaction' => (new \moodle_url('/local/nexqbank/index.php'))->out(false),
            'level' => $level,
            'qtype' => $qtype,
            'filters' => $filters,
            'qtypefilters' => $qtypefilters,
            'banks' => $rows,
            'hasbanks' => !empty($rows),
            'nobanks' => get_string('nobanks', 'local_nexqbank'),
            'summary' => get_string('countsummary', 'local_nexqbank', $formattedtotals),
            'bankwisestats' => get_string('bankwisestats', 'local_nexqbank'),
            'label_level' => get_string('level', 'local_nexqbank'),
            'label_qtype' => get_string('qtypefilter', 'local_nexqbank'),
            'label_name' => get_string('name', 'local_nexqbank'),
            'label_path' => get_string('path', 'local_nexqbank'),
            'label_categories' => get_string('categories', 'local_nexqbank'),
            'label_mcq' => get_string('mcqshort', 'local_nexqbank'),
            'label_coding' => get_string('codingshort', 'local_nexqbank'),
            'label_other' => get_string('otherquestions', 'local_nexqbank'),
            'label_total' => get_string('totalshort', 'local_nexqbank'),
            'label_actions' => get_string('actions', 'local_nexqbank'),
            'label_open' => get_string('open', 'local_nexqbank'),
            'label_empty' => get_string('emptybank', 'local_nexqbank'),
            'label_contextid' => get_string('contextid', 'local_nexqbank'),
        ];
    }
}
