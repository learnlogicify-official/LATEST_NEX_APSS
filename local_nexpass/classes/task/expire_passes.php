<?php
// This file is part of Moodle - http://moodle.org/
/**
 * Mark expired passes and entitlements.
 *
 * @package    local_nexpass
 * @copyright  2026 Nex Academy
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

namespace local_nexpass\task;

defined('MOODLE_INTERNAL') || die();

use local_nexpass\local\entitlements;

/**
 * Periodic expiry sweep.
 */
class expire_passes extends \core\task\scheduled_task {

    public function get_name() {
        return get_string('task_expire_passes', 'local_nexpass');
    }

    public function execute() {
        entitlements::expire_all_overdue();
    }
}
