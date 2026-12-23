/**
 * Prompting Lab: NexPractice-style problem IDE (resizable panes, editor on the right).
 *
 * @module     local_nexailab/drill_prompting
 * @copyright  2026 Nex Academy
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
define(['core/ajax'], function(Ajax) {

    const SPLIT_KEY = 'nxa_ide_split';
    const THEME_KEY = 'nxa_ide_theme';
    const WRAP_KEY = 'nxa_ide_wrap';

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

    const store = {
        get: (key) => {
            try {
                return window.localStorage.getItem(key);
            } catch (e) {
                return null;
            }
        },
        set: (key, value) => {
            try {
                window.localStorage.setItem(key, value);
            } catch (e) {
                // Ignore storage problems.
            }
        }
    };

    const readPrefs = () => {
        const prefs = {left: 44, bottom: 40};
        try {
            Object.assign(prefs, JSON.parse(store.get(SPLIT_KEY) || '{}'));
        } catch (e) {
            // Use defaults.
        }
        return prefs;
    };

    /**
     * One input/output block inside a case detail.
     *
     * @param {String} label
     * @param {String} text
     * @param {String} tone '', 'correct' or 'wrong'
     * @param {Object} labels
     * @return {HTMLElement}
     */
    const ioBlock = (label, text, tone) => {
        const box = el('div', 'nxa-res__io' + (tone ? ' nxa-res__io--' + tone : ''));
        const head = el('div', 'nxa-res__io-head');
        head.appendChild(el('span', '', label));
        const meta = el('span', 'nxa-res__io-meta');
        if (tone === 'correct') {
            meta.appendChild(el('span', 'nxa-res__badge nxa-res__badge--sm', '\u2713'));
        } else if (tone === 'wrong') {
            meta.appendChild(el('span', 'nxa-res__badge nxa-res__badge--sm nxa-res__badge--bad', '\u2717'));
        } else {
            meta.appendChild(el('span', 'nxa-res__chars', String(text || '').length + ' chars'));
        }
        head.appendChild(meta);
        box.appendChild(head);
        box.appendChild(el('pre', 'nxa-res__io-body' + (text ? '' : ' nxa-res__io-body--empty'), text || '\u2014'));
        return box;
    };

    /**
     * Build the console body for a graded run.
     *
     * @param {Object} res web service response
     * @param {Object} labels
     * @return {HTMLElement}
     */
    const buildResults = (res, labels) => {
        let data;
        try {
            data = JSON.parse(res.resultjson);
        } catch (e) {
            data = {cases: []};
        }
        const cases = data.cases || [];
        const passedCount = cases.filter((c) => c.pass).length;
        const failedCount = cases.length - passedCount;
        const ok = !!res.passed;
        const root = el('div', 'nxa-res nxa-res--submit');

        const banner = el('div', 'nxa-res__banner nxa-res__banner--' + (ok ? 'good' : 'bad'));
        banner.appendChild(el('div', 'nxa-res__banner-icon', ok ? '\u2713' : '!'));
        const bannerText = el('div');
        bannerText.appendChild(el('strong', '', ok ? labels.resultpassed : labels.resultnotpassed));
        bannerText.appendChild(el('p', '', ok ? labels.ide_allpassed : labels.ide_failedon));
        banner.appendChild(bannerText);
        root.appendChild(banner);

        const overview = el('div', 'nxa-res__card');
        const head = el('div', 'nxa-res__card-head');
        head.appendChild(el('h3', '', labels.ide_overview));
        head.appendChild(el('span', 'nxa-res__rate' + (ok ? '' : ' nxa-res__rate--bad'), res.score + '%'));
        overview.appendChild(head);
        const stats = el('div', 'nxa-res__stats');
        [
            [passedCount, labels.ide_passed, ' nxa-res__stat--pass'],
            [failedCount, labels.ide_failed, ' nxa-res__stat--fail'],
            [res.score + '%', labels.ide_score, ''],
            [res.passmark + '%', labels.ide_passmark, '']
        ].forEach((s) => {
            const box = el('div', 'nxa-res__stat' + s[2]);
            box.appendChild(el('div', 'nxa-res__stat-num', String(s[0])));
            box.appendChild(el('div', '', s[1]));
            stats.appendChild(box);
        });
        overview.appendChild(stats);
        root.appendChild(overview);

        const grid = el('div', 'nxa-res__grid');
        const detail = el('div', 'nxa-res__detail');
        const panels = [];
        const cells = [];

        const select = (idx) => {
            panels.forEach((p, i) => {
                p.hidden = i !== idx;
            });
            cells.forEach((c, i) => c.classList.toggle('is-active', i === idx));
        };

        cases.forEach((c, i) => {
            const cell = el('button', 'nxa-res__cell ' + (c.pass ? 'is-pass' : 'is-fail'), String(i + 1));
            cell.type = 'button';
            cell.title = c.visible ? c.name : labels.hiddencases + ' ' + c.name;
            cell.addEventListener('click', () => select(i));
            grid.appendChild(cell);
            cells.push(cell);

            const panel = el('div', 'nxa-np__casepanel');
            panel.hidden = true;
            const title = el('div', 'nxa-np__casehead');
            title.appendChild(el('strong', '', c.visible ? c.name : labels.hiddencases + ' ' + c.name));
            if (c.category) {
                title.appendChild(el('span', 'nxa-np__chip', labels['category_' + c.category] || c.category));
            }
            title.appendChild(el('span', 'nxa-np__chip ' + (c.pass ? 'nxa-np__chip--ok' : 'nxa-np__chip--bad'),
                c.pass ? labels.casepass : labels.casefail));
            panel.appendChild(title);

            (c.checks || []).filter((k) => !k.ok).forEach((k) => {
                panel.appendChild(el('p', 'nxa-np__checkfail', k.detail));
            });

            if (c.visible) {
                panel.appendChild(ioBlock(labels.userinput, c.input || '', ''));
                panel.appendChild(ioBlock(labels.modeloutput, c.output || '', c.pass ? 'correct' : 'wrong'));
            } else {
                panel.appendChild(el('p', 'nxa-res__sub', labels.ide_hiddennote));
            }
            detail.appendChild(panel);
            panels.push(panel);
        });

        if (cases.length) {
            const card = el('div', 'nxa-res__card');
            card.appendChild(el('h3', '', labels.ide_cases));
            card.appendChild(el('p', 'nxa-res__sub', labels.ide_casegrid));
            card.appendChild(grid);
            root.appendChild(card);
            root.appendChild(detail);
            const firstFail = cases.findIndex((c) => !c.pass);
            select(firstFail >= 0 ? firstFail : 0);
        }
        return root;
    };

    const init = (cfg) => {
        const root = document.querySelector('[data-region="nxa-drill"][data-code="prompting"]');
        if (!root) {
            return;
        }
        const labels = cfg.labels || {};
        const q = (sel) => root.querySelector(sel);
        const qa = (sel) => Array.from(root.querySelectorAll(sel));

        const input = q('[data-region="nxa-input"]');
        const runButton = q('[data-action="nxa-run"]');
        const consoleEl = q('[data-region="console"]');
        const results = q('[data-region="results"]');
        const loader = q('[data-region="console-loader"]');
        const errorBox = q('[data-region="nxa-error"]');
        const leftPane = q('[data-region="left-pane"]');
        const rightPane = q('[data-region="right-pane"]');
        const hresizer = q('[data-action="resize-row"]');
        const stage = q('[data-region="editor-stage"]');
        const settings = q('[data-region="editor-settings"]');
        const moreButton = q('[data-action="editor-more"]');

        document.body.classList.add('has-nxa-ide');

        // —— Split layout ——
        const prefs = readPrefs();
        const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

        const applySplit = () => {
            prefs.left = clamp(prefs.left, 28, 68);
            prefs.bottom = clamp(prefs.bottom, 18, 70);
            leftPane.style.flex = '0 0 ' + prefs.left + '%';
            leftPane.style.width = prefs.left + '%';
            leftPane.style.maxWidth = prefs.left + '%';
            if (root.classList.contains('nxa-np--console-open')) {
                consoleEl.style.flex = '0 0 ' + prefs.bottom + '%';
                consoleEl.style.height = prefs.bottom + '%';
                consoleEl.style.maxHeight = prefs.bottom + '%';
            }
            store.set(SPLIT_KEY, JSON.stringify({left: prefs.left, bottom: prefs.bottom}));
        };

        const startDrag = (kind, ev) => {
            ev.preventDefault();
            const split = q('[data-region="split"]');
            const rect = split.getBoundingClientRect();
            document.body.classList.add('nxa-ide-resizing', kind === 'col' ? 'nxa-ide-resizing-col' : 'nxa-ide-resizing-row');

            const onMove = (e) => {
                const pt = e.touches ? e.touches[0] : e;
                if (kind === 'col') {
                    prefs.left = ((pt.clientX - rect.left) / rect.width) * 100;
                } else {
                    const right = rightPane.getBoundingClientRect();
                    const bar = q('.nxa-np__runbar');
                    const barH = bar ? bar.getBoundingClientRect().height : 0;
                    prefs.bottom = ((right.bottom - barH - pt.clientY) / right.height) * 100;
                }
                applySplit();
            };
            const onUp = () => {
                document.body.classList.remove('nxa-ide-resizing', 'nxa-ide-resizing-col', 'nxa-ide-resizing-row');
                document.removeEventListener('mousemove', onMove);
                document.removeEventListener('mouseup', onUp);
                document.removeEventListener('touchmove', onMove);
                document.removeEventListener('touchend', onUp);
                window.removeEventListener('blur', onUp);
            };
            document.addEventListener('mousemove', onMove);
            document.addEventListener('mouseup', onUp);
            document.addEventListener('touchmove', onMove, {passive: false});
            document.addEventListener('touchend', onUp);
            window.addEventListener('blur', onUp);
        };

        qa('[data-action="resize-col"]').forEach((n) => {
            n.addEventListener('mousedown', (e) => startDrag('col', e));
            n.addEventListener('touchstart', (e) => startDrag('col', e), {passive: false});
            n.addEventListener('keydown', (e) => {
                if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
                    e.preventDefault();
                    prefs.left += e.key === 'ArrowLeft' ? -2 : 2;
                    applySplit();
                }
            });
        });
        qa('[data-action="resize-row"]').forEach((n) => {
            n.addEventListener('mousedown', (e) => startDrag('row', e));
            n.addEventListener('touchstart', (e) => startDrag('row', e), {passive: false});
            n.addEventListener('keydown', (e) => {
                if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
                    e.preventDefault();
                    prefs.bottom += e.key === 'ArrowUp' ? 3 : -3;
                    applySplit();
                }
            });
        });
        applySplit();

        const showConsole = () => {
            root.classList.add('nxa-np--console-open');
            consoleEl.hidden = false;
            hresizer.hidden = false;
            applySplit();
        };
        const hideConsole = () => {
            root.classList.remove('nxa-np--console-open');
            consoleEl.hidden = true;
            hresizer.hidden = true;
            consoleEl.style.flex = '';
            consoleEl.style.height = '';
            consoleEl.style.maxHeight = '';
        };
        q('[data-action="close-console"]').addEventListener('click', hideConsole);

        // —— Left rail tabs ——
        qa('[data-left]').forEach((btn) => {
            btn.addEventListener('click', () => {
                const target = btn.getAttribute('data-left');
                qa('[data-left]').forEach((b) => b.classList.toggle('is-active', b === btn));
                qa('.nxa-np__pane--desc > [data-region]').forEach((pane) => {
                    pane.hidden = pane.getAttribute('data-region') !== target;
                });
            });
        });

        // —— Fullscreen ——
        const fsButton = q('[data-action="focus-page"]');
        const isFs = () => !!(document.fullscreenElement || document.webkitFullscreenElement);
        const syncFs = () => {
            const on = isFs();
            fsButton.classList.toggle('is-active', on);
            fsButton.setAttribute('aria-pressed', on ? 'true' : 'false');
            q('.nxa-np__fs-enter').hidden = on;
            q('.nxa-np__fs-exit').hidden = !on;
            q('[data-region="fs-label"]').textContent = on ? labels.exitfullscreen : labels.fullscreen;
        };
        fsButton.addEventListener('click', () => {
            if (isFs()) {
                (document.exitFullscreen || document.webkitExitFullscreen).call(document);
                return;
            }
            const req = root.requestFullscreen || root.webkitRequestFullscreen;
            if (req) {
                const p = req.call(root);
                if (p && p.catch) {
                    p.catch(() => null);
                }
            }
        });
        document.addEventListener('fullscreenchange', syncFs);
        document.addEventListener('webkitfullscreenchange', syncFs);

        // —— Editor settings ——
        moreButton.addEventListener('click', (e) => {
            e.stopPropagation();
            settings.hidden = !settings.hidden;
            moreButton.setAttribute('aria-expanded', settings.hidden ? 'false' : 'true');
        });
        settings.addEventListener('click', (e) => e.stopPropagation());
        document.addEventListener('click', () => {
            settings.hidden = true;
            moreButton.setAttribute('aria-expanded', 'false');
        });

        const applyTheme = (theme) => {
            const dark = theme === 'dark';
            stage.style.background = dark ? '#0b1220' : '#ffffff';
            input.style.background = dark ? '#0b1220' : '#ffffff';
            input.style.color = dark ? '#e5e7eb' : '';
            input.style.caretColor = dark ? '#e5e7eb' : '';
            qa('[data-theme-set]').forEach((b) => b.classList.toggle('is-on', b.getAttribute('data-theme-set') === theme));
            store.set(THEME_KEY, theme);
        };
        qa('[data-theme-set]').forEach((b) => {
            b.addEventListener('click', () => applyTheme(b.getAttribute('data-theme-set')));
        });
        applyTheme(store.get(THEME_KEY) === 'dark' ? 'dark' : 'light');

        const applyWrap = (on) => {
            input.style.whiteSpace = on ? 'pre-wrap' : 'pre';
            input.wrap = on ? 'soft' : 'off';
            qa('[data-wrap]').forEach((b) => b.classList.toggle('is-on', (b.getAttribute('data-wrap') === '1') === on));
            store.set(WRAP_KEY, on ? '1' : '0');
        };
        qa('[data-wrap]').forEach((b) => {
            b.addEventListener('click', () => applyWrap(b.getAttribute('data-wrap') === '1'));
        });
        applyWrap(store.get(WRAP_KEY) === '1');

        // —— Cursor + counter ——
        const cursorEl = q('[data-region="cursor"]');
        const countEl = q('[data-region="charcount"]');
        const updateStatus = () => {
            const upto = input.value.slice(0, input.selectionStart || 0).split('\n');
            cursorEl.textContent = 'Line: ' + upto.length + ' Col: ' + (upto[upto.length - 1].length + 1);
            countEl.textContent = input.value.length + ' ' + labels.characters;
        };
        ['input', 'keyup', 'click', 'select', 'focus'].forEach((evt) => input.addEventListener(evt, updateStatus));
        updateStatus();

        input.addEventListener('keydown', (e) => {
            if (e.key === 'Tab' && !e.shiftKey) {
                e.preventDefault();
                const s = input.selectionStart;
                input.setRangeText('    ', s, input.selectionEnd, 'end');
                updateStatus();
            } else if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
                e.preventDefault();
                runButton.click();
            }
        });

        q('[data-action="reset-code"]').addEventListener('click', () => {
            input.value = input.getAttribute('data-initial') || '';
            updateStatus();
            input.focus();
        });

        // —— Run ——
        const addAttempt = (res) => {
            const list = q('[data-region="attempt-list"]');
            const none = q('[data-region="noattempts"]');
            if (none) {
                none.hidden = true;
            }
            const li = el('li');
            li.appendChild(el('span', '', new Date().toLocaleString()));
            li.appendChild(el('span', 'nxa-np__chip ' + (res.passed ? 'nxa-np__chip--ok' : 'nxa-np__chip--warn'),
                res.score + '%'));
            list.insertBefore(li, list.firstChild);

            const chip = q('[data-region="best-chip"]');
            const best = q('[data-region="best-score"]');
            const current = parseInt(best.textContent, 10) || 0;
            if (res.score >= current) {
                best.textContent = res.score + '%';
            }
            chip.hidden = false;
        };

        if (!cfg.canattempt) {
            runButton.disabled = true;
            return;
        }

        runButton.addEventListener('click', () => {
            const label = q('[data-region="run-label"]');
            const original = label.textContent;
            runButton.disabled = true;
            runButton.classList.add('is-busy');
            label.textContent = labels.running;
            errorBox.hidden = true;
            results.textContent = '';
            loader.hidden = false;
            showConsole();

            Ajax.call([{
                methodname: 'local_nexailab_run_drill',
                args: {code: 'prompting', submission: input.value}
            }])[0].then((res) => {
                results.textContent = '';
                results.appendChild(buildResults(res, labels));
                addAttempt(res);
                return res;
            }).catch((err) => {
                errorBox.textContent = (err && err.message) ? err.message : String(err);
                errorBox.hidden = false;
            }).then(() => {
                loader.hidden = true;
                runButton.disabled = false;
                runButton.classList.remove('is-busy');
                label.textContent = original;
                return null;
            });
        });
    };

    return {init: init};
});
