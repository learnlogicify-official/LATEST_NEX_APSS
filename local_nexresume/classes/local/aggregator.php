<?php
// This file is part of Moodle - http://moodle.org/
/**
 * Collect resume data from Nex plugins and Moodle profile.
 *
 * @package    local_nexresume
 * @copyright  2026 Nex Academy
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

namespace local_nexresume\local;

defined('MOODLE_INTERNAL') || die();

/**
 * Platform data aggregator for resume builder.
 */
class aggregator {

    /** @var int Maximum projects on the exported resume. */
    public const MAX_RESUME_PROJECTS = 3;

    /** @var int Maximum entries in one project's tech stack line. */
    private const MAX_STACK_ITEMS = 6;

    /** @var array<string, string> Submission tables (table => status column value for a pass). */
    private const SUBMISSION_TABLES = [
        'local_learnlogic_submission' => 'ACCEPTED',
        'local_nexcodelab_submission' => 'ACCEPTED',
        'local_nexcontest_submission' => 'ACCEPTED',
        'local_nexbattleground_sub' => 'ACCEPTED',
    ];

    /** @var string[] GitHub linguist entries that are build files, not skills. */
    private const IGNORED_LANGUAGES = [
        'makefile', 'procfile', 'batchfile', 'cmake', 'roff', 'smarty', 'mustache', 'handlebars',
        'ejs', 'twig', 'blade', 'starlark', 'm4', 'meson', 'nix', 'qmake', 'xslt',
    ];

    /** @var array<string, array{0:string, 1:string}> GitHub topic slug => [skill group, display label]. */
    private const TOPIC_MAP = [
        'react' => ['frameworks', 'React.js'],
        'reactjs' => ['frameworks', 'React.js'],
        'react-native' => ['frameworks', 'React Native'],
        'nextjs' => ['frameworks', 'Next.js'],
        'vue' => ['frameworks', 'Vue.js'],
        'vuejs' => ['frameworks', 'Vue.js'],
        'nuxt' => ['frameworks', 'Nuxt.js'],
        'angular' => ['frameworks', 'Angular'],
        'svelte' => ['frameworks', 'Svelte'],
        'nodejs' => ['frameworks', 'Node.js'],
        'node' => ['frameworks', 'Node.js'],
        'express' => ['frameworks', 'Express.js'],
        'expressjs' => ['frameworks', 'Express.js'],
        'nestjs' => ['frameworks', 'NestJS'],
        'django' => ['frameworks', 'Django'],
        'django-rest-framework' => ['frameworks', 'Django REST Framework'],
        'flask' => ['frameworks', 'Flask'],
        'fastapi' => ['frameworks', 'FastAPI'],
        'streamlit' => ['frameworks', 'Streamlit'],
        'spring' => ['frameworks', 'Spring'],
        'spring-boot' => ['frameworks', 'Spring Boot'],
        'springboot' => ['frameworks', 'Spring Boot'],
        'laravel' => ['frameworks', 'Laravel'],
        'rails' => ['frameworks', 'Ruby on Rails'],
        'ruby-on-rails' => ['frameworks', 'Ruby on Rails'],
        'dotnet' => ['frameworks', '.NET'],
        'aspnet' => ['frameworks', 'ASP.NET'],
        'aspnetcore' => ['frameworks', 'ASP.NET Core'],
        'flutter' => ['frameworks', 'Flutter'],
        'android' => ['frameworks', 'Android'],
        'jetpack-compose' => ['frameworks', 'Jetpack Compose'],
        'tailwindcss' => ['frameworks', 'Tailwind CSS'],
        'tailwind' => ['frameworks', 'Tailwind CSS'],
        'bootstrap' => ['frameworks', 'Bootstrap'],
        'jquery' => ['frameworks', 'jQuery'],
        'redux' => ['frameworks', 'Redux'],
        'graphql' => ['frameworks', 'GraphQL'],
        'tensorflow' => ['frameworks', 'TensorFlow'],
        'pytorch' => ['frameworks', 'PyTorch'],
        'keras' => ['frameworks', 'Keras'],
        'scikit-learn' => ['frameworks', 'scikit-learn'],
        'sklearn' => ['frameworks', 'scikit-learn'],
        'pandas' => ['frameworks', 'Pandas'],
        'numpy' => ['frameworks', 'NumPy'],
        'opencv' => ['frameworks', 'OpenCV'],
        'langchain' => ['frameworks', 'LangChain'],
        'huggingface' => ['frameworks', 'Hugging Face'],
        'transformers' => ['frameworks', 'Hugging Face Transformers'],
        'selenium' => ['frameworks', 'Selenium'],
        'socket-io' => ['frameworks', 'Socket.IO'],
        'electron' => ['frameworks', 'Electron'],
        'docker' => ['tools', 'Docker'],
        'kubernetes' => ['tools', 'Kubernetes'],
        'k8s' => ['tools', 'Kubernetes'],
        'aws' => ['tools', 'AWS'],
        'gcp' => ['tools', 'Google Cloud'],
        'google-cloud' => ['tools', 'Google Cloud'],
        'azure' => ['tools', 'Azure'],
        'firebase' => ['tools', 'Firebase'],
        'supabase' => ['tools', 'Supabase'],
        'mongodb' => ['tools', 'MongoDB'],
        'mongoose' => ['tools', 'MongoDB'],
        'mysql' => ['tools', 'MySQL'],
        'postgresql' => ['tools', 'PostgreSQL'],
        'postgres' => ['tools', 'PostgreSQL'],
        'sqlite' => ['tools', 'SQLite'],
        'redis' => ['tools', 'Redis'],
        'github-actions' => ['tools', 'GitHub Actions'],
        'jenkins' => ['tools', 'Jenkins'],
        'terraform' => ['tools', 'Terraform'],
        'linux' => ['tools', 'Linux'],
        'nginx' => ['tools', 'Nginx'],
        'heroku' => ['tools', 'Heroku'],
        'vercel' => ['tools', 'Vercel'],
        'netlify' => ['tools', 'Netlify'],
        'jupyter' => ['tools', 'Jupyter'],
        'jupyter-notebook' => ['tools', 'Jupyter'],
        'postman' => ['tools', 'Postman'],
        'figma' => ['tools', 'Figma'],
        'moodle' => ['tools', 'Moodle'],
    ];

