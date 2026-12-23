<?php
// This file is part of Moodle - http://moodle.org/
/**
 * Library functions for local_nexpass.
 *
 * @package    local_nexpass
 * @copyright  2026 Nex Academy
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

defined('MOODLE_INTERNAL') || die();

/**
 * Legacy callback — same gate as the Moodle 5 hook.
 */
function local_nexpass_before_http_headers(): void {
    \local_nexpass\local\access::enforce_gate();
    local_nexpass_enrol_prepare_assets();
}

/**
 * Page chrome for NexPass user pages (match NexDashboard / NexInterview).
 *
 * @param moodle_page $page
 */
function local_nexpass_setup_page(moodle_page $page): void {
    $page->set_context(context_system::instance());
    $page->set_pagelayout('standard');
    $page->set_heading('');
    $page->add_body_class('path-local-nexpass');
    $page->add_body_class('nxp-fullwidth');
    $page->requires->css('/local/nexpass/fonts.css');
    $page->requires->css('/local/nexpass/styles.css');
}

/**
 * Course being decorated on /enrol/index.php, or null.
 *
 * @return stdClass|null
 */
function local_nexpass_enrol_target_course(): ?stdClass {
    global $SCRIPT;

    $script = (string) $SCRIPT;
    if (strpos($script, '/enrol/index.php') !== 0 && $script !== '/enrol/index.php') {
        return null;
    }
    if (defined('CLI_SCRIPT') && CLI_SCRIPT) {
        return null;
    }
    if (defined('AJAX_SCRIPT') && AJAX_SCRIPT) {
        return null;
    }
    if (during_initial_install()) {
        return null;
    }

    $courseid = optional_param('id', 0, PARAM_INT);
    if ($courseid <= 0) {
        return null;
    }
    if (!in_array($courseid, \local_nexpass\local\catalog::sellable_course_ids(), true)) {
        return null;
    }

    try {
        $course = get_course($courseid);
    } catch (\Throwable $e) {
        return null;
    }
    return $course ?: null;
}

/**
 * Require CSS/JS for the enrol purchase panel while &lt;head&gt; is open.
 */
function local_nexpass_enrol_prepare_assets(): void {
    global $PAGE;

    $course = local_nexpass_enrol_target_course();
    if (!$course) {
        return;
    }

    $PAGE->requires->css('/local/nexpass/fonts.css');
    $PAGE->requires->css('/local/nexpass/styles.css');
    $PAGE->add_body_class('nxp-enrol-on');

    $configured = \local_nexpass\local\razorpay::is_configured();
    $PAGE->requires->js_call_amd('local_nexpass/checkout', 'init', [[
        'configured' => $configured,
        'mountEnrol' => true,
        'strings' => [
            'processing' => get_string('processing', 'local_nexpass'),
            'paymentfailed' => get_string('paymentfailed', 'local_nexpass'),
            'orderfailed' => get_string('orderfailed', 'local_nexpass'),
            'razorpaynotconfigured' => get_string('razorpaynotconfigured', 'local_nexpass'),
        ],
    ]]);
}

/**
 * Course overview image URL, if any.
 *
 * @param stdClass $course
 * @return string
 */
function local_nexpass_course_image_url(stdClass $course): string {
    $list = new \core_course_list_element($course);
    foreach ($list->get_course_overviewfiles() as $file) {
        if (!$file->is_valid_image()) {
            continue;
        }
        return \moodle_url::make_pluginfile_url(
            $file->get_contextid(),
            $file->get_component(),
            $file->get_filearea(),
            null,
            $file->get_filepath(),
            $file->get_filename()
        )->out(false);
    }
    return '';
}

/**
 * Classify a course module into a CLP content type.
 *
 * @param \cm_info $cm
 * @return string video|mcq|coding|article|resource|other
 */
