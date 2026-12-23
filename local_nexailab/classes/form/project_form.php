<?php
// This file is part of Moodle - http://moodle.org/
/**
 * Capstone project workspace form.
 *
 * @package    local_nexailab
 * @copyright  2026 Nex Academy
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

namespace local_nexailab\form;

defined('MOODLE_INTERNAL') || die();

global $CFG;
require_once($CFG->libdir . '/formslib.php');

use local_nexailab\local\projects;

/**
 * Evidence form: milestones, prompt log, unhappy path proof and walkthrough.
 */
class project_form extends \moodleform {

    /**
     * File manager options shared with the page that saves the files.
     *
     * @return array
     */
    public static function filemanager_options(): array {
        return [
            'subdirs' => 0,
            'maxfiles' => 6,
            'maxbytes' => 10 * 1024 * 1024,
            'accepted_types' => ['image', '.pdf', '.txt', '.md', '.zip', '.mp4'],
        ];
    }

    protected function definition() {
        $mform = $this->_form;

        $mform->addElement('header', 'milestoneshdr', get_string('milestones_label', 'local_nexailab'));
        foreach (projects::MILESTONES as $key) {
            $mform->addElement('advcheckbox', 'ms_' . $key, '', get_string('milestone_' . $key, 'local_nexailab'));
            $mform->setType('ms_' . $key, PARAM_BOOL);
        }

        $mform->addElement('header', 'promptloghdr', get_string('promptlog', 'local_nexailab'));
        $mform->addElement('textarea', 'promptlog', '', ['rows' => 12, 'cols' => 80, 'class' => 'w-100']);
        $mform->setType('promptlog', PARAM_TEXT);
        $mform->addElement('static', 'promptloghelp', '', get_string('promptlog_help', 'local_nexailab'));

        $mform->addElement('header', 'unhappyhdr', get_string('unhappyproof', 'local_nexailab'));
        $mform->addElement('static', 'unhappyhelp', '', get_string('unhappyproof_help', 'local_nexailab'));
        foreach (projects::UNHAPPY as $key) {
            $mform->addElement('textarea', 'unhappy_' . $key, get_string('unhappy_' . $key, 'local_nexailab'),
                ['rows' => 3, 'cols' => 80, 'class' => 'w-100']);
            $mform->setType('unhappy_' . $key, PARAM_TEXT);
            $mform->addElement('static', 'unhappy_' . $key . '_help', '', get_string('unhappy_' . $key . '_help', 'local_nexailab'));
        }
        $mform->addElement('filemanager', 'unhappyproof_filemanager', get_string('unhappyproof', 'local_nexailab'),
            null, self::filemanager_options());

        $mform->addElement('header', 'walkthroughhdr', get_string('std_walkthrough', 'local_nexailab'));
        $mform->addElement('text', 'walkthroughurl', get_string('walkthroughurl', 'local_nexailab'), ['size' => 70]);
        $mform->setType('walkthroughurl', PARAM_URL);
        $mform->addElement('static', 'walkthroughurlhelp', '', get_string('walkthroughurl_help', 'local_nexailab'));
        $mform->addElement('textarea', 'readme', get_string('readme', 'local_nexailab'),
            ['rows' => 8, 'cols' => 80, 'class' => 'w-100']);
        $mform->setType('readme', PARAM_TEXT);
        $mform->addElement('static', 'readmehelp', '', get_string('readme_help', 'local_nexailab'));
        $mform->addElement('text', 'repourl', get_string('repourl', 'local_nexailab'), ['size' => 70]);
        $mform->setType('repourl', PARAM_URL);
        $mform->addElement('text', 'demourl', get_string('demourl', 'local_nexailab'), ['size' => 70]);
        $mform->setType('demourl', PARAM_URL);

        $mform->addElement('hidden', 'trackid');
        $mform->setType('trackid', PARAM_INT);

        $buttons = [
            $mform->createElement('submit', 'savedraft', get_string('savedraft', 'local_nexailab')),
            $mform->createElement('submit', 'submitreview', get_string('submitforreview', 'local_nexailab')),
        ];
        $mform->addGroup($buttons, 'buttonar', '', ' ', false);
        $mform->closeHeaderBefore('buttonar');
    }

    /**
     * Link fields must be http(s) links.
     *
     * @param array $data
     * @param array $files
     * @return array
     */
    public function validation($data, $files) {
        $errors = parent::validation($data, $files);
        foreach (['walkthroughurl', 'repourl', 'demourl'] as $field) {
            $value = trim((string) ($data[$field] ?? ''));
            if ($value !== '' && !preg_match('#^https?://\S+$#i', $value)) {
                $errors[$field] = get_string('missing_url', 'local_nexailab');
            }
        }
        return $errors;
    }
}
