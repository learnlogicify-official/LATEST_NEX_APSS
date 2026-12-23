<?php
// This file is part of Moodle - http://moodle.org/
/**
 * Admin settings for local_nexpass.
 *
 * @package    local_nexpass
 * @copyright  2026 Nex Academy
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

defined('MOODLE_INTERNAL') || die();

if ($hassiteconfig) {
    $settings = new admin_settingpage('local_nexpass', get_string('pluginname', 'local_nexpass'));

    $settings->add(new admin_setting_configcheckbox(
        'local_nexpass/enablegate',
        get_string('enablegate', 'local_nexpass'),
        get_string('enablegate_desc', 'local_nexpass'),
        0
    ));

    $settings->add(new admin_setting_configtext(
        'local_nexpass/razorpaykeyid',
        get_string('razorpaykeyid', 'local_nexpass'),
        get_string('razorpaykeyid_desc', 'local_nexpass'),
        '',
        PARAM_TEXT
    ));

    $settings->add(new admin_setting_configpasswordunmask(
        'local_nexpass/razorpaykeysecret',
        get_string('razorpaykeysecret', 'local_nexpass'),
        get_string('razorpaykeysecret_desc', 'local_nexpass'),
        ''
    ));

    $settings->add(new admin_setting_configpasswordunmask(
        'local_nexpass/razorpaywebhooksecret',
        get_string('razorpaywebhooksecret', 'local_nexpass'),
        get_string('razorpaywebhooksecret_desc', 'local_nexpass'),
        ''
    ));

    $settings->add(new admin_setting_configtext(
        'local_nexpass/currency',
        get_string('currency', 'local_nexpass'),
        get_string('currency_desc', 'local_nexpass'),
        'INR',
        PARAM_ALPHANUMEXT
    ));

    // —— Platform (all-access) ——
    $settings->add(new admin_setting_heading(
        'local_nexpass/platformheading',
        get_string('platformheading', 'local_nexpass'),
        get_string('platformheading_desc', 'local_nexpass')
    ));
    foreach (['monthly', 'yearly'] as $period) {
        $prefix = 'platform_' . $period;
        $legacy = $period;
        $settings->add(new admin_setting_configtext(
            'local_nexpass/' . $prefix . 'actual',
            get_string($prefix . 'actual', 'local_nexpass'),
            get_string($legacy . 'actual_desc', 'local_nexpass'),
            $period === 'monthly' ? '999' : '9999',
            PARAM_FLOAT
        ));
        $settings->add(new admin_setting_configtext(
            'local_nexpass/' . $prefix . 'discounted',
            get_string($prefix . 'discounted', 'local_nexpass'),
            get_string($legacy . 'discounted_desc', 'local_nexpass'),
            $period === 'monthly' ? '799' : '6999',
            PARAM_FLOAT
        ));
        $settings->add(new admin_setting_configtext(
            'local_nexpass/' . $prefix . 'percent',
            get_string($prefix . 'percent', 'local_nexpass'),
            get_string($legacy . 'percent_desc', 'local_nexpass'),
            '',
            PARAM_FLOAT
        ));
    }

    // —— Product packs ——
    foreach (['codelab', 'practice', 'interview'] as $product) {
        $settings->add(new admin_setting_heading(
            'local_nexpass/' . $product . 'heading',
            get_string($product . 'heading', 'local_nexpass'),
            get_string($product . 'heading_desc', 'local_nexpass')
        ));
        foreach (['monthly', 'yearly'] as $period) {
            $prefix = $product . '_' . $period;
            $defaults = [
                'codelab_monthly' => ['499', '399'],
                'codelab_yearly' => ['3999', '2999'],
                'practice_monthly' => ['499', '399'],
                'practice_yearly' => ['3999', '2999'],
                'interview_monthly' => ['699', '549'],
                'interview_yearly' => ['5499', '3999'],
            ];
            $def = $defaults[$prefix] ?? ['499', '399'];
            $settings->add(new admin_setting_configtext(
                'local_nexpass/' . $prefix . 'actual',
                get_string($prefix . 'actual', 'local_nexpass'),
                '',
                $def[0],
                PARAM_FLOAT
            ));
            $settings->add(new admin_setting_configtext(
                'local_nexpass/' . $prefix . 'discounted',
                get_string($prefix . 'discounted', 'local_nexpass'),
                '',
                $def[1],
                PARAM_FLOAT
            ));
            $settings->add(new admin_setting_configtext(
                'local_nexpass/' . $prefix . 'percent',
                get_string($prefix . 'percent', 'local_nexpass'),
                get_string('productpercent_desc', 'local_nexpass'),
                '',
                PARAM_FLOAT
            ));
        }
    }

    // —— Courses ——
    $settings->add(new admin_setting_heading(
        'local_nexpass/coursesheading',
        get_string('coursesheading', 'local_nexpass'),
        get_string('coursesheading_desc', 'local_nexpass')
    ));
    $settings->add(new admin_setting_configtext(
        'local_nexpass/sellablecourseids',
        get_string('sellablecourseids', 'local_nexpass'),
        get_string('sellablecourseids_desc', 'local_nexpass'),
        '',
        PARAM_TEXT
    ));
    $settings->add(new admin_setting_configtextarea(
        'local_nexpass/courseprices',
        get_string('courseprices', 'local_nexpass'),
        get_string('courseprices_desc', 'local_nexpass'),
        "{\n  \"1\": 999\n}",
        PARAM_RAW
    ));
    $settings->add(new admin_setting_configtext(
        'local_nexpass/coursedefaultprice',
        get_string('coursedefaultprice', 'local_nexpass'),
        get_string('coursedefaultprice_desc', 'local_nexpass'),
        '499',
        PARAM_FLOAT
    ));

    $settings->add(new admin_setting_configtext(
        'local_nexpass/reminderdays',
        get_string('reminderdays', 'local_nexpass'),
        get_string('reminderdays_desc', 'local_nexpass'),
        '7,3,1',
        PARAM_TEXT
    ));

    $settings->add(new admin_setting_configtext(
        'local_nexpass/pricingtitle',
        get_string('pricingtitle', 'local_nexpass'),
        get_string('pricingtitle_desc', 'local_nexpass'),
        '',
        PARAM_TEXT
    ));
    $settings->add(new admin_setting_configtextarea(
        'local_nexpass/pricingsubtitle',
        get_string('pricingsubtitle', 'local_nexpass'),
        get_string('pricingsubtitle_desc', 'local_nexpass'),
        '',
        PARAM_TEXT
    ));

    $ADMIN->add('localplugins', $settings);
}