function local_nexpass_classify_cm(\cm_info $cm): string {
    $mod = strtolower((string) $cm->modname);
    $name = core_text::strtolower((string) $cm->name);

    $videomods = ['url', 'hvp', 'videotime', 'video', 'mediaplugin', 'vimeo', 'youtube'];
    $mcqmods = ['quiz'];
    $codingmods = ['assign', 'workshop', 'vpl', 'nexcodelab', 'coding', 'code'];
    $articlemods = ['page', 'book', 'lesson', 'wiki', 'label', 'forum'];
    $resourcemods = ['resource', 'folder', 'file', 'imscp'];

    if (in_array($mod, $mcqmods, true)) {
        return 'mcq';
    }
    if (in_array($mod, $codingmods, true) || strpos($mod, 'code') !== false) {
        return 'coding';
    }
    if (in_array($mod, $videomods, true)
        || strpos($name, 'video') !== false
        || strpos($name, 'lecture') !== false
        || strpos($name, 'watch') !== false) {
        return 'video';
    }
    if ($mod === 'resource') {
        // Prefer video when the activity title looks like media; else downloadable.
        if (preg_match('/\.(mp4|webm|mov|mkv|m4v|avi)$/i', $name)
            || strpos($name, 'recording') !== false) {
            return 'video';
        }
        return 'resource';
    }
    if (in_array($mod, $articlemods, true)) {
        return 'article';
    }
    if (in_array($mod, $resourcemods, true)) {
        return 'resource';
    }
    return 'other';
}

/**
 * Build Udemy-style course landing data from Moodle course structure.
 *
 * @param stdClass $course
 * @param context_course $context
 * @return array
 */
