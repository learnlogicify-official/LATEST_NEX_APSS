<?php
// This file is part of Moodle - http://moodle.org/
/**
 * Plagiarism scanning and AI-likelihood heuristics for contest submissions.
 *
 * @package   local_nexcontest
 * @copyright 2026 NexAcademy
 * @license   http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

namespace local_nexcontest\local;

defined('MOODLE_INTERNAL') || die();

/**
 * Pairwise code similarity + lightweight AI heuristics (no external API).
 */
class plagiarism {

    public const STATUS_OPEN = 'open';
    public const STATUS_CONFIRMED = 'confirmed';
    public const STATUS_DISMISSED = 'dismissed';

    /** Default minimum similarity (%) to store a match. */
    public const DEFAULT_THRESHOLD = 70.0;

    /**
     * Scan all ACCEPTED (non-voided) submissions in a contest for pairwise similarity.
     * Replaces open matches; confirmed/dismissed pairs are preserved and refreshed scores updated.
     *
     * @param int $contestid
     * @param float $threshold
     * @param int|null $problemid Limit to one problem when set
     * @return array{compared:int,matches:int,threshold:float}
     */
    public static function scan_contest(int $contestid, float $threshold = self::DEFAULT_THRESHOLD, ?int $problemid = null): array {
        global $DB;

        manager::require_contest($contestid);
        $threshold = max(1.0, min(100.0, $threshold));

        $params = ['c' => $contestid];
        $probsql = '';
        if ($problemid) {
            $probsql = ' AND problemid = :p';
            $params['p'] = $problemid;
        }

        $subs = $DB->get_records_sql(
            "SELECT id, contestid, userid, problemid, language, code, status, voided, aiscore, aiflags
               FROM {local_nexcontest_submission}
              WHERE contestid = :c
                AND status = 'ACCEPTED'
                AND (voided IS NULL OR voided = 0)
                {$probsql}
           ORDER BY problemid ASC, id ASC",
            $params
        );

        // Refresh AI heuristics while scanning.
        foreach ($subs as $sub) {
            $ai = self::ai_likelihood((string) $sub->code, (string) $sub->language);
            if ((float) ($sub->aiscore ?? 0) !== (float) $ai['score']
                || (string) ($sub->aiflags ?? '') !== json_encode($ai['flags'])) {
                $DB->update_record('local_nexcontest_submission', (object) [
                    'id' => (int) $sub->id,
                    'aiscore' => $ai['score'],
                    'aiflags' => json_encode($ai['flags']),
                ]);
                $sub->aiscore = $ai['score'];
                $sub->aiflags = json_encode($ai['flags']);
            }
        }

        $byproblem = [];
        foreach ($subs as $sub) {
            $byproblem[(int) $sub->problemid][] = $sub;
        }

        $now = time();
        $compared = 0;
        $matchcount = 0;
        $seenpairs = [];

        foreach ($byproblem as $pid => $group) {
            $n = count($group);
            for ($i = 0; $i < $n; $i++) {
                for ($j = $i + 1; $j < $n; $j++) {
                    $a = $group[$i];
                    $b = $group[$j];
                    if ((int) $a->userid === (int) $b->userid) {
                        continue;
                    }
                    $compared++;
                    $sim = self::similarity((string) $a->code, (string) $b->code);
                    if ($sim < $threshold) {
                        continue;
                    }

                    // Canonical pair order by submission id.
                    $sida = (int) $a->id;
                    $sidb = (int) $b->id;
                    $uida = (int) $a->userid;
                    $uidb = (int) $b->userid;
                    if ($sida > $sidb) {
                        [$sida, $sidb] = [$sidb, $sida];
                        [$uida, $uidb] = [$uidb, $uida];
                    }

                    $existing = $DB->get_record('local_nexcontest_plagmatch', [
                        'contestid' => $contestid,
                        'submissionida' => $sida,
                        'submissionidb' => $sidb,
                    ]);

                    if ($existing) {
                        $DB->update_record('local_nexcontest_plagmatch', (object) [
                            'id' => (int) $existing->id,
                            'similarity' => round($sim, 2),
                            'algorithm' => 'token_jaccard',
                            // Keep review status if already reviewed.
                        ]);
                        $seenpairs[(int) $existing->id] = true;
                    } else {
                        $id = $DB->insert_record('local_nexcontest_plagmatch', (object) [
                            'contestid' => $contestid,
                            'problemid' => (int) $pid,
                            'submissionida' => $sida,
                            'submissionidb' => $sidb,
                            'userida' => $uida,
                            'useridb' => $uidb,
                            'similarity' => round($sim, 2),
                            'algorithm' => 'token_jaccard',
                            'status' => self::STATUS_OPEN,
                            'reviewedby' => 0,
                            'reviewedat' => 0,
                            'timecreated' => $now,
                        ]);
                        $seenpairs[(int) $id] = true;
                    }
                    $matchcount++;
                }
            }
        }

        // Drop stale *open* matches no longer above threshold (or problem filtered).
        $opens = $DB->get_records('local_nexcontest_plagmatch', [
            'contestid' => $contestid,
            'status' => self::STATUS_OPEN,
        ]);
        foreach ($opens as $row) {
            if ($problemid && (int) $row->problemid !== $problemid) {
                continue;
            }
            if (empty($seenpairs[(int) $row->id])) {
                $DB->delete_records('local_nexcontest_plagmatch', ['id' => (int) $row->id]);
            }
        }

        return [
            'compared' => $compared,
            'matches' => $matchcount,
            'threshold' => $threshold,
        ];
    }

