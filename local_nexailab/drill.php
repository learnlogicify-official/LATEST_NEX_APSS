<?php
// This file is part of Moodle - http://moodle.org/
/**
 * A single drill workspace.
 *
 * @package    local_nexailab
 * @copyright  2026 Nex Academy
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

require_once(__DIR__ . '/../../config.php');
require_once(__DIR__ . '/lib.php');

require_login();
$context = context_system::instance();
require_capability('local/nexailab:view', $context);

use local_nexailab\local\drills;
use local_nexailab\local\llm;

$code = required_param('code', PARAM_ALPHANUMEXT);
$drill = drills::get_by_code($code);
if (!$drill) {
    throw new moodle_exception('drillnotfound', 'local_nexailab', new moodle_url('/local/nexailab/index.php'));
}

$PAGE->set_url(new moodle_url('/local/nexailab/drill.php', ['code' => $code]));
$PAGE->set_title(format_string($drill->title));
local_nexailab_setup_page($PAGE);
if ($drill->code === 'prompting') {
    // Problem-IDE layout: full-screen workspace, Moodle chrome hidden.
    $PAGE->add_body_class('nxa-ide-attempt');
    $PAGE->add_body_class('has-nxa-ide');
}

$config = drills::config($drill);
$userid = (int) $USER->id;
$mark = drills::passmark();
$canattempt = has_capability('local/nexailab:attempt', $context);

$attempts = [];
foreach (drills::recent_attempts($userid, (int) $drill->id) as $row) {
    $attempts[] = [
        'date' => userdate((int) $row->timecreated, get_string('strftimedatetimeshort', 'langconfig')),
        'score' => (int) $row->score,
        'passed' => (int) $row->score >= $mark,
    ];
}

$data = local_nexailab_chrome_context('hub', format_string($drill->title), get_string('hub_subtitle', 'local_nexailab'));
$data += [
    'huburl' => (new moodle_url('/local/nexailab/index.php'))->out(false),
    'brief' => format_text((string) $drill->brief, FORMAT_MARKDOWN, ['context' => $context]),
    'passmark' => $mark,
    'attempts' => $attempts,
    'hasattempts' => !empty($attempts),
];

$labelkeys = [
    'yourscore', 'resultpassed', 'resultnotpassed', 'passmarkis', 'casepass', 'casefail', 'hiddencases',
    'visiblecases', 'showdetails', 'userinput', 'modeloutput', 'toolcalls', 'finalreply', 'notoolcalls',
    'running', 'runchecks', 'category_core', 'category_out_of_scope', 'category_injection',
    'category_hallucination', 'category_messy', 'category_tool', 'category_clarify', 'category_chain',
    'category_none', 'vibechecking', 'submitaudit', 'fullscreen', 'exitfullscreen', 'ide_overview', 'ide_passed',
    'ide_failed', 'ide_score', 'ide_passmark', 'ide_cases', 'ide_allpassed', 'ide_failedon', 'ide_hiddennote',
    'ide_casegrid', 'characters', 'consoleresults',
];
$labels = [];
foreach ($labelkeys as $key) {
    $labels[$key] = get_string($key, 'local_nexailab');
}
$labels['passmarkis'] = get_string('passmarkis', 'local_nexailab', $mark);

if (!llm::is_configured() && $drill->code !== 'vibe') {
    \core\notification::warning(get_string('llmnotconfigured', 'local_nexailab'));
}

$last = $canattempt ? drills::last_submission($userid, (int) $drill->id) : '';

switch ($drill->code) {
    case 'prompting':
        $data += [
            'dataset' => $config['dataset'],
            'contract' => $config['contract'],
            'prefill' => $last,
            'visiblecases' => drills::public_items($config['cases']),
            'bestscore' => (int) (drills::best_scores($userid)[(int) $drill->id] ?? 0),
        ];
        $template = 'local_nexailab/drill_prompting';
        $module = 'local_nexailab/drill_prompting';
        break;

    case 'agent':
        $saved = json_decode($last, true);
        $savedtools = (is_array($saved) && isset($saved['tools']) && is_array($saved['tools'])) ? $saved['tools'] : [];
        $tools = [];
        foreach ($config['tools'] as $tool) {
            $tools[] = [
                'name' => $tool['name'],
                'description' => (string) ($savedtools[$tool['name']] ?? $tool['default_description']),
            ];
        }
        $data += [
            'visible' => drills::public_items($config['scenarios']),
            'tools' => $tools,
            'prefill' => (is_array($saved) && isset($saved['prompt'])) ? (string) $saved['prompt'] : '',
        ];
        $template = 'local_nexailab/drill_agent';
        $module = 'local_nexailab/drill_agent';
        break;

    case 'vibe':
        $saved = json_decode($last, true);
        $data += [
            'starter' => (is_array($saved) && !empty($saved['code'])) ? (string) $saved['code'] : $config['starter'],
            'notes' => (is_array($saved) && isset($saved['notes'])) ? (string) $saved['notes'] : '',
            'minnotes' => (int) $config['min_notes'],
        ];
        $template = 'local_nexailab/drill_vibe';
        $module = 'local_nexailab/drill_vibe';
        break;

    default:
        throw new moodle_exception('drillnotfound', 'local_nexailab');
}

$PAGE->requires->js_call_amd($module, 'init', [[
    'code' => $drill->code,
    'canattempt' => $canattempt,
    'labels' => $labels,
    'passmark' => $mark,
]]);

echo $OUTPUT->header();
echo $OUTPUT->render_from_template($template, $data);
echo $OUTPUT->footer();
