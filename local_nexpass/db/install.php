<?php
// This file is part of Moodle - http://moodle.org/
/**
 * Post-install for local_nexpass.
 *
 * @package    local_nexpass
 * @copyright  2026 Nex Academy
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

defined('MOODLE_INTERNAL') || die();

/**
 * Set cutoff so only self-registrations after install are gated.
 */
function xmldb_local_nexpass_install(): void {
    if (!get_config('local_nexpass', 'cutofftime')) {
        set_config('cutofftime', time(), 'local_nexpass');
    }
}
