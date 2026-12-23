/**
 * Agent Lab: run the learner's agent configuration against hidden scenarios.
 *
 * @module     local_nexailab/drill_agent
 * @copyright  2026 Nex Academy
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
define(['local_nexailab/results'], function(Results) {

    const init = (cfg) => {
        const root = document.querySelector('[data-region="nxa-drill"][data-code="agent"]');
        if (!root) {
            return;
        }
        const button = root.querySelector('[data-action="nxa-run"]');
        const input = root.querySelector('[data-region="nxa-input"]');
        if (!cfg.canattempt) {
            button.disabled = true;
            return;
        }
        button.addEventListener('click', () => {
            const tools = {};
            root.querySelectorAll('[data-region="nxa-tool"]').forEach((box) => {
                tools[box.getAttribute('data-tool')] = box.value;
            });
            Results.submit(root, button, cfg.labels.running, 'local_nexailab_run_drill', {
                code: 'agent',
                submission: input.value,
                tooldescriptions: JSON.stringify(tools)
            }, cfg.labels);
        });
    };

    return {init: init};
});
