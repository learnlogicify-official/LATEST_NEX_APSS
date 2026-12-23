<?php
// This file is part of Moodle - http://moodle.org/
/**
 * Problem discussion threads (LeetCode-style).
 *
 * @package    local_learnlogic
 * @copyright  2026 Nex Academy
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

namespace local_learnlogic\local;

defined('MOODLE_INTERNAL') || die();

/**
 * Threaded discussion with votes, titles, and markdown-ish bodies.
 */
class discussion {

    public const MAX_BODY = 8000;
    public const MAX_TITLE = 160;

    /**
     * @return bool
     */
    public static function tables_exist(): bool {
        global $DB;
        return $DB->get_manager()->table_exists('local_learnlogic_discussion');
    }

    /**
     * @return bool
     */
    public static function votes_exist(): bool {
        global $DB;
        return $DB->get_manager()->table_exists('local_learnlogic_discussion_vote');
    }

    /**
     * @param int $problemid
     * @param string $sort hot|new|old
     * @param int $limit
     * @return array
     */
    public static function list_for_problem(int $problemid, string $sort = 'hot', int $limit = 150): array {
        global $DB, $USER;

        if ($problemid < 1 || !self::tables_exist()) {
            return [];
        }
        $limit = max(1, min(300, $limit));
        $sort = in_array($sort, ['hot', 'new', 'old'], true) ? $sort : 'hot';

        $order = 'd.timecreated DESC, d.id DESC';
        if ($sort === 'old') {
            $order = 'd.timecreated ASC, d.id ASC';
        } else if ($sort === 'hot') {
            $order = 'd.upvotes DESC, d.timecreated DESC, d.id DESC';
        }

        $hasupvotes = $DB->get_manager()->field_exists('local_learnlogic_discussion', 'upvotes');
        $hastitle = $DB->get_manager()->field_exists('local_learnlogic_discussion', 'title');
        if (!$hasupvotes && $sort === 'hot') {
            $order = 'd.timecreated DESC, d.id DESC';
        }

        $rows = $DB->get_records_sql(
            "SELECT d.*, u.firstname, u.lastname, u.firstnamephonetic, u.lastnamephonetic,
                    u.middlename, u.alternatename, u.picture, u.imagealt, u.email
               FROM {local_learnlogic_discussion} d
               JOIN {user} u ON u.id = d.userid
              WHERE d.problemid = :pid AND u.deleted = 0
           ORDER BY {$order}",
            ['pid' => $problemid],
            0,
            $limit
        );

        $myvotes = [];
        if (self::votes_exist() && $rows && (int) $USER->id > 0) {
            $ids = array_map(static function ($r) {
                return (int) $r->id;
            }, $rows);
            list($insql, $params) = $DB->get_in_or_equal($ids, SQL_PARAMS_NAMED);
            $params['uid'] = (int) $USER->id;
            $voterows = $DB->get_records_select(
                'local_learnlogic_discussion_vote',
                "userid = :uid AND postid {$insql}",
                $params,
                '',
                'postid, value'
            );
            foreach ($voterows as $v) {
                $myvotes[(int) $v->postid] = (int) $v->value;
            }
        }

        $replycounts = [];
        foreach ($rows as $row) {
            $parent = (int) ($row->parentid ?? 0);
            if ($parent > 0) {
                $replycounts[$parent] = ($replycounts[$parent] ?? 0) + 1;
            }
        }

        $canmanage = has_capability('local/learnlogic:manageproblems', \context_system::instance());
        $out = [];
        foreach ($rows as $row) {
            $out[] = self::format_post_row($row, $USER, $canmanage, $myvotes, $replycounts, $hastitle, $hasupvotes);
        }

        // For hot/new: keep replies grouped under parents in the client; return flat list.
        return $out;
    }

