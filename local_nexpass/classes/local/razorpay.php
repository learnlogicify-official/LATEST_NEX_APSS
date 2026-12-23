<?php
// This file is part of Moodle - http://moodle.org/
/**
 * Razorpay API helpers for local_nexpass.
 *
 * @package    local_nexpass
 * @copyright  2026 Nex Academy
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

namespace local_nexpass\local;

defined('MOODLE_INTERNAL') || die();

/**
 * Thin Razorpay Orders / verification client.
 */
class razorpay {

    /**
     * Whether keys are configured.
     */
    public static function is_configured(): bool {
        $keyid = trim((string) get_config('local_nexpass', 'razorpaykeyid'));
        $secret = trim((string) get_config('local_nexpass', 'razorpaykeysecret'));
        return $keyid !== '' && $secret !== '';
    }

    /**
     * Public key id for Checkout.js.
     */
    public static function key_id(): string {
        return trim((string) get_config('local_nexpass', 'razorpaykeyid'));
    }

    /**
     * Secret key.
     */
    public static function key_secret(): string {
        return trim((string) get_config('local_nexpass', 'razorpaykeysecret'));
    }

    /**
     * Webhook secret.
     */
    public static function webhook_secret(): string {
        return trim((string) get_config('local_nexpass', 'razorpaywebhooksecret'));
    }

    /**
     * Create a Razorpay order and local payment row.
     *
     * @param int $userid
     * @param string $plan
     * @return array{order_id:string,amount:int,currency:string,key_id:string,payment_db_id:int,plan:string}
     */
    public static function create_order(int $userid, string $plan): array {
        global $DB, $CFG, $USER;

        $plan = catalog::normalise_sku($plan);
        if (!pass::is_valid_plan($plan)) {
            throw new \moodle_exception('invalidplan', 'local_nexpass');
        }
        if (!self::is_configured()) {
            throw new \moodle_exception('razorpaynotconfigured', 'local_nexpass');
        }

        $pricing = pricing::sku($plan);
        if ($pricing['amount_paise'] <= 0) {
            throw new \moodle_exception('razorpaynotconfigured', 'local_nexpass');
        }

        $receipt = 'nexpass_' . $userid . '_' . time();
        $payload = [
            'amount' => $pricing['amount_paise'],
            'currency' => $pricing['currency'],
            'receipt' => substr($receipt, 0, 40),
            'notes' => [
                'userid' => (string) $userid,
                'plan' => $plan,
                'site' => $CFG->wwwroot ?? '',
            ],
        ];

        $response = self::api_request('POST', 'https://api.razorpay.com/v1/orders', $payload);
        $orderid = (string) ($response['id'] ?? '');
        if ($orderid === '') {
            throw new \moodle_exception('orderfailed', 'local_nexpass');
        }

        $now = time();
        $payment = (object) [
            'userid' => $userid,
            'plan' => $plan,
            'amount_paise' => $pricing['amount_paise'],
            'currency' => $pricing['currency'],
            'razorpay_order_id' => $orderid,
            'razorpay_payment_id' => '',
            'status' => 'created',
            'timecreated' => $now,
            'timemodified' => $now,
        ];
        $payment->id = $DB->insert_record('local_nexpass_payment', $payment);

        $fullname = fullname($USER);
        return [
            'order_id' => $orderid,
            'amount' => $pricing['amount_paise'],
            'currency' => $pricing['currency'],
            'key_id' => self::key_id(),
            'payment_db_id' => (int) $payment->id,
            'plan' => $plan,
            'name' => get_string('pluginname', 'local_nexpass') . ' — ' . $pricing['label'],
            'description' => $pricing['duration'],
            'prefill_name' => $fullname,
            'prefill_email' => (string) ($USER->email ?? ''),
            'success_url' => (new \moodle_url('/local/nexpass/success.php'))->out(false),
        ];
    }

    /**
     * Verify Checkout signature and grant pass.
     *
     * @param int $userid
     * @param string $orderid
     * @param string $paymentid
     * @param string $signature
     * @return \stdClass Pass record
     */
    public static function verify_and_grant(
        int $userid,
        string $orderid,
        string $paymentid,
        string $signature
    ): \stdClass {
        global $DB;

        $expected = hash_hmac('sha256', $orderid . '|' . $paymentid, self::key_secret());
        if (!hash_equals($expected, $signature)) {
            throw new \moodle_exception('paymentfailed', 'local_nexpass');
        }

        $payment = $DB->get_record('local_nexpass_payment', [
            'razorpay_order_id' => $orderid,
            'userid' => $userid,
        ], '*', MUST_EXIST);

        return self::complete_payment($payment, $paymentid);
    }

