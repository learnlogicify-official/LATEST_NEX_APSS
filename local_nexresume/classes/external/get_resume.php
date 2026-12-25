<?php
// This file is part of Moodle - http://moodle.org/
/**
 * Get resume AJAX.
 *
 * @package    local_nexresume
 * @copyright  2026 Nex Academy
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

namespace local_nexresume\external;

defined('MOODLE_INTERNAL') || die();

use context_system;
use core_external\external_api;
use core_external\external_function_parameters;
use core_external\external_single_structure;
use core_external\external_value;
use local_nexresume\local\aggregator;
use local_nexresume\local\document;
use local_nexresume\local\export;
use local_nexresume\local\templates;

/**
 * Fetch the saved resume document.
 */
class get_resume extends external_api {

    /**
     * @return external_function_parameters
     */
    public static function execute_parameters(): external_function_parameters {
        return new external_function_parameters([
            'refresh' => new external_value(PARAM_BOOL, 'Re-pull platform data', VALUE_DEFAULT, false),
        ]);
    }

    /**
     * @param bool $refresh
     * @return array
     */
    public static function execute(bool $refresh = false): array {
        global $USER;

        $params = self::validate_parameters(self::execute_parameters(), ['refresh' => $refresh]);
        $context = context_system::instance();
        self::validate_context($context);
        require_capability('local/nexresume:view', $context);

        $canmanage = has_capability('local/nexresume:manageown', $context);
        $doc = (!empty($params['refresh']) && $canmanage)
            ? document::refresh((int) $USER->id)
            : document::load((int) $USER->id);

        $flags = JSON_UNESCAPED_UNICODE | JSON_INVALID_UTF8_SUBSTITUTE;
        return [
            'resumejson' => json_encode($doc, $flags),
            'previewhtml' => export::preview($doc, $canmanage),
            'templatesjson' => json_encode(templates::list_for_ui(), $flags),
            'sourcesjson' => json_encode(aggregator::sources_payload((int) $USER->id), $flags),
        ];
    }

    /**
     * @return external_single_structure
     */
    public static function execute_returns(): external_single_structure {
        return new external_single_structure([
            'resumejson' => new external_value(PARAM_RAW, 'Resume JSON'),
            'previewhtml' => new external_value(PARAM_RAW, 'Preview HTML fragment'),
            'templatesjson' => new external_value(PARAM_RAW, 'Available templates JSON'),
            'sourcesjson' => new external_value(PARAM_RAW, 'NexPortfolio picker data JSON'),
        ]);
    }
}
