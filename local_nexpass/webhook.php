<?php
// This file is part of Moodle - http://moodle.org/
/**
 * Razorpay webhook endpoint (no Moodle session required).
 *
 * @package    local_nexpass
 * @copyright  2026 Nex Academy
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

define('NO_MOODLE_COOKIES', true);
define('NO_DEBUG_DISPLAY', true);

require_once(__DIR__ . '/../../config.php');

use local_nexpass\local\razorpay;

@header('Content-Type: application/json; charset=utf-8');

$body = file_get_contents('php://input');
if ($body === false || $body === '') {
    http_response_code(400);
    echo json_encode(['ok' => false, 'error' => 'empty']);
    exit;
}

$signature = (string) ($_SERVER['HTTP_X_RAZORPAY_SIGNATURE'] ?? '');
$ok = false;
try {
    $ok = razorpay::handle_webhook($body, $signature);
} catch (\Throwable $e) {
    debugging('NexPass webhook error: ' . $e->getMessage(), DEBUG_DEVELOPER);
    $ok = false;
}

if (!$ok) {
    http_response_code(400);
    echo json_encode(['ok' => false]);
    exit;
}

http_response_code(200);
echo json_encode(['ok' => true]);