    /**
     * @param \stdClass $row
     * @param \stdClass $viewer
     * @param bool $canmanage
     * @param array $myvotes
     * @param array $replycounts
     * @param bool $hastitle
     * @param bool $hasupvotes
     * @return array
     */
    private static function format_post_row(
        \stdClass $row,
        $viewer,
        bool $canmanage,
        array $myvotes,
        array $replycounts,
        bool $hastitle,
        bool $hasupvotes
    ): array {
        global $PAGE;

        $uid = (int) $row->userid;
        $name = fullname($row);
        $initials = self::initials_from_name($name);
        $avatarurl = '';
        try {
            if (!empty($PAGE) && $PAGE->has_set_url()) {
                $pic = new \user_picture($row);
                $pic->size = 64;
                $avatarurl = $pic->get_url($PAGE)->out(false);
            }
        } catch (\Throwable $e) {
            $avatarurl = '';
        }

        $pid = (int) $row->id;
        return [
            'id' => $pid,
            'problemid' => (int) $row->problemid,
            'userid' => $uid,
            'parentid' => (int) ($row->parentid ?? 0),
            'title' => $hastitle ? trim((string) ($row->title ?? '')) : '',
            'author' => $name,
            'initials' => $initials,
            'avatarurl' => $avatarurl,
            'avatarhue' => self::avatar_hue($uid),
            'body' => self::render_body((string) $row->body),
            'bodyraw' => (string) $row->body,
            'timecreated' => (int) $row->timecreated,
            'timemodified' => (int) $row->timemodified,
            'timeago' => self::time_ago((int) $row->timecreated),
            'upvotes' => $hasupvotes ? (int) ($row->upvotes ?? 0) : 0,
            'uservote' => (int) ($myvotes[$pid] ?? 0),
            'replycount' => (int) ($replycounts[$pid] ?? 0),
            'mine' => $uid === (int) ($viewer->id ?? 0),
            'canedit' => $uid === (int) ($viewer->id ?? 0),
            'candelete' => $canmanage || $uid === (int) ($viewer->id ?? 0),
            'edited' => ((int) $row->timemodified > ((int) $row->timecreated + 5)),
        ];
    }

    /**
     * Update an existing post. Only the original author may edit.
     *
     * @param int $postid
     * @param int $userid
     * @param string $body
     * @param string $title
     * @return array
     */
    public static function update(int $postid, int $userid, string $body, string $title = ''): array {
        global $DB;

        if ($postid < 1 || $userid < 1 || !self::tables_exist()) {
            throw new \invalid_parameter_exception('Invalid discussion edit');
        }
        $post = $DB->get_record('local_learnlogic_discussion', ['id' => $postid], '*', MUST_EXIST);
        if ((int) $post->userid !== $userid) {
            throw new \moodle_exception('nopermissions', 'error', '', get_string('discussionedit', 'local_learnlogic'));
        }

        $body = trim($body);
        if ($body === '') {
            throw new \invalid_parameter_exception(get_string('discussionempty', 'local_learnlogic'));
        }
        if (\core_text::strlen($body) > self::MAX_BODY) {
            throw new \invalid_parameter_exception(get_string('discussiontoolong', 'local_learnlogic'));
        }

        $title = trim($title);
        $parentid = (int) ($post->parentid ?? 0);
        if ($parentid > 0) {
            $title = '';
        } else if ($title !== '' && \core_text::strlen($title) > self::MAX_TITLE) {
            throw new \invalid_parameter_exception(get_string('discussiontitletoolong', 'local_learnlogic'));
        }

        $post->body = $body;
        $post->timemodified = time();
        if ($DB->get_manager()->field_exists('local_learnlogic_discussion', 'title')) {
            $post->title = $title;
        }
        $DB->update_record('local_learnlogic_discussion', $post);

        $posts = self::list_for_problem((int) $post->problemid, 'new');
        foreach ($posts as $row) {
            if ((int) $row['id'] === $postid) {
                return $row;
            }
        }
        return self::empty_post_stub((int) $post->problemid);
    }

