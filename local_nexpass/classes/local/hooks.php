<?php
// This file is part of Moodle - http://moodle.org/
/**
 * Output hooks for local_nexpass.
 *
 * @package    local_nexpass
 * @copyright  2026 Nex Academy
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

namespace local_nexpass\local;

defined('MOODLE_INTERNAL') || die();

/**
 * Bootstrap pass gate + enrol purchase UI.
 */
class hooks {

    /**
     * Redirect gated users without an active pass to pricing; load enrol assets.
     *
     * @param \core\hook\output\before_http_headers $hook
     */
    public static function before_http_headers(\core\hook\output\before_http_headers $hook): void {
        try {
            access::enforce_gate();
        } catch (\Throwable $e) {
            // Never break site bootstrap.
        }
        try {
            \local_nexpass_enrol_prepare_assets();
        } catch (\Throwable $e) {
            // Never break site bootstrap.
        }
    }

    /**
     * Inject not-enrolled course purchase panel on /enrol/index.php.
     *
     * @param \core\hook\output\before_footer_html_generation $hook
     */
    public static function before_footer(\core\hook\output\before_footer_html_generation $hook): void {
        try {
            \local_nexpass_before_footer();
        } catch (\Throwable $e) {
            // Never break site chrome.
        }
    }
}
