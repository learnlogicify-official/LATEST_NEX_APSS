<?php
// This file is part of Moodle - http://moodle.org/
/**
 * NexResume builder page.
 *
 * @package    local_nexresume
 * @copyright  2026 Nex Academy
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

require_once(__DIR__ . '/../../config.php');
require_once(__DIR__ . '/lib.php');
require_once(__DIR__ . '/classes/local/templates.php');
require_once(__DIR__ . '/classes/local/aggregator.php');
require_once(__DIR__ . '/classes/local/document.php');
require_once(__DIR__ . '/classes/local/export.php');

require_login();

global $CFG, $USER;

$context = context_system::instance();
require_capability('local/nexresume:view', $context);

$PAGE->set_url(new moodle_url('/local/nexresume/index.php'));
$PAGE->set_context($context);
$PAGE->set_title(get_string('pluginname', 'local_nexresume'));
local_nexresume_setup_page($PAGE);
$PAGE->requires->css(new moodle_url('/local/nexresume/styles.css', [
    'v' => (string) get_config('local_nexresume', 'version'),
]));

$canmanage = has_capability('local/nexresume:manageown', $context);
$portfoliourl = file_exists($CFG->dirroot . '/local/nexportfolio/index.php')
    ? (new moodle_url('/local/nexportfolio/index.php'))->out(false)
    : '';
$header = local_nexresume_header_context((int) $USER->id);

// Seed the builder with the saved resume so the left editor does not depend on a
// second Ajax round-trip (which could leave fields/toggles empty after refresh).
$initialdoc = \local_nexresume\local\document::load((int) $USER->id);
$initialpreview = \local_nexresume\local\export::preview($initialdoc, $canmanage);
$initialsources = \local_nexresume\local\aggregator::sources_payload((int) $USER->id);
$seedflags = JSON_UNESCAPED_UNICODE | JSON_INVALID_UTF8_SUBSTITUTE | JSON_HEX_TAG | JSON_HEX_AMP | JSON_HEX_APOS;

$PAGE->requires->js_call_amd('local_nexresume/builder', 'init', [[
    'canManage' => $canmanage,
    'portfolioUrl' => $portfoliourl,
    'templates' => \local_nexresume\local\templates::list_for_ui(),
    'strings' => [
        'save' => get_string('save', 'local_nexresume'),
        'saving' => get_string('saving', 'local_nexresume'),
        'saved' => get_string('saved', 'local_nexresume'),
        'refreshsources' => get_string('refreshsources', 'local_nexresume'),
        'refreshing' => get_string('refreshing', 'local_nexresume'),
        'exportpdf' => get_string('exportpdf', 'local_nexresume'),
        'contact' => get_string('contact', 'local_nexresume'),
        'objective' => get_string('objective', 'local_nexresume'),
        'education' => get_string('education', 'local_nexresume'),
        'projects' => get_string('projects', 'local_nexresume'),
        'skills' => get_string('skills', 'local_nexresume'),
        'certifications' => get_string('certifications', 'local_nexresume'),
        'competitive' => get_string('competitive', 'local_nexresume'),
        'achievements' => get_string('achievements', 'local_nexresume'),
        'volunteering' => get_string('volunteering', 'local_nexresume'),
        'includesection' => get_string('includesection', 'local_nexresume'),
        'autosource' => get_string('autosource', 'local_nexresume'),
        'studentinput' => get_string('studentinput', 'local_nexresume'),
        'noprojects' => get_string('noprojects', 'local_nexresume'),
        'connectportfolio' => get_string('connectportfolio', 'local_nexresume'),
        'bullets' => get_string('bullets', 'local_nexresume'),
        'lines' => get_string('lines', 'local_nexresume'),
        'selectprojects' => get_string('selectprojects', 'local_nexresume'),
        'projectlimit' => get_string('projectlimit', 'local_nexresume'),
        'projecturl' => get_string('projecturl', 'local_nexresume'),
        'editor' => get_string('editor', 'local_nexresume'),
        'preview' => get_string('preview', 'local_nexresume'),
        'templates' => get_string('templates', 'local_nexresume'),
        'templates_help' => get_string('templates_help', 'local_nexresume'),
        'addeducation' => get_string('addeducation', 'local_nexresume'),
        'removeeducation' => get_string('removeeducation', 'local_nexresume'),
        'badge_auto' => get_string('badge_auto', 'local_nexresume'),
        'badge_yours' => get_string('badge_yours', 'local_nexresume'),
        'editor_help' => get_string('editor_help', 'local_nexresume'),
        'fromportfolio' => get_string('fromportfolio', 'local_nexresume'),
        'cp_help' => get_string('cp_help', 'local_nexresume'),
        'cp_add' => get_string('cp_add', 'local_nexresume'),
        'cp_onresume' => get_string('cp_onresume', 'local_nexresume'),
        'cp_useall' => get_string('cp_useall', 'local_nexresume'),
        'cp_nostats' => get_string('cp_nostats', 'local_nexresume'),
        'cp_syncfailed' => get_string('cp_syncfailed', 'local_nexresume'),
        'noplatforms' => get_string('noplatforms', 'local_nexresume'),
        'projects_picker' => get_string('projects_picker', 'local_nexresume'),
        'projects_filter' => get_string('projects_filter', 'local_nexresume'),
        'projects_none' => get_string('projects_none', 'local_nexresume'),
        'project_add' => get_string('project_add', 'local_nexresume'),
        'project_added' => get_string('project_added', 'local_nexresume'),
        'project_remove' => get_string('project_remove', 'local_nexresume'),
        'project_addcustom' => get_string('project_addcustom', 'local_nexresume'),
        'project_include' => get_string('project_include', 'local_nexresume'),
        'project_fork' => get_string('project_fork', 'local_nexresume'),
        'project_pinned' => get_string('project_pinned', 'local_nexresume'),
        'skills_suggest' => get_string('skills_suggest', 'local_nexresume'),
        'skills_suggest_help' => get_string('skills_suggest_help', 'local_nexresume'),
        'skills_addall' => get_string('skills_addall', 'local_nexresume'),
        'skills_fromprojects' => get_string('skills_fromprojects', 'local_nexresume'),
        'skills_fromplatform' => get_string('skills_fromplatform', 'local_nexresume'),
        'skills_none' => get_string('skills_none', 'local_nexresume'),
        'unsaved' => get_string('unsaved', 'local_nexresume'),
    ],
]]);

echo $OUTPUT->header();
echo $OUTPUT->render_from_template('local_nexresume/builder', array_merge($header, [
    'canmanage' => $canmanage,
    'portfoliourl' => $portfoliourl,
    // Mustache triple-stash: already JSON-encoded strings.
    'initialresumejson' => json_encode($initialdoc, $seedflags),
    'initialpreviewjson' => json_encode($initialpreview, $seedflags),
    'initialsourcesjson' => json_encode($initialsources, $seedflags),
]));
echo $OUTPUT->footer();
