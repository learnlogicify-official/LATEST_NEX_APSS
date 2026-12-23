<?php
// This file is part of Moodle - http://moodle.org/
/**
 * Access gate for NexReports UI and report AJAX.
 *
 * @package    local_nexreports
 * @copyright  2026 Nex Academy
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

namespace local_nexreports\local;

defined('MOODLE_INTERNAL') || die();

/**
 * Report access for site admins, college ADMIN, and department *ADMIN users.
 *
 * Tracking heartbeats stay open to every logged-in user; only report pages and
 * their AJAX endpoints call through here.
 *
 * - department "ADMIN" + institution → college-wide reports for that institution
 * - department ending with ADMIN (e.g. CSBS-ADMIN) + institution → department
 *   reports for that college's matching learner department (CSBS), all years
 * - several codes separated by comma (e.g. ECE-ADMIN,MECT-ADMIN) → reports for
 *   each of those learner departments (ECE and MECT)
 */
class access {

    /** Profile department value that grants institution-scoped reports. */
    public const INSTITUTION_ADMIN_DEPARTMENT = 'ADMIN';

    /**
     * Report capabilities granted to college / department ADMIN users without a role.
     */
    private const INSTITUTION_ADMIN_CAPS = [
        'local/nexreports:viewsite',
        'local/nexreports:viewcourse',
        'local/nexreports:viewstudents',
        'local/nexreports:export',
    ];

    /**
     * @param int|null $userid Null checks the current user
     * @return bool
     */
    public static function can_view_reports(?int $userid = null): bool {
        if (is_siteadmin($userid)) {
            return true;
        }
        return self::is_institution_admin($userid) || self::is_department_admin($userid);
    }

    /**
     * Whether the user is an institution-scoped college admin (department ADMIN).
     *
     * Site administrators are not treated as institution admins here even if their
     * profile department is ADMIN — they keep full site-wide access.
     *
     * @param int|null $userid
     * @return bool
     */
    public static function is_institution_admin(?int $userid = null): bool {
        if (is_siteadmin($userid)) {
            return false;
        }
        $user = self::resolve_user($userid);
        if (!$user) {
            return false;
        }
        $department = trim((string) ($user->department ?? ''));
        $institution = trim((string) ($user->institution ?? ''));
        return $department !== ''
            && strcasecmp($department, self::INSTITUTION_ADMIN_DEPARTMENT) === 0
            && $institution !== '';
    }

    /**
     * Department-scoped admin: profile department ends with ADMIN (e.g. CSBS-ADMIN),
     * or a comma-separated list of those codes (e.g. ECE-ADMIN,MECT-ADMIN).
     *
     * Exact "ADMIN" is college-wide ({@see is_institution_admin}), not department.
     *
     * @param int|null $userid
     * @return bool
     */
    public static function is_department_admin(?int $userid = null): bool {
        return self::scoped_departments($userid) !== [];
    }

    /**
     * Learner department names this viewer is limited to.
     *
     * Empty means unrestricted or college-wide ADMIN.
     * CSBS-ADMIN → [CSBS]
     * ECE-ADMIN,MECT-ADMIN → [ECE, MECT]
     *
     * @param int|null $userid
     * @return string[]
     */
    public static function scoped_departments(?int $userid = null): array {
        if (is_siteadmin($userid)) {
            return [];
        }
        if (self::is_institution_admin($userid)) {
            return [];
        }
        $user = self::resolve_user($userid);
        if (!$user) {
            return [];
        }
        $department = trim((string) ($user->department ?? ''));
        $institution = trim((string) ($user->institution ?? ''));
        if ($department === '' || $institution === '') {
            return [];
        }
        if (strcasecmp($department, self::INSTITUTION_ADMIN_DEPARTMENT) === 0) {
            return [];
        }

        $out = [];
        foreach (preg_split('/\s*,\s*/', $department) ?: [] as $part) {
            $part = trim((string) $part);
            if ($part === '' || strcasecmp($part, self::INSTITUTION_ADMIN_DEPARTMENT) === 0) {
                continue;
            }
            if (!preg_match('/^(.+?)[\s\-_]*ADMIN$/i', $part, $matches)) {
                continue;
            }
            $target = trim((string) $matches[1], " \t\n\r\0\x0B\-_");
            if ($target === '') {
                continue;
            }
            $key = \core_text::strtolower($target);
            if (!isset($out[$key])) {
                $out[$key] = $target;
            }
        }
        return array_values($out);
    }

    /**
     * Learner department name this viewer is limited to, or null when unrestricted,
     * college-wide, or covering more than one department.
     *
     * CSBS-ADMIN → CSBS
     * ECE-ADMIN,MECT-ADMIN → null (use {@see scoped_departments()})
     *
     * @param int|null $userid
     * @return string|null
     */
    public static function scoped_department(?int $userid = null): ?string {
        $departments = self::scoped_departments($userid);
        if (count($departments) !== 1) {
            return null;
        }
        return $departments[0];
    }

