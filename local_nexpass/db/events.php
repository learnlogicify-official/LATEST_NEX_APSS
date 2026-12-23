<?php
// This file is part of Moodle - http://moodle.org/
/**
 * Event observers for local_nexpass.
 *
 * @package    local_nexpass
 * @copyright  2026 Nex Academy
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

defined('MOODLE_INTERNAL') || die();

$observers = [
    [
        'eventname' => '\core\event\user_created',
        'callback' => [\local_nexpass\local\observer::class, 'user_created'],
    ],
];
