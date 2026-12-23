<?php
// This file is part of Moodle - http://moodle.org/
/**
 * NexPortfolio reporting for NexReports.
 *
 * @package    local_nexreports
 * @copyright  2026 Nex Academy
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

namespace local_nexreports\local;

defined('MOODLE_INTERNAL') || die();

/**
 * Learners who have connected at least one coding platform.
 */
class portfolio_report {

    /**
     * @return bool
     */
    public static function available(): bool {
        global $DB;
        if (get_config('local_nexportfolio', 'version') === false) {
            return false;
        }
        $dbman = $DB->get_manager();
        return $dbman->table_exists('local_nexportfolio_handles');
    }

    /**
     * Platform label map.
     *
     * @return string[] key => label
     */
    public static function platform_labels(): array {
        if (!function_exists('local_nexportfolio_platforms')) {
            $cfg = $GLOBALS['CFG'] ?? null;
            if ($cfg && is_readable($cfg->dirroot . '/local/nexportfolio/lib.php')) {
                require_once($cfg->dirroot . '/local/nexportfolio/lib.php');
            }
        }
        $out = [];
        if (function_exists('local_nexportfolio_platforms')) {
            foreach (local_nexportfolio_platforms() as $key => $str) {
                $out[$key] = get_string($str, 'local_nexportfolio');
            }
        } else {
            $out = [
                'leetcode' => 'LeetCode',
                'codechef' => 'CodeChef',
                'codeforces' => 'Codeforces',
                'geeksforgeeks' => 'GeeksforGeeks',
                'codingninjas' => 'Coding Ninjas',
            ];
        }
        return $out;
    }

    /**
     * Short header labels for nested platform groups.
     *
     * @return string[]
     */
    public static function platform_short_labels(): array {
        return [
            'leetcode' => 'LeetCode',
            'codechef' => 'CodeChef',
            'codeforces' => 'Codeforces',
            'geeksforgeeks' => 'GFG',
            'codingninjas' => 'Code360',
        ];
    }

    /**
     * Metrics for one platform cell group (parity with NexPortfolio student view).
     *
     * @param \stdClass|null $handle
     * @param \stdClass|null $data
     * @return array
     */
    public static function platform_metrics($handle, $data): array {
        $connected = $handle && trim((string) ($handle->handle ?? '')) !== '';
        $out = [
            'connected' => $connected,
            'handle' => $connected ? (string) $handle->handle : '',
            'solved' => 0,
            'easy' => 0,
            'medium' => 0,
            'hard' => 0,
            'rating' => 0,
            'bestrating' => 0,
            'contests' => 0,
            'streak' => 0,
            'maxstreak' => 0,
            'activedays' => 0,
            'ranktext' => '',
            'toppercentage' => '',
            'contestanalysis' => '',
            'lastfetch' => '',
        ];
        if (!$connected) {
            return $out;
        }
        if (!$data) {
            $out['contestanalysis'] = get_string('portfolionostats', 'local_nexreports');
            return $out;
        }

        $out['solved'] = (int) ($data->totalsolved ?? 0);
        $out['rating'] = (int) round((float) ($data->rating ?? 0));
        $out['contests'] = (int) ($data->contests ?? 0);
        $out['streak'] = (int) ($data->streak ?? 0);
        $out['activedays'] = (int) ($data->activedays ?? 0);
        $out['ranktext'] = trim((string) ($data->ranktext ?? ''));
        $lastfetch = (int) ($data->lastfetch ?? 0);
        $out['lastfetch'] = $lastfetch > 0
            ? userdate($lastfetch, get_string('strftimedatetimeshort', 'langconfig'))
            : '';

        $best = (float) ($data->rating ?? 0);
        $profile = [];
        if (!empty($data->datajson)) {
            $decoded = json_decode((string) $data->datajson, true);
            $profile = is_array($decoded) ? $decoded : [];
        }

        $stats = is_array($profile['stats'] ?? null) ? $profile['stats'] : [];
        $emh = is_array($profile['problemsByDifficulty'] ?? null) ? $profile['problemsByDifficulty'] : [];
        $out['easy'] = (int) ($emh['easy'] ?? 0);
        $out['medium'] = (int) ($emh['medium'] ?? 0);
        $out['hard'] = (int) ($emh['hard'] ?? 0);

        if (!empty($stats['maxRating'])) {
            $best = max($best, (float) $stats['maxRating']);
        }
        $history = is_array($profile['ratingHistory'] ?? null) ? $profile['ratingHistory'] : [];
        foreach ($history as $pt) {
            if (isset($pt['rating'])) {
                $best = max($best, (float) $pt['rating']);
            }
        }
        $ch = is_array($profile['contestHistory'] ?? null) ? $profile['contestHistory'] : [];
        foreach ($ch as $pt) {
            if (isset($pt['rating'])) {
                $best = max($best, (float) $pt['rating']);
            }
        }
        $out['bestrating'] = (int) round($best);

        $streak = (int) ($stats['currentStreak'] ?? $stats['streak'] ?? $out['streak']);
        $out['streak'] = max(0, $streak);
        $out['maxstreak'] = max(0, (int) ($stats['maxStreak'] ?? 0));
        $activedays = (int) ($stats['activeDaysYear'] ?? $stats['totalActiveDays'] ?? $out['activedays']);
        $out['activedays'] = max(0, $activedays);

        if ($out['ranktext'] === '' && !empty($profile['rank'])) {
            $out['ranktext'] = trim((string) $profile['rank']);
        }
        $top = $profile['topPercentage'] ?? $stats['topPercentage'] ?? null;
        if ($top !== null && $top !== '' && is_numeric($top)) {
            $out['toppercentage'] = rtrim(rtrim(number_format((float) $top, 2, '.', ''), '0'), '.');
        }

        // Coding Ninjas extras surface in rank/analysis when contests are thin.
        if (!empty($stats['level']) || !empty($stats['xp'])) {
            $bits = [];
            if (!empty($stats['level'])) {
                $bits[] = get_string('portfoliolevel', 'local_nexreports', (string) $stats['level']);
            }
            if (!empty($stats['xp'])) {
                $bits[] = get_string('portfolioxp', 'local_nexreports', (int) $stats['xp']);
            }
            if ($out['ranktext'] === '' && $bits) {
                $out['ranktext'] = implode(' · ', $bits);
            }
        }

        $out['contestanalysis'] = self::contest_analysis($profile, $out['contests'], $out['ranktext'], $out['toppercentage']);
        return $out;
    }

