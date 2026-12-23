<?php
// This file is part of Moodle - http://moodle.org/
/**
 * Per-student projections: timed quizzes, course practice, portfolio analysis.
 *
 * @package    local_nexreports
 * @copyright  2026 Nex Academy
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

namespace local_nexreports\local;

defined('MOODLE_INTERNAL') || die();

/**
 * One-learner report with timed-quiz %, course practice mix, and portfolio graphs.
 */
class student_projections_report {

    /**
     * All learner ids matching college / year of passing / department filters.
     * Year of passing is required; college and department narrow the set when set.
     *
     * @param string $year
     * @param string $department
     * @param string $institution
     * @return int[]
     */
    public static function matching_learner_ids(
        string $year = '',
        string $department = '',
        string $institution = ''
    ): array {
        global $DB;

        $scope = access::apply_scope_filters($institution, $department);
        $institution = $scope['institution'];
        $department = $scope['department'];
        $year = trim($year);
        if ($year === '') {
            return [];
        }

        $profileids = profile_filters::userids(0, $year, $department, $institution);
        if ($profileids === null) {
            return [];
        }
        $profileids = access::filter_userids($profileids);
        if (!$profileids) {
            return [];
        }

        [$insql, $params] = $DB->get_in_or_equal($profileids, SQL_PARAMS_NAMED, 'mpl');
        $records = $DB->get_records_select(
            'user',
            "id $insql AND deleted = 0 AND id > 1",
            $params,
            'lastname ASC, firstname ASC',
            'id'
        );
        return array_map('intval', array_keys($records ?: []));
    }

