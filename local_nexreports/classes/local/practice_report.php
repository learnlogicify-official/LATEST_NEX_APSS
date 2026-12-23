<?php
// This file is part of Moodle - http://moodle.org/
/**
 * NexPractice (local_learnlogic) reporting for NexReports.
 *
 * @package    local_nexreports
 * @copyright  2026 Nex Academy
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

namespace local_nexreports\local;

defined('MOODLE_INTERNAL') || die();

/**
 * Practice leaderboard and site-wide practice KPIs.
 */
class practice_report {

    /** XP event reasons awarded for solving practice problems. */
    private const PRACTICE_XP_REASONS = ['solve', 'firstbonus', 'streak'];

    /** Problem difficulty keys (NexPractice catalog). */
    private const DIFFICULTIES = ['easy', 'medium', 'hard', 'veryhard'];

    /**
     * @return bool
     */
    public static function available(): bool {
        global $DB;
        if (get_config('local_learnlogic', 'version') === false) {
            return false;
        }
        $dbman = $DB->get_manager();
        return $dbman->table_exists('local_learnlogic_submission');
    }

    /**
     * Practice leaderboard with college / year / department / cohort filters.
     *
     * @param int $cohortid
     * @param string $search
     * @param int $limit
     * @param string $institution
     * @param string $year
     * @param string $department
     * @param bool $metaonly When true, return filter options only (no heavy row query)
     * @return array
     */
    public static function leaderboard(
        int $cohortid = 0,
        string $search = '',
        int $limit = 500,
        string $institution = '',
        string $year = '',
        string $department = '',
        bool $metaonly = false
    ): array {
        global $DB;

        $limit = max(1, min(2000, $limit));
        $search = trim($search);
        $institution = trim($institution);
        $year = trim($year);
        $department = trim($department);

        $scope = access::apply_scope_filters($institution, $department);
        $showcollege = $scope['showcollege'] ? 1 : 0;
        $showdepartment = $scope['showdepartment'] ? 1 : 0;
        $institution = $scope['institution'];
        $department = $scope['department'];
        $scopeddepartments = $scope['departments'] ?? [];

        $colleges = $showcollege ? profile_filters::search_institutions('', 100, 0) : [];
        $years = profile_filters::search_years('', 100, 0, $institution, $showdepartment ? '' : $department);
        $departments = access::scoped_department_options($scopeddepartments, (bool) $showdepartment, $department);
        if ($departments === null && $year !== '') {
            $departments = profile_filters::search_departments('', 100, 0, $year, $institution);
        } else if ($departments === null) {
            $departments = [];
        }

        $meta = [
            'colleges' => $colleges,
            'years' => $years,
            'departments' => $departments,
            'selectedinstitution' => $institution,
            'selectedyear' => $year,
            'selecteddepartment' => $department,
            'showcollege' => $showcollege,
            'showdepartment' => $showdepartment,
            'cohorts' => filters::cohorts(),
            'selectedcohortid' => $cohortid,
            'search' => $search,
        ];

        if ($metaonly) {
            // array_merge so filter lists from $meta win over empty_payload defaults.
            return array_merge(self::empty_payload($cohortid, $search), $meta);
        }

        if (!self::available()) {
            return array_merge(self::empty_payload($cohortid, $search), $meta);
        }

        $userids = self::practice_userids();
        $userids = access::filter_userids($userids);

        $profileids = profile_filters::userids(0, $year, $department, $institution);
        if ($profileids !== null) {
            $userids = array_values(array_intersect($userids, $profileids));
        }

        if ($cohortid > 0 && $userids) {
            [$insql, $inparams] = $DB->get_in_or_equal($userids, SQL_PARAMS_NAMED, 'u');
            $inparams['cohortid'] = $cohortid;
            $userids = array_map('intval', $DB->get_fieldset_sql(
                "SELECT userid FROM {cohort_members} WHERE cohortid = :cohortid AND userid {$insql}",
                $inparams
            ) ?: []);
        }

        if ($search !== '' && $userids) {
            $userids = self::filter_by_name($userids, $search);
        }

        if (!$userids) {
            return array_merge(self::empty_payload($cohortid, $search), $meta, [
                'summary' => self::empty_summary(),
            ]);
        }

        $summary = self::summary_for_users($userids);
        $rows = self::rows_for_users($userids, $limit);

        return [
            'generated' => time(),
            'rows' => $rows,
            'summary' => $summary,
            'total' => $summary['activepracticers'],
        ] + $meta;
    }