    /**
     * Complete a payment row and grant pass (idempotent).
     *
     * @param \stdClass $payment
     * @param string $razorpaypaymentid
     * @return \stdClass
     */
    public static function complete_payment(\stdClass $payment, string $razorpaypaymentid): \stdClass {
        global $DB;

        $now = time();
        if ($payment->status === 'paid' && !empty($payment->razorpay_payment_id)) {
            $existing = $DB->get_record('local_nexpass_pass', ['paymentid' => $payment->id]);
            if ($existing) {
                return $existing;
            }
        }

        $payment->razorpay_payment_id = $razorpaypaymentid;
        $payment->status = 'paid';
        $payment->timemodified = $now;
        $DB->update_record('local_nexpass_payment', $payment);

        return entitlements::grant_from_sku(
            (int) $payment->userid,
            catalog::normalise_sku((string) $payment->plan),
            (int) $payment->id
        );
    }

    /**
     * Verify webhook signature and process payment.captured.
     *
     * @param string $body Raw request body
     * @param string $signature Header X-Razorpay-Signature
     * @return bool True if handled
     */
    public static function handle_webhook(string $body, string $signature): bool {
        global $DB;

        $secret = self::webhook_secret();
        if ($secret === '') {
            // Fall back to key secret if webhook secret not set.
            $secret = self::key_secret();
        }
        if ($secret === '') {
            return false;
        }

        $expected = hash_hmac('sha256', $body, $secret);
        if (!hash_equals($expected, $signature)) {
            return false;
        }

        $data = json_decode($body, true);
        if (!is_array($data)) {
            return false;
        }

        $event = (string) ($data['event'] ?? '');
        if ($event !== 'payment.captured' && $event !== 'order.paid') {
            return true; // Ack unrelated events.
        }

        $entity = $data['payload']['payment']['entity']
            ?? $data['payload']['order']['entity']
            ?? null;
        if (!is_array($entity)) {
            return true;
        }

        $orderid = (string) ($entity['order_id'] ?? $entity['id'] ?? '');
        $paymentid = (string) ($entity['id'] ?? '');
        if ($event === 'order.paid') {
            // For order.paid, payment id may be nested differently; order id is entity id.
            $orderid = (string) ($entity['id'] ?? '');
            $paymentid = (string) ($entity['payments']['items'][0]['id'] ?? $paymentid);
        }

        if ($orderid === '') {
            return true;
        }

        $payment = $DB->get_record('local_nexpass_payment', ['razorpay_order_id' => $orderid]);
        if (!$payment) {
            return true;
        }

        if ($paymentid === '') {
            $paymentid = 'webhook_' . $orderid;
        }

        self::complete_payment($payment, $paymentid);
        return true;
    }

    /**
     * HTTP call to Razorpay API.
     *
     * @param string $method
     * @param string $url
     * @param array|null $payload
     * @return array
     */
    private static function api_request(string $method, string $url, ?array $payload = null): array {
        global $CFG;
        require_once($CFG->libdir . '/filelib.php');

        $curl = new \curl();
        $curl->setHeader([
            'Content-Type: application/json',
            'Authorization: Basic ' . base64_encode(self::key_id() . ':' . self::key_secret()),
        ]);

        if (strtoupper($method) === 'POST') {
            $raw = $curl->post($url, json_encode($payload ?? []));
        } else {
            $raw = $curl->get($url);
        }

        $info = $curl->get_info();
        $httpcode = (int) ($info['http_code'] ?? 0);
        $decoded = json_decode((string) $raw, true);
        if ($httpcode < 200 || $httpcode >= 300 || !is_array($decoded)) {
            debugging('Razorpay API error HTTP ' . $httpcode . ': ' . substr((string) $raw, 0, 500), DEBUG_DEVELOPER);
            throw new \moodle_exception('orderfailed', 'local_nexpass');
        }
        return $decoded;
    }
}
