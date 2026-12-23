<?php
// This file is part of Moodle - http://moodle.org/
/**
 * Post-install for local_nexailab: seed drills and capstone tracks.
 *
 * @package    local_nexailab
 * @copyright  2026 Nex Academy
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

defined('MOODLE_INTERNAL') || die();

/**
 * Seed default content.
 */
function xmldb_local_nexailab_install(): void {
    \local_nexailab\local\seed::run();
}