    /**
     * Build report payload for AJAX / export.
     *
     * @param int $userid
     * @param string $year
     * @param string $department
     * @param string $learnersearch
     * @param bool $metaonly
     * @param string $institution
     * @return array
     */
    public static function report(
        int $userid = 0,
        string $year = '',
        string $department = '',
        string $learnersearch = '',
        bool $metaonly = false,
        string $institution = ''
    ): array {
        global $DB;

        $learnersearch = trim($learnersearch);
        $filterbase = students_report::course_progress(
            0,
            '',
            $year,
            $department,
            $learnersearch,
            true,
            $institution
        );

        $year = (string) ($filterbase['selectedyear'] ?? $year);
        $department = (string) ($filterbase['selecteddepartment'] ?? $department);
        $institution = (string) ($filterbase['selectedinstitution'] ?? $institution);
        $learners = $filterbase['learners'] ?? [];

        if ($userid <= 0 && $learners && !$metaonly) {
            $userid = (int) $learners[0]['id'];
        }

        $empty = [
            'generated' => time(),
            'learners' => $learners,
            'years' => $filterbase['years'] ?? [],
            'departments' => $filterbase['departments'] ?? [],
            'colleges' => $filterbase['colleges'] ?? [],
            'selecteduserid' => 0,
            'selectedyear' => $year,
            'selecteddepartment' => $department,
            'selectedinstitution' => $institution,
            'showcollege' => (int) ($filterbase['showcollege'] ?? 1),
            'showdepartment' => (int) ($filterbase['showdepartment'] ?? 1),
            'learnersearch' => $learnersearch,
            'learner' => self::empty_learner(),
            'timedquizzes' => [],
            'timedquizchart' => ['labels' => [], 'values' => [], 'names' => []],
            'courses' => [],
            'coursetotals' => self::empty_course_totals(),
            'portfolio' => self::empty_portfolio(),
        ];

        if ($metaonly || $userid <= 0) {
            if ($metaonly) {
                $empty['selecteduserid'] = $userid;
            }
            return $empty;
        }

        access::require_user_in_scope($userid);
        $user = $DB->get_record('user', ['id' => $userid, 'deleted' => 0], '*', IGNORE_MISSING);
        if (!$user) {
            return $empty;
        }

        $displayname = fullname($user);
        $found = false;
        foreach ($learners as $opt) {
            if ((int) $opt['id'] === $userid) {
                $found = true;
                break;
            }
        }
        if (!$found) {
            array_unshift($learners, ['id' => (string) $userid, 'name' => $displayname]);
        }

        $allcourseids = self::enrolled_course_ids($userid);
        $assessmentcatids = self::assessment_category_ids();
        $learningcourseids = [];
        foreach ($allcourseids as $cid) {
            if (!self::is_assessment_category_course($cid, $assessmentcatids)) {
                $learningcourseids[] = $cid;
            }
        }

        $timedquizzes = self::timed_quiz_scores($userid, $allcourseids);
        $timedchart = [
            'labels' => array_map(static fn($r) => (string) $r['shortname'], $timedquizzes),
            'values' => array_map(static fn($r) => (float) $r['percent'], $timedquizzes),
            'names' => array_map(static fn($r) => (string) $r['name'], $timedquizzes),
        ];

        $courses = [];
        $totals = self::empty_course_totals();
        foreach ($learningcourseids as $cid) {
            $row = self::course_practice_row($userid, $cid);
            if (!$row) {
                continue;
            }
            $courses[] = $row;
            $totals['practicetests'] += (int) $row['practicetests'];
            $totals['practicecompleted'] += (int) $row['practicecompleted'];
            $totals['codingsolved'] += (int) $row['codingsolved'];
            $totals['codingtotal'] += (int) $row['codingtotal'];
            $totals['mcqattended'] += (int) $row['mcqattended'];
            $totals['mcqtotal'] += (int) $row['mcqtotal'];
        }
        usort($courses, static function (array $a, array $b): int {
            return strcasecmp($a['coursename'], $b['coursename']);
        });
        $totals['coursecount'] = count($courses);

        $portfolio = self::portfolio_analysis($userid);

        return [
            'generated' => time(),
            'learners' => $learners,
            'years' => $filterbase['years'] ?? [],
            'departments' => $filterbase['departments'] ?? [],
            'colleges' => $filterbase['colleges'] ?? [],
            'selecteduserid' => $userid,
            'selectedyear' => $year,
            'selecteddepartment' => $department,
            'selectedinstitution' => $institution,
            'showcollege' => (int) ($filterbase['showcollege'] ?? 1),
            'showdepartment' => (int) ($filterbase['showdepartment'] ?? 1),
            'learnersearch' => $learnersearch,
            'learner' => [
                'userid' => $userid,
                'fullname' => $displayname,
                'firstname' => (string) ($user->firstname ?? ''),
                'lastname' => (string) ($user->lastname ?? ''),
                'username' => (string) ($user->username ?? ''),
                'email' => (string) ($user->email ?? ''),
                'institution' => trim((string) ($user->institution ?? '')),
                'department' => trim((string) ($user->department ?? '')),
                'yearofpassing' => overview::normalize_year_of_passing_public(
                    (string) ($user->idnumber ?? ''),
                    '—'
                ),
                'url' => (new \moodle_url('/user/profile.php', ['id' => $userid]))->out(false),
                'portfolioUrl' => (get_config('local_nexportfolio', 'version') !== false)
                    ? (new \moodle_url('/local/nexportfolio/index.php', ['userid' => $userid]))->out(false)
                    : '',
            ],
            'timedquizzes' => $timedquizzes,
            'timedquizchart' => $timedchart,
            'courses' => $courses,
            'coursetotals' => $totals,
            'portfolio' => $portfolio,
        ];
    }

    /**
     * @return array
     */
    private static function empty_learner(): array {
        return [
            'userid' => 0,
            'fullname' => '',
            'firstname' => '',
            'lastname' => '',
            'username' => '',
            'email' => '',
            'institution' => '',
            'department' => '',
            'yearofpassing' => '',
            'url' => '',
            'portfolioUrl' => '',
        ];
    }

    /**
     * @return array
     */
    private static function empty_course_totals(): array {
        return [
            'coursecount' => 0,
            'practicetests' => 0,
            'practicecompleted' => 0,
            'codingsolved' => 0,
            'codingtotal' => 0,
            'mcqattended' => 0,
            'mcqtotal' => 0,
        ];
    }

