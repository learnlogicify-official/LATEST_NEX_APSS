<?php
// This file is part of Moodle - http://moodle.org/
//
// Moodle is free software: you can redistribute it and/or modify
// it under the terms of the GNU General Public License as published by
// the Free Software Foundation, either version 3 of the License, or
// (at your option) any later version.

/**
 * Coding Ninjas / Naukri Code360 fetcher.
 *
 * Uses public_section APIs. The handle must be the profile UUID/slug from
 * https://www.naukri.com/code360/profile/<id> (not always a display username).
 *
 * @package    local_nexportfolio
 * @copyright  2026 Nex Academy
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

namespace local_nexportfolio\local\fetchers;

defined('MOODLE_INTERNAL') || die();

use local_nexportfolio\local\http;

/**
 * Coding Ninjas (Code360).
 */
class codingninjas {

    /** @var string[] Public API bases (codingninjas + naukri mirror). */
    private const BASES = [
        'https://api.codingninjas.com/api/v3/public_section',
        'https://www.naukri.com/code360/api/v3/public_section',
    ];

    /**
     * @param string $username Profile UUID / screen slug / full profile URL
     * @return array
     */
    public static function fetch(string $username): array {
        $uuid = self::normalize_id($username);
        if ($uuid === '') {
            throw new \InvalidArgumentException('Invalid Coding Ninjas / Code360 profile id');
        }

        // Optional NexAcademy / custom relay.
        $proxy = trim((string) get_config('local_nexportfolio', 'codingninjasproxy'));
        if ($proxy !== '') {
            $fromproxy = self::fetch_via_proxy($proxy, $uuid);
            if ($fromproxy !== null) {
                return $fromproxy;
            }
        }

        $headers = [
            'User-Agent: Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 '
                . '(KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
            'Accept: application/json',
            'Referer: https://www.naukri.com/code360/',
            'Origin: https://www.naukri.com',
        ];

        $details = null;
        $detailserr = '';
        foreach (self::BASES as $base) {
            $json = self::get_json($base . '/profile/user_details?uuid=' . rawurlencode($uuid), $headers);
            if (is_array($json) && !empty($json['data']) && is_array($json['data'])) {
                $details = $json['data'];
                break;
            }
            if (is_array($json)) {
                $detailserr = (string) ($json['message'] ?? $json['error']['message'] ?? '');
            }
        }

        $solved = 0;
        $bydiff = ['easy' => 0, 'medium' => 0, 'hard' => 0];
        $rawdiff = [];
        $displayname = '';

        // Primary source: profile/user_details → dsa_domain_data.problem_count_data
        // (view_solved_problems is often unauthorized for public callers).
        if (is_array($details)) {
            $displayname = (string) ($details['name'] ?? $details['profile']['name'] ?? '');
            $counts = self::extract_problem_counts($details);
            $solved = $counts['total'];
            $bydiff = $counts['bydiff'];
            $rawdiff = $counts['raw'];
        }

        // Fallback only if user_details lacked counts.
        if ($solved === 0) {
            foreach (self::BASES as $base) {
                $json = self::get_json(
                    $base . '/profile/view_solved_problems?uuid=' . rawurlencode($uuid),
                    $headers
                );
                if (!is_array($json) || empty($json['data']) || !is_array($json['data'])) {
                    continue;
                }
                $data = $json['data'];
                if (isset($data['total_solved'])) {
                    $solved = (int) $data['total_solved'];
                } else if (isset($data['totalSolved'])) {
                    $solved = (int) $data['totalSolved'];
                } else if (isset($data['total_count'])) {
                    $solved = (int) $data['total_count'];
                }
                if ($solved > 0) {
                    break;
                }
            }
        }

        $rating = 0.0;
        $contests = 0;
        $rank = '';
        $contesthistory = [];
        $ratinghistory = [];

        foreach (self::BASES as $base) {
            $json = self::get_json($base . '/user_rating_data?uuid=' . rawurlencode($uuid), $headers);
            if (!is_array($json) || empty($json['data']) || !is_array($json['data'])) {
                continue;
            }
            $data = $json['data'];
            if (isset($data['current_user_rating'])) {
                $rating = (float) $data['current_user_rating'];
            }
            if (!empty($data['rating_group']['group'])) {
                $rank = (string) $data['rating_group']['group'];
            }
            if (!empty($data['user_rating_data']) && is_array($data['user_rating_data'])) {
                [$contesthistory, $ratinghistory] = self::map_contest_rows($data['user_rating_data']);
                $contests = count($contesthistory);
                if (!$rating && $ratinghistory) {
                    $last = end($ratinghistory);
                    $rating = (float) ($last['rating'] ?? 0);
                }
            }
            if ($rating || $contests || $rank !== '' || $contesthistory) {
                break;
            }
        }

        $streak = 0;
        $maxstreak = 0;
        foreach (self::BASES as $base) {
            $json = self::get_json(
                $base . '/streaks/fetch_curr_and_long_streak?uuid=' . rawurlencode($uuid),
                $headers
            );
            if (!is_array($json) || empty($json['data']) || !is_array($json['data'])) {
                continue;
            }
            $streak = (int) ($json['data']['current_streak'] ?? 0);
            $maxstreak = (int) ($json['data']['longest_streak'] ?? 0);
            break;
        }

        $heatmap = self::fetch_heatmap($uuid, $headers);
        // Contributions payload also carries streak fields — use if streak API missed.
        if (($streak === 0 && $maxstreak === 0) && $heatmap['streaks']) {
            $streak = (int) ($heatmap['streaks']['current'] ?? 0);
            $maxstreak = (int) ($heatmap['streaks']['longest'] ?? 0);
        }

        if ($details === null && $solved === 0 && !$rating && $contests === 0) {
            throw new \RuntimeException(
                'Coding Ninjas / Code360 profile not found for "' . $uuid . '". '
                . 'Use the id from https://www.naukri.com/code360/profile/<id>'
                . ($detailserr !== '' ? ' (' . $detailserr . ')' : '')
                . '. Or set a Coding Ninjas proxy URL in plugin settings.'
            );
        }

        $activedays = 0;
        foreach ($heatmap['days'] as $row) {
            if ((int) ($row['count'] ?? 0) > 0) {
                $activedays++;
            }
        }

        return [
            'platform' => 'codingninjas',
            'username' => $uuid,
            'displayName' => $displayname,
            'totalSolved' => $solved,
            'rating' => $rating,
            'rank' => $rank,
            'contests' => $contests,
            'contestHistory' => $contesthistory,
            'ratingHistory' => $ratinghistory,
            'problemsByDifficulty' => $bydiff,
            'problemsByDifficultyRaw' => $rawdiff,
            'activityHeatmap' => $heatmap['days'],
            'stats' => [
                'totalActiveDays' => $activedays,
                'activeDaysYear' => self::count_active_days_year($heatmap['days']),
                'streak' => $streak,
                'currentStreak' => $streak,
                'maxStreak' => $maxstreak,
                'xp' => is_array($details) ? (int) ($details['user_exp'] ?? 0) : 0,
                'level' => is_array($details) ? (string) ($details['user_level_name'] ?? '') : '',
            ],
            'profileUrl' => 'https://www.naukri.com/code360/profile/' . rawurlencode($uuid),
        ];
    }