    /**
     * Human-readable contest / standing summary for admins.
     *
     * @param array $profile Decoded datajson
     * @param int $contestcount Flattened contest count
     * @param string $ranktext
     * @param string $toppercentage
     * @return string
     */
    private static function contest_analysis(
        array $profile,
        int $contestcount,
        string $ranktext,
        string $toppercentage
    ): string {
        $parts = [];
        $history = is_array($profile['contestHistory'] ?? null) ? $profile['contestHistory'] : [];
        $count = $contestcount > 0 ? $contestcount : count($history);
        if ($count > 0) {
            $parts[] = get_string('portfoliocontestcount', 'local_nexreports', $count);
        } else {
            $parts[] = get_string('portfolionocontests', 'local_nexreports');
        }

        if ($ranktext !== '') {
            $parts[] = get_string('portfolioranklabel', 'local_nexreports', $ranktext);
        }
        if ($toppercentage !== '') {
            $parts[] = get_string('portfoliotoppercent', 'local_nexreports', $toppercentage);
        }

        if ($history) {
            $bestrank = null;
            $bestrating = null;
            $latestdate = '';
            $latestname = '';
            $dated = [];
            foreach ($history as $pt) {
                if (!is_array($pt)) {
                    continue;
                }
                $rank = isset($pt['rank']) && is_numeric($pt['rank']) ? (int) $pt['rank'] : 0;
                if ($rank > 0 && ($bestrank === null || $rank < $bestrank)) {
                    $bestrank = $rank;
                }
                if (isset($pt['rating']) && is_numeric($pt['rating'])) {
                    $r = (float) $pt['rating'];
                    if ($bestrating === null || $r > $bestrating) {
                        $bestrating = $r;
                    }
                }
                $date = trim((string) ($pt['date'] ?? ''));
                $name = trim((string) ($pt['name'] ?? $pt['code'] ?? ''));
                if ($date !== '') {
                    $dated[] = ['date' => $date, 'name' => $name, 'rating' => $pt['rating'] ?? null];
                    if ($latestdate === '' || strcmp($date, $latestdate) >= 0) {
                        $latestdate = $date;
                        $latestname = $name;
                    }
                }
            }
            if ($bestrank !== null) {
                $parts[] = get_string('portfoliobestrank', 'local_nexreports', $bestrank);
            }
            usort($dated, static function (array $a, array $b): int {
                return strcmp($a['date'], $b['date']);
            });
            $firstrating = null;
            $lastrating = null;
            foreach ($dated as $pt) {
                if ($pt['rating'] === null || !is_numeric($pt['rating'])) {
                    continue;
                }
                $r = (float) $pt['rating'];
                if ($firstrating === null) {
                    $firstrating = $r;
                }
                $lastrating = $r;
            }
            if ($firstrating !== null && $lastrating !== null && abs($lastrating - $firstrating) >= 1) {
                $delta = (int) round($lastrating - $firstrating);
                $sign = $delta > 0 ? '+' : '';
                $parts[] = get_string('portfolioratingdelta', 'local_nexreports', $sign . $delta);
            } else if ($bestrating !== null && $bestrating > 0) {
                $parts[] = get_string('portfoliapeakrating', 'local_nexreports', (int) round($bestrating));
            }
            if ($latestdate !== '') {
                $label = $latestname !== '' ? $latestname : get_string('portfoliolatestcontest', 'local_nexreports');
                $parts[] = get_string('portfoliolatestcontestnamed', 'local_nexreports', (object) [
                    'name' => $label,
                    'date' => $latestdate,
                ]);
            }
        }

        return implode(' · ', array_filter($parts));
    }

