<?php
// This file is part of Moodle - http://moodle.org/
/**
 * Library functions for local_nexnav.
 *
 * @package    local_nexnav
 * @copyright  2026 Nex Academy
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

defined('MOODLE_INTERNAL') || die();

/**
 * Whether NexNav owns site navigation (sidebar instead of top custom menu).
 * Other Nex plugins call this and skip custommenuitems injection when true.
 */
function local_nexnav_owns_topmenu(): bool {
    if (!get_config('local_nexnav', 'version') && !file_exists(__DIR__ . '/version.php')) {
        return false;
    }
    // Default on when the setting has never been saved.
    $enabled = get_config('local_nexnav', 'enable');
    return $enabled !== '0';
}

/**
 * True when the sidebar should render for this request.
 */
function local_nexnav_should_render(): bool {
    global $SCRIPT;

    if (defined('CLI_SCRIPT') && CLI_SCRIPT) {
        return false;
    }
    if (defined('AJAX_SCRIPT') && AJAX_SCRIPT) {
        return false;
    }
    if (during_initial_install()) {
        return false;
    }
    if (!local_nexnav_owns_topmenu()) {
        return false;
    }
    if (!isloggedin() || isguestuser()) {
        return false;
    }
    if (!empty($SCRIPT) && (strpos($SCRIPT, '/login/') === 0 || strpos($SCRIPT, '/admin/cli/') === 0)) {
        return false;
    }
    $context = context_system::instance();
    if (!has_capability('local/nexnav:view', $context)) {
        return false;
    }
    // Always show the rail for eligible users (core + Nex + leftover custom menu).
    return true;
}

/**
 * Build one sidebar link row.
 *
 * @param string $label
 * @param string $url Absolute or relative URL already out(false)
 * @param string $iconkey
 * @param string $current Current $SCRIPT
 * @param string $matchpath Path used for active matching
 * @return array{label:string,url:string,active:bool,icon:string}
 */
function local_nexnav_make_link(string $label, string $url, string $iconkey, string $current, string $matchpath = ''): array {
    $path = $matchpath !== '' ? $matchpath : (parse_url($url, PHP_URL_PATH) ?: '');
    $active = false;
    if ($path !== '' && $path !== '/') {
        $active = strpos($current, $path) === 0;
    } else if ($path === '/' || $path === '') {
        $active = ($current === '/' || $current === '/index.php' || $current === '/?redirect=0');
    }
    return [
        'label' => $label,
        'url' => $url,
        'active' => $active,
        'icon' => \local_nexnav\local\icons::for($iconkey),
    ];
}

/**
 * Core Moodle primary menu items (normally in the top bar).
 *
 * @param string $current
 * @return array
 */
function local_nexnav_core_menu_links(string $current): array {
    $links = [];
    $links[] = local_nexnav_make_link(
        get_string('navhome', 'local_nexnav'),
        (new moodle_url('/'))->out(false),
        'home',
        $current,
        '/'
    );
    // Avoid marking Home active on every page: only exact front page.
    $links[0]['active'] = in_array($current, ['/', '/index.php', '/?redirect=0'], true)
        || $current === '';

    $links[] = local_nexnav_make_link(
        get_string('navdashboard', 'local_nexnav'),
        (new moodle_url('/my/'))->out(false),
        'dashboard',
        $current,
        '/my/index.php'
    );
    // /my/ and /my/index.php
    $links[count($links) - 1]['active'] = (strpos($current, '/my/') === 0)
        && strpos($current, '/my/courses') === false;

    $links[] = local_nexnav_make_link(
        get_string('navmycourses', 'local_nexnav'),
        (new moodle_url('/my/courses.php'))->out(false),
        'mycourses',
        $current,
        '/my/courses.php'
    );

    if (is_siteadmin()) {
        $links[] = local_nexnav_make_link(
            get_string('navsiteadmin', 'local_nexnav'),
            (new moodle_url('/admin/search.php'))->out(false),
            'siteadmin',
            $current,
            '/admin/'
        );
    }

    return $links;
}

/**
 * Remaining top custom-menu rows (after Nex scrub), as sidebar links.
 *
 * @param string $current
 * @return array
 */
