<?php
// This file is part of Moodle - http://moodle.org/
/**
 * Manage NexAiLab: enable or disable drills and tracks, check the connection.
 *
 * @package    local_nexailab
 * @copyright  2026 Nex Academy
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

require_once(__DIR__ . '/../../config.php');
require_once(__DIR__ . '/lib.php');

require_login();
$context = context_system::instance();
require_capability('local/nexailab:manage', $context);

use local_nexailab\local\drills;
use local_nexailab\local\llm;
use local_nexailab\local\projects;
use local_nexailab\local\usage;

$url = new moodle_url('/local/nexailab/manage.php');
$PAGE->set_url($url);
$PAGE->set_title(get_string('manage_title', 'local_nexailab'));
local_nexailab_setup_page($PAGE);

$type = optional_param('type', '', PARAM_ALPHA);
$toggleid = optional_param('toggle', 0, PARAM_INT);
if ($toggleid && in_array($type, ['drill', 'track'], true) && confirm_sesskey()) {
    $table = $type === 'drill' ? 'local_nexailab_drill' : 'local_nexailab_track';
    $record = $DB->get_record($table, ['id' => $toggleid], '*', MUST_EXIST);
    $record->enabled = $record->enabled ? 0 : 1;
    $record->timemodified = time();
    $DB->update_record($table, $record);
    redirect($url, get_string('managesaved', 'local_nexailab'), null, \core\output\notification::NOTIFY_SUCCESS);
}

$rowfor = static function (string $kind, stdClass $item) {
    return [
        'type' => $kind,
        'id' => (int) $item->id,
        'title' => format_string($item->title),
        'code' => $item->code,
        'enabled' => (bool) $item->enabled,
        'statuslabel' => get_string($item->enabled ? 'enabled' : 'disabled', 'local_nexailab'),
    ];
};

$data = local_nexailab_chrome_context(
    'manage',
    get_string('manage_title', 'local_nexailab'),
    get_string('manage_subtitle', 'local_nexailab')
);
$data += [
    'posturl' => $url->out(false),
    'sesskey' => sesskey(),
    'drills' => array_map(static function ($d) use ($rowfor) {
        return $rowfor('drill', $d);
    }, drills::all()),
    'tracks' => array_map(static function ($t) use ($rowfor) {
        return $rowfor('track', $t);
    }, projects::tracks(false)),
    'configured' => llm::is_configured(),
    'connection' => llm::is_configured()
        ? get_string('connectionok', 'local_nexailab', llm::model())
        : get_string('connectionmissing', 'local_nexailab'),
    'settingsurl' => (new moodle_url('/admin/settings.php', ['section' => 'local_nexailab']))->out(false),
    'callstoday' => usage::total_today(),
];

echo $OUTPUT->header();
echo $OUTPUT->render_from_template('local_nexailab/manage', $data);
echo $OUTPUT->footer();