    /**
     * Columns shown for the current filter.
     *
     * @param string $platform
     * @param string[] $labels
     * @return array
     */
    private static function visible_platform_columns(string $platform, array $labels): array {
        $shorts = self::platform_short_labels();
        $keys = $platform !== '' ? [$platform] : array_keys($labels);
        $cols = [];
        foreach ($keys as $key) {
            if (!isset($labels[$key])) {
                continue;
            }
            $cols[] = [
                'id' => $key,
                'name' => $labels[$key],
                'short' => $shorts[$key] ?? $labels[$key],
            ];
        }
        return $cols;
    }

    /**
     * Connected learners report.
     *
     * @param int $cohortid
     * @param string $platform empty = all
     * @param string $search
     * @param int $limit
     * @param string $institution College filter (site admin)
     * @param string $year Year of passing
     * @param string $department Department
     * @param bool $metaonly When true, return filter options only
     * @return array
     */
    public static function connected_learners(
        int $cohortid = 0,
        string $platform = '',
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
        $platform = strtolower(trim($platform));
        $institution = trim($institution);
        $year = trim($year);
        $department = trim($department);
        $labels = self::platform_labels();
        if ($platform !== '' && !isset($labels[$platform])) {
            $platform = '';
        }
        $columns = self::visible_platform_columns($platform, $labels);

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

        $platformoptions = [];
        foreach ($labels as $key => $label) {
            $platformoptions[] = ['id' => $key, 'name' => $label];
        }

        $meta = [
            'colleges' => $colleges,
            'years' => $years,
            'departments' => $departments,
            'platforms' => $platformoptions,
            'platformcolumns' => $columns,
            'selectedinstitution' => $institution,
            'selectedyear' => $year,
            'selecteddepartment' => $department,
            'selectedcohortid' => $cohortid,
            'selectedplatform' => $platform,
            'showcollege' => $showcollege,
            'showdepartment' => $showdepartment,
            'cohorts' => filters::cohorts(),
            'search' => $search,
        ];

        if ($metaonly) {
            return array_merge(self::empty_payload($cohortid, $platform, $search, $labels, $columns), $meta);
        }

        if (!self::available()) {
            return array_merge(self::empty_payload($cohortid, $platform, $search, $labels, $columns), $meta);
        }

        $params = [];
        $platformsql = '';
        if ($platform !== '') {
            $platformsql = ' AND h.platform = :platform';
            $params['platform'] = $platform;
        }

        // Users with at least one non-empty handle.
        $sql = "SELECT DISTINCT h.userid
                  FROM {local_nexportfolio_handles} h
                  JOIN {user} u ON u.id = h.userid AND u.deleted = 0 AND u.confirmed = 1
                 WHERE h.handle <> :emptyhandle" . $platformsql;
        $params['emptyhandle'] = '';
        $userids = $DB->get_fieldset_sql($sql, $params);
        $userids = array_map('intval', $userids ?: []);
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
            return array_merge(self::empty_payload($cohortid, $platform, $search, $labels, $columns), $meta, [
                'summary' => self::empty_summary(),
            ]);
        }

