<?php
// This file is part of Moodle - http://moodle.org/
/**
 * Privacy provider for local_nexnav.
 *
 * @package    local_nexnav
 * @copyright  2026 Nex Academy
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

namespace local_nexnav\privacy;

defined('MOODLE_INTERNAL') || die();

/**
 * Null provider — no personal data stored.
 */
class provider implements \core_privacy\local\metadata\null_provider {
    public static function get_reason(): string {
        return 'privacy:metadata';
    }
}
