/**
 * Vibe Coding Lab: sandboxed preview and browser-side test harness.
 *
 * The learner's HTML only ever runs inside a sandboxed iframe (allow-scripts, no
 * same-origin), so it cannot touch Moodle's cookies, DOM or session.
 *
 * @module     local_nexailab/drill_vibe
 * @copyright  2026 Nex Academy
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
define(['local_nexailab/results'], function(Results) {

    const HARNESS_TIMEOUT = 5000;

    /**
     * Script injected into the hidden test frame. Runs after the page loads.
     *
     * @param {string} nonce
     * @return {string}
     */
    const harness = (nonce) => '<scr' + 'ipt>(' + function(nonceValue) {
        window.addEventListener('load', function() {
            setTimeout(function() {
                const report = {mobile: false, empty: false, blank: false, add: false};
                try {
                    const list = document.getElementById('list');
                    const input = document.getElementById('task');
                    const add = document.getElementById('add');
                    const visible = function(node) {
                        if (!node) {
                            return false;
                        }
                        const style = window.getComputedStyle(node);
                        return style.display !== 'none' && style.visibility !== 'hidden'
                            && node.getClientRects().length > 0 && node.textContent.trim().length > 0;
                    };
                    const root = document.documentElement;
                    report.mobile = root.scrollWidth <= window.innerWidth + 1
                        && document.body.scrollWidth <= window.innerWidth + 1;
                    report.empty = Array.prototype.some.call(document.querySelectorAll('[data-empty]'), visible);

                    const before = list.children.length;
                    input.value = '   ';
                    add.click();
                    report.blank = list.children.length === before;

                    input.value = 'Revise algebra chapter 3';
                    add.click();
                    report.add = list.textContent.indexOf('Revise algebra chapter 3') !== -1;
                } catch (e) {
                    // Any failure leaves the remaining checks false.
                }
                parent.postMessage({nxaReport: true, nonce: nonceValue, report: report}, '*');
            }, 150);
        });
    }.toString() + ')(' + JSON.stringify(nonce) + ');</scr' + 'ipt>';

    /**
     * Put the harness at the end of the body.
     *
     * @param {string} code
     * @param {string} nonce
     * @return {string}
     */
    const withHarness = (code, nonce) => {
        const script = harness(nonce);
        const idx = code.toLowerCase().lastIndexOf('</body>');
        return idx === -1 ? code + script : code.slice(0, idx) + script + code.slice(idx);
    };

    /**
     * Run the harness in a hidden 375px frame.
     *
     * @param {string} code
     * @return {Promise<Object>} the report (empty object on timeout)
     */
    const measure = (code) => new Promise((resolve) => {
        const nonce = Math.random().toString(36).slice(2) + Date.now().toString(36);
        const frame = document.createElement('iframe');
        frame.setAttribute('sandbox', 'allow-scripts');
        frame.setAttribute('aria-hidden', 'true');
        frame.tabIndex = -1;
        frame.style.cssText = 'position:absolute;left:-9999px;top:0;width:375px;height:700px;border:0;';

        let done = false;
        const finish = (report) => {
            if (done) {
                return;
            }
            done = true;
            window.removeEventListener('message', onMessage);
            clearTimeout(timer);
            frame.remove();
            resolve(report);
        };
        const onMessage = (event) => {
            const d = event.data;
            if (event.source === frame.contentWindow && d && d.nxaReport === true && d.nonce === nonce) {
                finish(d.report || {});
            }
        };
        const timer = setTimeout(() => finish({}), HARNESS_TIMEOUT);
        window.addEventListener('message', onMessage);
        frame.srcdoc = withHarness(code, nonce);
        document.body.appendChild(frame);
    });

    const init = (cfg) => {
        const root = document.querySelector('[data-region="nxa-drill"][data-code="vibe"]');
        if (!root) {
            return;
        }
        const codeBox = root.querySelector('[data-region="nxa-code"]');
        const notesBox = root.querySelector('[data-region="nxa-notes"]');
        const preview = root.querySelector('[data-region="nxa-frame"]');
        const button = root.querySelector('[data-action="nxa-run"]');

        const refresh = () => {
            preview.srcdoc = codeBox.value;
        };
        let debounce = null;
        codeBox.addEventListener('input', () => {
            clearTimeout(debounce);
            debounce = setTimeout(refresh, 600);
        });
        root.querySelector('[data-action="nxa-refresh"]').addEventListener('click', refresh);
        root.querySelector('[data-action="nxa-mobile"]').addEventListener('click', () => {
            preview.classList.add('is-mobile');
        });
        root.querySelector('[data-action="nxa-desktop"]').addEventListener('click', () => {
            preview.classList.remove('is-mobile');
        });
        refresh();

        if (!cfg.canattempt) {
            button.disabled = true;
            return;
        }

        button.addEventListener('click', () => {
            const original = button.textContent;
            button.disabled = true;
            button.textContent = cfg.labels.vibechecking;
            measure(codeBox.value).then((report) => {
                button.textContent = original;
                button.disabled = false;
                Results.submit(root, button, cfg.labels.running, 'local_nexailab_save_vibe_result', {
                    code: codeBox.value,
                    notes: notesBox.value,
                    report: JSON.stringify(report)
                }, cfg.labels);
                return null;
            });
        });
    };

    return {init: init};
});