    /**
     * Build default resume payload from all available sources.
     *
     * @param int $userid
     * @return array
     */
    public static function collect(int $userid): array {
        global $CFG, $DB;

        $user = $DB->get_record('user', ['id' => $userid], '*', MUST_EXIST);
        require_once($CFG->dirroot . '/user/profile/lib.php');
        profile_load_data($user);

        $contact = self::contact_defaults($user);
        $education = self::education_defaults($user);
        $skills = self::skills_bundle($userid);
        $projects = self::default_projects($userid);
        $platforms = self::competitive_lines($userid);
        $sources = self::source_flags($userid);

        return [
            'template' => templates::DEFAULT,
            'contact' => $contact,
            'objective' => '',
            'education' => [$education],
            'skills' => $skills,
            'projects' => $projects,
            'platforms' => $platforms,
            'certifications' => [],
            'achievements' => [],
            'volunteering' => [],
            'sections' => [
                'objective' => false,
                'education' => true,
                'projects' => count($projects) > 0,
                'skills' => self::has_skill_content($skills),
                'certifications' => false,
                'competitive' => count($platforms) > 0,
                'achievements' => false,
                'volunteering' => false,
            ],
            'sources' => $sources,
            'meta' => [
                'completeness' => self::completeness($contact, $education, $skills, $projects, $platforms),
            ],
        ];
    }

    /**
     * Everything the builder's NexPortfolio pickers need, in one payload.
     *
     * @param int $userid
     * @return array
     */
    public static function sources_payload(int $userid): array {
        global $CFG;
        return [
            'platforms' => self::competitive_entries($userid),
            'projects' => self::project_catalogue($userid),
            'skills' => self::skill_suggestions($userid),
            'portfoliourl' => file_exists($CFG->dirroot . '/local/nexportfolio/index.php')
                ? (new \moodle_url('/local/nexportfolio/index.php'))->out(false)
                : '',
        ];
    }

    /**
     * @param \stdClass $user
     * @return array
     */
    private static function contact_defaults(\stdClass $user): array {
        $github = '';
        if (file_exists(__DIR__ . '/../../../nexportfolio/classes/local/github.php')) {
            require_once(__DIR__ . '/../../../nexportfolio/classes/local/github.php');
            if (class_exists('\local_nexportfolio\local\github')) {
                $profile = \local_nexportfolio\local\github::get_profile((int) $user->id);
                if ($profile && !empty($profile->github_login)) {
                    $github = (string) $profile->github_login;
                }
            }
        }
        if ($github === '' && self::load_portfolio_lib() && function_exists('local_nexportfolio_get_handles')) {
            $handles = local_nexportfolio_get_handles((int) $user->id);
            if (!empty($handles['github']->handle)) {
                $github = (string) $handles['github']->handle;
            }
        }

        $location = trim((string) ($user->city ?? ''));
        if ($location !== '' && !empty($user->country)) {
            $country = get_string($user->country, 'countries');
            if ($country && stripos($location, $country) === false) {
                $location .= ', ' . $country;
            }
        }
        if ($location === '' && !empty($user->institution)) {
            $location = trim((string) $user->institution);
        }

        return [
            'fullname' => fullname($user),
            'email' => (string) ($user->email ?? ''),
            'phone' => trim((string) ($user->phone1 ?? '')),
            'location' => $location,
            'linkedin' => '',
            'github' => $github,
            'portfolio' => '',
        ];
    }