    /**
     * @return array
     */
    private static function empty_portfolio(): array {
        return [
            'available' => 0,
            'leetcode' => self::empty_platform('leetcode', 'LeetCode'),
            'codechef' => self::empty_platform('codechef', 'CodeChef'),
            'github' => [
                'connected' => 0,
                'login' => '',
                'profileurl' => '',
                'avatarurl' => '',
                'publicrepos' => 0,
                'contributionsyear' => 0,
                'starsreceived' => 0,
                'followers' => 0,
                'projectcount' => 0,
                'projects' => [],
            ],
        ];
    }

    /**
     * @param string $key
     * @param string $label
     * @return array
     */
    private static function empty_platform(string $key, string $label): array {
        return [
            'platform' => $key,
            'label' => $label,
            'connected' => 0,
            'handle' => '',
            'rating' => 0,
            'bestrating' => 0,
            'contests' => 0,
            'solved' => 0,
            'easy' => 0,
            'medium' => 0,
            'hard' => 0,
            'chart' => ['labels' => [], 'values' => [], 'names' => []],
        ];
    }

    /**
     * Course category ids that hold NexAssessment / Assessments courses.
     *
     * @return int[]
     */
    private static function assessment_category_ids(): array {
        global $DB;

        $ids = [];
        $configured = (int) get_config('local_nexassessment', 'categoryid');
        if ($configured > 0) {
            $ids[$configured] = true;
        }

        // Named "Assessments" categories (case-insensitive).
        try {
            $like = $DB->sql_like('name', ':aname', false, false);
            foreach ($DB->get_records_select('course_categories', $like, ['aname' => 'Assessments'], '', 'id') as $row) {
                $ids[(int) $row->id] = true;
            }
        } catch (\Throwable $e) {
            // Ignore.
        }

        // Include children of configured assessment categories.
        if ($ids && $DB->get_manager()->field_exists('course_categories', 'path')) {
            foreach (array_keys($ids) as $catid) {
                $path = $DB->get_field('course_categories', 'path', ['id' => $catid]);
                if (!$path) {
                    continue;
                }
                $children = $DB->get_records_select(
                    'course_categories',
                    $DB->sql_like('path', ':p', false, false),
                    ['p' => $path . '/%'],
                    '',
                    'id'
                );
                foreach ($children as $child) {
                    $ids[(int) $child->id] = true;
                }
            }
        }

        return array_map('intval', array_keys($ids));
    }

    /**
     * @param int $courseid
     * @param int[] $assessmentcatids
     * @return bool
     */
    private static function is_assessment_category_course(int $courseid, array $assessmentcatids): bool {
        global $DB;

        $course = $DB->get_record('course', ['id' => $courseid], 'id, category, idnumber, shortname', IGNORE_MISSING);
        if (!$course) {
            return true;
        }
        if ((string) ($course->idnumber ?? '') === 'nexassessment'
                || strtoupper((string) ($course->shortname ?? '')) === 'NEXASSESS') {
            return true;
        }
        return in_array((int) $course->category, $assessmentcatids, true);
    }

    /**
     * @param int $userid
     * @return int[]
     */
    private static function enrolled_course_ids(int $userid): array {
        global $DB;

        $visible = [];
        foreach (filters::courses(500) as $course) {
            $visible[(int) $course['id']] = true;
        }
        if (!$visible) {
            return [];
        }
        [$insql, $params] = $DB->get_in_or_equal(array_keys($visible), SQL_PARAMS_NAMED, 'ec');
        $params['userid'] = $userid;
        $sql = "SELECT DISTINCT e.courseid
                  FROM {user_enrolments} ue
                  JOIN {enrol} e ON e.id = ue.enrolid
                 WHERE ue.userid = :userid
                   AND ue.status = 0
                   AND e.courseid $insql
                   AND e.courseid > 1";
        return array_map('intval', array_keys($DB->get_records_sql($sql, $params)));
    }

