<?php
// This file is part of Moodle - http://moodle.org/
/**
 * Diagnostic: load one problem without lib/ajax/service.php (admin only).
 *
 * Visit while logged in: /local/learnlogic/check_ajax.php?id=PROBLEM_ID
 *
 * @package    local_learnlogic
 * @copyright  2026 Nex Academy
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

require_once(__DIR__ . '/../../config.php');

require_login();
$context = context_system::instance();
require_capability('local/learnlogic:manageproblems', $context);

$id = required_param('id', PARAM_INT);

header('Content-Type: application/json; charset=utf-8');

global $DB, $CFG;
$out = [
    'plugin_release' => get_config('local_learnlogic', 'version') ?: '',
    'plugin_release_file' => '0.3.58',
    'function_registered' => $DB->record_exists('external_functions', ['name' => 'local_learnlogic_get_problem']),
    'ready_problems' => (int) $DB->count_records('local_learnlogic_problem', ['status' => 'ready']),
    'problem_id' => $id,
    'direct_ajax' => (new moodle_url('/local/learnlogic/ajax/get_problem.php', [
        'id' => $id,
        'sesskey' => sesskey(),
    ]))->out(false),
];

$p = $DB->get_record('local_learnlogic_problem', ['id' => $id]);
if (!$p) {
    $out['ok'] = false;
    $out['error'] = 'problem row missing';
    echo json_encode($out, JSON_PRETTY_PRINT | JSON_UNESCAPED_SLASHES);
    exit;
}

$out['row'] = [
    'status' => (string) $p->status,
    'sourcequestionid' => (int) ($p->sourcequestionid ?? 0),
    'defaultlanguage' => (string) ($p->defaultlanguage ?? ''),
    'has_local_statement' => trim((string) ($p->statement ?? '')) !== '',
    'local_tests' => $DB->get_manager()->table_exists('local_learnlogic_testcase')
        ? (int) $DB->count_records('local_learnlogic_testcase', ['problemid' => $id])
        : 0,
];

if (!empty($p->sourcequestionid)) {
    $latest = \local_learnlogic\local\runner::latest_question_id((int) $p->sourcequestionid);
    $out['latest_questionid'] = $latest;
    $out['question_exists'] = $DB->record_exists('question', ['id' => $latest ?: (int) $p->sourcequestionid]);
}

try {
    $payload = \local_learnlogic\external\get_problem::load_payload($id);
    $out['ok'] = true;
    $out['name'] = (string) ($payload['name'] ?? '');
    $out['languages'] = count($payload['languages'] ?? []);
    $out['samples'] = count($payload['samples'] ?? []);
    $out['statement_chars'] = strlen((string) ($payload['statement'] ?? ''));
} catch (Throwable $e) {
    $out['ok'] = false;
    $out['error'] = $e->getMessage();
    $out['errorcode'] = ($e instanceof moodle_exception) ? $e->errorcode : get_class($e);
    if (!empty($CFG->debugdeveloper)) {
        $out['trace'] = $e->getTraceAsString();
    }
}

echo json_encode($out, JSON_PRETTY_PRINT | JSON_UNESCAPED_SLASHES);
