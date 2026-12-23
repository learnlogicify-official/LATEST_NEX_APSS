<?php
namespace local_nexcontest\external;

defined('MOODLE_INTERNAL') || die();

use core_external\external_api;
use core_external\external_function_parameters;
use core_external\external_single_structure;
use core_external\external_value;
use context_system;
use local_nexcontest\local\plagiarism;

class get_plagiarism_match extends external_api {
    public static function execute_parameters(): external_function_parameters {
        return new external_function_parameters([
            'matchid' => new external_value(PARAM_INT, 'Match id'),
        ]);
    }

    public static function execute(int $matchid): array {
        $context = context_system::instance();
        self::validate_context($context);
        require_capability('local/nexcontest:manage', $context);
        $params = self::validate_parameters(self::execute_parameters(), compact('matchid'));
        $payload = plagiarism::get_match_detail((int) $params['matchid']);
        return ['resultJson' => json_encode($payload)];
    }

    public static function execute_returns(): external_single_structure {
        return new external_single_structure([
            'resultJson' => new external_value(PARAM_RAW, 'match detail'),
        ]);
    }
}