    /**
     * Timed Assessment quizzes (open + close both set) as % of 100.
     *
     * @param int $userid
     * @param int[] $courseids
     * @return array
     */
    private static function timed_quiz_scores(int $userid, array $courseids): array {
        global $DB;

        if (!$courseids || !$DB->get_manager()->table_exists('quiz')) {
            return [];
        }

        [$cinsql, $cparams] = $DB->get_in_or_equal($courseids, SQL_PARAMS_NAMED, 'tc');
        $sql = "SELECT q.id AS quizid, q.name, q.grade, q.sumgrades, q.timeopen, q.timeclose,
                       q.course AS courseid, c.fullname AS coursename, c.shortname AS courseshort,
                       cm.id AS cmid
                  FROM {quiz} q
                  JOIN {course} c ON c.id = q.course
                  JOIN {modules} m ON m.name = 'quiz'
                  JOIN {course_modules} cm ON cm.instance = q.id AND cm.module = m.id AND cm.course = q.course
                 WHERE q.course $cinsql
                   AND COALESCE(q.timeopen, 0) > 0
                   AND COALESCE(q.timeclose, 0) > 0
                   AND cm.deletioninprogress = 0
              ORDER BY q.timeclose ASC, q.name ASC";
        $quizzes = $DB->get_records_sql($sql, $cparams);
        if (!$quizzes) {
            return [];
        }

        $out = [];
        foreach ($quizzes as $quiz) {
            $quizid = (int) $quiz->quizid;
            $grademax = (float) ($quiz->grade ?? 0);
            $sumgrades = (float) ($quiz->sumgrades ?? 0);

            $attempt = $DB->get_record_sql(
                "SELECT id, sumgrades, timefinish, state
                   FROM {quiz_attempts}
                  WHERE quiz = :quizid
                    AND userid = :userid
                    AND preview = 0
                    AND state = 'finished'
               ORDER BY sumgrades DESC, attempt DESC",
                ['quizid' => $quizid, 'userid' => $userid],
                IGNORE_MULTIPLE
            );

            $raw = null;
            $percent = null;
            $attempted = 0;
            if ($attempt && $sumgrades > 0 && $grademax > 0) {
                $raw = round(((float) $attempt->sumgrades / $sumgrades) * $grademax, 2);
                $percent = round(($raw / $grademax) * 100, 1);
                $attempted = 1;
            }

            if ($attempted < 1) {
                continue;
            }

            $name = format_string((string) $quiz->name);
            $index = count($out) + 1;
            $short = get_string('assessmentn', 'local_nexreports', $index);

            $out[] = [
                'quizid' => $quizid,
                'cmid' => (int) $quiz->cmid,
                'name' => $name,
                'shortname' => $short,
                'assessmentlabel' => $short,
                'coursename' => format_string((string) $quiz->coursename),
                'courseid' => (int) $quiz->courseid,
                'grade' => $raw !== null ? $raw : 0.0,
                'grademax' => $grademax,
                'percent' => $percent !== null ? $percent : 0.0,
                'timeclose' => (int) $quiz->timeclose,
                'timecloselabel' => userdate((int) $quiz->timeclose, get_string('strftimedate', 'langconfig')),
                'quizurl' => (new \moodle_url('/mod/quiz/view.php', ['id' => (int) $quiz->cmid]))->out(false),
            ];
        }

        return $out;
    }

    /**
     * Practice-test / coding / MCQ breakdown for one learning course.
     *
     * @param int $userid
     * @param int $courseid
     * @return array|null
     */
    private static function course_practice_row(int $userid, int $courseid): ?array {
        global $DB;

        $course = $DB->get_record('course', ['id' => $courseid], 'id, fullname, shortname', IGNORE_MISSING);
        if (!$course) {
            return null;
        }

        $practice = self::practice_quiz_stats($userid, $courseid);
        $coding = courses_report::coding_stats_for_learners($courseid, [$userid]);
        $mcq = self::mcq_stats($userid, $courseid);

        return [
            'courseid' => $courseid,
            'coursename' => format_string((string) $course->fullname),
            'courseshort' => format_string((string) $course->shortname),
            'courseurl' => (new \moodle_url('/course/view.php', ['id' => $courseid]))->out(false),
            'practicetests' => (int) $practice['total'],
            'practicecompleted' => (int) $practice['completed'],
            'codingsolved' => (int) ($coding['byuser'][$userid] ?? 0),
            'codingtotal' => (int) ($coding['total'] ?? 0),
            'mcqattended' => (int) $mcq['attended'],
            'mcqtotal' => (int) $mcq['total'],
        ];
    }

