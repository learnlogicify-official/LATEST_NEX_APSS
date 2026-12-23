<?php
// This file is part of Moodle - http://moodle.org/
/**
 * Web services for local_nexailab.
 *
 * @package    local_nexailab
 * @copyright  2026 Nex Academy
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

defined('MOODLE_INTERNAL') || die();

$functions = [
    'local_nexailab_run_drill' => [
        'classname' => 'local_nexailab\\external\\run_drill',
        'methodname' => 'execute',
        'description' => 'Run a prompting or agent drill against its test cases and grade it',
        'type' => 'write',
        'ajax' => true,
        'loginrequired' => true,
    ],
    'local_nexailab_save_vibe_result' => [
        'classname' => 'local_nexailab\\external\\save_vibe_result',
        'methodname' => 'execute',
        'description' => 'Grade and store a Vibe Coding drill audit result',
        'type' => 'write',
        'ajax' => true,
        'loginrequired' => true,
    ],
    'local_nexailab_ai_review' => [
        'classname' => 'local_nexailab\\external\\ai_review',
        'methodname' => 'execute',
        'description' => 'Draft rubric scores for a capstone project (reviewer assist)',
        'type' => 'write',
        'ajax' => true,
        'loginrequired' => true,
    ],
];
