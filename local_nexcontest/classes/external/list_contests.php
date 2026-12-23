<?php
namespace local_nexcontest\external;

defined('MOODLE_INTERNAL') || die();

use core_external\external_api;
use core_external\external_function_parameters;
use core_external\external_single_structure;
use core_external\external_value;
use context_system;
use local_nexcontest\local\manager;

class list_contests extends external_api {
    public static function execute_parameters(): external_function_parameters {
        return new external_function_parameters([
            'tab' => new external_value(PARAM_ALPHA, 'upcoming|live|past|all', VALUE_DEFAULT, 'all'),
        ]);
    }

    public static function execute(string $tab = 'all'): array {
        global $USER;
        $context = context_system::instance();
        self::validate_context($context);
        require_capability('local/nexcontest:view', $context);
        $params = self::validate_parameters(self::execute_parameters(), ['tab' => $tab]);
        $ismanager = has_capability('local/nexcontest:manage', $context);
        $items = manager::list_contests((string) $params['tab'], (int) $USER->id, $ismanager);
        return ['itemsJson' => json_encode($items), 'count' => count($items)];
    }

    public static function execute_returns(): external_single_structure {
        return new external_single_structure([
            'itemsJson' => new external_value(PARAM_RAW, 'contests json'),
            'count' => new external_value(PARAM_INT, 'count'),
        ]);
    }
}