    /**
     * Users with at least one practice submission or XP row.
     *
     * @return int[]
     */
    private static function practice_userids(): array {
        global $DB;
        $fromxp = $DB->get_fieldset_sql("SELECT userid FROM {local_learnlogic_userxp}") ?: [];
        $fromsub = $DB->get_fieldset_sql("SELECT DISTINCT userid FROM {local_learnlogic_submission}") ?: [];
        return array_values(array_unique(array_map('intval', array_merge($fromxp, $fromsub))));
    }

    /**
     * @param int[] $userids
     * @param int $limit
     * @return array
     */
    private static function rows_for_users(array $userids, int $limit): array {
        global $DB;

        [$insql, $inparams] = $DB->get_in_or_equal($userids, SQL_PARAMS_NAMED, 'uid');
        $inparams['accepted'] = 'ACCEPTED';
        $inparams['rsolve'] = 'solve';
        $inparams['rfirst'] = 'firstbonus';
        $inparams['rstreak'] = 'streak';

        $records = $DB->get_records_sql(
            "SELECT u.id, u.firstname, u.lastname, u.email, u.username, u.institution, u.department,
                    u.idnumber, u.lastaccess,
                    u.firstnamephonetic, u.lastnamephonetic, u.middlename, u.alternatename,
                    COALESCE(x.xp, 0) AS xp,
                    COALESCE(x.timemodified, 0) AS xpmodified,
                    COALESCE(st.currentstreak, 0) AS streak,
                    COALESCE(st.longest, 0) AS longest,
                    COALESCE(sol.cnt, 0) AS solved,
                    COALESCE(att.cnt, 0) AS attempts,
                    COALESCE(att.lastat, 0) AS lastsubmission,
                    COALESCE(prxp.practicexp, 0) AS practicexp_sort
               FROM {user} u
          LEFT JOIN {local_learnlogic_userxp} x ON x.userid = u.id
          LEFT JOIN {local_learnlogic_streak} st ON st.userid = u.id
          LEFT JOIN (
                SELECT userid, COUNT(DISTINCT problemid) AS cnt
                  FROM {local_learnlogic_submission}
                 WHERE status = :accepted
              GROUP BY userid
               ) sol ON sol.userid = u.id
          LEFT JOIN (
                SELECT userid, COUNT(1) AS cnt, MAX(timecreated) AS lastat
                  FROM {local_learnlogic_submission}
              GROUP BY userid
               ) att ON att.userid = u.id
          LEFT JOIN (
                SELECT userid, SUM(amount) AS practicexp
                  FROM {local_learnlogic_xpevent}
                 WHERE reason IN (:rsolve, :rfirst, :rstreak)
              GROUP BY userid
               ) prxp ON prxp.userid = u.id
              WHERE u.id {$insql}
                AND u.deleted = 0
           ORDER BY practicexp_sort DESC, xpmodified ASC, u.id ASC",
            $inparams,
            0,
            $limit
        );

        $rowuserids = array_map('intval', array_keys($records));
        $breakdown = self::xp_breakdown_for_users($rowuserids);
        $diffmap = self::difficulty_solved_map($rowuserids);
        $tagmap = self::tag_solved_map($rowuserids, 'topic');
        $companymap = self::tag_solved_map($rowuserids, 'company');

        $unspecified = get_string('notset', 'local_nexreports');
        $never = get_string('never', 'local_nexreports');
        $rows = [];
        $rank = 1;

        foreach ($records as $user) {
            $uid = (int) $user->id;
            $lastts = max((int) $user->lastsubmission, (int) $user->xpmodified);
            $college = trim((string) ($user->institution ?? ''));
            $userdepartment = trim((string) ($user->department ?? ''));
            $totalxp = (int) $user->xp;
            $parts = $breakdown[$uid] ?? ['practicexp' => 0, 'bonusxp' => 0];
            $practicexp = (int) $parts['practicexp'];
            $bonusxp = (int) $parts['bonusxp'] + max(0, $totalxp - $practicexp - (int) $parts['bonusxp']);
            $diff = $diffmap[$uid] ?? self::empty_difficulty();
            $tags = $tagmap[$uid] ?? [];
            $companies = $companymap[$uid] ?? [];

            $rows[] = [
                'rank' => $rank++,
                'userid' => $uid,
                'firstname' => (string) ($user->firstname ?? ''),
                'lastname' => (string) ($user->lastname ?? ''),
                'username' => (string) ($user->username ?? ''),
                'fullname' => fullname($user),
                'email' => (string) ($user->email ?? ''),
                'institution' => $college !== '' ? $college : '—',
                'yearofpassing' => overview::normalize_year_of_passing_public(
                    (string) ($user->idnumber ?? ''),
                    $unspecified
                ),
                'department' => $userdepartment !== '' ? $userdepartment : '—',
                'url' => (new \moodle_url('/user/profile.php', ['id' => $uid]))->out(false),
                'practiceUrl' => (new \moodle_url('/local/learnlogic/submissions.php'))->out(false),
                'lastaccess' => $user->lastaccess
                    ? userdate((int) $user->lastaccess, get_string('strftimedatetimeshort', 'langconfig'))
                    : $never,
                'xp' => $totalxp,
                'practicexp' => $practicexp,
                'bonusxp' => $bonusxp,
                'solved' => (int) $user->solved,
                'easysolved' => (int) $diff['easy'],
                'mediumsolved' => (int) $diff['medium'],
                'hardsolved' => (int) $diff['hard'],
                'veryhardsolved' => (int) $diff['veryhard'],
                'tags' => self::format_tag_counts($tags),
                'companies' => self::format_tag_counts($companies),
                'streak' => (int) $user->streak,
                'longest' => (int) $user->longest,
                'attempts' => (int) $user->attempts,
                'lastactivity' => $lastts
                    ? userdate($lastts, get_string('strftimedatetimeshort', 'langconfig'))
                    : $never,
            ];
        }

        return $rows;
    }

