<?php
namespace local_nexcontest\external;

defined('MOODLE_INTERNAL') || die();

use core_external\external_api;
use core_external\external_function_parameters;
use core_external\external_single_structure;
use core_external\external_value;
use context_system;
use local_nexcontest\local\problems;

class list_problems extends external_api {
    public static function execute_parameters(): external_function_parameters {
        return new external_function_parameters([
            'contestid' => new external_value(PARAM_INT, 'Contest id'),
            'stageid' => new external_value(PARAM_INT, 'Stage id', VALUE_DEFAULT, 0),
            'status' => new external_value(PARAM_ALPHA, 'any|unsolved|attempted|accepted', VALUE_DEFAULT, 'any'),
            'search' => new external_value(PARAM_TEXT, 'Search', VALUE_DEFAULT, ''),
            'difficulty' => new external_value(PARAM_ALPHANUMEXT, 'Difficulty filter', VALUE_DEFAULT, ''),
            'page' => new external_value(PARAM_INT, 'Page', VALUE_DEFAULT, 0),
            'perpage' => new external_value(PARAM_INT, 'Per page', VALUE_DEFAULT, 40),
        ]);
    }

    public static function execute(
        int $contestid,
        int $stageid = 0,
        string $status = 'any',
        string $search = '',
        string $difficulty = '',
        int $page = 0,
        int $perpage = 40
    ): array {
        global $USER;
        $context = context_system::instance();
        self::validate_context($context);
        require_capability('local/nexcontest:view', $context);
        $params = self::validate_parameters(self::execute_parameters(), compact(
            'contestid', 'stageid', 'status', 'search', 'difficulty', 'page', 'perpage'
        ));
        $result = problems::list_problems((int) $params['contestid'], (int) $USER->id, [
            'stageid' => (int) $params['stageid'],
            'status' => (string) $params['status'],
            'search' => (string) $params['search'],
            'difficulty' => (string) $params['difficulty'],
            'page' => (int) $params['page'],
            'perpage' => (int) $params['perpage'],
        ]);
        return [
            'itemsJson' => json_encode($result['items']),
            'total' => (int) $result['total'],
            'page' => (int) $result['page'],
            'perpage' => (int) $result['perpage'],
            'locked' => !empty($result['locked']),
            'stageid' => (int) ($result['stageid'] ?? 0),
        ];
    }

    public static function execute_returns(): external_single_structure {
        return new external_single_structure([
            'itemsJson' => new external_value(PARAM_RAW, 'problems json'),
            'total' => new external_value(PARAM_INT, 'total'),
            'page' => new external_value(PARAM_INT, 'page'),
            'perpage' => new external_value(PARAM_INT, 'perpage'),
            'locked' => new external_value(PARAM_BOOL, 'stage locked', VALUE_DEFAULT, false),
            'stageid' => new external_value(PARAM_INT, 'stage id', VALUE_DEFAULT, 0),
        ]);
    }
}