    /**
     * Practice Test quizzes = quizzes without both open+close dates.
     *
     * @param int $userid
     * @param int $courseid
     * @return array{total:int,completed:int}
     */
    private static function practice_quiz_stats(int $userid, int $courseid): array {
        global $DB;

        if (!$DB->get_manager()->table_exists('quiz')) {
            return ['total' => 0, 'completed' => 0];
        }

        $notassessment = " AND (COALESCE(q.timeopen, 0) = 0 OR COALESCE(q.timeclose, 0) = 0)";
        $total = (int) $DB->count_records_sql(
            "SELECT COUNT(1)
               FROM {quiz} q
               JOIN {modules} m ON m.name = 'quiz'
               JOIN {course_modules} cm ON cm.instance = q.id AND cm.module = m.id AND cm.course = q.course
              WHERE q.course = :courseid
                AND cm.deletioninprogress = 0
                $notassessment",
            ['courseid' => $courseid]
        );

        $completed = 0;
        if ($total > 0) {
            $completed = (int) $DB->count_records_sql(
                "SELECT COUNT(DISTINCT q.id)
                   FROM {quiz} q
                   JOIN {modules} m ON m.name = 'quiz'
                   JOIN {course_modules} cm ON cm.instance = q.id AND cm.module = m.id AND cm.course = q.course
                   JOIN {quiz_attempts} qa ON qa.quiz = q.id
                  WHERE q.course = :courseid
                    AND cm.deletioninprogress = 0
                    AND qa.userid = :userid
                    AND qa.preview = 0
                    AND qa.state = 'finished'
                    $notassessment",
                ['courseid' => $courseid, 'userid' => $userid]
            );
        }

        return ['total' => $total, 'completed' => $completed];
    }

    /**
     * Non-CodeRunner question slots in Practice Test quizzes.
     *
     * @param int $userid
     * @param int $courseid
     * @return array{total:int,attended:int}
     */
    private static function mcq_stats(int $userid, int $courseid): array {
        global $DB;

        $dbman = $DB->get_manager();
        if (!$dbman->table_exists('quiz')
                || !$dbman->table_exists('quiz_slots')
                || !$dbman->table_exists('question_attempts')) {
            return ['total' => 0, 'attended' => 0];
        }

        $notassessment = " AND (COALESCE(quiz.timeopen, 0) = 0 OR COALESCE(quiz.timeclose, 0) = 0)";
        $total = 0;
        $attended = 0;

        // Prefer bank references (Moodle 4+).
        if ($dbman->table_exists('question_references')
                && $dbman->table_exists('question_versions')
                && $dbman->table_exists('question')) {
            try {
                $total = (int) $DB->count_records_sql(
                    "SELECT COUNT(DISTINCT qs.id)
                       FROM {quiz} quiz
                       JOIN {quiz_slots} qs ON qs.quizid = quiz.id
                       JOIN {question_references} qr ON qr.itemid = qs.id
                            AND qr.component = :component
                            AND qr.questionarea = :qarea
                      WHERE quiz.course = :courseid
                        $notassessment
                        AND EXISTS (
                             SELECT 1
                               FROM {question_versions} qv
                               JOIN {question} q ON q.id = qv.questionid
                              WHERE qv.questionbankentryid = qr.questionbankentryid
                                AND q.qtype <> :coderunner
                                AND q.qtype <> :desc
                                AND q.qtype <> :info
                        )",
                    [
                        'component' => 'mod_quiz',
                        'qarea' => 'slot',
                        'courseid' => $courseid,
                        'coderunner' => 'coderunner',
                        'desc' => 'description',
                        'info' => 'description',
                    ]
                );
            } catch (\Throwable $e) {
                $total = 0;
            }
        }

        $slotkey = $DB->sql_concat('quiza.quiz', "'_'", 'qa.slot');
        try {
            $attended = (int) $DB->count_records_sql(
                "SELECT COUNT(DISTINCT $slotkey)
                   FROM {quiz_attempts} quiza
                   JOIN {quiz} quiz ON quiz.id = quiza.quiz AND quiz.course = :courseid
                   JOIN {question_attempts} qa ON qa.questionusageid = quiza.uniqueid
                  WHERE quiza.preview = 0
                    AND quiza.userid = :userid
                    $notassessment
                    AND qa.behaviour <> :crbehaviour
                    AND qa.behaviour <> :manual
                    AND qa.responsesummary IS NOT NULL
                    AND " . $DB->sql_compare_text('qa.responsesummary') . " <> " . $DB->sql_compare_text(':empty'),
                [
                    'courseid' => $courseid,
                    'userid' => $userid,
                    'crbehaviour' => 'adaptive_adapted_for_coderunner',
                    'manual' => 'manual',
                    'empty' => '',
                ]
            );
        } catch (\Throwable $e) {
            // Fallback: any non-coderunner slot attempted.
            try {
                $attended = (int) $DB->count_records_sql(
                    "SELECT COUNT(DISTINCT $slotkey)
                       FROM {quiz_attempts} quiza
                       JOIN {quiz} quiz ON quiz.id = quiza.quiz AND quiz.course = :courseid
                       JOIN {question_attempts} qa ON qa.questionusageid = quiza.uniqueid
                      WHERE quiza.preview = 0
                        AND quiza.userid = :userid
                        $notassessment
                        AND qa.behaviour <> :crbehaviour",
                    [
                        'courseid' => $courseid,
                        'userid' => $userid,
                        'crbehaviour' => 'adaptive_adapted_for_coderunner',
                    ]
                );
            } catch (\Throwable $e2) {
                $attended = 0;
            }
        }

        // If slot bank total failed, estimate from attempts + remaining unknowns.
        if ($total <= 0 && $attended > 0) {
            $total = $attended;
        }

        return ['total' => $total, 'attended' => min($attended, max($total, $attended))];
    }

