<?php
// This file is part of Moodle - http://moodle.org/
/**
 * Student projections PDF export (one learner per page / sheet).
 *
 * @package    local_nexreports
 * @copyright  2026 Nex Academy
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

namespace local_nexreports\local;

defined('MOODLE_INTERNAL') || die();

/**
 * Renders student projection content as a multi-page PDF.
 */
class student_projections_pdf {

    /**
     * Download PDF for one or many learners.
     *
     * @param array $payloads List of report() payloads (one per student)
     * @param string $filename
     */
    public static function download(array $payloads, string $filename = 'student_projections'): void {
        global $CFG;

        require_once($CFG->libdir . '/pdflib.php');
        if (!class_exists('pdf')) {
            throw new \moodle_exception('cannotcreatetoken', 'error');
        }

        $payloads = array_values(array_filter($payloads, static function($p) {
            return is_array($p) && !empty($p['learner']['userid']);
        }));
        if (!$payloads) {
            throw new \moodle_exception('nodata', 'local_nexreports');
        }

        $pdf = new \pdf('P', 'mm', 'A4', true, 'UTF-8', false);
        $pdf->SetCreator('NexReports');
        $pdf->SetAuthor('NexReports');
        $pdf->SetTitle('Student projections');
        $pdf->setPrintHeader(false);
        $pdf->setPrintFooter(false);
        $pdf->SetMargins(14, 12, 14);
        $pdf->SetAutoPageBreak(true, 14);
        $pdf->SetFont('helvetica', '', 9);

        foreach ($payloads as $i => $data) {
            if ($i > 0) {
                $pdf->AddPage();
            } else {
                $pdf->AddPage();
            }
            self::write_student($pdf, $data);
        }

        $safe = preg_replace('/[^A-Za-z0-9_\-]/', '_', $filename) ?: 'student_projections';
        $pdf->Output($safe . '.pdf', 'D');
        exit;
    }

