<?php
// This file is part of Moodle - http://moodle.org/
/**
 * Library functions for local_learnlogic.
 *
 * @package    local_learnlogic
 * @copyright  2026 Nex Academy
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

defined('MOODLE_INTERNAL') || die();

/**
 * Add NexPractice to the top custom menu (Moodle 4+/5 / RemUI).
 *
 * @param global_navigation $nav
 */
function local_learnlogic_extend_navigation(global_navigation $nav): void {
    global $CFG;

    if (!isloggedin() || isguestuser()) {
        return;
    }

    if (function_exists('local_nexnav_owns_topmenu') && local_nexnav_owns_topmenu()) {
        return;
    }

    $enabled = get_config('local_learnlogic', 'enablemenu');
    if ($enabled === '0') {
        return;
    }

    $context = context_system::instance();
    if (!has_capability('local/learnlogic:view', $context)) {
        return;
    }

    $url = '/local/learnlogic/index.php';
    $label = get_string('pluginname', 'local_learnlogic');

    if (!empty($CFG->branch) && (int) $CFG->branch >= 400) {
        $haystack = (string) ($CFG->custommenuitems ?? '');
        if (stripos($haystack, $url) === false) {
            $nodes = preg_split("/\r\n|\n|\r/", $haystack) ?: [];
            array_unshift($nodes, $label . '|' . $url);
            $CFG->custommenuitems = implode("\n", array_filter($nodes, static function ($line) {
                return trim((string) $line) !== '';
            }));
        }
        return;
    }

    $icon = new pix_icon('i/edit', '');
    $node = $nav->add(
        $label,
        new moodle_url($url),
        navigation_node::TYPE_CUSTOM,
        'learnlogic',
        'learnlogic',
        $icon
    );
    $node->showinflatnavigation = true;
}

/**
 * Legacy alias.
 *
 * @param global_navigation $nav
 */
function local_learnlogic_extends_navigation(global_navigation $nav): void {
    local_learnlogic_extend_navigation($nav);
}

/**
 * Supported language keys for CodeRunner prototypes.
 *
 * @return string[]
 */
function local_learnlogic_languages(): array {
    return ['python3', 'java', 'cpp', 'c', 'javascript', 'php'];
}

/**
 * XP amount for a difficulty key.
 *
 * @param string $difficulty
 * @return int
 */
function local_learnlogic_xp_for_difficulty(string $difficulty): int {
    $map = [
        'easy' => (int) (get_config('local_learnlogic', 'xp_easy') ?: 25),
        'medium' => (int) (get_config('local_learnlogic', 'xp_medium') ?: 50),
        'hard' => (int) (get_config('local_learnlogic', 'xp_hard') ?: 100),
        'veryhard' => (int) (get_config('local_learnlogic', 'xp_veryhard') ?: 100),
    ];
    return $map[$difficulty] ?? 25;
}

/**
 * Apply full-bleed NexPractice page chrome (body class + empty heading).
 *
 * @param moodle_page $page
 */
function local_learnlogic_setup_page(moodle_page $page): void {
    // fonts.css is not auto-included site-wide (only styles.css is).
    $page->requires->css('/local/learnlogic/fonts.css');
    $page->requires->css(new moodle_url('/local/learnlogic/styles.css', ['rev' => 2026090524]));
    $page->add_body_class('path-local-learnlogic');
    $page->add_body_class('ll-fullwidth');
    $page->set_pagelayout('standard');
    // Avoid Moodle's duplicate H1; banner carries the title.
    $page->set_heading('');
}

/**
 * Shared chrome for manage / import / edit screens (same shell as the learner UI).
 *
 * @param moodle_page $page
 */
function local_learnlogic_setup_manage_page(moodle_page $page): void {
    local_learnlogic_setup_page($page);
    $page->add_body_class('ll-manage-page');
    $page->requires->js_call_amd('local_learnlogic/manage', 'init');
}

/**
 * Template context for manage pages: brand header + NexPractice / manage nav.
 *
 * @param string $active manage|import|tags|create|edit
 * @return array
 */