    /**
     * @param int $problemid
     * @param int $userid
     * @param string $body
     * @param int $parentid
     * @param string $title
     * @return array
     */
    public static function post(
        int $problemid,
        int $userid,
        string $body,
        int $parentid = 0,
        string $title = ''
    ): array {
        global $DB;

        if ($problemid < 1 || $userid < 1 || !self::tables_exist()) {
            throw new \invalid_parameter_exception('Invalid discussion post');
        }
        if (!$DB->record_exists('local_learnlogic_problem', ['id' => $problemid, 'status' => 'ready'])
                && !has_capability('local/learnlogic:manageproblems', \context_system::instance())) {
            throw new \moodle_exception('errorloadingproblem', 'local_learnlogic');
        }

        $body = trim($body);
        if ($body === '') {
            throw new \invalid_parameter_exception(get_string('discussionempty', 'local_learnlogic'));
        }
        if (\core_text::strlen($body) > self::MAX_BODY) {
            throw new \invalid_parameter_exception(get_string('discussiontoolong', 'local_learnlogic'));
        }

        $title = trim($title);
        if ($parentid > 0) {
            $title = '';
        } else if ($title !== '' && \core_text::strlen($title) > self::MAX_TITLE) {
            throw new \invalid_parameter_exception(get_string('discussiontitletoolong', 'local_learnlogic'));
        }

        if ($parentid > 0) {
            $parent = $DB->get_record('local_learnlogic_discussion', [
                'id' => $parentid,
                'problemid' => $problemid,
            ], 'id, parentid', IGNORE_MISSING);
            if (!$parent) {
                throw new \invalid_parameter_exception('Invalid parent post');
            }
            // Flatten deep nests: reply-to-reply attaches to the root thread.
            if ((int) $parent->parentid > 0) {
                $parentid = (int) $parent->parentid;
            }
        }

        $now = time();
        $record = (object) [
            'problemid' => $problemid,
            'userid' => $userid,
            'parentid' => max(0, $parentid),
            'body' => $body,
            'timecreated' => $now,
            'timemodified' => $now,
        ];
        if ($DB->get_manager()->field_exists('local_learnlogic_discussion', 'title')) {
            $record->title = $title;
        }
        if ($DB->get_manager()->field_exists('local_learnlogic_discussion', 'upvotes')) {
            $record->upvotes = 0;
        }

        $id = (int) $DB->insert_record('local_learnlogic_discussion', $record);
        $posts = self::list_for_problem($problemid, 'new');
        foreach ($posts as $post) {
            if ((int) $post['id'] === $id) {
                return $post;
            }
        }
        return self::empty_post_stub($problemid) + [
            'id' => $id,
            'userid' => $userid,
            'parentid' => max(0, $parentid),
            'title' => $title,
            'body' => self::render_body($body),
            'bodyraw' => $body,
            'timecreated' => $now,
            'timemodified' => $now,
            'timeago' => self::time_ago($now),
            'mine' => true,
            'canedit' => true,
            'candelete' => true,
            'edited' => false,
        ];
    }

    /**
     * Toggle upvote on a post.
     *
     * @param int $postid
     * @param int $userid
     * @return array post payload
     */
    public static function toggle_vote(int $postid, int $userid): array {
        global $DB;

        if ($postid < 1 || $userid < 1 || !self::tables_exist() || !self::votes_exist()) {
            throw new \invalid_parameter_exception('Invalid vote');
        }
        $post = $DB->get_record('local_learnlogic_discussion', ['id' => $postid], '*', MUST_EXIST);
        $existing = $DB->get_record('local_learnlogic_discussion_vote', [
            'userid' => $userid,
            'postid' => $postid,
        ]);

        $delta = 0;
        if ($existing) {
            $DB->delete_records('local_learnlogic_discussion_vote', ['id' => $existing->id]);
            $delta = -1;
        } else {
            $DB->insert_record('local_learnlogic_discussion_vote', (object) [
                'userid' => $userid,
                'postid' => $postid,
                'value' => 1,
                'timecreated' => time(),
            ]);
            $delta = 1;
        }

        if ($DB->get_manager()->field_exists('local_learnlogic_discussion', 'upvotes')) {
            $votes = max(0, (int) ($post->upvotes ?? 0) + $delta);
            $DB->set_field('local_learnlogic_discussion', 'upvotes', $votes, ['id' => $postid]);
        }

        $posts = self::list_for_problem((int) $post->problemid, 'new');
        foreach ($posts as $row) {
            if ((int) $row['id'] === $postid) {
                return $row;
            }
        }
        return self::empty_post_stub((int) $post->problemid);
    }

    /**
     * @param int $postid
     * @param int $userid
     * @return bool
     */
    public static function delete(int $postid, int $userid): bool {
        global $DB;

        if ($postid < 1 || !self::tables_exist()) {
            return false;
        }
        $post = $DB->get_record('local_learnlogic_discussion', ['id' => $postid]);
        if (!$post) {
            return false;
        }
        $canmanage = has_capability('local/learnlogic:manageproblems', \context_system::instance());
        if (!$canmanage && (int) $post->userid !== $userid) {
            require_capability('local/learnlogic:manageproblems', \context_system::instance());
        }

        $children = $DB->get_records('local_learnlogic_discussion', ['parentid' => $postid], '', 'id');
        $ids = array_merge([$postid], array_map(static function ($c) {
            return (int) $c->id;
        }, $children));
        if (self::votes_exist() && $ids) {
            list($insql, $params) = $DB->get_in_or_equal($ids);
            $DB->delete_records_select('local_learnlogic_discussion_vote', "postid {$insql}", $params);
        }
        $DB->delete_records('local_learnlogic_discussion', ['parentid' => $postid]);
        $DB->delete_records('local_learnlogic_discussion', ['id' => $postid]);
        return true;
    }

