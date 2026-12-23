<?php
namespace local_nexcontest\external;

defined('MOODLE_INTERNAL') || die();

use core_external\external_api;
use core_external\external_function_parameters;
use core_external\external_single_structure;
use core_external\external_value;
use context_system;
use local_nexcontest\local\service;

class get_problem extends external_api {
    public static function execute_parameters(): external_function_parameters {
        return new external_function_parameters([
            'contestid' => new external_value(PARAM_INT, 'Contest id'),
            'problemid' => new external_value(PARAM_INT, 'Problem id'),
        ]);
    }

    public static function execute(int $contestid, int $problemid): array {
        global $USER;
        $context = context_system::instance();
        self::validate_context($context);
        require_capability('local/nexcontest:view', $context);
        $params = self::validate_parameters(self::execute_parameters(), compact('contestid', 'problemid'));
        service::require_entrant((int) $params['contestid'], (int) $USER->id);
        $payload = service::get_problem_payload(
            (int) $params['contestid'],
            (int) $USER->id,
            (int) $params['problemid']
        );
        return ['problemJson' => json_encode($payload)];
    }

    public static function execute_returns(): external_single_structure {
        return new external_single_structure([
            'problemJson' => new external_value(PARAM_RAW, 'problem json'),
        ]);
    }
}
