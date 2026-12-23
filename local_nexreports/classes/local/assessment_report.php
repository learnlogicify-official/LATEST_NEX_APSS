<?php
// This file is part of Moodle - http://moodle.org/
/**
 * Assessment report — quiz section marks by year / department / course / quiz.
 *
 * @package    local_nexreports
 * @copyright  2026 Nex Academy
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

namespace local_nexreports\local;

defined('MOODLE_INTERNAL') || die();

/**
 * Course assessment report with per-section quiz marks.
 */
class assessment_report {

    /**
     * Build report payload for AJAX / export.
     *
     * @param int $courseid
     * @param int $cmid Quiz activity cmid
     * @param string $search
     * @param int $limit
     * @param string $year
     * @param string $department
     * @param string $institution
     * @param string $viewmode section|question
     * @return array
     */
    public static function report(
        int $courseid = 0,
        int $cmid = 0,
        string $search = '',
        int $limit = 500,
        string $year = '',
        string $department = '',
        string $institution = '',
        string $viewmode = 'section'
    ): array {
        global $DB, $CFG;

        require_once($CFG->dirroot . '/mod/quiz/locallib.php');

        $limit = max(1, min(2000, $limit));
        $viewmode = self::normalize_viewmode($viewmode);
        $courseid = courses_report::resolve_courseid($courseid);
        $courses = courses_report::course_options();
        $search = trim(\core_text::strtolower($search));
        $cascade = courses_report::college_year_department_options($courseid, $institution, $year, $department);
        $institution = $cascade['institution'];
        $year = $cascade['year'];
        $department = $cascade['department'];

        $quizzes = $courseid > 1 ? self::quiz_options($courseid) : [];
        $cmid = self::resolve_cmid($courseid, $cmid, $quizzes);

        $empty = [
            'generated' => time(),
            'rows' => [],
            'sections' => [],
            'questions' => [],
            'sectionavgs' => [],
            'questionavgs' => [],
            'kpis' => self::empty_kpis(),
            'courses' => $courses,
            'quizzes' => $quizzes,
            'colleges' => $cascade['colleges'],
            'years' => $cascade['years'],
            'departments' => $cascade['departments'],
            'selectedcourseid' => $courseid > 1 ? $courseid : 0,
            'selectedcmid' => $cmid,
            'selectedinstitution' => $institution,
            'selectedyear' => $year,
            'selecteddepartment' => $department,
            'selectedviewmode' => $viewmode,
            'showcollege' => $cascade['showcollege'],
            'showdepartment' => $cascade['showdepartment'] ?? 1,
            'search' => $search,
            'quizname' => '',
            'quizurl' => '',
            'grademax' => 0,
            'gradepass' => 0,
        ];

        if ($courseid <= 1 || $cmid < 1) {
            return $empty;
        }

        try {
            $cm = get_coursemodule_from_id('quiz', $cmid, $courseid, false, MUST_EXIST);
        } catch (\Throwable $e) {
            return $empty;
        }
        $quiz = $DB->get_record('quiz', ['id' => $cm->instance], '*', MUST_EXIST);
        $sections = self::section_outline((int) $quiz->id);
        $questions = self::question_outline($sections);
        $sectionsout = self::sections_for_response($sections);
        $empty['sections'] = $sectionsout;
        $empty['questions'] = $questions;
        $empty['quizname'] = format_string($quiz->name);
        $empty['quizurl'] = (new \moodle_url('/mod/quiz/view.php', ['id' => $cmid]))->out(false);
        $empty['grademax'] = (float) $quiz->grade;
        $empty['selectedcmid'] = $cmid;

        $learnerids = filters::learner_ids($courseid, 0, 0);
        $profileids = profile_filters::userids($courseid, $year, $department, $institution);
        if ($profileids !== null) {
            $learnerids = array_values(array_intersect($learnerids, $profileids));
        }
        if (!$learnerids) {
            return $empty;
        }

        [$insql, $inparams] = $DB->get_in_or_equal($learnerids, SQL_PARAMS_NAMED, 'u');
        $users = $DB->get_records_select(
            'user',
            "id {$insql} AND deleted = 0",
            $inparams,
            'lastname ASC, firstname ASC',
            'id, firstname, lastname, username, email, institution, department, idnumber'
        );

        // Best finished attempt per user (highest sumgrades, then latest).
        $rawattempts = $DB->get_records_select(
            'quiz_attempts',
            "quiz = :quizid AND state = 'finished' AND preview = 0 AND userid {$insql}",
            $inparams + ['quizid' => (int) $quiz->id],
            'userid ASC, sumgrades DESC, timemodified DESC'
        );
        $bestbyuser = [];
        foreach ($rawattempts as $attempt) {
            $uid = (int) $attempt->userid;
            if (!isset($bestbyuser[$uid])) {
                $bestbyuser[$uid] = $attempt;
            }
        }

        $slotmarks = self::slot_marks_by_user($bestbyuser);
        $sectionmarks = self::section_marks_from_slots($slotmarks, $sections);

        $gradeitem = $DB->get_record('grade_items', [
            'itemtype' => 'mod',
            'itemmodule' => 'quiz',
            'iteminstance' => (int) $quiz->id,
            'courseid' => $courseid,
        ], 'id, grademax, gradepass');
        $grades = [];
        if ($gradeitem) {
            [$ginsql, $ginparams] = $DB->get_in_or_equal($learnerids, SQL_PARAMS_NAMED, 'g');
            $grades = $DB->get_records_select(
                'grade_grades',
                "itemid = :itemid AND userid {$ginsql}",
                $ginparams + ['itemid' => (int) $gradeitem->id],
                '',
                'userid, finalgrade, rawgrademax'
            );
        }

        $rows = [];
        $finished = 0;
        $sumpercent = 0.0;
        $passcount = 0;
        $gradepass = $gradeitem ? (float) $gradeitem->gradepass : 0.0;
        $grademax = $gradeitem ? (float) $gradeitem->grademax : (float) $quiz->grade;
        if ($grademax <= 0) {
            $grademax = (float) $quiz->grade;
        }

        foreach ($users as $user) {
            $uid = (int) $user->id;
            $fullname = fullname($user);
            $yop = overview::normalize_year_of_passing_public((string) $user->idnumber, get_string('unspecified', 'local_nexreports'));
            if ($search !== '') {
                $hay = \core_text::strtolower(
                    $fullname . ' ' . $user->username . ' ' . $user->email . ' ' .
                    $user->institution . ' ' . $user->department . ' ' . $yop
                );
                if (\core_text::strpos($hay, $search) === false) {
                    continue;
                }
            }

            $attempt = $bestbyuser[$uid] ?? null;
            $attemptid = $attempt ? (int) $attempt->id : 0;
            $reviewurl = $attemptid
                ? (new \moodle_url('/mod/quiz/review.php', [
                    'attempt' => $attemptid,
                    'cmid' => $cmid,
                    'showall' => 1,
                ]))->out(false)
                : '';
            $grade = $grades[$uid] ?? null;
            $final = $grade && $grade->finalgrade !== null ? (float) $grade->finalgrade : null;
            if ($final === null && $attempt && $quiz->sumgrades > 0 && $grademax > 0) {
                $final = ((float) $attempt->sumgrades / (float) $quiz->sumgrades) * $grademax;
            }
            $percent = ($final !== null && $grademax > 0) ? round(($final / $grademax) * 100, 2) : -1.0;
            $status = $attempt ? 'Finished' : 'Not started';
            if ($attempt) {
                $finished++;
                if ($percent >= 0) {
                    $sumpercent += $percent;
                }
                if ($gradepass > 0 && $final !== null && $final >= $gradepass) {
                    $passcount++;
                }
            }

            $sectioncells = [];
            $questioncells = [];
            $usermarks = $sectionmarks[$uid] ?? [];
            $userslots = $slotmarks[$uid] ?? [];
            if ($viewmode === 'section') {
                foreach ($sections as $section) {
                    $key = $section['key'];
                    $earned = $usermarks[$key] ?? null;
                    $max = (float) $section['maxmark'];
                    $firstslot = (int) ($section['firstslot'] ?? 0);
                    $sectioncells[] = [
                        'key' => $key,
                        'label' => $section['name'],
                        'slot' => $firstslot,
                        'earned' => $earned === null ? '' : self::format_mark($earned),
                        'earnednum' => $earned === null ? -1.0 : round((float) $earned, 2),
                        'maxmark' => self::format_mark($max),
                        'percent' => ($earned !== null && $max > 0)
                            ? round(((float) $earned / $max) * 100, 1)
                            : -1.0,
                        'reviewquestionurl' => ($attemptid && $firstslot > 0)
                            ? (new \moodle_url('/mod/quiz/reviewquestion.php', [
                                'attempt' => $attemptid,
                                'slot' => $firstslot,
                                'cmid' => $cmid,
                            ]))->out(false)
                            : '',
                    ];
                }
            } else {
                foreach ($questions as $question) {
                    $slot = (int) $question['slot'];
                    $earned = array_key_exists($slot, $userslots) ? $userslots[$slot] : null;
                    $max = (float) $question['maxmark'];
                    $questioncells[] = [
                        'key' => $question['key'],
                        'label' => $question['name'],
                        'slot' => $slot,
                        'sectionkey' => $question['sectionkey'],
                        'sectionname' => $question['sectionname'],
                        'earned' => $earned === null ? '' : self::format_mark($earned),
                        'earnednum' => $earned === null ? -1.0 : round((float) $earned, 2),
                        'maxmark' => self::format_mark($max),
                        'percent' => ($earned !== null && $max > 0)
                            ? round(((float) $earned / $max) * 100, 1)
                            : -1.0,
                        'reviewquestionurl' => ($attemptid && $slot > 0)
                            ? (new \moodle_url('/mod/quiz/reviewquestion.php', [
                                'attempt' => $attemptid,
                                'slot' => $slot,
                                'cmid' => $cmid,
                            ]))->out(false)
                            : '',
                    ];
                }
            }

            $rows[] = [
                'userid' => $uid,
                'firstname' => $user->firstname,
                'lastname' => $user->lastname,
                'fullname' => $fullname,
                'username' => $user->username,
                'email' => $user->email,
                'institution' => $user->institution,
                'department' => $user->department,
                'yearofpassing' => $yop,
                'url' => (new \moodle_url('/user/profile.php', ['id' => $uid]))->out(false),
                'status' => $status,
                'attemptid' => $attemptid,
                'reviewurl' => $reviewurl,
                'attempttime' => $attempt ? userdate((int) $attempt->timefinish) : '',
                'attempttimestamp' => $attempt ? (int) $attempt->timefinish : 0,
                'grade' => $final === null ? '' : self::format_mark($final),
                'gradenum' => $final === null ? -1.0 : round($final, 2),
                'percent' => $percent < 0 ? '' : (string) $percent,
                'percentnum' => $percent,
                'passed' => ($gradepass > 0 && $final !== null && $final >= $gradepass) ? 1 : 0,
                'sections' => $sectioncells,
                'questions' => $questioncells,
            ];
            if (count($rows) >= $limit) {
                break;
            }
        }

        $rank = 1;
        foreach ($rows as &$row) {
            $row['rank'] = $rank++;
        }
        unset($row);

        $learnercount = count($rows);
        $kpis = [
            [
                'key' => 'learners',
                'label' => get_string('assessmentkpi_learners', 'local_nexreports'),
                'value' => (string) $learnercount,
            ],
            [
                'key' => 'finished',
                'label' => get_string('assessmentkpi_finished', 'local_nexreports'),
                'value' => (string) $finished,
            ],
            [
                'key' => 'avgpercent',
                'label' => get_string('assessmentkpi_avgpercent', 'local_nexreports'),
                'value' => $finished > 0 ? round($sumpercent / $finished, 1) . '%' : '—',
            ],
            [
                'key' => 'passrate',
                'label' => get_string('assessmentkpi_passrate', 'local_nexreports'),
                'value' => ($gradepass > 0 && $finished > 0)
                    ? round(($passcount / $finished) * 100, 1) . '%'
                    : '—',
            ],
            [
                'key' => 'sections',
                'label' => get_string('assessmentkpi_sections', 'local_nexreports'),
                'value' => (string) count($sections),
            ],
        ];

        // Section / question averages across finished attempts.
        $sectionavgs = [];
        foreach ($sections as $section) {
            $key = $section['key'];
            $sum = 0.0;
            $n = 0;
            foreach ($sectionmarks as $marks) {
                if (isset($marks[$key])) {
                    $sum += (float) $marks[$key];
                    $n++;
                }
            }
            $sectionavgs[] = [
                'key' => $key,
                'name' => $section['name'],
                'maxmark' => self::format_mark($section['maxmark']),
                'avgmark' => $n > 0 ? self::format_mark($sum / $n) : '—',
                'avgpercent' => ($n > 0 && (float) $section['maxmark'] > 0)
                    ? round((($sum / $n) / (float) $section['maxmark']) * 100, 1)
                    : -1.0,
                'questioncount' => (int) $section['count'],
            ];
        }

        $questionavgs = [];
        if ($viewmode === 'question') {
            foreach ($questions as $question) {
                $slot = (int) $question['slot'];
                $sum = 0.0;
                $n = 0;
                foreach ($slotmarks as $marks) {
                    if (array_key_exists($slot, $marks)) {
                        $sum += (float) $marks[$slot];
                        $n++;
                    }
                }
                $questionavgs[] = [
                    'key' => $question['key'],
                    'name' => $question['shortname'],
                    'sectionname' => $question['sectionname'],
                    'maxmark' => self::format_mark($question['maxmark']),
                    'avgmark' => $n > 0 ? self::format_mark($sum / $n) : '—',
                    'avgpercent' => ($n > 0 && (float) $question['maxmark'] > 0)
                        ? round((($sum / $n) / (float) $question['maxmark']) * 100, 1)
                        : -1.0,
                    'questioncount' => 1,
                ];
            }
        }

        return [
            'generated' => time(),
            'rows' => $rows,
            'sections' => self::sections_for_response($sections),
            'questions' => $questions,
            'sectionavgs' => $viewmode === 'section' ? $sectionavgs : [],
            'questionavgs' => $questionavgs,
            'kpis' => $kpis,
            'courses' => $courses,
            'quizzes' => $quizzes,
            'colleges' => $cascade['colleges'],
            'years' => $cascade['years'],
            'departments' => $cascade['departments'],
            'selectedcourseid' => $courseid,
            'selectedcmid' => $cmid,
            'selectedinstitution' => $institution,
            'selectedyear' => $year,
            'selecteddepartment' => $department,
            'selectedviewmode' => $viewmode,
            'showcollege' => $cascade['showcollege'],
            'showdepartment' => $cascade['showdepartment'] ?? 1,
            'search' => $search,
            'quizname' => format_string($quiz->name),
            'quizurl' => (new \moodle_url('/mod/quiz/view.php', ['id' => $cmid]))->out(false),
            'grademax' => $grademax,
            'gradepass' => $gradepass,
        ];
    }