    /**
     * @param \stdClass $user
     * @return array
     */
    private static function education_defaults(\stdClass $user): array {
        $school = trim((string) ($user->institution ?? ''));
        $degree = trim((string) ($user->department ?? ''));
        $dates = '';
        // profile_load_data() sets profile_field_* properties on the user object.
        if (!empty($user->profile_field_passtext)) {
            $dates = trim((string) $user->profile_field_passtext);
        } else if (!empty($user->profile['passtext'])) {
            $dates = trim((string) $user->profile['passtext']);
        }

        return [
            'school' => $school,
            'degree' => $degree,
            'dates' => $dates,
            'gpa' => '',
            'coursework' => '',
        ];
    }

    // ------------------------------------------------------------------ skills

    /**
     * Default skill groups for a brand-new resume, built only from real data.
     *
     * @param int $userid
     * @return array
     */
    private static function skills_bundle(int $userid): array {
        $suggest = self::skill_suggestions($userid);
        $pick = static function (array $rows): array {
            return array_map(static function (array $row): string {
                return $row['name'];
            }, $rows);
        };

        $languages = $pick($suggest['languages']);
        $frameworks = $pick($suggest['frameworks']);
        $tools = $pick($suggest['tools']);
        $fundamentals = [];

        if (class_exists('\local_nexprofile\local\profile')) {
            foreach (\local_nexprofile\local\profile::languages($userid) as $row) {
                $name = self::clean_language_name((string) ($row['name'] ?? ''));
                if ($name !== '' && !in_array($name, $languages, true)) {
                    $languages[] = $name;
                }
            }
            foreach (\local_nexprofile\local\profile::skills($userid) as $row) {
                $fundamentals[] = (string) ($row['name'] ?? '');
            }
        }

        if (!$fundamentals) {
            $fundamentals = ['DSA', 'Object-Oriented Programming (OOPS)', 'Debugging'];
        }

        return [
            'languages' => self::join_list($languages),
            'frameworks' => self::join_list($frameworks),
            'tools' => self::join_list($tools),
            'fundamentals' => self::join_list($fundamentals),
        ];
    }

    /**
     * Skill suggestions grouped like the resume's skill rows.
     *
     * Languages come from the student's synced GitHub projects and from the
     * languages they actually submitted code in on this site. Frameworks and
     * tools come from project topics and linguist entries such as Dockerfile.
     *
     * @param int $userid
     * @return array{languages: array, frameworks: array, tools: array}
     */
    public static function skill_suggestions(int $userid): array {
        $groups = ['languages' => [], 'frameworks' => [], 'tools' => []];

        $add = static function (string $group, string $name, string $source, int $count = 0) use (&$groups): void {
            $key = strtolower($name);
            if (!isset($groups[$group][$key])) {
                $groups[$group][$key] = ['name' => $name, 'sources' => [], 'projects' => 0, 'submissions' => 0];
            }
            if (!in_array($source, $groups[$group][$key]['sources'], true)) {
                $groups[$group][$key]['sources'][] = $source;
            }
            if ($source === 'projects') {
                $groups[$group][$key]['projects']++;
            } else {
                $groups[$group][$key]['submissions'] += $count;
            }
        };

        foreach (self::portfolio_project_rows($userid) as $p) {
            $seen = [];
            foreach (self::stack_entries($p) as [$group, $name]) {
                if (isset($seen[$group . '|' . $name])) {
                    continue;
                }
                $seen[$group . '|' . $name] = true;
                $add($group, $name, 'projects');
            }
        }

        foreach (self::platform_languages($userid) as $name => $count) {
            $add('languages', $name, 'platform', $count);
        }

        if (self::has_github($userid)) {
            $add('tools', 'Git', 'projects');
            $add('tools', 'GitHub', 'projects');
        }

        foreach ($groups as $group => $rows) {
            $rows = array_values($rows);
            usort($rows, static function (array $a, array $b): int {
                $wa = $a['projects'] * 10 + $a['submissions'];
                $wb = $b['projects'] * 10 + $b['submissions'];
                return $wb <=> $wa ?: strcasecmp($a['name'], $b['name']);
            });
            $groups[$group] = $rows;
        }
        return $groups;
    }

