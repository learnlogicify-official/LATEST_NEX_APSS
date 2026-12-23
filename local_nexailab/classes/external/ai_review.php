<?php
// This file is part of Moodle - http://moodle.org/
/**
 * Draft rubric scores for a capstone (reviewer assist only; nothing is saved).
 *
 * @package    local_nexailab
 * @copyright  2026 Nex Academy
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

namespace local_nexailab\external;

defined('MOODLE_INTERNAL') || die();

use core_external\external_api;
use core_external\external_function_parameters;
use core_external\external_single_structure;
use core_external\external_value;
use local_nexailab\local\llm;
use local_nexailab\local\projects;
use local_nexailab\local\review_draft;
use local_nexailab\local\usage;

/**
 * Reviewer-only AI draft.
 */
class ai_review extends external_api {

    public static function execute_parameters() {
        return new external_function_parameters([
            'projectid' => new external_value(PARAM_INT, 'Project id'),
        ]);
    }

    /**
     * @param int $projectid
     * @return array
     */
    public static function execute($projectid) {
        global $USER;

        $params = self::validate_parameters(self::execute_parameters(), ['projectid' => $projectid]);

        $context = \context_system::instance();
        self::validate_context($context);
        require_capability('local/nexailab:review', $context);

        $project = projects::get_project_by_id((int) $params['projectid']);
        if (!$project) {
            throw new \moodle_exception('notracks', 'local_nexailab');
        }
        $track = projects::get_track((int) $project->trackid);
        if (!$track) {
            throw new \moodle_exception('notracks', 'local_nexailab');
        }
        if (!llm::is_configured()) {
            throw new \moodle_exception('llmnotconfigured', 'local_nexailab');
        }
        if (!usage::has_room((int) $USER->id, 1)) {
            throw new \moodle_exception('dailycaphit', 'local_nexailab');
        }
        usage::record((int) $USER->id, 1);

        $reply = llm::chat(review_draft::build_messages($track, $project), ['json' => true, 'timeout' => 90]);
        $draft = review_draft::parse($reply['content'], projects::rubric($track));
        if ($draft === null) {
            throw new \moodle_exception('llmerror', 'local_nexailab');
        }

        return ['draftjson' => json_encode($draft, JSON_UNESCAPED_UNICODE)];
    }

    public static function execute_returns() {
        return new external_single_structure([
            'draftjson' => new external_value(PARAM_RAW, 'Draft scores and feedback as JSON'),
        ]);
    }
}