    /**
     * Flatten rows for CSV export.
     *
     * @param array $data
     * @return array{0: array<string,string>, 1: array<int,array<string,string>>}
     */
    public static function export_rows(array $data): array {
        $viewmode = self::normalize_viewmode((string) ($data['selectedviewmode'] ?? 'section'));
        $columns = [
            'firstname' => 'FIRST NAME',
            'lastname' => 'LAST NAME',
            'username' => 'REGISTER NUMBER',
            'email' => 'EMAIL',
            'institution' => 'INSTITUTION',
            'department' => 'DEPARTMENT',
            'yearofpassing' => 'YEAR OF PASSING',
            'status' => 'STATUS',
            'attempttime' => 'ATTEMPT FINISHED',
            'grade' => 'GRADE',
            'percent' => 'PERCENT',
        ];
        if ($viewmode === 'question') {
            foreach ($data['questions'] ?? [] as $question) {
                $qname = \core_text::strtoupper($question['name']);
                $qmax = self::format_mark($question['maxmark'] ?? 0);
                $columns['q_' . $question['key']] = $qname . ' (' . $qmax . ')';
                $columns['q_' . $question['key'] . '_pct'] = $qname . ' %';
            }
        } else {
            foreach ($data['sections'] ?? [] as $section) {
                $sname = \core_text::strtoupper($section['name']);
                $smax = self::format_mark($section['maxmark'] ?? 0);
                $columns['sec_' . $section['key']] = $sname . ' (' . $smax . ')';
                $columns['sec_' . $section['key'] . '_pct'] = $sname . ' %';
            }
        }
        $rows = [];
        foreach ($data['rows'] ?? [] as $row) {
            $out = [
                'firstname' => $row['firstname'] ?? '',
                'lastname' => $row['lastname'] ?? '',
                'username' => $row['username'] ?? '',
                'email' => $row['email'] ?? '',
                'institution' => $row['institution'] ?? '',
                'department' => $row['department'] ?? '',
                'yearofpassing' => $row['yearofpassing'] ?? '',
                'status' => $row['status'] ?? '',
                'attempttime' => $row['attempttime'] ?? '',
                'grade' => $row['grade'] ?? '',
                'percent' => $row['percent'] ?? '',
            ];
            if ($viewmode === 'question') {
                foreach ($row['questions'] ?? [] as $cell) {
                    $out['q_' . $cell['key']] = $cell['earned'] === '' ? '' : $cell['earned'];
                    $out['q_' . $cell['key'] . '_pct'] = (!isset($cell['percent']) || $cell['percent'] < 0)
                        ? '' : (string) $cell['percent'];
                }
            } else {
                foreach ($row['sections'] ?? [] as $cell) {
                    $out['sec_' . $cell['key']] = $cell['earned'] === '' ? '' : $cell['earned'];
                    $out['sec_' . $cell['key'] . '_pct'] = (!isset($cell['percent']) || $cell['percent'] < 0)
                        ? '' : (string) $cell['percent'];
                }
            }
            $rows[] = $out;
        }
        return [$columns, $rows];
    }