    /**
     * Similarity percentage 0–100 using token Jaccard + 3-gram overlap boost.
     *
     * @param string $codea
     * @param string $codeb
     * @return float
     */
    public static function similarity(string $codea, string $codeb): float {
        $ta = self::tokenize($codea);
        $tb = self::tokenize($codeb);
        if (!$ta || !$tb) {
            return 0.0;
        }

        $seta = array_unique($ta);
        $setb = array_unique($tb);
        $inter = count(array_intersect($seta, $setb));
        $union = count(array_unique(array_merge($seta, $setb)));
        $jaccard = $union > 0 ? ($inter / $union) : 0.0;

        $ga = self::ngrams($ta, 3);
        $gb = self::ngrams($tb, 3);
        $ginter = 0;
        $gunion = count($ga) + count($gb);
        if ($ga && $gb) {
            $counts = array_count_values($ga);
            foreach ($gb as $g) {
                if (!empty($counts[$g])) {
                    $ginter++;
                    $counts[$g]--;
                }
            }
            $gunion = count($ga) + count($gb) - $ginter;
        }
        $ngram = $gunion > 0 ? ($ginter / $gunion) : 0.0;

        // Prefer structural overlap; boost when n-grams also align.
        $score = (0.55 * $jaccard) + (0.45 * $ngram);

        // Near-identical normalized strings.
        if (self::normalize($codea) === self::normalize($codeb) && self::normalize($codea) !== '') {
            $score = max($score, 0.99);
        }

        return round(min(100.0, max(0.0, $score * 100.0)), 2);
    }

