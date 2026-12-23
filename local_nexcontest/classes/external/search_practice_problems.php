<?php
// This file is part of Moodle - http://moodle.org/
/**
 * Search NexPractice problems for contest attach picker.
 *
 * @package   local_nexcontest
 * @copyright 2026 NexAcademy
 * @license   http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

namespace local_nexcontest\external;

defined('MOODLE_INTERNAL') || die();

use core_external\external_api;
use core_external\external_function_parameters;
use core_external\external_multiple_structure;
use core_external\external_single_structure;
use core_external\external_value;
use context_system;
use local_nexcontest\local\problems;

/**
 * Catalog search for managers attaching problems.
 */
class search_practice_problems extends external_api {

    public static function execute_parameters(): external_function_parameters {
        return new external_function_parameters([
            'contestid' => new external_value(PARAM_INT, 'Contest id (0 = create mode)', VALUE_DEFAULT, 0),
            'search' => new external_value(PARAM_TEXT, 'Search', VALUE_DEFAULT, ''),
            'difficulty' => new external_value(PARAM_ALPHANUMEXT, 'Difficulty filter', VALUE_DEFAULT, ''),
            'categoryid' => new external_value(PARAM_INT, 'Question bank category (0=any, -1=uncategorized)', VALUE_DEFAULT, 0),
            'attachedfilter' => new external_value(PARAM_ALPHANUMEXT, 'any|notin|notinany|in', VALUE_DEFAULT, 'notin'),
            'page' => new external_value(PARAM_INT, 'Page', VALUE_DEFAULT, 0),
            'perpage' => new external_value(PARAM_INT, 'Per page', VALUE_DEFAULT, 20),
        ]);
    }

    public static function execute(
        int $contestid = 0,
        string $search = '',
        string $difficulty = '',
        int $categoryid = 0,
        string $attachedfilter = 'notin',
        int $page = 0,
        int $perpage = 20
    ): array {
        global $DB;

        $context = context_system::instance();
        self::validate_context($context);
        require_capability('local/nexcontest:manage', $context);

        $params = self::validate_parameters(self::execute_parameters(), compact(
            'contestid', 'search', 'difficulty', 'categoryid', 'attachedfilter', 'page', 'perpage'
        ));

        if (!problems::learnlogic_available()) {
            return [
                'items' => [],
                'categories' => [],
                'total' => 0,
                'page' => 0,
                'perpage' => (int) $params['perpage'],
            ];
        }

        $page = max(0, (int) $params['page']);
        $perpage = min(50, max(1, (int) $params['perpage']));
        $search = trim((string) $params['search']);
        $difficulty = strtolower(trim((string) $params['difficulty']));
        if ($difficulty === 'very_hard') {
            $difficulty = 'veryhard';
        }
        $categoryid = (int) $params['categoryid'];
        $attachedfilter = strtolower(trim((string) $params['attachedfilter']));
        if (!in_array($attachedfilter, ['any', 'notin', 'notinany', 'in'], true)) {
            $attachedfilter = 'notin';
        }

        $attached = [];
        if ((int) $params['contestid'] > 0) {
            $attached = $DB->get_records_menu(
                'local_nexcontest_problem',
                ['contestid' => (int) $params['contestid']],
                '',
                'problemid, id'
            );
        }

        $sqlparams = [];
        $wheres = ["p.status = 'ready'"];
        $from = '{local_learnlogic_problem} p';

        if ($search !== '') {
            $wheres[] = '(p.name LIKE :q1 OR p.slug LIKE :q2)';
            $like = '%' . $DB->sql_like_escape($search) . '%';
            $sqlparams['q1'] = $like;
            $sqlparams['q2'] = $like;
            if (ctype_digit($search)) {
                $wheres[count($wheres) - 1] = '(p.name LIKE :q1 OR p.slug LIKE :q2 OR p.id = :qid)';
                $sqlparams['qid'] = (int) $search;
            }
        }
        if ($difficulty !== '' && in_array($difficulty, ['easy', 'medium', 'hard', 'veryhard'], true)) {
            $wheres[] = 'p.difficulty = :diff';
            $sqlparams['diff'] = $difficulty;
        }

        if ($categoryid > 0) {
            $catwhere = self::category_exists_sql('p.sourcequestionid', 'catid');
            if ($catwhere !== null) {
                $wheres[] = $catwhere;
                $sqlparams['catid'] = $categoryid;
            }
        } else if ($categoryid === -1) {
            $wheres[] = '(p.sourcequestionid IS NULL OR p.sourcequestionid = 0)';
        }

        if ($attachedfilter === 'notinany') {
            // Problems that are not attached to any contest at all.
            $wheres[] = 'NOT EXISTS (
                SELECT 1
                  FROM {local_nexcontest_problem} cp
                 WHERE cp.problemid = p.id
            )';
        } else if ((int) $params['contestid'] > 0) {
            if ($attachedfilter === 'notin' && $attached) {
                list($insql, $inparams) = $DB->get_in_or_equal(array_keys($attached), SQL_PARAMS_NAMED, 'ex', false);
                $wheres[] = "p.id {$insql}";
                $sqlparams = array_merge($sqlparams, $inparams);
            } else if ($attachedfilter === 'in') {
                if (!$attached) {
                    return [
                        'items' => [],
                        'categories' => self::list_source_categories(),
                        'total' => 0,
                        'page' => $page,
                        'perpage' => $perpage,
                    ];
                }
                list($insql, $inparams) = $DB->get_in_or_equal(array_keys($attached), SQL_PARAMS_NAMED, 'inc');
                $wheres[] = "p.id {$insql}";
                $sqlparams = array_merge($sqlparams, $inparams);
            }
        } else if ($attachedfilter === 'in') {
            return [
                'items' => [],
                'categories' => self::list_source_categories(),
                'total' => 0,
                'page' => $page,
                'perpage' => $perpage,
            ];
        }

