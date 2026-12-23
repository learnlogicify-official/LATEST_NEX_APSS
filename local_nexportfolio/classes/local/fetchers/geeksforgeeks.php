<?php
// This file is part of Moodle - http://moodle.org/
//
// Moodle is free software: you can redistribute it and/or modify
// it under the terms of the GNU General Public License as published by
// the Free Software Foundation, either version 3 of the License, or
// (at your option) any later version.

/**
 * GeeksforGeeks profile scrape — from NexAcademy nexPortfolio.
 *
 * Profile HTML supplies totals/score/rank; practice API supplies
 * difficulty buckets and year-wise activity heatmaps.
 *
 * @package    local_nexportfolio
 * @copyright  2026 Nex Academy
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

namespace local_nexportfolio\local\fetchers;

defined('MOODLE_INTERNAL') || die();

use local_nexportfolio\local\http;

/**
 * GeeksforGeeks.
 */
class geeksforgeeks {

    /** Practice API base for solved list + heatmaps. */
    private const PRACTICE_SUBMISSIONS =
        'https://practiceapi.geeksforgeeks.org/api/v1/user/problems/submissions/';

    /**
     * @param string $username
     * @return array
     */
    public static function fetch(string $username): array {
        $username = ltrim(trim($username), '@/');
        $username = preg_replace('#^.*/(?:user|profile)/#i', '', $username);
        $username = rtrim($username, '/');
        if ($username === '' || !preg_match('/^[A-Za-z0-9_.-]+$/', $username)) {
            throw new \InvalidArgumentException('Invalid GeeksforGeeks username');
        }

        $htmlheaders = [
            'User-Agent: Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 '
                . '(KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
            'Accept: text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
            'Accept-Language: en-US,en;q=0.9',
        ];

        $html = '';
        foreach ([
            'https://www.geeksforgeeks.org/user/' . rawurlencode($username) . '/',
            'https://www.geeksforgeeks.org/profile/' . rawurlencode($username),
            'https://www.geeksforgeeks.org/profile/' . rawurlencode($username) . '?tab=activity',
        ] as $url) {
            $res = http::get($url, $htmlheaders, 25);
            if (($res['code'] ?? 0) >= 200 && ($res['code'] ?? 0) < 400 && strlen($res['body'] ?? '') > 1000) {
                $html = $res['body'];
                // Prefer a page that embeds practice stats.
                if (strpos($html, 'total_problems_solved') !== false) {
                    break;
                }
            }
        }

        if ($html === '') {
            throw new \RuntimeException('Could not reach GeeksforGeeks for "' . $username . '"');
        }

        if (stripos($html, 'Page Not Found') !== false && strpos($html, 'total_problems_solved') === false) {
            throw new \RuntimeException('GeeksforGeeks user not found: ' . $username);
        }

        $info = self::extract_user_info($html);
        if (!$info) {
            throw new \RuntimeException('Could not parse GeeksforGeeks profile for "' . $username . '"');
        }

        $solved = (int) ($info['total_problems_solved'] ?? 0);
        $score = (float) ($info['score'] ?? 0);
        $rank = isset($info['institute_rank']) && $info['institute_rank'] !== '' && $info['institute_rank'] !== null
            ? (string) $info['institute_rank']
            : '';
        $streak = (int) ($info['pod_solved_current_streak'] ?? 0);
        $displayname = (string) ($info['name'] ?? '');

        // Fallback regexes if JSON object was partial.
        if ($solved === 0 && preg_match('/Problems\s+Solved[^0-9]{0,80}(\d{1,5})/i', $html, $m)) {
            $solved = (int) $m[1];
        }
        if (!$score && preg_match('/Coding\s+Score[^0-9]{0,80}(\d{1,5})/i', $html, $m)) {
            $score = (float) $m[1];
        }

        $apiheaders = [
            'User-Agent: Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 '
                . '(KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
            'Accept: application/json',
            'Content-Type: application/json',
            'Origin: https://www.geeksforgeeks.org',
            'Referer: https://www.geeksforgeeks.org/',
        ];

        $rawdiff = [];
        $years = [];
        $subs = http::post_body_json(self::PRACTICE_SUBMISSIONS, [
            'handle' => $username,
            'requestType' => '',
            'year' => '',
            'month' => '',
        ], $apiheaders, 25);

        if (is_array($subs) && ($subs['status'] ?? '') === 'success' && is_array($subs['result'] ?? null)) {
            foreach ($subs['result'] as $label => $problems) {
                if (!is_array($problems)) {
                    continue;
                }
                $key = strtolower((string) $label);
                $rawdiff[$key] = count($problems);
                foreach ($problems as $problem) {
                    if (!is_array($problem)) {
                        continue;
                    }
                    $y = (int) substr((string) ($problem['user_subtime'] ?? ''), 0, 4);
                    if ($y >= 2000 && $y <= 2100) {
                        $years[$y] = true;
                    }
                }
            }
            $apicount = (int) ($subs['count'] ?? 0);
            if ($apicount > 0) {
                $solved = max($solved, $apicount);
            } else if ($rawdiff) {
                $solved = max($solved, array_sum($rawdiff));
            }
        }

        if (!$rawdiff) {
            $rawdiff = self::extract_difficulty($html);
        }

        $heatmap = self::fetch_yearwise_heatmap($username, $years, $apiheaders);
        if (!$heatmap) {
            $heatmap = self::heatmap_from_submissions($subs);
        }
        if (!$heatmap) {
            $heatmap = self::extract_heatmap($html);
        }

        $bydiff = \local_nexportfolio\local\difficulty::to_emh($rawdiff);

        return [
            'platform' => 'geeksforgeeks',
            'username' => $username,
            'displayName' => $displayname,
            'totalSolved' => $solved,
            'rating' => $score,
            'score' => $score,
            'rank' => $rank,
            'contests' => 0,
            'problemsByDifficulty' => $bydiff,
            'problemsByDifficultyRaw' => $rawdiff,
            'activityHeatmap' => $heatmap,
            'stats' => [
                'totalActiveDays' => self::count_active_days($heatmap, null),
                'activeDaysYear' => self::count_active_days($heatmap, (int) date('Y')),
                'streak' => $streak,
            ],
        ];
    }

