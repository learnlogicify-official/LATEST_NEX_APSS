<?php
namespace local_nexcontest\external;

defined('MOODLE_INTERNAL') || die();

use core_external\external_api;
use core_external\external_function_parameters;
use core_external\external_single_structure;
use core_external\external_value;
use context_system;
use local_nexcontest\local\plagiarism;

class scan_plagiarism extends external_api {
    public static function execute_parameters(): external_function_parameters {
        return new external_function_parameters([
            'contestid' => new external_value(PARAM_INT, 'Contest id'),
            'threshold' => new external_value(PARAM_FLOAT, 'Min similarity %', VALUE_DEFAULT, 70.0),
            'problemid' => new external_value(PARAM_INT, 'Optional problem id', VALUE_DEFAULT, 0),
        ]);
    }

    public static function execute(int $contestid, float $threshold = 70.0, int $problemid = 0): array {
        $context = context_system::instance();
        self::validate_context($context);
        require_capability('local/nexcontest:manage', $context);
        $params = self::validate_parameters(self::execute_parameters(), compact('contestid', 'threshold', 'problemid'));
        $pid = (int) $params['problemid'] > 0 ? (int) $params['problemid'] : null;
        $result = plagiarism::scan_contest(
            (int) $params['contestid'],
            (float) $params['threshold'],
            $pid
        );
        return ['resultJson' => json_encode($result)];
    }

    public static function execute_returns(): external_single_structure {
        return new external_single_structure([
            'resultJson' => new external_value(PARAM_RAW, 'scan result'),
        ]);
    }
}