    /**
     * Heuristic AI-likelihood score (0–100) and flag keys.
     * Not a definitive detector — surface as a review signal only.
     *
     * @param string $code
     * @param string $language
     * @return array{score:float,flags:string[]}
     */
    public static function ai_likelihood(string $code, string $language = ''): array {
        $flags = [];
        $score = 0.0;
        $raw = $code;
        $lines = preg_split("/\r\n|\n|\r/", $raw) ?: [];
        $nonempty = array_values(array_filter($lines, static function ($l) {
            return trim($l) !== '';
        }));
        $n = max(1, count($nonempty));

        // Comment density.
        $commentlines = 0;
        foreach ($nonempty as $line) {
            $t = ltrim($line);
            if (preg_match('/^(\/\/|#|\/\*|\*|""")/', $t)) {
                $commentlines++;
            }
        }
        $commentratio = $commentlines / $n;
        if ($commentratio >= 0.28) {
            $flags[] = 'high_comment_density';
            $score += 18;
        } else if ($commentratio >= 0.18) {
            $flags[] = 'elevated_comments';
            $score += 10;
        }

        // Explanatory / tutorial-style comments.
        $explain = 0;
        if (preg_match_all(
            '/\b(this (function|method|code|approach)|here we|we (first|then|need to)|step \d+|initialize|ensure that|efficient(?:ly)?|optimal(?:ly)?|time complexity|space complexity|O\([nN^0-9+\s*]+\)|chatgpt|generated by|as an ai)\b/i',
            $raw,
            $m
        )) {
            $explain = count($m[0]);
        }
        if ($explain >= 3) {
            $flags[] = 'tutorial_comments';
            $score += 22;
        } else if ($explain >= 1) {
            $flags[] = 'explanatory_comments';
            $score += 10;
        }

        // Overly verbose identifiers (snake/camel words ≥ 4 parts or long names).
        if (preg_match_all('/\b[A-Za-z_][A-Za-z0-9_]{12,}\b/', $raw, $idents)) {
            $long = 0;
            foreach (array_unique($idents[0]) as $id) {
                $parts = preg_split('/(?=[A-Z])|_/', $id) ?: [];
                $parts = array_values(array_filter($parts, static function ($p) {
                    return $p !== '';
                }));
                if (count($parts) >= 4 || strlen($id) >= 28) {
                    $long++;
                }
            }
            if ($long >= 4) {
                $flags[] = 'verbose_identifiers';
                $score += 14;
            } else if ($long >= 2) {
                $flags[] = 'descriptive_identifiers';
                $score += 7;
            }
        }

        // Very uniform formatting + few short idioms (contest code often shorter).
        $avgLen = 0;
        foreach ($nonempty as $line) {
            $avgLen += strlen(rtrim($line));
        }
        $avgLen = $avgLen / $n;
        if ($n >= 40 && $avgLen >= 42 && $commentratio >= 0.15) {
            $flags[] = 'polished_long_solution';
            $score += 12;
        }

        // Generic boilerplate markers common in LLM dumps.
        if (preg_match('/\b(main\s*\(\s*String\s*\[\]\s*args\s*\)|if\s+__name__\s*==\s*[\'"]__main__[\'"])\b/i', $raw)
            && preg_match('/\b(read the input|parse the|print the result|handle edge cases)\b/i', $raw)) {
            $flags[] = 'boilerplate_narrative';
            $score += 15;
        }

        // Low unique token diversity relative to length (templated feel).
        $tokens = self::tokenize($raw);
        $uniq = count(array_unique($tokens));
        $tokn = max(1, count($tokens));
        if ($tokn >= 80 && ($uniq / $tokn) < 0.28) {
            $flags[] = 'low_token_diversity';
            $score += 10;
        }

        $score = min(100.0, round($score, 2));
        return ['score' => $score, 'flags' => array_values(array_unique($flags))];
    }

    /**
     * List matches for manage UI.
     *
     * @param int $contestid
     * @param string $statusfilter open|confirmed|dismissed|all
     * @param int $limit
     * @param int $offset
     * @return array
     */
    public static function list_matches(
        int $contestid,
        string $statusfilter = 'open',
        int $limit = 50,
        int $offset = 0
    ): array {
        global $DB;

        manager::require_contest($contestid);
        $params = ['c' => $contestid];
        $wherestatus = '';
        if ($statusfilter !== 'all' && $statusfilter !== '') {
            $wherestatus = ' AND m.status = :st';
            $params['st'] = $statusfilter;
        }

        $total = (int) $DB->count_records_sql(
            "SELECT COUNT(1) FROM {local_nexcontest_plagmatch} m WHERE m.contestid = :c {$wherestatus}",
            $params
        );

        $rows = $DB->get_records_sql(
            "SELECT m.*,
                    ua.firstname AS afirst, ua.lastname AS alast, ua.username AS auser,
                    ub.firstname AS bfirst, ub.lastname AS blast, ub.username AS buser,
                    cp.codeletter
               FROM {local_nexcontest_plagmatch} m
               JOIN {user} ua ON ua.id = m.userida
               JOIN {user} ub ON ub.id = m.useridb
          LEFT JOIN {local_nexcontest_problem} cp
                 ON cp.contestid = m.contestid AND cp.problemid = m.problemid
              WHERE m.contestid = :c {$wherestatus}
           ORDER BY m.similarity DESC, m.id DESC",
            $params,
            $offset,
            $limit
        );

        $letters = $DB->get_records_menu(
            'local_nexcontest_problem',
            ['contestid' => $contestid],
            '',
            'problemid, codeletter'
        );

        $out = [];
        foreach ($rows as $row) {
            $suba = $DB->get_record('local_nexcontest_submission', ['id' => (int) $row->submissionida],
                'id, userid, language, status, voided, aiscore, aiflags, timecreated');
            $subb = $DB->get_record('local_nexcontest_submission', ['id' => (int) $row->submissionidb],
                'id, userid, language, status, voided, aiscore, aiflags, timecreated');

            $out[] = [
                'id' => (int) $row->id,
                'problemid' => (int) $row->problemid,
                'codeletter' => (string) ($row->codeletter ?? ($letters[(int) $row->problemid] ?? '')),
                'similarity' => (float) $row->similarity,
                'status' => (string) $row->status,
                'algorithm' => (string) $row->algorithm,
                'submissionida' => (int) $row->submissionida,
                'submissionidb' => (int) $row->submissionidb,
                'userida' => (int) $row->userida,
                'useridb' => (int) $row->useridb,
                'displaynamea' => fullname((object) [
                    'firstname' => $row->afirst,
                    'lastname' => $row->alast,
                ]),
                'displaynameb' => fullname((object) [
                    'firstname' => $row->bfirst,
                    'lastname' => $row->blast,
                ]),
                'usernamea' => (string) $row->auser,
                'usernameb' => (string) $row->buser,
                'voideda' => !empty($suba->voided),
                'voidedb' => !empty($subb->voided),
                'aiscorea' => (float) ($suba->aiscore ?? 0),
                'aiscoreb' => (float) ($subb->aiscore ?? 0),
                'languagea' => (string) ($suba->language ?? ''),
                'languageb' => (string) ($subb->language ?? ''),
                'timecreated' => (int) $row->timecreated,
            ];
        }

        return [
            'contestid' => $contestid,
            'total' => $total,
            'offset' => $offset,
            'limit' => $limit,
            'statusfilter' => $statusfilter,
            'matches' => $out,
        ];
    }

