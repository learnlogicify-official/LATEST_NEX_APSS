<?php
// This file is part of Moodle - http://moodle.org/
/**
 * Entitlement lifecycle for local_nexpass.
 *
 * @package    local_nexpass
 * @copyright  2026 Nex Academy
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

namespace local_nexpass\local;

defined('MOODLE_INTERNAL') || die();

/**
 * Grant / query / expire product entitlements.
 */
class entitlements {

    /**
     * Active entitlement for a product, or null.
     *
     * @param int $userid
     * @param string $product
     * @return \stdClass|null
     */
    public static function get_active(int $userid, string $product): ?\stdClass {
        global $DB;

        self::expire_overdue_for_user($userid);

        $now = time();
        $sql = "SELECT *
                  FROM {local_nexpass_entitlement}
                 WHERE userid = :userid
                   AND product = :product
                   AND status = :status
                   AND (timeend = 0 OR timeend > :now)
              ORDER BY CASE WHEN timeend = 0 THEN 1 ELSE 0 END DESC, timeend DESC";
        $record = $DB->get_record_sql($sql, [
            'userid' => $userid,
            'product' => $product,
            'status' => 'active',
            'now' => $now,
        ], IGNORE_MULTIPLE);
        return $record ?: null;
    }

    /**
     * Whether user currently holds a product (platform supersedes paid products + bundle).
     *
     * @param int $userid
     * @param string $product
     */
    public static function user_has(int $userid, string $product): bool {
        if (self::get_active($userid, catalog::PRODUCT_PLATFORM)) {
            return true;
        }
        return self::get_active($userid, $product) !== null;
    }

    /**
     * Any paid entitlement (platform, codelab, practice, interview, or course_*).
     *
     * @param int $userid
     */
    public static function has_any_paid(int $userid): bool {
        global $DB;

        self::expire_overdue_for_user($userid);
        $now = time();

        $paid = catalog::PAID_PRODUCTS;
        list($insql, $params) = $DB->get_in_or_equal($paid, SQL_PARAMS_NAMED, 'p');
        $params['userid'] = $userid;
        $params['status'] = 'active';
        $params['now'] = $now;

        $sql = "SELECT id
                  FROM {local_nexpass_entitlement}
                 WHERE userid = :userid
                   AND status = :status
                   AND (timeend = 0 OR timeend > :now)
                   AND (
                        product {$insql}
                     OR " . $DB->sql_like('product', ':courselike') . "
                   )";
        $params['courselike'] = 'course_%';
        return $DB->record_exists_sql($sql, $params);
    }

    /**
     * All active entitlements for a user.
     *
     * @param int $userid
     * @return \stdClass[]
     */
    public static function list_active(int $userid): array {
        global $DB;

        self::expire_overdue_for_user($userid);
        $now = time();
        $sql = "SELECT *
                  FROM {local_nexpass_entitlement}
                 WHERE userid = :userid
                   AND status = :status
                   AND (timeend = 0 OR timeend > :now)
              ORDER BY product ASC";
        return $DB->get_records_sql($sql, [
            'userid' => $userid,
            'status' => 'active',
            'now' => $now,
        ]);
    }

    /**
     * Latest timeend among active time-limited entitlements (0 if none / only lifetime).
     *
     * @param int $userid
     */
    public static function latest_paid_end(int $userid): int {
        $max = 0;
        foreach (self::list_active($userid) as $row) {
            $end = (int) $row->timeend;
            if ($end > $max) {
                $max = $end;
            }
        }
        return $max;
    }

