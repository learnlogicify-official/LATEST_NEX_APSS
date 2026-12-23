/**
 * Renders graded drill results (shared by all drills).
 *
 * @module     local_nexailab/results
 * @copyright  2026 Nex Academy
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
define(['core/ajax'], function(Ajax) {

    const el = (tag, className, text) => {
        const node = document.createElement(tag);
        if (className) {
            node.className = className;
        }
        if (text !== undefined && text !== null) {
            node.textContent = text;
        }
        return node;
    };

    const details = (summaryText, blocks) => {
        const d = el('details');
        d.appendChild(el('summary', '', summaryText));
        blocks.forEach((b) => {
            if (b.label) {
                d.appendChild(el('p', 'nxa-note', b.label));
            }
            d.appendChild(el('pre', '', b.text));
        });
        return d;
    };

    /**
     * Build one case row.
     *
     * @param {Object} c case result
     * @param {Object} labels string labels
     * @return {HTMLElement}
     */
    const caseRow = (c, labels) => {
        const li = el('li', 'nxa-result ' + (c.pass ? 'nxa-result--pass' : 'nxa-result--fail'));
        const head = el('div', 'nxa-result__head');
        const title = c.visible ? c.name : labels.hiddencases + ' ' + c.name;
        head.appendChild(el('span', '', title));

        const right = el('span');
        if (c.category) {
            const catPill = el('span', 'nxa-pill', labels['category_' + c.category] || c.category);
            catPill.style.marginRight = '0.4rem';
            right.appendChild(catPill);
        }
        right.appendChild(el('span', 'nxa-pill ' + (c.pass ? 'nxa-pill--ok' : 'nxa-pill--bad'),
            c.pass ? labels.casepass : labels.casefail));
        head.appendChild(right);
        li.appendChild(head);

        (c.checks || []).filter((k) => !k.ok).forEach((k) => {
            li.appendChild(el('p', 'nxa-result__detail', k.detail));
        });

        if (c.visible && !c.nodetails) {
            const blocks = [{label: labels.userinput, text: c.input || ''}];
            if (c.trace) {
                blocks.push({
                    label: labels.toolcalls,
                    text: c.trace.length
                        ? c.trace.map((t) => t.name + ' ' + JSON.stringify(t.args) + ' -> ' + JSON.stringify(t.result)).join('\n')
                        : labels.notoolcalls
                });
                blocks.push({label: labels.finalreply, text: c.output || ''});
            } else {
                blocks.push({label: labels.modeloutput, text: c.output || ''});
            }
            li.appendChild(details(labels.showdetails, blocks));
        }
        return li;
    };

    /**
     * Render a drill result into the standard results panel.
     *
     * @param {HTMLElement} root the drill root element
     * @param {Object} res {score, passed, passmark, resultjson}
     * @param {Object} labels
     */
    const render = (root, res, labels) => {
        const panel = root.querySelector('[data-region="nxa-results"]');
        const body = root.querySelector('[data-region="nxa-results-body"]');
        const errorBox = root.querySelector('[data-region="nxa-error"]');
        errorBox.hidden = true;
        body.textContent = '';

        let data;
        try {
            data = JSON.parse(res.resultjson);
        } catch (e) {
            data = {cases: []};
        }

        const score = el('div', 'nxa-score ' + (res.passed ? 'nxa-score--pass' : 'nxa-score--fail'));
        score.appendChild(el('span', 'nxa-score__num', res.score + '%'));
        const bar = el('span', 'nxa-score__bar');
        const fill = el('span', 'nxa-score__fill');
        fill.style.width = res.score + '%';
        bar.appendChild(fill);
        score.appendChild(bar);
        score.appendChild(el('span', 'nxa-pill ' + (res.passed ? 'nxa-pill--ok' : 'nxa-pill--warn'),
            res.passed ? labels.resultpassed : labels.resultnotpassed));
        body.appendChild(score);

        const list = el('ul', 'nxa-results');
        (data.cases || []).forEach((c) => list.appendChild(caseRow(c, labels)));
        body.appendChild(list);

        panel.hidden = false;
        panel.scrollIntoView({behavior: 'smooth', block: 'nearest'});
    };

    /**
     * Show an error message.
     *
     * @param {HTMLElement} root
     * @param {string} message
     */
    const showError = (root, message) => {
        const errorBox = root.querySelector('[data-region="nxa-error"]');
        errorBox.textContent = message;
        errorBox.hidden = false;
    };

    /**
     * Call a web service from a drill button, then render or show the error.
     *
     * @param {HTMLElement} root
     * @param {HTMLElement} button
     * @param {string} busyText text shown on the button while running
     * @param {string} methodname
     * @param {Object} args
     * @param {Object} labels
     * @param {Function} [onDone] called with the response on success
     */
    const submit = (root, button, busyText, methodname, args, labels, onDone) => {
        const original = button.textContent;
        button.disabled = true;
        button.textContent = busyText;
        root.querySelector('[data-region="nxa-error"]').hidden = true;
        Ajax.call([{methodname: methodname, args: args}])[0].then((res) => {
            render(root, res, labels);
            if (onDone) {
                onDone(res);
            }
            return res;
        }).catch((err) => {
            showError(root, (err && err.message) ? err.message : String(err));
        }).then(() => {
            button.disabled = false;
            button.textContent = original;
            return null;
        });
    };

    return {render: render, showError: showError, submit: submit, el: el};
});
