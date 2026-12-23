<?php
// This file is part of Moodle - http://moodle.org/
/**
 * Admin settings for local_nexnav.
 *
 * @package    local_nexnav
 * @copyright  2026 Nex Academy
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

defined('MOODLE_INTERNAL') || die();

if ($hassiteconfig) {
    $settings = new admin_settingpage('local_nexnav', get_string('pluginname', 'local_nexnav'));
    $settings->add(new admin_setting_configcheckbox(
        'local_nexnav/enable',
        get_string('enable', 'local_nexnav'),
        get_string('enable_desc', 'local_nexnav'),
        1
    ));
    $ADMIN->add('localplugins', $settings);
}
