<?php
// This file is part of Moodle - http://moodle.org/
/**
 * Capstone review queue.
 *
 * @package    local_nexailab
 * @copyright  2026 Nex Academy
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

require_once(__DIR__ . '/../../config.php');
require_once(__DIR__ . '/lib.php');

require_login();
$context = context_system::instance();
require_capability('local/nexailab:review', $context);

$PAGE->set_url(new moodle_url('/local/nexailab/review.php'));
$PAGE->set_title(get_string('review_title', 'local_nexailab'));
local_nexailab_setup_page($PAGE);

$names = \core_user\fields::for_name()->get_sql('u');
$build = static function (string $status, string $orderby, int $limit) use ($DB, $names) {
    $sql = "SELECT p.id, p.status, p.score, p.timesubmitted, p.timereviewed, t.title AS tracktitle {$names->selects}
              FROM {local_nexailab_project} p
              JOIN {local_nexailab_track} t ON t.id = p.trackid
              JOIN {user} u ON u.id = p.userid
             WHERE p.status = :status
          ORDER BY {$orderby}";
    $rows = [];
    foreach ($DB->get_records_sql($sql, ['status' => $status], 0, $limit) as $row) {
        $stamp = $status === 'submitted' ? (int) $row->timesubmitted : (int) $row->timereviewed;
        $rows[] = [
            'learner' => fullname($row),
            'track' => format_string($row->tracktitle),
            'date' => userdate($stamp, get_string('strftimedatetimeshort', 'langconfig')),
            'score' => (int) $row->score,
            'url' => (new moodle_url('/local/nexailab/review_project.php', ['id' => $row->id]))->out(false),
        ];
    }
    return $rows;
};

$pending = $build('submitted', 'p.timesubmitted ASC', 100);
$done = $build('reviewed', 'p.timereviewed DESC', 20);

$data = local_nexailab_chrome_context(
    'review',
    get_string('review_title', 'local_nexailab'),
    get_string('review_subtitle', 'local_nexailab')
);
$data += [
    'pending' => $pending,
    'haspending' => !empty($pending),
    'done' => $done,
    'hasdone' => !empty($done),
];

echo $OUTPUT->header();
echo $OUTPUT->render_from_template('local_nexailab/review', $data);
echo $OUTPUT->footer();
