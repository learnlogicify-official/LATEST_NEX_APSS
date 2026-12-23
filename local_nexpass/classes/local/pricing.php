<?php
// This file is part of Moodle - http://moodle.org/
/**
 * Pricing helpers for local_nexpass.
 *
 * @package    local_nexpass
 * @copyright  2026 Nex Academy
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

namespace local_nexpass\local;

defined('MOODLE_INTERNAL') || die();

/**
 * Read admin plan / SKU prices.
 */
class pricing {

    /**
     * Currency code.
     */
    public static function currency(): string {
        $c = strtoupper(trim((string) get_config('local_nexpass', 'currency')));
        return $c !== '' ? $c : 'INR';
    }

    /**
     * Pricing for a SKU (legacy plan() still works via alias).
     *
     * @param string $sku
     * @return array
     */
    public static function sku(string $sku): array {
        $sku = catalog::normalise_sku($sku);
        if (!catalog::is_valid_sku($sku)) {
            throw new \moodle_exception('invalidplan', 'local_nexpass');
        }

        $info = catalog::parse_sku($sku);
        $currency = self::currency();

        if ($info['type'] === 'course') {
            $prices = catalog::course_prices();
            $default = (float) get_config('local_nexpass', 'coursedefaultprice');
            $discounted = $prices[$info['courseid']] ?? $default;
            if ($discounted <= 0) {
                $discounted = 0;
            }
            $actual = $discounted;
            $label = catalog::sku_label($sku);
            return self::pack($sku, $actual, $discounted, 0, $currency, $label, get_string('courselifetime', 'local_nexpass'));
        }

        $product = $info['product'];
        $period = $info['period'];
        [$actual, $discounted, $percent] = self::read_product_prices($product, $period);
        $label = catalog::sku_label($sku);
        $duration = $period === 'yearly'
            ? get_string('yearlyduration', 'local_nexpass')
            : get_string('monthlyduration', 'local_nexpass');

        return self::pack($sku, $actual, $discounted, $percent, $currency, $label, $duration);
    }

    /**
     * Legacy helper — maps monthly/yearly to platform_*.
     *
     * @param string $plan
     * @return array
     */
    public static function plan(string $plan): array {
        return self::sku($plan);
    }

    /**
     * Both platform plans (legacy).
     *
     * @return array
     */
    public static function all_plans(): array {
        return [
            self::sku('platform_monthly'),
            self::sku('platform_yearly'),
        ];
    }

    /**
     * Full pricing page groups.
     *
     * @param string $cta Button label
     * @return array{platform:array,products:array,courses:array}
     */
    public static function all_for_page(string $cta): array {
        $bundleincludes = [
            get_string('include_bundle_free', 'local_nexpass'),
            get_string('include_contest', 'local_nexpass'),
            get_string('include_portfolio', 'local_nexpass'),
            get_string('include_resume', 'local_nexpass'),
        ];

        $platform = [];
        foreach (['monthly', 'yearly'] as $period) {
            $sku = 'platform_' . $period;
            $p = self::sku($sku);
            $platform[] = self::card($p, $cta, [
                get_string('include_allproducts', 'local_nexpass'),
                get_string('include_courses', 'local_nexpass'),
                get_string('include_practice', 'local_nexpass'),
                get_string('include_interview', 'local_nexpass'),
                get_string('include_codelab', 'local_nexpass'),
            ], $period === 'monthly');
        }

        $products = [];
        foreach ([catalog::PRODUCT_CODELAB, catalog::PRODUCT_PRACTICE, catalog::PRODUCT_INTERVIEW] as $product) {
            $row = [
                'code' => $product,
                'label' => catalog::product_label($product),
                'description' => get_string('productdesc_' . $product, 'local_nexpass'),
                'plans' => [],
            ];
            foreach (['monthly', 'yearly'] as $period) {
                $sku = $product . '_' . $period;
                $p = self::sku($sku);
                $includes = array_merge(
                    [get_string('include_access_' . $product, 'local_nexpass')],
                    $bundleincludes
                );
                $row['plans'][] = self::card($p, $cta, $includes, $period === 'monthly');
            }
            $products[] = $row;
        }

        $courses = [];
        $prices = catalog::course_prices();
        $default = (float) get_config('local_nexpass', 'coursedefaultprice');
        foreach (catalog::sellable_course_ids() as $courseid) {
            $sku = 'course_' . $courseid;
            if (!catalog::is_valid_sku($sku)) {
                continue;
            }
            $course = get_course($courseid, false);
            if (!$course || empty($course->visible)) {
                continue;
            }
            $p = self::sku($sku);
            if ($p['amount_paise'] <= 0) {
                continue;
            }
            $courses[] = self::card($p, $cta, [
                get_string('include_courseenrol', 'local_nexpass'),
                get_string('include_courselifetime', 'local_nexpass'),
            ], true, format_string($course->fullname), get_string('coursedesc', 'local_nexpass'));
        }

        return [
            'platform' => $platform,
            'products' => $products,
            'courses' => $courses,
            'hascourses' => !empty($courses),
            'hasproducts' => !empty($products),
        ];
    }