    /**
     * Fetch GFG year-wise submission calendars and merge into a heatmap.
     *
     * @param string $username
     * @param array $years Map of year => true from solved list (may be empty)
     * @param array $headers
     * @return array
     */
    private static function fetch_yearwise_heatmap(string $username, array $years, array $headers): array {
        $yearlist = array_map('intval', array_keys($years));
        $cy = (int) date('Y');
        if (!$yearlist) {
            // Scan a recent window when we lack solve dates.
            $yearlist = range(max(2015, $cy - 8), $cy);
        } else {
            $yearlist[] = $cy;
            $yearlist = array_values(array_unique($yearlist));
            sort($yearlist);
        }

        $map = [];
        foreach ($yearlist as $year) {
            $payload = [
                'handle' => $username,
                'requestType' => 'getYearwiseUserSubmissions',
                'year' => (string) $year,
                'month' => '',
            ];
            $res = http::post_body_json(self::PRACTICE_SUBMISSIONS, $payload, $headers, 20);
            if (!is_array($res) || ($res['status'] ?? '') !== 'success' || !is_array($res['result'] ?? null)) {
                continue;
            }
            foreach ($res['result'] as $date => $count) {
                $date = (string) $date;
                $n = (int) $count;
                if ($n <= 0 || !preg_match('/^20\d{2}-\d{2}-\d{2}$/', $date)) {
                    continue;
                }
                $map[$date] = ($map[$date] ?? 0) + $n;
            }
        }

        return self::map_to_heatmap($map);
    }

    /**
     * Build a coarse heatmap from unique solved problem timestamps.
     *
     * @param array|null $subs
     * @return array
     */
    private static function heatmap_from_submissions(?array $subs): array {
        if (!is_array($subs) || !is_array($subs['result'] ?? null)) {
            return [];
        }
        $map = [];
        foreach ($subs['result'] as $problems) {
            if (!is_array($problems)) {
                continue;
            }
            foreach ($problems as $problem) {
                if (!is_array($problem)) {
                    continue;
                }
                $date = substr((string) ($problem['user_subtime'] ?? ''), 0, 10);
                if (!preg_match('/^20\d{2}-\d{2}-\d{2}$/', $date)) {
                    continue;
                }
                $map[$date] = ($map[$date] ?? 0) + 1;
            }
        }
        return self::map_to_heatmap($map);
    }