    /**
     * @param string $viewmode
     * @return string
     */
    private static function normalize_viewmode(string $viewmode): string {
        return $viewmode === 'question' ? 'question' : 'section';
    }

    /**
     * @return array
     */
    private static function empty_kpis(): array {
        return [
            ['key' => 'learners', 'label' => get_string('assessmentkpi_learners', 'local_nexreports'), 'value' => '0'],
            ['key' => 'finished', 'label' => get_string('assessmentkpi_finished', 'local_nexreports'), 'value' => '0'],
            ['key' => 'avgpercent', 'label' => get_string('assessmentkpi_avgpercent', 'local_nexreports'), 'value' => '—'],
            ['key' => 'passrate', 'label' => get_string('assessmentkpi_passrate', 'local_nexreports'), 'value' => '—'],
            ['key' => 'sections', 'label' => get_string('assessmentkpi_sections', 'local_nexreports'), 'value' => '0'],
        ];
    }

    /**
     * @param int $courseid
     * @return array<int,array{id:int,name:string}>
     */
    private static function quiz_options(int $courseid): array {
        $modinfo = get_fast_modinfo($courseid);
        $out = [];
        foreach ($modinfo->get_cms() as $cm) {
            if ($cm->deletioninprogress || $cm->modname !== 'quiz') {
                continue;
            }
            $out[] = [
                'id' => (int) $cm->id,
                'name' => $cm->name,
            ];
        }
        return $out;
    }