    /**
     * Languages the student has submitted code in across Nex practice plugins.
     *
     * @param int $userid
     * @return array<string, int> Display name => submission count, most used first.
     */
    public static function platform_languages(int $userid): array {
        global $DB;

        $dbman = $DB->get_manager();
        $counts = [];
        foreach (array_keys(self::SUBMISSION_TABLES) as $table) {
            if (!$dbman->table_exists($table)) {
                continue;
            }
            $rs = $DB->get_recordset_sql(
                "SELECT language, COUNT(1) AS total
                   FROM {" . $table . "}
                  WHERE userid = :userid
               GROUP BY language",
                ['userid' => $userid]
            );
            foreach ($rs as $row) {
                $name = self::clean_language_name((string) $row->language);
                if ($name === '') {
                    continue;
                }
                $counts[$name] = ($counts[$name] ?? 0) + (int) $row->total;
            }
            $rs->close();
        }
        arsort($counts);
        return $counts;
    }

    /**
     * @param int $userid
     * @return bool
     */
    private static function has_github(int $userid): bool {
        global $DB;
        $dbman = $DB->get_manager();
        if ($dbman->table_exists('local_nexportfolio_projects')
                && $DB->record_exists('local_nexportfolio_projects', ['userid' => $userid])) {
            return true;
        }
        return $dbman->table_exists('local_nexportfolio_handles')
            && $DB->record_exists('local_nexportfolio_handles', ['userid' => $userid, 'platform' => 'github']);
    }

    /**
     * Tech stack entries for one portfolio project, as [group, label] pairs.
     *
     * Languages are ordered by share of the codebase; recognised GitHub topics
     * add frameworks and tools.
     *
     * @param array $p Exported NexPortfolio project row.
     * @return array<int, array{0:string, 1:string}>
     */
    private static function stack_entries(array $p): array {
        $out = [];
        $push = static function (array $entry) use (&$out): void {
            foreach ($out as $existing) {
                if (strcasecmp($existing[1], $entry[1]) === 0) {
                    return;
                }
            }
            $out[] = $entry;
        };

        $langs = is_array($p['languages'] ?? null) ? $p['languages'] : [];
        usort($langs, static function ($a, $b): int {
            $pa = is_array($a) ? (float) ($a['pct'] ?? $a['bytes'] ?? 0) : 0;
            $pb = is_array($b) ? (float) ($b['pct'] ?? $b['bytes'] ?? 0) : 0;
            return $pb <=> $pa;
        });
        foreach ($langs as $item) {
            $raw = is_array($item) ? (string) ($item['name'] ?? '') : (is_string($item) ? $item : '');
            $entry = self::classify_language($raw);
            if ($entry) {
                $push($entry);
            }
        }
        if (!$out && !empty($p['primary_language'])) {
            $entry = self::classify_language((string) $p['primary_language']);
            if ($entry) {
                $push($entry);
            }
        }

        $topics = is_array($p['topics'] ?? null) ? $p['topics'] : [];
        foreach ($topics as $topic) {
            $slug = strtolower(trim((string) $topic));
            if (isset(self::TOPIC_MAP[$slug])) {
                $push(self::TOPIC_MAP[$slug]);
            }
        }

        return $out;
    }

    /**
     * Place a GitHub linguist name into a skill group.
     *
     * @param string $raw
     * @return array{0:string, 1:string}|null
     */
    private static function classify_language(string $raw): ?array {
        $name = self::clean_language_name($raw);
        if ($name === '' || in_array(strtolower($name), self::IGNORED_LANGUAGES, true)) {
            return null;
        }
        switch (strtolower($name)) {
            case 'jupyter notebook':
                return ['tools', 'Jupyter'];
            case 'dockerfile':
                return ['tools', 'Docker'];
            case 'hcl':
                return ['tools', 'Terraform'];
        }
        return ['languages', $name];
    }

