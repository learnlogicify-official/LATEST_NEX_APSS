<?php
namespace local_nexcontest\external;

defined('MOODLE_INTERNAL') || die();

use core_external\external_api;
use core_external\external_function_parameters;
use core_external\external_single_structure;
use core_external\external_value;
use context_system;
use local_nexcontest\local\moderation;
use local_nexcontest\local\plagiarism;

class list_plagiarism extends external_api {
    public static function execute_parameters(): external_function_parameters {
        return new external_function_parameters([
            'contestid' => new external_value(PARAM_INT, 'Contest id'),
            'status' => new external_value(PARAM_ALPHA, 'open|confirmed|dismissed|all', VALUE_DEFAULT, 'open'),
            'limit' => new external_value(PARAM_INT, 'Limit', VALUE_DEFAULT, 50),
            'offset' => new external_value(PARAM_INT, 'Offset', VALUE_DEFAULT, 0),
        ]);
    }

    public static function execute(
        int $contestid,
        string $status = 'open',
        int $limit = 50,
        int $offset = 0
    ): array {
        $context = context_system::instance();
        self::validate_context($context);
        require_capability('local/nexcontest:manage', $context);
        $params = self::validate_parameters(
            self::execute_parameters(),
            compact('contestid', 'status', 'limit', 'offset')
        );
        $payload = plagiarism::list_matches(
            (int) $params['contestid'],
            (string) $params['status'],
            min(200, max(1, (int) $params['limit'])),
            max(0, (int) $params['offset'])
        );
        $payload['modlog'] = moderation::list_log((int) $params['contestid'], 40);
        return ['resultJson' => json_encode($payload)];
    }

    public static function execute_returns(): external_single_structure {
        return new external_single_structure([
            'resultJson' => new external_value(PARAM_RAW, 'matches'),
        ]);
    }
}
