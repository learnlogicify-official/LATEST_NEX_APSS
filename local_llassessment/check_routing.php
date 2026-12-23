<?php
// This file is part of Moodle - http://moodle.org/
/**
 * Diagnostic: Moodle 5.2+ REST routing for quiz "Switch bank".
 *
 * Visit while logged in as admin:
 *   /local/llassessment/check_routing.php?courseid=COURSE_ID
 *
 * @package    local_llassessment
 * @copyright  2026 Nex Academy
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

require(__DIR__ . '/../../config.php');

require_login();
require_capability('moodle/site:config', context_system::instance());

global $CFG, $DB;

$courseid = optional_param('courseid', 0, PARAM_INT);
if ($courseid < 2) {
    $courseid = (int) $DB->get_field_sql(
        'SELECT id FROM {course} WHERE id > 1 ORDER BY id ASC',
        null,
        IGNORE_MULTIPLE
    );
}

$PAGE->set_url(new moodle_url('/local/llassessment/check_routing.php', ['courseid' => $courseid]));
$PAGE->set_context(context_system::instance());
$PAGE->set_title('LL Assessment — REST routing check');
$PAGE->set_heading('Quiz Switch bank — Moodle REST routing check');

$routerconfigured = !empty($CFG->routerconfigured);
$apibase = $routerconfigured
    ? $CFG->wwwroot . '/api'
    : $CFG->wwwroot . '/r.php/api';
$banksurl = $apibase . '/rest/v2/question/banks?' . http_build_query([
    'course' => $courseid,
    'includeshared' => 1,
    'includerecent' => 1,
]);

$probe = [
    'ok' => false,
    'httpcode' => 0,
    'contenttype' => '',
    'snippet' => '',
    'bankcount' => null,
    'error' => '',
];

if ($courseid > 1) {
    $curl = new curl();
    $headers = ['Accept: application/json'];
    if (!empty($_SERVER['HTTP_COOKIE'])) {
        $headers[] = 'Cookie: ' . $_SERVER['HTTP_COOKIE'];
    }
    $curl->setHeader($headers);
    $body = $curl->get($banksurl);
    $info = $curl->get_info();
    $probe['httpcode'] = (int) ($info['http_code'] ?? 0);
    $probe['contenttype'] = (string) ($info['content_type'] ?? '');

    if ($body === false) {
        $probe['error'] = $curl->get_errno() ? $curl->error : 'empty response';
    } else {
        $snippet = trim(substr((string) $body, 0, 120));
        $probe['snippet'] = $snippet;
        $decoded = json_decode((string) $body, true);
        if (is_array($decoded) && array_key_exists('banks', $decoded)) {
            $probe['ok'] = true;
            $probe['bankcount'] = count($decoded['banks']);
        } else if (is_array($decoded) && isset($decoded['error'])) {
            $probe['error'] = 'API error: ' . json_encode($decoded['error']);
        } else if (stripos($snippet, '<!doctype') !== false || stripos($snippet, '<html') !== false) {
            $probe['error'] = 'Response is HTML, not JSON (routing or proxy misconfiguration).';
        } else {
            $probe['error'] = 'Response is not valid question/banks JSON.';
        }
    }
}

echo $OUTPUT->header();

echo html_writer::tag('p',
    'Moodle 5.2+ loads the quiz <strong>Switch bank</strong> list via REST: ' .
    '<code>GET /api/rest/v2/question/banks</code>. ' .
    'If the web server does not route that URL to <code>r.php</code>, the browser shows ' .
    '<code>Unexpected token &lt;</code> (HTML login/404 page instead of JSON).'
);

echo html_writer::start_tag('ul');
echo html_writer::tag('li', 'Moodle release: ' . s($CFG->release ?? 'unknown'));
echo html_writer::tag('li', 'r.php exists: ' . (is_readable($CFG->dirroot . '/r.php') ? 'yes' : 'no'));
echo html_writer::tag('li', '$CFG->routerconfigured: ' . ($routerconfigured ? 'true' : 'false / unset'));
echo html_writer::tag('li', 'JS apibase mode: ' . s($routerconfigured ? '{wwwroot}/api' : '{wwwroot}/r.php/api'));
echo html_writer::tag('li', 'Test course id: ' . s((string) $courseid));
echo html_writer::tag('li', 'Probe URL: ' . html_writer::link($banksurl, s($banksurl)));
echo html_writer::end_tag('ul');

if ($courseid < 2) {
    echo $OUTPUT->notification('No course found to probe. Pass ?courseid=NNN', 'warning');
} else if ($probe['ok']) {
    echo $OUTPUT->notification(
        'REST routing OK — question/banks returned JSON (' . (int) $probe['bankcount'] . ' banks).',
        'notifysuccess'
    );
} else {
    echo $OUTPUT->notification(
        'REST routing FAILED — HTTP ' . (int) $probe['httpcode'] .
        ($probe['error'] !== '' ? ' — ' . $probe['error'] : ''),
        'notifyproblem'
    );
    if ($probe['snippet'] !== '') {
        echo html_writer::tag('pre', s($probe['snippet']), ['class' => 'small text-muted']);
    }
}

echo html_writer::tag('h3', 'How to fix');

$www = parse_url($CFG->wwwroot, PHP_URL_PATH) ?: '';
$prefix = rtrim($www, '/');
$nginxroot = $prefix === '' ? '/' : $prefix . '/';

echo html_writer::start_tag('ol');
echo html_writer::tag('li',
    'Configure the web server so unknown URLs fall through to Moodle\'s router (<code>r.php</code>). ' .
    'Example for nginx (site in subdirectory — adjust path):<br>' .
    html_writer::tag('pre', s(
        "location {$nginxroot} {\n" .
        "    try_files \$uri \$uri/ {$nginxroot}r.php\$is_args\$args;\n" .
        "}\n"
    ))
);
echo html_writer::tag('li',
    'After routing works, add to <code>config.php</code>: <code>$CFG->routerconfigured = true;</code>'
);
echo html_writer::tag('li',
    '<strong>Quick workaround</strong> (if you cannot change nginx yet): remove or comment out ' .
    '<code>$CFG->routerconfigured = true;</code> so Moodle uses ' .
    '<code>/r.php/api/rest/v2/...</code> URLs, which work without pretty-url routing.'
);
echo html_writer::tag('li', 'Purge all caches, then retry Switch bank on the quiz Questions tab.');
echo html_writer::end_tag('ol');

echo html_writer::tag('p', html_writer::link(
    new moodle_url('/local/llassessment/check.php'),
    'Back to LL Assessment install check'
));

echo $OUTPUT->footer();