    /**
     * Full pair payload for side-by-side review.
     *
     * @param int $matchid
     * @return array
     */
    public static function get_match_detail(int $matchid): array {
        global $DB;

        $match = $DB->get_record('local_nexcontest_plagmatch', ['id' => $matchid]);
        if (!$match) {
            throw new \moodle_exception('plagmatchnotfound', 'local_nexcontest');
        }
        manager::require_contest((int) $match->contestid);

        $suba = $DB->get_record('local_nexcontest_submission', ['id' => (int) $match->submissionida], '*', MUST_EXIST);
        $subb = $DB->get_record('local_nexcontest_submission', ['id' => (int) $match->submissionidb], '*', MUST_EXIST);
        $ua = $DB->get_record('user', ['id' => (int) $match->userida], 'id, firstname, lastname, username', MUST_EXIST);
        $ub = $DB->get_record('user', ['id' => (int) $match->useridb], 'id, firstname, lastname, username', MUST_EXIST);
        $letter = $DB->get_field(
            'local_nexcontest_problem',
            'codeletter',
            ['contestid' => (int) $match->contestid, 'problemid' => (int) $match->problemid]
        );

        $enta = $DB->get_record('local_nexcontest_entrant', [
            'contestid' => (int) $match->contestid,
            'userid' => (int) $match->userida,
        ]);
        $entb = $DB->get_record('local_nexcontest_entrant', [
            'contestid' => (int) $match->contestid,
            'userid' => (int) $match->useridb,
        ]);

        return [
            'id' => (int) $match->id,
            'contestid' => (int) $match->contestid,
            'problemid' => (int) $match->problemid,
            'codeletter' => (string) ($letter ?: ''),
            'similarity' => (float) $match->similarity,
            'status' => (string) $match->status,
            'algorithm' => (string) $match->algorithm,
            'sidea' => self::side_payload($suba, $ua, $enta),
            'sideb' => self::side_payload($subb, $ub, $entb),
        ];
    }

    /**
     * @param \stdClass $sub
     * @param \stdClass $user
     * @param \stdClass|false $ent
     * @return array
     */
    protected static function side_payload(\stdClass $sub, \stdClass $user, $ent): array {
        $flags = [];
        if (!empty($sub->aiflags)) {
            $decoded = json_decode((string) $sub->aiflags, true);
            if (is_array($decoded)) {
                $flags = $decoded;
            }
        }
        return [
            'submissionid' => (int) $sub->id,
            'userid' => (int) $sub->userid,
            'displayname' => fullname($user),
            'username' => (string) $user->username,
            'language' => (string) $sub->language,
            'code' => (string) $sub->code,
            'status' => (string) $sub->status,
            'voided' => !empty($sub->voided),
            'voidreason' => (string) ($sub->voidreason ?? ''),
            'aiscore' => (float) ($sub->aiscore ?? 0),
            'aiflags' => $flags,
            'timecreated' => (int) $sub->timecreated,
            'entrantstatus' => $ent ? (string) $ent->status : '',
            'disqualified' => $ent && ($ent->status === moderation::STATUS_DQ),
        ];
    }

