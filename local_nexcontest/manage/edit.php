<?php
// This file is part of Moodle - http://moodle.org/
/**
 * Create / edit a contest, stages, and problem attachments.
 *
 * @package   local_nexcontest
 * @copyright 2026 NexAcademy
 * @license   http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

require_once(__DIR__ . '/../../../config.php');
require_once(__DIR__ . '/../lib.php');

require_login();
global $DB, $USER, $PAGE, $OUTPUT;

$context = context_system::instance();
require_capability('local/nexcontest:manage', $context);

$id = optional_param('id', 0, PARAM_INT);
$action = optional_param('action', '', PARAM_ALPHA);

$PAGE->set_url(new moodle_url('/local/nexcontest/manage/edit.php', $id ? ['id' => $id] : []));
$PAGE->set_context($context);
$PAGE->set_title($id ? get_string('editcontest', 'local_nexcontest') : get_string('createcontest', 'local_nexcontest'));
local_nexcontest_setup_page($PAGE);
$PAGE->requires->css('/local/learnlogic/styles.css');
$PAGE->requires->css('/local/nexcontest/styles.css');

$contest = null;
if ($id > 0) {
    $contest = \local_nexcontest\local\manager::require_contest($id);
}

$error = '';

if ($action === 'save' && confirm_sesskey()) {
    try {
        $data = [
            'id' => $id,
            'name' => required_param('name', PARAM_TEXT),
            'slug' => optional_param('slug', '', PARAM_ALPHANUMEXT),
            'summary' => optional_param('summary', '', PARAM_TEXT),
            'ruleshtml' => optional_param('ruleshtml', '', PARAM_RAW),
            'format' => optional_param('format', 'flat_icpc', PARAM_ALPHANUMEXT),
            'visibility' => optional_param('visibility', 'public', PARAM_ALPHA),
            'status' => optional_param('status', 'draft', PARAM_ALPHA),
            'timestart' => optional_param('timestart', 0, PARAM_INT),
            'timeend' => optional_param('timeend', 0, PARAM_INT),
            'freezeseconds' => optional_param('freezeseconds', 0, PARAM_INT),
            'penaltyminutes' => optional_param('penaltyminutes', 20, PARAM_INT),
            'shieldenabled' => optional_param('shieldenabled', 0, PARAM_BOOL),
            'blockclipboard' => optional_param('blockclipboard', 0, PARAM_BOOL),
        ];

        $startlocal = optional_param('timestart_local', '', PARAM_TEXT);
        $endlocal = optional_param('timeend_local', '', PARAM_TEXT);
        if ($startlocal !== '') {
            $data['timestart'] = strtotime($startlocal) ?: 0;
        }
        if ($endlocal !== '') {
            $data['timeend'] = strtotime($endlocal) ?: 0;
        }

        $id = \local_nexcontest\local\manager::save_contest($data, (int) $USER->id);

        $stagenos = optional_param_array('stageno', [], PARAM_INT);
        $stagenames = optional_param_array('stagename', [], PARAM_TEXT);
        $unlockcounts = optional_param_array('unlockcount', [], PARAM_INT);
        $stages = [];
        $format = (string) $data['format'];
        foreach ($stagenos as $i => $stageno) {
            if ($format !== 'stage_round' && count($stages) >= 1) {
                break;
            }
            $stages[] = [
                'stageno' => (int) $stageno,
                'name' => (string) ($stagenames[$i] ?? ('Stage ' . $stageno)),
                'unlockcount' => (int) ($unlockcounts[$i] ?? 0),
                'sortorder' => (int) $stageno,
            ];
        }
        if (!$stages) {
            $stages = [['stageno' => 1, 'name' => 'Stage 1', 'unlockcount' => 0, 'sortorder' => 1]];
        }
        \local_nexcontest\local\stages::save_stages($id, $stages);

        $ids = optional_param_array('problemids', [], PARAM_INT);
        $ids = array_values(array_filter(array_map('intval', $ids)));
        $rawids = optional_param('problemidlist', '', PARAM_RAW);
        if (trim($rawids) !== '') {
            $parsed = preg_split('/[\s,;]+/', $rawids) ?: [];
            foreach ($parsed as $pid) {
                $pid = (int) $pid;
                if ($pid > 0) {
                    $ids[] = $pid;
                }
            }
        }
        $ids = array_values(array_unique($ids));
        $attachstage = optional_param('attach_stageid', 0, PARAM_INT);
        $attachstageno = optional_param('attach_stageno', 0, PARAM_INT);
        if ($ids) {
            if ($attachstageno > 0) {
                $sid = (int) $DB->get_field('local_nexcontest_stage', 'id', [
                    'contestid' => $id,
                    'stageno' => $attachstageno,
                ]);
                if ($sid > 0) {
                    $attachstage = $sid;
                }
            }
            if ($attachstage < 1) {
                $attachstage = \local_nexcontest\local\manager::ensure_default_stage($id);
            }
            \local_nexcontest\local\problems::attach_problems($id, $ids, $attachstage, false);
        }

        redirect(new moodle_url('/local/nexcontest/manage/edit.php', ['id' => $id]),
            get_string('contestsaved', 'local_nexcontest'));
    } catch (Throwable $e) {
        $error = $e->getMessage();
        if ($id > 0) {
            $contest = \local_nexcontest\local\manager::require_contest($id);
        }
    }
}

if ($action === 'removeproblem' && confirm_sesskey() && $id > 0) {
    $cpid = required_param('cpid', PARAM_INT);
    $DB->delete_records('local_nexcontest_problem', ['id' => $cpid, 'contestid' => $id]);
    redirect(new moodle_url('/local/nexcontest/manage/edit.php', ['id' => $id]));
}

$stages = [];
$problems = [];
$stageoptions = [];
$attachedids = [];
if ($contest) {
    $stages = array_values($DB->get_records('local_nexcontest_stage', ['contestid' => $contest->id], 'stageno ASC'));
    if (!$stages) {
        $stages = [(object) ['id' => 0, 'stageno' => 1, 'name' => 'Stage 1', 'unlockcount' => 0]];
    }
    foreach ($stages as $st) {
        $stageoptions[] = [
            'id' => (int) $st->id,
            'stageno' => (int) $st->stageno,
            'label' => ((int) $st->stageno) . '. ' . ($st->name ?: ('Stage ' . $st->stageno)),
        ];
    }
    $problems = \local_nexcontest\local\problems::list_problems((int) $contest->id, 0, [
        'page' => 0,
        'perpage' => 500,
    ])['items'];
    foreach ($problems as &$p) {
        $p['mapid'] = (int) ($p['id'] ?? 0);
        $p['contestid'] = (int) $contest->id;
        $diff = strtolower(preg_replace('/\s+/', '', (string) ($p['difficulty'] ?? '')));
        $p['difficulty'] = $diff ?: 'medium';
        $attachedids[] = (int) $p['problemid'];
    }
    unset($p);
} else {
    $stages = [(object) ['id' => 0, 'stageno' => 1, 'name' => 'Stage 1', 'unlockcount' => 0]];
}

$startlocal = '';
$endlocal = '';
if ($contest) {
    if ((int) $contest->timestart > 0) {
        $startlocal = date('Y-m-d\TH:i', (int) $contest->timestart);
    }
    if ((int) $contest->timeend > 0) {
        $endlocal = date('Y-m-d\TH:i', (int) $contest->timeend);
    }
}

$headerctx = local_nexcontest_header_context((int) $USER->id);
$headerctx['eyebrow'] = get_string('manage', 'local_nexcontest');
$headerctx['subtitle'] = get_string('managehint', 'local_nexcontest');

$PAGE->requires->js_call_amd('local_nexcontest/manage_edit', 'init', [[
    'contestId' => $id,
    'strings' => [
        'pickerempty' => get_string('pickerempty', 'local_nexcontest'),
        'pickerloading' => get_string('pickerloading', 'local_nexcontest'),
        'selectedcount' => get_string('selectedcount', 'local_nexcontest'),
    ],
]]);

$lobbyurl = (new moodle_url('/local/nexcontest/index.php'))->out(false);
$manageurl = (new moodle_url('/local/nexcontest/manage/index.php'))->out(false);

echo $OUTPUT->header();
echo $OUTPUT->render_from_template('local_nexcontest/manage_edit', array_merge($headerctx, [
    'sesskey' => sesskey(),
    'actionurl' => (new moodle_url('/local/nexcontest/manage/edit.php'))->out(false),
    'listurl' => $manageurl,
    'lobbyurl' => $lobbyurl,
    'manageurl' => $manageurl,
    'contesturl' => $id
        ? (new moodle_url('/local/nexcontest/contest.php', ['id' => $id]))->out(false)
        : '',
    'plagurl' => $id
        ? (new moodle_url('/local/nexcontest/manage/plagiarism.php', ['id' => $id]))->out(false)
        : '',
    'navlobby' => false,
    'navmanage' => true,
    'id' => $id,
    'isnew' => $id < 1,
    'name' => $contest->name ?? '',
    'slug' => $contest->slug ?? '',
    'summary' => $contest->summary ?? '',
    'ruleshtml' => $contest->ruleshtml ?? '',
    'format' => $contest->format ?? 'flat_icpc',
    'isflat' => ($contest->format ?? 'flat_icpc') === 'flat_icpc',
    'isstage' => ($contest->format ?? '') === 'stage_round',
    'visibility' => $contest->visibility ?? 'public',
    'ispublic' => ($contest->visibility ?? 'public') === 'public',
    'status' => $contest->status ?? 'draft',
    'isdraft' => ($contest->status ?? 'draft') === 'draft',
    'ispublished' => ($contest->status ?? '') === 'published',
    'timestart_local' => $startlocal,
    'timeend_local' => $endlocal,
    'freezeseconds' => (int) ($contest->freezeseconds ?? (int) get_config('local_nexcontest', 'defaultfreeze')),
    'penaltyminutes' => (int) ($contest->penaltyminutes ?? (int) get_config('local_nexcontest', 'defaultpenalty')),
    'shieldenabled' => $contest ? !empty($contest->shieldenabled) : true,
    'blockclipboard' => $contest ? !empty($contest->blockclipboard) : false,
    'stages' => array_map(static function ($s) {
        return [
            'id' => (int) ($s->id ?? 0),
            'stageno' => (int) $s->stageno,
            'name' => (string) $s->name,
            'unlockcount' => (int) $s->unlockcount,
        ];
    }, $stages),
    'stageoptions' => $stageoptions,
    'problems' => $problems,
    'problemcount' => count($problems),
    'hasproblems' => !empty($problems),
    'attachedjson' => json_encode($attachedids),
    'error' => $error,
    'haserror' => $error !== '',
    'title' => $id ? get_string('editcontest', 'local_nexcontest') : get_string('createcontest', 'local_nexcontest'),
    'subtitle' => $id
        ? get_string('editsubtitle', 'local_nexcontest')
        : get_string('createsubtitle', 'local_nexcontest'),
]));
echo $OUTPUT->footer();
