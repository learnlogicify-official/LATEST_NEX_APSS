<?php
// This file is part of Moodle - http://moodle.org/
/**
 * Resume document schema, normalisation and persistence.
 *
 * Design rules (do not break these — every past "save does not stick" bug came
 * from violating one of them):
 *
 *  1. The stored JSON document is the single source of truth. Whatever the client
 *     sends on save is what gets stored — no merging with platform data.
 *  2. normalize() always returns every key with a fixed type. A false boolean is
 *     never dropped, so `!empty()` in the renderer and the editor checkbox always
 *     agree.
 *  3. Platform (NexPortfolio) data is only pulled into the document when a user
 *     has no saved document at all, when the user explicitly clicks Refresh, or
 *     when the user picks something from a NexPortfolio picker in the editor.
 *
 * @package    local_nexresume
 * @copyright  2026 Nex Academy
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

namespace local_nexresume\local;

defined('MOODLE_INTERNAL') || die();

/**
 * CRUD + schema for local_nexresume_doc.
 */
class document {

    /** @var string[] Contact field keys, in editor order. */
    public const CONTACT_FIELDS = ['fullname', 'email', 'phone', 'location', 'linkedin', 'github', 'portfolio'];

    /** @var string[] Education row keys. */
    public const EDUCATION_FIELDS = ['school', 'degree', 'dates', 'gpa', 'coursework'];

    /** @var string[] Skill group keys. */
    public const SKILL_GROUPS = ['languages', 'frameworks', 'tools', 'fundamentals'];

    /** @var array<string, bool> Section keys mapped to their default include state. */
    public const SECTION_DEFAULTS = [
        'objective' => false,
        'education' => true,
        'projects' => true,
        'skills' => true,
        'certifications' => false,
        'competitive' => true,
        'achievements' => false,
        'volunteering' => false,
    ];

    /**
     * Load the document to show in the builder.
     *
     * @param int $userid
     * @return array
     */
    public static function load(int $userid): array {
        $saved = self::read($userid);
        if ($saved === null) {
            // First visit: build from platform data and persist so later loads are stable.
            return self::save($userid, aggregator::collect($userid));
        }

        $doc = self::normalize($saved);
        if (empty($doc['meta']['projectpicker'])) {
            $doc['projects'] = self::drop_untouched_catalogue_rows($userid, $doc['projects']);
        }
        $doc['sources'] = aggregator::sources_for($userid);
        $doc['meta']['completeness'] = self::completeness($doc);

        return $doc;
    }

    /**
     * Persist exactly what the client sent.
     *
     * @param int $userid
     * @param array $payload
     * @return array The stored document.
     */
    public static function save(int $userid, array $payload): array {
        global $DB;

        $doc = self::normalize($payload);
        $doc['sources'] = aggregator::sources_for($userid);
        $doc['meta']['completeness'] = self::completeness($doc);
        $doc['meta']['saved'] = true;
        // Projects are now hand-picked, so never prune this document again.
        $doc['meta']['projectpicker'] = 1;

        // README-derived bullets can carry broken UTF-8; never let that fail a save.
        $json = json_encode($doc, JSON_UNESCAPED_UNICODE | JSON_INVALID_UTF8_SUBSTITUTE);
        if ($json === false) {
            throw new \invalid_parameter_exception('Could not encode resume JSON');
        }

        $now = time();
        $record = $DB->get_record('local_nexresume_doc', ['userid' => $userid], 'id');
        if ($record) {
            $DB->update_record('local_nexresume_doc', (object) [
                'id' => $record->id,
                'contentjson' => $json,
                'timemodified' => $now,
            ]);
        } else {
            $DB->insert_record('local_nexresume_doc', (object) [
                'userid' => $userid,
                'contentjson' => $json,
                'timecreated' => $now,
                'timemodified' => $now,
            ]);
        }

        return $doc;
    }