    /**
     * LeetCode / CodeChef rating growth + GitHub projects.
     *
     * @param int $userid
     * @return array
     */
    private static function portfolio_analysis(int $userid): array {
        global $DB;

        $out = self::empty_portfolio();
        if (get_config('local_nexportfolio', 'version') === false) {
            return $out;
        }
        $out['available'] = 1;

        $dbman = $DB->get_manager();
        if ($dbman->table_exists('local_nexportfolio_handles')
                && $dbman->table_exists('local_nexportfolio_data')) {
            foreach (['leetcode', 'codechef'] as $platform) {
                $handle = $DB->get_record('local_nexportfolio_handles', [
                    'userid' => $userid,
                    'platform' => $platform,
                ]);
                $data = $DB->get_record('local_nexportfolio_data', [
                    'userid' => $userid,
                    'platform' => $platform,
                ]);
                $metrics = portfolio_report::platform_metrics($handle ?: null, $data ?: null);
                $label = $platform === 'leetcode' ? 'LeetCode' : 'CodeChef';
                $chart = self::rating_chart_from_data($data ?: null);
                $out[$platform] = [
                    'platform' => $platform,
                    'label' => $label,
                    'connected' => !empty($metrics['connected']) ? 1 : 0,
                    'handle' => (string) ($metrics['handle'] ?? ''),
                    'rating' => (int) ($metrics['rating'] ?? 0),
                    'bestrating' => (int) ($metrics['bestrating'] ?? 0),
                    'contests' => (int) ($metrics['contests'] ?? 0),
                    'solved' => (int) ($metrics['solved'] ?? 0),
                    'easy' => (int) ($metrics['easy'] ?? 0),
                    'medium' => (int) ($metrics['medium'] ?? 0),
                    'hard' => (int) ($metrics['hard'] ?? 0),
                    'chart' => $chart,
                ];
            }
        }

        if ($dbman->table_exists('local_nexportfolio_github')) {
            $gh = $DB->get_record('local_nexportfolio_github', ['userid' => $userid]);
            $login = $gh ? trim((string) ($gh->github_login ?? '')) : '';
            if ($gh && $login !== '') {
                $stats = [];
                if (!empty($gh->stats_json)) {
                    $decoded = json_decode((string) $gh->stats_json, true);
                    $stats = is_array($decoded) ? $decoded : [];
                }
                $projects = [];
                if ($dbman->table_exists('local_nexportfolio_projects')) {
                    $rows = $DB->get_records(
                        'local_nexportfolio_projects',
                        ['userid' => $userid, 'source' => 'github'],
                        'pinned DESC, stars DESC, name ASC',
                        'id, name, fullname, url, description, primary_language, stars, forks, pinned, lastpush',
                        0,
                        20
                    );
                    foreach ($rows as $p) {
                        $projects[] = [
                            'name' => (string) ($p->name ?? ''),
                            'fullname' => (string) ($p->fullname ?? $p->name ?? ''),
                            'url' => (string) ($p->url ?? ''),
                            'description' => trim((string) ($p->description ?? '')),
                            'language' => (string) ($p->primary_language ?? ''),
                            'stars' => (int) ($p->stars ?? 0),
                            'forks' => (int) ($p->forks ?? 0),
                            'pinned' => !empty($p->pinned) ? 1 : 0,
                            'lastpush' => (int) ($p->lastpush ?? 0) > 0
                                ? userdate((int) $p->lastpush, get_string('strftimedate', 'langconfig'))
                                : '',
                        ];
                    }
                }
                $out['github'] = [
                    'connected' => 1,
                    'login' => $login,
                    'profileurl' => 'https://github.com/' . rawurlencode($login),
                    'avatarurl' => (string) ($gh->avatar_url ?? ''),
                    'publicrepos' => (int) ($stats['publicrepos'] ?? 0),
                    'contributionsyear' => (int) ($stats['contributionsyear'] ?? 0),
                    'starsreceived' => (int) ($stats['starsreceived'] ?? 0),
                    'followers' => (int) ($stats['followers'] ?? 0),
                    'projectcount' => count($projects),
                    'projects' => $projects,
                ];
            }
        }

        return $out;
    }