    /**
     * @param \pdf $pdf
     * @param array $data
     */
    private static function write_student(\pdf $pdf, array $data): void {
        $learner = $data['learner'] ?? [];
        $name = (string) ($learner['fullname'] ?? '');

        $pdf->SetFont('helvetica', 'B', 14);
        $pdf->Cell(0, 8, 'Student projections', 0, 1, 'L');
        $pdf->SetFont('helvetica', 'B', 12);
        $pdf->Cell(0, 7, $name, 0, 1, 'L');
        $pdf->SetFont('helvetica', '', 9);
        $meta = trim(
            ($learner['username'] ?? '') . '  ·  ' .
            ($learner['email'] ?? '') . "\n" .
            'College: ' . ($learner['institution'] ?: '—') .
            '  ·  Department: ' . ($learner['department'] ?: '—') .
            '  ·  Year: ' . ($learner['yearofpassing'] ?: '—')
        );
        $pdf->MultiCell(0, 5, $meta, 0, 'L');
        $pdf->Ln(2);

        // Timed assessments.
        $pdf->SetFont('helvetica', 'B', 11);
        $pdf->Cell(0, 7, 'Timed assessments', 0, 1, 'L');
        $pdf->SetFont('helvetica', 'B', 8);
        $pdf->SetFillColor(241, 245, 249);
        $widths = [36, 70, 28, 22, 26];
        $headers = ['Assessment', 'Original name', 'Score', '%', 'Closed'];
        foreach ($headers as $i => $h) {
            $pdf->Cell($widths[$i], 6, $h, 1, 0, 'C', true);
        }
        $pdf->Ln();
        $pdf->SetFont('helvetica', '', 8);
        $quizzes = $data['timedquizzes'] ?? [];
        if (!$quizzes) {
            $pdf->Cell(array_sum($widths), 6, 'No timed assessments', 1, 1, 'L');
        } else {
            foreach ($quizzes as $q) {
                self::ensure_space($pdf, 8);
                $pdf->Cell($widths[0], 6, (string) ($q['shortname'] ?? ''), 1, 0, 'L');
                $pdf->Cell($widths[1], 6, self::clip((string) ($q['name'] ?? ''), 42), 1, 0, 'L');
                $pdf->Cell($widths[2], 6, ($q['grade'] ?? '') . '/' . ($q['grademax'] ?? ''), 1, 0, 'C');
                $pdf->Cell($widths[3], 6, ($q['percent'] ?? 0) . '%', 1, 0, 'C');
                $pdf->Cell($widths[4], 6, (string) ($q['timecloselabel'] ?? ''), 1, 1, 'C');
            }
        }
        $pdf->Ln(3);

        // Course practice.
        $pdf->SetFont('helvetica', 'B', 11);
        $pdf->Cell(0, 7, 'Course practice breakdown', 0, 1, 'L');
        $totals = $data['coursetotals'] ?? [];
        $pdf->SetFont('helvetica', '', 8);
        $pdf->MultiCell(0, 5,
            'Courses: ' . ($totals['coursecount'] ?? 0) .
            '  ·  Practice: ' . ($totals['practicecompleted'] ?? 0) . '/' . ($totals['practicetests'] ?? 0) .
            '  ·  Coding: ' . ($totals['codingsolved'] ?? 0) . '/' . ($totals['codingtotal'] ?? 0) .
            '  ·  MCQ: ' . ($totals['mcqattended'] ?? 0) . '/' . ($totals['mcqtotal'] ?? 0),
            0, 'L');
        $pdf->SetFont('helvetica', 'B', 8);
        $pdf->SetFillColor(241, 245, 249);
        $cw = [70, 28, 28, 36, 20];
        foreach (['Course', 'Practice', 'Completed', 'Coding', 'MCQ'] as $i => $h) {
            $pdf->Cell($cw[$i], 6, $h, 1, 0, 'C', true);
        }
        $pdf->Ln();
        $pdf->SetFont('helvetica', '', 8);
        $courses = $data['courses'] ?? [];
        if (!$courses) {
            $pdf->Cell(array_sum($cw), 6, 'No course practice data', 1, 1, 'L');
        } else {
            foreach ($courses as $c) {
                self::ensure_space($pdf, 8);
                $pdf->Cell($cw[0], 6, self::clip((string) ($c['coursename'] ?? ''), 40), 1, 0, 'L');
                $pdf->Cell($cw[1], 6, (string) ($c['practicetests'] ?? 0), 1, 0, 'C');
                $pdf->Cell($cw[2], 6, (string) ($c['practicecompleted'] ?? 0), 1, 0, 'C');
                $pdf->Cell($cw[3], 6, ($c['codingsolved'] ?? 0) . '/' . ($c['codingtotal'] ?? 0), 1, 0, 'C');
                $pdf->Cell($cw[4], 6, ($c['mcqattended'] ?? 0) . '/' . ($c['mcqtotal'] ?? 0), 1, 1, 'C');
            }
        }
        $pdf->Ln(3);

        // Portfolio.
        $portfolio = $data['portfolio'] ?? [];
        $pdf->SetFont('helvetica', 'B', 11);
        $pdf->Cell(0, 7, 'Portfolio analysis', 0, 1, 'L');
        if (empty($portfolio['available'])) {
            $pdf->SetFont('helvetica', '', 9);
            $pdf->Cell(0, 6, 'NexPortfolio is not installed.', 0, 1, 'L');
            return;
        }

        foreach (['leetcode', 'codechef'] as $key) {
            self::ensure_space($pdf, 28);
            $p = $portfolio[$key] ?? [];
            $pdf->SetFont('helvetica', 'B', 10);
            $pdf->Cell(0, 6, (string) ($p['label'] ?? $key), 0, 1, 'L');
            $pdf->SetFont('helvetica', '', 8);
            if (empty($p['connected'])) {
                $pdf->Cell(0, 5, 'Not connected', 0, 1, 'L');
                continue;
            }
            $line = '@' . ($p['handle'] ?? '') .
                '  ·  Rating ' . ($p['rating'] ?? 0) .
                '  ·  Best ' . ($p['bestrating'] ?? 0) .
                '  ·  Contests ' . ($p['contests'] ?? 0) .
                '  ·  Solved ' . ($p['solved'] ?? 0);
            $pdf->MultiCell(0, 5, $line, 0, 'L');
            if ($key === 'leetcode') {
                $pdf->MultiCell(0, 5,
                    'Difficulty: Easy ' . ($p['easy'] ?? 0) .
                    '  ·  Medium ' . ($p['medium'] ?? 0) .
                    '  ·  Hard ' . ($p['hard'] ?? 0),
                    0, 'L');
            }
            $chart = $p['chart'] ?? [];
            $labels = $chart['labels'] ?? [];
            $values = $chart['values'] ?? [];
            if ($labels && $values) {
                self::draw_mini_line($pdf, $labels, $values);
            }
        }

        $gh = $portfolio['github'] ?? [];
        self::ensure_space($pdf, 30);
        $pdf->SetFont('helvetica', 'B', 10);
        $pdf->Cell(0, 6, 'GitHub summary', 0, 1, 'L');
        $pdf->SetFont('helvetica', '', 8);
        if (empty($gh['connected'])) {
            $pdf->Cell(0, 5, 'Not connected', 0, 1, 'L');
            return;
        }
        $pdf->MultiCell(0, 5,
            ($gh['login'] ?? '') .
            '  ·  Repos ' . ($gh['publicrepos'] ?? 0) .
            '  ·  Contributions ' . ($gh['contributionsyear'] ?? 0) .
            '  ·  Stars ' . ($gh['starsreceived'] ?? 0) .
            '  ·  Followers ' . ($gh['followers'] ?? 0),
            0, 'L');

        $projects = $gh['projects'] ?? [];
        if ($projects) {
            $pdf->SetFont('helvetica', 'B', 8);
            $pdf->SetFillColor(241, 245, 249);
            $pw = [80, 30, 18, 18, 36];
            foreach (['Repo', 'Language', 'Stars', 'Forks', 'Last push'] as $i => $h) {
                $pdf->Cell($pw[$i], 6, $h, 1, 0, 'C', true);
            }
            $pdf->Ln();
            $pdf->SetFont('helvetica', '', 8);
            foreach ($projects as $proj) {
                self::ensure_space($pdf, 8);
                $pdf->Cell($pw[0], 6, self::clip((string) ($proj['fullname'] ?? $proj['name'] ?? ''), 46), 1, 0, 'L');
                $pdf->Cell($pw[1], 6, self::clip((string) ($proj['language'] ?? '—'), 16), 1, 0, 'C');
                $pdf->Cell($pw[2], 6, (string) ($proj['stars'] ?? 0), 1, 0, 'C');
                $pdf->Cell($pw[3], 6, (string) ($proj['forks'] ?? 0), 1, 0, 'C');
                $pdf->Cell($pw[4], 6, (string) ($proj['lastpush'] ?? '—'), 1, 1, 'C');
            }
        }
    }

