/**
 * Reviewer assist: ask the AI for a draft and fill the form (nothing is saved).
 *
 * @module     local_nexailab/review
 * @copyright  2026 Nex Academy
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
define(['core/ajax'], function(Ajax) {

    const init = (cfg) => {
        const root = document.querySelector('[data-region="nxa-review-project"]');
        if (!root) {
            return;
        }
        const button = root.querySelector('[data-action="nxa-aidraft"]');
        if (!button) {
            return;
        }
        const form = root.querySelector('[data-region="nxa-review-form"]');
        const errorBox = root.querySelector('[data-region="nxa-error"]');

        button.addEventListener('click', () => {
            button.disabled = true;
            button.textContent = cfg.labels.drafting;
            errorBox.hidden = true;

            Ajax.call([{
                methodname: 'local_nexailab_ai_review',
                args: {projectid: cfg.projectid}
            }])[0].then((res) => {
                const draft = JSON.parse(res.draftjson);
                Object.keys(draft.criteria).forEach((key) => {
                    const score = form.querySelector('[name="score_' + key + '"]');
                    const comment = form.querySelector('[name="comment_' + key + '"]');
                    if (score) {
                        score.value = draft.criteria[key].score;
                    }
                    if (comment) {
                        comment.value = draft.criteria[key].comment;
                    }
                });
                form.querySelector('[name="feedback"]').value = draft.feedback || '';
                return null;
            }).catch((err) => {
                errorBox.textContent = (err && err.message) ? err.message : String(err);
                errorBox.hidden = false;
            }).then(() => {
                button.disabled = false;
                button.textContent = cfg.labels.draft;
                return null;
            });
        });
    };

    return {init: init};
});
