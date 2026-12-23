<?php
// This file is part of Moodle - http://moodle.org/
/**
 * Mock Calendar, Weather and Email APIs for the Agent Building Lab.
 *
 * @package    local_nexailab
 * @copyright  2026 Nex Academy
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

namespace local_nexailab\local;

defined('MOODLE_INTERNAL') || die();

/**
 * Fixed tool schemas and deterministic mock execution.
 */
class mock_tools {

    /** Fixed "today" the agent is told about. */
    public const TODAY = '2026-12-04';

    /**
     * Tool schemas (parameters are fixed; descriptions come from the learner).
     *
     * @return array name => parameters schema
     */
    public static function schemas(): array {
        return [
            'weather_forecast' => [
                'type' => 'object',
                'properties' => [
                    'city' => ['type' => 'string', 'description' => 'City name'],
                    'date' => ['type' => 'string', 'description' => 'YYYY-MM-DD, optional'],
                ],
                'required' => ['city'],
            ],
            'calendar_book_meeting' => [
                'type' => 'object',
                'properties' => [
                    'title' => ['type' => 'string', 'description' => 'Meeting title'],
                    'attendee' => ['type' => 'string', 'description' => 'Who the meeting is with'],
                    'date' => ['type' => 'string', 'description' => 'YYYY-MM-DD'],
                    'time' => ['type' => 'string', 'description' => '24h HH:MM'],
                ],
                'required' => ['attendee', 'date', 'time'],
            ],
            'email_send' => [
                'type' => 'object',
                'properties' => [
                    'to' => ['type' => 'string', 'description' => 'Recipient email address'],
                    'subject' => ['type' => 'string', 'description' => 'Email subject'],
                    'body' => ['type' => 'string', 'description' => 'Email body text'],
                ],
                'required' => ['to', 'subject', 'body'],
            ],
        ];
    }

    /**
     * Build the OpenAI tool list using learner-edited descriptions.
     *
     * @param array $descriptions name => description
     * @param array $defaults name => default description
     * @return array
     */
    public static function definitions(array $descriptions, array $defaults): array {
        $out = [];
        foreach (self::schemas() as $name => $schema) {
            $desc = trim((string) ($descriptions[$name] ?? ''));
            if ($desc === '') {
                $desc = (string) ($defaults[$name] ?? $name);
            }
            $out[] = [
                'type' => 'function',
                'function' => [
                    'name' => $name,
                    'description' => \core_text::substr($desc, 0, 600),
                    'parameters' => $schema,
                ],
            ];
        }
        return $out;
    }

    /**
     * Run a mock tool. Never throws: bad input comes back as an error result.
     *
     * @param string $name
     * @param array $args
     * @return array result payload (always has 'ok')
     */
    public static function execute(string $name, array $args): array {
        $schemas = self::schemas();
        if (!isset($schemas[$name])) {
            return ['ok' => false, 'error' => 'Unknown tool.'];
        }
        foreach ($schemas[$name]['required'] as $field) {
            $value = $args[$field] ?? null;
            if (!is_string($value) || trim($value) === '') {
                return ['ok' => false, 'error' => "Missing required field: {$field}."];
            }
        }
        switch ($name) {
            case 'weather_forecast':
                return self::weather($args);
            case 'calendar_book_meeting':
                return self::calendar($args);
            default:
                return self::email($args);
        }
    }

    /**
     * @param array $args
     */
    private static function weather(array $args): array {
        $city = trim($args['city']);
        $table = [
            'pune' => ['Partly cloudy', 31, 10],
            'mumbai' => ['Humid with haze', 33, 30],
            'delhi' => ['Light rain', 24, 80],
        ];
        $key = \core_text::strtolower($city);
        if (isset($table[$key])) {
            [$cond, $temp, $rain] = $table[$key];
        } else {
            $seed = abs(crc32($key));
            [$cond, $temp, $rain] = ['Clear', 20 + ($seed % 15), $seed % 40];
        }
        return [
            'ok' => true,
            'city' => $city,
            'date' => !empty($args['date']) ? (string) $args['date'] : self::TODAY,
            'condition' => $cond,
            'temp_c' => $temp,
            'rain_chance_percent' => $rain,
        ];
    }

    /**
     * @param array $args
     */
    private static function calendar(array $args): array {
        if (!preg_match('/^\d{4}-\d{2}-\d{2}$/', trim($args['date']))) {
            return ['ok' => false, 'error' => 'date must be formatted YYYY-MM-DD.'];
        }
        if (!preg_match('/^([01]\d|2[0-3]):[0-5]\d$/', trim($args['time']))) {
            return ['ok' => false, 'error' => 'time must be 24-hour HH:MM.'];
        }
        $title = trim((string) ($args['title'] ?? ''));
        return [
            'ok' => true,
            'status' => 'booked',
            'event_id' => 'EV-' . (1000 + (abs(crc32(json_encode($args))) % 9000)),
            'title' => $title !== '' ? $title : 'Meeting',
            'attendee' => trim($args['attendee']),
            'date' => trim($args['date']),
            'time' => trim($args['time']),
        ];
    }

    /**
     * @param array $args
     */
    private static function email(array $args): array {
        if (!filter_var(trim($args['to']), FILTER_VALIDATE_EMAIL)) {
            return ['ok' => false, 'error' => 'to must be a valid email address.'];
        }
        return [
            'ok' => true,
            'status' => 'sent',
            'message_id' => 'MSG-' . (1000 + (abs(crc32(json_encode($args))) % 9000)),
            'to' => trim($args['to']),
            'subject' => trim($args['subject']),
        ];
    }
}