function local_nexnav_custom_menu_links(string $current): array {
    global $CFG;

    $haystack = (string) ($CFG->custommenuitems ?? '');
    if (trim($haystack) === '') {
        return [];
    }

    $seen = [];
    $links = [];
    $nodes = preg_split("/\r\n|\n|\r/", $haystack) ?: [];
    foreach ($nodes as $line) {
        $trim = trim((string) $line);
        if ($trim === '' || $trim[0] === '-' || $trim[0] === '#') {
            // Skip empty, nested, and comments.
            continue;
        }
        // Moodle custom menu: text|url|title|langs
        $parts = explode('|', $trim);
        $label = trim($parts[0] ?? '');
        $rawurl = trim($parts[1] ?? '');
        if ($label === '' || $rawurl === '') {
            continue;
        }
        try {
            $url = new moodle_url($rawurl);
        } catch (\Throwable $e) {
            continue;
        }
        $out = $url->out(false);
        $path = $url->get_path(false);
        if (isset($seen[$out])) {
            continue;
        }
        // Skip paths already covered by core / Nex catalog.
        $skip = false;
        foreach (array_merge(['/my/', '/my/courses.php', '/admin/'], \local_nexnav\local\catalog::scrub_prefixes()) as $prefix) {
            if ($path === '/' || $path === '') {
                $skip = true;
                break;
            }
            if (strpos($path, $prefix) === 0) {
                $skip = true;
                break;
            }
        }
        if ($skip) {
            continue;
        }
        $seen[$out] = true;
        $links[] = local_nexnav_make_link($label, $out, 'default', $current, $path);
    }
    return $links;
}

/**
 * Scrub top custom menu + require CSS/JS while <head> is still open.
 */
function local_nexnav_before_http_headers(): void {
    global $PAGE;

    if (!local_nexnav_should_render()) {
        return;
    }

    local_nexnav_scrub_custom_menu();

    // Must happen before head is printed.
    $PAGE->requires->css('/local/nexnav/styles.css');
    $PAGE->requires->js_call_amd('local_nexnav/sidebar', 'init');
}

/**
 * Remove Nex app rows from the top custom menu (runtime $CFG only).
 */
function local_nexnav_scrub_custom_menu(): void {
    global $CFG;

    $haystack = (string) ($CFG->custommenuitems ?? '');
    if ($haystack === '') {
        return;
    }

    $prefixes = \local_nexnav\local\catalog::scrub_prefixes();
    $nodes = preg_split("/\r\n|\n|\r/", $haystack) ?: [];
    $kept = [];
    foreach ($nodes as $line) {
        $trim = trim((string) $line);
        if ($trim === '') {
            continue;
        }
        $drop = false;
        foreach ($prefixes as $prefix) {
            if (stripos($trim, $prefix) !== false) {
                $drop = true;
                break;
            }
        }
        if (!$drop) {
            $kept[] = $line;
        }
    }
    $CFG->custommenuitems = implode("\n", $kept);
}

/**
 * Resolve the site / theme logo URL for the sidebar brand.
 *
 * Prefers compact logo for the collapsed mark; falls back to full logo / RemUI theme files.
 *
 * @param bool $compact Prefer compact/mini logo when true.
 * @return string Absolute or root-relative URL, or empty string.
 */
function local_nexnav_resolve_logo_url(bool $compact = true): string {
    global $OUTPUT, $CFG, $PAGE;

    try {
        if (!empty($OUTPUT)) {
            if ($compact && method_exists($OUTPUT, 'get_compact_logo_url')) {
                $url = $OUTPUT->get_compact_logo_url(null, 120);
                if ($url instanceof moodle_url) {
                    return $url->out(false);
                }
            }
            if (method_exists($OUTPUT, 'get_logo_url')) {
                $url = $OUTPUT->get_logo_url(null, $compact ? 120 : 240);
                if ($url instanceof moodle_url) {
                    return $url->out(false);
                }
            }
        }
    } catch (\Throwable $e) {
        // Fall through to theme settings.
    }

    // RemUI / Elements custom logo settings.
    try {
        $theme = null;
        if (!empty($PAGE) && !empty($PAGE->theme)) {
            $theme = $PAGE->theme;
        } else if (!empty($CFG->theme)) {
            $theme = theme_config::load($CFG->theme);
        }
        if ($theme) {
            $keys = $compact
                ? ['logomini', 'logo', 'loginpanellogo']
                : ['logo', 'logomini', 'loginpanellogo'];
            foreach ($keys as $key) {
                if (empty($theme->settings->{$key})) {
                    continue;
                }
                $files = $theme->setting_file_url($key, $key);
                if (!empty($files)) {
                    return (string) $files;
                }
            }
        }
    } catch (\Throwable $e) {
        // Ignore.
    }

    return '';
}

/**
 * Inject the fixed left sidebar markup before footer HTML (no CSS/JS requires here).
 */