    /**
     * Map Code360 user_rating_data rows into contest + rating history.
     *
     * @param array $rows
     * @return array{0:array,1:array} [contestHistory (newest first), ratingHistory (oldest first)]
     */
    private static function map_contest_rows(array $rows): array {
        $contesthistory = [];
        $ratinghistory = [];
        $prevrating = null;

        // API returns oldest → newest.
        foreach ($rows as $idx => $row) {
            if (!is_array($row)) {
                continue;
            }
            $ts = (int) ($row['date'] ?? 0);
            $date = $ts > 0 ? gmdate('Y-m-d', $ts) : '';
            $new = (float) ($row['rating'] ?? 0);
            $name = (string) ($row['name'] ?? 'Contest');
            $rank = (int) ($row['rank'] ?? 0);
            $participants = (int) ($row['total_participants'] ?? 0);
            $solved = (int) ($row['problems_solved'] ?? 0);
            $totalproblems = (int) ($row['total_problems'] ?? 0);

            $old = $prevrating !== null ? (float) $prevrating : null;
            $contesthistory[] = [
                'name' => $name,
                'date' => $date,
                'rank' => $rank,
                'rating' => (int) round($new),
                'oldRating' => $old !== null ? (int) round($old) : null,
                'participants' => $participants,
                'problemsSolved' => $solved,
                'totalProblems' => $totalproblems,
                'contestId' => (int) ($row['id'] ?? 0),
            ];

            // Seed graph with prior rating on the first contest so a single point still plots.
            if ($idx === 0 && $date !== '' && $old === null) {
                // Code360 default / pre-contest baseline is not published; skip seed.
            } else if ($idx === 0 && $date !== '' && $old !== null) {
                $ratinghistory[] = [
                    'date' => $date,
                    'rating' => $old,
                    'name' => $name,
                    'rank' => $rank,
                ];
            }
            if ($date !== '') {
                $ratinghistory[] = [
                    'date' => $date,
                    'rating' => $new,
                    'name' => $name,
                    'rank' => $rank,
                ];
            }
            $prevrating = $new;
        }

        // Contest list: newest first (matches other platform fetchers / UI tables).
        $contesthistory = array_reverse($contesthistory);
        return [$contesthistory, $ratinghistory];
    }

