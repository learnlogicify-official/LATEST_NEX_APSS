<?php
// This file is part of Moodle - http://moodle.org/
/**
 * Import NexPractice XML packs (CodeRunner + starter/wrapper/explanations).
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

$PAGE->set_url(new moodle_url('/local/learnlogic/manage/xml.php'));
$PAGE->set_context($context);
$PAGE->set_title(get_string('xmlimport', 'local_learnlogic'));
local_learnlogic_setup_manage_page($PAGE);

$result = null;
$error = '';

if (data_submitted() && confirm_sesskey()) {
    $raw = '';
    if (!empty($_FILES['xmlfile']['tmp_name']) && is_uploaded_file($_FILES['xmlfile']['tmp_name'])) {
        $raw = (string) file_get_contents($_FILES['xmlfile']['tmp_name']);
    }
    if (trim($raw) === '') {
        $raw = optional_param('xmlpaste', '', PARAM_RAW);
    }
    if (trim($raw) === '') {
        $error = get_string('xmlnofile', 'local_learnlogic');
    } else {
        try {
            \core_php_time_limit::raise(300);
            raise_memory_limit(MEMORY_EXTRA);
            $nponly = (bool) optional_param('nponly', 0, PARAM_BOOL);
            $result = nexpractice_xml::import_xml($raw, (int) $USER->id, ['nponly' => $nponly]);
        } catch (Throwable $e) {
            $error = $e->getMessage();
        }
    }
}

$shell = local_learnlogic_manage_shell_context('xml');
echo $OUTPUT->header();

$created = $result ? (int) $result['imported'] : 0;
$updated = $result ? (int) $result['updated'] : 0;
$failed = $result ? (int) $result['failed'] : 0;

echo $OUTPUT->render_from_template('local_learnlogic/manage_xml', array_merge($shell, [
    'formaction' => (new moodle_url('/local/learnlogic/manage/xml.php'))->out(false),
    'sesskey' => sesskey(),
    'haserror' => $error !== '',
    'error' => $error,
    'hasresults' => $result !== null,
    'summary' => $result ? get_string('xmlimportresult', 'local_learnlogic', (object) [
        'created' => $created,
        'updated' => $updated,
        'failed' => $failed,
    ]) : '',
    'created' => $created,
    'updated' => $updated,
    'failed' => $failed,
    'bankname' => nexpractice_xml::BANK_CATEGORY_NAME,
    'samplefull' => nexpractice_xml::sample_full_xml(),
    'samplenponly' => nexpractice_xml::sample_nponly_xml(),
]));
echo $OUTPUT->footer();