    /**
     * @param int[] $userids
     * @return array
     */
    private static function summary_for_users(array $userids): array {
        global $DB;

        if (!$userids) {
            return self::empty_summary();
        }

        [$insql, $inparams] = $DB->get_in_or_equal($userids, SQL_PARAMS_NAMED, 'uid');
        $inparams['accepted'] = 'ACCEPTED';

        $stats = $DB->get_record_sql(
            "SELECT COUNT(DISTINCT u.id) AS practicers,
                    COALESCE(SUM(x.xp), 0) AS totalxp,
                    COALESCE(SUM(prxp.practicexp), 0) AS practicexpsum,
                    COALESCE(SUM(sol.cnt), 0) AS solvedsum,
                    COALESCE(SUM(att.cnt), 0) AS submissions,
                    COALESCE(SUM(st.currentstreak), 0) AS streaksum,
                    COALESCE(AVG(NULLIF(st.currentstreak, 0)), 0) AS avgstreak
               FROM {user} u
          LEFT JOIN {local_learnlogic_userxp} x ON x.userid = u.id
          LEFT JOIN {local_learnlogic_streak} st ON st.userid = u.id
          LEFT JOIN (
                SELECT userid, SUM(amount) AS practicexp
                  FROM {local_learnlogic_xpevent}
                 WHERE reason IN (:rsolve, :rfirst, :rstreak)
              GROUP BY userid
               ) prxp ON prxp.userid = u.id
          LEFT JOIN (
                SELECT userid, COUNT(DISTINCT problemid) AS cnt
                  FROM {local_learnlogic_submission}
                 WHERE status = :accepted
              GROUP BY userid
               ) sol ON sol.userid = u.id
          LEFT JOIN (
                SELECT userid, COUNT(1) AS cnt
                  FROM {local_learnlogic_submission}
              GROUP BY userid
               ) att ON att.userid = u.id
              WHERE u.id {$insql}",
            $inparams + [
                'rsolve' => 'solve',
                'rfirst' => 'firstbonus',
                'rstreak' => 'streak',
            ]
        );

        $published = 0;
        if ($DB->get_manager()->table_exists('local_learnlogic_problem')) {
            $published = (int) $DB->count_records('local_learnlogic_problem', ['status' => 'ready']);
        }

        $diff = self::difficulty_totals($userids);

        return [
            'activepracticers' => (int) ($stats->practicers ?? 0),
            'totalxp' => (int) ($stats->practicexpsum ?? 0),
            'alltotalxp' => (int) ($stats->totalxp ?? 0),
            'problemssolved' => (int) ($stats->solvedsum ?? 0),
            'totalsubmissions' => (int) ($stats->submissions ?? 0),
            'publishedproblems' => $published,
            'easysolved' => (int) $diff['easy'],
            'mediumsolved' => (int) $diff['medium'],
            'hardsolved' => (int) $diff['hard'],
            'veryhardsolved' => (int) $diff['veryhard'],
            'avgstreak' => (int) round((float) ($stats->avgstreak ?? 0)),
            'streaksum' => (int) ($stats->streaksum ?? 0),
        ];
    }

