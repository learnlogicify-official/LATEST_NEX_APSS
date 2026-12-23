<?php
// This file is part of Moodle - http://moodle.org/
/**
 * Diagnostics for local_nexlogin (admin only).
 *
 * @package    local_nexlogin
 * @copyright  2026 Nex Academy
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

require_once(__DIR__ . '/../../config.php');
require_once(__DIR__ . '/lib.php');

require_login();
require_capability('moodle/site:config', context_system::instance());

global $CFG, $OUTPUT, $PAGE;

$PAGE->set_url(new moodle_url('/local/nexlogin/check.php'));
$PAGE->set_context(context_system::instance());
$PAGE->set_pagelayout('admin');
$PAGE->set_title('NexLogin check');

echo $OUTPUT->header();
echo $OUTPUT->heading('NexLogin diagnostics');

$plugin = core_plugin_manager::instance()->get_plugin_info('local_nexlogin');
$signup = local_nexlogin_signup_enabled();

$rows = [
    'Plugin installed' => $plugin ? 'yes (' . $plugin->release . ' / ' . $plugin->versiondb . ')' : 'NO',
    'UI enabled' => local_nexlogin_enabled() ? 'yes' : 'no',
    'Self-registration (signup)' => $signup
        ? 'YES — /login/signup.php should work'
        : 'NO — this causes “Sorry, you may not use this page.”',
    'registerauth setting' => !empty($CFG->registerauth) ? (string) $CFG->registerauth : '(empty)',
    'custommenuitems' => isset($CFG->custommenuitems)
        ? (is_string($CFG->custommenuitems) ? 'string (' . strlen($CFG->custommenuitems) . ' chars)' : gettype($CFG->custommenuitems))
        : 'unset',
];

echo html_writer::start_tag('ul');
foreach ($rows as $k => $v) {
    echo html_writer::tag('li', s($k) . ': ' . s((string) $v));
}
echo html_writer::end_tag('ul');

if (!$signup) {
    echo $OUTPUT->notification(
        'To enable signup: Site administration → Plugins → Authentication → Manage authentication → ' .
        'Self registration = Email-based self-registration. Also enable the Email-based self-registration plugin in the list above.',
        'error'
    );
} else {
    echo $OUTPUT->notification('Signup looks enabled. Open /login/signup.php in a private window.', 'success');
}

echo html_writer::div(
    'Links: ' .
    html_writer::link(new moodle_url('/login/index.php'), 'Login') . ' · ' .
    html_writer::link(new moodle_url('/login/signup.php'), 'Signup') . ' · ' .
    html_writer::link(new moodle_url('/admin/settings.php', ['section' => 'manageauths']), 'Manage authentication')
);

echo $OUTPUT->footer();
