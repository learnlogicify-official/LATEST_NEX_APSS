<?php
// This file is part of Moodle - http://moodle.org/
/**
 * AJAX: fresh NexReports overview dashboard snapshot.
 *
 * @package    local_nexreports
 * @copyright  2026 Nex Academy
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

namespace local_nexreports\external;

defined('MOODLE_INTERNAL') || die();

use context_system;
use core_external\external_api;
use core_external\external_function_parameters;
use core_external\external_multiple_structure;
use core_external\external_single_structure;
use core_external\external_value;
use local_nexreports\local\access;
use local_nexreports\local\dashboard;

/**
 * Full-width overview dashboard payload.
 */
class get_dashboard extends external_api {

    public static function execute_parameters(): external_function_parameters {
        return new external_function_parameters([
            'days' => new external_value(PARAM_INT, 'Period length in days (7 or 30)', VALUE_DEFAULT, 7),
        ]);
    }

    public static function execute(int $days = 7): array {
        $context = context_system::instance();
        self::validate_context($context);
        access::require_reports();
        access::require_capability('local/nexreports:viewsite', $context);
        $params = self::validate_parameters(self::execute_parameters(), ['days' => $days]);
        return dashboard::snapshot((int) $params['days']);
    }

    public static function execute_returns(): external_single_structure {
        $kpi = new external_single_structure([
            'key' => new external_value(PARAM_ALPHANUMEXT, 'KPI key'),
            'label' => new external_value(PARAM_TEXT, 'Label'),
            'value' => new external_value(PARAM_INT, 'Value'),
            'previous' => new external_value(PARAM_INT, 'Previous'),
            'change' => new external_value(PARAM_FLOAT, 'Change pct'),
            'tone' => new external_value(PARAM_ALPHANUMEXT, 'Tone'),
            'static' => new external_value(PARAM_BOOL, 'No period delta'),
            'hint' => new external_value(PARAM_TEXT, 'Definition hint', VALUE_DEFAULT, ''),
        ]);
        $course = new external_single_structure([
            'rank' => new external_value(PARAM_INT, 'Rank', VALUE_OPTIONAL),
            'courseid' => new external_value(PARAM_INT, 'Course id'),
            'name' => new external_value(PARAM_TEXT, 'Course name'),
            'url' => new external_value(PARAM_URL, 'Course URL'),
            'enrolments' => new external_value(PARAM_INT, 'Enrolments', VALUE_OPTIONAL),
        ]);
        $user = new external_single_structure([
            'userid' => new external_value(PARAM_INT, 'User id'),
            'fullname' => new external_value(PARAM_TEXT, 'Name'),
            'url' => new external_value(PARAM_URL, 'Profile URL'),
            'onlinesince' => new external_value(PARAM_TEXT, 'Online label', VALUE_OPTIONAL),
            'active' => new external_value(PARAM_BOOL, 'Active now', VALUE_OPTIONAL),
        ]);

        return new external_single_structure([
            'period' => new external_value(PARAM_INT, 'Period days'),
            'generated' => new external_value(PARAM_INT, 'Generated unix'),
            'scopetitle' => new external_value(PARAM_TEXT, 'Scope title'),
            'scopesubtitle' => new external_value(PARAM_TEXT, 'Scope subtitle'),
            'issiteadmin' => new external_value(PARAM_BOOL, 'Site admin'),
            'isscoped' => new external_value(PARAM_BOOL, 'Scoped admin'),
            'kpis' => new external_multiple_structure($kpi),
            'activity' => new external_single_structure([
                'labels' => new external_multiple_structure(new external_value(PARAM_TEXT, 'Label')),
                'active' => new external_multiple_structure(new external_value(PARAM_INT, 'Active')),
                'enrolments' => new external_multiple_structure(new external_value(PARAM_INT, 'Enrolments')),
                'completions' => new external_multiple_structure(new external_value(PARAM_INT, 'Completions')),
                'averageactive' => new external_value(PARAM_INT, 'Avg active'),
                'totalactive' => new external_value(PARAM_INT, 'Total active'),
                'totalenrolments' => new external_value(PARAM_INT, 'Total enrolments'),
                'totalcompletions' => new external_value(PARAM_INT, 'Total completions'),
                'activechange' => new external_value(PARAM_FLOAT, 'Avg active change pct'),
            ]),
            'timespent' => new external_single_structure([
                'available' => new external_value(PARAM_BOOL, 'Log data available'),
                'labels' => new external_multiple_structure(new external_value(PARAM_TEXT, 'Label')),
                'values' => new external_multiple_structure(new external_value(PARAM_INT, 'Minutes')),
                'average' => new external_value(PARAM_INT, 'Average minutes / day'),
                'total' => new external_value(PARAM_INT, 'Total minutes'),
                'change' => new external_value(PARAM_FLOAT, 'Average change pct'),
                'selecteduserid' => new external_value(PARAM_INT, 'Selected user id'),
                'selectedusername' => new external_value(PARAM_TEXT, 'Selected user name'),
            ]),
            'popularcourses' => new external_multiple_structure($course),
            'realtimeusers' => new external_multiple_structure($user),
            'products' => new external_multiple_structure($kpi),
        ]);
    }
}
