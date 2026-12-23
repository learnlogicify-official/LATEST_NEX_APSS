<?php
// This file is part of Moodle - http://moodle.org/
/**
 * Access gate for local_nexpass.
 *
 * @package    local_nexpass
 * @copyright  2026 Nex Academy
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

namespace local_nexpass\local;

defined('MOODLE_INTERNAL') || die();

/**
 * Central entitlement gate (per-product).
 */
class access {

    /**
     * Scripts that must remain reachable without an active pass.
     *
     * @return string[]
     */
    public static function allowlist_prefixes(): array {
        return [
            '/login/',
            '/local/nexpass/',
            '/enrol/', // Course purchase / enrol instances (Razorpay CTA).
            '/admin/',
            '/lib/ajax/',
            '/lib/javascript.php',
            '/lib/requirejs.php',
            '/lib/jslib.php',
            '/theme/',
            '/pluginfile.php',
            '/draftfile.php',
            '/tokenpluginfile.php',
            '/webservice/',
            '/ipu/',
            '/user/edit.php',
            '/user/editadvanced.php',
            '/user/preferences.php',
            '/user/files.php',
            '/message/',
        ];
    }

    /**
     * Whether the current script is allowlisted.
     */
    public static function is_allowlisted_script(): bool {
        global $SCRIPT;

        $script = (string) $SCRIPT;
        if ($script === '' || $script === '/') {
            return false;
        }

        // Logout must always work.
        if (strpos($script, '/login/logout.php') !== false) {
            return true;
        }

        foreach (self::allowlist_prefixes() as $prefix) {
            if (strpos($script, $prefix) === 0) {
                return true;
            }
        }

        return false;
    }

    /**
     * Whether this user must hold an active pass.
     *
     * @param int $userid
     */
    public static function user_requires_pass(int $userid): bool {
        global $DB;

        if ($userid <= 0) {
            return false;
        }

        $row = $DB->get_record('local_nexpass_user', ['userid' => $userid], 'id, requires_pass');
        return $row && (int) $row->requires_pass === 1;
    }

    /**
     * Whether the user can skip the paywall.
     *
     * @param \stdClass $user
     */
    public static function can_bypass(\stdClass $user): bool {
        if (is_siteadmin($user)) {
            return true;
        }

        $context = \context_system::instance();
        return has_capability('local/nexpass:bypass', $context, $user);
    }

    /**
     * True when the user has any paid entitlement.
     *
     * @param int $userid
     */
    public static function has_active_pass(int $userid): bool {
        return entitlements::has_any_paid($userid);
    }

    /**
     * Whether user holds a specific product (platform supersedes).
     *
     * @param int $userid
     * @param string $product
     */
    public static function user_has(int $userid, string $product): bool {
        return entitlements::user_has($userid, $product);
    }

    /**
     * Required product for the current script, or null if unrestricted.
     *
     * @return string|null
     */
    public static function required_product_for_script(): ?string {
        global $SCRIPT;

        $script = (string) $SCRIPT;
        foreach (catalog::PATH_PRODUCTS as $prefix => $product) {
            if (strpos($script, $prefix) === 0) {
                return $product;
            }
        }
        return null;
    }

    /**
     * Enforce redirect for gated unpaid / wrong-product users.
     */
    public static function enforce_gate(): void {
        global $USER;

        if (defined('CLI_SCRIPT') && CLI_SCRIPT) {
            return;
        }
        if (during_initial_install()) {
            return;
        }
        if (get_config('local_nexpass', 'enablegate') !== '1') {
            return;
        }
        if (!isloggedin() || isguestuser()) {
            return;
        }
        if (self::is_allowlisted_script()) {
            return;
        }
        if (self::can_bypass($USER)) {
            return;
        }
        if (!self::user_requires_pass((int) $USER->id)) {
            return;
        }

        entitlements::expire_overdue_for_user((int) $USER->id);

        $userid = (int) $USER->id;
        $pricingurl = new \moodle_url('/local/nexpass/pricing.php');

        // Step 1: must own at least one paid SKU.
        if (!entitlements::has_any_paid($userid)) {
            self::deny($pricingurl);
            return;
        }

        // Step 2: per-product path check.
        $needed = self::required_product_for_script();
        if ($needed === null) {
            return;
        }
        if (entitlements::user_has($userid, $needed)) {
            return;
        }

        // Has other products but not this one — send to pricing with hint.
        self::deny(new \moodle_url('/local/nexpass/pricing.php', ['need' => $needed]));
    }

    /**
     * Redirect or throw for AJAX/WS.
     *
     * @param \moodle_url $url
     */
    private static function deny(\moodle_url $url): void {
        if ((defined('AJAX_SCRIPT') && AJAX_SCRIPT) || (defined('WS_SERVER') && WS_SERVER)) {
            throw new \moodle_exception('needspass', 'local_nexpass', $url);
        }
        redirect($url);
    }
}