    /**
     * Strip comments / normalize whitespace for comparison.
     *
     * @param string $code
     * @return string
     */
    public static function normalize(string $code): string {
        $s = str_replace("\r\n", "\n", $code);
        // Block comments.
        $s = preg_replace('#/\*.*?\*/#s', ' ', $s) ?? $s;
        // Line comments // and # (not inside strings — best-effort).
        $s = preg_replace('#//.*?$#m', ' ', $s) ?? $s;
        $s = preg_replace('/#.*?$/m', ' ', $s) ?? $s;
        // Strings → placeholder to reduce literal noise.
        $s = preg_replace('/"(?:\\\\.|[^"\\\\])*"|\'(?:\\\\.|[^\'\\\\])*\'/', ' "STR" ', $s) ?? $s;
        $s = strtolower($s);
        $s = preg_replace('/\s+/', ' ', $s) ?? $s;
        return trim($s);
    }

    /**
     * @param string $code
     * @return string[]
     */
    protected static function tokenize(string $code): array {
        $norm = self::normalize($code);
        if ($norm === '') {
            return [];
        }
        // Keep operators as tokens so structure matters.
        if (!preg_match_all('/[a-z_][a-z0-9_]*|[0-9]+|[{}()\[\];,.<>=!+\-*\/&|%]+/', $norm, $m)) {
            return [];
        }
        $tokens = $m[0];
        // Map user identifiers to ID placeholders while keeping keywords/ops (language-agnostic-ish).
        $keywords = self::common_keywords();
        $map = [];
        $next = 1;
        $out = [];
        foreach ($tokens as $t) {
            if (isset($keywords[$t]) || preg_match('/^[0-9]+$/', $t) || preg_match('/^[{}()\[\];,.<>=!+\-*\/&|%]+$/', $t)) {
                $out[] = $t;
                continue;
            }
            if ($t === '"str"') {
                $out[] = 'STR';
                continue;
            }
            if (!isset($map[$t])) {
                $map[$t] = 'ID' . $next++;
            }
            $out[] = $map[$t];
        }
        return $out;
    }

    /**
     * @param string[] $tokens
     * @param int $n
     * @return string[]
     */
    protected static function ngrams(array $tokens, int $n): array {
        $out = [];
        $c = count($tokens);
        if ($c < $n) {
            return $out;
        }
        for ($i = 0; $i <= $c - $n; $i++) {
            $out[] = implode(' ', array_slice($tokens, $i, $n));
        }
        return $out;
    }

    /**
     * @return array<string,bool>
     */
    protected static function common_keywords(): array {
        static $kw = null;
        if ($kw !== null) {
            return $kw;
        }
        $list = [
            'if', 'else', 'elif', 'for', 'while', 'do', 'switch', 'case', 'break', 'continue', 'return',
            'class', 'struct', 'public', 'private', 'protected', 'static', 'void', 'int', 'long', 'float',
            'double', 'char', 'bool', 'boolean', 'string', 'true', 'false', 'null', 'none', 'def', 'fn',
            'function', 'var', 'let', 'const', 'new', 'this', 'self', 'import', 'from', 'include', 'using',
            'namespace', 'package', 'try', 'catch', 'finally', 'throw', 'throws', 'printf', 'println',
            'print', 'cout', 'cin', 'scanf', 'input', 'len', 'length', 'size', 'push', 'pop', 'map',
            'vector', 'array', 'list', 'dict', 'set', 'hashmap', 'unordered_map', 'main', 'in', 'of',
            'and', 'or', 'not', 'elif', 'pass', 'with', 'as', 'lambda', 'yield', 'async', 'await',
        ];
        $kw = [];
        foreach ($list as $w) {
            $kw[$w] = true;
        }
        return $kw;
    }
}
