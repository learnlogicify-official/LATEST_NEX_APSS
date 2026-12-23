<?php
// This file is part of Moodle - http://moodle.org/
/**
 * Upgrade steps for local_nexcontest.
 *
 * @package   local_nexcontest
 * @copyright 2026 NexAcademy
 * @license   http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

defined('MOODLE_INTERNAL') || die();

/**
 * @param int $oldversion
 * @return bool
 */
function xmldb_local_nexcontest_upgrade($oldversion) {
    global $DB;

    $dbman = $DB->get_manager();

    if ($oldversion < 2026091001) {
        $table = new xmldb_table('local_nexcontest_entrant');
        $field = new xmldb_field('score', XMLDB_TYPE_INTEGER, '10', null, XMLDB_NOTNULL, null, '0', 'solved');
        if (!$dbman->field_exists($table, $field)) {
            $dbman->add_field($table, $field);
        }

        $oldindex = new xmldb_index('standings_ix', XMLDB_INDEX_NOTUNIQUE, ['contestid', 'solved', 'penalty', 'lasacceptedat']);
        if ($dbman->index_exists($table, $oldindex)) {
            $dbman->drop_index($table, $oldindex);
        }
        $newindex = new xmldb_index('standings_ix', XMLDB_INDEX_NOTUNIQUE, ['contestid', 'score', 'penalty', 'lasacceptedat']);
        if (!$dbman->index_exists($table, $newindex)) {
            $dbman->add_index($table, $newindex);
        }

        // Seed contest problem points from LearnLogic difficulty (skip custom overrides > 1 already set later).
        if ($dbman->table_exists('local_learnlogic_problem')) {
            $rows = $DB->get_records_sql(
                "SELECT cp.id, cp.points, lp.difficulty
                   FROM {local_nexcontest_problem} cp
                   JOIN {local_learnlogic_problem} lp ON lp.id = cp.problemid"
            );
            foreach ($rows as $row) {
                // Only replace legacy default of 1 so manual overrides survive re-upgrade edge cases.
                if ((int) $row->points !== 1) {
                    continue;
                }
                $pts = \local_nexcontest\local\problems::points_for_difficulty((string) $row->difficulty);
                if ($pts !== 1) {
                    $DB->set_field('local_nexcontest_problem', 'points', $pts, ['id' => (int) $row->id]);
                }
            }
        }

        // Recompute cached score/rank for all contests that have entrants.
        $contestids = $DB->get_fieldset_sql('SELECT DISTINCT contestid FROM {local_nexcontest_entrant}');
        foreach ($contestids as $cid) {
            $uids = $DB->get_fieldset_select('local_nexcontest_entrant', 'userid', 'contestid = ?', [(int) $cid]);
            foreach ($uids as $uid) {
                \local_nexcontest\local\standings::recompute_entrant((int) $cid, (int) $uid);
            }
        }

        upgrade_plugin_savepoint(true, 2026091001, 'local', 'nexcontest');
    }

    if ($oldversion < 2026092202) {
        $table = new xmldb_table('local_nexcontest_contest');
        $field = new xmldb_field('blockclipboard', XMLDB_TYPE_INTEGER, '1', null, XMLDB_NOTNULL, null, '0', 'shieldenabled');
        if (!$dbman->field_exists($table, $field)) {
            $dbman->add_field($table, $field);
        }
        upgrade_plugin_savepoint(true, 2026092202, 'local', 'nexcontest');
    }

    if ($oldversion < 2026092501) {
        $subtable = new xmldb_table('local_nexcontest_submission');

        $fields = [
            new xmldb_field('voided', XMLDB_TYPE_INTEGER, '1', null, XMLDB_NOTNULL, null, '0', 'penaltywaived'),
            new xmldb_field('voidreason', XMLDB_TYPE_CHAR, '255', null, XMLDB_NOTNULL, null, '', 'voided'),
            new xmldb_field('voidedby', XMLDB_TYPE_INTEGER, '10', null, XMLDB_NOTNULL, null, '0', 'voidreason'),
            new xmldb_field('voidedat', XMLDB_TYPE_INTEGER, '10', null, XMLDB_NOTNULL, null, '0', 'voidedby'),
            new xmldb_field('aiscore', XMLDB_TYPE_NUMBER, '10', null, XMLDB_NOTNULL, null, '0', 'voidedat'),
            new xmldb_field('aiflags', XMLDB_TYPE_TEXT, 'big', null, null, null, null, 'aiscore'),
        ];
        // Number field decimals via setDecimals after construct.
        $fields[4]->setDecimals(2);
        foreach ($fields as $field) {
            if (!$dbman->field_exists($subtable, $field)) {
                $dbman->add_field($subtable, $field);
            }
        }
        $voidix = new xmldb_index('voided_ix', XMLDB_INDEX_NOTUNIQUE, ['contestid', 'voided']);
        if (!$dbman->index_exists($subtable, $voidix)) {
            $dbman->add_index($subtable, $voidix);
        }

        $plag = new xmldb_table('local_nexcontest_plagmatch');
        $plag->add_field('id', XMLDB_TYPE_INTEGER, '10', null, XMLDB_NOTNULL, XMLDB_SEQUENCE, null);
        $plag->add_field('contestid', XMLDB_TYPE_INTEGER, '10', null, XMLDB_NOTNULL, null, '0');
        $plag->add_field('problemid', XMLDB_TYPE_INTEGER, '10', null, XMLDB_NOTNULL, null, '0');
        $plag->add_field('submissionida', XMLDB_TYPE_INTEGER, '10', null, XMLDB_NOTNULL, null, '0');
        $plag->add_field('submissionidb', XMLDB_TYPE_INTEGER, '10', null, XMLDB_NOTNULL, null, '0');
        $plag->add_field('userida', XMLDB_TYPE_INTEGER, '10', null, XMLDB_NOTNULL, null, '0');
        $plag->add_field('useridb', XMLDB_TYPE_INTEGER, '10', null, XMLDB_NOTNULL, null, '0');
        $plag->add_field('similarity', XMLDB_TYPE_NUMBER, '10', null, XMLDB_NOTNULL, null, '0');
        $plag->getField('similarity')->setDecimals(2);
        $plag->add_field('algorithm', XMLDB_TYPE_CHAR, '40', null, XMLDB_NOTNULL, null, 'token_jaccard');
        $plag->add_field('status', XMLDB_TYPE_CHAR, '20', null, XMLDB_NOTNULL, null, 'open');
        $plag->add_field('reviewedby', XMLDB_TYPE_INTEGER, '10', null, XMLDB_NOTNULL, null, '0');
        $plag->add_field('reviewedat', XMLDB_TYPE_INTEGER, '10', null, XMLDB_NOTNULL, null, '0');
        $plag->add_field('timecreated', XMLDB_TYPE_INTEGER, '10', null, XMLDB_NOTNULL, null, '0');
        $plag->add_key('primary', XMLDB_KEY_PRIMARY, ['id']);
        $plag->add_index('pair_uix', XMLDB_INDEX_UNIQUE, ['contestid', 'submissionida', 'submissionidb']);
        $plag->add_index('contest_status_ix', XMLDB_INDEX_NOTUNIQUE, ['contestid', 'status', 'similarity']);
        $plag->add_index('contest_prob_ix', XMLDB_INDEX_NOTUNIQUE, ['contestid', 'problemid']);
        if (!$dbman->table_exists($plag)) {
            $dbman->create_table($plag);
        }

        $modlog = new xmldb_table('local_nexcontest_modlog');
        $modlog->add_field('id', XMLDB_TYPE_INTEGER, '10', null, XMLDB_NOTNULL, XMLDB_SEQUENCE, null);
        $modlog->add_field('contestid', XMLDB_TYPE_INTEGER, '10', null, XMLDB_NOTNULL, null, '0');
        $modlog->add_field('actiontype', XMLDB_TYPE_CHAR, '40', null, XMLDB_NOTNULL, null, null);
        $modlog->add_field('targettype', XMLDB_TYPE_CHAR, '40', null, XMLDB_NOTNULL, null, null);
        $modlog->add_field('targetid', XMLDB_TYPE_INTEGER, '10', null, XMLDB_NOTNULL, null, '0');
        $modlog->add_field('payload', XMLDB_TYPE_TEXT, null, null, null, null, null);
        $modlog->add_field('undone', XMLDB_TYPE_INTEGER, '1', null, XMLDB_NOTNULL, null, '0');
        $modlog->add_field('undoesid', XMLDB_TYPE_INTEGER, '10', null, XMLDB_NOTNULL, null, '0');
        $modlog->add_field('userid', XMLDB_TYPE_INTEGER, '10', null, XMLDB_NOTNULL, null, '0');
        $modlog->add_field('timecreated', XMLDB_TYPE_INTEGER, '10', null, XMLDB_NOTNULL, null, '0');
        $modlog->add_key('primary', XMLDB_KEY_PRIMARY, ['id']);
        $modlog->add_index('contest_time_ix', XMLDB_INDEX_NOTUNIQUE, ['contestid', 'timecreated']);
        $modlog->add_index('undone_ix', XMLDB_INDEX_NOTUNIQUE, ['contestid', 'undone']);
        if (!$dbman->table_exists($modlog)) {
            $dbman->create_table($modlog);
        }

        upgrade_plugin_savepoint(true, 2026092501, 'local', 'nexcontest');
    }

    return true;
}
