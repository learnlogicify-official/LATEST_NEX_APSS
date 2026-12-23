<?php
// This file is part of Moodle - http://moodle.org/
/**
 * AJAX: get one problem.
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
use local_learnlogic\local\catalog;
use local_learnlogic\local\editorial;
use moodle_exception;

/**
 * Problem detail for the IDE.
 */
class get_problem extends external_api {

    public static function execute_parameters(): external_function_parameters {
        return new external_function_parameters([
            'problemid' => new external_value(PARAM_INT, 'Problem id'),
        ]);
    }

    public static function execute(int $problemid): array {
        try {
            $context = context_system::instance();
            self::validate_context($context);
            $params = self::validate_parameters(self::execute_parameters(), ['problemid' => $problemid]);
            return self::load_payload((int) $params['problemid']);
        } catch (moodle_exception $e) {
            if ($e->errorcode === 'notfound') {
                throw new moodle_exception('errorloadingproblem', 'local_learnlogic');
            }
            throw $e;
        } catch (\Throwable $e) {
            debugging('local_learnlogic_get_problem: ' . $e->getMessage(), DEBUG_DEVELOPER);
            throw new moodle_exception('errorloadingproblem', 'local_learnlogic', '', $e->getMessage());
        }
    }

    /**
     * Load a WS-safe IDE payload. Never throws notfound (Moodle maps that to HTTP 404 HTML).
     *
     * @param int $problemid
     * @return array
     */
    public static function load_payload(int $problemid): array {
        global $USER, $DB;

        $context = context_system::instance();
        require_capability('local/learnlogic:view', $context);

        if ($problemid < 1) {
            throw new moodle_exception('errorloadingproblem', 'local_learnlogic');
        }

        $canmanage = has_capability('local/learnlogic:manageproblems', $context);
        $p = $DB->get_record('local_learnlogic_problem', ['id' => $problemid]);
        if (!$p || ($p->status !== 'ready' && !$canmanage)) {
            throw new moodle_exception('errorloadingproblem', 'local_learnlogic');
        }

        try {
            $data = catalog::get_problem((int) $p->id, (int) $USER->id, true);
        } catch (\Throwable $e) {
            debugging('local_learnlogic_get_problem: ' . $e->getMessage(), DEBUG_DEVELOPER);
            $data = null;
        }

        if (!$data) {
            $lang = (string) ($p->defaultlanguage ?? 'python3');
            $data = [
                'id' => (int) $p->id,
                'name' => (string) ($p->name ?? ''),
                'slug' => (string) ($p->slug ?? ''),
                'difficulty' => (string) ($p->difficulty ?? 'medium'),
                'status' => (string) ($p->status ?? 'ready'),
                'statement' => (string) ($p->statement ?? ''),
                'defaultlanguage' => $lang,
                'languages' => [[
                    'language' => $lang,
                    'preload' => '',
                    'prototype' => (int) ($p->sourcequestionid ?? 0),
                ]],
                'samples' => [],
                'hiddenCount' => 0,
                'sourcequestionid' => (int) ($p->sourcequestionid ?? 0),
            ];
        }

        return self::normalize_for_ws($data, (int) $p->id, $canmanage, (int) $USER->id);
    }

