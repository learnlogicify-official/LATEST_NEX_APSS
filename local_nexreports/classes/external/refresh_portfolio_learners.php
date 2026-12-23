<?php
// This file is part of Moodle - http://moodle.org/
/**
 * AJAX: Force-refresh NexPortfolio caches for scoped learners.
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
use core_external\external_single_structure;
use core_external\external_value;
use local_nexreports\local\access;
use local_nexreports\local\portfolio_report;

/**
 * Admin bulk refresh of student platform portfolios (NexReports Portfolio tab).
 */
class refresh_portfolio_learners extends external_api {

    public static function execute_parameters(): external_function_parameters {
        return new external_function_parameters([
            'cohortid' => new external_value(PARAM_INT, 'Cohort filter', VALUE_DEFAULT, 0),
            'platform' => new external_value(PARAM_ALPHANUMEXT, 'Platform key', VALUE_DEFAULT, ''),
            'search' => new external_value(PARAM_TEXT, 'Name/email search', VALUE_DEFAULT, ''),
            'institution' => new external_value(PARAM_TEXT, 'College filter', VALUE_DEFAULT, ''),
            'year' => new external_value(PARAM_TEXT, 'Year of passing', VALUE_DEFAULT, ''),
            'department' => new external_value(PARAM_TEXT, 'Department', VALUE_DEFAULT, ''),
            'offset' => new external_value(PARAM_INT, 'Batch offset', VALUE_DEFAULT, 0),
            'batchsize' => new external_value(PARAM_INT, 'Handles per batch', VALUE_DEFAULT, 20),
        ]);
    }

    public static function execute(
        int $cohortid = 0,
        string $platform = '',
        string $search = '',
        string $institution = '',
        string $year = '',
        string $department = '',
        int $offset = 0,
        int $batchsize = 20
    ): array {
        $context = context_system::instance();
        self::validate_context($context);
        access::require_reports();
        access::require_capability('local/nexreports:viewsite', $context);

        $params = self::validate_parameters(self::execute_parameters(), [
            'cohortid' => $cohortid,
            'platform' => $platform,
            'search' => $search,
            'institution' => $institution,
            'year' => $year,
            'department' => $department,
            'offset' => $offset,
            'batchsize' => $batchsize,
        ]);

        return portfolio_report::refresh_learners(
            (int) $params['cohortid'],
            (string) $params['platform'],
            (string) $params['search'],
            (string) $params['institution'],
            (string) $params['year'],
            (string) $params['department'],
            (int) $params['offset'],
            (int) $params['batchsize']
        );
    }

    public static function execute_returns(): external_single_structure {
        return new external_single_structure([
            'available' => new external_value(PARAM_INT, '1 when NexPortfolio is available'),
            'total' => new external_value(PARAM_INT, 'Total handles to refresh'),
            'processed' => new external_value(PARAM_INT, 'Handles processed so far'),
            'refreshed' => new external_value(PARAM_INT, 'Successful refreshes in this batch'),
            'failed' => new external_value(PARAM_INT, 'Failed refreshes in this batch'),
            'skipped' => new external_value(PARAM_INT, 'Skipped rows in this batch'),
            'nextOffset' => new external_value(PARAM_INT, 'Offset for the next batch'),
            'done' => new external_value(PARAM_INT, '1 when finished'),
            'message' => new external_value(PARAM_TEXT, 'Status message'),
        ]);
    }
}
