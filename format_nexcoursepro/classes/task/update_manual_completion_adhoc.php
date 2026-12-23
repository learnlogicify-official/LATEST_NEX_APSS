<?php
// This file is part of Moodle - http://moodle.org/
/**
 * Adhoc task: apply a manual completion toggle (safety net).
 *
 * @package   format_nexcoursepro
 * @copyright 2026 NexAcademy
 * @license   http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

namespace format_nexcoursepro\task;

defined('MOODLE_INTERNAL') || die();

use format_nexcoursepro\local\manual_completion;

/**
 * Background manual completion runner (cron / adhoc).
 */
class update_manual_completion_adhoc extends \core\task\adhoc_task {

    /**
     * @return string
     */
    public function get_name(): string {
        return get_string('manualcompletetaskname', 'format_nexcoursepro');
    }

    public function execute(): void {
        $data = $this->get_custom_data();
        $cmid = (int) ($data->cmid ?? 0);
        $userid = (int) ($data->userid ?? 0);
        $completed = !empty($data->completed) ? 1 : 0;
        if ($cmid < 1 || $userid < 2) {
            return;
        }

        $key = manual_completion::done_key($cmid, $userid, $completed);
        if (get_config('format_nexcoursepro', $key)) {
            unset_config($key, 'format_nexcoursepro');
            return;
        }

        manual_completion::apply($cmid, $userid, (bool) $completed);
    }
}
