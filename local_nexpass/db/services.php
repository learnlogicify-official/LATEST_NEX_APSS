<?php
// This file is part of Moodle - http://moodle.org/
/**
 * Web services for local_nexpass.
 *
 * @package    local_nexpass
 * @copyright  2026 Nex Academy
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

defined('MOODLE_INTERNAL') || die();

$functions = [
    'local_nexpass_create_order' => [
        'classname' => 'local_nexpass\\external\\create_order',
        'methodname' => 'execute',
        'description' => 'Create a Razorpay order for a monthly or yearly pass',
        'type' => 'write',
        'ajax' => true,
        'loginrequired' => true,
    ],
    'local_nexpass_verify_payment' => [
        'classname' => 'local_nexpass\\external\\verify_payment',
        'methodname' => 'execute',
        'description' => 'Verify Razorpay checkout signature and grant pass',
        'type' => 'write',
        'ajax' => true,
        'loginrequired' => true,
    ],
];
