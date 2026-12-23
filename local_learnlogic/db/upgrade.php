<?php
// This file is part of Moodle - http://moodle.org/
/**
 * Upgrade steps for local_learnlogic.
 *
 * @package    local_learnlogic
 * @copyright  2026 Nex Academy
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

defined('MOODLE_INTERNAL') || die();

/**
 * @param int $oldversion
 * @return bool
 */
function xmldb_local_learnlogic_upgrade($oldversion) {
    global $DB;

    $dbman = $DB->get_manager();

    if ($oldversion < 2026080424) {
        $table = new xmldb_table('local_learnlogic_problem');
        $field = new xmldb_field('sourcequestionid', XMLDB_TYPE_INTEGER, '10', null, XMLDB_NOTNULL, null, '0', 'defaultlanguage');
        if (!$dbman->field_exists($table, $field)) {
            $dbman->add_field($table, $field);
        }
        $index = new xmldb_index('sourceq_ix', XMLDB_INDEX_NOTUNIQUE, ['sourcequestionid']);
        if (!$dbman->index_exists($table, $index)) {
            $dbman->add_index($table, $index);
        }
        upgrade_plugin_savepoint(true, 2026080424, 'local', 'learnlogic');
    }

    if ($oldversion < 2026081300) {
        // Linked CR problems must use live questiontext — drop cached statement duplicates.
        $DB->execute(
            "UPDATE {local_learnlogic_problem}
                SET statement = ''
              WHERE sourcequestionid > 0"
        );
        upgrade_plugin_savepoint(true, 2026081300, 'local', 'learnlogic');
    }

    if ($oldversion < 2026082213) {
        $table = new xmldb_table('local_learnlogic_solution');
        $table->add_field('id', XMLDB_TYPE_INTEGER, '10', null, XMLDB_NOTNULL, XMLDB_SEQUENCE);
        $table->add_field('problemid', XMLDB_TYPE_INTEGER, '10', null, XMLDB_NOTNULL);
        $table->add_field('language', XMLDB_TYPE_CHAR, '40', null, XMLDB_NOTNULL);
        $table->add_field('code', XMLDB_TYPE_TEXT, null, null, null, null);
        $table->add_field('explanation', XMLDB_TYPE_TEXT, null, null, null, null);
        $table->add_field('timemodified', XMLDB_TYPE_INTEGER, '10', null, XMLDB_NOTNULL, null, '0');
        $table->add_key('primary', XMLDB_KEY_PRIMARY, ['id']);
        $table->add_index('prob_lang_uix', XMLDB_INDEX_UNIQUE, ['problemid', 'language']);
        if (!$dbman->table_exists($table)) {
            $dbman->create_table($table);
        }

        $table = new xmldb_table('local_learnlogic_sample_explanation');
        $table->add_field('id', XMLDB_TYPE_INTEGER, '10', null, XMLDB_NOTNULL, XMLDB_SEQUENCE);
        $table->add_field('problemid', XMLDB_TYPE_INTEGER, '10', null, XMLDB_NOTNULL);
        $table->add_field('sampleindex', XMLDB_TYPE_INTEGER, '10', null, XMLDB_NOTNULL, null, '0');
        $table->add_field('explanation', XMLDB_TYPE_TEXT, null, null, null, null);
        $table->add_key('primary', XMLDB_KEY_PRIMARY, ['id']);
        $table->add_index('prob_sample_uix', XMLDB_INDEX_UNIQUE, ['problemid', 'sampleindex']);
        if (!$dbman->table_exists($table)) {
            $dbman->create_table($table);
        }

        upgrade_plugin_savepoint(true, 2026082213, 'local', 'learnlogic');
    }

    if ($oldversion < 2026082217) {
        $table = new xmldb_table('local_learnlogic_tag');
        $field = new xmldb_field('kind', XMLDB_TYPE_CHAR, '20', null, XMLDB_NOTNULL, null, 'topic', 'name');
        if (!$dbman->field_exists($table, $field)) {
            $dbman->add_field($table, $field);
        }
        $index = new xmldb_index('kind_ix', XMLDB_INDEX_NOTUNIQUE, ['kind']);
        if (!$dbman->index_exists($table, $index)) {
            $dbman->add_index($table, $index);
        }
        $DB->execute("UPDATE {local_learnlogic_tag} SET kind = 'topic' WHERE kind IS NULL OR kind = ''");
        upgrade_plugin_savepoint(true, 2026082217, 'local', 'learnlogic');
    }

    if ($oldversion < 2026083114) {
        upgrade_plugin_savepoint(true, 2026083114, 'local', 'learnlogic');
    }

    if ($oldversion < 2026083115) {
        // Legacy linked imports may still have stale local test copies and lang rows.
        $problems = $DB->get_records_select(
            'local_learnlogic_problem',
            'sourcequestionid > 0',
            null,
            'id ASC',
            'id, sourcequestionid, defaultlanguage, statement'
        );
        foreach ($problems as $p) {
            \local_learnlogic\local\importer::ensure_linked_problem_fresh($p, (int) $p->id);
        }
        upgrade_plugin_savepoint(true, 2026083115, 'local', 'learnlogic');
    }

    if ($oldversion < 2026083116) {
        upgrade_plugin_savepoint(true, 2026083116, 'local', 'learnlogic');
    }

    if ($oldversion < 2026083117) {
        upgrade_plugin_savepoint(true, 2026083117, 'local', 'learnlogic');
    }

    if ($oldversion < 2026090503) {
        $table = new xmldb_table('local_learnlogic_lang');
        $template = new xmldb_field('template', XMLDB_TYPE_TEXT, null, null, null, null, null, 'preload');
        if (!$dbman->field_exists($table, $template)) {
            $dbman->add_field($table, $template);
        }
        $enabled = new xmldb_field('enabled', XMLDB_TYPE_INTEGER, '1', null, XMLDB_NOTNULL, null, '1', 'template');
        if (!$dbman->field_exists($table, $enabled)) {
            $dbman->add_field($table, $enabled);
        }
        // Existing language rows stay available in the IDE.
        $DB->set_field_select('local_learnlogic_lang', 'enabled', 1, '1=1');
        upgrade_plugin_savepoint(true, 2026090503, 'local', 'learnlogic');
    }

    if ($oldversion < 2026090521) {
        $table = new xmldb_table('local_learnlogic_editorial_unlock');
        $table->add_field('id', XMLDB_TYPE_INTEGER, '10', null, XMLDB_NOTNULL, XMLDB_SEQUENCE);
        $table->add_field('userid', XMLDB_TYPE_INTEGER, '10', null, XMLDB_NOTNULL);
        $table->add_field('problemid', XMLDB_TYPE_INTEGER, '10', null, XMLDB_NOTNULL);
        $table->add_field('timecreated', XMLDB_TYPE_INTEGER, '10', null, XMLDB_NOTNULL, null, '0');
        $table->add_key('primary', XMLDB_KEY_PRIMARY, ['id']);
        $table->add_index('user_prob_uix', XMLDB_INDEX_UNIQUE, ['userid', 'problemid']);
        $table->add_index('prob_ix', XMLDB_INDEX_NOTUNIQUE, ['problemid']);
        if (!$dbman->table_exists($table)) {
            $dbman->create_table($table);
        }

        $table = new xmldb_table('local_learnlogic_discussion');
        $table->add_field('id', XMLDB_TYPE_INTEGER, '10', null, XMLDB_NOTNULL, XMLDB_SEQUENCE);
        $table->add_field('problemid', XMLDB_TYPE_INTEGER, '10', null, XMLDB_NOTNULL);
        $table->add_field('userid', XMLDB_TYPE_INTEGER, '10', null, XMLDB_NOTNULL);
        $table->add_field('parentid', XMLDB_TYPE_INTEGER, '10', null, XMLDB_NOTNULL, null, '0');
        $table->add_field('body', XMLDB_TYPE_TEXT, null, null, XMLDB_NOTNULL);
        $table->add_field('timecreated', XMLDB_TYPE_INTEGER, '10', null, XMLDB_NOTNULL, null, '0');
        $table->add_field('timemodified', XMLDB_TYPE_INTEGER, '10', null, XMLDB_NOTNULL, null, '0');
        $table->add_key('primary', XMLDB_KEY_PRIMARY, ['id']);
        $table->add_index('prob_time_ix', XMLDB_INDEX_NOTUNIQUE, ['problemid', 'timecreated']);
        $table->add_index('user_ix', XMLDB_INDEX_NOTUNIQUE, ['userid']);
        $table->add_index('parent_ix', XMLDB_INDEX_NOTUNIQUE, ['parentid']);
        if (!$dbman->table_exists($table)) {
            $dbman->create_table($table);
        }

        upgrade_plugin_savepoint(true, 2026090521, 'local', 'learnlogic');
    }

    if ($oldversion < 2026090522) {
        $table = new xmldb_table('local_learnlogic_discussion');
        if ($dbman->table_exists($table)) {
            $title = new xmldb_field('title', XMLDB_TYPE_CHAR, '160', null, XMLDB_NOTNULL, null, '', 'parentid');
            if (!$dbman->field_exists($table, $title)) {
                $dbman->add_field($table, $title);
            }
            $upvotes = new xmldb_field('upvotes', XMLDB_TYPE_INTEGER, '10', null, XMLDB_NOTNULL, null, '0', 'body');
            if (!$dbman->field_exists($table, $upvotes)) {
                $dbman->add_field($table, $upvotes);
            }
            $voteix = new xmldb_index('upvotes_ix', XMLDB_INDEX_NOTUNIQUE, ['problemid', 'upvotes']);
            if (!$dbman->index_exists($table, $voteix)) {
                $dbman->add_index($table, $voteix);
            }
        }

        $votetable = new xmldb_table('local_learnlogic_discussion_vote');
        $votetable->add_field('id', XMLDB_TYPE_INTEGER, '10', null, XMLDB_NOTNULL, XMLDB_SEQUENCE);
        $votetable->add_field('userid', XMLDB_TYPE_INTEGER, '10', null, XMLDB_NOTNULL);
        $votetable->add_field('postid', XMLDB_TYPE_INTEGER, '10', null, XMLDB_NOTNULL);
        $votetable->add_field('value', XMLDB_TYPE_INTEGER, '2', null, XMLDB_NOTNULL, null, '1');
        $votetable->add_field('timecreated', XMLDB_TYPE_INTEGER, '10', null, XMLDB_NOTNULL, null, '0');
        $votetable->add_key('primary', XMLDB_KEY_PRIMARY, ['id']);
        $votetable->add_index('user_post_uix', XMLDB_INDEX_UNIQUE, ['userid', 'postid']);
        $votetable->add_index('post_ix', XMLDB_INDEX_NOTUNIQUE, ['postid']);
        if (!$dbman->table_exists($votetable)) {
            $dbman->create_table($votetable);
        }

        upgrade_plugin_savepoint(true, 2026090522, 'local', 'learnlogic');
    }

    return true;
}
