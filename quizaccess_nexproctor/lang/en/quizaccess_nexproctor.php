<?php
defined('MOODLE_INTERNAL') || die();

$string['pluginname'] = 'NexProctor';
$string['nexproctordescription'] = 'This quiz is monitored by NexProctor (camera, microphone, screen, and behaviour checks).';
$string['preflightrequired'] = 'Complete the <a href="{$a}">NexProctor security check</a> before attempting this quiz.';
$string['enable'] = 'Enable NexProctor';
$string['enable_help'] = 'Require proctoring preflight and continuous monitoring during attempts.';
$string['requirecamera'] = 'Require webcam';
$string['requiremic'] = 'Require microphone';
$string['requirescreenshare'] = 'Require screen sharing';
$string['requirefullscreen'] = 'Enforce fullscreen';
$string['blockmultimonitor'] = 'Block multiple monitors';
$string['detectfaces'] = 'Detect no-face / multi-face';
$string['detectnoise'] = 'Detect and record loud noise / speech';
$string['detecttabswitch'] = 'Detect tab switch and capture screen';
$string['detectattention'] = 'Attention monitoring (head / face position)';
$string['photoonviolation'] = 'Capture photo on violations';
$string['heartbeatsecs'] = 'Heartbeat snapshot interval (seconds)';
$string['heartbeatsecs_invalid'] = 'Interval must be between 15 and 300 seconds.';
$string['nexproctor:ignoreproctoring'] = 'Ignore NexProctor requirements (teachers)';
$string['privacy:metadata'] = 'The NexProctor quiz access rule stores only per-quiz configuration, not personal data.';
