<?php
// This file is part of Moodle - http://moodle.org/
/**
 * My progress — redirected to catalog (tab removed; metrics live in the header).
 *
 * @package    local_nexcodelab
 * @copyright  2026 Nex Academy
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

require_once(__DIR__ . '/../../config.php');

require_login();
redirect(new moodle_url('/local/nexcodelab/index.php'));