    /**
     * Explicit "Refresh from platform": re-pull platform-owned slices, keep the
     * student's own writing, include flags, template and section choices.
     *
     * @param int $userid
     * @return array
     */
    public static function refresh(int $userid): array {
        $saved = self::read($userid);
        if ($saved === null) {
            return self::save($userid, aggregator::collect($userid));
        }

        $doc = self::normalize($saved);
        if (empty($doc['meta']['projectpicker'])) {
            $doc['projects'] = self::drop_untouched_catalogue_rows($userid, $doc['projects']);
        }
        $fresh = self::normalize(aggregator::collect($userid));

        // Contact: fill blanks only (never overwrite something the student typed).
        foreach (self::CONTACT_FIELDS as $key) {
            if (trim($doc['contact'][$key]) === '') {
                $doc['contact'][$key] = $fresh['contact'][$key];
            }
        }

        // Skills: refill only the groups the student left empty.
        foreach (self::SKILL_GROUPS as $key) {
            if (trim($doc['skills'][$key]) === '') {
                $doc['skills'][$key] = $fresh['skills'][$key];
            }
        }

        $doc['platforms'] = self::refresh_platform_lines($doc['platforms'], aggregator::competitive_entries($userid));

        // Education: only replace a completely blank single row.
        if (count($doc['education']) === 1 && !self::education_row_has_content($doc['education'][0])) {
            $doc['education'] = $fresh['education'];
        }

        // Projects are hand-picked: only fill blanks on the ones already chosen,
        // and seed the default picks when the student has none at all.
        if (!$doc['projects']) {
            $doc['projects'] = $fresh['projects'];
        } else {
            $catalogue = [];
            foreach (aggregator::project_catalogue($userid) as $entry) {
                $catalogue[$entry['id']] = $entry;
            }
            foreach ($doc['projects'] as $i => $project) {
                $entry = $catalogue[$project['id']] ?? null;
                if (!$entry) {
                    continue;
                }
                foreach (['name', 'url', 'stack', 'date'] as $key) {
                    if ($project[$key] === '') {
                        $doc['projects'][$i][$key] = (string) $entry[$key];
                    }
                }
                if (!$project['bullets']) {
                    $doc['projects'][$i]['bullets'] = $entry['bullets'];
                }
            }
        }

        return self::save($userid, $doc);
    }

    /**
     * Update each platform's line in place; append platforms not on the resume
     * only when the student has no competitive lines yet.
     *
     * Lines are matched by their "Label:" prefix, so hand-written lines and
     * lines for platforms the student removed are left alone.
     *
     * @param string[] $current
     * @param array $entries aggregator::competitive_entries()
     * @return string[]
     */
    private static function refresh_platform_lines(array $current, array $entries): array {
        $fresh = [];
        $total = 0;
        foreach ($entries as $entry) {
            if ($entry['line'] !== '') {
                $fresh[$entry['label']] = $entry['line'];
                $total += (int) $entry['solved'];
            }
        }
        if (!$fresh) {
            return $current;
        }
        if (!$current) {
            $lines = array_values($fresh);
            if ($total > 0 && count($lines) > 1) {
                $lines[] = 'Solved ' . $total . '+ total algorithmic problems across platforms.';
            }
            return $lines;
        }

        foreach ($current as $i => $line) {
            foreach ($fresh as $label => $replacement) {
                if (stripos($line, $label . ':') === 0) {
                    $current[$i] = $replacement;
                    break;
                }
            }
        }
        return $current;
    }

    /**
     * Coerce any payload into the canonical schema.
     *
     * Every key is always present with a fixed type, so the editor and the
     * renderer can never disagree about whether a section is on.
     *
     * @param array $raw
     * @return array
     */
    public static function normalize(array $raw): array {
        $out = [];

        $out['template'] = templates::normalize((string) self::scalar($raw['template'] ?? ''));

        $out['contact'] = [];
        $contact = is_array($raw['contact'] ?? null) ? $raw['contact'] : [];
        foreach (self::CONTACT_FIELDS as $key) {
            $out['contact'][$key] = trim((string) self::scalar($contact[$key] ?? ''));
        }

        $out['objective'] = trim((string) self::scalar($raw['objective'] ?? ''));

        $out['education'] = self::normalize_education($raw['education'] ?? []);

        $out['skills'] = [];
        $skills = is_array($raw['skills'] ?? null) ? $raw['skills'] : [];
        foreach (self::SKILL_GROUPS as $key) {
            $out['skills'][$key] = self::clean_comma_list((string) self::scalar($skills[$key] ?? ''));
        }

        $out['projects'] = self::normalize_projects($raw['projects'] ?? []);
        $out['platforms'] = self::normalize_lines($raw['platforms'] ?? []);
        $out['achievements'] = self::normalize_lines($raw['achievements'] ?? []);
        $out['volunteering'] = self::normalize_lines($raw['volunteering'] ?? []);
        $out['certifications'] = self::normalize_certifications($raw['certifications'] ?? []);

        $out['sections'] = [];
        $sections = is_array($raw['sections'] ?? null) ? $raw['sections'] : [];
        foreach (self::SECTION_DEFAULTS as $key => $default) {
            $out['sections'][$key] = array_key_exists($key, $sections)
                ? self::to_bool($sections[$key])
                : $default;
        }

        $out['sources'] = is_array($raw['sources'] ?? null) ? $raw['sources'] : [];
        $out['meta'] = is_array($raw['meta'] ?? null) ? $raw['meta'] : [];

        return $out;
    }