    /**
     * Lightweight markdown → safe HTML (code fences, inline code, bold, links, paragraphs).
     *
     * @param string $raw
     * @return string
     */
    public static function render_body(string $raw): string {
        $raw = str_replace("\r\n", "\n", $raw);
        $raw = trim($raw);
        if ($raw === '') {
            return '';
        }

        $blocks = [];
        $html = preg_replace_callback(
            '/```([a-zA-Z0-9_+-]*)\n([\s\S]*?)```/',
            static function ($m) use (&$blocks) {
                $lang = trim($m[1]);
                $code = htmlspecialchars($m[2], ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8');
                $code = rtrim($code);
                $idx = count($blocks);
                $blocks[$idx] = '<pre class="ll-np__disc-code"'
                    . ($lang !== '' ? ' data-lang="' . htmlspecialchars($lang, ENT_QUOTES, 'UTF-8') . '"' : '')
                    . '><code>' . $code . '</code></pre>';
                return "\n\n@@BLOCK{$idx}@@\n\n";
            },
            $raw
        );
        if (!is_string($html)) {
            $html = $raw;
        }

        $parts = preg_split("/\n{2,}/", $html) ?: [];
        $out = '';
        foreach ($parts as $part) {
            $part = trim($part);
            if ($part === '') {
                continue;
            }
            if (preg_match('/^@@BLOCK(\d+)@@$/', $part, $bm)) {
                $out .= $blocks[(int) $bm[1]] ?? '';
                continue;
            }
            $part = htmlspecialchars($part, ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8');
            $part = preg_replace('/`([^`\n]+)`/', '<code class="ll-np__disc-inline">$1</code>', $part) ?? $part;
            $part = preg_replace('/\*\*([^*\n]+)\*\*/', '<strong>$1</strong>', $part) ?? $part;
            $part = preg_replace('/(?<!\*)\*([^*\n]+)\*(?!\*)/', '<em>$1</em>', $part) ?? $part;
            $part = preg_replace(
                '/(https?:\/\/[^\s<]+)/',
                '<a href="$1" target="_blank" rel="noopener noreferrer">$1</a>',
                $part
            ) ?? $part;
            $part = nl2br($part);
            $out .= '<p>' . $part . '</p>';
        }

        foreach ($blocks as $idx => $block) {
            $out = str_replace("@@BLOCK{$idx}@@", $block, $out);
        }
        return $out;
    }

    /**
     * @param string $name
     * @return string
     */
    public static function initials_from_name(string $name): string {
        $name = trim(preg_replace('/\s+/', ' ', $name) ?? '');
        if ($name === '') {
            return '?';
        }
        $parts = explode(' ', $name);
        $a = \core_text::strtoupper(\core_text::substr($parts[0], 0, 1));
        $b = count($parts) > 1 ? \core_text::strtoupper(\core_text::substr($parts[count($parts) - 1], 0, 1)) : '';
        return $a . $b;
    }

    /**
     * @param int $userid
     * @return int 0–359
     */
    public static function avatar_hue(int $userid): int {
        return abs($userid * 47) % 360;
    }

    /**
     * @param int $ts
     * @return string
     */
    public static function time_ago(int $ts): string {
        if ($ts < 1) {
            return '';
        }
        $diff = max(0, time() - $ts);
        if ($diff < 60) {
            return get_string('discussionjustnow', 'local_learnlogic');
        }
        if ($diff < HOURSECS) {
            $m = (int) floor($diff / 60);
            return get_string('discussionminutesago', 'local_learnlogic', $m);
        }
        if ($diff < DAYSECS) {
            $h = (int) floor($diff / HOURSECS);
            return get_string('discussionhoursago', 'local_learnlogic', $h);
        }
        if ($diff < YEARSECS) {
            $d = (int) floor($diff / DAYSECS);
            return get_string('discussiondaysago', 'local_learnlogic', $d);
        }
        return userdate($ts, get_string('strftimedate', 'langconfig'));
    }

    /**
     * @param int $problemid
     * @return array
     */
    public static function empty_post_stub(int $problemid = 0): array {
        return [
            'id' => 0,
            'problemid' => $problemid,
            'userid' => 0,
            'parentid' => 0,
            'title' => '',
            'author' => '',
            'initials' => '',
            'avatarurl' => '',
            'avatarhue' => 0,
            'body' => '',
            'bodyraw' => '',
            'timecreated' => 0,
            'timemodified' => 0,
            'timeago' => '',
            'upvotes' => 0,
            'uservote' => 0,
            'replycount' => 0,
            'mine' => false,
            'canedit' => false,
            'candelete' => false,
            'edited' => false,
        ];
    }
}