        $where = implode(' AND ', $wheres);

        $total = (int) $DB->count_records_sql(
            "SELECT COUNT(1) FROM {$from} WHERE {$where}",
            $sqlparams
        );
        $rows = $DB->get_records_sql(
            "SELECT p.id, p.name, p.slug, p.difficulty, p.sourcequestionid
               FROM {$from}
              WHERE {$where}
           ORDER BY p.name ASC, p.id ASC",
            $sqlparams,
            $page * $perpage,
            $perpage
        );

        $sourceqids = [];
        foreach ($rows as $row) {
            $sqid = (int) ($row->sourcequestionid ?? 0);
            if ($sqid > 0) {
                $sourceqids[] = $sqid;
            }
        }
        $categorymap = [];
        if ($sourceqids && class_exists('\local_learnlogic\local\importer')) {
            $categorymap = \local_learnlogic\local\importer::categories_for_question_ids($sourceqids);
        }

        $items = [];
        foreach ($rows as $row) {
            $diff = (string) ($row->difficulty ?? 'medium');
            $pid = (int) $row->id;
            $sqid = (int) ($row->sourcequestionid ?? 0);
            $cat = ($sqid > 0 && isset($categorymap[$sqid])) ? $categorymap[$sqid] : null;
            $items[] = [
                'id' => $pid,
                'name' => (string) $row->name,
                'slug' => (string) ($row->slug ?? ''),
                'difficulty' => $diff,
                'points' => problems::points_for_difficulty($diff),
                'attached' => isset($attached[$pid]),
                'categoryid' => $cat ? (int) $cat['id'] : 0,
                'category' => $cat ? (string) $cat['name'] : '',
            ];
        }