    /**
     * @param string $name
     * @return string
     */
    private static function clean_language_name(string $name): string {
        $name = trim($name);
        if ($name === '' || preg_match('/^\d+$/', $name)) {
            return '';
        }
        $name = preg_replace('/\s*\(\d+\)\s*$/', '', $name) ?? $name;
        $key = strtolower($name);
        $map = [
            'python3' => 'Python',
            'python' => 'Python',
            'py' => 'Python',
            'cpp' => 'C++',
            'c++' => 'C++',
            'c' => 'C',
            'java' => 'Java',
            'javascript' => 'JavaScript',
            'js' => 'JavaScript',
            'node' => 'JavaScript',
            'nodejs' => 'JavaScript',
            'typescript' => 'TypeScript',
            'ts' => 'TypeScript',
            'csharp' => 'C#',
            'c#' => 'C#',
            'go' => 'Go',
            'golang' => 'Go',
            'rust' => 'Rust',
            'php' => 'PHP',
            'sql' => 'SQL',
            'mysql' => 'SQL',
            'r' => 'R',
            'html' => 'HTML',
            'css' => 'CSS',
            'scss' => 'SCSS',
        ];
        if (isset($map[$key])) {
            return $map[$key];
        }
        // Judge keys often carry a version suffix: cpp17, python3.11, java21.
        if (preg_match('/^(cpp|python|java|c)[\d.]+$/', $key, $m)) {
            return $map[$m[1]];
        }
        return $name === $key ? ucfirst($name) : $name;
    }

    // ---------------------------------------------------------------- projects

    /**
     * Top projects pre-selected for a brand-new resume.
     *
     * @param int $userid
     * @return array
     */
    private static function default_projects(int $userid): array {
        $out = [];
        foreach (self::project_catalogue($userid) as $entry) {
            if (count($out) >= self::MAX_RESUME_PROJECTS) {
                break;
            }
            if (!empty($entry['fork'])) {
                continue;
            }
            $out[] = self::resume_project($entry, true);
        }
        return $out;
    }

    /**
     * GitHub repositories synced in NexPortfolio, ready for the project picker.
     *
     * Each entry carries the resume fields (name, url, stack, date, bullets) plus
     * display-only fields the picker uses (stars, language, pinned, fork, summary).
     *
     * @param int $userid
     * @return array
     */
    public static function project_catalogue(int $userid): array {
        $out = [];
        foreach (self::portfolio_project_rows($userid) as $p) {
            $stack = array_map(static function (array $entry): string {
                return $entry[1];
            }, array_slice(self::stack_entries($p), 0, self::MAX_STACK_ITEMS));

            $summary = trim(preg_replace('/\s+/', ' ', strip_tags((string) ($p['description'] ?? ''))) ?? '');
            if (\core_text::strlen($summary) > 140) {
                $summary = rtrim(\core_text::substr($summary, 0, 137)) . '…';
            }

            $out[] = [
                'id' => (int) ($p['id'] ?? 0),
                'name' => self::project_title($p),
                'url' => (string) ($p['url'] ?? ''),
                'stack' => implode(', ', $stack),
                'date' => self::format_project_date((int) ($p['lastpush'] ?? 0)),
                'bullets' => self::bullets_from_project($p),
                'stars' => (int) ($p['stars'] ?? 0),
                'language' => (string) ($p['primary_language'] ?? ''),
                'pinned' => !empty($p['pinned']),
                'fork' => !empty($p['is_fork']),
                'summary' => $summary,
            ];
        }
        return $out;
    }

    /**
     * Strip picker-only fields from a catalogue entry.
     *
     * @param array $entry
     * @param bool $included
     * @return array
     */
    public static function resume_project(array $entry, bool $included): array {
        return [
            'id' => (int) ($entry['id'] ?? 0),
            'name' => (string) ($entry['name'] ?? ''),
            'url' => (string) ($entry['url'] ?? ''),
            'stack' => (string) ($entry['stack'] ?? ''),
            'date' => (string) ($entry['date'] ?? ''),
            'bullets' => array_values((array) ($entry['bullets'] ?? [])),
            'included' => $included,
        ];
    }

    /**
     * Human title for a repo: "my-cool_app" becomes "My Cool App".
     *
     * @param array $p
     * @return string
     */
    private static function project_title(array $p): string {
        $name = trim((string) ($p['name'] ?? ''));
        if ($name === '') {
            $full = (string) ($p['fullname'] ?? '');
            $name = trim((string) substr($full, (int) strrpos($full, '/')), '/');
        }
        if ($name === '' || preg_match('/[A-Z].*[a-z]|[a-z].*[A-Z]/', $name)) {
            // Already has deliberate casing (e.g. "NexResume"); keep it.
            return str_replace(['-', '_'], ' ', $name);
        }
        return ucwords(str_replace(['-', '_'], ' ', $name));
    }