    /**
     * Education is always a list of rows with all keys present.
     *
     * @param mixed $value
     * @return array
     */
    public static function normalize_education($value): array {
        if (!is_array($value)) {
            return [self::empty_education()];
        }

        // Legacy shape: a single associative row instead of a list.
        if (array_key_exists('school', $value) || array_key_exists('degree', $value)) {
            $value = [$value];
        }

        $out = [];
        foreach ($value as $row) {
            if (!is_array($row)) {
                continue;
            }
            $clean = [];
            foreach (self::EDUCATION_FIELDS as $key) {
                $clean[$key] = trim((string) self::scalar($row[$key] ?? ''));
            }
            $out[] = $clean;
        }

        return $out ?: [self::empty_education()];
    }

    /**
     * @return array
     */
    public static function empty_education(): array {
        return array_fill_keys(self::EDUCATION_FIELDS, '');
    }

    /**
     * Kept for callers outside this class (aggregator completeness).
     *
     * @param array $value
     * @return array
     */
    public static function education_as_list(array $value): array {
        return self::normalize_education($value);
    }

    /**
     * @param array $row
     * @return bool
     */
    public static function education_row_has_content(array $row): bool {
        foreach (self::EDUCATION_FIELDS as $key) {
            if (trim((string) ($row[$key] ?? '')) !== '') {
                return true;
            }
        }
        return false;
    }

    /**
     * Projects keep their order and edits; included is capped at MAX_RESUME_PROJECTS.
     *
     * @param mixed $value
     * @return array
     */
    private static function normalize_projects($value): array {
        if (!is_array($value)) {
            return [];
        }

        $out = [];
        $included = 0;
        foreach ($value as $row) {
            if (!is_array($row)) {
                continue;
            }
            $isincluded = self::to_bool($row['included'] ?? false);
            if ($isincluded) {
                $included++;
                if ($included > aggregator::MAX_RESUME_PROJECTS) {
                    $isincluded = false;
                }
            }
            $out[] = [
                'id' => (int) self::scalar($row['id'] ?? 0),
                'name' => trim((string) self::scalar($row['name'] ?? '')),
                'url' => trim((string) self::scalar($row['url'] ?? '')),
                'stack' => trim((string) self::scalar($row['stack'] ?? '')),
                'date' => trim((string) self::scalar($row['date'] ?? '')),
                'bullets' => self::normalize_lines($row['bullets'] ?? []),
                'included' => $isincluded,
            ];
        }
        return $out;
    }

    /**
     * @param mixed $value
     * @return array
     */
    private static function normalize_certifications($value): array {
        if (!is_array($value)) {
            return [];
        }
        $out = [];
        foreach ($value as $row) {
            if (is_string($row)) {
                $parts = array_map('trim', explode('|', $row));
                $row = ['name' => $parts[0] ?? '', 'link' => $parts[1] ?? '', 'year' => $parts[2] ?? ''];
            }
            if (!is_array($row)) {
                continue;
            }
            $name = trim((string) self::scalar($row['name'] ?? ''));
            if ($name === '') {
                continue;
            }
            $out[] = [
                'name' => $name,
                'link' => trim((string) self::scalar($row['link'] ?? '')),
                'year' => trim((string) self::scalar($row['year'] ?? '')),
            ];
        }
        return $out;
    }

