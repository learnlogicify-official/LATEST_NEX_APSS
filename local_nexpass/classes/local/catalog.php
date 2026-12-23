<?php
// This file is part of Moodle - http://moodle.org/
/**
 * SKU catalog for local_nexpass.
 *
 * @package    local_nexpass
 * @copyright  2026 Nex Academy
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

namespace local_nexpass\local;

defined('MOODLE_INTERNAL') || die();

/**
 * Product / SKU definitions.
 */
class catalog {

    public const PRODUCT_PLATFORM = 'platform';
    public const PRODUCT_CODELAB = 'codelab';
    public const PRODUCT_PRACTICE = 'practice';
    public const PRODUCT_INTERVIEW = 'interview';
    public const PRODUCT_CONTEST = 'contest';
    public const PRODUCT_PORTFOLIO = 'portfolio';
    public const PRODUCT_RESUME = 'resume';

    /** Paid product codes that can be purchased. */
    public const PAID_PRODUCTS = [
        self::PRODUCT_PLATFORM,
        self::PRODUCT_CODELAB,
        self::PRODUCT_PRACTICE,
        self::PRODUCT_INTERVIEW,
    ];

    /** Free entitlements granted with any paid product or platform. */
    public const BUNDLE_PRODUCTS = [
        self::PRODUCT_CONTEST,
        self::PRODUCT_PORTFOLIO,
        self::PRODUCT_RESUME,
    ];

    /** Path prefix → required product (platform always supersedes). */
    public const PATH_PRODUCTS = [
        '/local/nexcodelab/' => self::PRODUCT_CODELAB,
        '/local/learnlogic/' => self::PRODUCT_PRACTICE,
        '/local/nexinterview/' => self::PRODUCT_INTERVIEW,
        '/local/nexcontest/' => self::PRODUCT_CONTEST,
        '/local/nexportfolio/' => self::PRODUCT_PORTFOLIO,
        '/local/nexresume/' => self::PRODUCT_RESUME,
    ];

    /**
     * Normalise legacy plan codes.
     *
     * @param string $sku
     */
    public static function normalise_sku(string $sku): string {
        $sku = strtolower(trim($sku));
        if ($sku === 'monthly') {
            return 'platform_monthly';
        }
        if ($sku === 'yearly') {
            return 'platform_yearly';
        }
        return $sku;
    }

    /**
     * Whether SKU is a known sellable code.
     *
     * @param string $sku
     */
    public static function is_valid_sku(string $sku): bool {
        $sku = self::normalise_sku($sku);
        if (preg_match('/^course_(\d+)$/', $sku, $m)) {
            return in_array((int) $m[1], self::sellable_course_ids(), true);
        }
        foreach (self::PAID_PRODUCTS as $product) {
            if ($sku === $product . '_monthly' || $sku === $product . '_yearly') {
                return true;
            }
        }
        return false;
    }

    /**
     * Parse SKU into product + period (or course).
     *
     * @param string $sku
     * @return array{type:string,product:?string,period:?string,courseid:?int,lifetime:bool}
     */
    public static function parse_sku(string $sku): array {
        $sku = self::normalise_sku($sku);
        if (preg_match('/^course_(\d+)$/', $sku, $m)) {
            return [
                'type' => 'course',
                'product' => 'course_' . $m[1],
                'period' => null,
                'courseid' => (int) $m[1],
                'lifetime' => true,
            ];
        }
        if (preg_match('/^(platform|codelab|practice|interview)_(monthly|yearly)$/', $sku, $m)) {
            return [
                'type' => 'subscription',
                'product' => $m[1],
                'period' => $m[2],
                'courseid' => null,
                'lifetime' => false,
            ];
        }
        throw new \moodle_exception('invalidplan', 'local_nexpass');
    }

    /**
     * Duration in seconds (0 = lifetime).
     *
     * @param string $sku
     */
    public static function duration_seconds(string $sku): int {
        $info = self::parse_sku($sku);
        if ($info['lifetime']) {
            return 0;
        }
        return $info['period'] === 'yearly' ? (365 * DAYSECS) : (30 * DAYSECS);
    }

    /**
     * Products granted by a successful purchase of this SKU.
     *
     * @param string $sku
     * @return string[]
     */
    public static function products_granted(string $sku): array {
        $info = self::parse_sku($sku);
        if ($info['type'] === 'course') {
            return [$info['product']];
        }
        if ($info['product'] === self::PRODUCT_PLATFORM) {
            return array_merge(
                [self::PRODUCT_PLATFORM],
                [self::PRODUCT_CODELAB, self::PRODUCT_PRACTICE, self::PRODUCT_INTERVIEW],
                self::BUNDLE_PRODUCTS
            );
        }
        return array_merge([$info['product']], self::BUNDLE_PRODUCTS);
    }

    /**
     * Human label for a SKU.
     *
     * @param string $sku
     */
    public static function sku_label(string $sku): string {
        $sku = self::normalise_sku($sku);
        try {
            $info = self::parse_sku($sku);
        } catch (\Throwable $e) {
            return $sku;
        }
        if ($info['type'] === 'course') {
            $course = get_course($info['courseid'], false);
            $name = $course ? format_string($course->fullname) : ('Course #' . $info['courseid']);
            return get_string('skulabel_course', 'local_nexpass', $name);
        }
        $product = get_string('product_' . $info['product'], 'local_nexpass');
        $period = get_string('period_' . $info['period'], 'local_nexpass');
        return get_string('skulabel_product', 'local_nexpass', (object) [
            'product' => $product,
            'period' => $period,
        ]);
    }

    /**
     * Product display name.
     *
     * @param string $product
     */
    public static function product_label(string $product): string {
        if (strpos($product, 'course_') === 0) {
            $id = (int) substr($product, 7);
            $course = $id > 0 ? get_course($id, false) : null;
            return $course ? format_string($course->fullname) : $product;
        }
        $key = 'product_' . $product;
        if (get_string_manager()->string_exists($key, 'local_nexpass')) {
            return get_string($key, 'local_nexpass');
        }
        return $product;
    }

    /**
     * Sellable Moodle course ids from admin config.
     *
     * @return int[]
     */
    public static function sellable_course_ids(): array {
        $raw = trim((string) get_config('local_nexpass', 'sellablecourseids'));
        if ($raw === '') {
            return [];
        }
        $ids = [];
        foreach (explode(',', $raw) as $part) {
            $id = (int) trim($part);
            if ($id > 0) {
                $ids[$id] = $id;
            }
        }
        return array_values($ids);
    }

    /**
     * Course price map from JSON config.
     *
     * @return array<int,float> courseid => major-unit price
     */
    public static function course_prices(): array {
        $raw = trim((string) get_config('local_nexpass', 'courseprices'));
        if ($raw === '') {
            return [];
        }
        $decoded = json_decode($raw, true);
        if (!is_array($decoded)) {
            return [];
        }
        $out = [];
        foreach ($decoded as $id => $price) {
            $cid = (int) $id;
            if ($cid > 0 && is_numeric($price)) {
                $out[$cid] = (float) $price;
            }
        }
        return $out;
    }
}