    /**
     * Fetch contribution calendar (activity heatmap).
     *
     * @param string $uuid
     * @param array $headers
     * @return array{days:array, streaks:array}
     */
    private static function fetch_heatmap(string $uuid, array $headers): array {
        $end = new \DateTimeImmutable('now', new \DateTimeZone('UTC'));
        // Wide window — public profile heatmap is last-year focused, but map may include older days.
        $start = $end->modify('-3 years');
        $qs = http_build_query([
            'uuid' => $uuid,
            'start_date' => $start->format('Y-m-d\TH:i:sP'),
            'end_date' => $end->format('Y-m-d\TH:i:sP'),
            'is_stats_required' => 'true',
            'unified' => 'true',
        ], '', '&', PHP_QUERY_RFC3986);

        $map = [];
        $streaks = [];
        foreach (self::BASES as $base) {
            $json = self::get_json($base . '/profile/contributions?' . $qs, $headers, 30);
            if (!is_array($json) || empty($json['data']) || !is_array($json['data'])) {
                continue;
            }
            $data = $json['data'];
            if (!empty($data['contribution_map']) && is_array($data['contribution_map'])) {
                foreach ($data['contribution_map'] as $date => $row) {
                    $date = (string) $date;
                    if (!preg_match('/^20\d{2}-\d{2}-\d{2}$/', $date)) {
                        continue;
                    }
                    $count = is_array($row) ? (int) ($row['total'] ?? 0) : (int) $row;
                    // Skip streak-freeze-only days with no real submissions if total is freeze marker only —
                    // API still sets total>=1; keep them as activity for streak continuity.
                    if ($count > 0) {
                        $map[$date] = ($map[$date] ?? 0) + $count;
                    }
                }
            }
            $streaks = [
                'current' => (int) ($data['current_streak'] ?? 0),
                'longest' => (int) ($data['longest_streak'] ?? 0),
            ];
            if ($map) {
                break;
            }
        }

        $days = [];
        foreach ($map as $date => $count) {
            $days[] = ['date' => $date, 'count' => (int) $count];
        }
        usort($days, static function ($a, $b) {
            return strcmp($a['date'], $b['date']);
        });
        return ['days' => $days, 'streaks' => $streaks];
    }