        // Load all handles + cached stats for these users.
        [$insql, $inparams] = $DB->get_in_or_equal($userids, SQL_PARAMS_NAMED, 'uid');
        $handles = $DB->get_records_select(
            'local_nexportfolio_handles',
            "userid {$insql} AND handle <> :emptyhandle",
            $inparams + ['emptyhandle' => ''],
            'userid ASC, platform ASC'
        );

        $datarows = [];
        if ($DB->get_manager()->table_exists('local_nexportfolio_data')) {
            $dbman = $DB->get_manager();
            $fields = 'id, userid, platform, totalsolved, rating, contests, streak, activedays, datajson, lastfetch';
            if ($dbman->field_exists('local_nexportfolio_data', 'ranktext')) {
                $fields .= ', ranktext';
            }
            $datarows = $DB->get_records_select(
                'local_nexportfolio_data',
                "userid {$insql}",
                $inparams,
                '',
                $fields
            );
        }
        $dataByUser = [];
        foreach ($datarows as $d) {
            $dataByUser[(int) $d->userid][$d->platform] = $d;
        }

        $byuser = [];
        foreach ($handles as $h) {
            $uid = (int) $h->userid;
            if (!isset($byuser[$uid])) {
                $byuser[$uid] = [];
            }
            $byuser[$uid][$h->platform] = $h;
        }

        // Prefer name sort.
        $users = $DB->get_records_list(
            'user',
            'id',
            array_keys($byuser),
            'lastname ASC, firstname ASC',
            'id, firstname, lastname, email, username, institution, department, idnumber, firstnamephonetic, lastnamephonetic, middlename, alternatename, lastaccess'
        );

        $unspecified = get_string('notset', 'local_nexreports');
        $rows = [];
        $rank = 1;

        foreach ($users as $user) {
            $uid = (int) $user->id;
            $userhandles = $byuser[$uid] ?? [];
            if (!$userhandles) {
                continue;
            }

            $platformstats = [];
            $platformcount = 0;
            $totalsolved = 0;
            $totalcontests = 0;
            foreach ($columns as $col) {
                $key = $col['id'];
                $m = self::platform_metrics(
                    $userhandles[$key] ?? null,
                    $dataByUser[$uid][$key] ?? null
                );
                $m['platform'] = $key;
                $platformstats[] = $m;
                if ($m['connected']) {
                    $platformcount++;
                    $totalsolved += $m['solved'];
                    $totalcontests += $m['contests'];
                }
            }

            $college = trim((string) ($user->institution ?? ''));
            $userdepartment = trim((string) ($user->department ?? ''));
            $yearofpassing = overview::normalize_year_of_passing_public(
                (string) ($user->idnumber ?? ''),
                $unspecified
            );

            $rows[] = [
                'rank' => $rank++,
                'userid' => $uid,
                'firstname' => (string) ($user->firstname ?? ''),
                'lastname' => (string) ($user->lastname ?? ''),
                'username' => (string) ($user->username ?? ''),
                'fullname' => fullname($user),
                'email' => $user->email,
                'institution' => $college !== '' ? $college : '—',
                'yearofpassing' => $yearofpassing,
                'department' => $userdepartment !== '' ? $userdepartment : '—',
                'url' => (new \moodle_url('/user/profile.php', ['id' => $uid]))->out(false),
                'portfolioUrl' => (new \moodle_url('/local/nexportfolio/index.php', [
                    'userid' => $uid,
                ]))->out(false),
                'lastaccess' => $user->lastaccess
                    ? userdate((int) $user->lastaccess, get_string('strftimedatetimeshort', 'langconfig'))
                    : get_string('never'),
                'platformcount' => $platformcount,
                'totalsolved' => $totalsolved,
                'totalcontests' => $totalcontests,
                'platformstats' => $platformstats,
            ];

            if (count($rows) >= $limit) {
                break;
            }
        }

