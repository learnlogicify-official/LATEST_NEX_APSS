<?php
// This file is part of Moodle - http://moodle.org/
/**
 * Capability definitions for quizaccess_nexproctor.
 * @package quizaccess_nexproctor
 */
defined('MOODLE_INTERNAL') || die();

$capabilities = [
    // Not granted to any archetype by default — admins/teachers are proctored like students.
    // Site admins can still assign this manually if a role must bypass monitoring.
    'quizaccess/nexproctor:ignoreproctoring' => [
        'captype' => 'read',
        'contextlevel' => CONTEXT_MODULE,
        'archetypes' => [],
    ],
];
