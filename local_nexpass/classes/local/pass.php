<?php
// This file is part of Moodle - http://moodle.org/
/**
 * Pass lifecycle helpers for local_nexpass.
 *
 * @package    local_nexpass
 * @copyright  2026 Nex Academy
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

namespace local_nexpass\local;

defined('MOODLE_INTERNAL') || die();

/**
 * Grant / expire / query summary passes (legacy + reminder rows).
 *
 * Product access is owned by {@see entitlements}.
 */
class pass {

    public const PLAN_MONTHLY = 'platform_monthly';
    public const PLAN_YEARLY = 'platform_yearly';

    /** @deprecated Use PLAN_MONTHLY */
    public const PLAN_MONTHLY_LEGACY = 'monthly';
    /** @deprecated Use PLAN_YEARLY */
    public const PLAN_YEARLY_LEGACY = 'yearly';

    /**
     * Duration in seconds for a plan / SKU.
     *
     * @param string $plan
     */
    public static function duration_seconds(string $plan): int {
        return catalog::duration_seconds($plan);
    }

    /**
     * Validate plan / SKU code.
     *
     * @param string $plan
     */
    public static function is_valid_plan(string $plan): bool {
        return catalog::is_valid_sku($plan);
    }

    /**
     * Active summary pass for user, or null.
     *
     * @param int $userid
     * @return \stdClass|null
     */
    public static function get_active_pass(int $userid): ?\stdClass {
        global $DB;

        $now = time();
        $sql = "SELECT *
                  FROM {local_nexpass_pass}
                 WHERE userid = :userid
                   AND status = :status
                   AND (timeend = 0 OR timeend > :now)
              ORDER BY CASE WHEN timeend = 0 THEN 1 ELSE 0 END DESC, timeend DESC";
        $params = [
            'userid' => $userid,
            'status' => 'active',
            'now' => $now,
        ];
        $record = $DB->get_record_sql($sql, $params, IGNORE_MULTIPLE);
        return $record ?: null;
    }

    /**
     * Most recent pass (any status).
     *
     * @param int $userid
     * @return \stdClass|null
     */
    public static function get_latest_pass(int $userid): ?\stdClass {
        global $DB;

        $records = $DB->get_records(
            'local_nexpass_pass',
            ['userid' => $userid],
            'timeend DESC',
            '*',
            0,
            1
        );
        if (!$records) {
            return null;
        }
        return reset($records) ?: null;
    }

    /**
     * Mark overdue active passes for one user as expired.
     *
     * @param int $userid
     */
    public static function expire_overdue_for_user(int $userid): void {
        global $DB;

        $now = time();
        $DB->execute(
            "UPDATE {local_nexpass_pass}
                SET status = :expired, timemodified = :now
              WHERE userid = :userid
                AND status = :active
                AND timeend > 0
                AND timeend <= :cutoff",
            [
                'expired' => 'expired',
                'now' => $now,
                'userid' => $userid,
                'active' => 'active',
                'cutoff' => $now,
            ]
        );
    }

    /**
     * Mark all overdue active passes as expired.
     *
     * @return int Number of rows updated (approx).
     */
    public static function expire_all_overdue(): int {
        global $DB;

        $now = time();
        $select = "status = :active AND timeend > 0 AND timeend <= :cutoff";
        $params = ['active' => 'active', 'cutoff' => $now];
        $ids = $DB->get_fieldset_select('local_nexpass_pass', 'id', $select, $params);
        if (!$ids) {
            return 0;
        }
        list($insql, $inparams) = $DB->get_in_or_equal($ids, SQL_PARAMS_NAMED);
        $inparams['expired'] = 'expired';
        $inparams['now'] = $now;
        $DB->execute(
            "UPDATE {local_nexpass_pass}
                SET status = :expired, timemodified = :now
              WHERE id {$insql}",
            $inparams
        );
        return count($ids);
    }

    /**
     * Grant after payment — delegates to entitlements.
     *
     * @param int $userid
     * @param string $plan SKU
     * @param int $paymentid
     * @return \stdClass The pass record
     */
    public static function grant(int $userid, string $plan, int $paymentid): \stdClass {
        return entitlements::grant_from_sku($userid, $plan, $paymentid);
    }
}
