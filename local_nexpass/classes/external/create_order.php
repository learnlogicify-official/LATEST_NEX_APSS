<?php
// This file is part of Moodle - http://moodle.org/
/**
 * Create Razorpay order AJAX endpoint.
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
use local_nexpass\local\pass;
use local_nexpass\local\razorpay;

/**
 * Create a Razorpay order for the selected plan.
 */
class create_order extends external_api {

    public static function execute_parameters() {
        return new external_function_parameters([
            'plan' => new external_value(PARAM_ALPHANUMEXT, 'SKU e.g. platform_monthly, practice_yearly, course_12'),
        ]);
    }

    /**
     * @param string $plan
     * @return array
     */
    public static function execute($plan) {
        global $USER;

        $params = self::validate_parameters(self::execute_parameters(), ['plan' => $plan]);
        $plan = \local_nexpass\local\catalog::normalise_sku(strtolower((string) $params['plan']));

        $context = \context_system::instance();
        self::validate_context($context);
        require_login();

        if (!pass::is_valid_plan($plan)) {
            throw new \moodle_exception('invalidplan', 'local_nexpass');
        }

        $result = razorpay::create_order((int) $USER->id, $plan);
        return $result;
    }

    public static function execute_returns() {
        return new external_single_structure([
            'order_id' => new external_value(PARAM_TEXT, 'Razorpay order id'),
            'amount' => new external_value(PARAM_INT, 'Amount in paise'),
            'currency' => new external_value(PARAM_ALPHANUMEXT, 'Currency'),
            'key_id' => new external_value(PARAM_TEXT, 'Razorpay key id'),
            'payment_db_id' => new external_value(PARAM_INT, 'Local payment row id'),
            'plan' => new external_value(PARAM_ALPHANUMEXT, 'Plan code'),
            'name' => new external_value(PARAM_TEXT, 'Checkout name'),
            'description' => new external_value(PARAM_TEXT, 'Checkout description'),
            'prefill_name' => new external_value(PARAM_TEXT, 'Prefill name'),
            'prefill_email' => new external_value(PARAM_TEXT, 'Prefill email'),
            'success_url' => new external_value(PARAM_URL, 'Success redirect URL'),
        ]);
    }
}
