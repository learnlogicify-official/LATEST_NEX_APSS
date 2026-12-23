<?php
// This file is part of Moodle - http://moodle.org/
/**
 * Akshaya College custom Course Activity Completion PDF.
 *
 * Landscape Letter layout matching their Placement Training Assessment Report:
 * college letterhead, yellow table headers, Grade(max), visits, time spent,
 * mark-band bar chart, and signature line.
 *
 * @package    local_nexreports
 * @copyright  2026 Nex Academy
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

namespace local_nexreports\local;

defined('MOODLE_INTERNAL') || die();

/**
 * Custom PDF writer for AKSHAYA COLLEGE OF ENGINEERING AND TECHNOLOGY only.
 */
class akshaya_activity_pdf {

    /** Institution name matched case-insensitively (substring OK). */
    public const INSTITUTION_NEEDLE = 'AKSHAYA COLLEGE OF ENGINEERING AND TECHNOLOGY';

    /** @var string[] Mark band labels (absolute marks, not %). */
    private const BANDS = [
        'Less than 10',
        'Between 10 to 20',
        'Between 20 to 30',
        'Between 30 to 40',
        'Between 40 to 50',
        'Above 50',
    ];

    /**
     * Whether this export should use the Akshaya template.
     *
     * Accepts the full college name, shorter "Akshaya …" variants, and ACET.
     *
     * @param string $institution
     * @return bool
     */
    public static function matches_institution(string $institution): bool {
        $hay = \core_text::strtoupper(trim($institution));
        if ($hay === '') {
            return false;
        }
        // Strip punctuation / collapse spaces for resilient matching.
        $norm = preg_replace('/[^A-Z0-9]+/', ' ', $hay) ?? $hay;
        $norm = trim(preg_replace('/\s+/', ' ', $norm) ?? $norm);
        if ($norm === '') {
            return false;
        }
        if (\core_text::strpos($norm, 'AKSHAYA COLLEGE OF ENGINEERING AND TECHNOLOGY') !== false) {
            return true;
        }
        if (\core_text::strpos($norm, 'AKSHAYA') !== false) {
            return true;
        }
        // Email / short codes sometimes used as institution labels.
        if (\core_text::strpos($norm, 'ACETCBE') !== false || $norm === 'ACET') {
            return true;
        }
        return false;
    }

    /**
     * True when the export payload is for Akshaya (filter and/or row institutions).
     *
     * @param string $institution Filter value
     * @param array $data activity_completion payload
     * @return bool
     */
    public static function should_use_template(string $institution, array $data): bool {
        if (self::matches_institution($institution)) {
            return true;
        }
        $selected = (string) ($data['selectedinstitution'] ?? '');
        if (self::matches_institution($selected)) {
            return true;
        }
        // When college filter is empty, detect from learner rows (all matching → Akshaya).
        $rows = $data['rows'] ?? [];
        if (!$rows) {
            return false;
        }
        $matched = 0;
        $checked = 0;
        foreach ($rows as $row) {
            $inst = trim((string) ($row['institution'] ?? ''));
            if ($inst === '' || $inst === '—') {
                continue;
            }
            $checked++;
            if (self::matches_institution($inst)) {
                $matched++;
            }
        }
        return $checked > 0 && $matched === $checked;
    }

    /**
     * Stream the Akshaya-formatted PDF and exit.
     *
     * @param array $data Payload from courses_report::activity_completion()
     */
    public static function download(array $data): void {
        global $CFG;

        require_once($CFG->libdir . '/pdflib.php');
        if (!class_exists('pdf')) {
            throw new \moodle_exception('cannotcreatetoken', 'error');
        }

        $meta = self::resolve_meta($data);
        $rows = self::build_rows($data['rows'] ?? [], (float) $meta['grademax']);
        $bands = self::band_counts($data['rows'] ?? []);

        // Sample AIDS.pdf is Letter with /Rotate 90 — visually landscape Letter.
        $pdf = new \pdf('L', 'mm', 'Letter', true, 'UTF-8', false);
        $pdf->SetCreator('NexReports');
        $pdf->SetAuthor('Akshaya College of Engineering and Technology');
        $pdf->SetTitle($meta['topic'] . ' — Placement Training Assessment Report');
        $pdf->setPrintHeader(false);
        $pdf->setPrintFooter(false);
        // Match sample margins (~18mm left, ~40mm right content bias).
        $pdf->SetMargins(18, 8, 18);
        $pdf->SetAutoPageBreak(true, 10);
        $pdf->SetFont('helvetica', '', 9);

        $pdf->AddPage();
        self::write_letterhead($pdf, $meta);
        self::write_table($pdf, $meta, $rows);

        $pdf->AddPage();
        self::write_chart_page($pdf, $meta, $bands);

        $filename = 'akshaya_activity_completion_' . preg_replace('/[^A-Za-z0-9_\-]/', '_', $meta['topic']);
        $pdf->Output($filename . '.pdf', 'D');
        exit;
    }