        // Summary over all matched users (not only the truncated page).
        $summary = self::summary_for_users(array_keys($byuser), $byuser, $dataByUser, $platform);

        return array_merge([
            'generated' => time(),
            'rows' => $rows,
            'summary' => $summary,
            'total' => $summary['connectedlearners'],
        ], $meta);
    }

    /**
     * @param int[] $userids
     * @param array $byuser userid => [platform => handle row]
     * @param array $dataByUser
     * @param string $platform
     * @return array
     */
    private static function summary_for_users(
        array $userids,
        array $byuser,
        array $dataByUser,
        string $platform
    ): array {
        $connected = 0;
        $links = 0;
        $solved = 0;
        $contests = 0;
        $easy = 0;
        $medium = 0;
        $hard = 0;
        foreach ($userids as $uid) {
            $uid = (int) $uid;
            $plats = $byuser[$uid] ?? [];
            if ($platform !== '') {
                if (empty($plats[$platform])) {
                    continue;
                }
                $plats = [$platform => $plats[$platform]];
            }
            if (!$plats) {
                continue;
            }
            $connected++;
            $links += count($plats);
            foreach ($plats as $key => $h) {
                $d = $dataByUser[$uid][$key] ?? null;
                $m = self::platform_metrics($h, $d);
                $solved += (int) $m['solved'];
                $contests += (int) $m['contests'];
                $easy += (int) $m['easy'];
                $medium += (int) $m['medium'];
                $hard += (int) $m['hard'];
            }
        }
        return [
            'connectedlearners' => $connected,
            'platformlinks' => $links,
            'totalsolved' => $solved,
            'totalcontests' => $contests,
            'totaleasy' => $easy,
            'totalmedium' => $medium,
            'totalhard' => $hard,
        ];
    }

    /**
     * @return array
     */
    private static function empty_summary(): array {
        return [
            'connectedlearners' => 0,
            'platformlinks' => 0,
            'totalsolved' => 0,
            'totalcontests' => 0,
            'totaleasy' => 0,
            'totalmedium' => 0,
            'totalhard' => 0,
        ];
    }

    /**
     * @param int $cohortid
     * @param string $platform
     * @param string $search
     * @param array $labels
     * @param array $columns
     * @return array
     */
    private static function empty_payload(
        int $cohortid,
        string $platform,
        string $search,
        array $labels,
        array $columns = []
    ): array {
        if (!$columns) {
            $columns = self::visible_platform_columns($platform, $labels);
        }
        $platformoptions = [];
        foreach ($labels as $key => $label) {
            $platformoptions[] = ['id' => $key, 'name' => $label];
        }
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
            'platforms' => $platformoptions,
            'platformcolumns' => $columns,
            'selectedcohortid' => $cohortid,
            'selectedplatform' => $platform,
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
     * Force-refresh NexPortfolio platform caches for learners matching the report filters.
     * Processes in batches so the browser can poll until done.
     *
     * @param int $cohortid
     * @param string $platform
     * @param string $search
     * @param string $institution
     * @param string $year
     * @param string $department
     * @param int $offset
     * @param int $batchsize
     * @return array{available:int,total:int,processed:int,refreshed:int,failed:int,skipped:int,nextOffset:int,done:int,message:string}
     */
    public static function refresh_learners(
        int $cohortid = 0,
        string $platform = '',
        string $search = '',
        string $institution = '',
        string $year = '',
        string $department = '',
        int $offset = 0,
        int $batchsize = 20
    ): array {
        global $CFG, $DB;

        $empty = [
            'available' => 0,
            'total' => 0,
            'processed' => 0,
            'refreshed' => 0,
            'failed' => 0,
            'skipped' => 0,
            'nextOffset' => 0,
            'done' => 1,
            'message' => get_string('portfoliorefreshunavailable', 'local_nexreports'),
        ];

        if (!self::available()) {
            return $empty;
        }

        if (!class_exists('\\local_nexportfolio\\local\\fetcher')) {
            $fetcherpath = $CFG->dirroot . '/local/nexportfolio/classes/local/fetcher.php';
            if (is_readable($fetcherpath)) {
                require_once($CFG->dirroot . '/local/nexportfolio/lib.php');
            }
        }
        if (!class_exists('\\local_nexportfolio\\local\\fetcher')) {
            return $empty;
        }

        if (class_exists('\\core_php_time_limit')) {
            \core_php_time_limit::raise(300);
        }
        raise_memory_limit(MEMORY_EXTRA);

        $batchsize = max(1, min(50, $batchsize));
        $offset = max(0, $offset);
        $handles = self::scoped_handles($cohortid, $platform, $search, $institution, $year, $department);
        $total = count($handles);
        if ($total < 1) {
            return [
                'available' => 1,
                'total' => 0,
                'processed' => 0,
                'refreshed' => 0,
                'failed' => 0,
                'skipped' => 0,
                'nextOffset' => 0,
                'done' => 1,
                'message' => get_string('portfoliorefreshempty', 'local_nexreports'),
            ];
        }

        $slice = array_slice($handles, $offset, $batchsize);
        $refreshed = 0;
        $failed = 0;
        $skipped = 0;

        foreach ($slice as $row) {
            $userid = (int) $row->userid;
            $plat = (string) $row->platform;
            $handle = trim((string) $row->handle);
            if ($userid < 1 || $plat === '' || $handle === '') {
                $skipped++;
                continue;
            }
            try {
                $cached = \local_nexportfolio\local\fetcher::refresh($userid, $plat, $handle, true);
                if (!empty($cached->lasterror)) {
                    $failed++;
                } else {
                    $refreshed++;
                }
            } catch (\Throwable $e) {
                $failed++;
                debugging('nexreports portfolio refresh u' . $userid . '/' . $plat . ': ' . $e->getMessage(), DEBUG_DEVELOPER);
            }
        }

        $processed = $offset + count($slice);
        $done = $processed >= $total ? 1 : 0;
        $next = $done ? $total : $processed;

        return [
            'available' => 1,
            'total' => $total,
            'processed' => min($processed, $total),
            'refreshed' => $refreshed,
            'failed' => $failed,
            'skipped' => $skipped,
            'nextOffset' => $next,
            'done' => $done,
            'message' => $done
                ? get_string('portfoliorefreshbatchdone', 'local_nexreports', (object) [
                    'processed' => min($processed, $total),
                    'total' => $total,
                ])
                : get_string('portfoliorefreshprogress', 'local_nexreports', (object) [
                    'processed' => min($processed, $total),
                    'total' => $total,
                ]),
        ];
    }

    /**
     * Handles for connected learners in admin scope (same filters as the report).
     *
     * @param int $cohortid
     * @param string $platform
     * @param string $search
     * @param string $institution
     * @param string $year
     * @param string $department
     * @return \stdClass[]
     */
    private static function scoped_handles(
        int $cohortid,
        string $platform,
        string $search,
        string $institution,
        string $year,
        string $department
    ): array {
        global $DB;

        $platform = strtolower(trim($platform));
        $search = trim($search);
        $labels = self::platform_labels();
        if ($platform !== '' && !isset($labels[$platform])) {
            $platform = '';
        }

        $scope = access::apply_scope_filters($institution, $department);
        $institution = $scope['institution'];
        $department = $scope['department'];
        $year = trim($year);

        $params = [];
        $platformsql = '';
        if ($platform !== '') {
            $platformsql = ' AND h.platform = :platform';
            $params['platform'] = $platform;
        }

        $sql = "SELECT DISTINCT h.userid
                  FROM {local_nexportfolio_handles} h
                  JOIN {user} u ON u.id = h.userid AND u.deleted = 0 AND u.confirmed = 1
                 WHERE h.handle <> :emptyhandle" . $platformsql;
        $params['emptyhandle'] = '';
        $userids = $DB->get_fieldset_sql($sql, $params);
        $userids = array_map('intval', $userids ?: []);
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
            return [];
        }

        [$insql, $inparams] = $DB->get_in_or_equal($userids, SQL_PARAMS_NAMED, 'uid');
        $wheres = "userid {$insql} AND handle <> :emptyhandle";
        $inparams['emptyhandle'] = '';
        if ($platform !== '') {
            $wheres .= ' AND platform = :platform';
            $inparams['platform'] = $platform;
        }

        return array_values($DB->get_records_select(
            'local_nexportfolio_handles',
            $wheres,
            $inparams,
            'userid ASC, platform ASC',
            'id, userid, platform, handle'
        ) ?: []);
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