    /**
     * @param int $courseid
     * @param int $cmid
     * @param array $quizzes
     * @return int
     */
    private static function resolve_cmid(int $courseid, int $cmid, array $quizzes): int {
        if ($courseid <= 1 || !$quizzes) {
            return 0;
        }
        foreach ($quizzes as $q) {
            if ((int) $q['id'] === $cmid) {
                return $cmid;
            }
        }
        return (int) $quizzes[0]['id'];
    }

    /**
     * Quiz section outline with slot ranges and max marks.
     *
     * @param int $quizid
     * @return array<int,array{key:string,name:string,firstslot:int,lastslot:int,count:int,maxmark:float,slots:array}>
     */
    private static function section_outline(int $quizid): array {
        global $DB;

        $quizcol = self::quiz_column('quiz_slots');
        $slots = $DB->get_records_sql(
            "SELECT slot, maxmark FROM {quiz_slots} WHERE {$quizcol} = :quizid ORDER BY slot ASC",
            ['quizid' => $quizid]
        );
        if (!$slots) {
            return [];
        }

        $slotlist = array_values($slots);
        $sectioncol = self::quiz_column('quiz_sections');
        $dbsections = $DB->get_records('quiz_sections', [$sectioncol => $quizid], 'firstslot ASC');

        $ranges = [];
        if ($dbsections) {
            $secs = array_values($dbsections);
            foreach ($secs as $i => $sec) {
                $first = (int) $sec->firstslot;
                $last = isset($secs[$i + 1]) ? ((int) $secs[$i + 1]->firstslot - 1) : (int) end($slotlist)->slot;
                $name = trim((string) $sec->heading);
                if ($name === '') {
                    $name = get_string('assessmentsectiondefault', 'local_nexreports', $i + 1);
                }
                $ranges[] = ['name' => $name, 'firstslot' => $first, 'lastslot' => $last];
            }
        } else {
            $ranges[] = [
                'name' => get_string('assessmentsectiondefault', 'local_nexreports', 1),
                'firstslot' => (int) $slotlist[0]->slot,
                'lastslot' => (int) end($slotlist)->slot,
            ];
        }

        $out = [];
        foreach ($ranges as $i => $range) {
            $count = 0;
            $max = 0.0;
            $secslots = [];
            foreach ($slotlist as $slot) {
                $s = (int) $slot->slot;
                if ($s >= $range['firstslot'] && $s <= $range['lastslot']) {
                    $count++;
                    $max += (float) $slot->maxmark;
                    $secslots[] = [
                        'slot' => $s,
                        'maxmark' => (float) $slot->maxmark,
                    ];
                }
            }
            $out[] = [
                'key' => 's' . ($i + 1),
                'name' => $range['name'],
                'firstslot' => $range['firstslot'],
                'lastslot' => $range['lastslot'],
                'count' => $count,
                'maxmark' => $max,
                'slots' => $secslots,
            ];
        }
        return $out;
    }