    /**
     * Institution name to scope report data to, or null for unrestricted (site admin).
     *
     * Applies to both college ADMIN and department *ADMIN viewers.
     *
     * @param int|null $userid
     * @return string|null
     */
    public static function scoped_institution(?int $userid = null): ?string {
        if (is_siteadmin($userid)) {
            return null;
        }
        if (!self::is_institution_admin($userid) && !self::is_department_admin($userid)) {
            return null;
        }
        $user = self::resolve_user($userid);
        if (!$user) {
            return null;
        }
        $institution = trim((string) ($user->institution ?? ''));
        return $institution !== '' ? $institution : null;
    }

    /**
     * @param int|null $userid
     * @return bool
     */
    public static function is_scoped(?int $userid = null): bool {
        return self::scoped_institution($userid) !== null;
    }

    /**
     * Stable cache-key fragment for the current viewer scope.
     *
     * @return string Empty for site-wide viewers
     */
    public static function scope_cache_suffix(): string {
        $institution = self::scoped_institution();
        if ($institution === null) {
            return '';
        }
        $suffix = '_i' . substr(sha1(\core_text::strtolower($institution)), 0, 12);
        $departments = self::scoped_departments();
        if ($departments) {
            $keys = array_map(static function (string $name): string {
                return \core_text::strtolower($name);
            }, $departments);
            sort($keys);
            $suffix .= '_d' . substr(sha1(implode("\0", $keys)), 0, 12);
        }
        return $suffix;
    }