function local_nexpass_get_course_clp_data(stdClass $course, context_course $context): array {
    global $DB;

    $videos = 0;
    $mcqs = 0;
    $coding = 0;
    $articles = 0;
    $resources = 0;
    $totallectures = 0;
    $sections = [];
    $sectioncount = 0;

    try {
        $modinfo = get_fast_modinfo($course);
    } catch (\Throwable $e) {
        $modinfo = null;
    }

    if ($modinfo) {
        foreach ($modinfo->get_section_info_all() as $section) {
            if ((int) $section->section === 0 && empty($section->name) && empty($modinfo->sections[$section->section])) {
                // Skip empty general section when unnamed.
                continue;
            }
            $cms = $modinfo->sections[$section->section] ?? [];
            if (!$cms && (int) $section->section === 0) {
                continue;
            }

            $sectionname = !empty($section->name)
                ? format_string($section->name, true, ['context' => $context])
                : get_string('sectionname', 'format_' . $course->format, (int) $section->section);
            if ($sectionname === '' || $sectionname === (string) (int) $section->section) {
                $sectionname = get_string('section') . ' ' . (int) $section->section;
            }

            $items = [];
            foreach ($cms as $cmid) {
                $cm = $modinfo->cms[$cmid] ?? null;
                if (!$cm || !$cm->uservisible || $cm->deletioninprogress) {
                    continue;
                }
                $type = local_nexpass_classify_cm($cm);
                switch ($type) {
                    case 'video':
                        $videos++;
                        break;
                    case 'mcq':
                        $mcqs++;
                        break;
                    case 'coding':
                        $coding++;
                        break;
                    case 'article':
                        $articles++;
                        break;
                    case 'resource':
                        $resources++;
                        break;
                }
                $totallectures++;
                $modlabel = get_string('pluginname', 'mod_' . $cm->modname);
                $items[] = [
                    'name' => format_string($cm->name, true, ['context' => $context]),
                    'modname' => $cm->modname,
                    'modlabel' => $modlabel,
                    'type' => $type,
                    'is_video' => $type === 'video',
                    'is_mcq' => $type === 'mcq',
                    'is_coding' => $type === 'coding',
                    'is_article' => $type === 'article',
                    'is_resource' => $type === 'resource',
                    'is_other' => $type === 'other',
                ];
            }

            if (!$items && (int) $section->section === 0) {
                continue;
            }

            $sectioncount++;
            $itemcount = count($items);
            $sections[] = [
                'index' => $sectioncount,
                'name' => $sectionname,
                'itemcount' => $itemcount,
                'itemcountlabel' => $itemcount === 1
                    ? get_string('enrollectureone', 'local_nexpass')
                    : get_string('enrollectures', 'local_nexpass', $itemcount),
                'expanded' => $sectioncount === 1,
                'items' => $items,
                'hasitems' => $itemcount > 0,
            ];
        }
    }

    // Instructors (teachers / editing teachers).
    $instructors = [];
    try {
        $roles = get_archetype_roles('editingteacher') + get_archetype_roles('teacher');
        $roleids = array_map(static fn($r) => (int) $r->id, $roles);
        if ($roleids) {
            $users = get_role_users($roleids, $context, false, 'u.id,u.firstname,u.lastname,u.alternatename,u.firstnamephonetic,u.lastnamephonetic,u.middlename', 'u.lastname ASC, u.firstname ASC');
            $seen = [];
            foreach ($users as $user) {
                if (isset($seen[$user->id])) {
                    continue;
                }
                $seen[$user->id] = true;
                $instructors[] = [
                    'fullname' => fullname($user),
                    'picture' => '',
                ];
            }
        }
    } catch (\Throwable $e) {
        $instructors = [];
    }

    $studentcount = 0;
    try {
        $studentcount = count_enrolled_users($context, '', 0, true);
    } catch (\Throwable $e) {
        $studentcount = 0;
    }

    // Learning outcomes from summary list items, else first section titles.
    $outcomes = [];
    if (!empty($course->summary)) {
        if (preg_match_all('/<li[^>]*>(.*?)<\/li>/is', $course->summary, $m)) {
            foreach ($m[1] as $raw) {
                $text = trim(html_to_text($raw, 0, false));
                if ($text !== '') {
                    $outcomes[] = ['text' => $text];
                }
                if (count($outcomes) >= 10) {
                    break;
                }
            }
        }
    }
    if (!$outcomes) {
        foreach (array_slice($sections, 0, 8) as $sec) {
            $outcomes[] = ['text' => $sec['name']];
        }
    }

    // Requirements: short defaults when none in summary.
    $requirements = [
        ['text' => get_string('enrolreqdevice', 'local_nexpass')],
        ['text' => get_string('enrolreqinternet', 'local_nexpass')],
    ];

    $headline = '';
    if (!empty($course->summary)) {
        $plain = trim(html_to_text($course->summary, 0, false));
        $plain = preg_replace('/\s+/', ' ', $plain);
        if (core_text::strlen($plain) > 180) {
            $headline = core_text::substr($plain, 0, 177) . '…';
        } else {
            $headline = $plain;
        }
    }

    $langcode = current_language();
    $langname = $langcode;
    try {
        $translations = get_string_manager()->get_list_of_translations(true);
        if (!empty($translations[$langcode])) {
            $langname = $translations[$langcode];
        }
    } catch (\Throwable $e) {
        // Keep code.
    }

    $updated = !empty($course->timemodified)
        ? userdate((int) $course->timemodified, get_string('strftimemonthyear', 'langconfig'))
        : '';

    $includes = [];
    if ($videos > 0) {
        $includes[] = [
            'label' => $videos === 1
                ? get_string('enrolincludevideoone', 'local_nexpass')
                : get_string('enrolincludevideos', 'local_nexpass', $videos),
            'icon' => 'video',
        ];
    }
    if ($articles > 0) {
        $includes[] = [
            'label' => $articles === 1
                ? get_string('enrolincludearticleone', 'local_nexpass')
                : get_string('enrolincludearticles', 'local_nexpass', $articles),
            'icon' => 'article',
        ];
    }
    if ($mcqs > 0) {
        $includes[] = [
            'label' => $mcqs === 1
                ? get_string('enrolincludemcqone', 'local_nexpass')
                : get_string('enrolincludemcqs', 'local_nexpass', $mcqs),
            'icon' => 'mcq',
        ];
    }
    if ($coding > 0) {
        $includes[] = [
            'label' => $coding === 1
                ? get_string('enrolincludecodingone', 'local_nexpass')
                : get_string('enrolincludecoding', 'local_nexpass', $coding),
            'icon' => 'coding',
        ];
    }
    if ($resources > 0) {
        $includes[] = [
            'label' => $resources === 1
                ? get_string('enrolincluderesourceone', 'local_nexpass')
                : get_string('enrolincluderesources', 'local_nexpass', $resources),
            'icon' => 'resource',
        ];
    }
    $includes[] = [
        'label' => get_string('include_courselifetime', 'local_nexpass'),
        'icon' => 'lifetime',
    ];
    $includes[] = [
        'label' => get_string('enrolincludecertificate', 'local_nexpass'),
        'icon' => 'certificate',
    ];

    $statsbits = [];
    if ($sectioncount > 0) {
        $statsbits[] = $sectioncount === 1
            ? get_string('enrolsectionone', 'local_nexpass')
            : get_string('enrolsections', 'local_nexpass', $sectioncount);
    }
    if ($totallectures > 0) {
        $statsbits[] = $totallectures === 1
            ? get_string('enrollectureone', 'local_nexpass')
            : get_string('enrollectures', 'local_nexpass', $totallectures);
    }

    return [
        'videos_count' => $videos,
        'mcqs_count' => $mcqs,
        'coding_count' => $coding,
        'articles_count' => $articles,
        'resources_count' => $resources,
        'sections_count' => $sectioncount,
        'lectures_count' => $totallectures,
        'sections' => $sections,
        'hassections' => !empty($sections),
        'curriculum_stats' => implode(' • ', $statsbits),
        'instructors' => $instructors,
        'hasinstructors' => !empty($instructors),
        'instructor_names' => implode(', ', array_column($instructors, 'fullname')),
        'student_count' => $studentcount,
        'hasstudents' => $studentcount > 0,
        'student_count_label' => $studentcount === 1
            ? get_string('enrolstudentone', 'local_nexpass')
            : get_string('enrolstudents', 'local_nexpass', number_format($studentcount)),
        'outcomes' => $outcomes,
        'hasoutcomes' => !empty($outcomes),
        'requirements' => $requirements,
        'headline' => $headline,
        'hashheadline' => $headline !== '',
        'language' => $langname,
        'updated' => $updated,
        'hasupdated' => $updated !== '',
        'includes' => $includes,
        'hasincludes' => !empty($includes),
        'show_more_sections' => $sectioncount > 6,
        'more_sections_label' => $sectioncount > 6
            ? get_string('enrolmoresections', 'local_nexpass', $sectioncount - 6)
            : '',
        'visible_sections' => array_slice($sections, 0, 6),
        'hidden_sections' => array_slice($sections, 6),
        'hashidden_sections' => $sectioncount > 6,
    ];
}

