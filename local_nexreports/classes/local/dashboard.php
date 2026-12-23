<?php
// This file is part of Moodle - http://moodle.org/
/**
 * Fresh full-width dashboard snapshot for NexReports overview.
 *
 * @package    local_nexreports
 * @copyright  2026 Nex Academy
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

namespace local_nexreports\local;

defined('MOODLE_INTERNAL') || die();

/**
 * Scope-aware overview payload (college / department / site).
 */
class dashboard {

    /**
     * Primary heading: college institution, or Moodle site name for super admins.
     *
     * @param int|null $userid
     * @return string
     */
    public static function scope_title(?int $userid = null): string {
        global $SITE;

        if (is_siteadmin($userid)) {
            $name = trim((string) ($SITE->fullname ?? ''));
            return $name !== '' ? $name : get_string('pluginname', 'local_nexreports');
        }

        $institution = access::scoped_institution($userid);
        if ($institution) {
            $departments = access::scoped_departments($userid);
            if ($departments) {
                return $institution . ' · ' . implode(', ', $departments);
            }
            return $institution;
        }

        return get_string('pluginname', 'local_nexreports');
    }

    /**
     * Short role line under the title.
     *
     * @param int|null $userid
     * @return string
     */
    public static function scope_subtitle(?int $userid = null): string {
        if (is_siteadmin($userid)) {
            return get_string('scope_siteadmin', 'local_nexreports');
        }
        if (access::is_department_admin($userid)) {
            return get_string('scope_deptadmin', 'local_nexreports');
        }
        if (access::is_institution_admin($userid)) {
            return get_string('scope_collegeadmin', 'local_nexreports');
        }
        return get_string('overviewsub', 'local_nexreports');
    }

    /**
     * Mustache + AJAX context for the overview page chrome.
     *
     * @return array
     */
    public static function page_context(): array {
        return [
            'scopetitle' => self::scope_title(),
            'scopesubtitle' => self::scope_subtitle(),
            'issiteadmin' => is_siteadmin(),
            'isscoped' => access::is_scoped(),
            'iscollegeadmin' => access::is_institution_admin(),
            'isdeptadmin' => access::is_department_admin(),
        ];
    }

    /**
     * Overview snapshot for the given period.
     *
     * @param int $days 7|30
     * @return array
     */
    public static function snapshot(int $days = 7): array {
        $days = $days === 30 ? 30 : 7;
        try {
            $summary = overview::summary($days);
        } catch (\Throwable $e) {
            debugging('nexreports dashboard summary: ' . $e->getMessage(), DEBUG_DEVELOPER);
            $summary = [
                'kpis' => [],
                'overview' => [
                    'labels' => [],
                    'active' => [],
                    'enrolments' => [],
                    'completions' => [],
                    'averageactive' => 0,
                    'totalactive' => 0,
                ],
                'popularcourses' => [],
                'realtimeusers' => [],
            ];
        }

        $kpis = self::inventory_kpis();

        $overview = $summary['overview'] ?? [];
        $timespent = [
            'available' => false,
            'labels' => [],
            'values' => [],
            'average' => 0,
            'total' => 0,
            'change' => 0.0,
            'selecteduserid' => 0,
            'selectedusername' => '',
        ];
        try {
            $timespent = overview::timespent_site($days, 0);
        } catch (\Throwable $e) {
            debugging('nexreports dashboard timespent: ' . $e->getMessage(), DEBUG_DEVELOPER);
        }

        return [
            'period' => $days,
            'generated' => time(),
            'scopetitle' => self::scope_title(),
            'scopesubtitle' => self::scope_subtitle(),
            'issiteadmin' => is_siteadmin(),
            'isscoped' => access::is_scoped(),
            'kpis' => $kpis,
            'activity' => [
                'labels' => $overview['labels'] ?? [],
                'active' => $overview['active'] ?? [],
                'enrolments' => $overview['enrolments'] ?? [],
                'completions' => $overview['completions'] ?? [],
                'averageactive' => (int) ($overview['averageactive'] ?? 0),
                'totalactive' => (int) ($overview['totalactive'] ?? 0),
                'totalenrolments' => (int) ($overview['totalenrolments'] ?? 0),
                'totalcompletions' => (int) ($overview['totalcompletions'] ?? 0),
                'activechange' => (float) ($overview['activechange'] ?? 0),
            ],
            'timespent' => [
                'available' => !empty($timespent['available']),
                'labels' => $timespent['labels'] ?? [],
                'values' => $timespent['values'] ?? [],
                'average' => (int) ($timespent['average'] ?? 0),
                'total' => (int) ($timespent['total'] ?? 0),
                'change' => (float) ($timespent['change'] ?? 0),
                'selecteduserid' => (int) ($timespent['selecteduserid'] ?? 0),
                'selectedusername' => (string) ($timespent['selectedusername'] ?? ''),
            ],
            'popularcourses' => array_slice($summary['popularcourses'] ?? [], 0, 8),
            'realtimeusers' => array_slice($summary['realtimeusers'] ?? [], 0, 10),
            'products' => $kpis,
        ];
    }