    /**
     * Build a mustache plan card.
     *
     * @param array $p sku() result
     * @param string $cta
     * @param string[] $includes
     * @param bool $featured
     * @param string|null $labeloverride
     * @param string|null $descoverride
     * @return array
     */
    private static function card(
        array $p,
        string $cta,
        array $includes,
        bool $featured,
        ?string $labeloverride = null,
        ?string $descoverride = null
    ): array {
        $info = catalog::parse_sku($p['plan']);
        $periodlabel = '';
        if ($info['type'] === 'course') {
            $periodlabel = get_string('onetime', 'local_nexpass');
        } else if ($info['period'] === 'yearly') {
            $periodlabel = get_string('for365days', 'local_nexpass');
        } else {
            $periodlabel = get_string('for30days', 'local_nexpass');
        }

        return [
            'plan' => $p['plan'],
            'period' => $info['period'] ?? 'onetime',
            'label' => $labeloverride ?? $p['label'],
            'description' => $descoverride ?? '',
            'includes' => $includes,
            'actual_display' => $p['actual_display'],
            'discounted_display' => $p['discounted_display'],
            'has_discount' => $p['has_discount'],
            'save_label' => $p['has_discount']
                ? get_string('savelabel', 'local_nexpass', $p['percent'])
                : '',
            'period_label' => $periodlabel,
            'featured' => $featured,
            'dimmed' => !$featured,
            'cta' => $cta,
        ];
    }

    /**
     * Read actual/discounted/percent for product+period from config.
     *
     * @param string $product
     * @param string $period
     * @return array{0:float,1:float,2:int}
     */
    private static function read_product_prices(string $product, string $period): array {
        $prefix = $product . '_' . $period;
        $actual = self::config_float($prefix . 'actual', self::legacy_float($period . 'actual', 0));
        $discounted = self::config_float($prefix . 'discounted', self::legacy_float($period . 'discounted', 0));
        $percentcfg = trim((string) get_config('local_nexpass', $prefix . 'percent'));
        if ($percentcfg === '' && $product === catalog::PRODUCT_PLATFORM) {
            $percentcfg = trim((string) get_config('local_nexpass', $period . 'percent'));
        }

        if ($discounted <= 0 && $actual > 0) {
            $discounted = $actual;
        }
        if ($actual <= 0) {
            $actual = $discounted;
        }

        $percent = 0;
        if ($percentcfg !== '' && is_numeric($percentcfg)) {
            $percent = (int) round((float) $percentcfg);
        } else if ($actual > 0 && $discounted < $actual) {
            $percent = (int) round((($actual - $discounted) / $actual) * 100);
        }

        return [$actual, $discounted, max(0, $percent)];
    }

    /**
     * @param string $name
     * @param float $fallback
     */
    private static function config_float(string $name, float $fallback): float {
        $v = get_config('local_nexpass', $name);
        if ($v === false || $v === null || $v === '') {
            return $fallback;
        }
        return (float) $v;
    }

    /**
     * @param string $name
     * @param float $fallback
     */
    private static function legacy_float(string $name, float $fallback): float {
        $v = get_config('local_nexpass', $name);
        if ($v === false || $v === null || $v === '') {
            return $fallback;
        }
        return (float) $v;
    }

    /**
     * Normalise a pricing payload.
     *
     * @param string $sku
     * @param float $actual
     * @param float $discounted
     * @param int $percent
     * @param string $currency
     * @param string $label
     * @param string $duration
     * @return array
     */
    private static function pack(
        string $sku,
        float $actual,
        float $discounted,
        int $percent,
        string $currency,
        string $label,
        string $duration
    ): array {
        $amountpaise = (int) round($discounted * 100);
        return [
            'plan' => $sku,
            'actual' => $actual,
            'discounted' => $discounted,
            'percent' => $percent,
            'amount_paise' => max(0, $amountpaise),
            'currency' => $currency,
            'label' => $label,
            'duration' => $duration,
            'actual_display' => self::format_money($actual, $currency),
            'discounted_display' => self::format_money($discounted, $currency),
            'has_discount' => $percent > 0 && $discounted < $actual,
            'percent_label' => $percent > 0
                ? get_string('offpercent', 'local_nexpass', $percent)
                : '',
        ];
    }

    /**
     * Simple money display.
     *
     * @param float $amount
     * @param string $currency
     */
    public static function format_money(float $amount, string $currency): string {
        $formatted = number_format($amount, $amount == floor($amount) ? 0 : 2);
        if (strtoupper($currency) === 'INR') {
            return '₹' . $formatted;
        }
        return $currency . ' ' . $formatted;
    }

    /**
     * Reminder day offsets from config.
     *
     * @return int[]
     */
    public static function reminder_days(): array {
        $raw = (string) get_config('local_nexpass', 'reminderdays');
        if (trim($raw) === '') {
            $raw = '7,3,1';
        }
        $days = [];
        foreach (explode(',', $raw) as $part) {
            $n = (int) trim($part);
            if ($n > 0) {
                $days[$n] = $n;
            }
        }
        $days = array_values($days);
        sort($days, SORT_NUMERIC);
        return $days;
    }
}