    /**
     * Drop internal slot lists before webservice return.
     *
     * @param array $sections
     * @return array
     */
    private static function sections_for_response(array $sections): array {
        $out = [];
        foreach ($sections as $section) {
            unset($section['slots']);
            $out[] = $section;
        }
        return $out;
    }

    /**
     * Per-question outline from section slot lists.
     *
     * @param array $sections
     * @return array<int,array{key:string,slot:int,name:string,shortname:string,sectionkey:string,sectionname:string,maxmark:float}>
     */
    private static function question_outline(array $sections): array {
        $out = [];
        foreach ($sections as $section) {
            $qindex = 0;
            foreach ($section['slots'] ?? [] as $slotinfo) {
                $qindex++;
                $slot = (int) $slotinfo['slot'];
                $out[] = [
                    'key' => 'q' . $slot,
                    'slot' => $slot,
                    'name' => $section['name'] . ' · Q' . $qindex,
                    'shortname' => 'Q' . $qindex,
                    'sectionkey' => $section['key'],
                    'sectionname' => $section['name'],
                    'maxmark' => (float) $slotinfo['maxmark'],
                ];
            }
        }
        return $out;
    }

    /**
     * Earned marks per slot for each user's best attempt.
     *
     * @param array<int,\stdClass> $bestbyuser
     * @return array<int,array<int,float>> userid => slot => mark
     */
    private static function slot_marks_by_user(array $bestbyuser): array {
        global $DB;

        if (!$bestbyuser) {
            return [];
        }

        $uniqueids = [];
        $useridbyusage = [];
        foreach ($bestbyuser as $uid => $attempt) {
            $uq = (int) $attempt->uniqueid;
            $uniqueids[] = $uq;
            $useridbyusage[$uq] = (int) $uid;
        }
        $uniqueids = array_values(array_unique($uniqueids));
        if (!$uniqueids) {
            return [];
        }

        [$insql, $inparams] = $DB->get_in_or_equal($uniqueids, SQL_PARAMS_NAMED, 'uq');
        $sql = "SELECT qa.questionusageid, qa.slot, qa.maxmark, qas.fraction
                  FROM {question_attempts} qa
                  JOIN {question_attempt_steps} qas ON qas.questionattemptid = qa.id
                  JOIN (
                        SELECT questionattemptid, MAX(sequencenumber) AS maxseq
                          FROM {question_attempt_steps}
                         WHERE fraction IS NOT NULL
                      GROUP BY questionattemptid
                  ) latest ON latest.questionattemptid = qas.questionattemptid
                         AND latest.maxseq = qas.sequencenumber
                 WHERE qa.questionusageid {$insql}";
        $records = $DB->get_recordset_sql($sql, $inparams);

        $out = [];
        foreach ($records as $rec) {
            $usage = (int) $rec->questionusageid;
            $uid = $useridbyusage[$usage] ?? 0;
            if (!$uid) {
                continue;
            }
            $slot = (int) $rec->slot;
            $mark = ($rec->fraction === null) ? 0.0 : ((float) $rec->fraction * (float) $rec->maxmark);
            if (!isset($out[$uid])) {
                $out[$uid] = [];
            }
            $out[$uid][$slot] = ($out[$uid][$slot] ?? 0) + $mark;
        }
        $records->close();
        return $out;
    }