function local_learnlogic_manage_shell_context(string $active = 'manage'): array {
    global $USER;

    $header = local_learnlogic_header_context((int) $USER->id);
    $header['title'] = get_string('pluginname', 'local_learnlogic');
    $header['eyebrow'] = get_string('manageeyebrow', 'local_learnlogic');
    $header['subtitle'] = get_string('manage_desc', 'local_learnlogic');

    return array_merge($header, [
        'listurl' => (new moodle_url('/local/learnlogic/index.php'))->out(false),
        'leaderboardurl' => (new moodle_url('/local/learnlogic/leaderboard.php'))->out(false),
        'manageurl' => (new moodle_url('/local/learnlogic/manage/index.php'))->out(false),
        'importurl' => (new moodle_url('/local/learnlogic/manage/import.php'))->out(false),
        'tagsurl' => (new moodle_url('/local/learnlogic/manage/tags.php'))->out(false),
        'xmlurl' => (new moodle_url('/local/learnlogic/manage/xml.php'))->out(false),
        'createurl' => (new moodle_url('/local/learnlogic/manage/edit.php'))->out(false),
        'canmanage' => true,
        'navmanage' => ($active === 'manage'),
        'navimport' => ($active === 'import'),
        'navtags' => ($active === 'tags'),
        'navxml' => ($active === 'xml'),
        'navcreate' => ($active === 'create' || $active === 'edit'),
    ]);
}

/**
 * Load CodeRunner Ace on a page (manage edit code fields, IDE).
 *
 * @param moodle_page $page
 * @return string Ace base URL (empty if unavailable)
 */
function local_learnlogic_load_ace(moodle_page $page): string {
    global $CFG;

    $acebase = '';
    $acedir = $CFG->dirroot . '/question/type/coderunner/ace';
    if (is_readable($acedir . '/ace.js')) {
        // Ace loads mode/theme files as separate static requests. The javascript.php
        // wrapper often 404s those paths — use the direct CodeRunner ace directory.
        $acebase = (new moodle_url('/question/type/coderunner/ace'))->out(false);
        $page->requires->js(new moodle_url('/question/type/coderunner/ace/ace.js'), true);
        $extras = [
            'ext-language_tools.js',
            'ext-modelist.js',
            'ext-searchbox.js',
            'ext-keybinding_menu.js',
        ];
        foreach ($extras as $file) {
            if (is_readable($acedir . '/' . $file)) {
                $page->requires->js(new moodle_url('/question/type/coderunner/ace/' . $file), true);
            }
        }
    }
    return $acebase;
}

/**
 * Logo for the IDE top bar (same source as NexLogin).
 *
 * @return array{url: string, invert: bool}
 */
function local_learnlogic_ide_logo(): array {
    $light = '';
    $dark = '';
    if (function_exists('local_nexlogin_resolve_logo_dark_url')) {
        $dark = (string) local_nexlogin_resolve_logo_dark_url();
        $light = function_exists('local_nexlogin_resolve_logo_light_url')
            ? (string) local_nexlogin_resolve_logo_light_url()
            : $dark;
    } else {
        global $OUTPUT;
        try {
            if (!empty($OUTPUT) && method_exists($OUTPUT, 'get_logo_url')) {
                $core = $OUTPUT->get_logo_url(null, 240);
                if ($core instanceof moodle_url) {
                    $light = $core->out(false);
                }
            }
        } catch (Throwable $e) {
            $light = '';
        }
    }

    $fallback = (new moodle_url('/local/learnlogic/pix/ll-wordmark.svg'))->out(false);
    if ($light !== '') {
        return ['url' => $light, 'invert' => false];
    }
    if ($dark !== '') {
        return ['url' => $dark, 'invert' => false];
    }
    return ['url' => $fallback, 'invert' => false];
}

/**
 * Extract HTML/text from a Moodle form editor element or plain string.
 *
 * @param mixed $value
 * @return string
 */
function local_learnlogic_editor_text($value): string {
    if (is_array($value)) {
        return (string) ($value['text'] ?? '');
    }
    return (string) $value;
}

