<?php
// This file is part of Moodle - http://moodle.org/
defined('MOODLE_INTERNAL') || die();

$plugin->component = 'quizaccess_nexproctor';
$plugin->version   = 2026081403;
$plugin->requires  = 2025041400; // Moodle 5.0+.
$plugin->maturity  = MATURITY_ALPHA;
$plugin->release   = '0.1.16';
$plugin->dependencies = [
    'local_nexproctor' => 2026081403,
];