    /**
     * Static inventory tiles for the overview hero row.
     *
     * Colleges / students / courses respect admin scope.
     * Coding questions, MCQs, and Data Science missions are content-catalog totals
     * (scoped to visible courses where that applies).
     *
     * @return array
     */
    private static function inventory_kpis(): array {
        $head = ['totalstudents' => 0, 'institutions' => []];
        try {
            $head = overview::learner_headcount();
        } catch (\Throwable $e) {
            debugging('nexreports inventory headcount: ' . $e->getMessage(), DEBUG_DEVELOPER);
        }

        $unspecified = get_string('notset', 'local_nexreports');
        $colleges = 0;
        foreach ($head['institutions'] ?? [] as $inst) {
            $name = trim((string) ($inst['name'] ?? ''));
            if ($name !== '' && $name !== $unspecified) {
                $colleges++;
            }
        }

        $courseids = self::visible_course_ids();

        return [
            self::static_kpi(
                'colleges',
                get_string('kpi_colleges', 'local_nexreports'),
                $colleges,
                'amber',
                get_string('kpi_colleges_help', 'local_nexreports')
            ),
            self::static_kpi(
                'totalstudents',
                get_string('kpi_students', 'local_nexreports'),
                (int) ($head['totalstudents'] ?? 0),
                'blue',
                get_string('kpi_students_help', 'local_nexreports')
            ),
            self::static_kpi(
                'courses',
                get_string('kpi_courses', 'local_nexreports'),
                count($courseids),
                'green',
                get_string('kpi_courses_help', 'local_nexreports')
            ),
            self::static_kpi(
                'codingquestions',
                get_string('kpi_codingquestions', 'local_nexreports'),
                self::count_coding_questions(),
                'indigo',
                get_string('kpi_codingquestions_help', 'local_nexreports')
            ),
            self::static_kpi(
                'mcqs',
                get_string('kpi_mcqs', 'local_nexreports'),
                self::count_mcqs(),
                'rose',
                get_string('kpi_mcqs_help', 'local_nexreports')
            ),
            self::static_kpi(
                'dsmissions',
                get_string('kpi_dsmissions', 'local_nexreports'),
                self::count_ds_missions(),
                'teal',
                get_string('kpi_dsmissions_help', 'local_nexreports')
            ),
        ];
    }

    /**
     * Course ids the viewer may count content against.
     *
     * @return int[]
     */
    private static function visible_course_ids(): array {
        try {
            $courses = filters::courses(2000);
        } catch (\Throwable $e) {
            debugging('nexreports inventory courses: ' . $e->getMessage(), DEBUG_DEVELOPER);
            return [];
        }
        $ids = [];
        foreach ($courses as $course) {
            $id = (int) ($course['id'] ?? 0);
            if ($id > 1) {
                $ids[] = $id;
            }
        }
        return $ids;
    }

