<?php
// This file is part of Moodle - http://moodle.org/
/**
 * Verify Razorpay payment AJAX endpoint.
 *
 * @package    local_nexpass
 * @copyright  2026 Nex Academy
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

namespace local_nexpass\external;

defined('MOODLE_INTERNAL') || die();

require_once($GLOBALS['CFG']->libdir . '/externallib.php');

use external_api;
use external_function_parameters;
use external_single_structure;
use external_value;
use local_nexpass\local\razorpay;

/**
 * Verify checkout signature and grant pass.
 */
class verify_payment extends external_api {

    public static function execute_parameters() {
        return new external_function_parameters([
            'razorpay_order_id' => new external_value(PARAM_TEXT, 'Order id'),
            'razorpay_payment_id' => new external_value(PARAM_TEXT, 'Payment id'),
            'razorpay_signature' => new external_value(PARAM_TEXT, 'Checkout signature'),
        ]);
    }

    /**
     * @param string $orderid
     * @param string $paymentid
     * @param string $signature
     * @return array
     */
    public static function execute($orderid, $paymentid, $signature) {
        global $USER;

        $params = self::validate_parameters(self::execute_parameters(), [
            'razorpay_order_id' => $orderid,
            'razorpay_payment_id' => $paymentid,
            'razorpay_signature' => $signature,
        ]);

        $context = \context_system::instance();
        self::validate_context($context);
        require_login();

        $pass = razorpay::verify_and_grant(
            (int) $USER->id,
            (string) $params['razorpay_order_id'],
            (string) $params['razorpay_payment_id'],
            (string) $params['razorpay_signature']
        );

        $until = userdate((int) $pass->timeend, get_string('strftimedate', 'langconfig'));

        // Course purchases land in the course after payment.
        $redirect = new \moodle_url('/local/nexpass/success.php', ['passid' => $pass->id]);
        try {
            $info = \local_nexpass\local\catalog::parse_sku((string) $pass->plan);
            if (($info['type'] ?? '') === 'course' && !empty($info['courseid'])) {
                $redirect = new \moodle_url('/course/view.php', ['id' => (int) $info['courseid']]);
            }
        } catch (\Throwable $e) {
            // Keep success page.
        }

        return [
            'ok' => true,
            'passid' => (int) $pass->id,
            'plan' => (string) $pass->plan,
            'timeend' => (int) $pass->timeend,
            'until' => $until,
            'redirecturl' => $redirect->out(false),
        ];
    }

    public static function execute_returns() {
        return new external_single_structure([
            'ok' => new external_value(PARAM_BOOL, 'Success'),
            'passid' => new external_value(PARAM_INT, 'Pass id'),
            'plan' => new external_value(PARAM_ALPHANUMEXT, 'SKU'),
            'timeend' => new external_value(PARAM_INT, 'Expiry unix time'),
            'until' => new external_value(PARAM_TEXT, 'Formatted expiry'),
            'redirecturl' => new external_value(PARAM_URL, 'Success page URL'),
        ]);
    }
}
