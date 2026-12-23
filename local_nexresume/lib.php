<?php
// This file is part of Moodle - http://moodle.org/
/**
 * Library functions for local_nexresume.
 *
 * @package    local_nexresume
 * @copyright  2026 Nex Academy
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

defined('MOODLE_INTERNAL') || die();

/**
 * Full-bleed page chrome.
 *
 * @param moodle_page $page
 */
function local_nexresume_setup_page(moodle_page $page): void {
    // fonts.css is not auto-included site-wide (only styles.css is).
    $page->requires->css('/local/nexresume/fonts.css');
    $page->add_body_class('path-local-nexresume');
    $page->add_body_class('nxf-fullwidth');
    $page->set_pagelayout('standard');
    $page->set_heading('');
}

/**
 * @param int $userid
 * @return array
 */
function local_nexresume_user_summary(int $userid): array {
    require_once(__DIR__ . '/classes/local/aggregator.php');
    require_once(__DIR__ . '/classes/local/document.php');

    $doc = \local_nexresume\local\document::load($userid);
    $sources = $doc['sources'] ?? [];
    $meta = $doc['meta'] ?? [];

    return [
        'completeness' => (int) ($meta['completeness'] ?? 0),
        'projectcount' => (int) ($sources['projectcount'] ?? 0),
        'platformcount' => (int) ($sources['platformcount'] ?? 0),
        'skillcount' => (int) ($sources['skillcount'] ?? 0),
        'sections' => count(array_filter($doc['sections'] ?? [])),
    ];
}

/**
 * Header banner payload (NexPractice / NexInterview-style rings inside banner).
 *
 * @param int $userid
 * @return array
 */
function local_nexresume_header_context(int $userid): array {
    $s = local_nexresume_user_summary($userid);
    $completeness = (int) $s['completeness'];
    $projects = (int) $s['projectcount'];
    $platforms = (int) $s['platformcount'];
    $skills = (int) $s['skillcount'];

    $ringc = 2 * M_PI * 42;
    $mk = static function (string $key, string $value, string $label, int $ringpct) use ($ringc): array {
        $ringpct = max(0, min(100, $ringpct));
        $len = ($ringpct / 100) * $ringc;
        return [
            'key' => $key,
            'value' => $value,
            'label' => $label,
            'pct' => $ringpct,
            'dash' => number_format($len, 2, '.', ''),
        ];
    };

    return [
        'title' => get_string('pluginname', 'local_nexresume'),
        'eyebrow' => get_string('resumeeyebrow', 'local_nexresume'),
        'subtitle' => get_string('resumebuilder_desc', 'local_nexresume'),
        'contentpct' => $completeness,
        'projectcount' => $projects,
        'hasstats' => true,
        'stats' => [
            $mk('completeness', $completeness . '%', get_string('completeness', 'local_nexresume'), $completeness),
            $mk(
                'projects',
                (string) $projects,
                get_string('projects_count', 'local_nexresume'),
                (int) min(100, $projects * 25)
            ),
            $mk(
                'platforms',
                (string) $platforms,
                get_string('platforms_count', 'local_nexresume'),
                (int) min(100, $platforms * 20)
            ),
            $mk(
                'skills',
                (string) $skills,
                get_string('skills_count', 'local_nexresume'),
                (int) min(100, $skills * 5)
            ),
        ],
    ];
}

/**
 * @param global_navigation $nav
 */
function local_nexresume_extend_navigation(global_navigation $nav): void {
    global $CFG;

    if (!isloggedin() || isguestuser()) {
        return;
    }

    if (function_exists('local_nexnav_owns_topmenu') && local_nexnav_owns_topmenu()) {
        return;
    }

    if (get_config('local_nexresume', 'enablemenu') === '0') {
        return;
    }

    $context = context_system::instance();
    if (!has_capability('local/nexresume:view', $context)) {
        return;
    }

    $url = '/local/nexresume/index.php';
    $label = get_string('pluginname', 'local_nexresume');

    if (!empty($CFG->branch) && (int) $CFG->branch >= 400) {
        $haystack = (string) ($CFG->custommenuitems ?? '');
        if (strpos($haystack, $url) === false) {
            $CFG->custommenuitems = trim($haystack . "\n" . $label . '|' . $url);
        }
        return;
    }

    $icon = new pix_icon('i/user', '');
    $node = $nav->add(
        $label,
        new moodle_url($url),
        navigation_node::TYPE_CUSTOM,
        'nexresume',
        'nexresume',
        $icon
    );
    $node->showinflatnavigation = true;
}

/**
 * @param global_navigation $nav
 */
function local_nexresume_extends_navigation(global_navigation $nav): void {
    local_nexresume_extend_navigation($nav);
}