    /**
     * @param array $map date => count
     * @return array
     */
    private static function map_to_heatmap(array $map): array {
        $heatmap = [];
        foreach ($map as $date => $count) {
            if ((int) $count > 0) {
                $heatmap[] = ['date' => (string) $date, 'count' => (int) $count];
            }
        }
        usort($heatmap, static function ($a, $b) {
            return strcmp($a['date'], $b['date']);
        });
        return $heatmap;
    }

    /**
     * Count heatmap days with activity, optionally limited to a calendar year.
     *
     * @param array $heatmap
     * @param int|null $year
     * @return int
     */
    private static function count_active_days(array $heatmap, ?int $year): int {
        $n = 0;
        foreach ($heatmap as $row) {
            if ((int) ($row['count'] ?? 0) <= 0) {
                continue;
            }
            $date = (string) ($row['date'] ?? '');
            if ($year !== null) {
                if (strlen($date) < 4 || (int) substr($date, 0, 4) !== $year) {
                    continue;
                }
            }
            $n++;
        }
        return $n;
    }

    /**
     * Extract GFG school/basic/easy/medium/hard counts from profile HTML.
     *
     * @param string $html
     * @return array
     */
    private static function extract_difficulty(string $html): array {
        $raw = [];
        // Navbar / text: SCHOOL (12), BASIC (5), …
        if (preg_match_all('/\b(SCHOOL|BASIC|EASY|MEDIUM|HARD)\s*\(\s*(\d+)\s*\)/i', $html, $mm, PREG_SET_ORDER)) {
            foreach ($mm as $row) {
                $key = strtolower($row[1]);
                $raw[$key] = max((int) ($raw[$key] ?? 0), (int) $row[2]);
            }
        }
        // Embedded JSON keys.
        foreach (['school', 'basic', 'easy', 'medium', 'hard'] as $key) {
            if (preg_match('/"' . $key . '"\s*:\s*(\d+)/i', $html, $m)) {
                $raw[$key] = max((int) ($raw[$key] ?? 0), (int) $m[1]);
            }
        }
        return $raw;
    }

    /**
     * @param string $html
     * @return array|null
     */
    private static function extract_user_info(string $html): ?array {
        $unescaped = str_replace(['\\"', '\\/', '\\u003c', '\\u003e'], ['"', '/', '<', '>'], $html);
        $pos = strpos($unescaped, '"total_problems_solved"');
        if ($pos === false) {
            $pos = strpos($unescaped, '"monthly_score"');
        }
        if ($pos === false) {
            return null;
        }

        // Walk left to opening brace of the object.
        $start = null;
        $depth = 0;
        for ($i = $pos; $i >= 0; $i--) {
            $ch = $unescaped[$i];
            if ($ch === '}') {
                $depth++;
            } else if ($ch === '{') {
                if ($depth === 0) {
                    $start = $i;
                    break;
                }
                $depth--;
            }
        }
        if ($start === null) {
            return null;
        }

        $depth = 0;
        $end = null;
        $len = strlen($unescaped);
        $max = min($len, $start + 8000);
        for ($i = $start; $i < $max; $i++) {
            $ch = $unescaped[$i];
            if ($ch === '{') {
                $depth++;
            } else if ($ch === '}') {
                $depth--;
                if ($depth === 0) {
                    $end = $i + 1;
                    break;
                }
            }
        }
        if ($end === null) {
            return null;
        }

        $data = json_decode(substr($unescaped, $start, $end - $start), true);
        return is_array($data) ? $data : null;
    }

    /**
     * @param string $html
     * @return array
     */
    private static function extract_heatmap(string $html): array {
        $heatmap = [];
        // Date→count maps sometimes appear in embedded activity payloads.
        if (preg_match_all('/"(20\d{2}-\d{2}-\d{2})"\s*:\s*(\d{1,4})/', $html, $mm, PREG_SET_ORDER)) {
            $map = [];
            foreach ($mm as $row) {
                $count = (int) $row[2];
                // Ignore huge year-like false positives.
                if ($count > 500) {
                    continue;
                }
                $map[$row[1]] = ($map[$row[1]] ?? 0) + $count;
            }
            $heatmap = self::map_to_heatmap($map);
            // Keep last ~400 days worth if oversized.
            if (count($heatmap) > 400) {
                $heatmap = array_slice($heatmap, -400);
            }
        }
        return $heatmap;
    }
}
