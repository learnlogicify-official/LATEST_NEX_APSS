<?php
// This file is part of Moodle - http://moodle.org/
/**
 * Export NexPractice problem(s) as portable XML.
 *
 * @package    local_learnlogic
 * @copyright  2026 Nex Academy
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

require_once(__DIR__ . '/../../../config.php');
require_once(__DIR__ . '/../lib.php');

use local_learnlogic\local\nexpractice_xml;

require_login();
$context = context_system::instance();
require_capability('local/learnlogic:manageproblems', $context);

$id = optional_param('id', 0, PARAM_INT);
$ids = optional_param_array('problemids', [], PARAM_INT);
if ($id > 0) {
    $ids[] = $id;
}
$ids = array_values(array_unique(array_filter(array_map('intval', $ids))));
require_sesskey();

if (!$ids) {
    redirect(
        new moodle_url('/local/learnlogic/manage/index.php'),
        get_string('xmlnoproblems', 'local_learnlogic'),
        null,
        \core\output\notification::NOTIFY_ERROR
    );
}

try {
    $xml = nexpractice_xml::export_problems($ids);
} catch (Throwable $e) {
    redirect(
        new moodle_url('/local/learnlogic/manage/index.php'),
        $e->getMessage(),
        null,
        \core\output\notification::NOTIFY_ERROR
    );
}

$filename = nexpractice_xml::export_filename($ids);
header('Content-Type: application/xml; charset=utf-8');
header('Content-Disposition: attachment; filename="' . $filename . '"');
header('Content-Length: ' . strlen($xml));
header('Cache-Control: private, no-cache');
echo $xml;
die;
