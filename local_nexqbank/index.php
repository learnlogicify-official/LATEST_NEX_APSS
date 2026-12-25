<?php
// This file is part of Moodle - http://moodle.org/
/**
 * Site-wide Question Bank overview (site admins only).
 *
 * @package    local_nexqbank
 * @copyright  2026 Nex Academy
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

require_once(__DIR__ . '/../../config.php');
require_once(__DIR__ . '/lib.php');

use local_nexqbank\local\catalog;

local_nexqbank_require_siteadmin();

$level = optional_param('level', catalog::LEVEL_ALL, PARAM_ALPHA);
$qtype = optional_param('qtype', catalog::QTYPE_ALL, PARAM_ALPHA);
$search = optional_param('q', '', PARAM_RAW_TRIMMED);

if (!array_key_exists($level, catalog::level_options())) {
    $level = catalog::LEVEL_ALL;
}
if (!array_key_exists($qtype, catalog::qtype_options())) {
    $qtype = catalog::QTYPE_ALL;
}

$PAGE->set_url(new moodle_url('/local/nexqbank/index.php', [
    'level' => $level,
    'qtype' => $qtype,
    'q' => $search,
]));
$PAGE->set_context(context_system::instance());
$PAGE->set_title(get_string('pagetitle', 'local_nexqbank'));
local_nexqbank_setup_page($PAGE);
$PAGE->requires->css(new moodle_url('/local/nexqbank/styles.css', [
    'v' => (string) get_config('local_nexqbank', 'version'),
]));

$result = catalog::get_banks($level, $search, $qtype);
$template = catalog::export_for_template($result['banks'], $result['totals'], $level, $search, $qtype);

echo $OUTPUT->header();
echo $OUTPUT->render_from_template('local_nexqbank/overview', $template);
echo $OUTPUT->footer();
