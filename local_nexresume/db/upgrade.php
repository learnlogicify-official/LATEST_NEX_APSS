<?php
// This file is part of Moodle - http://moodle.org/
/**
 * Upgrade steps for local_nexresume.
 *
 * @package    local_nexresume
 * @copyright  2026 Nex Academy
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

defined('MOODLE_INTERNAL') || die();

/**
 * @param int $oldversion
 * @return bool
 */
function xmldb_local_nexresume_upgrade(int $oldversion): bool {
    global $DB;

    $dbman = $DB->get_manager();

    if ($oldversion < 2026092103) {
        $table = new xmldb_table('local_nexresume_doc');
        $field = new xmldb_field('contentjson', XMLDB_TYPE_TEXT, 'big', null, null, null, null);
        if ($dbman->table_exists($table) && $dbman->field_exists($table, $field)) {
            $dbman->change_field_type($table, $field);
        }
        upgrade_plugin_savepoint(true, 2026092103, 'local', 'nexresume');
    }

    return true;
}