    /**
     * Load GitHub/portfolio projects from NexPortfolio tables (no lib.php required).
     *
     * @param int $userid
     * @return array
     */
    private static function portfolio_project_rows(int $userid): array {
        global $CFG, $DB;

        if (!$DB->get_manager()->table_exists('local_nexportfolio_projects')) {
            return [];
        }
        $records = $DB->get_records(
            'local_nexportfolio_projects',
            ['userid' => $userid],
            'pinned DESC, stars DESC, lastpush DESC'
        );
        if (!$records) {
            return [];
        }

        $classfile = $CFG->dirroot . '/local/nexportfolio/classes/local/projects.php';
        if (file_exists($classfile)) {
            require_once($classfile);
        }
        $out = [];
        foreach ($records as $row) {
            if (class_exists('\local_nexportfolio\local\projects')) {
                $out[] = \local_nexportfolio\local\projects::export_row($row);
                continue;
            }
            $langs = json_decode($row->languages_json ?? '[]', true);
            $topics = json_decode($row->topics_json ?? '[]', true);
            $out[] = [
                'id' => (int) $row->id,
                'name' => (string) ($row->name ?? ''),
                'fullname' => (string) ($row->fullname ?? $row->name ?? ''),
                'url' => (string) ($row->url ?? ''),
                'description' => (string) ($row->description ?? ''),
                'readme' => (string) ($row->readme ?? ''),
                'primary_language' => (string) ($row->primary_language ?? ''),
                'languages' => is_array($langs) ? $langs : [],
                'topics' => is_array($topics) ? $topics : [],
                'stars' => (int) ($row->stars ?? 0),
                'pinned' => !empty($row->pinned),
                'is_fork' => !empty($row->is_fork),
                'lastpush' => (int) ($row->lastpush ?? 0),
            ];
        }
        return $out;
    }

    /**
     * @param array $p
     * @return string[]
     */
    private static function bullets_from_project(array $p): array {
        $desc = trim((string) ($p['description'] ?? ''));
        $readme = trim((string) ($p['readme'] ?? ''));
        $text = $desc !== '' ? $desc : $readme;
        if ($text === '') {
            $name = self::project_title($p) ?: 'the project';
            return [
                'Designed and implemented ' . $name . ' with a focus on clean architecture and maintainability.',
                'Applied engineering best practices including automated validation and performance monitoring.',
            ];
        }

        $lines = preg_split('/\r\n|\r|\n/', $text) ?: [];
        $bullets = [];
        foreach ($lines as $line) {
            $line = trim(preg_replace('/^[\-*•]\s*/', '', trim($line)) ?? '');
            if ($line === '' || strlen($line) < 20) {
                continue;
            }
            if (preg_match('/^(#+|!\[|```|\|)/', $line)) {
                continue;
            }
            $bullets[] = $line;
            if (count($bullets) >= 3) {
                break;
            }
        }
        if (!$bullets) {
            $plain = strip_tags(preg_replace('/\[([^\]]*)\]\([^)]*\)/', '$1', $text) ?? $text);
            $plain = preg_replace('/[#*`>|]/', '', $plain) ?? $plain;
            $plain = trim(preg_replace('/\s+/', ' ', $plain) ?? '');
            if ($plain !== '') {
                $bullets[] = \core_text::substr($plain, 0, 220);
            }
        }
        if (!$bullets) {
            $bullets[] = 'Built and maintained ' . (self::project_title($p) ?: 'the project')
                . ' with clean code and documented architecture.';
        }
        return $bullets;
    }

    /**
     * @param int $timestamp
     * @return string
     */
    private static function format_project_date(int $timestamp): string {
        if ($timestamp <= 0) {
            return '';
        }
        return userdate($timestamp, '%b %Y');
    }

    // ------------------------------------------------- competitive programming

    /**
     * @return bool True when NexPortfolio's lib functions are available.
     */
    private static function load_portfolio_lib(): bool {
        global $CFG;
        $lib = $CFG->dirroot . '/local/nexportfolio/lib.php';
        if (!file_exists($lib)) {
            return false;
        }
        require_once($lib);
        return function_exists('local_nexportfolio_platforms');
    }

