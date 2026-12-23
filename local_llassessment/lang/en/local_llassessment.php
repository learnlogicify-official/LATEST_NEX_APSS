<?php
// This file is part of Moodle - http://moodle.org/
//
// Moodle is free software: you can redistribute it and/or modify
// it under the terms of the GNU General Public License as published by
// the Free Software Foundation, either version 3 of the License, or
// (at your option) any later version.
//
// Moodle is distributed in the hope that it will be useful,
// but WITHOUT ANY WARRANTY; without even the implied warranty of
// MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE.  See the
// GNU General Public License for more details.
//
// You should have received a copy of the GNU General Public License
// along with Moodle.  If not, see <http://www.gnu.org/licenses/>.

/**
 * Language strings for local_llassessment.
 *
 * @package    local_llassessment
 * @copyright  2026 Nex Academy
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

defined('MOODLE_INTERNAL') || die();

$string['pluginname'] = 'LL Assessment Arena';
$string['arenaheading'] = 'Assessment arena';
$string['arenaheading_desc'] = 'Modern LeetCode-style quiz attempt UI. Works while RemUI (or any theme) stays selected.';
$string['enablearena'] = 'Enable assessment arena';
$string['enablearena_desc'] = 'Transform quiz attempt pages into a full-bleed split-pane arena. Hides site Navigation blocks on attempt pages.';
$string['colormode'] = 'Arena colour mode';
$string['colormode_desc'] = 'Default appearance for the assessment arena.';
$string['colormode_light'] = 'Light';
$string['colormode_dark'] = 'Dark';
$string['colormode_auto'] = 'System preference';
$string['brandcolor'] = 'Arena accent colour';
$string['brandcolor_desc'] = 'Primary accent for current question and CTAs.';
$string['questions'] = 'Questions';
$string['finishattempt'] = 'Submit assessment';
$string['toggletheme'] = 'Toggle colour mode';
$string['backtocourse'] = 'Back to course';
$string['assessmentlabel'] = 'Assessment';
$string['jumpto'] = 'Jump to';
$string['sectionoutline'] = 'Question outline';
$string['sectioncol'] = 'Section';
$string['questiontypes'] = 'Question types';
$string['markscol'] = 'Marks';
$string['outlinetotal'] = 'Total';
$string['testdetails'] = 'Test details';
$string['detailstart'] = 'Starts';
$string['detailend'] = 'Ends';
$string['detailtimelimit'] = 'Time limit';
$string['detailattempts'] = 'Attempts allowed';
$string['detailnavigation'] = 'Navigation';
$string['detailnavsequential'] = 'Sequential';
$string['detailnavfree'] = 'Free navigation';
$string['detailnavsequentialnote'] = 'Questions must be answered in order. You cannot jump ahead or freely return to earlier questions.';
$string['detailnavfreenote'] = 'You can move between questions in any order during the attempt.';
$string['detailpassgrade'] = 'Pass grade';
$string['detailnexproctor'] = 'This assessment is monitored by NexProctor ({$a}).';
$string['proctorcamera'] = 'camera';
$string['proctormic'] = 'microphone';
$string['proctorscreen'] = 'screen';
$string['proctorfullscreen'] = 'fullscreen';
$string['proctormonitor'] = 'single-monitor check';
$string['proctorface'] = 'face detection';
$string['proctornoise'] = 'noise detection';
$string['proctortab'] = 'tab-switch detection';
$string['proctorattention'] = 'attention checks';
$string['sectiondefault'] = 'Section {$a}';
$string['qtypecoding'] = 'Coding';
$string['qtypemultichoice'] = 'Multiple choice';
$string['qtypetruefalse'] = 'True/False';
$string['qtypeshortanswer'] = 'Short answer';
$string['qtypenumerical'] = 'Numerical';
$string['qtypematch'] = 'Matching';
$string['qtypeessay'] = 'Essay';
$string['qtyperandom'] = 'Random';
$string['qtypeother'] = 'Other';
$string['privacy:metadata'] = 'The LL Assessment Arena plugin stores no personal data.';
$string['llassessment:runcustomtest'] = 'Run custom CodeRunner testcases in the assessment arena';
$string['customtestnocoderunner'] = 'CodeRunner is not installed; custom tests are unavailable.';
$string['customtestfinished'] = 'Custom tests are only available during an in-progress attempt.';
$string['customtestemptyanswer'] = 'Write some code before running a custom test.';
$string['customtesttoolarge'] = 'Custom test input is too large.';
$string['customtestbadslot'] = 'Could not find that question in this attempt.';
$string['customtestnotcoderunner'] = 'Custom tests are only available for CodeRunner questions.';
$string['customtestrunfailed'] = 'Custom test failed to run.';
$string['customtestsandbox'] = 'Sandbox error while running the custom test.';
$string['customtestsyntax'] = 'Compilation / syntax error.';
$string['customtestcombinator'] = 'Combinator template error.';
$string['customtestruntime'] = 'Runtime error during custom test.';
$string['customtestpassed'] = 'Passed custom test';
$string['customtestfailed'] = 'Failed custom test';
$string['customtestdone'] = 'Custom test finished';
$string['customtestrate'] = 'Too many custom test runs. Please wait and try again.';
$string['videosolution'] = 'Video Solution';
$string['videosolutionempty'] = 'No video solution is available for this question.';
$string['videosolutionhint'] = 'Watch the walkthrough for this problem.';


