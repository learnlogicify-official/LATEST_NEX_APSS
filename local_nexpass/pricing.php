<?php
// This file is part of Moodle - http://moodle.org/
/**
 * Pricing / renew page for NexPass.
 *
 * @package    local_nexpass
 * @copyright  2026 Nex Academy
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

require_once(__DIR__ . '/../../config.php');
require_once(__DIR__ . '/lib.php');

require_login();

use local_nexpass\local\access;
use local_nexpass\local\catalog;
use local_nexpass\local\entitlements;
use local_nexpass\local\pass;
use local_nexpass\local\pricing;
use local_nexpass\local\razorpay;

$need = optional_param('need', '', PARAM_ALPHANUMEXT);

$PAGE->set_url(new moodle_url('/local/nexpass/pricing.php', $need !== '' ? ['need' => $need] : []));
$PAGE->set_title(get_string('pricingpagetitle', 'local_nexpass'));
local_nexpass_setup_page($PAGE);

entitlements::expire_overdue_for_user((int) $USER->id);

$active = pass::get_active_pass((int) $USER->id);
$latest = pass::get_latest_pass((int) $USER->id);
$requires = access::user_requires_pass((int) $USER->id);
$haspaid = entitlements::has_any_paid((int) $USER->id);
$isrenew = !$haspaid && $latest !== null;

$title = trim((string) get_config('local_nexpass', 'pricingtitle'));
if ($title === '') {
    $title = get_string('pricingdefaulttitle', 'local_nexpass');
}
$subtitle = trim((string) get_config('local_nexpass', 'pricingsubtitle'));
if ($subtitle === '') {
    $subtitle = get_string('pricingdefaultsubtitle', 'local_nexpass');
}

$statusmessage = '';
$statusclass = 'info';
if ($need !== '' && get_string_manager()->string_exists('product_' . $need, 'local_nexpass')) {
    $statusmessage = get_string('needproduct', 'local_nexpass', catalog::product_label($need));
    $statusclass = 'warn';
} else if ($haspaid) {
    $end = entitlements::latest_paid_end((int) $USER->id);
    if ($end > 0) {
        $statusmessage = get_string(
            'passactiveuntil',
            'local_nexpass',
            userdate($end, get_string('strftimedate', 'langconfig'))
        );
    } else {
        $statusmessage = get_string('passactivelifetime', 'local_nexpass');
    }
    $statusclass = 'ok';
} else if ($isrenew) {
    $statusmessage = get_string('passexpired', 'local_nexpass');
    $statusclass = 'warn';
} else if ($requires) {
    $statusmessage = get_string('needspass', 'local_nexpass');
    $statusclass = 'warn';
}

$configured = razorpay::is_configured();
$cta = $isrenew
    ? get_string('renewnow', 'local_nexpass')
    : get_string('continuewithplan', 'local_nexpass');

$catalog = pricing::all_for_page($cta);

$PAGE->requires->js_call_amd('local_nexpass/checkout', 'init', [[
    'configured' => $configured,
    'strings' => [
        'processing' => get_string('processing', 'local_nexpass'),
        'paymentfailed' => get_string('paymentfailed', 'local_nexpass'),
        'orderfailed' => get_string('orderfailed', 'local_nexpass'),
        'razorpaynotconfigured' => get_string('razorpaynotconfigured', 'local_nexpass'),
    ],
]]);

echo $OUTPUT->header();
echo $OUTPUT->render_from_template('local_nexpass/pricing', [
    'kicker' => get_string('pluginname', 'local_nexpass'),
    'title' => $title,
    'subtitle' => $subtitle,
    'statusmessage' => $statusmessage,
    'hasstatus' => $statusmessage !== '',
    'statusok' => $statusclass === 'ok',
    'statuswarn' => $statusclass === 'warn',
    'configured' => $configured,
    'notconfiguredmsg' => get_string('razorpaynotconfigured', 'local_nexpass'),
    'section_platform' => get_string('section_platform', 'local_nexpass'),
    'section_platform_sub' => get_string('section_platform_sub', 'local_nexpass'),
    'section_products' => get_string('section_products', 'local_nexpass'),
    'section_products_sub' => get_string('section_products_sub', 'local_nexpass'),
    'section_courses' => get_string('section_courses', 'local_nexpass'),
    'section_courses_sub' => get_string('section_courses_sub', 'local_nexpass'),
    'platform' => $catalog['platform'],
    'products' => $catalog['products'],
    'hasproducts' => $catalog['hasproducts'],
    'courses' => $catalog['courses'],
    'hascourses' => $catalog['hascourses'],
    'footer' => get_string('pricingfooter', 'local_nexpass'),
]);
echo $OUTPUT->footer();
