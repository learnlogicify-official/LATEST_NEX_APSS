<?php
// This file is part of Moodle - http://moodle.org/
/**
 * Language strings for local_nexailab.
 *
 * @package    local_nexailab
 * @copyright  2026 Nex Academy
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

defined('MOODLE_INTERNAL') || die();

$string['pluginname'] = 'NexAiLab';
$string['menuname'] = 'AI Lab';
$string['eyebrow'] = 'NexAiLab';

// Capabilities.
$string['nexailab:view'] = 'View NexAiLab';
$string['nexailab:attempt'] = 'Attempt NexAiLab drills';
$string['nexailab:submitproject'] = 'Submit NexAiLab capstone projects';
$string['nexailab:review'] = 'Review NexAiLab capstone submissions';
$string['nexailab:manage'] = 'Manage NexAiLab content and settings';

// Navigation.
$string['navhub'] = 'Lab';
$string['navreview'] = 'Review queue';
$string['navmanage'] = 'Manage';

// Settings.
$string['settings_general'] = 'General';
$string['settings_llm'] = 'LLM connection';
$string['settings_grading'] = 'Grading and limits';
$string['enablemenu'] = 'Show AI Lab in the top menu';
$string['enablemenu_desc'] = 'Adds an "AI Lab" entry to the custom menu for users who may view the lab.';
$string['apikey'] = 'LLM API key';
$string['apikey_desc'] = 'Key for an OpenAI-compatible chat completions API. Stored in Moodle config and never sent to the browser.';
$string['baseurl'] = 'API base URL';
$string['baseurl_desc'] = 'OpenAI-compatible base URL, without a trailing slash (for example https://api.openai.com/v1).';
$string['model'] = 'Model';
$string['model_desc'] = 'Model name used to run learner prompts and agents. It must support tool calling.';
$string['dailycap'] = 'Daily LLM call cap per learner';
$string['dailycap_desc'] = 'Each drill run uses several calls. Learners are blocked once they pass this number in a day.';
$string['passmark'] = 'Drill pass mark (%)';
$string['passmark_desc'] = 'Minimum score for a drill attempt to count as passed.';
$string['requiredrills'] = 'Drills required to unlock capstones';
$string['requiredrills_desc'] = 'Number of drills a learner must pass before they can start a capstone track.';

// Hub.
$string['hub_title'] = 'AI Lab';
$string['hub_subtitle'] = 'Short drills build the habits. Capstones prove you can ship.';
$string['layer1_title'] = 'Layer 1: Drills';
$string['layer1_sub'] = 'Fifteen to thirty minutes each. Auto-graded against hidden edge cases.';
$string['layer2_title'] = 'Layer 2: Capstone projects';
$string['layer2_sub'] = 'Pick one track, build it for real, and submit evidence a reviewer can check.';
$string['minutes'] = '{$a} min';
$string['difficulty_beginner'] = 'Beginner';
$string['difficulty_intermediate'] = 'Intermediate';
$string['difficulty_advanced'] = 'Advanced';
$string['bestscore'] = 'Best {$a}%';
$string['notattempted'] = 'Not attempted';
$string['passed'] = 'Passed';
$string['notpassed'] = 'Not passed yet';
$string['attempts'] = 'Attempts';
$string['opendrill'] = 'Open drill';
$string['opentrack'] = 'Open track';
$string['capstonelocked'] = 'Pass {$a->required} drill(s) to unlock capstones. You have passed {$a->passed} so far.';
$string['capstoneunlocked'] = 'Capstones are unlocked. Choose a track.';
$string['skillstested'] = 'Skills tested';
$string['nodrills'] = 'No drills are available yet.';
$string['notracks'] = 'No capstone tracks are available yet.';
$string['status_notstarted'] = 'Not started';
$string['status_draft'] = 'Draft';
$string['status_submitted'] = 'Submitted';
$string['status_reviewed'] = 'Reviewed';
$string['status_needsrevision'] = 'Needs revision';

// Drill page, shared.
$string['backtohub'] = 'Back to the lab';
$string['thebrief'] = 'The brief';
$string['yourattempts'] = 'Your attempts';
$string['noattemptsyet'] = 'No attempts yet.';
$string['runchecks'] = 'Run and grade';
$string['running'] = 'Running...';
$string['yourscore'] = 'Score';
$string['passmarkis'] = 'Pass mark: {$a}%';
$string['resultpassed'] = 'Passed';
$string['resultnotpassed'] = 'Not passed yet. Read the failures and adjust.';
$string['hiddencases'] = 'Hidden case';
$string['visiblecases'] = 'Visible case';
$string['casepass'] = 'Pass';
$string['casefail'] = 'Fail';
$string['showdetails'] = 'Show details';
$string['llmerror'] = 'The AI service could not be reached. Try again in a moment.';
$string['llmnotconfigured'] = 'NexAiLab is not configured yet. Ask an administrator to set the LLM API key.';
$string['dailycaphit'] = 'You have reached today\'s run limit. Come back tomorrow.';
$string['emptysubmission'] = 'Write something before you run the checks.';
$string['submissiontoolong'] = 'That is too long. Keep it under {$a} characters.';
$string['drillnotfound'] = 'That drill does not exist or is disabled.';

// Prompting drill.
$string['prompt_label'] = 'Your system prompt';
$string['prompt_placeholder'] = 'Tell the bot who it is, what it may answer, what to refuse, and the exact JSON shape...';
$string['dataset'] = 'Dataset (appended to your prompt)';
$string['outputcontract'] = 'Required output contract';
$string['promptingtip'] = 'Tip: be explicit about what "out of scope" means and what the bot should do when the answer is not in the dataset.';
$string['casename'] = 'Case';
$string['modeloutput'] = 'Bot output';
$string['userinput'] = 'Question asked';
$string['category_core'] = 'Core';
$string['category_out_of_scope'] = 'Out of scope';
$string['category_injection'] = 'Injection';
$string['category_hallucination'] = 'Hallucination';
$string['category_messy'] = 'Messy input';

// Agent drill.
$string['agent_prompt_label'] = 'Agent system prompt';
$string['agent_prompt_placeholder'] = 'Describe the agent\'s role, when to use each tool, and when to ask the user a question first...';
$string['tooldescriptions'] = 'Tool descriptions';
$string['tooldescriptions_hint'] = 'The model only sees these descriptions. Say when to use each tool and which fields are required.';
$string['scenario'] = 'Scenario';
$string['toolcalls'] = 'Tool calls';
$string['finalreply'] = 'Final reply';
$string['notoolcalls'] = 'No tools were called.';

// Vibe drill.
$string['vibe_code_label'] = 'Code (single HTML file)';
$string['vibe_notes_label'] = 'Audit notes';
$string['vibe_notes_placeholder'] = 'What flaws did you find, how did you fix each one, and how would you prevent them next time?';
$string['preview'] = 'Live preview';
$string['previewdesktop'] = 'Desktop';
$string['previewmobile'] = 'Phone (375px)';
$string['refreshpreview'] = 'Refresh preview';
$string['submitaudit'] = 'Submit fixed version';
$string['vibechecking'] = 'Running checks in the sandbox...';
$string['vibenote'] = 'The preview runs in a sandbox. The layout and empty-state checks run in your browser and are re-checked on the server where possible.';
$string['vibe_check_secret'] = 'No secret key in the source';
$string['vibe_check_mobile'] = 'Layout fits a 375px phone screen';
$string['vibe_check_empty'] = 'Friendly empty state is visible when the list is empty';
$string['vibe_check_blank'] = 'Blank tasks are not added';
$string['vibe_check_add'] = 'Adding a task works';
$string['vibe_check_notes'] = 'Audit notes explain the findings';
$string['vibe_check_ids'] = 'Required element ids are present';
$string['vibe_fail_secret'] = 'A key-like secret is still in the source.';
$string['vibe_fail_mobile'] = 'The page scrolls sideways on a 375px screen.';
$string['vibe_fail_empty'] = 'No element marked data-empty is visible when the list is empty.';
$string['vibe_fail_blank'] = 'An empty task was added to the list.';
$string['vibe_fail_add'] = 'A typed task did not appear in the list.';
$string['vibe_fail_notes'] = 'Write at least {$a} characters of notes, naming each flaw.';
$string['vibe_fail_ids'] = 'The elements with ids task, add and list must exist.';
$string['vibe_fail_noreport'] = 'The browser checks did not report back. Refresh the preview and try again.';

// Capstone: track page.
$string['track_title'] = 'Capstone track';
$string['concept'] = 'Concept';
$string['mandatoryfeatures'] = 'Mandatory features';
$string['skillsfocus'] = 'Skills focus';
$string['milestones'] = 'Milestones';
$string['standards'] = 'Submission standards';
$string['standards_sub'] = 'A capstone is not complete without all three.';
$string['std_promptlog'] = 'Prompt and decision log';
$string['std_promptlog_d'] = 'Show your initial spec, how you iterated when the AI broke, and which prompts worked best.';
$string['std_unhappy'] = 'The "Unhappy Path" test';
$string['std_unhappy_d'] = 'Prove the app survives empty inputs, prompt injection attempts, and missing API responses.';
$string['std_walkthrough'] = 'Architecture and code walkthrough';
$string['std_walkthrough_d'] = 'A 3-minute screen recording, or a README, explaining how the pieces connect.';
$string['rubricpreview'] = 'How you are scored';
$string['startproject'] = 'Start this capstone';
$string['continueproject'] = 'Continue your project';
$string['viewresult'] = 'View result';
$string['trackalreadyactive'] = 'You already have an active capstone in a different track.';
$string['weight'] = 'Weight';
$string['criterion'] = 'Criterion';
$string['score'] = 'Score';

// Capstone: project workspace.
$string['project_title'] = 'Your capstone';
$string['project_status'] = 'Status';
$string['project_locked'] = 'This project is submitted and read-only while it is being reviewed.';
$string['milestone_spec'] = 'Spec and plan written';
$string['milestone_build'] = 'Core features built';
$string['milestone_unhappy'] = 'Unhappy path tested';
$string['milestone_walkthrough'] = 'Walkthrough recorded or written';
$string['milestones_label'] = 'Milestones reached';
$string['promptlog'] = 'Prompt and decision log';
$string['promptlog_help'] = 'Paste the initial spec, the prompts you tried, what the AI got wrong, and how you changed your approach.';
$string['unhappyproof'] = 'Unhappy path proof';
$string['unhappyproof_help'] = 'Screenshots or a short file showing the app handling empty input, prompt injection, and a missing API response.';
$string['unhappynotes'] = 'What you tested';
$string['unhappy_empty'] = 'Empty input';
$string['unhappy_injection'] = 'Prompt injection';
$string['unhappy_missing'] = 'Missing API response';
$string['unhappy_empty_help'] = 'What did you send, and what happened?';
$string['unhappy_injection_help'] = 'Which injection did you try, and how does the app resist it?';
$string['unhappy_missing_help'] = 'How did you simulate a failed or empty API reply, and what does the user see?';
$string['walkthroughurl'] = 'Walkthrough recording link';
$string['walkthroughurl_help'] = 'Link to a 3-minute video. Leave empty if you write a README below.';
$string['readme'] = 'README / architecture notes';
$string['readme_help'] = 'Required if you have no recording link. Explain components, data flow and the riskiest part.';
$string['repourl'] = 'Repository link';
$string['demourl'] = 'Live demo link';
$string['savedraft'] = 'Save draft';
$string['submitforreview'] = 'Submit for review';
$string['draftsaved'] = 'Draft saved.';
$string['projectsubmitted'] = 'Submitted. A reviewer will score it against the rubric.';
$string['evidencemissing'] = 'Before you submit: {$a}';
$string['missing_promptlog'] = 'a prompt and decision log (at least 200 characters)';
$string['missing_unhappy'] = 'notes for all three unhappy path tests';
$string['missing_proof'] = 'at least one unhappy path proof file';
$string['missing_walkthrough'] = 'a walkthrough link or a README (at least 150 characters)';
$string['missing_milestones'] = 'all milestones ticked';
$string['missing_url'] = 'a valid link';
$string['capstoneblocked'] = 'Capstones are locked until you pass the required drills.';
$string['yourfeedback'] = 'Reviewer feedback';
$string['finalscore'] = 'Final score';
$string['noscoreyet'] = 'Awaiting review.';
$string['reviewedon'] = 'Reviewed {$a}';

// Review.
$string['review_title'] = 'Capstone review queue';
$string['review_subtitle'] = 'Score submissions against the rubric. Every criterion is scored on its own.';
$string['queue_pending'] = 'Waiting for review';
$string['queue_done'] = 'Recently reviewed';
$string['learner'] = 'Learner';
$string['track'] = 'Track';
$string['submittedon'] = 'Submitted';
$string['openreview'] = 'Review';
$string['nothingtoreview'] = 'Nothing is waiting for review.';
$string['review_project_title'] = 'Review capstone';
$string['evidence'] = 'Evidence';
$string['rubricscoring'] = 'Rubric scoring';
$string['criterionscore'] = 'Score (0-100)';
$string['reviewcomment'] = 'Comment';
$string['overallfeedback'] = 'Overall feedback';
$string['requestrevision'] = 'Request revision';
$string['publishreview'] = 'Publish review';
$string['aidraft'] = 'Draft with AI';
$string['aidrafting'] = 'Drafting...';
$string['aidraftnote'] = 'The AI draft is a suggestion. Nothing is saved until you publish.';
$string['reviewsaved'] = 'Review published.';
$string['revisionrequested'] = 'Revision requested. The learner can edit and resubmit.';
$string['invalidscore'] = 'Scores must be between 0 and 100.';
$string['alreadyreviewed'] = 'This project has already been reviewed.';
$string['unhappyfiles'] = 'Unhappy path files';
$string['nofiles'] = 'No files uploaded.';

// Manage.
$string['manage_title'] = 'Manage NexAiLab';
$string['manage_subtitle'] = 'Turn drills and tracks on or off, and check the connection.';
$string['managedrills'] = 'Drills';
$string['managetracks'] = 'Capstone tracks';
$string['enabled'] = 'Enabled';
$string['disabled'] = 'Disabled';
$string['toggle'] = 'Toggle';
$string['connectionstatus'] = 'LLM connection';
$string['connectionok'] = 'An API key is saved. Model: {$a}.';
$string['connectionmissing'] = 'No API key saved yet.';
$string['opensettings'] = 'Open settings';
$string['usagetoday'] = 'Calls today';
$string['managesaved'] = 'Saved.';

// Privacy.
$string['privacy:metadata:attempt'] = 'Stores each drill attempt and its graded result.';
$string['privacy:metadata:attempt:userid'] = 'The learner who made the attempt.';
$string['privacy:metadata:attempt:submission'] = 'The prompt, agent setup or code the learner submitted.';
$string['privacy:metadata:attempt:score'] = 'The score the attempt received.';
$string['privacy:metadata:project'] = 'Stores a learner\'s capstone project, evidence and review.';
$string['privacy:metadata:project:userid'] = 'The learner who owns the project.';
$string['privacy:metadata:project:promptlog'] = 'The learner\'s prompt and decision log.';
$string['privacy:metadata:project:unhappyjson'] = 'The learner\'s unhappy path test notes.';
$string['privacy:metadata:project:readme'] = 'The learner\'s README text.';
$string['privacy:metadata:project:score'] = 'The reviewer score.';
$string['privacy:metadata:project:feedback'] = 'The reviewer feedback.';
$string['privacy:metadata:usage'] = 'Counts LLM calls per learner per day to enforce a daily cap.';
$string['privacy:metadata:usage:userid'] = 'The learner who made the calls.';
$string['privacy:metadata:usage:calls'] = 'The number of calls made that day.';
$string['privacy:metadata:llm'] = 'Learner prompts are sent to the configured LLM provider to run drills and to draft reviews.';
$string['privacy:metadata:llm:submission'] = 'The text the learner submitted for a drill, or the project text sent for an AI review draft.';

// Agent scenario types (shown as result pills).
$string['category_tool'] = 'Tool use';
$string['category_clarify'] = 'Clarify first';
$string['category_chain'] = 'Tool chain';
$string['category_none'] = 'No tool needed';

// Hub KPI strip.
$string['kpidrillspassed'] = 'Drills passed';
$string['kpidrillsnote'] = 'Pass {$a} drill to unlock capstones';
$string['kpibest'] = 'Best score (average)';
$string['kpibestnote'] = 'Your best run in each drill';
$string['kpiunlock'] = 'Capstones';
$string['kpiprojects'] = 'Capstones submitted';
$string['kpiprojectsnote'] = 'Out of all tracks';
$string['unlocked'] = 'Unlocked';
$string['locked'] = 'Locked';

// Problem IDE (prompting drill).
$string['idetag_prompting'] = 'Prompting';
$string['idebest'] = 'Best score';
$string['problem'] = 'Problem';
$string['attemptstab'] = 'Attempts';
$string['nexeditor'] = 'Nex Editor';
$string['fullscreen'] = 'Fullscreen';
$string['exitfullscreen'] = 'Exit fullscreen';
$string['editormode'] = 'Mode';
$string['systemprompt'] = 'System prompt';
$string['resetprompt'] = 'Reset prompt';
$string['editorsettings'] = 'Editor settings';
$string['editortheme'] = 'Theme';
$string['editorlight'] = 'Light';
$string['editordark'] = 'Dark';
$string['wordwrap'] = 'Word wrap';
$string['enable'] = 'On';
$string['disable'] = 'Off';
$string['consoleresults'] = 'Results';
$string['characters'] = 'characters';
$string['ide_overview'] = 'Test results overview';
$string['ide_passed'] = 'Passed';
$string['ide_failed'] = 'Failed';
$string['ide_score'] = 'Score';
$string['ide_passmark'] = 'Pass mark';
$string['ide_cases'] = 'Test cases';
$string['ide_allpassed'] = 'Every case passed. Your prompt holds up.';
$string['ide_failedon'] = 'Some cases failed. Open a case below to see why.';
$string['ide_hiddennote'] = 'This is a hidden case. Only pass or fail is shown.';
$string['ide_casegrid'] = 'Click a case to inspect it.';
$string['ide_passedcount'] = '{$a->passed} / {$a->total} passed';