    /**
     * A list of non-empty trimmed strings, reindexed so json_encode keeps an array.
     *
     * @param mixed $value
     * @return string[]
     */
    private static function normalize_lines($value): array {
        if (is_string($value)) {
            $value = preg_split('/\r\n|\r|\n/', $value) ?: [];
        }
        if (!is_array($value)) {
            return [];
        }
        $out = [];
        foreach ($value as $line) {
            $line = trim((string) self::scalar($line));
            if ($line !== '') {
                $out[] = $line;
            }
        }
        return $out;
    }

    /**
     * Drop empty and numeric-only tokens from a comma separated list.
     *
     * @param string $text
     * @return string
     */
    private static function clean_comma_list(string $text): string {
        $items = array_map('trim', explode(',', $text));
        $items = array_filter($items, static function (string $item): bool {
            return $item !== '' && !preg_match('/^\d+$/', $item);
        });
        return implode(', ', array_unique($items));
    }

    /**
     * One-time cleanup for documents from before the project picker existed.
     *
     * Those documents carried every NexPortfolio repository as an unticked row.
     * Drop the unticked rows the student never touched; they are still one click
     * away in the picker. Anything ticked, hand-written or edited is kept.
     *
     * @param int $userid
     * @param array $projects Normalized project rows.
     * @return array
     */
    private static function drop_untouched_catalogue_rows(int $userid, array $projects): array {
        $hasunticked = false;
        foreach ($projects as $project) {
            if (!$project['included'] && $project['id'] > 0) {
                $hasunticked = true;
                break;
            }
        }
        if (!$hasunticked) {
            return $projects;
        }

        $catalogue = [];
        foreach (aggregator::project_catalogue($userid) as $entry) {
            $catalogue[$entry['id']] = $entry;
        }

        $out = [];
        foreach ($projects as $project) {
            if (!$project['included'] && $project['id'] > 0) {
                $entry = $catalogue[$project['id']] ?? null;
                // Gone from NexPortfolio, or an auto-filled row with no edits.
                if (!$entry || self::matches_legacy_autofill($project, $entry)) {
                    continue;
                }
            }
            $out[] = $project;
        }
        return $out;
    }

    /**
     * Legacy rows used the repo's "owner/name" and README bullets; treat the row
     * as untouched when its URL and bullets still match the catalogue.
     *
     * @param array $project
     * @param array $entry
     * @return bool
     */
    private static function matches_legacy_autofill(array $project, array $entry): bool {
        if ($project['url'] !== (string) $entry['url']) {
            return false;
        }
        $bullets = array_values(array_map('trim', (array) $entry['bullets']));
        return $project['bullets'] === $bullets || !$project['bullets'];
    }

    /**
     * @param int $userid
     * @return array|null Null when there is no saved document.
     */
    private static function read(int $userid): ?array {
        global $DB;

        if (!$DB->get_manager()->table_exists('local_nexresume_doc')) {
            return null;
        }
        $row = $DB->get_record('local_nexresume_doc', ['userid' => $userid], 'contentjson');
        if (!$row || empty($row->contentjson)) {
            return null;
        }
        $data = json_decode($row->contentjson, true);
        return is_array($data) ? $data : null;
    }

    /**
     * @param array $doc
     * @return int
     */
    private static function completeness(array $doc): int {
        return aggregator::completeness(
            $doc['contact'] ?? [],
            $doc['education'] ?? [],
            $doc['skills'] ?? [],
            $doc['projects'] ?? [],
            $doc['platforms'] ?? []
        );
    }

    /**
     * Strict boolean coercion — JSON round-trips may deliver 0/1/"0"/"true".
     *
     * @param mixed $value
     * @return bool
     */
    private static function to_bool($value): bool {
        if (is_bool($value)) {
            return $value;
        }
        if (is_int($value) || is_float($value)) {
            return (int) $value === 1;
        }
        if (is_string($value)) {
            return in_array(strtolower(trim($value)), ['1', 'true', 'yes', 'on'], true);
        }
        return false;
    }

    /**
     * Guard against arrays/objects arriving where a scalar is expected.
     *
     * @param mixed $value
     * @return mixed
     */
    private static function scalar($value) {
        return (is_array($value) || is_object($value)) ? '' : $value;
    }
}
