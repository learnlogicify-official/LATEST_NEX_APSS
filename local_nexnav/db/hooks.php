<?php
// This file is part of Moodle - http://moodle.org/
/**
 * Hook registrations for local_nexnav.
 *
 * @package    local_nexnav
 * @copyright  2026 Nex Academy
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

defined('MOODLE_INTERNAL') || die();

$callbacks = [
    // Low priority = run after other local plugins finish injecting custom menu rows.
    [
        'hook' => \core\hook\output\before_http_headers::class,
        'callback' => [\local_nexnav\local\hooks::class, 'before_http_headers'],
        'priority' => 100,
    ],
    [
        'hook' => \core\hook\output\before_footer_html_generation::class,
        'callback' => [\local_nexnav\local\hooks::class, 'before_footer'],
        'priority' => 100,
    ],
];
