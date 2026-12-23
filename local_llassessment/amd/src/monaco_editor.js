/**
 * Monaco editor for LL Assessment arena (NexPractice-compatible).
 * Replaces CodeRunner Ace when available; keeps the answer textarea in sync.
 *
 * @module     local_llassessment/monaco_editor
 * @copyright  2026 Nex Academy
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
define(['local_llassessment/ace_editor'], function(AceEditor) {

    const MONACO_VS = 'https://cdn.jsdelivr.net/npm/monaco-editor@0.52.2/min/vs';

    const MONACO_LANG = {
        python3: 'python', python: 'python', python2: 'python', pypy3: 'python',
        java: 'java', javascript: 'javascript', js: 'javascript', nodejs: 'javascript',
        node: 'javascript', cpp: 'cpp', 'c++': 'cpp', cxx: 'cpp', c: 'c', c_cpp: 'cpp',
        php: 'php', csharp: 'csharp', cs: 'csharp', 'c#': 'csharp',
        ruby: 'ruby', rb: 'ruby', perl: 'perl', pl: 'perl',
        go: 'go', golang: 'go', rust: 'rust',
        kotlin: 'kotlin', swift: 'swift', typescript: 'typescript', ts: 'typescript',
        sql: 'sql', mysql: 'mysql', postgresql: 'pgsql', pgsql: 'pgsql',
        bash: 'shell', sh: 'shell', shell: 'shell', r: 'r', lua: 'lua',
        html: 'html', css: 'css', xml: 'xml', json: 'json',
        matlab: 'plaintext', octave: 'plaintext', plaintext: 'plaintext', text: 'plaintext'
    };

    const KNOWN_MONACO = {
        python: 1, java: 1, javascript: 1, typescript: 1, cpp: 1, c: 1, csharp: 1,
        php: 1, ruby: 1, perl: 1, go: 1, rust: 1, kotlin: 1, swift: 1, sql: 1, mysql: 1,
        pgsql: 1, shell: 1, r: 1, lua: 1, html: 1, css: 1, xml: 1, json: 1, plaintext: 1
    };

    let loading = null;
    let completionsRegistered = false;

    /**
     * Map CodeRunner language ids to valid Monaco language ids.
     * Invalid ids break highlighting and language features (incl. auto brackets).
     *
     * @param {string} lang
     * @return {string}
     */
    const monacoLangFor = function(lang) {
        let key = String(lang || '').toLowerCase().trim().replace(/\*+$/, '');
        if (!key) {
            return 'plaintext';
        }
        if (MONACO_LANG[key]) {
            return MONACO_LANG[key];
        }
        key = key.replace(/_(?:jobe|scratchpad|sandbox|test|program).*$/, '');
        if (MONACO_LANG[key]) {
            return MONACO_LANG[key];
        }
        const noDotVer = key.replace(/(\.\d+)+$/, '');
        if (MONACO_LANG[noDotVer]) {
            return MONACO_LANG[noDotVer];
        }
        const noDigits = noDotVer.replace(/\d+$/, '');
        if (MONACO_LANG[noDigits]) {
            return MONACO_LANG[noDigits];
        }
        if (/^python/.test(key)) {
            return 'python';
        }
        if (/^java(?!script)/.test(key)) {
            return 'java';
        }
        if (/^ruby|^rb\b/.test(key)) {
            return 'ruby';
        }
        if (/^perl|^pl\b/.test(key)) {
            return 'perl';
        }
        if (/^(cpp|c\+\+|cxx)/.test(key)) {
            return 'cpp';
        }
        if (/^(cs|c#|csharp)/.test(key)) {
            return 'csharp';
        }
        if (/^(js|node|javascript)/.test(key)) {
            return 'javascript';
        }
        if (/^php/.test(key)) {
            return 'php';
        }
        // Plain C (c, c11, c17) — not csharp / cpp / clojure.
        if (/^c(?:\d+)?$/.test(key) || key === 'c_cpp') {
            return key === 'c_cpp' ? 'cpp' : 'c';
        }
        if (KNOWN_MONACO[noDigits]) {
            return noDigits;
        }
        return 'plaintext';
    };

    const themeFor = function(theme) {
        return theme === 'dark' ? 'vs-dark' : 'vs';
    };

    // Moodle RequireJS + Monaco AMD both claim window.require/define.
    // Keep Monaco's loader private; wrap globals so anonymous/vs defines never hit Moodle.
    let moodleRequire = null;
    let moodleDefine = null;
    let monacoRequire = null;
    let monacoDefine = null;
    let amdShimInstalled = false;

    const isMonacoModuleId = function(id) {
        const s = String(id || '');
        return s.indexOf('vs/') === 0 || s.indexOf('css!vs/') === 0;
    };

    const ensureAmdShim = function() {
        if (!monacoRequire || !monacoDefine || !moodleRequire || !moodleDefine) {
            return;
        }

        const routedRequire = function(deps, callback, errback, optional) {
            try {
                if (typeof deps === 'string' && isMonacoModuleId(deps)) {
                    return monacoRequire.apply(monacoRequire, arguments);
                }
                if (Array.isArray(deps) && deps.length && deps.every(function(d) {
                    return typeof d === 'string' && isMonacoModuleId(d);
                })) {
                    return monacoRequire.apply(monacoRequire, arguments);
                }
            } catch (eRoute) {
                // Fall through.
            }
            return moodleRequire.apply(moodleRequire, arguments);
        };

        try {
            Object.keys(moodleRequire).forEach(function(k) {
                try {
                    if (typeof moodleRequire[k] !== 'undefined') {
                        routedRequire[k] = moodleRequire[k];
                    }
                } catch (eCopy) {}
            });
        } catch (eKeys) {}
        if (typeof moodleRequire.config === 'function') {
            routedRequire.config = function() {
                return moodleRequire.config.apply(moodleRequire, arguments);
            };
        }

        const routedDefine = function(name) {
            // Anything Monaco-shaped (anonymous or vs/*) must NOT enter Moodle RequireJS —
            // that throws "Mismatched anonymous define() module".
            const anonymous = typeof name !== 'string';
            if (anonymous || isMonacoModuleId(name)) {
                try {
                    return monacoDefine.apply(monacoDefine, arguments);
                } catch (eM) {
                    return;
                }
            }
            return moodleDefine.apply(moodleDefine, arguments);
        };
        // Do not share Moodle's amd object identity.
        routedDefine.amd = {jQuery: true};

        const lock = function(key, value) {
            try {
                Object.defineProperty(window, key, {
                    configurable: true,
                    enumerable: true,
                    get: function() {
                        return value;
                    },
                    set: function(next) {
                        // Moodle reclaiming define/require — keep our router, remember theirs.
                        if (key === 'define' && next && next !== routedDefine && next !== monacoDefine) {
                            moodleDefine = next;
                        }
                        if (key === 'require' && next && next !== routedRequire && next !== monacoRequire) {
                            moodleRequire = next;
                            window.requirejs = next;
                        }
                    }
                });
            } catch (eLock) {
                window[key] = value;
            }
        };

        lock('define', routedDefine);
        lock('require', routedRequire);
        window.requirejs = moodleRequire;

        // Safety net: never surface Monaco/RequireJS mismatch to the console as uncaught.
        if (!moodleRequire._llMismatchPatched) {
            moodleRequire._llMismatchPatched = true;
            const prevOnError = moodleRequire.onError;
            moodleRequire.onError = function(err) {
                if (err && (err.requireType === 'mismatch'
                        || /mismatch/i.test(String((err && err.message) || '')))) {
                    return;
                }
                if (typeof prevOnError === 'function') {
                    return prevOnError.apply(this, arguments);
                }
            };
        }

        amdShimInstalled = true;
    };

    /**
     * Ensure a Monaco language pack is loaded via Monaco's AMD only, then run fn.
     *
     * @param {string} id
     * @param {Function} fn
     */
    const whenLanguageReady = function(id, fn) {
        ensureAmdShim();
        const langId = id || 'plaintext';
        if (!monacoRequire || langId === 'plaintext') {
            fn();
            return;
        }
        const mod = 'vs/basic-languages/' + langId + '/' + langId;
        try {
            monacoRequire([mod], function() {
                fn();
            }, function() {
                fn();
            });
        } catch (e) {
            fn();
        }
    };

    const loadMonaco = function() {
        if (window.monaco && window.monaco.editor) {
            ensureAmdShim();
            return Promise.resolve(window.monaco);
        }
        if (loading) {
            return loading;
        }
        loading = new Promise(function(resolve, reject) {
            window.MonacoEnvironment = {
                getWorkerUrl: function() {
                    const base = MONACO_VS.replace(/\/vs$/, '/');
                    const src = 'self.MonacoEnvironment={baseUrl:' + JSON.stringify(base) +
                        '};importScripts(' + JSON.stringify(MONACO_VS + '/base/worker/workerMain.js') + ');';
                    return 'data:text/javascript;charset=utf-8,' + encodeURIComponent(src);
                }
            };
            moodleRequire = window.require;
            moodleDefine = window.define;
            const script = document.createElement('script');
            script.src = MONACO_VS + '/loader.js';
            script.async = true;
            script.onload = function() {
                try {
                    monacoRequire = window.require;
                    monacoDefine = window.define;
                    monacoRequire.config({paths: {vs: MONACO_VS}});
                    const langModules = [
                        'vs/basic-languages/python/python',
                        'vs/basic-languages/java/java',
                        'vs/basic-languages/ruby/ruby',
                        'vs/basic-languages/perl/perl',
                        'vs/basic-languages/c/c',
                        'vs/basic-languages/cpp/cpp',
                        'vs/basic-languages/csharp/csharp',
                        'vs/basic-languages/php/php',
                        'vs/basic-languages/go/go',
                        'vs/basic-languages/rust/rust',
                        'vs/basic-languages/kotlin/kotlin',
                        'vs/basic-languages/swift/swift',
                        'vs/basic-languages/javascript/javascript',
                        'vs/basic-languages/typescript/typescript',
                        'vs/basic-languages/sql/sql',
                        'vs/basic-languages/mysql/mysql',
                        'vs/basic-languages/pgsql/pgsql',
                        'vs/basic-languages/shell/shell',
                        'vs/basic-languages/r/r',
                        'vs/basic-languages/lua/lua',
                        'vs/basic-languages/html/html',
                        'vs/basic-languages/css/css',
                        'vs/basic-languages/xml/xml',
                        'vs/basic-languages/markdown/markdown'
                    ];
                    const finish = function() {
                        // Restore Moodle first, then install router on top.
                        try {
                            window.require = moodleRequire;
                            window.define = moodleDefine;
                            window.requirejs = moodleRequire;
                        } catch (eRest) {}
                        ensureAmdShim();
                        if (window.monaco) {
                            resolve(window.monaco);
                        } else {
                            reject(new Error('monaco missing'));
                        }
                    };
                    monacoRequire(['vs/editor/editor.main'], function() {
                        try {
                            monacoRequire(langModules, finish, finish);
                        } catch (ePre) {
                            finish();
                        }
                    });
                } catch (err) {
                    try {
                        window.require = moodleRequire;
                        window.define = moodleDefine;
                    } catch (eRest) {}
                    reject(err);
                }
            };
            script.onerror = function() {
                try {
                    window.require = moodleRequire;
                    window.define = moodleDefine;
                } catch (eRest) {}
                reject(new Error('monaco loader'));
            };
            document.head.appendChild(script);
        }).catch(function(err) {
            loading = null;
            throw err;
        });
        return loading;
    };

    const registerCompletions = function(monaco) {
        if (completionsRegistered || !monaco || !monaco.languages) {
            return;
        }
        completionsRegistered = true;
        const Kind = monaco.languages.CompletionItemKind;
        const Snippet = monaco.languages.CompletionItemInsertTextRule.InsertAsSnippet;
        const packs = {
            python: {
                words: ['False', 'None', 'True', 'and', 'as', 'assert', 'async', 'await', 'break',
                    'class', 'continue', 'def', 'del', 'elif', 'else', 'except', 'finally', 'for',
                    'from', 'global', 'if', 'import', 'in', 'is', 'lambda', 'nonlocal', 'not', 'or',
                    'pass', 'raise', 'return', 'try', 'while', 'with', 'yield', 'print', 'len',
                    'range', 'enumerate', 'zip', 'map', 'filter', 'sorted', 'list', 'dict', 'set',
                    'str', 'int', 'float', 'bool', 'input', 'open'],
                snippets: [
                    {label: 'def', insertText: 'def ${1:name}(${2:args}):\n\t${3:pass}'},
                    {label: 'for', insertText: 'for ${1:i} in ${2:range(n)}:\n\t${3:pass}'},
                    {label: 'if', insertText: 'if ${1:cond}:\n\t${2:pass}'},
                    {label: 'while', insertText: 'while ${1:cond}:\n\t${2:pass}'},
                    {label: 'class', insertText: 'class ${1:Name}:\n\tdef __init__(self${2:}):\n\t\t${3:pass}'}
                ]
            },
            java: {
                words: ['abstract', 'assert', 'boolean', 'break', 'byte', 'case', 'catch', 'char',
                    'class', 'const', 'continue', 'default', 'do', 'double', 'else', 'enum',
                    'extends', 'final', 'finally', 'float', 'for', 'if', 'implements', 'import',
                    'instanceof', 'int', 'interface', 'long', 'new', 'package', 'private',
                    'protected', 'public', 'return', 'short', 'static', 'strictfp', 'super',
                    'switch', 'synchronized', 'this', 'throw', 'throws', 'try', 'void', 'while',
                    'true', 'false', 'null', 'String', 'System'],
                snippets: [
                    {label: 'sout', insertText: 'System.out.println(${1:});'},
                    {label: 'main', insertText: 'public static void main(String[] args) {\n\t${1}\n}'},
                    {label: 'for', insertText: 'for (int ${1:i} = 0; ${1:i} < ${2:n}; ${1:i}++) {\n\t${3}\n}'}
                ]
            },
            cpp: {
                words: ['auto', 'bool', 'break', 'case', 'catch', 'char', 'class', 'const',
                    'continue', 'default', 'delete', 'do', 'double', 'else', 'enum', 'false',
                    'float', 'for', 'if', 'int', 'long', 'namespace', 'new', 'nullptr', 'private',
                    'protected', 'public', 'return', 'short', 'signed', 'sizeof', 'static',
                    'struct', 'switch', 'template', 'this', 'throw', 'true', 'try', 'typedef',
                    'typename', 'unsigned', 'using', 'void', 'while', 'cout', 'cin', 'endl',
                    'string', 'vector', 'map', 'set', 'pair'],
                snippets: [
                    {label: 'main', insertText: 'int main() {\n\t${1}\n\treturn 0;\n}'},
                    {label: 'for', insertText: 'for (int ${1:i} = 0; ${1:i} < ${2:n}; ++${1:i}) {\n\t${3}\n}'},
                    {label: 'cout', insertText: 'std::cout << ${1:} << std::endl;'}
                ]
            },
            c: {
                words: ['auto', 'break', 'case', 'char', 'const', 'continue', 'default', 'do',
                    'double', 'else', 'enum', 'extern', 'float', 'for', 'goto', 'if', 'int',
                    'long', 'register', 'return', 'short', 'signed', 'sizeof', 'static',
                    'struct', 'switch', 'typedef', 'union', 'unsigned', 'void', 'volatile',
                    'while', 'printf', 'scanf', 'NULL'],
                snippets: [
                    {label: 'main', insertText: 'int main() {\n\t${1}\n\treturn 0;\n}'},
                    {label: 'printf', insertText: 'printf("${1:%s}\\n"${2:});'}
                ]
            },
            javascript: {
                words: ['await', 'break', 'case', 'catch', 'class', 'const', 'continue',
                    'debugger', 'default', 'delete', 'do', 'else', 'export', 'extends', 'false',
                    'finally', 'for', 'function', 'if', 'import', 'in', 'instanceof', 'let',
                    'new', 'null', 'return', 'super', 'switch', 'this', 'throw', 'true', 'try',
                    'typeof', 'var', 'void', 'while', 'with', 'yield', 'async', 'console',
                    'Array', 'Object', 'Math', 'JSON', 'Promise', 'Map', 'Set'],
                snippets: [
                    {label: 'log', insertText: 'console.log(${1:});'},
                    {label: 'for', insertText: 'for (let ${1:i} = 0; ${1:i} < ${2:n}; ${1:i}++) {\n\t${3}\n}'},
                    {label: 'fn', insertText: 'function ${1:name}(${2:args}) {\n\t${3}\n}'}
                ]
            }
        };
        packs.typescript = packs.javascript;

        Object.keys(packs).forEach(function(lang) {
            const pack = packs[lang];
            monaco.languages.registerCompletionItemProvider(lang, {
                triggerCharacters: ['.', '_'],
                provideCompletionItems: function(model, position) {
                    const word = model.getWordUntilPosition(position);
                    const range = {
                        startLineNumber: position.lineNumber,
                        endLineNumber: position.lineNumber,
                        startColumn: word.startColumn,
                        endColumn: word.endColumn
                    };
                    const suggestions = [];
                    (pack.words || []).forEach(function(w) {
                        suggestions.push({
                            label: w,
                            kind: Kind.Keyword,
                            insertText: w,
                            range: range
                        });
                    });
                    (pack.snippets || []).forEach(function(s) {
                        suggestions.push({
                            label: s.label,
                            kind: Kind.Snippet,
                            insertText: s.insertText,
                            insertTextRules: Snippet,
                            range: range
                        });
                    });
                    return {suggestions: suggestions};
                }
            });
        });
    };

    /**
     * @param {HTMLElement} stage
     * @return {HTMLTextAreaElement|null}
     */
    const findAnswerTextarea = function(stage) {
        if (!stage) {
            return null;
        }
        return stage.querySelector('textarea[name*="answer"]:not(.ace_text-input)')
            || stage.querySelector('.coderunner-answer textarea:not(.ace_text-input)');
    };

    /**
     * Hide/destroy Ace UI while keeping the answer textarea for Moodle submit.
     *
     * @param {HTMLElement} stage
     * @param {HTMLTextAreaElement|null} ta
     */
    const hideAceUi = function(stage, ta) {
        if (!stage) {
            return;
        }
        stage.classList.add('ll-nex__stage--monaco');

        // Destroy Ace instances so they cannot steal focus or re-layout.
        stage.querySelectorAll('.ace_editor').forEach(function(el) {
            try {
                if (window.ace) {
                    const ed = window.ace.edit(el);
                    if (ed && typeof ed.destroy === 'function') {
                        ed.destroy();
                    }
                }
            } catch (e0) {
                // Ignore.
            }
            el.classList.add('ll-nex-ace-hidden');
            el.setAttribute('aria-hidden', 'true');
            el.style.cssText = 'display:none!important;visibility:hidden!important;height:0!important;' +
                'width:0!important;min-height:0!important;overflow:hidden!important;position:absolute!important;' +
                'opacity:0!important;pointer-events:none!important;';
        });

        stage.querySelectorAll('.ui_wrapper, .ace-editor, .ace_editor').forEach(function(el) {
            el.classList.add('ll-nex-ace-hidden');
            el.setAttribute('aria-hidden', 'true');
            el.style.cssText = 'display:none!important;visibility:hidden!important;height:0!important;' +
                'width:0!important;min-height:0!important;overflow:hidden!important;position:absolute!important;' +
                'opacity:0!important;pointer-events:none!important;';
        });

        // Collapse CodeRunner wrappers that only existed to host Ace.
        stage.querySelectorAll('.coderunner-answer, .ablock, .answer, .prompt').forEach(function(w) {
            if (w.querySelector('.ll-nex__monaco')) {
                return;
            }
            w.classList.add('ll-nex-ace-host');
            w.style.minHeight = '0';
            w.style.height = 'auto';
        });

        if (ta) {
            ta.classList.add('ll-nex-hidden-textarea');
            ta.setAttribute('aria-hidden', 'true');
            ta.setAttribute('tabindex', '-1');
            ta.style.cssText = 'position:absolute!important;opacity:0!important;pointer-events:none!important;' +
                'height:0!important;width:0!important;overflow:hidden!important;';
            // Keep textarea as a direct stage child so form submit still finds it.
            if (ta.parentElement !== stage) {
                stage.appendChild(ta);
            }
        }
    };

    /**
     * Keep Ace suppressed if CodeRunner recreates it after language change.
     *
     * @param {HTMLElement} stage
     * @param {HTMLTextAreaElement|null} ta
     */
    const watchAceResurrection = function(stage, ta) {
        if (!stage || stage._llAceWatch) {
            return;
        }
        stage._llAceWatch = true;
        const mo = new MutationObserver(function() {
            if (!stage.classList.contains('ll-nex__stage--monaco')) {
                return;
            }
            const resurrected = stage.querySelector('.ace_editor:not(.ll-nex-ace-hidden), .ui_wrapper:not(.ll-nex-ace-hidden)');
            if (resurrected) {
                hideAceUi(stage, ta || findAnswerTextarea(stage));
            }
        });
        mo.observe(stage, {childList: true, subtree: true});
    };

    /**
     * @param {HTMLElement} stage
     * @param {Object} prefs
     * @param {Object} [hooks]
     * @return {Promise<Object|null>}
     */
    const mount = function(stage, prefs, hooks) {
        hooks = hooks || {};
        prefs = prefs || {};
        const ta = findAnswerTextarea(stage);
        if (!stage || !ta) {
            return Promise.resolve(null);
        }
        if (stage._llMonacoApi) {
            return Promise.resolve(stage._llMonacoApi);
        }

        return loadMonaco().then(function(monaco) {
            hideAceUi(stage, ta);
            watchAceResurrection(stage, ta);
            registerCompletions(monaco);

            let host = stage.querySelector('.ll-nex__monaco');
            if (!host) {
                host = document.createElement('div');
                host.className = 'll-nex__monaco';
                // Put Monaco first so it owns the stage layout.
                stage.insertBefore(host, stage.firstChild);
            }
            host.style.display = 'block';
            host.style.width = '100%';
            host.style.height = '100%';
            host.style.minHeight = '280px';
            host.style.flex = '1 1 auto';
            host.style.position = 'relative';
            host.style.zIndex = '2';

            // Re-hide after a tick — CodeRunner often finishes Ace init async.
            [50, 200, 600, 1500].forEach(function(ms) {
                window.setTimeout(function() {
                    hideAceUi(stage, ta);
                }, ms);
            });

            const lang = AceEditor.langFromTextarea(ta);
            ensureAmdShim();
            const autocompleteOn = !!(prefs && prefs.autocomplete);
            const editor = monaco.editor.create(host, {
                value: ta.value || '',
                language: monacoLangFor(lang),
                theme: themeFor(prefs.theme),
                automaticLayout: true,
                fontSize: prefs.fontSize || 14,
                fontFamily: "'IBM Plex Mono', ui-monospace, Menlo, Monaco, monospace",
                fontLigatures: true,
                minimap: {enabled: true},
                stickyScroll: {enabled: true},
                bracketPairColorization: {enabled: true},
                autoClosingBrackets: 'always',
                autoClosingQuotes: 'always',
                autoClosingOvertype: 'always',
                autoSurround: 'languageDefined',
                matchBrackets: 'always',
                smoothScrolling: true,
                cursorBlinking: 'smooth',
                renderLineHighlight: 'line',
                padding: {top: 8, bottom: 8},
                tabSize: prefs.tabSize || 4,
                insertSpaces: true,
                wordWrap: 'off',
                scrollBeyondLastLine: false,
                mouseWheelZoom: true,
                formatOnPaste: true,
                fixedOverflowWidgets: true,
                quickSuggestions: autocompleteOn
                    ? {other: true, comments: false, strings: true}
                    : false,
                quickSuggestionsDelay: 40,
                suggestOnTriggerCharacters: autocompleteOn,
                wordBasedSuggestions: autocompleteOn ? 'currentDocument' : 'off',
                tabCompletion: autocompleteOn ? 'on' : 'off',
                snippetSuggestions: autocompleteOn ? 'inline' : 'none',
                acceptSuggestionOnEnter: autocompleteOn ? 'on' : 'off',
                parameterHints: {enabled: autocompleteOn},
                suggest: {
                    showKeywords: autocompleteOn,
                    showSnippets: autocompleteOn,
                    showWords: autocompleteOn,
                    preview: autocompleteOn,
                    insertMode: 'insert',
                    snippetsPreventQuickSuggestions: false,
                    selectionMode: 'always'
                }
            });

            // Do not force-open suggest on every keypress — that steals ArrowDown
            // when the widget is empty/stale and blocks normal cursor movement.
            editor.onDidChangeModelContent(function(e) {
                ta.value = editor.getValue();
                try {
                    ta.dispatchEvent(new Event('input', {bubbles: true}));
                    ta.dispatchEvent(new Event('change', {bubbles: true}));
                } catch (err) {
                    // Ignore.
                }
                if (typeof hooks.onChange === 'function') {
                    hooks.onChange(editor.getValue());
                }
            });

            editor.onDidChangeCursorPosition(function(e) {
                if (typeof hooks.onCursor === 'function') {
                    hooks.onCursor({
                        row: (e.position.lineNumber || 1) - 1,
                        column: (e.position.column || 1) - 1
                    });
                }
            });

            const api = {
                kind: 'monaco',
                editor: editor,
                host: host,
                textarea: ta,
                getValue: function() {
                    return editor.getValue();
                },
                setValue: function(text) {
                    const next = text || '';
                    if (editor.getValue() === next) {
                        return;
                    }
                    editor.setValue(next);
                    ta.value = next;
                },
                layout: function() {
                    editor.layout();
                },
                setTheme: function(theme) {
                    monaco.editor.setTheme(themeFor(theme));
                },
                setOptions: function(nextPrefs) {
                    const autocompleteOn = !!(nextPrefs && nextPrefs.autocomplete);
                    editor.updateOptions({
                        fontSize: nextPrefs.fontSize || 14,
                        tabSize: nextPrefs.tabSize || 4,
                        insertSpaces: true,
                        quickSuggestions: autocompleteOn
                            ? {other: true, comments: false, strings: true}
                            : false,
                        suggestOnTriggerCharacters: autocompleteOn,
                        wordBasedSuggestions: autocompleteOn ? 'currentDocument' : 'off',
                        tabCompletion: autocompleteOn ? 'on' : 'off',
                        snippetSuggestions: autocompleteOn ? 'inline' : 'none',
                        acceptSuggestionOnEnter: autocompleteOn ? 'on' : 'off',
                        parameterHints: {enabled: autocompleteOn},
                        suggest: {
                            showKeywords: autocompleteOn,
                            showSnippets: autocompleteOn,
                            showWords: autocompleteOn,
                            preview: autocompleteOn
                        }
                    });
                    monaco.editor.setTheme(themeFor(nextPrefs.theme));
                    if (!autocompleteOn) {
                        try {
                            editor.trigger('ll', 'hideSuggestWidget', {});
                        } catch (eHide) {
                            // Ignore.
                        }
                    }
                },
                setLanguage: function(langKey) {
                    let value = '';
                    try {
                        value = editor.getValue();
                        ta.value = value;
                    } catch (eFlush) {
                        value = ta.value || '';
                    }
                    const id = monacoLangFor(langKey);
                    ta.setAttribute('data-lang', String(langKey || id));
                    ensureAmdShim();
                    whenLanguageReady(id, function() {
                        ensureAmdShim();
                        const model = editor.getModel();
                        if (model) {
                            try {
                                monaco.editor.setModelLanguage(model, id);
                            } catch (eLang) {
                                try {
                                    monaco.editor.setModelLanguage(model, 'plaintext');
                                } catch (e2) {}
                            }
                        }
                        editor.updateOptions({
                            autoClosingBrackets: 'always',
                            autoClosingQuotes: 'always',
                            matchBrackets: 'always'
                        });
                    });
                },
                flush: function() {
                    ta.value = editor.getValue();
                    return ta.value;
                },
                dispose: function() {
                    try {
                        editor.dispose();
                    } catch (e) {
                        // Ignore.
                    }
                    stage._llMonacoApi = null;
                }
            };

            stage._llMonacoApi = api;
            stage.classList.add('ll-nex__stage--monaco');

            // Keep Monaco in sync if MultilangEditor / Ace writes the textarea.
            if (!ta._llMonacoSync) {
                ta._llMonacoSync = true;
                const syncFromTa = function() {
                    if (!stage._llMonacoApi) {
                        return;
                    }
                    const cur = stage._llMonacoApi.getValue();
                    if (ta.value !== cur && document.activeElement
                            && !host.contains(document.activeElement)) {
                        stage._llMonacoApi.setValue(ta.value);
                    }
                };
                ta.addEventListener('input', syncFromTa);
                ta.addEventListener('change', syncFromTa);
            }

            window.setTimeout(function() {
                editor.layout();
            }, 60);

            return api;
        });
    };

    // Stop Enter from bubbling to Moodle form submit handlers AFTER Monaco handles it.
    // Capture-phase stopPropagation prevented acceptSuggestionOnEnter / cursor keys.
    if (!window.__llMonacoEnterGuard) {
        window.__llMonacoEnterGuard = true;
        document.addEventListener('keydown', function(ev) {
            if (ev.key !== 'Enter' || ev.isComposing) {
                return;
            }
            const t = ev.target;
            if (!t || !t.closest) {
                return;
            }
            if (t.closest('.monaco-editor, .ll-nex__monaco, .ll-nex__stage--monaco, .suggest-widget')) {
                // Bubble phase: Monaco already processed Enter (accept suggest or newline).
                ev.stopPropagation();
            }
        }, false);
    }

    /**
     * Mount a read-only Monaco editor (review / display only).
     *
     * @param {HTMLElement} host
     * @param {{value?: string, language?: string, theme?: string, fontSize?: number}} [options]
     * @return {Promise<Object|null>}
     */
    const mountReadonly = function(host, options) {
        options = options || {};
        if (!host) {
            return Promise.resolve(null);
        }
        if (host._llMonacoReadonly) {
            const existing = host._llMonacoReadonly;
            if (typeof options.value === 'string' && existing.getValue() !== options.value) {
                existing.setValue(options.value);
            }
            if (options.language) {
                existing.setLanguage(options.language);
            }
            window.setTimeout(function() {
                existing.layout();
            }, 40);
            return Promise.resolve(existing);
        }

        return loadMonaco().then(function(monaco) {
            ensureAmdShim();
            const langId = monacoLangFor(options.language || 'python3');
            host.classList.add('ll-nex__monaco', 'll-nex__monaco--readonly');
            host.style.display = 'block';
            host.style.width = '100%';
            host.style.height = '100%';
            host.style.minHeight = '280px';
            host.style.position = 'relative';

            return new Promise(function(resolve) {
                whenLanguageReady(langId, function() {
                    ensureAmdShim();
                    const editor = monaco.editor.create(host, {
                        value: options.value || '',
                        language: langId,
                        theme: themeFor(options.theme || 'dark'),
                        readOnly: true,
                        domReadOnly: true,
                        automaticLayout: true,
                        fontSize: options.fontSize || 14,
                        fontFamily: "'IBM Plex Mono', ui-monospace, Menlo, Monaco, monospace",
                        fontLigatures: true,
                        minimap: {enabled: false},
                        stickyScroll: {enabled: false},
                        bracketPairColorization: {enabled: true},
                        matchBrackets: 'always',
                        smoothScrolling: true,
                        renderLineHighlight: 'none',
                        padding: {top: 10, bottom: 10},
                        tabSize: 4,
                        insertSpaces: true,
                        wordWrap: 'off',
                        scrollBeyondLastLine: false,
                        mouseWheelZoom: true,
                        contextmenu: false,
                        quickSuggestions: false,
                        suggestOnTriggerCharacters: false,
                        wordBasedSuggestions: 'off',
                        snippetSuggestions: 'none',
                        acceptSuggestionOnEnter: 'off',
                        parameterHints: {enabled: false},
                        folding: true,
                        lineNumbers: 'on'
                    });

                    const api = {
                        kind: 'monaco-readonly',
                        editor: editor,
                        host: host,
                        getValue: function() {
                            return editor.getValue();
                        },
                        setValue: function(text) {
                            const next = text || '';
                            if (editor.getValue() !== next) {
                                editor.setValue(next);
                            }
                        },
                        layout: function() {
                            try {
                                editor.layout();
                            } catch (e) {
                                // Ignore.
                            }
                        },
                        setLanguage: function(langKey) {
                            const id = monacoLangFor(langKey);
                            whenLanguageReady(id, function() {
                                const model = editor.getModel();
                                if (!model) {
                                    return;
                                }
                                try {
                                    monaco.editor.setModelLanguage(model, id);
                                } catch (eLang) {
                                    try {
                                        monaco.editor.setModelLanguage(model, 'plaintext');
                                    } catch (e2) {}
                                }
                            });
                        },
                        dispose: function() {
                            try {
                                editor.dispose();
                            } catch (e) {}
                            host._llMonacoReadonly = null;
                        }
                    };
                    host._llMonacoReadonly = api;
                    window.setTimeout(function() {
                        api.layout();
                    }, 50);
                    resolve(api);
                });
            });
        }).catch(function() {
            return null;
        });
    };

    return {
        loadMonaco: loadMonaco,
        mount: mount,
        mountReadonly: mountReadonly,
        monacoLangFor: monacoLangFor,
        findAnswerTextarea: findAnswerTextarea,
        hideAceUi: hideAceUi
    };
});
