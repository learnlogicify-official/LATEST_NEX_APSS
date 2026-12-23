<?php
// This file is part of Moodle - http://moodle.org/
/**
 * Admin settings for local_nexcontest.
 *
 * @package   local_nexcontest
 * @copyright 2026 NexAcademy
 * @license   http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

defined('MOODLE_INTERNAL') || die();

if ($hassiteconfig) {
    $settings = new admin_settingpage('local_nexcontest', get_string('settings', 'local_nexcontest'));

    $settings->add(new admin_setting_configcheckbox(
        'local_nexcontest/enablemenu',
        get_string('enablemenu', 'local_nexcontest'),
        get_string('enablemenu_desc', 'local_nexcontest'),
        1
    ));

    $settings->add(new admin_setting_configtext(
        'local_nexcontest/defaultpenalty',
        get_string('defaultpenalty', 'local_nexcontest'),
        get_string('defaultpenalty_desc', 'local_nexcontest'),
        20,
        PARAM_INT
    ));

    $settings->add(new admin_setting_configtext(
        'local_nexcontest/defaultfreeze',
        get_string('defaultfreeze', 'local_nexcontest'),
        get_string('defaultfreeze_desc', 'local_nexcontest'),
        1800,
        PARAM_INT
    ));

    $settings->add(new admin_setting_configtext(
        'local_nexcontest/pointseasy',
        get_string('pointseasy', 'local_nexcontest'),
        get_string('pointseasy_desc', 'local_nexcontest'),
        100,
        PARAM_INT
    ));
    $settings->add(new admin_setting_configtext(
        'local_nexcontest/pointsmedium',
        get_string('pointsmedium', 'local_nexcontest'),
        get_string('pointsmedium_desc', 'local_nexcontest'),
        200,
        PARAM_INT
    ));
    $settings->add(new admin_setting_configtext(
        'local_nexcontest/pointshard',
        get_string('pointshard', 'local_nexcontest'),
        get_string('pointshard_desc', 'local_nexcontest'),
        300,
        PARAM_INT
    ));
    $settings->add(new admin_setting_configtext(
        'local_nexcontest/pointsveryhard',
        get_string('pointsveryhard', 'local_nexcontest'),
        get_string('pointsveryhard_desc', 'local_nexcontest'),
        400,
        PARAM_INT
    ));

    $ADMIN->add('localplugins', $settings);
}
