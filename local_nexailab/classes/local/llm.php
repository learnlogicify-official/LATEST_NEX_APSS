<?php
// This file is part of Moodle - http://moodle.org/
/**
 * Minimal OpenAI-compatible chat client (chat, tool-calling, JSON mode).
 *
 * @package    local_nexailab
 * @copyright  2026 Nex Academy
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

namespace local_nexailab\local;

defined('MOODLE_INTERNAL') || die();

global $CFG;
require_once($CFG->libdir . '/filelib.php');

/**
 * Talks to the configured chat completions endpoint.
 */
class llm {

    /**
     * Whether an API key has been saved.
     */
    public static function is_configured(): bool {
        return trim((string) get_config('local_nexailab', 'apikey')) !== '';
    }

    /**
     * Build the chat completions URL from settings.
     */
    public static function endpoint(): string {
        $base = trim((string) get_config('local_nexailab', 'baseurl'));
        if ($base === '') {
            $base = 'https://api.openai.com/v1';
        }
        return rtrim($base, '/') . '/chat/completions';
    }

    /**
     * Configured model name.
     */
    public static function model(): string {
        $model = trim((string) get_config('local_nexailab', 'model'));
        return $model !== '' ? $model : 'gpt-4o-mini';
    }

    /**
     * Send one chat completion.
     *
     * Options: tools (array), json (bool), temperature (float), timeout (int seconds).
     *
     * @param array $messages OpenAI style messages.
     * @param array $options
     * @return array ['content' => string, 'tool_calls' => array, 'message' => array]
     * @throws \moodle_exception
     */
    public static function chat(array $messages, array $options = []): array {
        if (!self::is_configured()) {
            throw new \moodle_exception('llmnotconfigured', 'local_nexailab');
        }

        $body = [
            'model' => self::model(),
            'messages' => $messages,
            'temperature' => $options['temperature'] ?? 0,
        ];
        if (!empty($options['tools'])) {
            $body['tools'] = $options['tools'];
            $body['tool_choice'] = 'auto';
        }
        if (!empty($options['json'])) {
            $body['response_format'] = ['type' => 'json_object'];
        }

        $payload = json_encode($body, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
        $curl = new \curl();
        $curl->setHeader([
            'Content-Type: application/json',
            'Authorization: Bearer ' . trim((string) get_config('local_nexailab', 'apikey')),
        ]);
        $response = $curl->post(self::endpoint(), $payload, [
            'CURLOPT_TIMEOUT' => (int) ($options['timeout'] ?? 60),
            'CURLOPT_CONNECTTIMEOUT' => 10,
        ]);

        $info = $curl->get_info();
        $status = (int) ($info['http_code'] ?? 0);
        if ($curl->get_errno() || $status < 200 || $status >= 300) {
            $detail = self::error_detail((string) $response) ?: $curl->error;
            debugging('local_nexailab LLM error ' . $status . ': ' . $detail, DEBUG_DEVELOPER);
            throw new \moodle_exception('llmerror', 'local_nexailab');
        }

        return self::parse_response((string) $response);
    }

    /**
     * Parse a completions response body.
     *
     * @param string $raw
     * @return array
     * @throws \moodle_exception
     */
    public static function parse_response(string $raw): array {
        $data = json_decode($raw, true);
        $message = $data['choices'][0]['message'] ?? null;
        if (!is_array($message)) {
            throw new \moodle_exception('llmerror', 'local_nexailab');
        }
        $calls = [];
        foreach (($message['tool_calls'] ?? []) as $call) {
            $args = json_decode((string) ($call['function']['arguments'] ?? '{}'), true);
            $calls[] = [
                'id' => (string) ($call['id'] ?? ''),
                'name' => (string) ($call['function']['name'] ?? ''),
                'args' => is_array($args) ? $args : [],
                'rawargs' => (string) ($call['function']['arguments'] ?? ''),
            ];
        }
        return [
            'content' => (string) ($message['content'] ?? ''),
            'tool_calls' => $calls,
            'message' => $message,
        ];
    }

    /**
     * Pull a human readable error out of an error response.
     *
     * @param string $raw
     */
    private static function error_detail(string $raw): string {
        $data = json_decode($raw, true);
        return (string) ($data['error']['message'] ?? '');
    }
}
