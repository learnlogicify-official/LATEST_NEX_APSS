<?php
// This file is part of Moodle - http://moodle.org/
/**
 * Post-install for local_nexnav.
 *
 * @package    local_nexnav
 * @copyright  2026 Nex Academy
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

defined('MOODLE_INTERNAL') || die();

/**
 * Default: sidebar navigation on.
 */
function xmldb_local_nexnav_install(): void {
    if (get_config('local_nexnav', 'enable') === false) {
        set_config('enable', 1, 'local_nexnav');
    }
}