/**
 * Inject improved not-enrolled course UI with Razorpay CTA.
 */
function local_nexpass_before_footer(): void {
    global $OUTPUT, $USER, $DB;

    $course = local_nexpass_enrol_target_course();
    if (!$course) {
        return;
    }

    $courseid = (int) $course->id;
    $context = context_course::instance($courseid);
    $sku = 'course_' . $courseid;

    $isenrolled = false;
    if (isloggedin() && !isguestuser()) {
        $isenrolled = is_enrolled($context, $USER, '', true);
    }

    $pricing = null;
    try {
        $pricing = \local_nexpass\local\pricing::sku($sku);
    } catch (\Throwable $e) {
        return;
    }

    $configured = \local_nexpass\local\razorpay::is_configured();
    $fullname = format_string($course->fullname, true, ['context' => $context]);
    $summary = '';
    if (!empty($course->summary)) {
        $summary = format_text($course->summary, $course->summaryformat, [
            'context' => $context,
            'overflowdiv' => false,
            'noclean' => false,
        ]);
    }

    $categoryname = '';
    if (!empty($course->category)) {
        $cat = $DB->get_record('course_categories', ['id' => (int) $course->category], 'id,name');
        if ($cat) {
            $categoryname = format_string($cat->name);
        }
    }

    $imageurl = local_nexpass_course_image_url($course);
    $loginurl = (new moodle_url('/login/index.php', [
        'wantsurl' => (new moodle_url('/enrol/index.php', ['id' => $courseid]))->out_as_local_url(false),
    ]))->out(false);
    $courseurl = (new moodle_url('/course/view.php', ['id' => $courseid]))->out(false);
    $pricingurl = (new moodle_url('/local/nexpass/pricing.php'))->out(false);

    $loggedin = isloggedin() && !isguestuser();
    $canbuy = $loggedin && !$isenrolled && $configured;

    $clp = local_nexpass_get_course_clp_data($course, $context);

    echo $OUTPUT->render_from_template('local_nexpass/enrol_course', array_merge($clp, [
        'courseid' => $courseid,
        'sku' => $sku,
        'fullname' => $fullname,
        'hassummary' => $summary !== '',
        'summary' => $summary,
        'hascategory' => $categoryname !== '',
        'category' => $categoryname,
        'hasimage' => $imageurl !== '',
        'imageurl' => $imageurl,
        'price' => $pricing['discounted_display'],
        'has_discount' => !empty($pricing['has_discount']),
        'actual_price' => $pricing['actual_display'],
        'save_label' => !empty($pricing['has_discount'])
            ? get_string('savelabel', 'local_nexpass', $pricing['percent'])
            : '',
        'period_label' => get_string('onetime', 'local_nexpass'),
        'lifetime' => get_string('courselifetime', 'local_nexpass'),
        'include_enrol' => get_string('include_courseenrol', 'local_nexpass'),
        'include_lifetime' => get_string('include_courselifetime', 'local_nexpass'),
        'paywith' => get_string('paywithrazorpay', 'local_nexpass'),
        'configured' => $configured,
        'notconfiguredmsg' => get_string('razorpaynotconfigured', 'local_nexpass'),
        'loggedin' => $loggedin,
        'isenrolled' => $isenrolled,
        'canbuy' => $canbuy,
        'loginurl' => $loginurl,
        'courseurl' => $courseurl,
        'pricingurl' => $pricingurl,
        'ctabuy' => get_string('enrolgetstarted', 'local_nexpass'),
        'ctalogin' => get_string('enrolloginbuy', 'local_nexpass'),
        'ctaenrolled' => get_string('enrolcontinue', 'local_nexpass'),
        'viewplans' => get_string('enrolviewplans', 'local_nexpass'),
        'breadcrumb' => get_string('enrolbreadcrumb', 'local_nexpass'),
        'detailsheading' => get_string('enroldetails', 'local_nexpass'),
        'descriptionheading' => get_string('enroldescription', 'local_nexpass'),
        'kicker' => get_string('enrolkicker', 'local_nexpass'),
        'learntitle' => get_string('enrollearntitle', 'local_nexpass'),
        'contenttitle' => get_string('enrolcontenttitle', 'local_nexpass'),
        'includestitle' => get_string('enrolincludestitle', 'local_nexpass'),
        'reqtitle' => get_string('enrolreqtitle', 'local_nexpass'),
        'instructortitle' => get_string('enrolinstructortitle', 'local_nexpass'),
        'createdby' => get_string('enrolcreatedby', 'local_nexpass'),
        'expandall' => get_string('enrolexpandall', 'local_nexpass'),
        'collapseall' => get_string('enrolcollapseall', 'local_nexpass'),
        'showmore' => get_string('enrolshowmore', 'local_nexpass'),
        'showless' => get_string('enrolshowless', 'local_nexpass'),
        'previewlabel' => get_string('enrolpreview', 'local_nexpass'),
        'updatedlabel' => get_string('enrolupdated', 'local_nexpass', $clp['updated']),
    ]));
}