    /**
     * @param array $data
     * @return array
     */
    private static function resolve_meta(array $data): array {
        $cmid = (int) ($data['selectedcmid'] ?? 0);
        $activityname = '';
        foreach ($data['activities'] ?? [] as $act) {
            if ((int) ($act['id'] ?? 0) === $cmid) {
                $activityname = (string) ($act['name'] ?? '');
                break;
            }
        }
        // Strip trailing "(Quiz)" style type labels from the picker.
        $activityname = trim(preg_replace('/\s*\([^)]*\)\s*$/', '', $activityname) ?? $activityname);

        $week = '';
        if (preg_match('/\bweek\s*[-:]?\s*(\d+)\b/i', $activityname, $m)) {
            $week = (string) ((int) $m[1]);
            $activityname = trim(preg_replace('/\bweek\s*[-:]?\s*\d+\b/i', '', $activityname) ?? $activityname);
            $activityname = trim($activityname, " \t-–—:");
        }

        // Subject title comes from the export prompt (preferred), else activity name.
        $subject = trim((string) ($data['akshayasubject'] ?? ''));
        if ($subject !== '') {
            $topic = \core_text::strtoupper($subject);
        } else if ($activityname !== '') {
            $topic = \core_text::strtoupper($activityname);
        } else {
            $topic = 'ASSESSMENT';
        }

        $department = trim((string) ($data['selecteddepartment'] ?? ''));
        if ($department === '') {
            foreach ($data['rows'] ?? [] as $row) {
                $d = trim((string) ($row['department'] ?? ''));
                if ($d !== '' && $d !== '—') {
                    $department = $d;
                    break;
                }
            }
        }
        // Always "DEPARTMENT OF <name>" using the chosen department filter.
        if ($department === '' || $department === '—') {
            $deptline = 'DEPARTMENT';
        } else {
            $deptname = preg_replace('/^\s*department(\s+of)?\s+/i', '', $department) ?? $department;
            $deptname = trim((string) $deptname);
            $deptline = 'DEPARTMENT OF ' . \core_text::strtoupper($deptname);
        }

        $grademax = 0.0;
        foreach ($data['rows'] ?? [] as $row) {
            $tm = (float) ($row['totalmarkvalue'] ?? -1);
            if ($tm > 0) {
                $grademax = $tm;
                break;
            }
        }
        if ($grademax <= 0) {
            $grademax = 60.0;
        }

        $coursename = '';
        $courseid = (int) ($data['selectedcourseid'] ?? 0);
        foreach ($data['courses'] ?? [] as $c) {
            if ((int) ($c['id'] ?? 0) === $courseid) {
                $coursename = (string) ($c['name'] ?? '');
                break;
            }
        }

        return [
            'deptline' => $deptline,
            'reporttitle' => 'PLACEMENT TRAINING ASSESSMENT REPORT',
            'topic' => $topic,
            'week' => $week,
            'grademax' => $grademax,
            'coursename' => $coursename,
        ];
    }

