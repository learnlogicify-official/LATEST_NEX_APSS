<?php
// This file is part of Moodle - http://moodle.org/
/**
 * Send expiry reminder emails.
 *
 * @package    local_nexpass
 * @copyright  2026 Nex Academy
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

namespace local_nexpass\task;

defined('MOODLE_INTERNAL') || die();

use local_nexpass\local\catalog;
use local_nexpass\local\pricing;

/**
 * Daily reminders for passes nearing expiry.
 */
class send_expiry_reminders extends \core\task\scheduled_task {

    public function get_name() {
        return get_string('task_send_expiry_reminders', 'local_nexpass');
    }

    public function execute() {
        global $DB, $CFG;

        if (get_config('local_nexpass', 'enablegate') !== '1') {
            return;
        }

        $dayslist = pricing::reminder_days();
        if (!$dayslist) {
            return;
        }

        $now = time();
        $sitename = format_string($CFG->fullname ?? 'Nex Academy');
        $renewurl = (new \moodle_url('/local/nexpass/pricing.php'))->out(false);

        foreach ($dayslist as $daysbefore) {
            $targetstart = strtotime('today', $now) + ($daysbefore * DAYSECS);
            $targetend = $targetstart + DAYSECS - 1;

            // Remind on time-limited summary passes (subscriptions only; timeend > 0).
            $sql = "SELECT p.*
                      FROM {local_nexpass_pass} p
                     WHERE p.status = :status
                       AND p.timeend > 0
                       AND p.timeend >= :tstart
                       AND p.timeend <= :tend";
            $passes = $DB->get_records_sql($sql, [
                'status' => 'active',
                'tstart' => $targetstart,
                'tend' => $targetend,
            ]);

            foreach ($passes as $pass) {
                if ($DB->record_exists('local_nexpass_reminder', [
                    'passid' => $pass->id,
                    'days_before' => $daysbefore,
                ])) {
                    continue;
                }

                $user = $DB->get_record('user', ['id' => $pass->userid, 'deleted' => 0], '*', IGNORE_MISSING);
                if (!$user) {
                    continue;
                }

                $planlabel = catalog::sku_label((string) $pass->plan);

                $a = (object) [
                    'firstname' => $user->firstname,
                    'plan' => $planlabel,
                    'sitename' => $sitename,
                    'expires' => userdate((int) $pass->timeend, get_string('strftimedate', 'langconfig')),
                    'renewurl' => $renewurl,
                ];

                $subject = get_string('remindersubject', 'local_nexpass', $daysbefore);
                $body = get_string('reminderbody', 'local_nexpass', $a);

                $eventdata = new \core\message\message();
                $eventdata->component = 'local_nexpass';
                $eventdata->name = 'expiry_reminder';
                $eventdata->userfrom = \core_user::get_noreply_user();
                $eventdata->userto = $user;
                $eventdata->subject = $subject;
                $eventdata->fullmessage = $body;
                $eventdata->fullmessageformat = FORMAT_PLAIN;
                $eventdata->fullmessagehtml = nl2br(s($body));
                $eventdata->smallmessage = $subject;
                $eventdata->notification = 1;
                $eventdata->contexturl = $renewurl;
                $eventdata->contexturlname = get_string('renewnow', 'local_nexpass');

                try {
                    message_send($eventdata);
                } catch (\Throwable $e) {
                    // Fallback to email_to_user if message providers not ready.
                    email_to_user($user, \core_user::get_noreply_user(), $subject, $body);
                }

                $DB->insert_record('local_nexpass_reminder', (object) [
                    'passid' => $pass->id,
                    'userid' => $user->id,
                    'days_before' => $daysbefore,
                    'timesent' => time(),
                ]);
            }
        }
    }
}