    /**
     * SQL fragment limiting a user-id column to the viewer's institution
     * (and department when department-scoped).
     *
     * @param string $useridcolumn Qualified userid column (e.g. u.id, l.userid)
     * @param string $prefix Unique named-parameter prefix
     * @return array{0:string,1:array}
     */
    public static function institution_sql(string $useridcolumn, string $prefix = 'inst'): array {
        global $DB;

        $institution = self::scoped_institution();
        if ($institution === null) {
            return ['', []];
        }

        $alias = $prefix . 'u';
        $param = $prefix . 'name';
        $params = [$param => $institution];
        [$deptsql, $deptparams] = self::department_match_sql("$alias.department", $prefix . 'dept', self::scoped_departments());
        $params += $deptparams;
        $deptsql = $deptsql !== '' ? ' AND ' . $deptsql : '';

        $sql = " AND EXISTS (
                    SELECT 1
                      FROM {user} $alias
                     WHERE $alias.id = $useridcolumn
                       AND " . $DB->sql_equal("$alias.institution", ':' . $param, false) . "
                       $deptsql
                )";
        return [$sql, $params];
    }

    /**
     * Whether a target user belongs to the viewer's institution / department scope.
     *
     * @param int $userid
     * @return bool
     */
    public static function user_in_scope(int $userid): bool {
        global $DB;

        if ($userid <= 0) {
            return true;
        }
        $institution = self::scoped_institution();
        if ($institution === null) {
            return true;
        }
        $record = $DB->get_record('user', ['id' => $userid], 'institution, department');
        if (!$record) {
            return false;
        }
        if (strcasecmp(trim((string) ($record->institution ?? '')), $institution) !== 0) {
            return false;
        }
        $departments = self::scoped_departments();
        if (!$departments) {
            return true;
        }
        $learnerdept = \core_text::strtolower(trim((string) ($record->department ?? '')));
        foreach ($departments as $department) {
            if ($learnerdept === \core_text::strtolower($department)) {
                return true;
            }
        }
        return false;
    }

    /**
     * Drop user ids that are outside the viewer's institution / department.
     *
     * @param int[] $userids
     * @return int[]
     */
    public static function filter_userids(array $userids): array {
        global $DB;

        $institution = self::scoped_institution();
        if ($institution === null || !$userids) {
            return array_values(array_unique(array_map('intval', $userids)));
        }

        $userids = array_values(array_unique(array_filter(array_map('intval', $userids))));
        if (!$userids) {
            return [];
        }

        [$insql, $params] = $DB->get_in_or_equal($userids, SQL_PARAMS_NAMED, 'fu');
        $params['inst'] = $institution;
        $sql = "SELECT id
                  FROM {user}
                 WHERE id $insql
                   AND " . $DB->sql_equal('institution', ':inst', false);
        [$deptsql, $deptparams] = self::department_match_sql('department', 'fudept', self::scoped_departments());
        if ($deptsql !== '') {
            $sql .= ' AND ' . $deptsql;
            $params += $deptparams;
        }
        return array_map('intval', $DB->get_fieldset_sql($sql, $params));
    }

    /**
     * @param int $userid
     * @throws \required_capability_exception
     */
    public static function require_user_in_scope(int $userid): void {
        if (self::user_in_scope($userid)) {
            return;
        }
        throw new \required_capability_exception(
            \context_system::instance(),
            'local/nexreports:viewsite',
            'nopermissions',
            ''
        );
    }

    /**
     * Capability check that also grants college / department ADMIN the core report caps.
     *
     * @param string $capability
     * @param \context|null $context
     * @return bool
     */
    public static function has_capability(string $capability, $context = null): bool {
        $context = $context ?? \context_system::instance();
        if (has_capability($capability, $context)) {
            return true;
        }
        if (!self::is_institution_admin() && !self::is_department_admin()) {
            return false;
        }
        return in_array($capability, self::INSTITUTION_ADMIN_CAPS, true);
    }

    /**
     * @param string $capability
     * @param \context|null $context
     * @throws \required_capability_exception
     */
    public static function require_capability(string $capability, $context = null): void {
        $context = $context ?? \context_system::instance();
        if (self::has_capability($capability, $context)) {
            return;
        }
        require_capability($capability, $context);
    }

    /**
     * @throws \required_capability_exception
     */
    public static function require_reports(): void {
        if (self::can_view_reports()) {
            return;
        }
        throw new \required_capability_exception(
            \context_system::instance(),
            'local/nexreports:viewsite',
            'nopermissions',
            ''
        );
    }

    /**
     * Apply college / department scope to cascade filter values.
     *
     * @param string $institution
     * @param string $department
     * @return array{showcollege:bool,showdepartment:bool,institution:string,department:string}
     */
    public static function apply_scope_filters(string $institution = '', string $department = ''): array {
        $scopedinst = self::scoped_institution();
        $scopeddepts = self::scoped_departments();
        $showcollege = ($scopedinst === null);
        // One department is locked. Several departments stay choosable, limited to that list.
        $showdepartment = (count($scopeddepts) !== 1);
        if ($scopedinst !== null) {
            $institution = $scopedinst;
        } else {
            $institution = trim($institution);
        }
        if (count($scopeddepts) === 1) {
            $department = $scopeddepts[0];
        } else {
            $department = trim($department);
            if ($scopeddepts && $department !== '') {
                $allowed = false;
                foreach ($scopeddepts as $scopeddept) {
                    if (strcasecmp($department, $scopeddept) === 0) {
                        $department = $scopeddept;
                        $allowed = true;
                        break;
                    }
                }
                if (!$allowed) {
                    $department = '';
                }
            }
        }
        return [
            'showcollege' => $showcollege,
            'showdepartment' => $showdepartment,
            'institution' => $institution,
            'department' => $department,
            'departments' => $scopeddepts,
        ];
    }

    /**
     * Department dropdown for a scoped viewer.
     *
     * One department is a locked single option. Several departments are the allowed choices.
     * An empty list means the caller should load departments from learner profiles.
     *
     * @param string[] $scopeddepartments
     * @param bool $showdepartment
     * @param string $department Currently selected department
     * @return array<int,array{id:string,name:string}>|null Null when the caller should search profiles
     */
    public static function scoped_department_options(
        array $scopeddepartments,
        bool $showdepartment,
        string $department
    ): ?array {
        if (!$showdepartment && $department !== '') {
            return [['id' => $department, 'name' => $department]];
        }
        if ($scopeddepartments) {
            $options = [];
            foreach ($scopeddepartments as $name) {
                $options[] = ['id' => $name, 'name' => $name];
            }
            return $options;
        }
        return null;
    }

    /**
     * Case-insensitive match of a department column against one or more names.
     *
     * @param string $column
     * @param string $prefix
     * @param string[] $departments Empty = no constraint
     * @return array{0:string,1:array}
     */
    public static function department_match_sql(string $column, string $prefix, array $departments): array {
        global $DB;

        $departments = array_values(array_filter(array_map('trim', $departments), static function (string $name): bool {
            return $name !== '';
        }));
        if (!$departments) {
            return ['', []];
        }
        if (count($departments) === 1) {
            $param = $prefix;
            return [
                $DB->sql_equal($column, ':' . $param, false),
                [$param => $departments[0]],
            ];
        }

        $parts = [];
        $params = [];
        foreach ($departments as $i => $name) {
            $param = $prefix . $i;
            $parts[] = $DB->sql_equal($column, ':' . $param, false);
            $params[$param] = $name;
        }
        return ['(' . implode(' OR ', $parts) . ')', $params];
    }

    /**
     * @param int|null $userid
     * @return \stdClass|null
     */
    private static function resolve_user(?int $userid): ?\stdClass {
        global $DB, $USER;

        if ($userid === null || $userid === 0 || (isloggedin() && (int) $USER->id === $userid)) {
            if (!isloggedin() || isguestuser()) {
                return null;
            }
            // Prefer live profile fields from $USER when present.
            if (isset($USER->department) && isset($USER->institution)) {
                return $USER;
            }
            $userid = (int) $USER->id;
        }

        $record = $DB->get_record('user', ['id' => $userid], 'id, department, institution, deleted');
        if (!$record || !empty($record->deleted)) {
            return null;
        }
        return $record;
    }
}
