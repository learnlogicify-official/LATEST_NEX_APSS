<?php
// This file is part of Moodle - http://moodle.org/
/**
 * List discussion posts for a problem.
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
use local_learnlogic\local\discussion;

/**
 * Discussion list.
 */
class get_discussions extends external_api {

    public static function execute_parameters(): external_function_parameters {
        return new external_function_parameters([
            'problemid' => new external_value(PARAM_INT, 'Problem id'),
            'sort' => new external_value(PARAM_ALPHA, 'hot|new|old', VALUE_DEFAULT, 'hot'),
        ]);
    }

    public static function execute(int $problemid, string $sort = 'hot'): array {
        $context = context_system::instance();
        self::validate_context($context);
        require_capability('local/learnlogic:view', $context);
        $params = self::validate_parameters(self::execute_parameters(), [
            'problemid' => $problemid,
            'sort' => $sort,
        ]);
        $posts = discussion::list_for_problem((int) $params['problemid'], (string) $params['sort']);
        $roots = 0;
        foreach ($posts as $p) {
            if ((int) ($p['parentid'] ?? 0) === 0) {
                $roots++;
            }
        }
        return [
            'posts' => $posts,
            'total' => count($posts),
            'threads' => $roots,
            'sort' => (string) $params['sort'],
        ];
    }

    public static function post_structure(): external_single_structure {
        return new external_single_structure([
            'id' => new external_value(PARAM_INT, 'id'),
            'problemid' => new external_value(PARAM_INT, 'problemid'),
            'userid' => new external_value(PARAM_INT, 'userid'),
            'parentid' => new external_value(PARAM_INT, 'parentid'),
            'title' => new external_value(PARAM_TEXT, 'title', VALUE_DEFAULT, ''),
            'author' => new external_value(PARAM_TEXT, 'author'),
            'initials' => new external_value(PARAM_TEXT, 'initials', VALUE_DEFAULT, ''),
            'avatarurl' => new external_value(PARAM_RAW, 'avatarurl', VALUE_DEFAULT, ''),
            'avatarhue' => new external_value(PARAM_INT, 'avatarhue', VALUE_DEFAULT, 0),
            'body' => new external_value(PARAM_RAW, 'body html'),
            'bodyraw' => new external_value(PARAM_RAW, 'raw body', VALUE_DEFAULT, ''),
            'timecreated' => new external_value(PARAM_INT, 'timecreated'),
            'timemodified' => new external_value(PARAM_INT, 'timemodified'),
            'timeago' => new external_value(PARAM_TEXT, 'timeago', VALUE_DEFAULT, ''),
            'upvotes' => new external_value(PARAM_INT, 'upvotes', VALUE_DEFAULT, 0),
            'uservote' => new external_value(PARAM_INT, 'uservote', VALUE_DEFAULT, 0),
            'replycount' => new external_value(PARAM_INT, 'replycount', VALUE_DEFAULT, 0),
            'mine' => new external_value(PARAM_BOOL, 'mine'),
            'canedit' => new external_value(PARAM_BOOL, 'canedit', VALUE_DEFAULT, false),
            'candelete' => new external_value(PARAM_BOOL, 'candelete'),
            'edited' => new external_value(PARAM_BOOL, 'edited', VALUE_DEFAULT, false),
        ]);
    }

    public static function execute_returns(): external_single_structure {
        return new external_single_structure([
            'posts' => new external_multiple_structure(self::post_structure()),
            'total' => new external_value(PARAM_INT, 'total posts'),
            'threads' => new external_value(PARAM_INT, 'root threads'),
            'sort' => new external_value(PARAM_ALPHA, 'sort'),
        ]);
    }
}