    /**
     * @param \stdClass|null $data
     * @return array{labels:string[],values:float[],names:string[]}
     */
    private static function rating_chart_from_data($data): array {
        $labels = [];
        $values = [];
        $names = [];
        if (!$data || empty($data->datajson)) {
            return ['labels' => $labels, 'values' => $values, 'names' => $names];
        }
        $profile = json_decode((string) $data->datajson, true);
        if (!is_array($profile)) {
            return ['labels' => $labels, 'values' => $values, 'names' => $names];
        }

        $history = [];
        if (!empty($profile['ratingHistory']) && is_array($profile['ratingHistory'])) {
            $history = $profile['ratingHistory'];
        } else if (!empty($profile['contestHistory']) && is_array($profile['contestHistory'])) {
            $history = $profile['contestHistory'];
        }

        usort($history, static function ($a, $b) {
            $da = is_array($a) ? (string) ($a['date'] ?? '') : '';
            $db = is_array($b) ? (string) ($b['date'] ?? '') : '';
            return strcmp($da, $db);
        });

        foreach ($history as $pt) {
            if (!is_array($pt) || !isset($pt['rating'])) {
                continue;
            }
            $rating = (float) $pt['rating'];
            if ($rating <= 0) {
                continue;
            }
            $date = (string) ($pt['date'] ?? '');
            $labels[] = $date !== '' ? $date : (string) count($labels);
            $values[] = $rating;
            $names[] = (string) ($pt['name'] ?? '');
        }

        // Cap chart density.
        if (count($values) > 40) {
            $step = (int) ceil(count($values) / 40);
            $nl = [];
            $nv = [];
            $nn = [];
            for ($i = 0; $i < count($values); $i += $step) {
                $nl[] = $labels[$i];
                $nv[] = $values[$i];
                $nn[] = $names[$i];
            }
            // Always keep last point.
            $last = count($values) - 1;
            if (($last % $step) !== 0) {
                $nl[] = $labels[$last];
                $nv[] = $values[$last];
                $nn[] = $names[$last];
            }
            $labels = $nl;
            $values = $nv;
            $names = $nn;
        }

        return ['labels' => $labels, 'values' => $values, 'names' => $names];
    }
}