    /**
     * @param array $rawrows
     * @param float $grademax
     * @return array
     */
    private static function build_rows(array $rawrows, float $grademax): array {
        $out = [];
        $n = 0;
        foreach ($rawrows as $row) {
            $n++;
            $firstname = trim((string) ($row['firstname'] ?? ''));
            $lastname = trim((string) ($row['lastname'] ?? ''));
            $student = trim($firstname . ' ' . $lastname);

            $status = self::map_status((string) ($row['completedlabel'] ?? ''));
            $hasgrade = isset($row['gradevalue']) && (float) $row['gradevalue'] >= 0;
            // Unicode hyphen used in the Akshaya sample for empty cells.
            $empty = "\u{2010}";
            $grade = $hasgrade ? self::format_grade((float) $row['gradevalue']) : $empty;
            $visits = (int) ($row['visits'] ?? 0);
            $visitsdisp = ($status === 'Not yet started' && $visits <= 0) ? $empty : (string) $visits;
            $secs = (int) ($row['timespent'] ?? 0);
            $time = export::duration_hms($secs);

            $out[] = [
                'sno' => $n,
                'student' => $student,
                'email' => (string) ($row['email'] ?? ''),
                'status' => $status,
                'grade' => $grade,
                'visits' => $visitsdisp,
                'timespent' => $time,
                'gradevalue' => $hasgrade ? (float) $row['gradevalue'] : null,
            ];
        }
        return $out;
    }

    /**
     * @param string $label
     * @return string
     */
    private static function map_status(string $label): string {
        $l = \core_text::strtolower(trim($label));
        if ($l === '' || str_contains($l, 'not yet') || str_contains($l, 'notyet')) {
            return 'Not yet started';
        }
        if (str_contains($l, 'progress')) {
            return 'In progress';
        }
        if (str_contains($l, 'fail')) {
            return 'Failed';
        }
        // Completed / Passed / Finished → Completed (Akshaya sample wording).
        return 'Completed';
    }

    /**
     * @param float $grade
     * @return string
     */
    private static function format_grade(float $grade): string {
        if (abs($grade - round($grade)) < 0.001) {
            return (string) ((int) round($grade));
        }
        return rtrim(rtrim(number_format($grade, 2, '.', ''), '0'), '.');
    }

    /**
     * @param array $rawrows
     * @return array<string,int>
     */
    private static function band_counts(array $rawrows): array {
        $counts = array_fill_keys(self::BANDS, 0);
        foreach ($rawrows as $row) {
            if (!isset($row['gradevalue']) || (float) $row['gradevalue'] < 0) {
                continue;
            }
            $g = (float) $row['gradevalue'];
            if ($g < 10) {
                $counts['Less than 10']++;
            } else if ($g < 20) {
                $counts['Between 10 to 20']++;
            } else if ($g < 30) {
                $counts['Between 20 to 30']++;
            } else if ($g < 40) {
                $counts['Between 30 to 40']++;
            } else if ($g <= 50) {
                $counts['Between 40 to 50']++;
            } else {
                $counts['Above 50']++;
            }
        }
        return $counts;
    }

    /**
     * @param \pdf $pdf
     * @param array $meta
     */
    private static function write_letterhead(\pdf $pdf, array $meta): void {
        global $CFG;

        $header = $CFG->dirroot . '/local/nexreports/pix/akshaya/header.png';
        if (!is_readable($header)) {
            // Fallback when dirroot layout differs (e.g. public/ local split).
            $alt = dirname(__DIR__, 2) . '/pix/akshaya/header.png';
            if (is_readable($alt)) {
                $header = $alt;
            }
        }
        $pagew = $pdf->getPageWidth();
        $usable = $pagew - 36; // 18mm margins each side.

        if (is_readable($header)) {
            $imgw = min(220, $usable);
            $imgx = ($pagew - $imgw) / 2;
            $pdf->Image($header, $imgx, 6, $imgw, 0, 'PNG', '', '', false, 150, '', false, false, 0, false, false, false);
            // ~16.5mm tall at 186mm → scale for imgw.
            $imgh = $imgw * (135 / 1520);
            $pdf->SetY(6 + $imgh + 2);
        } else {
            $pdf->SetY(10);
            $pdf->SetFont('times', 'B', 14);
            $pdf->Cell(0, 7, 'AKSHAYA COLLEGE OF ENGINEERING AND TECHNOLOGY', 0, 1, 'C');
        }

        // Titles: Times Bold ~10pt centered (matches sample).
        $pdf->SetFont('times', 'B', 10);
        $pdf->Cell(0, 5, $meta['deptline'], 0, 1, 'C');
        $pdf->Cell(0, 5, $meta['reporttitle'], 0, 1, 'C');
        $pdf->Cell(0, 5, $meta['topic'], 0, 1, 'C');
        $pdf->Ln(1);

        // WEEK box — top-right above the table (sample always shows it).
        $week = $meta['week'] !== '' ? $meta['week'] : '';
        $y = $pdf->GetY();
        $boxw = 28;
        $pdf->SetXY($pagew - 18 - $boxw, $y);
        $pdf->SetFont('helvetica', 'B', 9);
        $pdf->SetFillColor(255, 255, 0);
        $pdf->Cell(18, 6, 'WEEK', 1, 0, 'C', true);
        $pdf->SetFillColor(255, 255, 255);
        $pdf->Cell(10, 6, $week, 1, 1, 'C', true);
        $pdf->SetY($y + 7);
    }

