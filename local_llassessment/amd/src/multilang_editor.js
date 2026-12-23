/**
 * Per-language drafts + starter code when switching CodeRunner multilanguage.
 * Persists language, code drafts, and IDE tab across reload / soft-nav revisit.
 *
 * @module     local_llassessment/multilang_editor
 * @copyright  2026 Nex Academy
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
define(['local_llassessment/slot_utils', 'local_llassessment/ace_editor'], function(SlotUtils, AceEditor) {

    const STATE_PREFIX = 'll_cr_state:';
    const DRAFT_PREFIX = 'll_cr_drafts:'; // legacy
    const bound = new WeakMap();
    const selectByKey = {};

    /**
     * @param {string} lang
     * @return {string}
     */
    const normalizeLang = function(lang) {
        let raw = String(lang || '').toLowerCase().trim().replace(/\*+$/, '');
        raw = raw.replace(/_(?:jobe|scratchpad|sandbox|test|program).*$/, '');
        raw = raw.replace(/^python3(?:\.\d+)*$/, 'python3');
        raw = raw.replace(/^python(?:\.\d+)*$/, 'python3');
        const map = {
            python: 'python3',
            py: 'python3',
            'c++': 'cpp',
            cxx: 'cpp',
            node: 'nodejs',
            js: 'javascript',
            'c#': 'csharp',
            cs: 'csharp',
            rb: 'ruby',
            pl: 'perl',
        };
        if (map[raw]) {
            return map[raw];
        }
        const noVer = raw.replace(/(\.\d+)+$/, '').replace(/\d+$/, '');
        if (map[noVer]) {
            return map[noVer];
        }
        if (/^java(?!script)/.test(raw)) {
            return 'java';
        }
        if (/^ruby/.test(raw)) {
            return 'ruby';
        }
        if (/^perl/.test(raw)) {
            return 'perl';
        }
        if (/^(cpp|c\+\+)/.test(raw)) {
            return 'cpp';
        }
        if (/^c(?:\d+)?$/.test(raw)) {
            return 'c';
        }
        return noVer || raw;
    };

    /**
     * @param {HTMLTextAreaElement|null} ta
     * @return {Object|null}
     */
    const findMonacoApi = function(ta) {
        if (!ta) {
            return null;
        }
        const stage = ta.closest('.ll-nex__stage');
        if (stage && stage._llMonacoApi) {
            return stage._llMonacoApi;
        }
        const scope = ta.closest('.ll-arena-split, .ll-cr-ide, .que, form') || document;
        const monacoStage = scope.querySelector('.ll-nex__stage--monaco');
        if (monacoStage && monacoStage._llMonacoApi) {
            return monacoStage._llMonacoApi;
        }
        return null;
    };

    /**
     * @param {Element|null} split
     * @return {Object<string,string>}
     */
    const preloadsForSplit = function(split) {
        const arena = document.getElementById('ll-arena');
        const raw = arena && arena.getAttribute('data-ll-lang-preloads');
        if (!raw || !split) {
            return {};
        }
        let all;
        try {
            all = JSON.parse(raw);
        } catch (e) {
            return {};
        }
        const slot = SlotUtils.resolveSlotFromQue(split.closest('.que') || split);
        if (slot < 1) {
            return {};
        }
        const entry = all[String(slot)] != null ? all[String(slot)] : all[slot];
        return entry && typeof entry === 'object' ? entry : {};
    };

    /**
     * @param {Element|null} split
     * @return {{attemptid:number,slot:number,key:string}}
     */
    const resolveIds = function(split) {
        const form = document.getElementById('responseform')
            || (split && split.closest('form'));
        let attemptid = 0;
        if (form) {
            const att = form.querySelector('input[name="attempt"]');
            if (att && att.value) {
                attemptid = parseInt(att.value, 10) || 0;
            }
        }
        if (!attemptid) {
            try {
                attemptid = parseInt(new URLSearchParams(window.location.search).get('attempt') || '0', 10) || 0;
            } catch (e) {}
        }
        const slot = SlotUtils.resolveSlotFromQue(split && (split.closest('.que') || split));
        return {
            attemptid: attemptid,
            slot: slot,
            key: STATE_PREFIX + attemptid + ':' + slot
        };
    };

    /**
     * @param {string} key
     * @return {{drafts:Object<string,string>,lang:string,tab:string}}
     */
    const loadState = function(key) {
        const empty = {drafts: {}, lang: '', langValue: '', tab: 'code'};
        try {
            const raw = window.sessionStorage.getItem(key);
            if (raw) {
                const parsed = JSON.parse(raw);
                if (parsed && typeof parsed === 'object') {
                    return {
                        drafts: parsed.drafts && typeof parsed.drafts === 'object' ? parsed.drafts : {},
                        lang: String(parsed.lang || ''),
                        langValue: String(parsed.langValue || ''),
                        tab: String(parsed.tab || 'code') || 'code'
                    };
                }
            }
        } catch (e) {}
        try {
            const legacyKey = key.replace(STATE_PREFIX, DRAFT_PREFIX);
            const legacy = window.sessionStorage.getItem(legacyKey);
            if (legacy) {
                const drafts = JSON.parse(legacy);
                if (drafts && typeof drafts === 'object') {
                    return {drafts: drafts, lang: '', langValue: '', tab: 'code'};
                }
            }
        } catch (e2) {}
        return empty;
    };

    /**
     * @param {string} key
     * @param {{drafts:Object,lang:string,langValue:string,tab:string}} state
     */
    const saveState = function(key, state) {
        try {
            window.sessionStorage.setItem(key, JSON.stringify({
                drafts: state.drafts || {},
                lang: state.lang || '',
                langValue: state.langValue || '',
                tab: state.tab || 'code'
            }));
        } catch (e) {
            // Ignore quota / private mode.
        }
    };

    /**
     * @param {HTMLTextAreaElement} ta
     * @return {string}
     */
    const readEditorCode = function(ta) {
        if (!ta) {
            return '';
        }
        const monacoApi = findMonacoApi(ta);
        if (monacoApi && typeof monacoApi.getValue === 'function') {
            try {
                if (typeof monacoApi.flush === 'function') {
                    monacoApi.flush();
                }
                return String(monacoApi.getValue() || '');
            } catch (eM) {}
        }
        const wrap = ta.current_ui_wrapper;
        if (wrap && wrap.uiInstance && wrap.uiInstance.editor) {
            try {
                return wrap.uiInstance.editor.getSession().getValue();
            } catch (e) {}
        }
        const aceEl = ta.parentElement && ta.parentElement.querySelector('.ace_editor:not(.ll-nex-ace-hidden)');
        if (aceEl && window.ace) {
            try {
                return window.ace.edit(aceEl).getValue();
            } catch (e2) {}
        }
        return String(ta.value || '');
    };

    /**
     * @param {HTMLTextAreaElement} ta
     * @param {string} code
     */
    const writeEditorCode = function(ta, code) {
        if (!ta) {
            return;
        }
        const value = code == null ? '' : String(code);
        const monacoApi = findMonacoApi(ta);
        if (monacoApi && typeof monacoApi.setValue === 'function') {
            ta.value = value;
            try {
                monacoApi.setValue(value);
            } catch (eM) {}
            return;
        }
        const wrap = ta.current_ui_wrapper;
        if (wrap) {
            if (typeof wrap.stop === 'function') {
                try {
                    wrap.stop();
                } catch (e0) {}
            }
            ta.value = value;
            if (wrap.uiInstance && wrap.uiInstance.editor) {
                try {
                    wrap.uiInstance.editor.getSession().setValue(value);
                } catch (e1) {}
            }
            if (typeof wrap.restart === 'function') {
                try {
                    wrap.restart();
                } catch (e2) {}
            }
            return;
        }
        ta.value = value;
        const aceEl = ta.parentElement && ta.parentElement.querySelector('.ace_editor:not(.ll-nex-ace-hidden)');
        if (aceEl && window.ace) {
            try {
                window.ace.edit(aceEl).setValue(value, -1);
            } catch (e3) {}
        }
    };

    /**
     * @param {HTMLTextAreaElement} ta
     * @param {string} lang
     */
    const applyEditorLanguage = function(ta, lang) {
        if (!ta || !lang) {
            return;
        }
        ta.setAttribute('data-lang', lang);
        const monacoApi = findMonacoApi(ta);
        if (monacoApi && typeof monacoApi.setLanguage === 'function') {
            try {
                monacoApi.setLanguage(lang);
            } catch (eM) {}
            return;
        }
        const wrap = ta.current_ui_wrapper;
        if (wrap && wrap.uiInstance && typeof wrap.uiInstance.setLanguage === 'function') {
            try {
                wrap.uiInstance.setLanguage(lang);
            } catch (e) {}
        }
    };

    /**
     * @param {HTMLSelectElement} select
     * @param {string} wantNorm
     * @param {string} [wantRaw]
     * @return {boolean}
     */
    const selectOptionForLang = function(select, wantNorm, wantRaw) {
        if (!select || (!wantNorm && !wantRaw)) {
            return false;
        }
        const opts = Array.prototype.slice.call(select.options || []);
        let match = null;
        if (wantRaw) {
            match = opts.find(function(o) {
                return o.value === wantRaw;
            });
        }
        if (!match && wantNorm) {
            match = opts.find(function(o) {
                return normalizeLang(o.value) === wantNorm;
            });
        }
        if (!match && wantNorm) {
            match = opts.find(function(o) {
                return normalizeLang(o.textContent || '') === wantNorm;
            });
        }
        if (!match && wantNorm) {
            match = opts.find(function(o) {
                const v = normalizeLang(o.value);
                const t = normalizeLang(o.textContent || '');
                return v.indexOf(wantNorm) === 0 || wantNorm.indexOf(v) === 0
                    || t.indexOf(wantNorm) === 0 || wantNorm.indexOf(t) === 0;
            });
        }
        if (!match) {
            return false;
        }
        if (select.value !== match.value) {
            select.value = match.value;
        }
        // Keep custom lang picker button label in sync.
        try {
            select.dispatchEvent(new Event('ll-lang-sync', {bubbles: true}));
            select.dispatchEvent(new Event('change', {bubbles: true}));
        } catch (e) {}
        return true;
    };

    /**
     * @param {HTMLSelectElement} select
     * @return {string}
     */
    const selectedLang = function(select) {
        if (!select || !select.value) {
            return '';
        }
        return normalizeLang(select.value);
    };

    /**
     * Resolve starter/draft code for a language key.
     *
     * @param {Object} drafts
     * @param {Object} preloads
     * @param {string} langNorm
     * @return {string|null}
     */
    const codeForLang = function(drafts, preloads, langNorm) {
        if (drafts[langNorm] != null) {
            return drafts[langNorm];
        }
        if (preloads[langNorm] != null) {
            return preloads[langNorm];
        }
        const optKey = Object.keys(preloads).find(function(k) {
            return normalizeLang(k) === langNorm;
        });
        if (optKey && preloads[optKey] != null) {
            return preloads[optKey];
        }
        const draftKey = Object.keys(drafts).find(function(k) {
            return normalizeLang(k) === langNorm;
        });
        if (draftKey && drafts[draftKey] != null) {
            return drafts[draftKey];
        }
        return null;
    };

    /**
     * After Monaco mounts, re-apply saved language + code.
     *
     * @param {HTMLTextAreaElement|null} ta
     */
    const applyMounted = function(ta) {
        if (!ta) {
            return;
        }
        const split = ta.closest('.ll-arena-split, .ll-cr-ide, .que');
        const ctx = resolveIds(split);
        const state = loadState(ctx.key);
        const select = split && split.querySelector(
            '.ll-cr-ide__lang select, .ll-lang select, select[name*="language"], select[name*="lang"]'
        );
        const savedNorm = normalizeLang(state.lang);
        if (select && (savedNorm || state.langValue)) {
            select._llSilentRestore = true;
            selectOptionForLang(select, savedNorm, state.langValue);
            select._llSilentRestore = false;
        }
        const langNorm = savedNorm || (select && selectedLang(select)) || '';
        const preloads = preloadsForSplit(split);
        const code = codeForLang(state.drafts, preloads, langNorm);
        if (langNorm) {
            applyEditorLanguage(ta, (select && select.value) || state.langValue || langNorm);
        }
        if (code != null) {
            writeEditorCode(ta, code);
        } else if (ta.value && langNorm) {
            // Keep textarea content under the restored language key.
            state.drafts[langNorm] = String(ta.value);
            state.lang = langNorm;
            if (select && select.value) {
                state.langValue = select.value;
            }
            saveState(ctx.key, state);
        }
        const monacoApi = findMonacoApi(ta);
        if (monacoApi && monacoApi.editor && !ta._llDraftHooked) {
            ta._llDraftHooked = true;
            let timer = null;
            monacoApi.editor.onDidChangeModelContent(function() {
                window.clearTimeout(timer);
                timer = window.setTimeout(function() {
                    persistCurrent(split, select, ta);
                }, 250);
            });
        }
    };

    /**
     * @param {Element|null} split
     * @param {HTMLSelectElement|null} select
     * @param {HTMLTextAreaElement|null} ta
     * @param {string} [tab]
     */
    const persistCurrent = function(split, select, ta, tab) {
        const ctx = resolveIds(split);
        const state = loadState(ctx.key);
        const lang = selectedLang(select) || normalizeLang(state.lang);
        if (lang && ta) {
            state.drafts[lang] = readEditorCode(ta);
            state.lang = lang;
            if (select && select.value) {
                state.langValue = select.value;
            }
        }
        if (tab) {
            state.tab = tab;
        }
        saveState(ctx.key, state);
    };

    /**
     * @param {Element|null} split
     * @param {string} tab
     */
    const saveTab = function(split, tab) {
        const ctx = resolveIds(split);
        const state = loadState(ctx.key);
        state.tab = tab || 'code';
        saveState(ctx.key, state);
    };

    /**
     * @param {Element|null} split
     * @return {string}
     */
    const getSavedTab = function(split) {
        const ctx = resolveIds(split);
        const state = loadState(ctx.key);
        const tab = String(state.tab || 'code');
        if (['code', 'cases', 'sample', 'results', 'custom'].indexOf(tab) === -1) {
            return 'code';
        }
        return tab;
    };

    /**
     * @param {Element} split
     * @param {HTMLSelectElement} select
     * @param {HTMLTextAreaElement} textarea
     */
    const attach = function(split, select, textarea) {
        if (!split || !select || !textarea || bound.has(select)) {
            return;
        }
        bound.set(select, true);

        const ctx = resolveIds(split);
        selectByKey[ctx.key] = {split: split, select: select, textarea: textarea};

        const preloads = preloadsForSplit(split);
        const state = loadState(ctx.key);
        const savedNorm = normalizeLang(state.lang);

        // Restore last language BEFORE reading/writing drafts (avoid java code under python).
        select._llSilentRestore = true;
        if (savedNorm || state.langValue) {
            selectOptionForLang(select, savedNorm, state.langValue);
        }
        select._llSilentRestore = false;

        let lastLang = selectedLang(select) || savedNorm;
        if (savedNorm && lastLang !== savedNorm) {
            // Matching failed — still prefer saved lang for drafts/highlight.
            lastLang = savedNorm;
        }

        if (lastLang && state.drafts[lastLang] == null) {
            const existing = readEditorCode(textarea);
            // Only seed from textarea when we are sure this is the active language.
            if (existing && (!savedNorm || savedNorm === lastLang)) {
                state.drafts[lastLang] = existing;
            } else {
                const starter = codeForLang({}, preloads, lastLang);
                state.drafts[lastLang] = starter != null ? starter : (existing || '');
            }
        }
        state.lang = lastLang || state.lang;
        if (select && select.value) {
            state.langValue = select.value;
        }
        saveState(ctx.key, state);

        const initialCode = codeForLang(state.drafts, preloads, lastLang);
        if (initialCode != null) {
            textarea.value = initialCode;
            writeEditorCode(textarea, initialCode);
        }
        if (lastLang) {
            applyEditorLanguage(textarea, select.value || state.langValue || lastLang);
        }

        const onChange = function() {
            if (select._llSilentRestore) {
                return;
            }
            const newLang = selectedLang(select);
            if (!newLang) {
                return;
            }
            if (newLang === lastLang) {
                persistCurrent(split, select, textarea);
                applyEditorLanguage(textarea, select.value || newLang);
                return;
            }

            const current = loadState(ctx.key);
            if (lastLang) {
                current.drafts[lastLang] = readEditorCode(textarea);
            }

            let nextCode = codeForLang(current.drafts, preloads, newLang);
            if (nextCode == null) {
                nextCode = '';
            }

            applyEditorLanguage(textarea, select.value || newLang);
            writeEditorCode(textarea, nextCode);
            current.drafts[newLang] = nextCode;
            current.lang = newLang;
            current.langValue = select.value || '';
            saveState(ctx.key, current);
            lastLang = newLang;

            window.setTimeout(function() {
                if (findMonacoApi(textarea)) {
                    applyMounted(textarea);
                    return;
                }
                AceEditor.enhanceTextarea(textarea);
            }, 120);

            try {
                textarea.dispatchEvent(new Event('change', {bubbles: true}));
            } catch (e) {}
        };

        select.addEventListener('change', onChange);
        select.addEventListener('ll-lang-sync', function() {
            // Picker button sync only — handled by coderunner_layout syncButton on change.
        });

        let typeTimer = null;
        const onType = function() {
            window.clearTimeout(typeTimer);
            typeTimer = window.setTimeout(function() {
                persistCurrent(split, select, textarea);
            }, 250);
        };
        textarea.addEventListener('input', onType);
        textarea.addEventListener('change', onType);

        const flush = function() {
            persistCurrent(split, select, textarea);
        };
        window.addEventListener('pagehide', flush);
        window.addEventListener('beforeunload', flush);

        [200, 600, 1200, 2500].forEach(function(ms) {
            window.setTimeout(function() {
                const latest = loadState(ctx.key);
                select._llSilentRestore = true;
                if (latest.lang || latest.langValue) {
                    selectOptionForLang(select, normalizeLang(latest.lang), latest.langValue);
                }
                select._llSilentRestore = false;
                applyMounted(textarea);
            }, ms);
        });
    };

    /**
     * @param {Element} split
     */
    const bindSplit = function(split) {
        if (!split || !split.classList.contains('ll-arena-split--coderunner')) {
            return;
        }
        const select = split.querySelector(
            '.ll-cr-ide__lang select, .ll-lang select, select[name*="language"], select[name*="lang"]'
        );
        const textarea = split.querySelector(
            'textarea[name*="answer"], .coderunner-answer textarea, .ll-cr-ide__editor textarea'
        );
        if (select && textarea) {
            attach(split, select, textarea);
        }
    };

    return {
        attach: attach,
        bindSplit: bindSplit,
        normalizeLang: normalizeLang,
        applyMounted: applyMounted,
        persistCurrent: persistCurrent,
        saveTab: saveTab,
        getSavedTab: getSavedTab,
    };
});