/**
 * Full-screen IDE chrome for the problem page (quiz-attempt style).
 * Hides Moodle navbar/drawers/footer; loads CodeRunner Ace when available.
 *
 * @param moodle_page $page
 * @return string Ace base URL (empty if CodeRunner Ace not present)
 */
function local_learnlogic_setup_ide_page(moodle_page $page): string {
    local_learnlogic_setup_page($page);
    $page->add_body_class('ll-ide-attempt');
    $page->add_body_class('ll-ide-boot');
    // Keep standard layout so AMD + Ace scripts still boot; CSS hides Moodle chrome.
    return local_learnlogic_load_ace($page);
}

/**
 * Header banner payload (NexDashboard-style rings inside banner).
 *
 * @param int $userid
 * @return array
 */
function local_learnlogic_header_context(int $userid): array {
    global $DB;

    $stats = \local_learnlogic\local\gamification::user_stats($userid);
    $total = (int) $DB->count_records('local_learnlogic_problem', ['status' => 'ready']);
    $solved = (int) ($stats['solved'] ?? 0);

    // Funnel counts for current user (shown as rings inside the banner).
    // At least one ACCEPTED submission ⇒ completed (even if later attempts failed).
    $accepted = [];
    $attempted = [];
    if ($userid > 0 && $total > 0) {
        $attemptedids = $DB->get_fieldset_sql(
            "SELECT DISTINCT problemid
               FROM {local_learnlogic_submission}
              WHERE userid = ?",
            [$userid]
        );
        $acceptedids = $DB->get_fieldset_sql(
            "SELECT DISTINCT problemid
               FROM {local_learnlogic_submission}
              WHERE userid = ? AND status = ?",
            [$userid, 'ACCEPTED']
        );
        foreach ($attemptedids as $pid) {
            $attempted[(int) $pid] = true;
        }
        foreach ($acceptedids as $pid) {
            $accepted[(int) $pid] = true;
        }
    }
    $completed = count($accepted);
    $inprogress = 0;
    $notstarted = 0;
    $battledcount = 0;
    $battledmap = \local_learnlogic\local\battle_progress::won_map($userid);
    $ready = $DB->get_records('local_learnlogic_problem', ['status' => 'ready'], '', 'id');
    foreach ($ready as $p) {
        $pid = (int) $p->id;
        if (!empty($accepted[$pid])) {
            continue;
        }
        if (!empty($attempted[$pid])) {
            $inprogress++;
        } else if (!empty($battledmap[$pid])) {
            $battledcount++;
        } else {
            $notstarted++;
        }
    }

    $ranknum = !empty($stats['xp']) ? (int) ($stats['rank'] ?? 0) : 0;
    $rankedtotal = (int) ($stats['rankedtotal'] ?? 0);
    $streak = (int) ($stats['streak'] ?? 0);
    $rank = ($ranknum > 0 && $rankedtotal > 0)
        ? ($ranknum . ' / ' . $rankedtotal)
        : 'N/A';
    $longest = (int) ($stats['longest'] ?? 0);
    $xp = (int) ($stats['xp'] ?? 0);

    $ringc = 2 * M_PI * 42;
    $mk = static function (string $key, string $value, string $label, int $pct) use ($ringc): array {
        $pct = max(0, min(100, $pct));
        $len = ($pct / 100) * $ringc;
        return [
            'key' => $key,
            'value' => $value,
            'label' => $label,
            'pct' => $pct,
            'dash' => number_format($len, 2, '.', ''),
        ];
    };

    $pctof = static function (int $n) use ($total): int {
        return $total > 0 ? (int) round(($n / $total) * 100) : 0;
    };

    $streakden = max($longest, $streak, 7);
    $xpcap = max(4000, (int) round($xp * 0.9) ?: 1);
    $rankpct = ($ranknum > 0 && $rankedtotal > 0)
        ? (int) round((1 - (($ranknum - 1) / max(1, $rankedtotal))) * 100)
        : 0;

    return [
        'title' => get_string('pluginname', 'local_learnlogic'),
        'eyebrow' => get_string('practiceeyebrow', 'local_learnlogic'),
        'subtitle' => get_string('practicesubtitle', 'local_learnlogic'),
        'solved' => (string) $solved,
        'solvedtotal' => (string) $total,
        'xp' => (string) $xp,
        'streak' => (string) $streak,
        'longest' => (string) $longest,
        'rank' => $rank,
        'hasstats' => true,
        'stats' => [
            $mk('solved', (string) $solved, get_string('solved', 'local_learnlogic'), $pctof($solved)),
            $mk('streak', (string) $streak, get_string('streak', 'local_learnlogic'),
                (int) round(($streak / $streakden) * 100)),
            $mk('xp', (string) $xp, get_string('xp', 'local_learnlogic'),
                (int) round(($xp / $xpcap) * 100)),
            $mk('rank', $rank, get_string('rank', 'local_learnlogic'), $rankpct),
        ],
        // Kept for list AJAX / tabs (no longer rendered as a strip below the banner).
        'counts' => [
            'all' => $total,
            'completed' => $completed,
            'inprogress' => $inprogress,
            'battled' => $battledcount,
            'notstarted' => $notstarted,
        ],
        'userstats' => $stats + ['total' => $total],
    ];
}