    /**
     * Distinct accepted solves by difficulty for each user.
     *
     * @param int[] $userids
     * @return array<int, array{easy:int,medium:int,hard:int,veryhard:int}>
     */
    private static function difficulty_solved_map(array $userids): array {
        global $DB;

        $out = [];
        foreach ($userids as $uid) {
            $out[(int) $uid] = self::empty_difficulty();
        }
        if (!$userids || !$DB->get_manager()->table_exists('local_learnlogic_problem')) {
            return $out;
        }

        [$insql, $params] = $DB->get_in_or_equal($userids, SQL_PARAMS_NAMED, 'uid');
        $params['accepted'] = 'ACCEPTED';
        // Unique first column — get_records_sql would otherwise keep one row per userid.
        $uniq = $DB->sql_concat('s.userid', "'-'", 'p.difficulty');
        $records = $DB->get_records_sql(
            "SELECT {$uniq} AS uniqkey,
                    s.userid, p.difficulty, COUNT(DISTINCT s.problemid) AS cnt
               FROM {local_learnlogic_submission} s
               JOIN {local_learnlogic_problem} p ON p.id = s.problemid
              WHERE s.status = :accepted
                AND s.userid {$insql}
           GROUP BY s.userid, p.difficulty",
            $params
        );

        foreach ($records as $rec) {
            $uid = (int) $rec->userid;
            $diff = \core_text::strtolower(trim((string) ($rec->difficulty ?? '')));
            if (!isset($out[$uid]) || !in_array($diff, self::DIFFICULTIES, true)) {
                continue;
            }
            $out[$uid][$diff] = (int) $rec->cnt;
        }

        return $out;
    }

    /**
     * Site-wide difficulty totals (sum of distinct solves per learner).
     *
     * @param int[] $userids
     * @return array{easy:int,medium:int,hard:int,veryhard:int}
     */
    private static function difficulty_totals(array $userids): array {
        $totals = self::empty_difficulty();
        foreach (self::difficulty_solved_map($userids) as $peruser) {
            foreach (self::DIFFICULTIES as $key) {
                $totals[$key] += (int) ($peruser[$key] ?? 0);
            }
        }
        return $totals;
    }

    /**
     * Topic or company tag → distinct accepted problem count per user.
     *
     * @param int[] $userids
     * @param string $kind topic|company
     * @return array<int, array<string,int>> userid => [label => count]
     */
    private static function tag_solved_map(array $userids, string $kind): array {
        global $DB;

        $out = [];
        foreach ($userids as $uid) {
            $out[(int) $uid] = [];
        }
        $dbman = $DB->get_manager();
        if (!$userids
            || !$dbman->table_exists('local_learnlogic_tag')
            || !$dbman->table_exists('local_learnlogic_problem_tag')) {
            return $out;
        }

        $kind = $kind === 'company' ? 'company' : 'topic';
        $haskind = $dbman->field_exists('local_learnlogic_tag', 'kind');

        [$insql, $params] = $DB->get_in_or_equal($userids, SQL_PARAMS_NAMED, 'uid');
        $params['accepted'] = 'ACCEPTED';

        if ($haskind) {
            $params['kind'] = $kind;
            $kindsql = 'AND t.kind = :kind';
        } else if ($kind === 'company') {
            // Pre-kind installs have no company tags.
            return $out;
        } else {
            $kindsql = '';
        }

        $uniq = $DB->sql_concat('s.userid', "'-'", 't.id');
        $records = $DB->get_records_sql(
            "SELECT {$uniq} AS uniqkey,
                    s.userid, t.name AS tagname, COUNT(DISTINCT s.problemid) AS cnt
               FROM {local_learnlogic_submission} s
               JOIN {local_learnlogic_problem_tag} pt ON pt.problemid = s.problemid
               JOIN {local_learnlogic_tag} t ON t.id = pt.tagid
              WHERE s.status = :accepted
                AND s.userid {$insql}
                {$kindsql}
           GROUP BY s.userid, t.id, t.name",
            $params
        );

        foreach ($records as $rec) {
            $uid = (int) $rec->userid;
            $label = self::format_tag_label((string) ($rec->tagname ?? ''), $kind);
            if ($label === '' || !isset($out[$uid])) {
                continue;
            }
            $out[$uid][$label] = (int) $rec->cnt;
        }

        foreach ($out as $uid => $counts) {
            if (!$counts) {
                continue;
            }
            arsort($counts, SORT_NUMERIC);
            $out[$uid] = $counts;
        }

        return $out;
    }

    /**
     * @param array<string,int> $counts
     * @return string
     */
    private static function format_tag_counts(array $counts): string {
        if (!$counts) {
            return '';
        }
        $parts = [];
        foreach ($counts as $name => $cnt) {
            $parts[] = $name . ' × ' . (int) $cnt;
        }
        return implode('; ', $parts);
    }

