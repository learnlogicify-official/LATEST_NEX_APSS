<?php
namespace local_nexcontest\external;

defined('MOODLE_INTERNAL') || die();

use core_external\external_api;
use core_external\external_function_parameters;
use core_external\external_single_structure;
use core_external\external_value;
use context_system;
use local_nexcontest\local\problems;
use local_nexcontest\local\service;

class save_draft extends external_api {
    public static function execute_parameters(): external_function_parameters {
        return new external_function_parameters([
            'contestid' => new external_value(PARAM_INT, 'Contest id'),
            'problemid' => new external_value(PARAM_INT, 'Problem id'),
            'language' => new external_value(PARAM_TEXT, 'Language'),
            'code' => new external_value(PARAM_RAW, 'Source'),
        ]);
    }

    public static function execute(int $contestid, int $problemid, string $language, string $code): array {
        global $USER;
        $context = context_system::instance();
        self::validate_context($context);
        require_capability('local/nexcontest:attempt', $context);
        $params = self::validate_parameters(self::execute_parameters(), compact(
            'contestid', 'problemid', 'language', 'code'
        ));
        service::require_entrant((int) $params['contestid'], (int) $USER->id);
        problems::require_contest_problem(
            (int) $params['contestid'],
            (int) $params['problemid'],
            (int) $USER->id
        );
        service::save_draft(
            (int) $params['contestid'],
            (int) $USER->id,
            (int) $params['problemid'],
            (string) $params['language'],
            (string) $params['code']
        );
        return ['ok' => true];
    }

    public static function execute_returns(): external_single_structure {
        return new external_single_structure([
            'ok' => new external_value(PARAM_BOOL, 'ok'),
        ]);
    }
}