    /**
     * Column widths measured from the Akshaya sample table grid (mm).
     *
     * @return array<string,float>
     */
    private static function column_widths(): array {
        // Sample grid proportions on ~220mm table; scaled to 243mm usable (Letter L, 18mm margins).
        $scale = 243.0 / 220.0;
        return [
            'sno' => round(15.1 * $scale, 1),
            'student' => round(58.7 * $scale, 1),
            'email' => round(44.7 * $scale, 1),
            'status' => round(37.4 * $scale, 1),
            'grade' => round(19.7 * $scale, 1),
            'visits' => round(19.5 * $scale, 1),
            'timespent' => round(24.9 * $scale, 1),
        ];
    }

    /**
     * @param \pdf $pdf
     * @param array $meta
     * @param array $rows
     */
    private static function write_table(\pdf $pdf, array $meta, array $rows): void {
        $grademax = (int) round((float) $meta['grademax']);
        $headers = [
            'sno' => 'S.No',
            'student' => 'Student Name',
            'email' => 'Email',
            'status' => 'Status',
            'grade' => 'Grade(' . $grademax . ')',
            'visits' => 'Visits',
            'timespent' => 'Time Spent',
        ];
        $widths = self::column_widths();

        $writeheader = static function() use ($pdf, $headers, $widths): void {
            $pdf->SetFont('helvetica', '', 9);
            $pdf->SetFillColor(255, 255, 0);
            $pdf->SetTextColor(0, 0, 0);
            $pdf->SetDrawColor(0, 0, 0);
            $pdf->SetLineWidth(0.2);
            foreach ($headers as $key => $label) {
                $pdf->Cell($widths[$key], 5, $label, 1, 0, 'C', true);
            }
            $pdf->Ln();
            $pdf->SetFillColor(255, 255, 255);
            $pdf->SetFont('helvetica', '', 9);
        };

        $writeheader();

        $rowh = 4.5;
        foreach ($rows as $row) {
            if ($pdf->GetY() > $pdf->getPageHeight() - 12) {
                $pdf->AddPage();
                self::write_letterhead($pdf, $meta);
                $writeheader();
            }

            $pdf->Cell($widths['sno'], $rowh, (string) $row['sno'], 1, 0, 'C');
            $pdf->Cell($widths['student'], $rowh, $row['student'], 1, 0, 'L');
            $pdf->Cell($widths['email'], $rowh, $row['email'], 1, 0, 'L');
            $pdf->Cell($widths['status'], $rowh, $row['status'], 1, 0, 'C');
            $pdf->Cell($widths['grade'], $rowh, $row['grade'], 1, 0, 'C');
            $pdf->Cell($widths['visits'], $rowh, $row['visits'], 1, 0, 'C');
            $pdf->Cell($widths['timespent'], $rowh, $row['timespent'], 1, 1, 'C');
        }
    }

