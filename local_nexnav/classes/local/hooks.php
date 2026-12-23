<?php
// This file is part of Moodle - http://moodle.org/
/**
 * Hook callbacks for local_nexnav.
 *
 * @package    local_nexnav
 * @copyright  2026 Nex Academy
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

namespace local_nexnav\local;

defined('MOODLE_INTERNAL') || die();

/**
 * Moodle 5 output hooks.
 */
class hooks {

    /**
     * @param \core\hook\output\before_http_headers $hook
     */
    public static function before_http_headers(\core\hook\output\before_http_headers $hook): void {
        \local_nexnav_before_http_headers();
    }

    /**
     * Inject sidebar markup + assets before footer.
     *
     * @param \core\hook\output\before_footer_html_generation $hook
     */
    public static function before_footer(\core\hook\output\before_footer_html_generation $hook): void {
        \local_nexnav_before_footer();
    }
}
