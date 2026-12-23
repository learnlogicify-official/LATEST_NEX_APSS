<?php
// This file is part of Moodle - http://moodle.org/
/**
 * Admin settings for local_nexailab.
 *
 * @package    local_nexailab
 * @copyright  2026 Nex Academy
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

defined('MOODLE_INTERNAL') || die();

if ($hassiteconfig) {
    $settings = new admin_settingpage('local_nexailab', get_string('pluginname', 'local_nexailab'));

    $settings->add(new admin_setting_configcheckbox(
        'local_nexailab/enablemenu',
        get_string('enablemenu', 'local_nexailab'),
        get_string('enablemenu_desc', 'local_nexailab'),
        1
    ));

    $settings->add(new admin_setting_configpasswordunmask(
        'local_nexailab/apikey',
        get_string('apikey', 'local_nexailab'),
        get_string('apikey_desc', 'local_nexailab'),
        ''
    ));

    $settings->add(new admin_setting_configtext(
        'local_nexailab/baseurl',
        get_string('baseurl', 'local_nexailab'),
        get_string('baseurl_desc', 'local_nexailab'),
        'https://api.openai.com/v1',
        PARAM_URL
    ));

    $settings->add(new admin_setting_configtext(
        'local_nexailab/model',
        get_string('model', 'local_nexailab'),
        get_string('model_desc', 'local_nexailab'),
        'gpt-4o-mini',
        PARAM_TEXT
    ));

    $settings->add(new admin_setting_configtext(
        'local_nexailab/dailycap',
        get_string('dailycap', 'local_nexailab'),
        get_string('dailycap_desc', 'local_nexailab'),
        120,
        PARAM_INT
    ));

    $settings->add(new admin_setting_configtext(
        'local_nexailab/passmark',
        get_string('passmark', 'local_nexailab'),
        get_string('passmark_desc', 'local_nexailab'),
        70,
        PARAM_INT
    ));

    $settings->add(new admin_setting_configtext(
        'local_nexailab/requiredrills',
        get_string('requiredrills', 'local_nexailab'),
        get_string('requiredrills_desc', 'local_nexailab'),
        1,
        PARAM_INT
    ));

    $ADMIN->add('localplugins', $settings);
}
