<?php
// This file is part of Moodle - http://moodle.org/
/**
 * IDE payload for one problem (bypasses lib/ajax/service.php).
 *
 * Moodle's service.php can surface as HTTP 404 HTML when a linked CodeRunner
 * load fatals; Hikari/Railway then replaces the body with an HTML 404 page.
 *
 * @package    local_learnlogic
 * @copyright  2026 Nex Academy
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

define('AJAX_SCRIPT', true);
define('NO_DEBUG_DISPLAY', true);

require_once(__DIR__ . '/../../config.php');
require_once($CFG->dirroot . '/local/learnlogic/lib.php');

// Always answer JSON with HTTP 200 so the IDE can read error payloads
// (hosting layers often rewrite PHP fatals as HTML 500).
if (!headers_sent()) {
    http_response_code(200);
    header('Content-Type: application/json; charset=utf-8');
    header('Cache-Control: no-store');
}

$sent = false;
$send = static function (array $payload) use (&$sent): void {
    if ($sent) {
        return;
    }
    $sent = true;
    if (!headers_sent()) {
        http_response_code(200);
        header('Content-Type: application/json; charset=utf-8');
        header('Cache-Control: no-store');
    }
    $flags = JSON_UNESCAPED_SLASHES;
    if (defined('JSON_INVALID_UTF8_SUBSTITUTE')) {
        $flags |= JSON_INVALID_UTF8_SUBSTITUTE;
    }
    $json = json_encode($payload, $flags);
    if ($json === false) {
        $json = '{"error":true,"errorcode":"errorloadingproblem","message":"json_encode failed"}';
    }
    echo $json;
    exit;
};

register_shutdown_function(static function () use (&$sent, $send): void {
    if ($sent) {
        return;
    }
    $err = error_get_last();
    if ($err && in_array((int) $err['type'], [E_ERROR, E_PARSE, E_CORE_ERROR, E_COMPILE_ERROR], true)) {
        $send([
            'error' => true,
            'errorcode' => 'errorloadingproblem',
            'message' => (string) ($err['message'] ?? 'Fatal error loading problem'),
        ]);
    }
});

try {
    require_login();
    require_capability('local/learnlogic:view', context_system::instance());

    $sesskey = optional_param('sesskey', '', PARAM_RAW);
    if ($sesskey === '') {
        $raw = file_get_contents('php://input');
        $decoded = json_decode((string) $raw, true);
        if (is_array($decoded)) {
            $sesskey = (string) ($decoded['sesskey'] ?? '');
            if (empty($_POST['id']) && isset($decoded['id'])) {
                $_POST['id'] = $decoded['id'];
            }
            if (empty($_POST['id']) && isset($decoded['problemid'])) {
                $_POST['id'] = $decoded['problemid'];
            }
        }
    }
    if (!confirm_sesskey($sesskey)) {
        $send([
            'error' => true,
            'errorcode' => 'invalidsesskey',
            'message' => get_string('invalidsesskey', 'error'),
        ]);
    }

    $id = optional_param('id', 0, PARAM_INT);
    if ($id < 1) {
        $id = optional_param('problemid', 0, PARAM_INT);
    }

    $payload = \local_learnlogic\external\get_problem::load_payload($id);
    $send($payload);
} catch (Throwable $e) {
    $send([
        'error' => true,
        'errorcode' => ($e instanceof moodle_exception) ? $e->errorcode : 'errorloadingproblem',
        'message' => $e->getMessage(),
    ]);
}