    /**
     * Distinct CodeRunner questions across all Moodle question banks.
     *
     * @return int
     */
    private static function count_coding_questions(): int {
        return self::count_questionbank_qtypes(['coderunner']);
    }

    /**
     * Distinct Multiple choice + True/False questions across all Moodle question banks.
     *
     * @return int
     */
    private static function count_mcqs(): int {
        return self::count_questionbank_qtypes(['multichoice', 'truefalse']);
    }

    /**
     * Count distinct question-bank entries whose latest/any version matches the qtypes.
     *
     * @param string[] $qtypes
     * @return int
     */
    private static function count_questionbank_qtypes(array $qtypes): int {
        global $DB;

        $qtypes = array_values(array_filter(array_map('strval', $qtypes)));
        if (!$qtypes) {
            return 0;
        }

        $dbman = $DB->get_manager();
        if (!$dbman->table_exists('question')) {
            return 0;
        }

        try {
            [$typein, $typeparams] = $DB->get_in_or_equal($qtypes, SQL_PARAMS_NAMED, 'qt');

            // Moodle 4+ question bank: one entry per question, versions underneath.
            if ($dbman->table_exists('question_bank_entries')
                    && $dbman->table_exists('question_versions')) {
                $statussql = '';
                $statusparams = [];
                // Prefer ready versions when the column exists.
                if ($dbman->field_exists('question_versions', 'status')) {
                    $statussql = ' AND qv.status = :qvstatus';
                    $statusparams['qvstatus'] = 'ready';
                }
                $sql = "SELECT COUNT(DISTINCT qbe.id)
                          FROM {question_bank_entries} qbe
                          JOIN {question_versions} qv ON qv.questionbankentryid = qbe.id
                          JOIN {question} q ON q.id = qv.questionid
                         WHERE q.qtype $typein
                               $statussql";
                $count = (int) $DB->count_records_sql($sql, $typeparams + $statusparams);
                if ($count > 0) {
                    return $count;
                }
                // Fallback without status filter (some sites keep drafts as the only copy).
                if ($statussql !== '') {
                    $sql = "SELECT COUNT(DISTINCT qbe.id)
                              FROM {question_bank_entries} qbe
                              JOIN {question_versions} qv ON qv.questionbankentryid = qbe.id
                              JOIN {question} q ON q.id = qv.questionid
                             WHERE q.qtype $typein";
                    return (int) $DB->count_records_sql($sql, $typeparams);
                }
                return $count;
            }

            // Legacy: top-level questions only (exclude subquestions).
            return (int) $DB->count_records_select(
                'question',
                "qtype $typein AND parent = 0",
                $typeparams
            );
        } catch (\Throwable $e) {
            debugging('nexreports inventory questionbank: ' . $e->getMessage(), DEBUG_DEVELOPER);
            return 0;
        }
    }

    /**
     * Ready / published NexCodeLab (Data Science) missions.
     *
     * @return int
     */
    private static function count_ds_missions(): int {
        global $DB;

        if (!$DB->get_manager()->table_exists('local_nexcodelab_mission')) {
            return 0;
        }

        try {
            [$readyin, $readyparams] = $DB->get_in_or_equal(['ready', 'published'], SQL_PARAMS_NAMED, 'st');
            return (int) $DB->count_records_select(
                'local_nexcodelab_mission',
                "status {$readyin}",
                $readyparams
            );
        } catch (\Throwable $e) {
            debugging('nexreports inventory missions: ' . $e->getMessage(), DEBUG_DEVELOPER);
            return 0;
        }
    }

    /**
     * @param string $key
     * @param string $label
     * @param int $value
     * @param string $tone
     * @param string $hint
     * @return array
     */
    private static function static_kpi(string $key, string $label, int $value, string $tone, string $hint = ''): array {
        return [
            'key' => $key,
            'label' => $label,
            'value' => $value,
            'previous' => 0,
            'change' => 0.0,
            'tone' => $tone,
            'static' => true,
            'hint' => $hint,
        ];
    }
}