    /**
     * Aggregate slot marks into section totals.
     *
     * @param array<int,array<int,float>> $slotmarks
     * @param array $sections
     * @return array<int,array<string,float>>
     */
    private static function section_marks_from_slots(array $slotmarks, array $sections): array {
        if (!$slotmarks || !$sections) {
            return [];
        }
        $out = [];
        foreach ($slotmarks as $uid => $slots) {
            $out[$uid] = [];
            foreach ($sections as $section) {
                $sum = 0.0;
                $has = false;
                foreach ($slots as $slot => $mark) {
                    if ($slot >= $section['firstslot'] && $slot <= $section['lastslot']) {
                        $sum += $mark;
                        $has = true;
                    }
                }
                if ($has) {
                    $out[$uid][$section['key']] = $sum;
                }
            }
        }
        return $out;
    }

    /**
     * quiz_slots / quiz_sections quiz FK column (Moodle 5: quizid).
     *
     * @param string $table
     * @return string
     */
    private static function quiz_column(string $table): string {
        global $DB;
        static $cache = [];
        if (isset($cache[$table])) {
            return $cache[$table];
        }
        $cols = $DB->get_columns($table);
        $cache[$table] = isset($cols['quizid']) ? 'quizid' : 'quiz';
        return $cache[$table];
    }

    /**
     * @param float|int|string $n
     * @return string
     */
    private static function format_mark($n): string {
        $v = (float) $n;
        if (abs($v - round($v)) < 1e-9) {
            return (string) (int) round($v);
        }
        return rtrim(rtrim(number_format($v, 2, '.', ''), '0'), '.');
    }
}