    /**
     * @param array $heatmap
     * @return int
     */
    private static function count_active_days_year(array $heatmap): int {
        $year = (int) date('Y');
        $n = 0;
        foreach ($heatmap as $row) {
            if ((int) ($row['count'] ?? 0) <= 0) {
                continue;
            }
            $date = (string) ($row['date'] ?? '');
            if (strlen($date) >= 4 && (int) substr($date, 0, 4) === $year) {
                $n++;
            }
        }
        return $n;
    }

    /**
     * Pull solved totals from domain problem_count_data blocks.
     * Prefer DSA (what the public profile highlights), then add other domains.
     *
     * @param array $details
     * @return array{total:int, bydiff:array, raw:array}
     */
    private static function extract_problem_counts(array $details): array {
        $raw = ['easy' => 0, 'moderate' => 0, 'hard' => 0, 'ninja' => 0];
        $total = 0;

        $domains = [];
        foreach (['dsa_domain_data', 'web_domain_data', 'analytics_domain_data'] as $key) {
            if (!empty($details[$key]) && is_array($details[$key])) {
                $domains[] = $details[$key];
            }
        }

        foreach ($domains as $domain) {
            $pcd = $domain['problem_count_data'] ?? null;
            if (!is_array($pcd)) {
                continue;
            }
            if (isset($pcd['total_count'])) {
                $total += (int) $pcd['total_count'];
            }
            if (!empty($pcd['difficulty_data']) && is_array($pcd['difficulty_data'])) {
                foreach ($pcd['difficulty_data'] as $row) {
                    if (!is_array($row)) {
                        continue;
                    }
                    $level = strtolower((string) ($row['level'] ?? ''));
                    $count = (int) ($row['count'] ?? 0);
                    if ($level === '') {
                        continue;
                    }
                    if ($level === 'medium') {
                        $level = 'moderate';
                    }
                    $raw[$level] = ($raw[$level] ?? 0) + $count;
                }
            }
        }

        $bydiff = \local_nexportfolio\local\difficulty::to_emh($raw);
        if ($total === 0) {
            $total = $bydiff['easy'] + $bydiff['medium'] + $bydiff['hard'];
        }

        return ['total' => $total, 'bydiff' => $bydiff, 'raw' => $raw];
    }

    /**
     * @param string $url
     * @param array $headers
     * @param int $timeout
     * @return array|null
     */
    private static function get_json(string $url, array $headers, int $timeout = 25): ?array {
        $res = http::get($url, $headers, $timeout);
        return self::decode($res['body'] ?? '');
    }

    /**
     * @param string $raw
     * @return string
     */
    private static function normalize_id(string $raw): string {
        $raw = trim($raw);
        if ($raw === '') {
            return '';
        }
        // Full URL → last path segment.
        if (preg_match('#https?://#i', $raw)) {
            $path = parse_url($raw, PHP_URL_PATH);
            $parts = array_values(array_filter(explode('/', (string) $path)));
            $raw = $parts ? end($parts) : $raw;
        }
        $raw = ltrim($raw, '@/');
        // Allow UUID and alphanumeric slugs.
        if (!preg_match('/^[A-Za-z0-9_.\-]+$/', $raw)) {
            return '';
        }
        return $raw;
    }

    /**
     * @param string $body
     * @return array|null
     */
    private static function decode(string $body): ?array {
        if ($body === '') {
            return null;
        }
        $data = json_decode($body, true);
        if (is_array($data)) {
            return $data;
        }
        if (function_exists('gzdecode')) {
            $unzipped = @gzdecode($body);
            if (is_string($unzipped)) {
                $data = json_decode($unzipped, true);
                if (is_array($data)) {
                    return $data;
                }
            }
        }
        return null;
    }

