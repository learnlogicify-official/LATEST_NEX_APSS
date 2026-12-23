<?php
// This file is part of Moodle - http://moodle.org/
/**
 * Post-payment success page.
 *
 * @package    local_nexpass
 * @copyright  2026 Nex Academy
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

require_once(__DIR__ . '/../../config.php');
require_once(__DIR__ . '/lib.php');

require_login();

use local_nexpass\local\catalog;
use local_nexpass\local\pass;

$passid = optional_param('passid', 0, PARAM_INT);

$PAGE->set_url(new moodle_url('/local/nexpass/success.php', ['passid' => $passid]));
$PAGE->set_title(get_string('successpagetitle', 'local_nexpass'));
local_nexpass_setup_page($PAGE);

$passrecord = null;
if ($passid > 0) {
    $passrecord = $DB->get_record('local_nexpass_pass', [
        'id' => $passid,
        'userid' => $USER->id,
    ]);
}
if (!$passrecord) {
    $passrecord = pass::get_active_pass((int) $USER->id);
}

$planlabel = '';
$until = '';
$grants = [];
$message = get_string('paymentsuccess', 'local_nexpass');

if ($passrecord) {
    $planlabel = catalog::sku_label((string) $passrecord->plan);
    if ((int) $passrecord->timeend === 0) {
        $message = get_string('successmessage_lifetime', 'local_nexpass', (object) [
            'plan' => $planlabel,
        ]);
    } else {
        $until = userdate((int) $passrecord->timeend, get_string('strftimedate', 'langconfig'));
        $message = get_string('successmessage', 'local_nexpass', (object) [
            'plan' => $planlabel,
            'until' => $until,
        ]);
    }

    $ents = $DB->get_records('local_nexpass_entitlement', [
        'paymentid' => $passrecord->paymentid,
        'userid' => $USER->id,
    ], 'product ASC');
    foreach ($ents as $ent) {
        $grants[] = ['label' => catalog::product_label((string) $ent->product)];
    }
}

$dashurl = new moodle_url('/local/nexdashboard/index.php');
if (!file_exists($CFG->dirroot . '/local/nexdashboard/index.php')) {
    $dashurl = new moodle_url('/my/');
}

echo $OUTPUT->header();
echo $OUTPUT->render_from_template('local_nexpass/success', [
    'kicker' => get_string('pluginname', 'local_nexpass'),
    'title' => get_string('successpagetitle', 'local_nexpass'),
    'successheading' => get_string('verifysuccess', 'local_nexpass'),
    'message' => $message,
    'hasgrants' => !empty($grants),
    'grantsheading' => get_string('successgrants', 'local_nexpass'),
    'grants' => $grants,
    'dashurl' => $dashurl->out(false),
    'ctalabel' => get_string('gotodashboard', 'local_nexpass'),
]);
echo $OUTPUT->footer();
