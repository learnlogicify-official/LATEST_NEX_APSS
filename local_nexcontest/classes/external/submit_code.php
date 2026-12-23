<?php
namespace local_nexcontest\external;

defined('MOODLE_INTERNAL') || die();

use core_external\external_api;
use core_external\external_function_parameters;
use core_external\external_single_structure;
use core_external\external_value;
use context_system;
use local_nexcontest\local\service;

class submit_code extends external_api {
    public static function execute_parameters(): external_function_parameters {
        return new external_function_parameters([
            'contestid' => new external_value(PARAM_INT, 'Contest id'),
            'problemid' => new external_value(PARAM_INT, 'Problem id'),
            'language' => new external_value(PARAM_TEXT, 'Language'),
            'code' => new external_value(PARAM_RAW, 'Source'),
            'useshield' => new external_value(PARAM_BOOL, 'Use penalty shield', VALUE_DEFAULT, false),
        ]);
    }

    public static function execute(
        int $contestid,
        int $problemid,
        string $language,
        string $code,
        bool $useshield = false
    ): array {
        global $USER;
        $context = context_system::instance();
        self::validate_context($context);
        require_capability('local/nexcontest:attempt', $context);
        $params = self::validate_parameters(self::execute_parameters(), compact(
            'contestid', 'problemid', 'language', 'code', 'useshield'
        ));
        $payload = service::submit(
            (int) $params['contestid'],
            (int) $USER->id,
            (int) $params['problemid'],
            (string) $params['language'],
            (string) $params['code'],
            !empty($params['useshield'])
        );
        $judge = $payload['judge'] ?? [];
        return [
            'contestJson' => json_encode($payload['contest'] ?? new \stdClass()),
            'judgeJson' => json_encode($judge),
            'accepted' => !empty($payload['accepted']),
            'statusLabel' => (string) ($judge['statusLabel'] ?? ''),
            'allPassed' => !empty($judge['allPassed']),
            'passed' => (int) ($judge['passed'] ?? 0),
            'total' => (int) ($judge['total'] ?? 0),
            'message' => (string) ($judge['message'] ?? ''),
            'penaltyWaived' => !empty($judge['penaltyWaived']),
        ];
    }

    public static function execute_returns(): external_single_structure {
        return new external_single_structure([
            'contestJson' => new external_value(PARAM_RAW, 'contest'),
            'judgeJson' => new external_value(PARAM_RAW, 'judge'),
            'accepted' => new external_value(PARAM_BOOL, 'accepted'),
            'statusLabel' => new external_value(PARAM_TEXT, 'status'),
            'allPassed' => new external_value(PARAM_BOOL, 'all passed'),
            'passed' => new external_value(PARAM_INT, 'passed'),
            'total' => new external_value(PARAM_INT, 'total'),
            'message' => new external_value(PARAM_TEXT, 'message'),
            'penaltyWaived' => new external_value(PARAM_BOOL, 'shield used'),
        ]);
    }
}