    /**
     * Coerce catalog payload to match execute_returns (prevents invalidresponse on edge data).
     *
     * @param array $data
     * @param int $problemid
     * @param bool $canmanage
     * @param int $userid
     * @return array
     */
    public static function normalize_for_ws(array $data, int $problemid, bool $canmanage, int $userid = 0): array {
        global $USER;
        if ($userid < 1) {
            $userid = (int) $USER->id;
        }
        $drafts = [];
        foreach ((array) ($data['drafts'] ?? []) as $lang => $code) {
            if (is_array($code) && isset($code['language'])) {
                $drafts[] = [
                    'language' => (string) ($code['language'] ?? ''),
                    'code' => (string) ($code['code'] ?? ''),
                ];
                continue;
            }
            $drafts[] = ['language' => (string) $lang, 'code' => (string) $code];
        }

        $languages = [];
        foreach ((array) ($data['languages'] ?? []) as $lang) {
            if (!is_array($lang)) {
                continue;
            }
            $languages[] = [
                'language' => (string) ($lang['language'] ?? 'python3'),
                'preload' => (string) ($lang['preload'] ?? ''),
                'prototype' => (int) ($lang['prototype'] ?? 0),
            ];
        }
        if (!$languages) {
            $languages[] = [
                'language' => (string) ($data['defaultlanguage'] ?? 'python3'),
                'preload' => '',
                'prototype' => 0,
            ];
        }

        $samples = [];
        foreach ((array) ($data['samples'] ?? []) as $sample) {
            if (!is_array($sample)) {
                continue;
            }
            $display = strtolower(trim((string) ($sample['display'] ?? 'sample')));
            if ($display !== 'hidden') {
                $display = 'sample';
            }
            $samples[] = [
                'id' => (int) ($sample['id'] ?? 0),
                'stdin' => (string) ($sample['stdin'] ?? ''),
                'expected' => (string) ($sample['expected'] ?? ''),
                'display' => $display,
                'explanation' => (string) ($sample['explanation'] ?? ''),
            ];
        }

        $editorial = editorial::payload_for_user($problemid, $userid, $canmanage);
        $solutions = [];
        foreach ($editorial['solutions'] as $sol) {
            if (!is_array($sol)) {
                continue;
            }
            $solutions[] = [
                'language' => (string) ($sol['language'] ?? ''),
                'code' => (string) ($sol['code'] ?? ''),
                'explanation' => (string) ($sol['explanation'] ?? ''),
            ];
        }

        $tags = [];
        foreach ((array) ($data['tags'] ?? []) as $tag) {
            if (!is_array($tag)) {
                continue;
            }
            $tags[] = [
                'id' => (int) ($tag['id'] ?? 0),
                'name' => (string) ($tag['name'] ?? ''),
                'kind' => (string) ($tag['kind'] ?? 'topic'),
                'count' => (int) ($tag['count'] ?? 0),
            ];
        }

        $companies = [];
        foreach ((array) ($data['companies'] ?? []) as $tag) {
            if (!is_array($tag)) {
                continue;
            }
            $companies[] = [
                'id' => (int) ($tag['id'] ?? 0),
                'name' => (string) ($tag['name'] ?? ''),
                'kind' => (string) ($tag['kind'] ?? 'company'),
                'count' => (int) ($tag['count'] ?? 0),
            ];
        }

        $url = (string) ($data['url'] ?? '');
        if ($url === '') {
            $url = (new \moodle_url('/local/learnlogic/problem.php', ['id' => $problemid]))->out(false);
        }
        $url = clean_param($url, PARAM_URL);
        if ($url === '') {
            global $CFG;
            $url = rtrim((string) $CFG->wwwroot, '/') . '/local/learnlogic/problem.php?id=' . $problemid;
        }

        $difficulty = strtolower(preg_replace('/[^a-z0-9]/', '', (string) ($data['difficulty'] ?? 'easy')) ?: 'easy');
        $status = strtolower(preg_replace('/[^a-z]/', '', (string) ($data['status'] ?? 'ready')) ?: 'ready');
        $userstatus = strtolower(preg_replace('/[^a-z0-9]/', '', (string) ($data['userstatus'] ?? 'notstarted')) ?: 'notstarted');

        return [
            'id' => (int) ($data['id'] ?? $problemid),
            'number' => (int) ($data['number'] ?? 0),
            'name' => self::fix_utf8($data['name'] ?? ''),
            'slug' => self::fix_utf8($data['slug'] ?? ''),
            'difficulty' => $difficulty,
            'status' => $status,
            'userstatus' => $userstatus,
            'battled' => !empty($data['battled']),
            'tags' => $tags,
            'companies' => $companies,
            'url' => $url,
            'solvers' => (int) ($data['solvers'] ?? 0),
            'acceptance' => (int) ($data['acceptance'] ?? 0),
            'estimateminutes' => (int) ($data['estimateminutes'] ?? 15),
            'statement' => self::fix_utf8($data['statement'] ?? ''),
            'defaultlanguage' => self::fix_utf8($data['defaultlanguage'] ?? $languages[0]['language']),
            'languages' => $languages,
            'samples' => $samples,
            'hiddenCount' => (int) ($data['hiddenCount'] ?? 0),
            'drafts' => $drafts,
            'canManage' => (bool) $canmanage,
            'sourcequestionid' => (int) ($data['sourcequestionid'] ?? 0),
            'editorialAvailable' => !empty($editorial['available']),
            'editorialUnlocked' => !empty($editorial['unlocked']),
            'editorialXpBlocked' => !empty($editorial['xpBlocked']),
            'editorialSolved' => !empty($editorial['solved']),
            'solutions' => $solutions,
        ];
    }

    /**
     * Force valid UTF-8 for WS/JSON. Do not call core_text::fix_utf8() — it does not exist.
     *
     * @param mixed $value
     * @return string
     */
    private static function fix_utf8($value): string {
        $text = str_replace("\0", '', (string) $value);
        if ($text === '') {
            return '';
        }
        $text = preg_replace('/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/', '', $text) ?? $text;

        if (function_exists('mb_check_encoding') && function_exists('mb_convert_encoding')) {
            if (!mb_check_encoding($text, 'UTF-8')) {
                $converted = @mb_convert_encoding($text, 'UTF-8', 'UTF-8, ISO-8859-1, Windows-1252');
                if (is_string($converted) && $converted !== '') {
                    $text = $converted;
                }
            }
            $text = @mb_convert_encoding($text, 'UTF-8', 'UTF-8');
            if (!is_string($text)) {
                $text = '';
            }
        }

        if (function_exists('iconv')) {
            $iconv = @iconv('UTF-8', 'UTF-8//IGNORE', $text);
            if (is_string($iconv)) {
                $text = $iconv;
            }
        }

        return is_string($text) ? $text : '';
    }

