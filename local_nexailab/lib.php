<?php
// This file is part of Moodle - http://moodle.org/
/**
 * Library functions for local_nexailab.
 *
 * @package    local_nexailab
 * @copyright  2026 Nex Academy
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

defined('MOODLE_INTERNAL') || die();

/**
 * Page chrome shared by every NexAiLab page (matches the other Nex apps).
 *
 * @param moodle_page $page
 */
function local_nexailab_setup_page(moodle_page $page): void {
    $page->set_context(context_system::instance());
    $page->set_pagelayout('standard');
    $page->set_heading('');
    $page->add_body_class('path-local-nexailab');
    $page->add_body_class('nxa-fullwidth');
    // fonts.css is not auto-included site-wide (only styles.css is).
    $page->requires->css('/local/nexailab/fonts.css');
}

/**
 * Context for the shared banner + top navigation partials.
 *
 * @param string $active hub|review|manage
 * @param string $title
 * @param string $subtitle
 * @return array
 */
function local_nexailab_chrome_context(string $active, string $title, string $subtitle): array {
    $ctx = context_system::instance();
    return [
        'eyebrow' => get_string('eyebrow', 'local_nexailab'),
        'title' => $title,
        'subtitle' => $subtitle,
        'huburl' => (new moodle_url('/local/nexailab/index.php'))->out(false),
        'activehub' => $active === 'hub',
        'canreview' => has_capability('local/nexailab:review', $ctx),
        'reviewurl' => (new moodle_url('/local/nexailab/review.php'))->out(false),
        'activereview' => $active === 'review',
        'canmanage' => has_capability('local/nexailab:manage', $ctx),
        'manageurl' => (new moodle_url('/local/nexailab/manage.php'))->out(false),
        'activemanage' => $active === 'manage',
    ];
}

/**
 * Add NexAiLab to the custom menu.
 *
 * @param global_navigation $nav
 */
function local_nexailab_extend_navigation(global_navigation $nav): void {
    global $CFG;

    if (function_exists('local_nexnav_owns_topmenu') && local_nexnav_owns_topmenu()) {
        return;
    }

    if (!isloggedin() || isguestuser()) {
        return;
    }
    if (get_config('local_nexailab', 'enablemenu') === '0') {
        return;
    }
    if (!has_capability('local/nexailab:view', context_system::instance())) {
        return;
    }

    $url = (new moodle_url('/local/nexailab/index.php'))->out(false);
    $label = get_string('menuname', 'local_nexailab');

    $haystack = (string) ($CFG->custommenuitems ?? '');
    if (stripos($haystack, '/local/nexailab/') !== false) {
        return;
    }
    $nodes = preg_split("/\r\n|\n|\r/", $haystack) ?: [];
    $nodes[] = $label . '|' . $url;
    $CFG->custommenuitems = implode("\n", array_filter($nodes, static function ($line) {
        return trim((string) $line) !== '';
    }));
}

/**
 * Serve capstone proof files (owner, reviewers and managers only).
 *
 * @param stdClass $course
 * @param stdClass $cm
 * @param context $context
 * @param string $filearea
 * @param array $args
 * @param bool $forcedownload
 * @param array $options
 * @return bool|void
 */
function local_nexailab_pluginfile($course, $cm, $context, $filearea, $args, $forcedownload, array $options = []) {
    global $DB, $USER;

    if ($context->contextlevel !== CONTEXT_SYSTEM || $filearea !== 'unhappyproof') {
        return false;
    }
    require_login();

    $projectid = (int) array_shift($args);
    $project = $DB->get_record('local_nexailab_project', ['id' => $projectid]);
    if (!$project) {
        return false;
    }
    $isowner = (int) $project->userid === (int) $USER->id;
    if (!$isowner && !has_capability('local/nexailab:review', $context)) {
        return false;
    }

    $filename = array_pop($args);
    $filepath = $args ? '/' . implode('/', $args) . '/' : '/';
    $fs = get_file_storage();
    $file = $fs->get_file($context->id, 'local_nexailab', $filearea, $projectid, $filepath, $filename);
    if (!$file || $file->is_directory()) {
        return false;
    }
    send_stored_file($file, 0, 0, true, $options);
}
