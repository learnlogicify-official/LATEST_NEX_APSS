<?php
namespace local_nexcontest\external;

defined('MOODLE_INTERNAL') || die();

use core_external\external_api;
use core_external\external_function_parameters;
use core_external\external_single_structure;
use core_external\external_value;
use context_system;
use local_nexcontest\local\manager;

class get_contest extends external_api {
    public static function execute_parameters(): external_function_parameters {
        return new external_function_parameters([
            'contestid' => new external_value(PARAM_INT, 'Contest id'),
        ]);
    }

    public static function execute(int $contestid): array {
        global $USER;
        $context = context_system::instance();
        self::validate_context($context);
        require_capability('local/nexcontest:view', $context);
        $params = self::validate_parameters(self::execute_parameters(), ['contestid' => $contestid]);
        $payload = manager::export_contest((int) $params['contestid'], (int) $USER->id);
        return ['contestJson' => json_encode($payload)];
    }

    public static function execute_returns(): external_single_structure {
        return new external_single_structure([
            'contestJson' => new external_value(PARAM_RAW, 'contest json'),
        ]);
    }
}
