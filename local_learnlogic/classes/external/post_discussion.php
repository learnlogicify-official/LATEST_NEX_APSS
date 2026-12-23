<?php
// This file is part of Moodle - http://moodle.org/
/**
 * Create, edit, vote on, or delete a discussion post.
 *
 * @package    local_learnlogic
 * @copyright  2026 Nex Academy
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

namespace local_learnlogic\external;

defined('MOODLE_INTERNAL') || die();

use core_external\external_api;
use core_external\external_function_parameters;
use core_external\external_single_structure;
use core_external\external_value;
use context_system;
use local_learnlogic\local\discussion;

/**
 * Discussion write actions.
 */
class post_discussion extends external_api {

    public static function execute_parameters(): external_function_parameters {
        return new external_function_parameters([
            'problemid' => new external_value(PARAM_INT, 'Problem id'),
            'body' => new external_value(PARAM_RAW, 'Post body', VALUE_DEFAULT, ''),
            'title' => new external_value(PARAM_TEXT, 'Thread title', VALUE_DEFAULT, ''),
            'parentid' => new external_value(PARAM_INT, 'Parent post id', VALUE_DEFAULT, 0),
            'deleteid' => new external_value(PARAM_INT, 'Delete this post id', VALUE_DEFAULT, 0),
            'voteid' => new external_value(PARAM_INT, 'Toggle upvote on post id', VALUE_DEFAULT, 0),
            'editid' => new external_value(PARAM_INT, 'Edit this post id', VALUE_DEFAULT, 0),
        ]);
    }

    public static function execute(
        int $problemid,
        string $body = '',
        string $title = '',
        int $parentid = 0,
        int $deleteid = 0,
        int $voteid = 0,
        int $editid = 0
    ): array {
        global $USER;

        $context = context_system::instance();
        self::validate_context($context);
        require_capability('local/learnlogic:attempt', $context);

        $params = self::validate_parameters(self::execute_parameters(), compact(
            'problemid',
            'body',
            'title',
            'parentid',
            'deleteid',
            'voteid',
            'editid'
        ));

        $empty = discussion::empty_post_stub((int) $params['problemid']);

        if ((int) $params['voteid'] > 0) {
            $post = discussion::toggle_vote((int) $params['voteid'], (int) $USER->id);
            return [
                'ok' => true,
                'deleted' => false,
                'voted' => true,
                'edited' => false,
                'post' => $post,
            ];
        }

        if ((int) $params['editid'] > 0) {
            $post = discussion::update(
                (int) $params['editid'],
                (int) $USER->id,
                (string) $params['body'],
                (string) $params['title']
            );
            return [
                'ok' => true,
                'deleted' => false,
                'voted' => false,
                'edited' => true,
                'post' => $post,
            ];
        }

        if ((int) $params['deleteid'] > 0) {
            $ok = discussion::delete((int) $params['deleteid'], (int) $USER->id);
            return [
                'ok' => $ok,
                'deleted' => $ok,
                'voted' => false,
                'edited' => false,
                'post' => $empty,
            ];
        }

        $post = discussion::post(
            (int) $params['problemid'],
            (int) $USER->id,
            (string) $params['body'],
            (int) $params['parentid'],
            (string) $params['title']
        );

        return [
            'ok' => true,
            'deleted' => false,
            'voted' => false,
            'edited' => false,
            'post' => $post,
        ];
    }

    public static function execute_returns(): external_single_structure {
        return new external_single_structure([
            'ok' => new external_value(PARAM_BOOL, 'ok'),
            'deleted' => new external_value(PARAM_BOOL, 'deleted'),
            'voted' => new external_value(PARAM_BOOL, 'voted', VALUE_DEFAULT, false),
            'edited' => new external_value(PARAM_BOOL, 'edited', VALUE_DEFAULT, false),
            'post' => get_discussions::post_structure(),
        ]);
    }
}
