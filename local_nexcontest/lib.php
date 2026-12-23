<?php
// This file is part of Moodle - http://moodle.org/
/**
 * Library for local_nexcontest.
 *
 * @package   local_nexcontest
 * @copyright 2026 NexAcademy
 * @license   http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

defined('MOODLE_INTERNAL') || die();

/**
 * Add NexContest to the custom menu.
 *
 * @param global_navigation $nav
 */
function local_nexcontest_extend_navigation(global_navigation $nav): void {
    global $CFG;

    if (!isloggedin() || isguestuser()) {
        return;
    }

    if (function_exists('local_nexnav_owns_topmenu') && local_nexnav_owns_topmenu()) {
        return;
    }

    $enabled = get_config('local_nexcontest', 'enablemenu');
    if ($enabled === '0') {
        return;
    }

    $context = context_system::instance();
    if (!has_capability('local/nexcontest:view', $context)) {
        return;
    }

    $url = '/local/nexcontest/index.php';
    $label = get_string('pluginname', 'local_nexcontest');

    if (!empty($CFG->branch) && (int) $CFG->branch >= 400) {
        $haystack = (string) ($CFG->custommenuitems ?? '');
        if (stripos($haystack, $url) === false) {
            $nodes = preg_split("/\r\n|\n|\r/", $haystack) ?: [];
            array_unshift($nodes, $label . '|' . $url);
            $CFG->custommenuitems = implode("\n", array_filter($nodes, static function ($line) {
                return trim((string) $line) !== '';
            }));
        }
        return;
    }

    $icon = new pix_icon('i/calendar', '');
    $node = $nav->add(
        $label,
        new moodle_url($url),
        navigation_node::TYPE_CUSTOM,
        'nexcontest',
        'nexcontest',
        $icon
    );
    $node->showinflatnavigation = true;
}

/**
 * @param global_navigation $nav
 */
function local_nexcontest_extends_navigation(global_navigation $nav): void {
    local_nexcontest_extend_navigation($nav);
}

/**
 * @param moodle_page $page
 */
function local_nexcontest_setup_page(moodle_page $page): void {
    $page->requires->css('/local/nexcontest/fonts.css');
    $page->add_body_class('path-local-nexcontest');
    $page->add_body_class('nxc-fullwidth');
    $page->set_pagelayout('standard');
    $page->set_heading('');
}

/**
 * Contest IDE chrome + Ace when available.
 *
 * @param moodle_page $page
 * @return string Ace base URL
 */
function local_nexcontest_setup_contest_page(moodle_page $page): string {
    global $CFG;

    local_nexcontest_setup_page($page);
    $page->add_body_class('nxc-contest');

    $acebase = '';
    $acedir = $CFG->dirroot . '/question/type/coderunner/ace';
    if (is_readable($acedir . '/ace.js')) {
        $jsrev = empty($CFG->jsrev) ? -1 : $CFG->jsrev;
        $acebase = $CFG->wwwroot . '/lib/javascript.php/' . $jsrev . '/question/type/coderunner/ace';
        $page->requires->js(new moodle_url('/question/type/coderunner/ace/ace.js'), true);
        if (is_readable($acedir . '/ext-language_tools.js')) {
            $page->requires->js(new moodle_url('/question/type/coderunner/ace/ext-language_tools.js'), true);
        }
    }
    return $acebase;
}

/**
 * Header context for lobby / manage pages.
 *
 * @param int $userid
 * @return array
 */
function local_nexcontest_header_context(int $userid): array {
    global $DB, $USER;

    $joined = 0;
    $solved = 0;
    if ($userid > 0 && $DB->get_manager()->table_exists('local_nexcontest_entrant')) {
        $joined = (int) $DB->count_records('local_nexcontest_entrant', ['userid' => $userid]);
        $solved = (int) $DB->get_field_sql(
            "SELECT COALESCE(SUM(solved), 0) FROM {local_nexcontest_entrant} WHERE userid = ?",
            [$userid]
        );
    }

    return [
        'title' => get_string('pluginname', 'local_nexcontest'),
        'eyebrow' => get_string('contesteyebrow', 'local_nexcontest'),
        'subtitle' => get_string('lobbysubtitle', 'local_nexcontest'),
        'displayname' => fullname($USER),
        'hidemetrics' => true,
        'hasstats' => true,
        'statcount' => 2,
        'stats' => [
            [
                'key' => 'joined',
                'value' => $joined,
                'label' => get_string('statjoined', 'local_nexcontest'),
            ],
            [
                'key' => 'solved',
                'value' => $solved,
                'label' => get_string('statsolved', 'local_nexcontest'),
            ],
        ],
    ];
}

/**
 * Banner + stats context for a single contest (hub / standings).
 *
 * @param \stdClass $contest
 * @param int $userid
 * @return array
 */
function local_nexcontest_contest_header_context(\stdClass $contest, int $userid): array {
    global $USER;

    $summary = \local_nexcontest\local\manager::export_summary($contest, $userid);
    $subtitle = trim((string) ($summary['summary'] ?? ''));
    if ($subtitle === '') {
        $subtitle = get_string('problemlisthub', 'local_nexcontest');
    }

    return [
        'title' => format_string($contest->name),
        'eyebrow' => get_string('contesteyebrow', 'local_nexcontest'),
        'subtitle' => format_string($subtitle),
        'displayname' => fullname($USER),
        'hidemetrics' => true,
        'hasstats' => true,
        'statcount' => 4,
        'stats' => [
            [
                'key' => 'problems',
                'value' => (int) $summary['problemcount'],
                'label' => get_string('problems', 'local_nexcontest'),
            ],
            [
                'key' => 'registrations',
                'value' => (int) $summary['registrations'],
                'label' => get_string('registrations', 'local_nexcontest'),
            ],
            [
                'key' => 'myscore',
                'value' => (int) ($summary['myscore'] ?? 0),
                'label' => get_string('score', 'local_nexcontest'),
            ],
            [
                'key' => 'myrank',
                'value' => !empty($summary['myrank']) ? (int) $summary['myrank'] : '—',
                'label' => get_string('yourrank', 'local_nexcontest'),
            ],
        ],
    ];
}

/**
 * Resolve live / upcoming / past from timestamps.
 *
 * @param \stdClass $contest
 * @param int|null $now
 * @return string
 */
function local_nexcontest_phase(\stdClass $contest, ?int $now = null): string {
    $now = $now ?? time();
    if (($contest->status ?? '') === 'draft' || ($contest->status ?? '') === 'cancelled') {
        return (string) $contest->status;
    }
    $start = (int) ($contest->timestart ?? 0);
    $end = (int) ($contest->timeend ?? 0);
    if ($start > 0 && $now < $start) {
        return 'upcoming';
    }
    if ($end > 0 && $now >= $end) {
        return 'past';
    }
    if ($start > 0 && $now >= $start && ($end === 0 || $now < $end)) {
        return 'live';
    }
    return (string) ($contest->status ?? 'draft');
}