    /**
     * One entry per coding platform connected in NexPortfolio, with a ready-made
     * resume line built from the cached stats.
     *
     * @param int $userid
     * @return array
     */
    public static function competitive_entries(int $userid): array {
        if (!self::load_portfolio_lib()) {
            return [];
        }

        $handles = local_nexportfolio_get_handles($userid);
        $cached = local_nexportfolio_get_cached_data($userid);
        $out = [];

        foreach (local_nexportfolio_platforms() as $key => $strkey) {
            $h = $handles[$key] ?? null;
            if (!$h || trim((string) ($h->handle ?? '')) === '') {
                continue;
            }
            $d = $cached[$key] ?? null;
            $label = get_string($strkey, 'local_nexportfolio');
            $profile = ($d && !empty($d->datajson)) ? (json_decode($d->datajson, true) ?: []) : [];

            $solved = $d ? (int) $d->totalsolved : 0;
            $rating = $d ? (float) $d->rating : 0.0;
            $contests = $d ? (int) $d->contests : 0;
            $maxrating = self::max_rating($key, $profile, $rating);

            $entry = [
                'key' => $key,
                'label' => $label,
                'handle' => (string) $h->handle,
                'solved' => $solved,
                'rating' => (int) round($rating),
                'maxrating' => (int) round($maxrating),
                'contests' => $contests,
                'rank' => $d ? trim((string) ($d->ranktext ?? '')) : '',
                'lastfetch' => $d ? (int) $d->lastfetch : 0,
                'error' => $d ? trim((string) ($d->lasterror ?? '')) : '',
                'line' => '',
            ];
            $parts = self::competitive_parts($key, $entry, $profile);
            if ($parts) {
                $entry['line'] = $label . ': ' . implode(' | ', $parts);
            }
            $out[] = $entry;
        }
        return $out;
    }

    /**
     * Resume lines for every connected platform that has stats, plus a total.
     *
     * @param int $userid
     * @return string[]
     */
    public static function competitive_lines(int $userid): array {
        $lines = [];
        $total = 0;
        foreach (self::competitive_entries($userid) as $entry) {
            if ($entry['line'] === '') {
                continue;
            }
            $lines[] = $entry['line'];
            $total += $entry['solved'];
        }
        if ($total > 0 && count($lines) > 1) {
            $lines[] = 'Solved ' . $total . '+ total algorithmic problems across platforms.';
        }
        return $lines;
    }

    /**
     * @param string $platform
     * @param array $profile Decoded datajson.
     * @param float $current
     * @return float
     */
    private static function max_rating(string $platform, array $profile, float $current): float {
        $max = $current;
        if ($platform === 'codeforces' && !empty($profile['stats']['maxRating'])) {
            $max = max($max, (float) $profile['stats']['maxRating']);
        }
        foreach ((array) ($profile['ratingHistory'] ?? []) as $row) {
            if (is_array($row) && !empty($row['rating'])) {
                $max = max($max, (float) $row['rating']);
            }
        }
        return $max;
    }

    /**
     * @param string $key
     * @param array $entry
     * @param array $profile
     * @return string[]
     */
    private static function competitive_parts(string $key, array $entry, array $profile): array {
        $parts = [];
        $rating = $entry['rating'];
        $max = $entry['maxrating'];
        $rank = $entry['rank'];

        switch ($key) {
            case 'codeforces':
                if ($max > 0) {
                    $tier = self::codeforces_tier($max);
                    $parts[] = 'Max Rating ' . $max . ($tier !== '' ? ' (' . $tier . ')' : '');
                }
                break;
            case 'codechef':
                if ($rating > 0) {
                    $parts[] = 'Rating ' . $rating . ' (' . self::codechef_stars($max > 0 ? $max : $rating) . ')';
                }
                if ($max > $rating) {
                    $parts[] = 'Max Rating ' . $max;
                }
                if (!empty($profile['globalRank'])) {
                    $parts[] = 'Global Rank ' . $profile['globalRank'];
                }
                break;
            case 'leetcode':
                if ($rating > 0) {
                    $top = isset($profile['topPercentage']) ? (float) $profile['topPercentage'] : 0.0;
                    $parts[] = 'Contest Rating ' . $rating . ($top > 0 ? ' (Top ' . rtrim(rtrim(number_format($top, 2), '0'), '.') . '%)' : '');
                }
                if (ctype_digit($rank) && (int) $rank > 0) {
                    $parts[] = 'Global Rank ' . $rank;
                }
                break;
            case 'geeksforgeeks':
                if ($rating > 0) {
                    $parts[] = 'Coding Score ' . $rating;
                }
                if ($rank !== '' && $rank !== '0') {
                    $parts[] = 'Institute Rank ' . $rank;
                }
                break;
            default:
                if ($rating > 0) {
                    $parts[] = 'Rating ' . $rating . ($rank !== '' ? ' (' . $rank . ')' : '');
                }
        }

        if ($entry['solved'] > 0) {
            $parts[] = 'Solved ' . $entry['solved'] . '+ Problems';
        }
        if ($entry['contests'] > 0) {
            $parts[] = $entry['contests'] . ' ' . ($entry['contests'] === 1 ? 'Contest' : 'Contests');
        }
        return $parts;
    }

