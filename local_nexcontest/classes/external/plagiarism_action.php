<?php
namespace local_nexcontest\external;

defined('MOODLE_INTERNAL') || die();

use core_external\external_api;
use core_external\external_function_parameters;
use core_external\external_single_structure;
use core_external\external_value;
use context_system;
use local_nexcontest\local\moderation;

/**
 * Unified moderation actions: confirm, dismiss, void, restore, dq, reinstate, undo.
 */
class plagiarism_action extends external_api {
    public static function execute_parameters(): external_function_parameters {
        return new external_function_parameters([
            'action' => new external_value(PARAM_ALPHAEXT, 'Action name'),
            'contestid' => new external_value(PARAM_INT, 'Contest id', VALUE_DEFAULT, 0),
            'matchid' => new external_value(PARAM_INT, 'Match id', VALUE_DEFAULT, 0),
            'submissionid' => new external_value(PARAM_INT, 'Submission id', VALUE_DEFAULT, 0),
            'userid' => new external_value(PARAM_INT, 'Entrant user id', VALUE_DEFAULT, 0),
            'modlogid' => new external_value(PARAM_INT, 'Modlog id for undo', VALUE_DEFAULT, 0),
            'penalty' => new external_value(PARAM_ALPHAEXT, 'Penalty mode for confirm', VALUE_DEFAULT, 'void_both'),
            'reason' => new external_value(PARAM_TEXT, 'Reason', VALUE_DEFAULT, ''),
        ]);
    }

    public static function execute(
        string $action,
        int $contestid = 0,
        int $matchid = 0,
        int $submissionid = 0,
        int $userid = 0,
        int $modlogid = 0,
        string $penalty = 'void_both',
        string $reason = ''
    ): array {
        global $USER;
        $context = context_system::instance();
        self::validate_context($context);
        require_capability('local/nexcontest:manage', $context);
        $params = self::validate_parameters(self::execute_parameters(), compact(
            'action', 'contestid', 'matchid', 'submissionid', 'userid', 'modlogid', 'penalty', 'reason'
        ));
        $actor = (int) $USER->id;
        $action = (string) $params['action'];
        $result = ['ok' => 'error', 'message' => 'Unknown action'];

        switch ($action) {
            case 'confirm':
                $result = moderation::confirm_match(
                    (int) $params['matchid'],
                    $actor,
                    (string) $params['penalty'],
                    (string) $params['reason']
                );
                break;
            case 'dismiss':
                $result = moderation::dismiss_match((int) $params['matchid'], $actor);
                break;
            case 'void':
                $result = moderation::void_submission(
                    (int) $params['submissionid'],
                    $actor,
                    (string) $params['reason']
                );
                break;
            case 'restore':
                $result = moderation::restore_submission((int) $params['submissionid'], $actor);
                break;
            case 'dq':
                $result = moderation::disqualify(
                    (int) $params['contestid'],
                    (int) $params['userid'],
                    $actor,
                    (string) $params['reason']
                );
                break;
            case 'reinstate':
                $result = moderation::reinstate(
                    (int) $params['contestid'],
                    (int) $params['userid'],
                    $actor
                );
                break;
            case 'undo':
                $result = moderation::undo((int) $params['modlogid'], $actor);
                break;
        }

        return ['resultJson' => json_encode($result)];
    }

    public static function execute_returns(): external_single_structure {
        return new external_single_structure([
            'resultJson' => new external_value(PARAM_RAW, 'action result'),
        ]);
    }
}