        return [
            'items' => $items,
            'categories' => self::list_source_categories(),
            'total' => $total,
            'page' => $page,
            'perpage' => $perpage,
        ];
    }

    /**
     * EXISTS subquery linking a source question id column to a category.
     *
     * @param string $questionidsql e.g. p.sourcequestionid
     * @param string $paramname named param for category id
     * @return string|null
     */
    protected static function category_exists_sql(string $questionidsql, string $paramname): ?string {
        global $DB;
        if ($DB->get_manager()->table_exists('question_versions')
                && $DB->get_manager()->table_exists('question_bank_entries')) {
            return "EXISTS (
                SELECT 1
                  FROM {question_versions} qv
                  JOIN {question_bank_entries} qbe ON qbe.id = qv.questionbankentryid
                 WHERE qv.questionid = {$questionidsql}
                   AND qbe.questioncategoryid = :{$paramname}
            )";
        }
        if ($DB->get_manager()->field_exists('question', 'category')) {
            return "EXISTS (
                SELECT 1
                  FROM {question} q
                 WHERE q.id = {$questionidsql}
                   AND q.category = :{$paramname}
            )";
        }
        return null;
    }

    /**
     * JOIN clause from practice problem → question category (or null if unavailable).
     *
     * @return string|null
     */
    protected static function category_join_sql(): ?string {
        global $DB;
        if ($DB->get_manager()->table_exists('question_versions')
                && $DB->get_manager()->table_exists('question_bank_entries')) {
            return "JOIN {question_versions} qv ON qv.questionid = p.sourcequestionid
                    JOIN {question_bank_entries} qbe ON qbe.id = qv.questionbankentryid
                    JOIN {question_categories} qc ON qc.id = qbe.questioncategoryid";
        }
        if ($DB->get_manager()->field_exists('question', 'category')) {
            return "JOIN {question} q ON q.id = p.sourcequestionid
                    JOIN {question_categories} qc ON qc.id = q.category";
        }
        return null;
    }

    /**
     * Distinct question-bank categories used by ready linked practice problems.
     *
     * @return array<int, array{id:int, name:string}>
     */
    protected static function list_source_categories(): array {
        global $DB;

        $join = self::category_join_sql();
        if ($join === null) {
            return [];
        }
        try {
            $rows = $DB->get_records_sql(
                "SELECT DISTINCT qc.id, qc.name
                   FROM {local_learnlogic_problem} p
                   {$join}
                  WHERE p.status = 'ready'
                    AND p.sourcequestionid IS NOT NULL
                    AND p.sourcequestionid > 0
               ORDER BY qc.name ASC"
            );
        } catch (\Throwable $e) {
            return [];
        }
        $out = [];
        foreach ($rows as $row) {
            $out[] = [
                'id' => (int) $row->id,
                'name' => format_string((string) $row->name),
            ];
        }
        return $out;
    }

    public static function execute_returns(): external_single_structure {
        return new external_single_structure([
            'items' => new external_multiple_structure(new external_single_structure([
                'id' => new external_value(PARAM_INT, 'practice problem id'),
                'name' => new external_value(PARAM_TEXT, 'name'),
                'slug' => new external_value(PARAM_TEXT, 'slug'),
                'difficulty' => new external_value(PARAM_ALPHANUMEXT, 'difficulty'),
                'points' => new external_value(PARAM_INT, 'contest points'),
                'attached' => new external_value(PARAM_BOOL, 'already on this contest'),
                'categoryid' => new external_value(PARAM_INT, 'question bank category id'),
                'category' => new external_value(PARAM_TEXT, 'question bank category name'),
            ])),
            'categories' => new external_multiple_structure(new external_single_structure([
                'id' => new external_value(PARAM_INT, 'category id'),
                'name' => new external_value(PARAM_TEXT, 'category name'),
            ])),
            'total' => new external_value(PARAM_INT, 'total'),
            'page' => new external_value(PARAM_INT, 'page'),
            'perpage' => new external_value(PARAM_INT, 'perpage'),
        ]);
    }
}
