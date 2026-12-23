<?php
// This file is part of Moodle - http://moodle.org/
/**
 * Toggle pinned state for a portfolio project.
 *
 * @package    local_nexportfolio
 * @copyright  2026 Nex Academy
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

namespace local_nexportfolio\external;

defined('MOODLE_INTERNAL') || die();

use core_external\external_api;
use core_external\external_function_parameters;
use core_external\external_single_structure;
use core_external\external_value;
use context_system;
use local_nexportfolio\local\projects;

/**
 * Pin / unpin a project.
 */
class toggle_pin extends external_api {

    public static function execute_parameters(): external_function_parameters {
        return new external_function_parameters([
            'projectid' => new external_value(PARAM_INT, 'Project id'),
        ]);
    }

    public static function execute(int $projectid): array {
        global $USER;

        $params = self::validate_parameters(self::execute_parameters(), ['projectid' => $projectid]);
        $context = context_system::instance();
        self::validate_context($context);
        require_capability('local/nexportfolio:manageown', $context);

        $row = projects::toggle_pin((int) $USER->id, (int) $params['projectid']);
        return [
            'id' => (int) $row->id,
            'pinned' => !empty($row->pinned),
        ];
    }

    public static function execute_returns(): external_single_structure {
        return new external_single_structure([
            'id' => new external_value(PARAM_INT, 'Project id'),
            'pinned' => new external_value(PARAM_BOOL, 'Pinned'),
        ]);
    }
}
