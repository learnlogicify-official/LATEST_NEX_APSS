<?php
// This file is part of Moodle - http://moodle.org/
/**
 * AJAX: queue manual completion (returns immediately — write continues in background).
 *
 * Releases the session lock before the Moodle completion write so a page reload
 * is not blocked while course_modules_completion / events finish.
 *
 * @package   format_nexcoursepro
 * @copyright 2026 NexAcademy
 * @license   http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

namespace format_nexcoursepro\external;

defined('MOODLE_INTERNAL') || die();

use context_module;
use core_external\external_api;
use core_external\external_function_parameters;
use core_external\external_single_structure;
use core_external\external_value;
use format_nexcoursepro\local\manual_completion;
use format_nexcoursepro\task\update_manual_completion_adhoc;

/**
 * External API: mark activity complete/incomplete in the background.
 */
class update_manual_completion extends external_api {

    /**
     * @return external_function_parameters
     */
    public static function execute_parameters(): external_function_parameters {
        return new external_function_parameters([
            'cmid' => new external_value(PARAM_INT, 'Course module id'),
            'completed' => new external_value(PARAM_BOOL, 'Target completion state'),
        ]);
    }

    /**
     * @param int $cmid
     * @param bool $completed
     * @return array
     */
    public static function execute(int $cmid, bool $completed): array {
        global $CFG, $USER;

        require_once($CFG->libdir . '/completionlib.php');

        $params = self::validate_parameters(self::execute_parameters(), [
            'cmid' => $cmid,
            'completed' => $completed,
        ]);

        $cm = get_coursemodule_from_id(null, (int) $params['cmid'], 0, false, MUST_EXIST);
        $course = get_course((int) $cm->course);
        if (($course->format ?? '') !== 'nexcoursepro') {
            throw new \invalid_parameter_exception('Course is not using NexCoursePro format.');
        }

        $context = context_module::instance((int) $cm->id);
        self::validate_context($context);
        require_login($course, false, $cm);

        $completion = new \completion_info($course);
        if (!$completion->is_enabled($cm)) {
            throw new \moodle_exception('completionnotenabled', 'completion');
        }
        if ((int) $cm->completion !== COMPLETION_TRACKING_MANUAL) {
            throw new \moodle_exception('completionnotmanual', 'format_nexcoursepro');
        }

        $cmid = (int) $cm->id;
        $userid = (int) $USER->id;
        $wantcomplete = !empty($params['completed']);
        $completedflag = $wantcomplete ? 1 : 0;

        // Latest intent wins if the user toggles again before the write finishes.
        manual_completion::set_intent($cmid, $userid, $completedflag);

        // Release session lock immediately so reloads / navigation stay interactive.
        \core\session\manager::write_close();

        // Safety net via cron if the shutdown worker cannot finish this request.
        $task = new update_manual_completion_adhoc();
        $task->set_custom_data([
            'cmid' => $cmid,
            'userid' => $userid,
            'completed' => $completedflag,
        ]);
        $task->set_userid($userid);
        \core\task\manager::queue_adhoc_task($task);

        // After the AJAX response is flushed, write completion in this PHP worker.
        register_shutdown_function(static function() use ($cmid, $userid, $wantcomplete, $completedflag) {
            @ignore_user_abort(true);
            if (function_exists('fastcgi_finish_request')) {
                @fastcgi_finish_request();
            }
            try {
                \core_php_time_limit::raise(120);
                manual_completion::apply($cmid, $userid, $wantcomplete);
                $key = manual_completion::done_key($cmid, $userid, $completedflag);
                set_config($key, (string) time(), 'format_nexcoursepro');
            } catch (\Throwable $e) {
                debugging('format_nexcoursepro background manual completion: ' . $e->getMessage(), DEBUG_DEVELOPER);
            }
        });

        return [
            'ok' => true,
            'queued' => true,
            'cmid' => $cmid,
            'completed' => $wantcomplete,
        ];
    }

    /**
     * @return external_single_structure
     */
    public static function execute_returns(): external_single_structure {
        return new external_single_structure([
            'ok' => new external_value(PARAM_BOOL, 'Accepted for background write'),
            'queued' => new external_value(PARAM_BOOL, 'Queued / shutdown worker scheduled'),
            'cmid' => new external_value(PARAM_INT, 'Course module id'),
            'completed' => new external_value(PARAM_BOOL, 'Requested completion state'),
        ]);
    }
}