    public static function execute_returns(): external_single_structure {
        return new external_single_structure([
            'id' => new external_value(PARAM_INT, 'id'),
            'number' => new external_value(PARAM_INT, 'number', VALUE_DEFAULT, 0),
            'name' => new external_value(PARAM_TEXT, 'name'),
            'slug' => new external_value(PARAM_TEXT, 'slug'),
            'difficulty' => new external_value(PARAM_ALPHANUMEXT, 'difficulty'),
            'status' => new external_value(PARAM_ALPHA, 'status'),
            'userstatus' => new external_value(PARAM_ALPHANUMEXT, 'userstatus'),
            'battled' => new external_value(PARAM_BOOL, 'Won in NexBattleGround'),
            'tags' => new external_multiple_structure(new external_single_structure([
                'id' => new external_value(PARAM_INT, 'id'),
                'name' => new external_value(PARAM_TEXT, 'name'),
                'kind' => new external_value(PARAM_ALPHANUMEXT, 'kind', VALUE_DEFAULT, 'topic'),
                'count' => new external_value(PARAM_INT, 'count', VALUE_DEFAULT, 0),
            ])),
            'companies' => new external_multiple_structure(new external_single_structure([
                'id' => new external_value(PARAM_INT, 'id'),
                'name' => new external_value(PARAM_TEXT, 'name'),
                'kind' => new external_value(PARAM_ALPHANUMEXT, 'kind', VALUE_DEFAULT, 'company'),
                'count' => new external_value(PARAM_INT, 'count', VALUE_DEFAULT, 0),
            ])),
            'url' => new external_value(PARAM_RAW_TRIMMED, 'url'),
            'solvers' => new external_value(PARAM_INT, 'solvers', VALUE_DEFAULT, 0),
            'acceptance' => new external_value(PARAM_INT, 'acceptance', VALUE_DEFAULT, 0),
            'estimateminutes' => new external_value(PARAM_INT, 'estimateminutes', VALUE_DEFAULT, 15),
            'statement' => new external_value(PARAM_RAW, 'statement'),
            'defaultlanguage' => new external_value(PARAM_TEXT, 'defaultlanguage'),
            'languages' => new external_multiple_structure(new external_single_structure([
                'language' => new external_value(PARAM_TEXT, 'language'),
                'preload' => new external_value(PARAM_RAW, 'preload'),
                'prototype' => new external_value(PARAM_INT, 'prototype'),
            ])),
            'samples' => new external_multiple_structure(new external_single_structure([
                'id' => new external_value(PARAM_INT, 'id'),
                'stdin' => new external_value(PARAM_RAW, 'stdin'),
                'expected' => new external_value(PARAM_RAW, 'expected'),
                'display' => new external_value(PARAM_ALPHA, 'display'),
                'explanation' => new external_value(PARAM_RAW, 'explanation'),
            ])),
            'hiddenCount' => new external_value(PARAM_INT, 'hiddenCount'),
            'drafts' => new external_multiple_structure(new external_single_structure([
                'language' => new external_value(PARAM_TEXT, 'language'),
                'code' => new external_value(PARAM_RAW, 'code'),
            ])),
            'canManage' => new external_value(PARAM_BOOL, 'canManage'),
            'sourcequestionid' => new external_value(PARAM_INT, 'Linked CodeRunner question id', VALUE_DEFAULT, 0),
            'editorialAvailable' => new external_value(PARAM_BOOL, 'Has editorial content', VALUE_DEFAULT, false),
            'editorialUnlocked' => new external_value(PARAM_BOOL, 'Editorial visible to this user', VALUE_DEFAULT, false),
            'editorialXpBlocked' => new external_value(PARAM_BOOL, 'XP blocked because editorial unlocked early', VALUE_DEFAULT, false),
            'editorialSolved' => new external_value(PARAM_BOOL, 'User already solved', VALUE_DEFAULT, false),
            'solutions' => new external_multiple_structure(new external_single_structure([
                'language' => new external_value(PARAM_TEXT, 'language'),
                'code' => new external_value(PARAM_RAW, 'solution code'),
                'explanation' => new external_value(PARAM_RAW, 'solution explanation'),
            ])),
        ]);
    }
}
