<?php
// This file is part of Moodle - http://moodle.org/
/**
 * NexProctor quiz access rule.
 *
 * Moodle discovers this via core_component::get_plugin_list_with_class(
 * 'quizaccess', '', 'rule.php') — class must be quizaccess_nexproctor in rule.php.
 *
 * @package    quizaccess_nexproctor
 * @copyright  2026 Nex Academy
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

use mod_quiz\local\access_rule_base;
use mod_quiz\quiz_settings;
use MoodleQuickForm;

defined('MOODLE_INTERNAL') || die();

/**
 * Access rule.
 */
class quizaccess_nexproctor extends access_rule_base {

    /**
     * @param quiz_settings $quizobj
     * @param int $timenow
     * @param bool $canignoretimelimits
     * @return self|null
     */
    public static function make(quiz_settings $quizobj, $timenow, $canignoretimelimits) {
        global $CFG;
        require_once($CFG->dirroot . '/local/nexproctor/lib.php');

        $settings = local_nexproctor_get_quiz_settings((int) $quizobj->get_quizid());
        if (empty($settings->nexproctorenabled)) {
            return null;
        }
        return new self($quizobj, $timenow);
    }

    /**
     * @return string
     */
    public function description() {
        return get_string('nexproctordescription', 'quizaccess_nexproctor');
    }

    /**
     * Access is gated on the attempt page via fullscreen sensor loader.
     * Do not block Start attempt with a separate preflight redirect.
     *
     * @return string|false
     */
    public function prevent_access() {
        return false;
    }

    /**
     * Inject monitor AMD on attempt pages.
     *
     * @param \moodle_page $page
     */
    public function setup_attempt_page($page) {
        global $CFG;
        require_once($CFG->dirroot . '/local/nexproctor/lib.php');
        local_nexproctor_bootstrap_on_attempt();
    }

    /**
     * Quiz settings form fields (Extra restrictions / security section).
     *
     * @param mod_quiz_mod_form $quizform
     * @param MoodleQuickForm $mform
     */
    public static function add_settings_form_fields(mod_quiz_mod_form $quizform, MoodleQuickForm $mform) {
        $mform->addElement('header', 'nexproctorheader', get_string('pluginname', 'quizaccess_nexproctor'));
        $mform->addElement('selectyesno', 'nexproctorenabled', get_string('enable', 'quizaccess_nexproctor'));
        $mform->setDefault('nexproctorenabled', 0);
        $mform->addHelpButton('nexproctorenabled', 'enable', 'quizaccess_nexproctor');

        $fields = [
            'requirecamera', 'requiremic', 'requirescreenshare', 'requirefullscreen',
            'blockmultimonitor', 'detectfaces', 'detectnoise', 'detecttabswitch',
            'detectattention', 'photoonviolation',
        ];
        foreach ($fields as $f) {
            $mform->addElement('selectyesno', $f, get_string($f, 'quizaccess_nexproctor'));
            $mform->setDefault($f, 1);
            $mform->hideIf($f, 'nexproctorenabled', 'eq', 0);
        }
        $mform->addElement('text', 'heartbeatsecs', get_string('heartbeatsecs', 'quizaccess_nexproctor'));
        $mform->setType('heartbeatsecs', PARAM_INT);
        $mform->setDefault('heartbeatsecs', 45);
        $mform->hideIf('heartbeatsecs', 'nexproctorenabled', 'eq', 0);
    }

    /**
     * @param array $errors
     * @param array $data
     * @param array $files
     * @param mod_quiz_mod_form $quizform
     * @return array
     */
    public static function validate_settings_form_fields(
        array $errors,
        array $data,
        $files,
        mod_quiz_mod_form $quizform
    ) {
        if (!empty($data['nexproctorenabled'])) {
            $hb = (int) ($data['heartbeatsecs'] ?? 0);
            if ($hb < 15 || $hb > 300) {
                $errors['heartbeatsecs'] = get_string('heartbeatsecs_invalid', 'quizaccess_nexproctor');
            }
        }
        return $errors;
    }

    /**
     * @param stdClass $quiz
     */
    public static function save_settings($quiz) {
        global $DB;
        $record = $DB->get_record('quizaccess_nexproctor', ['quizid' => $quiz->id]);
        $data = (object) [
            'quizid' => $quiz->id,
            'nexproctorenabled' => (int) ($quiz->nexproctorenabled ?? 0),
            'requirecamera' => (int) ($quiz->requirecamera ?? 1),
            'requiremic' => (int) ($quiz->requiremic ?? 1),
            'requirescreenshare' => (int) ($quiz->requirescreenshare ?? 1),
            'requirefullscreen' => (int) ($quiz->requirefullscreen ?? 1),
            'blockmultimonitor' => (int) ($quiz->blockmultimonitor ?? 1),
            'detectfaces' => (int) ($quiz->detectfaces ?? 1),
            'detectnoise' => (int) ($quiz->detectnoise ?? 1),
            'detecttabswitch' => (int) ($quiz->detecttabswitch ?? 1),
            'detectattention' => (int) ($quiz->detectattention ?? 1),
            'heartbeatsecs' => (int) ($quiz->heartbeatsecs ?? 45),
            'photoonviolation' => (int) ($quiz->photoonviolation ?? 1),
        ];
        if ($record) {
            $data->id = $record->id;
            $DB->update_record('quizaccess_nexproctor', $data);
        } else if (!empty($data->nexproctorenabled)) {
            $DB->insert_record('quizaccess_nexproctor', $data);
        }
    }

    /**
     * @param stdClass $quiz
     */
    public static function delete_settings($quiz) {
        global $DB;
        $DB->delete_records('quizaccess_nexproctor', ['quizid' => $quiz->id]);
    }

    /**
     * @param int $quizid
     * @return array
     */
    public static function get_settings_sql($quizid) {
        return [
            'nexproctor.nexproctorenabled AS nexproctorenabled,
             nexproctor.requirecamera AS requirecamera,
             nexproctor.requiremic AS requiremic,
             nexproctor.requirescreenshare AS requirescreenshare,
             nexproctor.requirefullscreen AS requirefullscreen,
             nexproctor.blockmultimonitor AS blockmultimonitor,
             nexproctor.detectfaces AS detectfaces,
             nexproctor.detectnoise AS detectnoise,
             nexproctor.detecttabswitch AS detecttabswitch,
             nexproctor.detectattention AS detectattention,
             nexproctor.heartbeatsecs AS heartbeatsecs,
             nexproctor.photoonviolation AS photoonviolation',
            'LEFT JOIN {quizaccess_nexproctor} nexproctor ON nexproctor.quizid = quiz.id',
            [],
        ];
    }
}