    /**
     * Expire overdue rows for one user.
     *
     * @param int $userid
     */
    public static function expire_overdue_for_user(int $userid): void {
        global $DB;

        $now = time();
        $DB->execute(
            "UPDATE {local_nexpass_entitlement}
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
        pass::expire_overdue_for_user($userid);
    }

    /**
     * Expire all overdue entitlements (+ summary passes).
     *
     * @return int
     */
    public static function expire_all_overdue(): int {
        global $DB;

        $now = time();
        $select = "status = :active AND timeend > 0 AND timeend <= :cutoff";
        $params = ['active' => 'active', 'cutoff' => $now];
        $ids = $DB->get_fieldset_select('local_nexpass_entitlement', 'id', $select, $params);
        $count = 0;
        if ($ids) {
            list($insql, $inparams) = $DB->get_in_or_equal($ids, SQL_PARAMS_NAMED);
            $inparams['expired'] = 'expired';
            $inparams['now'] = $now;
            $DB->execute(
                "UPDATE {local_nexpass_entitlement}
                    SET status = :expired, timemodified = :now
                  WHERE id {$insql}",
                $inparams
            );
            $count = count($ids);
        }
        pass::expire_all_overdue();
        return $count;
    }

    /**
     * Grant entitlements after a successful payment (idempotent on payment id).
     *
     * @param int $userid
     * @param string $sku
     * @param int $paymentid
     * @return \stdClass Summary pass record (or synthetic for course)
     */
    public static function grant_from_sku(int $userid, string $sku, int $paymentid): \stdClass {
        global $DB;

        $sku = catalog::normalise_sku($sku);
        if (!catalog::is_valid_sku($sku)) {
            throw new \moodle_exception('invalidplan', 'local_nexpass');
        }

        $existing = $DB->get_record('local_nexpass_pass', ['paymentid' => $paymentid]);
        if ($existing) {
            // Ensure entitlements exist (re-entrant).
            if (!$DB->record_exists('local_nexpass_entitlement', ['paymentid' => $paymentid])) {
                self::write_entitlements($userid, $sku, $paymentid, (int) $existing->timestart, (int) $existing->timeend);
            }
            return $existing;
        }

        // Already granted entitlements without pass (course lifetime)?
        $ents = $DB->get_records('local_nexpass_entitlement', ['paymentid' => $paymentid], 'id ASC', '*', 0, 1);
        if ($ents) {
            $first = reset($ents);
            return (object) [
                'id' => 0,
                'userid' => $userid,
                'plan' => $sku,
                'paymentid' => $paymentid,
                'timestart' => $first->timestart,
                'timeend' => $first->timeend,
                'status' => 'active',
            ];
        }

        $info = catalog::parse_sku($sku);
        $now = time();
        $duration = catalog::duration_seconds($sku);

        if ($info['type'] === 'course') {
            $timestart = $now;
            $timeend = 0; // Lifetime.
            self::write_entitlements($userid, $sku, $paymentid, $timestart, $timeend);
            self::enrol_course($userid, (int) $info['courseid']);
            // Lightweight summary pass with timeend=0 so UI can show "lifetime".
            $record = (object) [
                'userid' => $userid,
                'plan' => $sku,
                'paymentid' => $paymentid,
                'timestart' => $timestart,
                'timeend' => 0,
                'status' => 'active',
                'timecreated' => $now,
                'timemodified' => $now,
            ];
            $record->id = $DB->insert_record('local_nexpass_pass', $record);
            return $record;
        }

        // Stack renewals per primary product.
        $primary = $info['product'];
        $active = self::get_active($userid, $primary);
        $timestart = $active ? max($now, (int) $active->timeend) : $now;
        $timeend = $timestart + $duration;

        self::write_entitlements($userid, $sku, $paymentid, $timestart, $timeend);

        $record = (object) [
            'userid' => $userid,
            'plan' => $sku,
            'paymentid' => $paymentid,
            'timestart' => $timestart,
            'timeend' => $timeend,
            'status' => 'active',
            'timecreated' => $now,
            'timemodified' => $now,
        ];
        $record->id = $DB->insert_record('local_nexpass_pass', $record);
        return $record;
    }

    /**
     * Insert entitlement rows for a payment.
     *
     * @param int $userid
     * @param string $sku
     * @param int $paymentid
     * @param int $timestart
     * @param int $timeend
     */
    private static function write_entitlements(
        int $userid,
        string $sku,
        int $paymentid,
        int $timestart,
        int $timeend
    ): void {
        global $DB;

        $now = time();
        foreach (catalog::products_granted($sku) as $product) {
            if ($DB->record_exists('local_nexpass_entitlement', [
                'paymentid' => $paymentid,
                'product' => $product,
            ])) {
                continue;
            }
            $DB->insert_record('local_nexpass_entitlement', (object) [
                'userid' => $userid,
                'product' => $product,
                'sku' => $sku,
                'paymentid' => $paymentid,
                'timestart' => $timestart,
                'timeend' => $timeend,
                'status' => 'active',
                'timecreated' => $now,
                'timemodified' => $now,
            ]);
        }
    }

    /**
     * Enrol buyer into a Moodle course via manual enrol.
     *
     * @param int $userid
     * @param int $courseid
     */
    public static function enrol_course(int $userid, int $courseid): void {
        global $CFG, $DB;

        require_once($CFG->libdir . '/enrollib.php');

        $course = $DB->get_record('course', ['id' => $courseid], '*', MUST_EXIST);
        $context = \context_course::instance($courseid);

        if (is_enrolled($context, $userid, '', true)) {
            return;
        }

        $enrol = enrol_get_plugin('manual');
        if (!$enrol) {
            debugging('NexPass: manual enrol plugin missing; cannot enrol into course ' . $courseid, DEBUG_DEVELOPER);
            return;
        }

        $instances = enrol_get_instances($courseid, true);
        $instance = null;
        foreach ($instances as $inst) {
            if ($inst->enrol === 'manual') {
                $instance = $inst;
                break;
            }
        }
        if (!$instance) {
            // Create a manual enrol instance if none exists.
            $instanceid = $enrol->add_default_instance($course);
            if (!$instanceid) {
                $instanceid = $enrol->add_instance($course, [
                    'status' => ENROL_INSTANCE_ENABLED,
                    'roleid' => $enrol->get_config('roleid') ?: 5,
                ]);
            }
            $instance = $DB->get_record('enrol', ['id' => $instanceid], '*', MUST_EXIST);
        }

        $roleid = (int) ($instance->roleid ?: 5); // Student.
        $enrol->enrol_user($instance, $userid, $roleid, time(), 0, ENROL_USER_ACTIVE);
    }
}
