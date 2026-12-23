<?php
namespace quizaccess_nexproctor\privacy;

defined('MOODLE_INTERNAL') || die();

/**
 * Privacy — settings only, no personal data.
 */
class provider implements \core_privacy\local\metadata\null_provider {
    public static function get_reason(): string {
        return 'privacy:metadata';
    }
}
