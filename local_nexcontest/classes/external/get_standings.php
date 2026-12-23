<?php
namespace local_nexcontest\external;

defined('MOODLE_INTERNAL') || die();

use core_external\external_api;
use core_external\external_function_parameters;
use core_external\external_single_structure;
use core_external\external_value;
use context_system;
use local_nexcontest\local\standings;

class get_standings extends external_api {
    public static function execute_parameters(): external_function_parameters {
        return new external_function_parameters([
            'contestid' => new external_value(PARAM_INT, 'Contest id'),
            'limit' => new external_value(PARAM_INT, 'Limit', VALUE_DEFAULT, 100),
            'offset' => new external_value(PARAM_INT, 'Offset', VALUE_DEFAULT, 0),
            'institution' => new external_value(PARAM_TEXT, 'College filter', VALUE_DEFAULT, ''),
        ]);
    }

    public static function execute(
        int $contestid,
        int $limit = 100,
        int $offset = 0,
        string $institution = ''
    ): array {
        global $USER;
        $context = context_system::instance();
        self::validate_context($context);
        require_capability('local/nexcontest:view', $context);
        $params = self::validate_parameters(
            self::execute_parameters(),
            compact('contestid', 'limit', 'offset', 'institution')
        );
        $payload = standings::export(
            (int) $params['contestid'],
            (int) $USER->id,
            min(200, max(1, (int) $params['limit'])),
            max(0, (int) $params['offset']),
            trim((string) $params['institution'])
        );
        return ['standingsJson' => json_encode($payload)];
    }

    public static function execute_returns(): external_single_structure {
        return new external_single_structure([
            'standingsJson' => new external_value(PARAM_RAW, 'standings'),
        ]);
    }
}