/**
 * Serve questiontext images for NexPractice problem statements.
 *
 * Called by Moodle when pluginfile URLs were rewritten with
 * question_rewrite_question_preview_urls(..., 'local_learnlogic').
 *
 * @param context $previewcontext Preview context (system).
 * @param int $questionid Question id embedded in the URL.
 * @param context $filecontext Context that owns the stored file.
 * @param string $filecomponent File component.
 * @param string $filearea File area.
 * @param array $args Remaining path args (itemid + filename).
 * @param bool $forcedownload Whether to force download.
 * @param array $options Extra send_stored_file options.
 * @return void
 */
function local_learnlogic_question_preview_pluginfile($previewcontext, $questionid, $filecontext, $filecomponent,
        $filearea, $args, $forcedownload, $options = []): void {
    global $DB;

    $syscontext = context_system::instance();
    require_login();
    require_capability('local/learnlogic:view', $syscontext);

    $questionid = (int) $questionid;
    if ($questionid < 1 || $filearea !== 'questiontext') {
        send_file_not_found();
    }

    // Confirm the question lives in the claimed file context.
    $sql = 'SELECT q.id
              FROM {question} q
              JOIN {question_versions} qv ON qv.questionid = q.id
              JOIN {question_bank_entries} qbe ON qbe.id = qv.questionbankentryid
              JOIN {question_categories} qc ON qc.id = qbe.questioncategoryid
             WHERE q.id = :id
               AND qc.contextid = :contextid';
    if (!$DB->record_exists_sql($sql, ['id' => $questionid, 'contextid' => $filecontext->id])) {
        send_file_not_found();
    }

    // Only serve files for questions linked into NexPractice (any version on the bank entry).
    $linkedsql = 'SELECT 1
                     FROM {local_learnlogic_problem} p
                    WHERE p.sourcequestionid = :qid
                       OR EXISTS (
                            SELECT 1
                              FROM {question_versions} qv1
                              JOIN {question_versions} qv2
                                ON qv2.questionbankentryid = qv1.questionbankentryid
                             WHERE qv1.questionid = :qid2
                               AND qv2.questionid = p.sourcequestionid
                       )';
    if (!$DB->record_exists_sql($linkedsql, ['qid' => $questionid, 'qid2' => $questionid])) {
        send_file_not_found();
    }

    $fs = get_file_storage();
    $relativepath = implode('/', $args);
    $fullpath = "/{$filecontext->id}/{$filecomponent}/{$filearea}/{$relativepath}";
    $file = $fs->get_file_by_hash(sha1($fullpath));
    if (!$file || $file->is_directory()) {
        send_file_not_found();
    }

    send_stored_file($file, 0, 0, $forcedownload, $options);
}