function local_nexnav_before_footer(): void {
    global $OUTPUT, $SCRIPT, $USER, $SITE;

    if (!local_nexnav_should_render()) {
        return;
    }

    // Scrub again late — other plugins may have re-injected.
    local_nexnav_scrub_custom_menu();

    $current = (string) $SCRIPT;

    // Top-bar menus move into the rail: core primary + leftover custom + Nex apps.
    $corelinks = local_nexnav_core_menu_links($current);
    $customlinks = local_nexnav_custom_menu_links($current);

    $nexlinks = [];
    foreach (\local_nexnav\local\catalog::visible_items() as $item) {
        $url = (new moodle_url($item['url']))->out(false);
        $prefix = preg_replace('/index\.php$/', '', $item['url']);
        $active = ($prefix !== '' && strpos($current, $prefix) === 0)
            || strpos($current, $item['url']) === 0;
        $nexlinks[] = [
            'label' => $item['label'],
            'url' => $url,
            'active' => $active,
            'icon' => $item['icon'],
        ];
    }

    $firstname = trim((string) ($USER->firstname ?? ''));
    $lastname = trim((string) ($USER->lastname ?? ''));
    $initials = strtoupper(mb_substr($firstname, 0, 1) . mb_substr($lastname, 0, 1));
    if ($initials === '') {
        $initials = strtoupper(mb_substr((string) ($USER->username ?? 'U'), 0, 1));
    }

    $logocompact = local_nexnav_resolve_logo_url(true);
    $logofull = local_nexnav_resolve_logo_url(false);
    if ($logofull === '' && $logocompact !== '') {
        $logofull = $logocompact;
    }
    if ($logocompact === '' && $logofull !== '') {
        $logocompact = $logofull;
    }
    $haslogo = ($logocompact !== '' || $logofull !== '');

    $sitename = format_string($SITE->fullname ?? ($SITE->shortname ?? get_string('sectiontitle', 'local_nexnav')), true, [
        'context' => context_system::instance(),
    ]);

    echo $OUTPUT->render_from_template('local_nexnav/sidebar', [
        'title' => $sitename,
        'versionlabel' => get_string('brandversion', 'local_nexnav'),
        'togglelabel' => get_string('togglesidebar', 'local_nexnav'),
        'accountlabel' => get_string('accountsection', 'local_nexnav'),
        'appslabel' => get_string('appssection', 'local_nexnav'),
        'profilelabel' => get_string('myprofile', 'local_nexnav'),
        'prefslabel' => get_string('preferences', 'local_nexnav'),
        'homeurl' => (new moodle_url('/'))->out(false),
        'profileurl' => (new moodle_url('/user/profile.php', ['id' => $USER->id]))->out(false),
        'prefsurl' => (new moodle_url('/user/preferences.php'))->out(false),
        'haslogo' => $haslogo,
        'logocompact' => $logocompact,
        'logofull' => $logofull,
        'brandicon' => \local_nexnav\local\icons::for('brand'),
        'expandicon' => \local_nexnav\local\icons::for('expand'),
        'collapseicon' => \local_nexnav\local\icons::for('collapse'),
        'profileicon' => \local_nexnav\local\icons::for('profile'),
        'settingsicon' => \local_nexnav\local\icons::for('settings'),
        'username' => fullname($USER),
        'useremail' => (string) ($USER->email ?? ''),
        'userinitials' => $initials,
        'corelinks' => $corelinks,
        'customlinks' => $customlinks,
        'hascustom' => !empty($customlinks),
        'nexlinks' => $nexlinks,
        'hasnex' => !empty($nexlinks),
    ]);
}

/**
 * Still register flat-nav nodes as a Boost fallback.
 *
 * @param global_navigation $nav
 */
function local_nexnav_extend_navigation(global_navigation $nav): void {
    if (!isloggedin() || isguestuser()) {
        return;
    }
    if (!local_nexnav_owns_topmenu()) {
        return;
    }

    local_nexnav_scrub_custom_menu();

    $context = context_system::instance();
    if (!has_capability('local/nexnav:view', $context)) {
        return;
    }

    $items = \local_nexnav\local\catalog::visible_items();
    if (!$items) {
        return;
    }

    $parent = $nav->add(
        get_string('sectiontitle', 'local_nexnav'),
        null,
        navigation_node::TYPE_CUSTOM,
        null,
        'local_nexnav_root'
    );
    $parent->showinflatnavigation = true;
    if (method_exists($parent, 'force_open')) {
        $parent->force_open();
    }

    foreach ($items as $item) {
        $node = $parent->add(
            $item['label'],
            new moodle_url($item['url']),
            navigation_node::TYPE_CUSTOM,
            null,
            'local_nexnav_' . $item['key']
        );
        $node->showinflatnavigation = true;
    }
}

/**
 * Legacy alias.
 *
 * @param global_navigation $nav
 */
function local_nexnav_extends_navigation(global_navigation $nav): void {
    local_nexnav_extend_navigation($nav);
}
