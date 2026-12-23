<?php
// This file is part of Moodle - http://moodle.org/
/**
 * Admin settings for local_nexlogin.
 *
 * @package    local_nexlogin
 * @copyright  2026 Nex Academy
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

defined('MOODLE_INTERNAL') || die();

if ($hassiteconfig) {
    $settings = new admin_settingpage('local_nexlogin', get_string('pluginname', 'local_nexlogin'));

    $settings->add(new admin_setting_configcheckbox(
        'local_nexlogin/enable',
        get_string('enable', 'local_nexlogin'),
        get_string('enable_desc', 'local_nexlogin'),
        1
    ));

    $settings->add(new admin_setting_configtext(
        'local_nexlogin/brandname',
        get_string('brandname', 'local_nexlogin'),
        get_string('brandname_desc', 'local_nexlogin'),
        get_string('brandname_default', 'local_nexlogin'),
        PARAM_TEXT
    ));

    $settings->add(new admin_setting_configtext(
        'local_nexlogin/tagline',
        get_string('tagline', 'local_nexlogin'),
        get_string('tagline_desc', 'local_nexlogin'),
        get_string('tagline_default', 'local_nexlogin'),
        PARAM_TEXT
    ));

    $settings->add(new admin_setting_configtext(
        'local_nexlogin/showcase_title',
        get_string('showcase_title', 'local_nexlogin'),
        get_string('showcase_title_desc', 'local_nexlogin'),
        get_string('showcase_title_default', 'local_nexlogin'),
        PARAM_TEXT
    ));

    $settings->add(new admin_setting_configtextarea(
        'local_nexlogin/showcase_sub',
        get_string('showcase_sub', 'local_nexlogin'),
        get_string('showcase_sub_desc', 'local_nexlogin'),
        get_string('showcase_sub_default', 'local_nexlogin')
    ));

    $ADMIN->add('localplugins', $settings);
}
