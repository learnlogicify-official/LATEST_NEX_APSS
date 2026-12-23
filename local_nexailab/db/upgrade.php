<?php
// This file is part of Moodle - http://moodle.org/
/**
 * Upgrade steps for local_nexailab.
 *
 * @package    local_nexailab
 * @copyright  2026 Nex Academy
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

defined('MOODLE_INTERNAL') || die();

/**
 * @param int $oldversion
 * @return bool
 */
function xmldb_local_nexailab_upgrade($oldversion) {
    // Seeding is idempotent (insert only when the code is missing), so any
    // upgrade can safely top up content added in newer releases.
    \local_nexailab\local\seed::run();
    return true;
}