    /**
     * @param string $proxy
     * @param string $uuid
     * @return array|null
     */
    private static function fetch_via_proxy(string $proxy, string $uuid): ?array {
        $url = str_replace(
            ['{username}', '{handle}', '{uuid}'],
            [rawurlencode($uuid), rawurlencode($uuid), rawurlencode($uuid)],
            $proxy
        );
        if (strpos($proxy, '{username}') === false && strpos($proxy, '{handle}') === false
            && strpos($proxy, '{uuid}') === false) {
            $sep = (strpos($url, '?') === false) ? '?' : '&';
            $url .= $sep . 'username=' . rawurlencode($uuid);
        }
        $res = http::get($url, ['Accept: application/json'], 40);
        $data = self::decode($res['body'] ?? '');
        if (!$data) {
            return null;
        }
        $profile = $data;
        if (isset($data['profile']) && is_array($data['profile'])) {
            $profile = $data['profile'];
        } else if (isset($data['platforms']['codingninjas']) && is_array($data['platforms']['codingninjas'])) {
            $profile = $data['platforms']['codingninjas'];
        }
        if (!empty($profile['error']) && empty($profile['totalSolved']) && empty($profile['rating'])) {
            return null;
        }
        $contests = 0;
        $rating = (float) ($profile['rating'] ?? 0);
        $contesthistory = [];
        $ratinghistory = [];
        if (isset($profile['contests']) && is_array($profile['contests'])) {
            $rating = (float) ($profile['contests']['rating'] ?? $rating);
            $contests = (int) ($profile['contests']['attended'] ?? 0);
            if (!empty($profile['contests']['history']) && is_array($profile['contests']['history'])) {
                [$contesthistory, $ratinghistory] = self::map_contest_rows($profile['contests']['history']);
                if ($contests === 0) {
                    $contests = count($contesthistory);
                }
            }
        } else if (isset($profile['contests']) && is_numeric($profile['contests'])) {
            $contests = (int) $profile['contests'];
        }
        if (!$contesthistory && !empty($profile['contestHistory']) && is_array($profile['contestHistory'])) {
            $contesthistory = $profile['contestHistory'];
            if ($contests === 0) {
                $contests = count($contesthistory);
            }
        }
        if (!$ratinghistory && !empty($profile['ratingHistory']) && is_array($profile['ratingHistory'])) {
            $ratinghistory = $profile['ratingHistory'];
        }
        return [
            'platform' => 'codingninjas',
            'username' => $uuid,
            'displayName' => (string) ($profile['profileName'] ?? $profile['displayName'] ?? ''),
            'totalSolved' => (int) ($profile['totalSolved'] ?? 0),
            'rating' => $rating,
            'rank' => (string) ($profile['rank'] ?? $profile['contests']['rank'] ?? ''),
            'contests' => $contests,
            'contestHistory' => $contesthistory,
            'ratingHistory' => $ratinghistory,
            'problemsByDifficulty' => \local_nexportfolio\local\difficulty::to_emh(
                is_array($profile['problemsByDifficulty'] ?? null) ? $profile['problemsByDifficulty'] : []
            ),
            'problemsByDifficultyRaw' => is_array($profile['problemsByDifficulty'] ?? null)
                ? $profile['problemsByDifficulty'] : [],
            'activityHeatmap' => $profile['activityHeatmap'] ?? [],
            'stats' => [
                'totalActiveDays' => (int) ($profile['stats']['totalActiveDays'] ?? 0),
                'streak' => (int) ($profile['stats']['streak'] ?? 0),
                'currentStreak' => (int) ($profile['stats']['currentStreak'] ?? $profile['stats']['streak'] ?? 0),
                'maxStreak' => (int) ($profile['stats']['maxStreak'] ?? 0),
            ],
            'note' => 'Loaded via configured Coding Ninjas proxy.',
        ];
    }
}