    /**
     * Final page: bar chart + signatures (matches sample page 3).
     *
     * @param \pdf $pdf
     * @param array $meta
     * @param array $bands
     */
    private static function write_chart_page(\pdf $pdf, array $meta, array $bands): void {
        $pdf->SetFont('times', 'B', 11);
        $pdf->Cell(0, 8, $meta['deptline'], 0, 1, 'C');
        $pdf->Ln(2);

        self::draw_bar_chart($pdf, $bands);

        // Signature line near bottom.
        $pdf->SetY($pdf->getPageHeight() - 22);
        $pdf->SetFont('helvetica', 'B', 9);
        $labels = ['Faculty Coordinator', 'HoD', 'Placement Training Officer', 'Principal'];
        $usable = $pdf->getPageWidth() - 36;
        $w = $usable / 4;
        foreach ($labels as $i => $lab) {
            $pdf->Cell($w, 6, $lab, 0, $i === 3 ? 1 : 0, 'C');
        }
    }

    /**
     * @param \pdf $pdf
     * @param array $bands
     */
    private static function draw_bar_chart(\pdf $pdf, array $bands): void {
        $pagew = $pdf->getPageWidth();
        $width = 160;
        $height = 95;
        $left = ($pagew - $width) / 2;
        $top = $pdf->GetY() + 8;
        $bottom = $top + $height;

        $max = max(1, max(array_values($bands)));
        $axismax = (int) (ceil($max / 5) * 5);
        if ($axismax < 25) {
            $axismax = 25;
        }

        // Y-axis title (sample places "Students Count" above chart).
        $pdf->SetFont('helvetica', 'B', 10);
        $pdf->SetTextColor(80, 80, 80);
        $pdf->SetXY($left, $top - 8);
        $pdf->Cell($width, 5, 'Students Count', 0, 1, 'C');
        $pdf->SetTextColor(0, 0, 0);

        $pdf->SetDrawColor(180, 180, 180);
        $pdf->SetFillColor(255, 255, 255);
        $pdf->Rect($left, $top, $width, $height, 'D');

        $pdf->SetFont('helvetica', '', 8);
        $pdf->SetDrawColor(220, 220, 220);
        $pdf->SetTextColor(60, 60, 60);
        for ($v = 0; $v <= $axismax; $v += 5) {
            $y = $bottom - ($v / $axismax) * $height;
            $pdf->Line($left, $y, $left + $width, $y);
            $pdf->SetXY($left - 12, $y - 2);
            $pdf->Cell(10, 4, (string) $v, 0, 0, 'R');
        }

        $n = count(self::BANDS);
        $gap = 6;
        $barw = ($width - ($gap * ($n + 1))) / $n;
        $x = $left + $gap;
        // Sample bar blue ≈ RGB(79, 129, 189).
        $pdf->SetFillColor(79, 129, 189);
        $pdf->SetDrawColor(60, 100, 150);
        $pdf->SetTextColor(0, 0, 0);

        foreach (self::BANDS as $label) {
            $count = (int) ($bands[$label] ?? 0);
            $bh = ($count / $axismax) * $height;
            $y = $bottom - $bh;
            if ($bh > 0.3) {
                $pdf->Rect($x, $y, $barw, $bh, 'DF');
            }
            $pdf->SetFont('helvetica', 'B', 9);
            $pdf->SetXY($x, $y - 5);
            $pdf->Cell($barw, 4, (string) $count, 0, 0, 'C');
            $x += $barw + $gap;
        }

        // Category labels — sample uses vertical text under each bar.
        $pdf->SetFont('helvetica', '', 7);
        $x = $left + $gap;
        $labely = $bottom + 3;
        foreach (self::BANDS as $label) {
            $pdf->StartTransform();
            $pdf->Rotate(90, $x + $barw / 2, $labely + 28);
            $pdf->SetXY($x + $barw / 2 - 20, $labely + 26);
            $pdf->Cell(40, 4, $label, 0, 0, 'C');
            $pdf->StopTransform();
            $x += $barw + $gap;
        }

        $pdf->SetFont('helvetica', 'B', 10);
        $pdf->SetTextColor(80, 80, 80);
        $pdf->SetXY($left, $bottom + 38);
        $pdf->Cell($width, 5, 'Marks', 0, 1, 'C');
        $pdf->SetDrawColor(0, 0, 0);
        $pdf->SetTextColor(0, 0, 0);
    }
}