    /**
     * @param int $rating
     * @return string
     */
    private static function codeforces_tier(int $rating): string {
        $tiers = [
            3000 => 'Legendary Grandmaster',
            2600 => 'International Grandmaster',
            2400 => 'Grandmaster',
            2300 => 'International Master',
            2100 => 'Master',
            1900 => 'Candidate Master',
            1600 => 'Expert',
            1400 => 'Specialist',
            1200 => 'Pupil',
        ];
        foreach ($tiers as $min => $name) {
            if ($rating >= $min) {
                return $name;
            }
        }
        return 'Newbie';
    }

    /**
     * @param int $rating
     * @return string
     */
    private static function codechef_stars(int $rating): string {
        $stars = 1;
        foreach ([2500 => 7, 2200 => 6, 2000 => 5, 1800 => 4, 1600 => 3, 1400 => 2] as $min => $count) {
            if ($rating >= $min) {
                $stars = $count;
                break;
            }
        }
        return $stars . '-Star';
    }

    // ----------------------------------------------------------------- summary

    /**
     * Public source counters for header rings / save metadata.
     *
     * @param int $userid
     * @return array
     */
    public static function sources_for(int $userid): array {
        return self::source_flags($userid);
    }

    /**
     * @param int $userid
     * @return array
     */
    private static function source_flags(int $userid): array {
        global $CFG, $DB;

        $portfolio = file_exists($CFG->dirroot . '/local/nexportfolio/index.php');
        $practice = $DB->get_manager()->table_exists('local_learnlogic_submission');
        $codelab = $DB->get_manager()->table_exists('local_nexcodelab_submission');
        $projectcount = 0;
        $platformcount = 0;

        if ($DB->get_manager()->table_exists('local_nexportfolio_projects')) {
            $projectcount = (int) $DB->count_records('local_nexportfolio_projects', ['userid' => $userid]);
        }
        if ($portfolio && self::load_portfolio_lib()) {
            foreach (local_nexportfolio_get_handles($userid) as $h) {
                if (!empty($h->handle)) {
                    $platformcount++;
                }
            }
        }

        $skillcount = 0;
        if (class_exists('\local_nexprofile\local\profile')) {
            $skillcount = count(\local_nexprofile\local\profile::skills($userid));
        }

        return [
            'portfolio' => $portfolio,
            'practice' => $practice,
            'codelab' => $codelab,
            'projectcount' => $projectcount,
            'platformcount' => $platformcount,
            'skillcount' => $skillcount,
        ];
    }

    /**
     * @param array $skills
     * @return bool
     */
    private static function has_skill_content(array $skills): bool {
        foreach (['languages', 'frameworks', 'tools', 'fundamentals'] as $key) {
            if (trim((string) ($skills[$key] ?? '')) !== '') {
                return true;
            }
        }
        return false;
    }

    /**
     * @param array $contact
     * @param array $education
     * @param array $skills
     * @param array $projects
     * @param array $platforms
     * @return int
     */
    public static function completeness(array $contact, array $education, array $skills, array $projects, array $platforms): int {
        $score = 0;
        $total = 10;
        if (trim((string) ($contact['fullname'] ?? '')) !== '') {
            $score++;
        }
        if (trim((string) ($contact['email'] ?? '')) !== '') {
            $score++;
        }
        if (trim((string) ($contact['phone'] ?? '')) !== '') {
            $score++;
        }

        $hasschool = false;
        $hasdegree = false;
        $edulist = document::education_as_list(is_array($education) ? $education : []);
        if (!$edulist && (isset($education['school']) || isset($education['degree']))) {
            $edulist = [$education];
        }
        foreach ($edulist as $edu) {
            if (trim((string) ($edu['school'] ?? '')) !== '') {
                $hasschool = true;
            }
            if (trim((string) ($edu['degree'] ?? '')) !== '') {
                $hasdegree = true;
            }
        }
        if ($hasschool) {
            $score++;
        }
        if ($hasdegree) {
            $score++;
        }
        if (self::has_skill_content($skills)) {
            $score++;
        }

        $included = 0;
        foreach ($projects as $p) {
            if (!empty($p['included'])) {
                $included++;
            }
        }
        if ($included > 0) {
            $score++;
        }
        if (count($platforms) > 0) {
            $score++;
        }
        if (trim((string) ($contact['github'] ?? '')) !== '') {
            $score++;
        }
        if (trim((string) ($contact['location'] ?? '')) !== '') {
            $score++;
        }
        return (int) round(($score / $total) * 100);
    }

    /**
     * @param string[] $items
     * @return string
     */
    private static function join_list(array $items): string {
        $items = array_values(array_unique(array_filter(array_map('trim', $items))));
        return implode(', ', $items);
    }
}
