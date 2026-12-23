<?php
// This file is part of Moodle - http://moodle.org/
/**
 * Unlock editorial for a problem.
 *
 * @package    local_learnlogic
 * @copyright  2026 Nex Academy
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

namespace local_learnlogic\external;

defined('MOODLE_INTERNAL') || die();

use core_external\external_api;
use core_external\external_function_parameters;
use core_external\external_multiple_structure;
use core_external\external_single_structure;
use core_external\external_value;
use context_system;
use local_learnlogic\local\editorial;

/**
 * Unlock editorial (may forfeit XP if not yet solved).
 */
class unlock_editorial extends external_api {

    public static function execute_parameters(): external_function_parameters {
        return new external_function_parameters([
            'problemid' => new external_value(PARAM_INT, 'Problem id'),
        ]);
    }

    public static function execute(int $problemid): array {
        global $USER;

        $context = context_system::instance();
        self::validate_context($context);
        require_capability('local/learnlogic:attempt', $context);

        $params = self::validate_parameters(self::execute_parameters(), ['problemid' => $problemid]);
        $canmanage = has_capability('local/learnlogic:manageproblems', $context);
        $result = editorial::unlock((int) $USER->id, (int) $params['problemid']);
        $payload = editorial::payload_for_user((int) $params['problemid'], (int) $USER->id, $canmanage);

        return [
            'unlocked' => true,
            'xpBlocked' => !empty($payload['xpBlocked']),
            'already' => !empty($result['already']),
            'solutions' => $payload['solutions'],
        ];
    }

    public static function execute_returns(): external_single_structure {
        return new external_single_structure([
            'unlocked' => new external_value(PARAM_BOOL, 'Unlocked'),
            'xpBlocked' => new external_value(PARAM_BOOL, 'XP will not be awarded on first solve'),
            'already' => new external_value(PARAM_BOOL, 'Was already unlocked'),
            'solutions' => new external_multiple_structure(new external_single_structure([
                'language' => new external_value(PARAM_TEXT, 'language'),
                'code' => new external_value(PARAM_RAW, 'code'),
                'explanation' => new external_value(PARAM_RAW, 'explanation'),
            ])),
        ]);
    }
}