    /**
     * @param string $name
     * @param string $kind
     * @return string
     */
    private static function format_tag_label(string $name, string $kind): string {
        $name = trim($name);
        if ($name === '') {
            return '';
        }
        if ($kind === 'company') {
            return \core_text::strtotitle(str_replace(['-', '_'], ' ', $name));
        }
        return $name;
    }

    /**
     * @return array{easy:int,medium:int,hard:int,veryhard:int}
     */
    private static function empty_difficulty(): array {
        return [
            'easy' => 0,
            'medium' => 0,
            'hard' => 0,
            'veryhard' => 0,
        ];
    }

    /**
     * @return array
     */
    private static function empty_summary(): array {
        return [
            'activepracticers' => 0,
            'totalxp' => 0,
            'alltotalxp' => 0,
            'problemssolved' => 0,
            'totalsubmissions' => 0,
            'publishedproblems' => 0,
            'easysolved' => 0,
            'mediumsolved' => 0,
            'hardsolved' => 0,
            'veryhardsolved' => 0,
            'avgstreak' => 0,
            'streaksum' => 0,
        ];
    }

    /**
     * @param int $cohortid
     * @param string $search
     * @return array
     */
    private static function empty_payload(int $cohortid, string $search): array {
        $scope = access::apply_scope_filters('', '');
        $showcollege = $scope['showcollege'] ? 1 : 0;
        $showdepartment = $scope['showdepartment'] ? 1 : 0;
        $institution = $scope['institution'];
        $department = $scope['department'];
        return [
            'generated' => time(),
            'rows' => [],
            'summary' => self::empty_summary(),
            'cohorts' => filters::cohorts(),
            'selectedcohortid' => $cohortid,
            'search' => $search,
            'total' => 0,
            'colleges' => [],
            'years' => [],
            'departments' => [],
            'selectedinstitution' => $institution,
            'selectedyear' => '',
            'selecteddepartment' => $department,
            'showcollege' => $showcollege,
            'showdepartment' => $showdepartment,
        ];
    }

    /**
     * Split logged XP events into practice solves vs other sources (e.g. BattleGround).
     *
     * @param int[] $userids
     * @return array<int, array{practicexp:int,bonusxp:int}>
     */
    private static function xp_breakdown_for_users(array $userids): array {
        global $DB;

        $out = [];
        foreach ($userids as $uid) {
            $out[(int) $uid] = ['practicexp' => 0, 'bonusxp' => 0];
        }
        if (!$userids || !$DB->get_manager()->table_exists('local_learnlogic_xpevent')) {
            return $out;
        }

        [$insql, $params] = $DB->get_in_or_equal($userids, SQL_PARAMS_NAMED, 'uid');
        $records = $DB->get_records_sql(
            "SELECT userid, reason, SUM(amount) AS amt
               FROM {local_learnlogic_xpevent}
              WHERE userid {$insql}
           GROUP BY userid, reason",
            $params
        );

        foreach ($records as $rec) {
            $uid = (int) $rec->userid;
            $amt = (int) $rec->amt;
            if (!isset($out[$uid])) {
                $out[$uid] = ['practicexp' => 0, 'bonusxp' => 0];
            }
            if (in_array((string) $rec->reason, self::PRACTICE_XP_REASONS, true)) {
                $out[$uid]['practicexp'] += $amt;
            } else {
                $out[$uid]['bonusxp'] += $amt;
            }
        }

        return $out;
    }

    /**
     * @param int[] $userids
     * @param string $search
     * @return int[]
     */
    private static function filter_by_name(array $userids, string $search): array {
        global $DB;
        if (!$userids) {
            return [];
        }
        [$insql, $params] = $DB->get_in_or_equal($userids, SQL_PARAMS_NAMED, 'u');
        $fullnamefields = $DB->sql_fullname();
        $like = $DB->sql_like($fullnamefields, ':q', false)
            . ' OR ' . $DB->sql_like('u.email', ':q2', false)
            . ' OR ' . $DB->sql_like('u.username', ':q3', false);
        $params['q'] = '%' . $DB->sql_like_escape($search) . '%';
        $params['q2'] = '%' . $DB->sql_like_escape($search) . '%';
        $params['q3'] = '%' . $DB->sql_like_escape($search) . '%';
        $sql = "SELECT u.id FROM {user} u WHERE u.id {$insql} AND ({$like}) ORDER BY u.lastname, u.firstname";
        return array_map('intval', $DB->get_fieldset_sql($sql, $params) ?: []);
    }
}
