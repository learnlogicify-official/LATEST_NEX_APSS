<?php
// This file is part of Moodle - http://moodle.org/
/**
 * Upgrade steps for local_nexpass.
 *
 * @package    local_nexpass
 * @copyright  2026 Nex Academy
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

defined('MOODLE_INTERNAL') || die();

/**
 * @param int $oldversion
 * @return bool
 */
function xmldb_local_nexpass_upgrade($oldversion) {
    global $DB;

    $dbman = $DB->get_manager();

    if ($oldversion < 2026120500) {
        // Widen payment.plan.
        $table = new xmldb_table('local_nexpass_payment');
        $field = new xmldb_field('plan', XMLDB_TYPE_CHAR, '64', null, XMLDB_NOTNULL, null, 'platform_monthly');
        if ($dbman->field_exists($table, $field)) {
            $dbman->change_field_precision($table, $field);
            $dbman->change_field_default($table, $field);
        }

        // Widen pass.plan.
        $table = new xmldb_table('local_nexpass_pass');
        $field = new xmldb_field('plan', XMLDB_TYPE_CHAR, '64', null, XMLDB_NOTNULL, null, 'platform_monthly');
        if ($dbman->field_exists($table, $field)) {
            $dbman->change_field_precision($table, $field);
            $dbman->change_field_default($table, $field);
        }

        // Entitlement table.
        $table = new xmldb_table('local_nexpass_entitlement');
        if (!$dbman->table_exists($table)) {
            $table->add_field('id', XMLDB_TYPE_INTEGER, '10', null, XMLDB_NOTNULL, XMLDB_SEQUENCE);
            $table->add_field('userid', XMLDB_TYPE_INTEGER, '10', null, XMLDB_NOTNULL, null, '0');
            $table->add_field('product', XMLDB_TYPE_CHAR, '64', null, XMLDB_NOTNULL, null, '');
            $table->add_field('sku', XMLDB_TYPE_CHAR, '64', null, XMLDB_NOTNULL, null, '');
            $table->add_field('paymentid', XMLDB_TYPE_INTEGER, '10', null, XMLDB_NOTNULL, null, '0');
            $table->add_field('timestart', XMLDB_TYPE_INTEGER, '10', null, XMLDB_NOTNULL, null, '0');
            $table->add_field('timeend', XMLDB_TYPE_INTEGER, '10', null, XMLDB_NOTNULL, null, '0');
            $table->add_field('status', XMLDB_TYPE_CHAR, '20', null, XMLDB_NOTNULL, null, 'active');
            $table->add_field('timecreated', XMLDB_TYPE_INTEGER, '10', null, XMLDB_NOTNULL, null, '0');
            $table->add_field('timemodified', XMLDB_TYPE_INTEGER, '10', null, XMLDB_NOTNULL, null, '0');
            $table->add_key('primary', XMLDB_KEY_PRIMARY, ['id']);
            $table->add_index('user_product_status_ix', XMLDB_INDEX_NOTUNIQUE, ['userid', 'product', 'status']);
            $table->add_index('status_end_ix', XMLDB_INDEX_NOTUNIQUE, ['status', 'timeend']);
            $table->add_index('payment_ix', XMLDB_INDEX_NOTUNIQUE, ['paymentid']);
            $dbman->create_table($table);
        }

        // Migrate legacy monthly/yearly → platform_*.
        $DB->execute("UPDATE {local_nexpass_payment} SET plan = 'platform_monthly' WHERE plan = 'monthly'");
        $DB->execute("UPDATE {local_nexpass_payment} SET plan = 'platform_yearly' WHERE plan = 'yearly'");
        $DB->execute("UPDATE {local_nexpass_pass} SET plan = 'platform_monthly' WHERE plan = 'monthly'");
        $DB->execute("UPDATE {local_nexpass_pass} SET plan = 'platform_yearly' WHERE plan = 'yearly'");

        // Seed platform entitlements from existing passes.
        $passes = $DB->get_records('local_nexpass_pass');
        $now = time();
        foreach ($passes as $pass) {
            if ($DB->record_exists('local_nexpass_entitlement', ['paymentid' => $pass->paymentid, 'product' => 'platform'])) {
                continue;
            }
            $DB->insert_record('local_nexpass_entitlement', (object) [
                'userid' => $pass->userid,
                'product' => 'platform',
                'sku' => $pass->plan,
                'paymentid' => $pass->paymentid,
                'timestart' => $pass->timestart,
                'timeend' => $pass->timeend,
                'status' => $pass->status,
                'timecreated' => $pass->timecreated ?: $now,
                'timemodified' => $now,
            ]);
            // Bundle free products for active platform passes.
            if ($pass->status === 'active') {
                foreach (['contest', 'portfolio', 'resume', 'codelab', 'practice', 'interview'] as $product) {
                    if ($DB->record_exists('local_nexpass_entitlement', [
                        'paymentid' => $pass->paymentid,
                        'product' => $product,
                    ])) {
                        continue;
                    }
                    $DB->insert_record('local_nexpass_entitlement', (object) [
                        'userid' => $pass->userid,
                        'product' => $product,
                        'sku' => $pass->plan,
                        'paymentid' => $pass->paymentid,
                        'timestart' => $pass->timestart,
                        'timeend' => $pass->timeend,
                        'status' => $pass->status,
                        'timecreated' => $now,
                        'timemodified' => $now,
                    ]);
                }
            }
        }

        // Copy legacy price settings into platform_* keys if unset.
        foreach (['actual', 'discounted', 'percent'] as $suffix) {
            $oldm = get_config('local_nexpass', 'monthly' . $suffix);
            $oldy = get_config('local_nexpass', 'yearly' . $suffix);
            if ($oldm !== false && get_config('local_nexpass', 'platform_monthly' . $suffix) === false) {
                set_config('platform_monthly' . $suffix, $oldm, 'local_nexpass');
            }
            if ($oldy !== false && get_config('local_nexpass', 'platform_yearly' . $suffix) === false) {
                set_config('platform_yearly' . $suffix, $oldy, 'local_nexpass');
            }
        }

        upgrade_plugin_savepoint(true, 2026120500, 'local', 'nexpass');
    }

    return true;
}