    /**
     * @param \pdf $pdf
     * @param string[] $labels
     * @param float[] $values
     */
    private static function draw_mini_line(\pdf $pdf, array $labels, array $values): void {
        $n = count($values);
        if ($n < 1) {
            return;
        }
        self::ensure_space($pdf, 42);
        $left = 20;
        $top = $pdf->GetY() + 2;
        $width = 160;
        $height = 32;
        $max = max(1, max(array_map('floatval', $values)));
        $min = min(array_map('floatval', $values));
        $range = max(1, $max - min($min, $max * 0.85));
        $base = min($min, $max - $range);

        $pdf->SetDrawColor(203, 213, 225);
        $pdf->Rect($left, $top, $width, $height);
        $pdf->SetDrawColor(14, 165, 233);
        $pdf->SetLineWidth(0.4);
        $prevx = null;
        $prevy = null;
        for ($i = 0; $i < $n; $i++) {
            $x = $left + ($n <= 1 ? $width / 2 : ($i / ($n - 1)) * $width);
            $y = $top + $height - (((float) $values[$i] - $base) / $range) * $height;
            if ($prevx !== null) {
                $pdf->Line($prevx, $prevy, $x, $y);
            }
            $pdf->SetFillColor(14, 165, 233);
            $pdf->Circle($x, $y, 0.9, 0, 360, 'F');
            $prevx = $x;
            $prevy = $y;
        }
        $pdf->SetY($top + $height + 3);
        $pdf->SetFont('helvetica', '', 7);
        $pdf->SetTextColor(100, 116, 139);
        $first = (string) ($labels[0] ?? '');
        $last = (string) ($labels[$n - 1] ?? '');
        $pdf->Cell(0, 4, 'Rating history: ' . $first . ' → ' . $last .
            '  (min ' . round($min) . ' / max ' . round($max) . ')', 0, 1, 'L');
        $pdf->SetTextColor(0, 0, 0);
        $pdf->SetDrawColor(0, 0, 0);
        $pdf->SetLineWidth(0.2);
        $pdf->Ln(1);
    }

    /**
     * @param \pdf $pdf
     * @param float $need
     */
    private static function ensure_space(\pdf $pdf, float $need): void {
        if ($pdf->GetY() + $need > $pdf->getPageHeight() - 16) {
            $pdf->AddPage();
        }
    }

    /**
     * @param string $text
     * @param int $max
     * @return string
     */
    private static function clip(string $text, int $max): string {
        if (\core_text::strlen($text) <= $max) {
            return $text;
        }
        return \core_text::substr($text, 0, max(1, $max - 1)) . '…';
    }
}
