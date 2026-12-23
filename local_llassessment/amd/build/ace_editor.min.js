/**
 * Ace editor helpers — language modes, auto-indent, and Enter behaviour.
 *
 * @module     local_llassessment/ace_editor
 * @copyright  2026 Nex Academy
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
define([], function() {

    const aceModeForLang = function(lang) {
        const raw = String(lang || '').toLowerCase().trim();
        const map = {
            python: 'python', python3: 'python', python2: 'python', pypy3: 'python',
            java: 'java', javascript: 'javascript', js: 'javascript', nodejs: 'javascript',
            cpp: 'c_cpp', 'c++': 'c_cpp', c: 'c_cpp',
            csharp: 'csharp', cs: 'csharp', 'c#': 'csharp',
            php: 'php', ruby: 'ruby', go: 'golang', rust: 'rust',
            kotlin: 'kotlin', swift: 'swift', typescript: 'typescript',
            sql: 'sql', matlab: 'matlab', octave: 'matlab'
        };
        if (map[raw]) {
            return map[raw];
        }
        return raw.replace(/\d+$/, '') || 'text';
    };

    /**
     * @param {HTMLTextAreaElement|null} ta
     * @return {string}
     */
    const langFromTextarea = function(ta) {
        if (!ta) {
            return '';
        }
        const scope = ta.closest('form, .que, .ll-arena-split, .ll-cr-ide') || document;
        const sel = scope.querySelector(
            'select[name*="language"], select[name*="coderunner_language"], .ll-lang select'
        );
        if (sel && sel.value) {
            return String(sel.value);
        }
        const dataLang = ta.getAttribute('data-lang');
        if (dataLang && String(dataLang).trim()) {
            return String(dataLang).trim();
        }
        try {
            const params = JSON.parse(ta.getAttribute('data-params') || '{}');
            if (params && params.lang) {
                return String(params.lang);
            }
        } catch (e) {}
        return '';
    };

    /**
     * @return {string}
     */
    const ensureAceBasePath = function() {
        if (!window.ace || !window.ace.config) {
            return '';
        }
        let base = '';
        try {
            base = window.ace.config.get('basePath') || '';
        } catch (e0) {}
        if (base) {
            return base;
        }
        const scripts = document.getElementsByTagName('script');
        for (let i = 0; i < scripts.length; i++) {
            const src = scripts[i].src || '';
            let m = src.match(/^(.*\/ace)\/ace(?:\.min)?\.js(?:\?|$)/i);
            if (!m && /coderunner\/ace\/ace\.js/i.test(src)) {
                m = [src, src.replace(/\/ace\.js.*$/i, '')];
            }
            if (m && m[1]) {
                base = m[1];
                break;
            }
        }
        if (base) {
            try {
                window.ace.config.set('basePath', base);
            } catch (e1) {}
        }
        return base;
    };

    /**
     * @param {string} name
     * @return {Promise<*>}
     */
    const loadAceModule = function(name) {
        return new Promise(function(resolve) {
            let done = false;
            const ok = function(mod) {
                if (done) {
                    return;
                }
                done = true;
                resolve(mod || null);
            };
            window.setTimeout(function() {
                ok(null);
            }, 6000);
            ensureAceBasePath();
            if (!window.ace) {
                ok(null);
                return;
            }
            try {
                const loaded = window.ace.require(name);
                if (loaded) {
                    ok(loaded);
                    return;
                }
            } catch (e0) {}
            try {
                if (window.ace.config && typeof window.ace.config.loadModule === 'function') {
                    window.ace.config.loadModule(name, function(mod) {
                        ok(mod || null);
                    });
                    return;
                }
            } catch (e1) {}
            ok(null);
        });
    };

    /**
     * @param {string} lang
     * @return {string}
     */
    const resolveAceModePath = function(lang) {
        const modeName = aceModeForLang(lang);
        if (!modeName || modeName === 'text') {
            return '';
        }
        try {
            const modelist = window.ace.require('ace/ext/modelist');
            if (modelist) {
                const nameMap = {octave: 'matlab', nodejs: 'javascript', 'c#': 'cs', pypy3: 'python'};
                let language = String(lang || '').toLowerCase();
                if (nameMap[language]) {
                    language = nameMap[language];
                }
                const candidates = [language, language.replace(/\d+$/, ''), modeName];
                for (let i = 0; i < candidates.length; i++) {
                    const candidate = candidates[i];
                    const filename = 'input.' + candidate;
                    const result = modelist.modesByName[candidate]
                        || modelist.modesByName[candidate.toLowerCase()]
                        || modelist.getModeForPath(filename)
                        || modelist.getModeForPath(filename.toLowerCase());
                    if (result && result.mode && result.name !== 'text') {
                        return result.mode;
                    }
                }
            }
        } catch (e) {}
        return 'ace/mode/' + modeName;
    };

    /**
     * @param {Object} ed
     * @param {HTMLTextAreaElement|null} ta
     */
    const applyEditorOptions = function(ed, ta) {
        if (!ed) {
            return;
        }
        try {
            ed.setReadOnly(false);
            ed.setOptions({
                behavioursEnabled: true,
                wrapBehavioursEnabled: true,
                enableAutoIndent: true,
                useSoftTabs: true,
                tabSize: 4,
                newLineMode: 'unix',
                enableBasicAutocompletion: true,
                enableLiveAutocompletion: true
            });
            ed.setBehavioursEnabled(true);
            // Let CodeRunner manage Tab capture/release when its UI wrapper is active.
            if (!ta || !ta.current_ui_wrapper) {
                ed.commands.bindKeys({'Tab': 'indent', 'Shift-Tab': 'outdent'});
            }
        } catch (e1) {}
    };

    /**
     * @param {Object} ed
     * @param {HTMLTextAreaElement|null} ta
     * @return {Promise}
     */
    const ensureLanguageMode = function(ed, ta) {
        if (!ed || !window.ace) {
            return Promise.resolve();
        }
        ensureAceBasePath();
        const lang = langFromTextarea(ta);
        const modePath = resolveAceModePath(lang);
        applyEditorOptions(ed, ta);

        return Promise.all([
            loadAceModule('ace/ext/language_tools'),
            loadAceModule('ace/ext/modelist')
        ]).then(function() {
            if (!modePath) {
                applyEditorOptions(ed, ta);
                return null;
            }
            return loadAceModule(modePath).then(function(mod) {
                return new Promise(function(resolve) {
                    let done = false;
                    const finish = function() {
                        if (done) {
                            return;
                        }
                        done = true;
                        applyEditorOptions(ed, ta);
                        try {
                            ed.resize(true);
                        } catch (e3) {}
                        resolve(mod);
                    };
                    window.setTimeout(finish, 4000);
                    try {
                        if (mod && mod.Mode) {
                            ed.session.setMode(new mod.Mode());
                            finish();
                            return;
                        }
                    } catch (e0) {}
                    try {
                        ed.session.setMode(modePath, finish);
                    } catch (e1) {
                        try {
                            ed.session.setMode(modePath);
                        } catch (e2) {}
                        finish();
                    }
                });
            });
        }).catch(function() {
            applyEditorOptions(ed, ta);
            if (modePath) {
                try {
                    ed.session.setMode(modePath);
                } catch (e) {}
            }
        });
    };

    /**
     * @param {HTMLTextAreaElement|null} ta
     * @return {Element|null}
     */
    const findAceElement = function(ta) {
        if (!ta) {
            return null;
        }
        const wrapper = document.getElementById(ta.id + '_wrapper');
        if (wrapper) {
            const inWrap = wrapper.querySelector('.ace_editor');
            if (inWrap) {
                return inWrap;
            }
        }
        let parent = ta.parentElement;
        while (parent) {
            if (parent.classList && parent.classList.contains('ace_editor')) {
                return parent;
            }
            const nested = parent.querySelector && parent.querySelector(':scope > .ace_editor, .ui_wrapper .ace_editor');
            if (nested) {
                return nested;
            }
            parent = parent.parentElement;
        }
        return null;
    };

    /**
     * @param {Object} ed
     * @param {HTMLTextAreaElement|null} ta
     * @return {Promise}
     */
    const enhance = function(ed, ta) {
        if (!ed) {
            return Promise.resolve();
        }
        return ensureLanguageMode(ed, ta);
    };

    /**
     * @param {HTMLTextAreaElement|null} ta
     * @return {Promise}
     */
    const enhanceTextarea = function(ta) {
        if (!ta || !window.ace) {
            return Promise.resolve();
        }
        const aceEl = findAceElement(ta);
        if (!aceEl) {
            return Promise.resolve();
        }
        try {
            return enhance(window.ace.edit(aceEl), ta);
        } catch (e) {
            return Promise.resolve();
        }
    };

    /**
     * @param {Element|Document} root
     * @return {Promise}
     */
    const enhanceAllIn = function(root) {
        const scope = root || document;
        const areas = Array.prototype.filter.call(
            scope.querySelectorAll('textarea[name*="answer"]'),
            function(ta) {
                if (!ta || ta.classList.contains('ace_text-input')) {
                    return false;
                }
                return !!ta.closest('.que.coderunner, .ll-arena-split--coderunner, .ll-arena-question-wrap');
            }
        );
        return Promise.all(areas.map(enhanceTextarea));
    };

    /**
     * Prevent quiz form handlers from swallowing Enter inside Ace.
     * Do not intercept Monaco — capture-phase stopPropagation blocks suggest Accept.
     */
    const bindEnterGuard = function() {
        if (window.__llAceEnterGuard) {
            return;
        }
        window.__llAceEnterGuard = true;
        document.addEventListener('keydown', function(ev) {
            if (ev.key !== 'Enter' || ev.isComposing) {
                return;
            }
            const t = ev.target;
            if (!t || !t.closest) {
                return;
            }
            // Monaco has its own guard; capture-stop here breaks Enter-to-accept suggest.
            if (t.closest('.monaco-editor, .ll-nex__monaco, .ll-nex__stage--monaco')) {
                return;
            }
            if (t.closest('.ace_editor, .ace_text-input, .ll-nex__stage, .ll-cr-ide__editor')) {
                ev.stopPropagation();
            }
        }, true);
    };

    bindEnterGuard();

    return {
        enhance: enhance,
        enhanceTextarea: enhanceTextarea,
        enhanceAllIn: enhanceAllIn,
        langFromTextarea: langFromTextarea,
        applyEditorOptions: applyEditorOptions,
    };
});
