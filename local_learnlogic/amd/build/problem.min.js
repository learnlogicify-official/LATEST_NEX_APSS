/**
 * NexPractice IDE.
 *
 * @module     local_learnlogic/problem
 * @copyright  2026 Nex Academy
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
define(['jquery', 'core/ajax', 'core/notification', 'local_learnlogic/monaco_php_snippet'],
    function($, Ajax, Notification, MonacoPhpSnippet) {

    const SPLIT_KEY = 'learnlogic.np.split.v3';
    const THEME_KEY = 'learnlogic.np.editorTheme.v1';
    const THEME_KEY_LEGACY = 'learnlogic.np.theme.v1';
    const SIDEBAR_KEY = 'learnlogic.np.sidebar.v1';
    const LANG_KEY_PREFIX = 'learnlogic.np.lang.v1.';
    const EDITOR_KEY = 'learnlogic.np.editor.v1';
    const LANG_LABELS = {
        python3: 'Python 3', python: 'Python', java: 'Java', cpp: 'C++', 'c++': 'C++',
        c: 'C', javascript: 'JavaScript', js: 'JavaScript', nodejs: 'JavaScript',
        php: 'PHP', csharp: 'C#', cs: 'C#', ruby: 'Ruby', go: 'Go', rust: 'Rust',
        kotlin: 'Kotlin', swift: 'Swift', typescript: 'TypeScript', sql: 'SQL'
    };

    const langStorageKey = (problemId) => LANG_KEY_PREFIX + String(problemId || 0);

    /**
     * Practice catalog may return drafts as {lang: code}; contest IDE expects [{language, code}].
     * @param {*} drafts
     * @returns {{language: string, code: string}[]}
     */
    const normalizeDrafts = (drafts) => {
        if (Array.isArray(drafts)) {
            return drafts.filter(function(d) {
                return d && d.language;
            });
        }
        if (drafts && typeof drafts === 'object') {
            return Object.keys(drafts).map(function(lang) {
                return {language: lang, code: drafts[lang]};
            });
        }
        return [];
    };

    const pickLanguage = (problemId, problem, opts) => {
        opts = opts || {};
        const langs = (problem && problem.languages) || [];
        const allowed = langs.map((l) => l.language);
        const fallback = (problem && problem.defaultlanguage)
            || (allowed[0] || 'python3');
        const isAllowed = (lang) => !!lang && (!allowed.length || allowed.indexOf(String(lang)) >= 0);

        // Same-problem refresh must keep the user's current language (avoids UI→python3 while code stays).
        if (opts.preferCurrent && isAllowed(state.language)) {
            return state.language;
        }

        try {
            const saved = window.localStorage.getItem(langStorageKey(problemId));
            if (isAllowed(saved)) {
                return saved;
            }
        } catch (e) { /* ignore */ }

        if (isAllowed(problem && problem.preferredlanguage)) {
            return problem.preferredlanguage;
        }

        // Prefer the draft language with the newest code (contest / practice drafts).
        const drafts = normalizeDrafts(problem && problem.drafts);
        let best = null;
        let bestTime = -1;
        drafts.forEach((d) => {
            if (!d || !isAllowed(d.language) || String(d.code || '') === '') {
                return;
            }
            const t = Number(d.timemodified) || 0;
            if (t >= bestTime) {
                bestTime = t;
                best = d.language;
            }
        });
        if (best) {
            return best;
        }

        return fallback;
    };

    const persistEditor = () => {
        try {
            window.localStorage.setItem(EDITOR_KEY, JSON.stringify(state.editor));
        } catch (e) { /* ignore */ }
    };

    const readEditor = () => {
        try {
            const raw = window.localStorage.getItem(EDITOR_KEY);
            if (raw) {
                return Object.assign({kb: 'normal', tab: 4, ac: true, wrap: false}, JSON.parse(raw));
            }
        } catch (e) { /* ignore */ }
        return {kb: 'normal', tab: 4, ac: true, wrap: false};
    };

    const aceThemeFor = () => {
        if (state.theme === 'contrast') {
            return 'ace/theme/chaos';
        }
        return state.theme === 'dark' ? 'ace/theme/one_dark' : 'ace/theme/github';
    };

    const applyEditorPrefs = (root) => {
        const prefs = state.editor || readEditor();
        state.editor = prefs;
        if (root && root.length) {
            root.find('[data-tab]').removeClass('is-on');
            root.find('[data-tab="' + prefs.tab + '"]').addClass('is-on');
            root.find('[data-ac]').removeClass('is-on');
            root.find('[data-ac="' + (prefs.ac ? '1' : '0') + '"]').addClass('is-on');
            root.find('[data-wrap]').removeClass('is-on');
            root.find('[data-wrap="' + (prefs.wrap ? '1' : '0') + '"]').addClass('is-on');
        }
        if (!state.ace) {
            return;
        }
        const ac = !!prefs.ac;
        try {
            state.ace.setOptions({
                enableBasicAutocompletion: ac,
                enableLiveAutocompletion: ac,
                enableSnippets: ac,
                tabSize: Number(prefs.tab) || 4,
                useSoftTabs: true,
                wrap: !!prefs.wrap,
                fontSize: 15,
                showFoldWidgets: true,
                fadeFoldWidgets: false,
                highlightActiveLine: true,
                highlightGutterLine: true,
                displayIndentGuides: true,
                scrollPastEnd: 0.4,
                behavioursEnabled: true,
                wrapBehavioursEnabled: true
            });
            if (state.ace.kind !== 'monaco' && typeof state.ace.setKeyboardHandler === 'function') {
                state.ace.setKeyboardHandler(null);
            }
        } catch (e) { /* ignore */ }
    };

    const persistLanguage = (problemId, lang) => {
        if (!problemId || !lang) {
            return;
        }
        try {
            window.localStorage.setItem(langStorageKey(problemId), lang);
        } catch (e) { /* ignore */ }
    };

    const bufKey = (problemId, lang) => 'll-np-code:' + problemId + ':' + lang;

    const rememberCode = (lang, code) => {
        if (!state.problem || !lang) {
            return;
        }
        if (!state.codeByLang) {
            state.codeByLang = {};
        }
        state.codeByLang[lang] = code == null ? '' : String(code);
        try {
            window.localStorage.setItem(bufKey(state.problem.id, lang), state.codeByLang[lang]);
        } catch (e) { /* ignore */ }
    };

    const seedBuffers = (p) => {
        if (!p || !p.id) {
            return;
        }
        // Keep per-language starters for Reset even if buffers already exist.
        state.startersByLang = {};
        (p.languages || []).forEach((L) => {
            state.startersByLang[L.language] = L.preload || '';
        });

        if (state.bufferProblemId === p.id && state.codeByLang) {
            // If starter was empty before and is set now, fill empty buffers.
            Object.keys(state.startersByLang).forEach((lang) => {
                const preload = state.startersByLang[lang] || '';
                const cur = state.codeByLang[lang];
                if ((cur === '' || cur == null) && preload !== '') {
                    state.codeByLang[lang] = preload;
                }
            });
            return;
        }
        state.bufferProblemId = p.id;
        state.codeByLang = {};
        // 1) Start from starter/preload for every language.
        (p.languages || []).forEach((L) => {
            state.codeByLang[L.language] = L.preload || '';
        });
        // 2) Non-empty drafts override starter (empty drafts keep starter).
        normalizeDrafts(p.drafts).forEach((d) => {
            if (d && d.language && String(d.code || '') !== '') {
                state.codeByLang[d.language] = d.code;
            }
        });
        // 3) Non-empty local buffers override (empty local = stale from before starter existed).
        try {
            Object.keys(state.codeByLang).forEach((lang) => {
                const local = window.localStorage.getItem(bufKey(p.id, lang));
                if (local != null && local !== '') {
                    state.codeByLang[lang] = local;
                }
            });
        } catch (e) { /* ignore */ }
    };

    const MODE_MAP = {
        python3: 'python', python: 'python', java: 'java', cpp: 'c_cpp', 'c++': 'c_cpp',
        c: 'c_cpp', javascript: 'javascript', js: 'javascript', nodejs: 'javascript',
        php: 'php', csharp: 'csharp', cs: 'csharp', ruby: 'ruby', go: 'golang',
        rust: 'rust', kotlin: 'kotlin', swift: 'swift', typescript: 'typescript',
        sql: 'sql', matlab: 'matlab', octave: 'matlab'
    };

    const MONACO_LANG = {
        python3: 'python', python: 'python', java: 'java', cpp: 'cpp', 'c++': 'cpp',
        c: 'c', c_cpp: 'cpp', javascript: 'javascript', js: 'javascript', nodejs: 'javascript',
        // Bare PHP (no <?php) needs the snippet tokenizer — see monaco_php_snippet.
        php: 'php-snippet', csharp: 'csharp', cs: 'csharp', ruby: 'ruby', go: 'go', golang: 'go',
        rust: 'rust', kotlin: 'kotlin', swift: 'swift', typescript: 'typescript',
        sql: 'sql'
    };

    const MONACO_VS = 'https://cdn.jsdelivr.net/npm/monaco-editor@0.52.2/min/vs';

    const monacoLangFor = (lang) => {
        const key = String(lang || '').toLowerCase().trim();
        const mapped = MONACO_LANG[key] || key.replace(/\d+$/, '') || 'plaintext';
        if ((mapped === 'php-snippet' || key === 'php') && window.monaco) {
            return MonacoPhpSnippet.ensure(window.monaco);
        }
        return mapped;
    };

    const monacoThemeFor = () => {
        if (state.theme === 'contrast') {
            return 'hc-black';
        }
        return state.theme === 'dark' ? 'vs-dark' : 'vs';
    };

    const wrapMonaco = (editor) => {
        const api = {
            kind: 'monaco',
            _m: editor,
            getValue: () => editor.getValue(),
            setValue: (text, cursor) => {
                const next = text || '';
                const model = editor.getModel();
                if (!model) {
                    editor.setValue(next);
                    return;
                }
                const pos = editor.getPosition();
                const scroll = editor.getScrollTop();
                editor.setValue(next);
                if (cursor === -1) {
                    editor.setPosition({lineNumber: 1, column: 1});
                    editor.setScrollTop(0);
                    return;
                }
                if (cursor && typeof cursor.row === 'number') {
                    editor.setPosition({
                        lineNumber: (cursor.row || 0) + 1,
                        column: (cursor.column || 0) + 1
                    });
                    editor.setScrollTop(scroll);
                    return;
                }
                if (pos) {
                    editor.setPosition(pos);
                    editor.setScrollTop(scroll);
                }
            },
            getCursorPosition: () => {
                const pos = editor.getPosition() || {lineNumber: 1, column: 1};
                return {row: pos.lineNumber - 1, column: pos.column - 1};
            },
            moveCursorToPosition: (pos) => {
                editor.setPosition({
                    lineNumber: (pos.row || 0) + 1,
                    column: (pos.column || 0) + 1
                });
            },
            isFocused: () => editor.hasTextFocus(),
            resize: () => editor.layout(),
            setTheme: () => {
                if (window.monaco) {
                    window.monaco.editor.setTheme(monacoThemeFor());
                }
            },
            gotoLine: (line) => {
                editor.setPosition({lineNumber: line || 1, column: 1});
                editor.revealLineInCenter(line || 1);
            },
            updateOptions: (opts) => editor.updateOptions(opts),
            setOptions: (opts) => {
                const mapped = {
                    fontSize: 15,
                    fontFamily: "'IBM Plex Mono', ui-monospace, Menlo, Monaco, monospace",
                    fontLigatures: true,
                    minimap: {enabled: true, scale: 1},
                    stickyScroll: {enabled: true},
                    bracketPairColorization: {enabled: true},
                    smoothScrolling: true,
                    cursorBlinking: 'smooth',
                    renderLineHighlight: 'line',
                    automaticLayout: true,
                    padding: {top: 8, bottom: 8},
                    tabSize: opts.tabSize || 4,
                    insertSpaces: true,
                    wordWrap: opts.wrap ? 'on' : 'off',
                    quickSuggestions: opts.enableLiveAutocompletion
                        ? {other: true, comments: false, strings: true}
                        : false,
                    quickSuggestionsDelay: 40,
                    suggestOnTriggerCharacters: !!opts.enableLiveAutocompletion,
                    snippetSuggestions: opts.enableSnippets ? 'inline' : 'none',
                    wordBasedSuggestions: opts.enableLiveAutocompletion ? 'currentDocument' : 'off',
                    tabCompletion: opts.enableLiveAutocompletion ? 'on' : 'off',
                    acceptSuggestionOnEnter: opts.enableLiveAutocompletion ? 'on' : 'off',
                    parameterHints: {enabled: !!opts.enableBasicAutocompletion},
                    suggest: {
                        showKeywords: true,
                        showSnippets: true,
                        showWords: true,
                        preview: true,
                        snippetsPreventQuickSuggestions: false
                    },
                    autoClosingBrackets: 'languageDefined',
                    autoClosingQuotes: 'languageDefined',
                    formatOnPaste: true,
                    mouseWheelZoom: true,
                    scrollBeyondLastLine: false,
                    fixedOverflowWidgets: true
                };
                editor.updateOptions(mapped);
            },
            session: {
                setMode: (lang) => {
                    const model = editor.getModel();
                    if (model && window.monaco) {
                        let key = String(lang || state.language || '');
                        if (key.indexOf('ace/mode/') === 0) {
                            key = key.slice(9);
                        }
                        window.monaco.editor.setModelLanguage(model, monacoLangFor(key));
                    }
                },
                getScrollTop: () => editor.getScrollTop(),
                setScrollTop: (top) => editor.setScrollTop(top)
            }
        };
        return api;
    };

    const registerMonacoCompletions = (monaco) => {
        if (state.monacoCompletions || !monaco || !monaco.languages) {
            return;
        }
        state.monacoCompletions = true;
        const Kind = monaco.languages.CompletionItemKind;
        const Snippet = monaco.languages.CompletionItemInsertTextRule.InsertAsSnippet;
        const langs = {
            python: {
                words: ['False', 'None', 'True', 'and', 'as', 'assert', 'async', 'await', 'break',
                    'class', 'continue', 'def', 'del', 'elif', 'else', 'except', 'finally', 'for',
                    'from', 'global', 'if', 'import', 'in', 'is', 'lambda', 'nonlocal', 'not', 'or',
                    'pass', 'raise', 'return', 'try', 'while', 'with', 'yield', 'print', 'len',
                    'range', 'enumerate', 'zip', 'map', 'filter', 'sorted', 'reversed', 'sum',
                    'min', 'max', 'abs', 'int', 'str', 'list', 'dict', 'set', 'tuple', 'input',
                    'open', 'isinstance'],
                snippets: [
                    ['main', 'if __name__ == "__main__":\n\t${0:pass}', 'Script entry'],
                    ['forr', 'for ${1:i} in range(${2:n}):\n\t${0}', 'for range'],
                    ['fore', 'for ${1:item} in ${2:items}:\n\t${0}', 'for in'],
                    ['def', 'def ${1:name}(${2}):\n\t${0:pass}', 'function'],
                    ['cls', 'class ${1:Name}:\n\tdef __init__(self${2}):\n\t\t${0:pass}', 'class'],
                    ['ife', 'if ${1:cond}:\n\t${2:pass}\nelse:\n\t${0:pass}', 'if else'],
                    ['try', 'try:\n\t${1:pass}\nexcept ${2:Exception} as ${3:e}:\n\t${0:pass}', 'try except']
                ]
            },
            java: {
                words: ['abstract', 'boolean', 'break', 'byte', 'case', 'catch', 'char', 'class',
                    'continue', 'default', 'do', 'double', 'else', 'enum', 'extends', 'final',
                    'finally', 'float', 'for', 'if', 'implements', 'import', 'instanceof', 'int',
                    'interface', 'long', 'new', 'package', 'private', 'protected', 'public',
                    'return', 'short', 'static', 'super', 'switch', 'this', 'throw', 'throws',
                    'try', 'void', 'while', 'true', 'false', 'null', 'System', 'String', 'Integer'],
                snippets: [
                    ['sout', 'System.out.println(${1});', 'print'],
                    ['main', 'public static void main(String[] args) {\n\t${0}\n}', 'main'],
                    ['fori', 'for (int ${1:i} = 0; ${1:i} < ${2:n}; ${1:i}++) {\n\t${0}\n}', 'for i'],
                    ['fore', 'for (${1:Type} ${2:item} : ${3:items}) {\n\t${0}\n}', 'for each']
                ]
            },
            cpp: {
                words: ['auto', 'bool', 'break', 'case', 'catch', 'char', 'class', 'const',
                    'constexpr', 'continue', 'default', 'delete', 'do', 'double', 'else', 'enum',
                    'false', 'float', 'for', 'if', 'int', 'long', 'namespace', 'new', 'nullptr',
                    'private', 'public', 'return', 'short', 'sizeof', 'static', 'struct', 'switch',
                    'template', 'this', 'true', 'try', 'typedef', 'typename', 'using', 'void',
                    'while', 'vector', 'string', 'cout', 'cin', 'endl', 'map', 'set', 'pair'],
                snippets: [
                    ['inc', '#include <${1:bits/stdc++.h}>', 'include'],
                    ['main', 'int main() {\n\tios::sync_with_stdio(false);\n\tcin.tie(nullptr);\n\t${0}\n\treturn 0;\n}', 'main'],
                    ['fori', 'for (int ${1:i} = 0; ${1:i} < ${2:n}; ${1:i}++) {\n\t${0}\n}', 'for i'],
                    ['fore', 'for (auto& ${1:x} : ${2:a}) {\n\t${0}\n}', 'range for'],
                    ['cout', 'cout << ${1} << "\\n";', 'print']
                ]
            },
            c: {
                words: ['break', 'case', 'char', 'const', 'continue', 'default', 'do', 'double',
                    'else', 'enum', 'extern', 'float', 'for', 'if', 'int', 'long', 'return',
                    'short', 'sizeof', 'static', 'struct', 'switch', 'typedef', 'unsigned', 'void',
                    'while', 'printf', 'scanf', 'NULL', 'include'],
                snippets: [
                    ['inc', '#include <${1:stdio.h}>', 'include'],
                    ['main', 'int main(void) {\n\t${0}\n\treturn 0;\n}', 'main'],
                    ['fori', 'for (int ${1:i} = 0; ${1:i} < ${2:n}; ${1:i}++) {\n\t${0}\n}', 'for i'],
                    ['pr', 'printf("${1:%d}\\n", ${2});', 'printf']
                ]
            },
            javascript: {
                words: ['break', 'case', 'catch', 'class', 'const', 'continue', 'default', 'else',
                    'export', 'false', 'finally', 'for', 'function', 'if', 'import', 'let', 'new',
                    'null', 'return', 'static', 'switch', 'this', 'throw', 'true', 'try', 'typeof',
                    'undefined', 'var', 'while', 'async', 'await', 'console', 'Array', 'Object',
                    'Map', 'Set', 'Promise', 'JSON', 'Math'],
                snippets: [
                    ['log', 'console.log(${1});', 'log'],
                    ['fun', 'function ${1:name}(${2}) {\n\t${0}\n}', 'function'],
                    ['afn', 'const ${1:name} = (${2}) => {\n\t${0}\n};', 'arrow'],
                    ['fori', 'for (let ${1:i} = 0; ${1:i} < ${2:n}; ${1:i}++) {\n\t${0}\n}', 'for i'],
                    ['fore', 'for (const ${1:item} of ${2:items}) {\n\t${0}\n}', 'for of']
                ]
            }
        };
        langs.typescript = langs.javascript;
        Object.keys(langs).forEach((lang) => {
            const spec = langs[lang];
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
                    const suggestions = spec.words.map((w) => ({
                        label: w,
                        kind: Kind.Keyword,
                        insertText: w,
                        range: range
                    }));
                    spec.snippets.forEach((row) => {
                        suggestions.push({
                            label: row[0],
                            kind: Kind.Snippet,
                            insertText: row[1],
                            insertTextRules: Snippet,
                            documentation: row[2],
                            range: range
                        });
                    });
                    return {suggestions: suggestions};
                }
            });
        });
    };

    const loadMonaco = () => {
        if (window.monaco && window.monaco.editor) {
            return Promise.resolve(window.monaco);
        }
        if (state.monacoLoading) {
            return state.monacoLoading;
        }
        state.monacoLoading = new Promise((resolve, reject) => {
            window.MonacoEnvironment = {
                getWorkerUrl: function() {
                    const base = MONACO_VS.replace(/\/vs$/, '/');
                    const src = 'self.MonacoEnvironment={baseUrl:' + JSON.stringify(base) +
                        '};importScripts(' + JSON.stringify(MONACO_VS + '/base/worker/workerMain.js') + ');';
                    return 'data:text/javascript;charset=utf-8,' + encodeURIComponent(src);
                }
            };
            const prevRequire = window.require;
            const prevDefine = window.define;
            const script = document.createElement('script');
            script.src = MONACO_VS + '/loader.js';
            script.async = true;
            script.onload = function() {
                try {
                    const req = window.require;
                    req.config({paths: {vs: MONACO_VS}});
                    req(['vs/editor/editor.main'], function() {
                        window.require = prevRequire;
                        window.define = prevDefine;
                        if (window.monaco) {
                            resolve(window.monaco);
                        } else {
                            reject(new Error('monaco missing'));
                        }
                    });
                } catch (err) {
                    window.require = prevRequire;
                    window.define = prevDefine;
                    reject(err);
                }
            };
            script.onerror = function() {
                window.require = prevRequire;
                window.define = prevDefine;
                reject(new Error('monaco loader'));
            };
            document.head.appendChild(script);
        }).catch(function(err) {
            state.monacoLoading = null;
            throw err;
        });
        return state.monacoLoading;
    };

    const esc = (s) => String(s == null ? '' : s)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');

    let state = {
        problem: null,
        language: 'python3',
        strings: {},
        draftTimer: null,
        ace: null,
        aceReady: false,
        sampleIndex: 0,
        theme: 'light',
        editor: {kb: 'normal', tab: 4, ac: true, wrap: false},
        list: [],
        listFilter: {search: '', difficulty: ''},
        cfg: {},
        busy: false,
        bootedProblemId: 0,
        bootInFlight: false,
        monacoLoading: null,
        editorKind: '',
        monacoCompletions: false,
        editorialMonaco: null,
        editorialLang: '',
        discussionPosts: null,
        discussionReplyTo: 0,
        discussionEditId: 0,
        discussionSort: 'hot',
        discussionCollapsed: {},
        discussionComposeOpen: false,
        codeByLang: {},
        startersByLang: {},
        bufferProblemId: 0,
        subs: [],
        subsFilter: 'all',
        subsMonaco: null
    };

    const readPrefs = () => {
        try {
            const raw = window.localStorage.getItem(SPLIT_KEY);
            if (raw) {
                return Object.assign({left: 44, bottom: 34}, JSON.parse(raw));
            }
        } catch (e) { /* ignore */ }
        return {left: 50, bottom: 28};
    };

    const writePrefs = (prefs) => {
        try {
            window.localStorage.setItem(SPLIT_KEY, JSON.stringify(prefs));
        } catch (e) { /* ignore */ }
    };

    const getCode = (root) => {
        if (state.aceReady && state.ace) {
            return state.ace.getValue();
        }
        return root.find('[data-region="editor"]').val() || '';
    };

    const editorIsFocused = () => {
        return !!(state.ace && state.ace.isFocused && state.ace.isFocused());
    };

    const shouldPreserveEditor = (current, incoming) => {
        const cur = String(current || '');
        const inc = String(incoming || '');
        if (!cur || cur === inc) {
            return false;
        }
        if (editorIsFocused()) {
            return true;
        }
        if (cur.length > inc.length && cur.indexOf(inc) === 0) {
            return true;
        }
        return false;
    };

    const setCode = (root, code, opts) => {
        opts = opts || {};
        const next = code || '';
        if (state.aceReady && state.ace) {
            const current = state.ace.getValue();
            if (!opts.force && shouldPreserveEditor(current, next)) {
                return;
            }
            if (current === next) {
                return;
            }
            const pos = state.ace.getCursorPosition();
            const scrollTop = state.ace.session.getScrollTop();
            state.ace.setValue(next, opts.resetCursor ? -1 : pos);
            if (opts.keepCursor) {
                state.ace.moveCursorToPosition(pos);
                state.ace.session.setScrollTop(scrollTop);
            }
            root.find('[data-region="editor"]').val(next);
            return;
        }
        root.find('[data-region="editor"]').val(next);
    };

    const aceModeFor = (lang) => {
        const key = String(lang || '').toLowerCase().trim();
        const mapped = MODE_MAP[key] || key.replace(/\d+$/, '');
        return 'ace/mode/' + mapped;
    };

    /**
     * Ace mode/theme files load relative to basePath. javascript.php routes often 404 them.
     *
     * @param {object} cfg
     * @return {string}
     */
    const ensureAceBasePath = (cfg) => {
        if (!window.ace || !window.ace.config) {
            return '';
        }
        let base = '';
        try {
            base = window.ace.config.get('basePath') || '';
        } catch (e0) { /* ignore */ }
        if (base && base.indexOf('javascript.php') >= 0) {
            base = '';
        }
        if (!base && cfg.aceBaseUrl && cfg.aceBaseUrl.indexOf('javascript.php') < 0) {
            base = String(cfg.aceBaseUrl).replace(/\/$/, '');
        }
        if (!base) {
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
        }
        if (base) {
            try {
                window.ace.config.set('basePath', base);
            } catch (e1) { /* ignore */ }
        }
        return base;
    };

    const loadAceModule = (name) => new Promise(function(resolve) {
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
        }, 8000);
        ensureAceBasePath(state.cfg || {});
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
        } catch (e0) { /* not loaded yet */ }
        try {
            if (window.ace.config && typeof window.ace.config.loadModule === 'function') {
                window.ace.config.loadModule(name, function(mod) {
                    ok(mod || null);
                });
                return;
            }
        } catch (e1) { /* ignore */ }
        ok(null);
    });

    const updateCursor = (root) => {
        if (!state.ace) {
            return;
        }
        const pos = state.ace.getCursorPosition();
        root.find('[data-region="cursor"]').text('Line: ' + (pos.row + 1) + ' Col: ' + (pos.column + 1));
    };

    const THEME_SUN =
        '<svg viewBox="0 0 16 16" width="14" height="14" focusable="false" aria-hidden="true">' +
        '<circle cx="8" cy="8" r="3.2" fill="currentColor"/>' +
        '<path fill="currentColor" d="M7.35 1.2h1.3v1.7H7.35zm0 11.9h1.3v1.7H7.35zM1.2 7.35h1.7v1.3H1.2zm11.9 0h1.7v1.3h-1.7zM3.05 3.05l1.2 1.2-.92.92-1.2-1.2zm8.7 8.7l1.2 1.2-.92.92-1.2-1.2zm1.2-8.7-.92.92-1.2-1.2.92-.92zM4.25 11.75l-.92.92-1.2-1.2.92-.92z"/>' +
        '</svg>';
    const THEME_MOON =
        '<svg viewBox="0 0 16 16" width="14" height="14" focusable="false" aria-hidden="true">' +
        '<path fill="currentColor" d="M12.8 9.55A5.6 5.6 0 0 1 6.45 3.2a.55.55 0 0 0-.72-.66 6.5 6.5 0 1 0 8.73 8.73.55.55 0 0 0-.66-.72z"/>' +
        '</svg>';

    const detectRemuiDark = () => {
        try {
            const body = document.body;
            const html = document.documentElement;
            if (body.classList.contains('theme-dark')
                || body.classList.contains('dark-mode')
                || body.classList.contains('darkmode')
                || html.classList.contains('theme-dark')
                || html.getAttribute('data-bs-theme') === 'dark') {
                return true;
            }
            const remui = window.localStorage.getItem('remui_darkmode')
                || window.localStorage.getItem('darkMode');
            return remui === '1' || remui === 'true';
        } catch (e) {
            return false;
        }
    };

    const syncRemuiDark = (dark) => {
        const body = document.body;
        const html = document.documentElement;
        body.classList.toggle('theme-dark', dark);
        body.classList.toggle('dark-mode', dark);
        body.classList.toggle('darkmode', dark);
        html.classList.toggle('theme-dark', dark);
        html.setAttribute('data-bs-theme', dark ? 'dark' : 'light');
        try {
            window.localStorage.setItem('remui_darkmode', dark ? '1' : '0');
            window.localStorage.setItem('darkMode', dark ? 'true' : 'false');
        } catch (e) { /* ignore */ }
    };

    const neutralizeStatementInk = (root, dark) => {
        if (!dark) {
            return;
        }
        const host = root.find('[data-region="statement"]')[0];
        if (!host) {
            return;
        }
        host.querySelectorAll('[style*="color"], [style*="Color"]').forEach((el) => {
            const style = el.getAttribute('style') || '';
            const next = style.replace(/color\s*:\s*([^;]+);?/gi, (full, raw) => {
                const val = String(raw).trim().toLowerCase();
                const darkInk = /^(#0{3,6}|#111|#222|#333|#000000|#0f172a|#111827|#1e293b|#020617|black|rgb\(\s*0\s*,\s*0\s*,\s*0\s*\))$/
                    .test(val.replace(/\s+/g, ''));
                // Also catch near-black rgb values.
                const rgb = val.match(/rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/);
                const nearBlack = rgb && Number(rgb[1]) < 40 && Number(rgb[2]) < 40 && Number(rgb[3]) < 40;
                return (darkInk || nearBlack) ? '' : full;
            }).replace(/;\s*;/g, ';').replace(/^\s*;\s*|\s*;\s*$/g, '').trim();
            if (next) {
                el.setAttribute('style', next);
            } else {
                el.removeAttribute('style');
            }
        });
    };

    const applyTheme = (root) => {
        if (!root || !root.length) {
            return;
        }
        // Editor theme only — never flips the IDE page chrome or RemUI site theme.
        const dark = state.theme === 'dark' || state.theme === 'contrast';
        root.removeClass('ll-np--dark ll-np--contrast');
        root.removeAttr('data-theme');
        document.body.classList.remove('ll-ide-dark');
        document.documentElement.classList.remove('ll-ide-dark');
        document.body.removeAttribute('data-ll-theme');

        root.find('[data-theme-set]').removeClass('is-on');
        root.find('[data-theme-set="' + state.theme + '"]').addClass('is-on');

        const stage = root.find('[data-region="ace"], .ll-np__ace-stage');
        stage.toggleClass('ll-np__ace-stage--dark', dark);
        stage.css('background', dark ? '#0b1220' : '#ffffff');

        if (state.ace) {
            try {
                if (state.ace.kind === 'monaco') {
                    state.ace.setTheme();
                } else {
                    const themeMod = aceThemeFor();
                    loadAceModule(themeMod).then(function() {
                        if (state.ace && state.ace.kind !== 'monaco') {
                            state.ace.setTheme(themeMod);
                        }
                    });
                }
            } catch (e) { /* ignore */ }
        }
        if (state.subsMonaco && window.monaco) {
            try {
                window.monaco.editor.setTheme(monacoThemeFor());
            } catch (e2) { /* ignore */ }
        }
        if (state.editorialMonaco && window.monaco) {
            try {
                window.monaco.editor.setTheme(monacoThemeFor());
            } catch (e3) { /* ignore */ }
        }
        try {
            window.localStorage.setItem(THEME_KEY, state.theme);
        } catch (e) { /* ignore */ }
        setTimeout(resizeAce, 40);
    };

    const clearPanelFocus = (root) => {
        root.removeClass('ll-np--focus-desc ll-np--focus-right ll-np--focus-editor');
        root.find('[data-action="focus-desc"], [data-action="focus-right"], [data-action="focus-editor"]')
            .removeClass('is-active').attr('aria-pressed', 'false');
    };

    const togglePanelFocus = (root, mode) => {
        const cls = 'll-np--focus-' + mode;
        const wasOn = root.hasClass(cls);
        clearPanelFocus(root);
        if (!wasOn) {
            root.addClass(cls);
            root.find('[data-action="focus-' + mode + '"]')
                .addClass('is-active').attr('aria-pressed', 'true');
            if (mode === 'editor') {
                setSidebarOpen(root, false);
            }
        }
        setTimeout(resizeAce, 60);
    };

    const exitBrowserFullscreen = () => {
        const exit = document.exitFullscreen || document.webkitExitFullscreen;
        if (!exit || (!document.fullscreenElement && !document.webkitFullscreenElement)) {
            return Promise.resolve();
        }
        try {
            return Promise.resolve(exit.call(document)).catch(() => null);
        } catch (e) {
            return Promise.resolve();
        }
    };

    const clearUiLocks = (root) => {
        if (root && root.length) {
            clearPanelFocus(root);
        }
        document.body.classList.remove('ll-ide-resizing', 'll-ide-resizing-col', 'll-ide-resizing-row');
    };

    const goToList = (root, href) => {
        const url = href
            || (state.cfg && state.cfg.listUrl)
            || (root.find('[data-action="go-list"]').attr('href'))
            || '/local/learnlogic/index.php';
        clearUiLocks(root);
        // Fullscreen often swallows or delays normal <a> navigation — exit first, then go.
        let navigated = false;
        const navigate = () => {
            if (navigated) {
                return;
            }
            navigated = true;
            window.location.assign(url);
        };
        exitBrowserFullscreen().then(navigate);
        window.setTimeout(navigate, 200);
    };

    const toggleBrowserFullscreen = (root) => {
        const host = (root && root[0]) || document.documentElement;
        const el = host.requestFullscreen || host.webkitRequestFullscreen
            ? host : document.documentElement;
        if (!document.fullscreenElement && !document.webkitFullscreenElement) {
            const req = el.requestFullscreen || el.webkitRequestFullscreen;
            if (req) {
                req.call(el).catch(() => {
                    const fallback = document.documentElement;
                    const freq = fallback.requestFullscreen || fallback.webkitRequestFullscreen;
                    if (freq) {
                        freq.call(fallback).catch(() => null);
                    }
                });
            }
            return;
        }
        exitBrowserFullscreen();
    };

    const syncFullscreenButtons = (root) => {
        const on = !!(document.fullscreenElement || document.webkitFullscreenElement);
        const label = on
            ? (state.strings.fsexit || 'Exit full screen')
            : (state.strings.fspage || 'Full screen');
        root.find('[data-action="focus-page"]')
            .toggleClass('is-active', on)
            .attr('aria-pressed', on ? 'true' : 'false')
            .attr('title', label);
        root.find('[data-region="fs-label"]').text(label);
        if (on) {
            root.find('.ll-np__fs-enter').attr('hidden', true);
            root.find('.ll-np__fs-exit').removeAttr('hidden');
        } else {
            root.find('.ll-np__fs-enter').removeAttr('hidden');
            root.find('.ll-np__fs-exit').attr('hidden', true);
        }
    };

    const resizeAce = () => {
        if (state.aceReady && state.ace) {
            try {
                if (state.ace.kind === 'monaco') {
                    state.ace.resize();
                } else {
                    state.ace.resize(true);
                }
            } catch (e) { /* ignore */ }
        }
    };

    const initMonaco = (root, cfg) => {
        const ta = root.find('[data-region="editor"]');
        const host = root.find('[data-region="ace"]');
        return loadMonaco().then(function(monaco) {
            MonacoPhpSnippet.ensure(monaco);
            ta.attr('hidden', true);
            host.removeAttr('hidden').empty();
            const inner = document.createElement('div');
            inner.className = 'll-np__ace-inner ll-np__monaco-inner';
            host[0].appendChild(inner);
            host.css({position: 'relative', width: '100%', height: '100%', minHeight: '160px'});
            inner.style.width = '100%';
            inner.style.height = '100%';

            const acOn = !(state.editor && state.editor.ac === false);
            registerMonacoCompletions(monaco);
            const editor = monaco.editor.create(inner, {
                value: ta.val() || '',
                language: monacoLangFor(state.language),
                theme: monacoThemeFor(),
                automaticLayout: true,
                fontSize: 15,
                fontFamily: "'IBM Plex Mono', ui-monospace, Menlo, Monaco, monospace",
                fontLigatures: true,
                minimap: {enabled: true},
                stickyScroll: {enabled: true},
                bracketPairColorization: {enabled: true},
                smoothScrolling: true,
                cursorBlinking: 'smooth',
                renderLineHighlight: 'line',
                padding: {top: 8, bottom: 8},
                tabSize: (state.editor && state.editor.tab) || 4,
                insertSpaces: true,
                wordWrap: state.editor && state.editor.wrap ? 'on' : 'off',
                scrollBeyondLastLine: false,
                mouseWheelZoom: true,
                formatOnPaste: !(state.cfg && state.cfg.contest && state.cfg.contest.blockClipboard),
                contextmenu: !(state.cfg && state.cfg.contest && state.cfg.contest.blockClipboard),
                fixedOverflowWidgets: true,
                quickSuggestions: acOn ? {other: true, comments: false, strings: true} : false,
                quickSuggestionsDelay: 40,
                suggestOnTriggerCharacters: acOn,
                wordBasedSuggestions: acOn ? 'currentDocument' : 'off',
                tabCompletion: acOn ? 'on' : 'off',
                snippetSuggestions: acOn ? 'inline' : 'none',
                acceptSuggestionOnEnter: acOn ? 'on' : 'off',
                suggest: {
                    showKeywords: true,
                    showSnippets: true,
                    showWords: true,
                    preview: true,
                    snippetsPreventQuickSuggestions: false
                }
            });
            if (state.cfg && state.cfg.contest && state.cfg.contest.blockClipboard) {
                editor.onKeyDown(function(e) {
                    const KeyMod = window.monaco && window.monaco.KeyMod;
                    const KeyCode = window.monaco && window.monaco.KeyCode;
                    if (!KeyMod || !KeyCode) {
                        return;
                    }
                    const ctrl = !!(e.ctrlKey || e.metaKey);
                    if (ctrl && (e.keyCode === KeyCode.KeyC || e.keyCode === KeyCode.KeyV
                            || e.keyCode === KeyCode.KeyX || e.keyCode === KeyCode.Insert)) {
                        e.preventDefault();
                        e.stopPropagation();
                    }
                    if (e.shiftKey && e.keyCode === KeyCode.Insert) {
                        e.preventDefault();
                        e.stopPropagation();
                    }
                });
            }
            let suggestTimer = null;
            editor.onDidChangeModelContent(function(e) {
                ta.val(editor.getValue());
                scheduleDraft(root);
                if (!state.editor || !state.editor.ac || (e && e.isFlush)) {
                    return;
                }
                const changes = (e && e.changes) || [];
                const typed = changes.some(function(c) {
                    return c.text && c.text.length < 6 && /[A-Za-z0-9_\.]/.test(c.text);
                });
                if (!typed) {
                    return;
                }
                window.clearTimeout(suggestTimer);
                suggestTimer = window.setTimeout(function() {
                    try {
                        editor.trigger('ll', 'editor.action.triggerSuggest', {});
                    } catch (err) { /* ignore */ }
                }, 90);
            });
            editor.onDidChangeCursorPosition(function() {
                updateCursor(root);
            });
            state.ace = wrapMonaco(editor);
            state.aceReady = true;
            state.editorKind = 'monaco';
            applyEditorPrefs(root);
            applyTheme(root);
            updateCursor(root);
            setTimeout(resizeAce, 40);
            return editor;
        });
    };

    const initEditor = (root, cfg) => {
        if (state.aceReady && state.ace) {
            resizeAce();
            return;
        }
        initMonaco(root, cfg).catch(function() {
            initAce(root, cfg);
        });
    };

    const initAce = (root, cfg) => {
        if (state.aceReady && state.ace) {
            resizeAce();
            return;
        }
        const ta = root.find('[data-region="editor"]');
        const aceHost = root.find('[data-region="ace"]');
        if (!window.ace) {
            ta.removeAttr('hidden');
            aceHost.attr('hidden', true);
            return;
        }
        try {
            ensureAceBasePath(cfg);
            try {
                window.ace.require('ace/ext/language_tools');
            } catch (e1) { /* optional */ }

            ta.attr('hidden', true);
            aceHost.removeAttr('hidden').empty();
            const inner = document.createElement('div');
            inner.className = 'll-np__ace-inner';
            aceHost[0].appendChild(inner);

            const editor = window.ace.edit(inner);
            editor.setOptions({
                enableBasicAutocompletion: true,
                enableLiveAutocompletion: true,
                enableSnippets: true,
                fontSize: 15,
                showPrintMargin: false,
                tabSize: 4,
                useSoftTabs: true,
                wrap: false,
                newLineMode: 'unix',
                showFoldWidgets: true,
                highlightActiveLine: true,
                highlightSelectedWord: true,
                displayIndentGuides: true,
                scrollPastEnd: 0.4,
                animatedScroll: true,
                cursorStyle: 'ace'
            });
            editor.$blockScrolling = Infinity;
            const themeMod = aceThemeFor();
            const modeMod = aceModeFor(state.language);
            Promise.all([
                loadAceModule('ace/ext/language_tools'),
                loadAceModule('ace/ext/searchbox'),
                loadAceModule(themeMod),
                loadAceModule(modeMod)
            ]).then(function() {
                if (!state.ace) {
                    return;
                }
                try {
                    editor.session.setMode(modeMod);
                    editor.setTheme(themeMod);
                    applyEditorPrefs(root);
                } catch (eMode) { /* plain textarea fallback still works */ }
            });
            editor.session.setValue(ta.val() || '');
            editor.session.on('change', () => {
                ta.val(editor.getValue());
                scheduleDraft(root);
            });
            editor.selection.on('changeCursor', () => updateCursor(root));
            editor.selection.on('changeSelection', () => updateCursor(root));

            state.ace = editor;
            state.aceReady = true;
            state.editorKind = 'ace';
            applyTheme(root);
            updateCursor(root);
            aceHost.css({position: 'relative', width: '100%', height: '100%', minHeight: '160px'});
            inner.style.width = '100%';
            inner.style.height = '100%';
            editor.resize(true);
        } catch (err) {
            state.ace = null;
            state.aceReady = false;
            ta.removeAttr('hidden');
            aceHost.attr('hidden', true);
        }
    };

    const starterForLang = (lang) => {
        if (state.startersByLang && Object.prototype.hasOwnProperty.call(state.startersByLang, lang)) {
            return state.startersByLang[lang] || '';
        }
        const p = state.problem;
        if (!p) {
            return '';
        }
        const L = (p.languages || []).find((x) => x.language === lang);
        return L ? (L.preload || '') : '';
    };

    const codeForLang = (lang) => {
        const p = state.problem;
        if (!p) {
            return '';
        }
        if (state.codeByLang && Object.prototype.hasOwnProperty.call(state.codeByLang, lang)) {
            return state.codeByLang[lang];
        }
        try {
            const local = window.localStorage.getItem(bufKey(p.id, lang));
            if (local != null && local !== '') {
                return local;
            }
        } catch (e) { /* ignore */ }
        const drafts = {};
        normalizeDrafts(p.drafts).forEach((d) => {
            if (d && d.language && String(d.code || '') !== '') {
                drafts[d.language] = d.code;
            }
        });
        if (Object.prototype.hasOwnProperty.call(drafts, lang)) {
            return drafts[lang] || '';
        }
        return starterForLang(lang);
    };

    const saveDraft = (root, lang) => {
        if (!state.problem || state.cfg.battle) {
            return;
        }
        const useLang = lang || state.language;
        const code = (lang && state.codeByLang && Object.prototype.hasOwnProperty.call(state.codeByLang, lang))
            ? state.codeByLang[lang]
            : getCode(root);
        if (state.cfg.contest && state.cfg.contest.contestId) {
            Ajax.call([{
                methodname: 'local_nexcontest_save_draft',
                args: {
                    contestid: state.cfg.contest.contestId,
                    problemid: state.problem.id,
                    language: useLang,
                    code: code
                }
            }])[0].catch(() => null);
            return;
        }
        Ajax.call([{
            methodname: 'local_learnlogic_save_draft',
            args: {problemid: state.problem.id, language: useLang, code: code}
        }])[0].catch(() => null);
    };

    const scheduleDraft = (root) => {
        rememberCode(state.language, getCode(root));
        clearTimeout(state.draftTimer);
        state.draftTimer = setTimeout(() => saveDraft(root), 800);
    };

    const ioCard = (label, body) =>
        '<div class="ll-np__iocard">' +
        '<div class="ll-np__iocard-head">' +
        '<span>' + esc(label) + '</span>' +
        '<button type="button" class="ll-np__copy" data-copy="' + esc(body) + '" title="Copy">⧉</button>' +
        '</div>' +
        '<pre class="ll-np__iocard-pre">' + esc(body) + '</pre></div>';

    const renderSampleView = (root) => {
        const samples = (state.problem && state.problem.samples) || [];
        const s = state.strings;
        const i = Math.min(state.sampleIndex, Math.max(0, samples.length - 1));
        state.sampleIndex = samples.length ? i : 0;

        root.find('[data-region="sample-chips"]').html(
            samples.map((sample, idx) =>
                '<button type="button" class="ll-np__chip' + (idx === state.sampleIndex ? ' is-active' : '') +
                '" data-sample-idx="' + idx + '">' +
                (idx === state.sampleIndex ? '<span class="ll-np__chip-check">✓</span> ' : '') +
                'Test ' + (idx + 1) + '</button>'
            ).join('')
        );

        if (!samples.length) {
            root.find('[data-region="sample-view"]').html(
                '<p class="ll-np__empty">' + esc(s.nosamples || 'No sample tests.') + '</p>'
            );
            return;
        }
        const sample = samples[state.sampleIndex];
        root.find('[data-region="sample-view"]').html(
            '<div class="ll-np__iocards">' +
            ioCard(s.input || 'Input', sample.stdin) +
            ioCard(s.output || 'Output', sample.expected) +
            '</div>' +
            (sample.explanation
                ? '<div class="ll-np__explain"><strong>' + esc(s.explanation || 'Explanation') +
                    ':</strong> <div class="ll-np__explain-body">' + sample.explanation + '</div></div>'
                : '')
        );
    };

    const renderExamplesInDesc = (root) => {
        const samples = (state.problem && state.problem.samples) || [];
        const s = state.strings;
        // Avoid duplicating if statement HTML already embeds examples heavily.
        if (!samples.length) {
            root.find('[data-region="examples"]').empty();
            return;
        }
        const html = samples.map((sample, idx) =>
            '<article class="ll-np__example">' +
            '<h3 class="ll-np__example-title">Example ' + (idx + 1) + ':</h3>' +
            '<div class="ll-np__iocards">' +
            ioCard(s.input || 'Input', sample.stdin) +
            ioCard(s.output || 'Output', sample.expected) +
            '</div>' +
            (sample.explanation
                ? '<div class="ll-np__explain"><strong>' + esc(s.explanation || 'Explanation') +
                    ':</strong> <div class="ll-np__explain-body">' + sample.explanation + '</div></div>'
                : '') +
            '</article>'
        ).join('');
        root.find('[data-region="examples"]').html(html);
    };

    const prettyJudgeStatus = (payload, ok, compileFail) => {
        const s = state.strings;
        const raw = String((payload && payload.statusLabel) || '').toUpperCase().replace(/\s+/g, '_');
        if (compileFail) {
            if (raw.indexOf('COMPILE') !== -1) {
                return 'Compile Error';
            }
            return 'Runtime Error';
        }
        if (ok || raw === 'ACCEPTED') {
            return s.accepted || 'Accepted';
        }
        if (raw === 'RUNTIME_ERROR') {
            return 'Runtime Error';
        }
        return s.wronganswer || 'Wrong Answer';
    };

    const lcField = (label, body, tone) => {
        // tone: '' | 'correct' | 'wrong'
        const text = body == null ? '' : String(body);
        const isEmpty = !text;
        const toneClass = tone === 'correct' ? ' ll-res__io--correct'
            : (tone === 'wrong' ? ' ll-res__io--wrong' : '');
        let meta = '';
        if (tone === 'correct') {
            meta = '<span class="ll-res__badge ll-res__badge--sm">✓ Correct</span>';
        } else if (tone === 'wrong') {
            meta = '<span class="ll-res__badge ll-res__badge--sm ll-res__badge--bad">✗ Wrong</span>';
        } else if (isEmpty) {
            meta = '<span class="ll-res__chars">0 characters</span>';
        } else {
            meta = '<span class="ll-res__chars">' + text.length + ' characters</span>';
        }
        return '<div class="ll-res__io' + toneClass + '">' +
            '<div class="ll-res__io-head">' +
            '<span>' + esc(label) + '</span>' +
            '<span class="ll-res__io-meta">' + meta +
            (text ? ' <button type="button" class="ll-np__copy" data-copy="' + esc(text) + '" title="Copy">Copy</button>' : '') +
            '</span></div>' +
            '<pre class="ll-res__io-body' + (isEmpty ? ' ll-res__io-body--empty' : '') + '">' +
            (isEmpty ? '—' : esc(text)) +
            '</pre></div>';
    };

    const labelCases = (results) => {
        let sampleN = 0;
        let hiddenN = 0;
        return (results || []).map((r, idx) => {
            const hidden = r.display === 'hidden';
            if (hidden) {
                hiddenN += 1;
            } else {
                sampleN += 1;
            }
            return Object.assign({}, r, {
                _idx: idx,
                _hidden: hidden,
                _label: hidden ? ('Hidden ' + hiddenN) : ('Case ' + sampleN),
                _ord: hidden ? hiddenN : sampleN
            });
        });
    };

    const renderRunResults = (root, payload, mode) => {
        const s = state.strings;
        const labeled = labelCases(payload.results || []).filter((r) => mode === 'custom' || !r._hidden);
        const passed = labeled.filter((r) => r.isCorrect).length;
        const total = labeled.length || Number(payload.total || 0);
        const ok = total > 0 && passed === total && !payload.message;
        const compileFail = !!(payload.message && !labeled.length);
        const status = prettyJudgeStatus(payload, ok, compileFail);
        let selected = labeled.findIndex((r) => !r.isCorrect);
        if (selected < 0) {
            selected = 0;
        }

        const caseBody = (r) => {
            if (!r) {
                return '<p class="ll-np__empty">No testcase selected.</p>';
            }
            if (r._hidden) {
                return '<p class="ll-np__judge-note">Hidden cases only show pass or fail.</p>';
            }
            const mismatch = !r.isCorrect;
            return lcField(s.input || 'Input', r.input, '') +
                lcField(s.expected || 'Expected Output', r.expected, '') +
                lcField(s.youroutput || 'Your Output', r.actual, mismatch ? 'wrong' : 'correct') +
                (r.stderr ? lcField('Stderr', r.stderr, 'wrong') : '');
        };

        let html = '<div class="ll-res ll-res--run">';
        html += '<div class="ll-res__status ' + (ok ? 'is-pass' : 'is-fail') + '">' +
            '<span>' + esc(status) + '</span>' +
            (total
                ? '<span class="ll-res__badge' + (ok ? '' : ' ll-res__badge--bad') + '">' +
                    esc(passed) + ' / ' + esc(total) + ' passed</span>'
                : '') +
            '</div>';
        if (payload.message) {
            html += '<pre class="ll-np__lc-error">' + esc(payload.message) + '</pre>';
        }
        if (labeled.length) {
            html += '<div class="ll-res__pills" role="tablist">';
            labeled.forEach((r, i) => {
                html += '<button type="button" class="ll-res__pill' +
                    (r.isCorrect ? ' is-pass' : ' is-fail') +
                    (i === selected ? ' is-active' : '') +
                    '" data-case-idx="' + r._idx + '" role="tab">' +
                    'Case ' + esc(r._ord) +
                    '<span class="ll-res__tick">' + (r.isCorrect ? '✓' : '✗') + '</span></button>';
            });
            html += '</div>';
            html += '<div class="ll-res__pane">';
            labeled.forEach((r, i) => {
                html += '<div data-case-panel="' + r._idx + '"' + (i === selected ? '' : ' hidden') + '>' +
                    caseBody(r) + '</div>';
            });
            html += '</div>';
        } else if (!payload.message) {
            html += '<p class="ll-np__empty">No test results.</p>';
        }
        html += '</div>';
        root.find('[data-region="results"]').html(html);
        showConsole(root, mode === 'custom' ? (s.customtest || 'Custom testcase') : (s.sampletests || 'Testcase'));
    };

    const renderSubmitResults = (root, payload) => {
        const s = state.strings;
        const labeled = labelCases(payload.results || []);
        const passed = Number(payload.passed != null ? payload.passed : labeled.filter((r) => r.isCorrect).length);
        const total = Number(payload.total || labeled.length || 0);
        const ok = !!payload.allPassed;
        const compileFail = !!(payload.message && !labeled.length);
        const status = prettyJudgeStatus(payload, ok, compileFail);
        const xp = Number(payload.xpAwarded || 0);
        const fail = labeled.find((r) => !r.isCorrect);
        const pct = total > 0 ? Math.round((passed / total) * 100) : (ok ? 100 : 0);
        const lang = LANG_LABELS[state.language] || state.language || '';
        const failed = Math.max(0, total - passed);
        const visible = labeled.filter((r) => !r._hidden);
        const visiblePassed = visible.filter((r) => r.isCorrect).length;
        const visibleFailed = visible.length - visiblePassed;
        const hiddenFailed = labeled.filter((r) => r._hidden && !r.isCorrect).length;
        const hiddenPassed = labeled.filter((r) => r._hidden && r.isCorrect).length;

        let html = '<div class="ll-res ll-res--overview ll-res--submit">';
        if (ok) {
            html += '<div class="ll-res__banner ll-res__banner--good">' +
                '<div class="ll-res__banner-icon">✓</div>' +
                '<div><strong>' + esc(status) + '</strong>' +
                '<p>All test cases passed successfully. Your solution is correct!</p>' +
                (xp > 0 ? ('<p class="ll-res__outcome">+' + esc(xp) + ' XP awarded</p>') :
                    (payload.editorialBlocked
                        ? ('<p class="ll-res__outcome ll-res__outcome--muted">' +
                            esc(state.strings.editorialnoxp || 'No XP — editorial was unlocked before solving.') +
                            '</p>')
                        : '')) +
                '</div></div>';
        } else {
            const sub = fail
                ? ('Failed on ' + esc(fail._label).toLowerCase() + (total ? (' of ' + total) : '') + '.')
                : (payload.message || 'Not all test cases passed.');
            html += '<div class="ll-res__banner ll-res__banner--bad">' +
                '<div class="ll-res__banner-icon">!</div>' +
                '<div><strong>' + esc(status) + '</strong>' +
                '<p>' + sub + '</p></div></div>';
        }

        html += '<div class="ll-res__card">' +
            '<div class="ll-res__card-head"><h3>Test Results Overview</h3>' +
            '<span class="ll-res__rate' + (ok ? '' : ' ll-res__rate--bad') + '">' +
            esc(pct) + '% ' + (ok ? 'Success Rate' : 'Pass rate') + '</span></div>' +
            '<div class="ll-res__stats">' +
            '<div class="ll-res__stat ll-res__stat--pass"><div class="ll-res__stat-num">' + esc(passed) +
            '</div><div>Passed</div></div>' +
            '<div class="ll-res__stat ll-res__stat--fail"><div class="ll-res__stat-num">' + esc(failed) +
            '</div><div>Failed</div></div>' +
            '<div class="ll-res__stat"><div class="ll-res__stat-num">' + esc(lang || '—') +
            '</div><div>Language</div></div>' +
            '<div class="ll-res__stat"><div class="ll-res__stat-num">' +
            (xp > 0 ? ('+' + esc(xp)) : '0') +
            '</div><div>XP</div></div>' +
            '</div></div>';

        if (labeled.length) {
            html += '<div class="ll-res__card">' +
                '<h3>Test Cases</h3>' +
                '<p class="ll-res__sub">Overview of ' + esc(labeled.length) + ' test case' +
                (labeled.length === 1 ? '' : 's') +
                (visibleFailed || hiddenFailed
                    ? (' — ' + esc(visiblePassed) + ' visible passed' +
                        (hiddenFailed ? (', ' + esc(hiddenFailed) + ' hidden failed') : ''))
                    : '') +
                '</p>' +
                '<div class="ll-res__grid">';
            labeled.forEach((r) => {
                html += '<button type="button" class="ll-res__cell' +
                    (r.isCorrect ? ' is-pass' : ' is-fail') +
                    '" data-case-idx="' + r._idx + '" title="' + esc(r._label) + '">' +
                    esc(r._ord) + '</button>';
            });
            html += '</div></div>';
        }

        if (payload.message) {
            html += '<pre class="ll-np__lc-error">' + esc(payload.message) + '</pre>';
        }

        if (!ok && fail) {
            html += '<div class="ll-res__card ll-res__card--last">' +
                '<h3>Last executed testcase · ' + esc(fail._label) + '</h3>';
            if (fail._hidden) {
                html += '<p class="ll-res__hidden-fail-note">This was a hidden test. Input and expected output are not shown.</p>';
            } else {
                html += '<div class="ll-res__pane">' +
                    lcField(s.input || 'Input', fail.input, '') +
                    lcField(s.expected || 'Expected Output', fail.expected, '') +
                    lcField(s.youroutput || 'Your Output', fail.actual, 'wrong') +
                    (fail.stderr ? lcField('Stderr', fail.stderr, 'wrong') : '') +
                    '</div>';
            }
            html += '</div>';
        }

        // Detail panels for grid clicks (hidden until selected).
        if (labeled.length) {
            html += '<div class="ll-res__detail" data-region="case-detail">';
            labeled.forEach((r) => {
                html += '<div data-case-panel="' + r._idx + '" hidden>';
                if (r._hidden) {
                    html += '<p class="ll-np__judge-note">' + esc(r._label) +
                        (r.isCorrect ? ' passed.' : ' failed.') +
                        ' Hidden cases only show pass or fail.</p>';
                } else {
                    html += lcField(s.input || 'Input', r.input, '') +
                        lcField(s.expected || 'Expected Output', r.expected, '') +
                        lcField(s.youroutput || 'Your Output', r.actual, r.isCorrect ? 'correct' : 'wrong') +
                        (r.stderr ? lcField('Stderr', r.stderr, 'wrong') : '');
                }
                html += '</div>';
            });
            html += '</div>';
        }

        html += '</div>';
        root.find('[data-region="results"]').html(html);
        root.addClass('ll-np--submit-view');
        showConsole(root, 'Submission');
    };

    const renderResults = (root, payload, mode) => {
        payload = payload || {};
        root.removeClass('ll-np--submit-view');
        if (mode === 'submit') {
            renderSubmitResults(root, payload);
            return;
        }
        renderRunResults(root, payload, mode || 'sample');
    };

    const showConsole = (root, title) => {
        root.addClass('ll-np--console-open');
        root.find('[data-region="console"]').removeAttr('hidden');
        root.find('[data-action="resize-row"]').removeAttr('hidden');
        if (title) {
            root.find('[data-region="console-title"]').text(title);
        }
        applySplit(root, readPrefs());
        setTimeout(resizeAce, 40);
    };

    const hideConsole = (root) => {
        root.removeClass('ll-np--console-open');
        root.find('[data-region="console"]').attr('hidden', true);
        root.find('[data-action="resize-row"]').attr('hidden', true);
        setTimeout(resizeAce, 40);
    };

    const loadHistory = (root) => {
        const host = root.find('[data-region="history"]');
        host.removeAttr('hidden');
        if (!state.problem) {
            host.html('<p class="ll-np__empty">' + esc(state.strings.nohistory || 'No submissions yet.') + '</p>');
            return;
        }
        host.html('<p class="ll-np__empty">…</p>');
        Ajax.call([{
            methodname: 'local_learnlogic_get_submissions',
            args: {problemid: state.problem.id, page: 0, perpage: 8}
        }])[0].then((data) => {
            const rows = data.submissions || [];
            if (!rows.length) {
                host.html('<p class="ll-np__empty">' + esc(state.strings.nohistory || 'No submissions yet.') + '</p>');
                return null;
            }
            host.html(rows.map((row) =>
                '<div class="ll-np__history-item">' +
                '<span class="ll-np__history-status">' + esc(row.status) + '</span>' +
                '<span>' + esc(row.language) + '</span>' +
                '<span class="ll-np__history-time">' + esc(row.timestr) + '</span></div>'
            ).join(''));
            return null;
        }).catch(() => {
            host.html('<p class="ll-np__empty">' + esc(state.strings.nohistory || 'No submissions yet.') + '</p>');
        });
    };

    const statusLabel = (raw) => {
        const key = String(raw || '').toUpperCase().replace(/\s+/g, '_');
        const map = {
            ACCEPTED: 'Accepted',
            WRONG_ANSWER: 'Wrong Answer',
            RUNTIME_ERROR: 'Runtime Error',
            COMPILE_ERROR: 'Compile Error',
            TIME_LIMIT: 'Time Limit Exceeded',
            TIME_LIMIT_EXCEEDED: 'Time Limit Exceeded',
            MEMORY_LIMIT: 'Memory Limit Exceeded'
        };
        return map[key] || String(raw || 'Unknown').replace(/_/g, ' ');
    };

    const statusClass = (raw) => {
        const key = String(raw || '').toUpperCase();
        if (key === 'ACCEPTED') {
            return 'is-ac';
        }
        if (key.indexOf('COMPILE') !== -1) {
            return 'is-ce';
        }
        if (key.indexOf('RUNTIME') !== -1 || key.indexOf('TIME') !== -1 || key.indexOf('MEMORY') !== -1) {
            return 'is-re';
        }
        return 'is-wa';
    };

    const relativeTime = (ts) => {
        const t = Number(ts) * 1000;
        if (!t) {
            return '';
        }
        const sec = Math.max(0, Math.floor((Date.now() - t) / 1000));
        if (sec < 10) {
            return 'a few seconds ago';
        }
        if (sec < 60) {
            return sec + ' seconds ago';
        }
        const min = Math.floor(sec / 60);
        if (min < 60) {
            return min === 1 ? '1 minute ago' : (min + ' minutes ago');
        }
        const hr = Math.floor(min / 60);
        if (hr < 24) {
            return hr === 1 ? '1 hour ago' : (hr + ' hours ago');
        }
        const day = Math.floor(hr / 24);
        if (day < 30) {
            return day === 1 ? '1 day ago' : (day + ' days ago');
        }
        return new Date(t).toLocaleDateString();
    };

    const disposeEditorialMonaco = () => {
        if (state.editorialMonaco) {
            try {
                state.editorialMonaco.dispose();
            } catch (e) { /* ignore */ }
            state.editorialMonaco = null;
        }
    };

    const mountEditorialMonaco = (root, code, language) => {
        disposeEditorialMonaco();
        const host = root.find('[data-region="editorial-monaco"]');
        if (!host.length) {
            return;
        }
        const el = host[0];
        el.innerHTML = '';
        loadMonaco().then(function(monaco) {
            MonacoPhpSnippet.ensure(monaco);
            if (!root.find('[data-region="editorial-monaco"]').length) {
                return;
            }
            const editor = monaco.editor.create(el, {
                value: code || '',
                language: monacoLangFor(language),
                theme: monacoThemeFor(),
                readOnly: true,
                domReadOnly: true,
                automaticLayout: true,
                fontSize: 13,
                fontFamily: "'IBM Plex Mono', ui-monospace, Menlo, Monaco, monospace",
                fontLigatures: true,
                minimap: {enabled: false},
                stickyScroll: {enabled: true},
                lineNumbers: 'on',
                scrollBeyondLastLine: false,
                wordWrap: 'on',
                renderLineHighlight: 'none',
                contextmenu: false,
                folding: true,
                padding: {top: 10, bottom: 10}
            });
            state.editorialMonaco = editor;
            setTimeout(function() {
                try {
                    editor.layout();
                } catch (e) { /* ignore */ }
            }, 40);
        }).catch(function() {
            host.html('<pre class="ll-np__solution-code"><code>' + esc(code || '') + '</code></pre>');
        });
    };

    const renderSolution = (root) => {
        const p = state.problem;
        const host = root.find('[data-region="solution"]');
        if (!host.length) {
            return;
        }
        disposeEditorialMonaco();

        if (!p || !p.editorialAvailable) {
            host.html('<p class="ll-np__empty">' + esc(state.strings.nosolution || 'No editorial solution yet.') + '</p>');
            return;
        }

        // Strict check: only unlock via solve / explicit unlock (never trust stray solution payloads).
        const unlocked = p.editorialUnlocked === true || p.editorialUnlocked === 1 || p.editorialUnlocked === '1';
        if (!unlocked) {
            let html = '<div class="ll-np__editorial-lock">';
            html += '<div class="ll-np__editorial-lock-icon" aria-hidden="true">🔒</div>';
            html += '<h3 class="ll-np__editorial-lock-title">' +
                esc(state.strings.editoriallocked || 'Editorial is locked') + '</h3>';
            html += '<p class="ll-np__editorial-lock-copy">' +
                esc(state.strings.editoriallocked_desc ||
                    'Unlock to view the official solution. If you unlock before solving, you will not earn XP for this problem.') +
                '</p>';
            if (state.cfg.canAttempt || state.cfg.canManage || p.canManage) {
                html += '<button type="button" class="ll-btn ll-btn--primary" data-action="unlock-editorial">' +
                    esc(state.strings.editorialunlock || 'Click here to unlock') + '</button>';
            }
            html += '</div>';
            host.html(html);
            return;
        }

        const solutions = (p.solutions || []).filter((row) => row && (row.code || row.explanation));
        if (!solutions.length) {
            host.html('<p class="ll-np__empty">' + esc(state.strings.nosolution || 'No editorial solution yet.') + '</p>');
            return;
        }

        const preferred = state.editorialLang || state.language || (p && p.defaultlanguage) || '';
        let sol = solutions.find((row) => row.language === preferred) || solutions[0];
        state.editorialLang = sol.language || preferred;

        let html = '<div class="ll-np__editorial">';
        if (p.editorialXpBlocked && !p.editorialSolved) {
            html += '<div class="ll-np__editorial-banner">' +
                esc(state.strings.editorialxpwarn ||
                    'Editorial unlocked — XP will not be awarded when you solve this problem.') +
                '</div>';
        } else if (p.editorialSolved) {
            html += '<div class="ll-np__editorial-banner ll-np__editorial-banner--ok">' +
                esc(state.strings.editorialsolved || 'Unlocked after solving — enjoy the editorial.') +
                '</div>';
        }

        if (solutions.length > 1) {
            html += '<div class="ll-np__editorial-langs" role="tablist">';
            solutions.forEach((row) => {
                const on = row.language === state.editorialLang;
                html += '<button type="button" class="ll-np__editorial-langchip' + (on ? ' is-active' : '') +
                    '" data-action="editorial-lang" data-lang="' + esc(row.language) + '">' +
                    esc(LANG_LABELS[row.language] || row.language) + '</button>';
            });
            html += '</div>';
        }

        html += '<div class="ll-np__solution-lang">' +
            esc(state.strings.solutionlang || 'Language') + ': <strong>' +
            esc(LANG_LABELS[sol.language] || sol.language || '') + '</strong></div>';

        if (sol.code) {
            html += '<div class="ll-np__editorial-monaco" data-region="editorial-monaco"></div>';
        }
        if (sol.explanation) {
            html += '<div class="ll-np__solution-explain"><h3 class="ll-np__solution-heading">' +
                esc(state.strings.explanation || 'Explanation') + '</h3>' +
                '<div class="ll-np__solution-body">' + sol.explanation + '</div></div>';
        }
        html += '</div>';
        host.html(html);

        if (sol.code) {
            mountEditorialMonaco(root, sol.code, sol.language);
        }
    };

    const formatDiscussionTime = (ts) => {
        const t = Number(ts || 0) * 1000;
        if (!t) {
            return '';
        }
        try {
            return new Date(t).toLocaleString();
        } catch (e) {
            return '';
        }
    };

    const discussionAvatar = (post) => {
        if (post.avatarurl) {
            return '<img class="ll-np__disc-avatar-img" src="' + esc(post.avatarurl) + '" alt="">';
        }
        const hue = Number(post.avatarhue || 0);
        return '<span class="ll-np__disc-avatar-fallback" style="--disc-hue:' + esc(hue) + '">' +
            esc(post.initials || '?') + '</span>';
    };

    const discussionVoteRail = (post) => {
        const on = Number(post.uservote || 0) > 0;
        return '<div class="ll-np__disc-votes">' +
            '<button type="button" class="ll-np__disc-vote' + (on ? ' is-on' : '') +
            '" data-action="discussion-vote" data-post-id="' + esc(post.id) +
            '" title="' + esc(state.strings.discussionupvote || 'Upvote') + '" aria-pressed="' +
            (on ? 'true' : 'false') + '">' +
            '<svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true">' +
            '<path fill="currentColor" d="M8 2.4 13.2 9H9.8v4.6H6.2V9H2.8L8 2.4z"/></svg>' +
            '</button>' +
            '<span class="ll-np__disc-votecount">' + esc(Number(post.upvotes || 0)) + '</span></div>';
    };

    const renderDiscussion = (root, posts, meta) => {
        const host = root.find('[data-region="discussion"]');
        if (!host.length) {
            return;
        }
        state.discussionPosts = posts || [];
        meta = meta || {};
        const byParent = {};
        const roots = [];
        state.discussionPosts.forEach((post) => {
            const parent = Number(post.parentid || 0);
            if (parent > 0) {
                if (!byParent[parent]) {
                    byParent[parent] = [];
                }
                byParent[parent].push(post);
            } else {
                roots.push(post);
            }
        });

        const sort = state.discussionSort || 'hot';
        const threadCount = Number(meta.threads != null ? meta.threads : roots.length);

        let html = '<div class="ll-np__discussion">';
        html += '<div class="ll-np__disc-toolbar">';
        html += '<div class="ll-np__disc-toolbar-main">' +
            '<h3 class="ll-np__disc-heading">' + esc(state.strings.discussions || 'Discussions') + '</h3>' +
            '<span class="ll-np__disc-count">' + esc(threadCount) + ' ' +
            esc(state.strings.discussionthreads || 'threads') + '</span></div>';
        html += '<div class="ll-np__disc-sort" role="tablist">';
        [
            ['hot', state.strings.discussionhot || 'Hot'],
            ['new', state.strings.discussionnew || 'Newest'],
            ['old', state.strings.discussionold || 'Oldest']
        ].forEach((row) => {
            html += '<button type="button" class="ll-np__disc-sortbtn' + (sort === row[0] ? ' is-active' : '') +
                '" data-action="discussion-sort" data-sort="' + row[0] + '">' + esc(row[1]) + '</button>';
        });
        html += '</div></div>';

        if (state.cfg.canAttempt) {
            if (!state.discussionComposeOpen && state.discussionReplyTo < 1) {
                html += '<button type="button" class="ll-np__disc-start" data-action="discussion-compose-open">' +
                    '<span class="ll-np__disc-start-avatar" aria-hidden="true">+</span>' +
                    '<span>' + esc(state.strings.discussionstart || 'Share your thoughts…') + '</span></button>';
            } else {
                html += '<form class="ll-np__disc-compose" data-region="discussion-compose">';
                if (state.discussionReplyTo > 0) {
                    html += '<div class="ll-np__disc-compose-banner">' +
                        esc(state.strings.discussionreplying || 'Replying to a comment') +
                        ' <button type="button" class="ll-linkbtn" data-action="discussion-cancel-reply">' +
                        esc(state.strings.cancel || 'Cancel') + '</button></div>';
                } else {
                    html += '<input type="text" class="ll-np__disc-title" data-region="discussion-title" maxlength="160" ' +
                        'placeholder="' + esc(state.strings.discussiontitleph || 'Title (optional)') + '">';
                }
                html += '<textarea class="ll-np__disc-input" data-region="discussion-body" rows="5" ' +
                    'placeholder="' + esc(state.strings.discussionplaceholder ||
                        'Write your approach, tip, or question. Use ```lang for code blocks.') +
                    '"></textarea>';
                html += '<div class="ll-np__disc-compose-foot">' +
                    '<span class="ll-np__disc-hint">' +
                    esc(state.strings.discussionmdhint || 'Markdown-ish: **bold**, `code`, ```code fences') +
                    '</span><div class="ll-np__disc-compose-actions">' +
                    '<button type="button" class="ll-btn ll-btn--secondary" data-action="discussion-compose-cancel">' +
                    esc(state.strings.cancel || 'Cancel') + '</button>' +
                    '<button type="submit" class="ll-btn ll-btn--primary">' +
                    esc(state.strings.discussionpost || 'Post') + '</button></div></div>';
                html += '</form>';
            }
        }

        if (!roots.length) {
            html += '<div class="ll-np__disc-empty">' +
                '<div class="ll-np__disc-empty-art" aria-hidden="true">💬</div>' +
                '<h4>' + esc(state.strings.nodiscussion || 'No discussion yet') + '</h4>' +
                '<p>' + esc(state.strings.nodiscussion_desc ||
                    'Share approaches, ask questions, or drop a tip for others.') + '</p></div>';
        } else {
            html += '<div class="ll-np__disc-list">';
            const renderPost = (post, depth) => {
                const replies = byParent[post.id] || [];
                const collapsed = !!state.discussionCollapsed[post.id];
                html += '<article class="ll-np__disc-card' + (depth ? ' is-reply' : '') +
                    (Number(post.uservote || 0) > 0 ? ' is-upvoted' : '') +
                    '" data-post-id="' + esc(post.id) + '">';
                html += discussionVoteRail(post);
                html += '<div class="ll-np__disc-main">';
                html += '<header class="ll-np__disc-head">';
                html += '<div class="ll-np__disc-avatar">' + discussionAvatar(post) + '</div>';
                html += '<div class="ll-np__disc-who"><div class="ll-np__disc-author">' +
                    esc(post.author || '') +
                    (post.mine ? (' <span class="ll-np__disc-you">' +
                        esc(state.strings.discussionyou || 'you') + '</span>') : '') +
                    '</div><div class="ll-np__disc-when">' +
                    esc(post.timeago || formatDiscussionTime(post.timecreated)) +
                    (post.edited ? (' · ' + esc(state.strings.discussionedited || 'edited')) : '') +
                    '</div></div>';
                html += '</header>';
                if (state.discussionEditId === Number(post.id)) {
                    html += '<form class="ll-np__disc-inline-reply ll-np__disc-edit" data-region="discussion-compose" data-edit-id="' +
                        esc(post.id) + '">';
                    if (!depth) {
                        html += '<input type="text" class="ll-np__disc-title" data-region="discussion-title" maxlength="160" ' +
                            'value="' + esc(post.title || '') + '" ' +
                            'placeholder="' + esc(state.strings.discussiontitleph || 'Title (optional)') + '">';
                    }
                    html += '<textarea class="ll-np__disc-input" data-region="discussion-body" rows="4">' +
                        esc(post.bodyraw || '') + '</textarea>';
                    html += '<div class="ll-np__disc-compose-actions">' +
                        '<button type="button" class="ll-btn ll-btn--secondary" data-action="discussion-cancel-edit">' +
                        esc(state.strings.cancel || 'Cancel') + '</button>' +
                        '<button type="submit" class="ll-btn ll-btn--primary">' +
                        esc(state.strings.discussionsave || 'Save') + '</button></div></form>';
                } else {
                    if (!depth && post.title) {
                        html += '<h4 class="ll-np__disc-titletext">' + esc(post.title) + '</h4>';
                    }
                    html += '<div class="ll-np__disc-body">' + (post.body || '') + '</div>';
                    html += '<div class="ll-np__disc-actions">';
                    if (state.cfg.canAttempt) {
                        html += '<button type="button" class="ll-np__disc-action" data-action="discussion-reply" data-post-id="' +
                            esc(post.id) + '">' + esc(state.strings.discussionreply || 'Reply') + '</button>';
                    }
                    if (post.canedit) {
                        html += '<button type="button" class="ll-np__disc-action" data-action="discussion-edit" data-post-id="' +
                            esc(post.id) + '">' + esc(state.strings.discussionedit || 'Edit') + '</button>';
                    }
                    if (replies.length) {
                        html += '<button type="button" class="ll-np__disc-action" data-action="discussion-toggle-replies" data-post-id="' +
                            esc(post.id) + '">' +
                            (collapsed
                                ? (esc(state.strings.discussionshowreplies || 'Show') + ' ' + replies.length)
                                : (esc(state.strings.discussionhidereplies || 'Hide') + ' ' + replies.length)) +
                            ' ' + esc(state.strings.discussionreplies || 'replies') + '</button>';
                    }
                    if (post.candelete) {
                        html += '<button type="button" class="ll-np__disc-action ll-np__disc-action--danger" data-action="discussion-delete" data-post-id="' +
                            esc(post.id) + '">' + esc(state.strings.discussiondelete || 'Delete') + '</button>';
                    }
                    html += '</div>';

                    if (state.discussionReplyTo === Number(post.id) && state.discussionEditId < 1) {
                        html += '<form class="ll-np__disc-inline-reply" data-region="discussion-compose" data-inline="1">' +
                            '<textarea class="ll-np__disc-input" data-region="discussion-body" rows="3" ' +
                            'placeholder="' + esc(state.strings.discussionreplyph || 'Write a reply…') +
                            '"></textarea>' +
                            '<div class="ll-np__disc-compose-actions">' +
                            '<button type="button" class="ll-btn ll-btn--secondary" data-action="discussion-cancel-reply">' +
                            esc(state.strings.cancel || 'Cancel') + '</button>' +
                            '<button type="submit" class="ll-btn ll-btn--primary">' +
                            esc(state.strings.discussionreply || 'Reply') + '</button></div></form>';
                    }
                }

                if (replies.length && !collapsed && state.discussionEditId !== Number(post.id)) {
                    html += '<div class="ll-np__disc-replies">';
                    replies.forEach((child) => renderPost(child, depth + 1));
                    html += '</div>';
                }
                html += '</div></article>';
            };
            roots.forEach((post) => renderPost(post, 0));
            html += '</div>';
        }
        html += '</div>';
        host.html(html);
    };

    const loadDiscussion = (root) => {
        const host = root.find('[data-region="discussion"]');
        host.html('<div class="ll-np__disc-loading">' + esc(state.strings.loading || 'Loading…') + '</div>');
        Ajax.call([{
            methodname: 'local_learnlogic_get_discussions',
            args: {
                problemid: Number(state.problem && state.problem.id) || Number(state.cfg.problemId) || 0,
                sort: state.discussionSort || 'hot'
            }
        }])[0].then(function(data) {
            renderDiscussion(root, (data && data.posts) || [], data || {});
        }).catch(function() {
            host.html('<p class="ll-np__empty">' +
                esc(state.strings.discussionerror || 'Could not load discussion.') + '</p>');
        });
    };

    const disposeSubsMonaco = () => {
        if (state.subsMonaco) {
            try {
                state.subsMonaco.dispose();
            } catch (e) { /* ignore */ }
            state.subsMonaco = null;
        }
    };

    const mountSubsMonaco = (root, row) => {
        disposeSubsMonaco();
        const host = root.find('[data-region="subs-monaco"]');
        if (!host.length || !row) {
            return;
        }
        const el = host[0];
        el.innerHTML = '';
        loadMonaco().then(function(monaco) {
            MonacoPhpSnippet.ensure(monaco);
            if (!root.find('[data-region="subs-monaco"]').length) {
                return;
            }
            registerMonacoCompletions(monaco);
            const editor = monaco.editor.create(el, {
                value: row.code || '',
                language: monacoLangFor(row.language),
                theme: monacoThemeFor(),
                readOnly: true,
                domReadOnly: true,
                automaticLayout: true,
                fontSize: 13,
                fontFamily: "'IBM Plex Mono', ui-monospace, Menlo, Monaco, monospace",
                fontLigatures: true,
                minimap: {enabled: false},
                stickyScroll: {enabled: true},
                lineNumbers: 'on',
                scrollBeyondLastLine: false,
                wordWrap: 'on',
                renderLineHighlight: 'none',
                contextmenu: false,
                folding: true,
                padding: {top: 10, bottom: 10},
                overviewRulerLanes: 0,
                hideCursorInOverviewRuler: true,
                scrollbar: {verticalScrollbarSize: 8, horizontalScrollbarSize: 8}
            });
            state.subsMonaco = editor;
            window.setTimeout(function() {
                try {
                    editor.layout();
                } catch (e) { /* ignore */ }
            }, 40);
        }).catch(function() {
            el.innerHTML = '<pre class="ll-np__subs-code-fallback">' + esc(row.code || '') + '</pre>';
        });
    };

    const beatsBar = (label, value, beats, note) => {
        const has = value && String(value).trim() !== '';
        const pct = Number(beats);
        const showBeats = has && pct >= 0;
        return '<div class="ll-np__subm">' +
            '<div class="ll-np__subm-lab">' + esc(label) + '</div>' +
            '<div class="ll-np__subm-val">' + (has ? esc(value) : 'N/A') + '</div>' +
            (showBeats
                ? '<div class="ll-np__subm-beats">Beats <strong>' + esc(pct) + '%</strong></div>' +
                    '<div class="ll-np__subm-track"><i style="width:' + Math.min(100, Math.max(0, pct)) + '%"></i></div>'
                : '<div class="ll-np__subm-beats is-muted">' +
                    esc(note || (has ? 'No distribution yet' : 'Not reported by sandbox')) +
                    '</div>') +
            '</div>';
    };

    const renderSubsList = (root, rows) => {
        disposeSubsMonaco();
        const filter = (state.subsFilter || 'all');
        const filtered = rows.filter((row) => {
            if (filter === 'accepted') {
                return String(row.status || '').toUpperCase() === 'ACCEPTED';
            }
            return true;
        });
        let html = '<div class="ll-np__subs" data-region="subs-shell">';
        html += '<div class="ll-np__subs-toolbar">' +
            '<div class="ll-np__subs-filters">' +
            '<button type="button" class="ll-np__subs-filter' + (filter === 'all' ? ' is-on' : '') +
            '" data-subs-filter="all">All</button>' +
            '<button type="button" class="ll-np__subs-filter' + (filter === 'accepted' ? ' is-on' : '') +
            '" data-subs-filter="accepted">Accepted</button>' +
            '</div>' +
            '<span class="ll-np__subs-count">' + esc(filtered.length) + ' submission' +
            (filtered.length === 1 ? '' : 's') + '</span></div>';

        if (!filtered.length) {
            html += '<div class="ll-np__subs-empty">' +
                '<div class="ll-np__subs-empty-title">No submissions yet</div>' +
                '<p>' + esc(filter === 'accepted'
                    ? 'Accepted solutions will show up here.'
                    : (state.strings.nohistory || 'Submit a solution to see it listed here.')) +
                '</p></div></div>';
            root.find('[data-region="subs"]').html(html);
            return;
        }

        html += '<div class="ll-np__subs-tablewrap"><table class="ll-np__subs-table">' +
            '<thead><tr>' +
            '<th class="is-status">Status</th>' +
            '<th>Runtime</th><th>Memory</th><th>Language</th><th class="is-time">Submitted</th>' +
            '</tr></thead><tbody>';
        filtered.forEach((row, idx) => {
            const st = statusLabel(row.status);
            const cls = statusClass(row.status);
            html += '<tr class="ll-np__subs-row" data-sub-id="' + esc(row.id) + '" tabindex="0">' +
                '<td class="is-status"><span class="ll-np__subs-status ' + cls + '">' + esc(st) + '</span>' +
                '<span class="ll-np__subs-tests">' + esc(row.passed) + '/' + esc(row.total) + '</span></td>' +
                '<td><span class="ll-np__subs-metric">' + esc(row.runtime || 'N/A') + '</span></td>' +
                '<td><span class="ll-np__subs-metric">' + esc(row.memory || 'N/A') + '</span></td>' +
                '<td><span class="ll-np__subs-lang">' + esc(LANG_LABELS[row.language] || row.language) + '</span></td>' +
                '<td class="is-time" title="' + esc(row.timestr) + '">' +
                esc(relativeTime(row.timecreated) || row.timestr) + '</td>' +
                '</tr>';
        });
        html += '</tbody></table></div></div>';
        root.find('[data-region="subs"]').html(html);
    };

    const renderSubsDetail = (root, row) => {
        if (!row) {
            return;
        }
        disposeSubsMonaco();
        const ok = String(row.status || '').toUpperCase() === 'ACCEPTED';
        const st = statusLabel(row.status);
        const cls = statusClass(row.status);
        const lang = LANG_LABELS[row.language] || row.language;
        const memNote = row.memory
            ? ''
            : 'Jobe does not report peak memory';
        let html = '<div class="ll-np__subs ll-np__subs--detail" data-region="subs-shell">';
        html += '<button type="button" class="ll-np__subs-back" data-action="subs-back">' +
            '<span aria-hidden="true">←</span> All Submissions</button>';
        html += '<div class="ll-np__subs-detailcard">' +
            '<div class="ll-np__subs-hero">' +
            '<div class="ll-np__subs-hero-st ' + cls + '">' + esc(st) + '</div>' +
            '<div class="ll-np__subs-hero-meta">' +
            '<span>' + esc(row.passed) + ' / ' + esc(row.total) + ' passed</span>' +
            '<span>' + esc(lang) + '</span>' +
            '<span title="' + esc(row.timestr) + '">' +
            esc(relativeTime(row.timecreated) || row.timestr) + '</span>' +
            '</div></div>';
        html += '<div class="ll-np__subs-metrics">' +
            beatsBar('Runtime', row.runtime, row.beatsRuntime, 'Judge wall time') +
            beatsBar('Memory', row.memory, row.beatsMemory, memNote || 'No distribution yet') +
            '</div></div>';
        html += '<div class="ll-np__subs-codehead">' +
            '<div class="ll-np__subs-codehead-l">' +
            '<span>Submitted code</span>' +
            '<em>' + esc(lang) + ' · read-only</em></div>' +
            '<div class="ll-np__subs-codeacts">' +
            '<button type="button" class="ll-np__subs-act" data-copy="' + esc(row.code || '') + '">Copy</button>' +
            '<button type="button" class="ll-np__subs-act is-primary" data-action="subs-restore" data-sub-id="' +
            esc(row.id) + '">Use in editor</button>' +
            '</div></div>';
        html += '<div class="ll-np__subs-monaco" data-region="subs-monaco"></div>';
        if (!ok && row.total) {
            html += '<p class="ll-np__subs-note">Failed ' + esc(Math.max(0, row.total - row.passed)) +
                ' of ' + esc(row.total) + ' tests on this submission.</p>';
        }
        html += '</div>';
        root.find('[data-region="subs"]').html(html);
        mountSubsMonaco(root, row);
    };

    const loadSubs = (root, opts) => {
        opts = opts || {};
        if (!state.problem) {
            return;
        }
        const host = root.find('[data-region="subs"]');
        host.html('<p class="ll-np__empty">Loading submissions…</p>');
        Ajax.call([{
            methodname: 'local_learnlogic_get_submissions',
            args: {problemid: state.problem.id, page: 0, perpage: 50, submissionid: 0}
        }])[0].then((data) => {
            state.subs = data.submissions || [];
            state.subsFilter = state.subsFilter || 'all';
            if (opts.openId) {
                const row = state.subs.find((s) => Number(s.id) === Number(opts.openId));
                if (row) {
                    renderSubsDetail(root, row);
                    return null;
                }
            }
            renderSubsList(root, state.subs);
            return null;
        }).catch(Notification.exception);
    };

    const diffLabel = (d) => {
        const map = {easy: 'EASY', medium: 'MEDIUM', hard: 'HARD', veryhard: 'VERY HARD'};
        return map[d] || String(d || '').toUpperCase();
    };

    const renderSidebar = (root) => {
        let items = state.list.slice();
        const q = (state.listFilter.search || '').toLowerCase();
        const diff = state.listFilter.difficulty || '';
        if (q) {
            items = items.filter((p) => (p.name || '').toLowerCase().indexOf(q) !== -1);
        }
        if (diff) {
            items = items.filter((p) => p.difficulty === diff);
        }
        root.find('[data-region="sidebar-count"]').text(items.length + ' total problems');
        const currentId = state.problem ? state.problem.id : state.cfg.problemId;
        root.find('[data-region="sidebar-list"]').html(
            items.map((p, idx) =>
                '<a class="ll-np__plist-item' + (Number(p.id) === Number(currentId) ? ' is-active' : '') +
                '" href="' + esc(p.url || (state.cfg.listUrl.replace(/index\.php.*/, 'problem.php?id=') + p.id)) +
                '" data-problemid="' + esc(p.id) + '">' +
                '<span class="ll-np__plist-num">' + esc(p.number || (idx + 1)) + '</span>' +
                '<span class="ll-np__plist-name">' + esc(p.name) + '</span>' +
                '<span class="ll-np__plist-diff ll-np__plist-diff--' + esc(p.difficulty) + '">' +
                esc(diffLabel(p.difficulty)) + '</span></a>'
            ).join('') || '<p class="ll-np__empty">No problems.</p>'
        );
    };

    const loadSidebar = (root) => {
        Ajax.call([{
            methodname: 'local_learnlogic_get_problems',
            args: {search: '', difficulty: '', userstatus: 'all', tagid: 0, page: 0, perpage: 200}
        }])[0].then((data) => {
            state.list = data.problems || [];
            renderSidebar(root);
            return null;
        }).catch(() => null);
    };

    const syncLangSelects = (root) => {
        const sel = root.find('[data-region="language"]');
        const current = state.language;
        sel.empty();
        (state.problem.languages || []).forEach((l) => {
            sel.append($('<option/>').val(l.language).text(LANG_LABELS[l.language] || l.language));
        });
        if (current) {
            sel.val(current);
            // If the option is missing, keep state but avoid silently showing the first option.
            if (sel.val() !== current) {
                sel.append($('<option/>').val(current).text(LANG_LABELS[current] || current));
                sel.val(current);
            }
        }
        root.find('[data-region="status-lang"]').text(state.language || '');
    };

    const activateRightTab = (root, tab) => {
        // Legacy tests pane is gone; keep a no-op so older callers stay safe.
        if (tab === 'results' || tab === 'samples' || tab === 'hidden' || tab === 'custom') {
            showConsole(root, state.strings.output || 'Output');
        }
    };

    const setPanelLoader = (root, which, on) => {
        const loader = root.find('[data-region="console-loader"]');
        const results = root.find('[data-region="results"]');
        if (on) {
            showConsole(root, which === 'hidden'
                ? (state.strings.submitting || 'Submitting…')
                : (state.strings.running || 'Running…'));
            root.find('[data-region="console-loader-text"]').text(
                which === 'hidden'
                    ? (state.strings.submitting || 'Submitting…')
                    : (state.strings.running || 'Running…')
            );
            loader.removeAttr('hidden');
            results.attr('hidden', true);
        } else {
            loader.attr('hidden', true);
            results.removeAttr('hidden');
        }
    };

    const toastXp = (root, xp) => {
        const amount = Number(xp) || 0;
        if (amount <= 0 || !root || !root.length) {
            return;
        }
        const template = state.strings.xpearned || '+{$a} XP earned!';
        const msg = String(template)
            .replace(/\{\$a\}/g, String(amount))
            .replace(/\{xp\}/g, String(amount));

        const host = root.find('[data-region="toasts"]');
        if (!host.length) {
            Notification.addNotification({message: msg, type: 'success'});
            return;
        }

        const id = 'll-toast-' + Date.now();
        const el = $(
            '<div class="ll-np__toast ll-np__toast--xp" id="' + id + '" role="status">' +
            '<div class="ll-np__toast-ico" aria-hidden="true">✦</div>' +
            '<div class="ll-np__toast-body">' +
            '<div class="ll-np__toast-title">' + esc(state.strings.accepted || 'Accepted') + '</div>' +
            '<div class="ll-np__toast-msg">' + esc(msg) + '</div>' +
            '</div>' +
            '<button type="button" class="ll-np__toast-close" aria-label="Close">×</button>' +
            '</div>'
        );
        host.append(el);
        // Trigger enter animation on next frame.
        window.requestAnimationFrame(() => el.addClass('is-visible'));

        const remove = () => {
            el.removeClass('is-visible').addClass('is-leaving');
            window.setTimeout(() => el.remove(), 220);
        };
        el.find('.ll-np__toast-close').on('click', remove);
        window.setTimeout(remove, 4200);
    };

    const icoThumb = () =>
        '<svg class="ll-np__ico" viewBox="0 0 16 16" width="14" height="14" aria-hidden="true" focusable="false">' +
        '<path fill="currentColor" d="M6.2 14H3.5a1.2 1.2 0 0 1-1.2-1.2V7.5A1.2 1.2 0 0 1 3.5 6.3h2.05l.55-2.75A1.6 1.6 0 0 1 7.65 2.2h.2c.55 0 1 .45 1 1V5h2.7c.9 0 1.55.85 1.35 1.7l-1.05 4.2A1.6 1.6 0 0 1 10.5 12.2H7.8"/>' +
        '</svg>';

    const icoRate = () =>
        '<svg class="ll-np__ico" viewBox="0 0 16 16" width="14" height="14" aria-hidden="true" focusable="false">' +
        '<circle cx="8" cy="8" r="6.25" fill="none" stroke="currentColor" stroke-width="1.4"/>' +
        '<path fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" d="M8 4.4v3.7l2.4 1.4"/>' +
        '</svg>';

    const fillProblem = (root, p, opts) => {
        opts = opts || {};
        state.problem = p;
        const s = state.strings;
        root.find('[data-region="title"], [data-region="top-title"]').text(p.name || '');
        const acceptance = (p.acceptance != null ? Number(p.acceptance).toFixed(1) : '0.0') + '%';
        const companies = (p.companies || []).map((t) =>
            '<span class="ll-np__chip-tag ll-np__chip-tag--co">' + esc(t.name) + '</span>'
        ).join('');
        const extraCo = Math.max(0, (p.companies || []).length - 3);
        const companyHtml = (p.companies || []).slice(0, 3).map((t) =>
            '<span class="ll-np__chip-tag ll-np__chip-tag--co">' + esc(t.name) + '</span>'
        ).join('') + (extraCo ? '<span class="ll-np__chip-tag">+' + extraCo + '</span>' : '');
        root.find('[data-region="top-meta"]').html(
            '<div class="ll-np__statpack">' +
            '<span class="ll-np__diffbadge ll-np__diffbadge--' + esc(p.difficulty) + '">' +
                esc(diffLabel(p.difficulty)) + '</span>' +
            (companyHtml || '') +
            '<span class="ll-np__metric">' +
                '<em>' + esc(s.acceptance || 'Acceptance') + '</em>' +
                '<strong>' + esc(acceptance) + '</strong></span>' +
            '<span class="ll-np__metric">' +
                '<em>' + esc(s.solvers || 'Solved by') + '</em>' +
                '<strong>' + esc(p.solvers || 0) + '</strong></span>' +
            '</div>'
        );
        root.find('[data-region="meta"]').html(
            '<span class="ll-np__diff ll-np__diff--' + esc(p.difficulty) + '">' + esc(p.difficulty) + '</span>' +
            '<span class="ll-np__stat" title="Solvers">' + icoThumb() +
                '<strong>' + esc(p.solvers || 0) + '</strong></span>' +
            '<span class="ll-np__stat" title="Success rate">' + icoRate() +
                '<strong>' + esc(acceptance) + '</strong></span>' +
            (companies ? '<span class="ll-np__tags">' + companies + '</span>' : '')
        );
        root.find('[data-region="statement"]').html(
            '<div class="ll-np__qtext">' + (p.statement || '') + '</div>'
        );
        // CR question text often already embeds Example/Testcase blocks — avoid duplicating.
        const stmt = String(p.statement || '');
        const embedded = /example|testcase/i.test(stmt) && stmt.length > 160;
        if (embedded) {
            root.find('[data-region="examples"]').empty();
        } else {
            renderExamplesInDesc(root);
        }
        renderSampleView(root);
        renderSolution(root);
        const hidden = Number(p.hiddenCount || 0);
        root.find('[data-region="hidden-msg"]').text(
            hidden > 0
                ? (hidden + ' hidden testcase' + (hidden === 1 ? '' : 's') + ' (revealed after Submit).')
                : (s.nohidden || 'No hidden testcases.')
        );
        syncLangSelects(root);
        seedBuffers(p);
        if (opts.preserveEditor) {
            const incoming = codeForLang(state.language);
            const current = getCode(root);
            if (!shouldPreserveEditor(current, incoming)) {
                setCode(root, incoming);
            }
        } else {
            // Problem switch (sidebar / contest nav): always replace editor contents + mode.
            if (state.ace) {
                try {
                    if (state.ace.kind === 'monaco') {
                        state.ace.session.setMode(state.language);
                    } else {
                        state.ace.session.setMode(aceModeFor(state.language));
                    }
                } catch (err) { /* ignore */ }
            }
            setCode(root, codeForLang(state.language), {force: true, resetCursor: true});
        }
        renderSidebar(root);
        document.title = (p.name || 'Problem') + ' · NexPractice';
    };

    const applySplit = (root, prefs) => {
        const left = Math.min(68, Math.max(28, prefs.left));
        const bottom = Math.min(55, Math.max(18, prefs.bottom));
        root.find('[data-region="left-pane"]').css({
            flex: '0 0 ' + left + '%',
            width: left + '%',
            maxWidth: left + '%'
        });
        if (root.hasClass('ll-np--console-open')) {
            root.find('[data-region="console"]').css({
                flex: '0 0 ' + bottom + '%',
                height: bottom + '%',
                maxHeight: bottom + '%'
            });
        }
        writePrefs({left: left, bottom: bottom});
        resizeAce();
    };

    const bindResizers = (root) => {
        const prefs = readPrefs();
        applySplit(root, prefs);

        const startDrag = (kind, ev) => {
            ev.preventDefault();
            const split = root.find('[data-region="split"]')[0];
            const rect = split.getBoundingClientRect();
            document.body.classList.add('ll-ide-resizing', kind === 'col' ? 'll-ide-resizing-col' : 'll-ide-resizing-row');

            const onMove = (e) => {
                const pt = e.touches ? e.touches[0] : e;
                if (kind === 'col') {
                    prefs.left = ((pt.clientX - rect.left) / rect.width) * 100;
                } else {
                    const right = root.find('[data-region="right-pane"]')[0].getBoundingClientRect();
                    const footer = root.find('.ll-np__runbar')[0];
                    const footerH = footer ? footer.getBoundingClientRect().height : 0;
                    prefs.bottom = ((right.bottom - footerH - pt.clientY) / right.height) * 100;
                }
                applySplit(root, prefs);
            };
            const onUp = () => {
                document.body.classList.remove('ll-ide-resizing', 'll-ide-resizing-col', 'll-ide-resizing-row');
                document.removeEventListener('mousemove', onMove);
                document.removeEventListener('mouseup', onUp);
                document.removeEventListener('touchmove', onMove);
                document.removeEventListener('touchend', onUp);
                window.removeEventListener('blur', onUp);
                resizeAce();
            };
            document.addEventListener('mousemove', onMove);
            document.addEventListener('mouseup', onUp);
            document.addEventListener('touchmove', onMove, {passive: false});
            document.addEventListener('touchend', onUp);
            window.addEventListener('blur', onUp);
        };

        root.on('mousedown', '[data-action="resize-col"]', (e) => startDrag('col', e));
        root.on('mousedown', '[data-action="resize-row"]', (e) => startDrag('row', e));
        root.on('touchstart', '[data-action="resize-col"]', (e) => startDrag('col', e));
        root.on('touchstart', '[data-action="resize-row"]', (e) => startDrag('row', e));
        $(window).on('resize.llnp', () => resizeAce());
    };

    const setSidebarOpen = (root, open) => {
        root.toggleClass('ll-np--sidebar-open', open);
        root.toggleClass('ll-np--sidebar-closed', !open);
        try {
            window.localStorage.setItem(SIDEBAR_KEY, open ? '1' : '0');
        } catch (e) { /* ignore */ }
        setTimeout(resizeAce, 60);
    };

    const bind = (root, cfg) => {
        root.on('click', '[data-action="toggle-sidebar"]', () => {
            setSidebarOpen(root, !root.hasClass('ll-np--sidebar-open'));
        });

        root.on('click', '[data-left]', function() {
            const tab = $(this).data('left');
            root.find('[data-left]').removeClass('is-active');
            $(this).addClass('is-active');
            root.find('[data-region="desc"], [data-region="solution"], [data-region="subs"], [data-region="discussion"]')
                .attr('hidden', true);
            root.find('[data-region="' + tab + '"]').removeAttr('hidden');
            if (tab === 'subs') {
                loadSubs(root);
            } else {
                disposeSubsMonaco();
                if (tab === 'solution') {
                    renderSolution(root);
                } else if (tab === 'discussion') {
                    disposeEditorialMonaco();
                    loadDiscussion(root);
                } else {
                    disposeEditorialMonaco();
                }
            }
        });

        root.on('click', '[data-action="unlock-editorial"]', function(e) {
            e.preventDefault();
            const btn = $(this);
            if (btn.prop('disabled')) {
                return;
            }
            const warn = state.strings.editorialunlockconfirm ||
                'Unlock the editorial? If you have not solved this problem yet, you will not earn XP for it.';
            if (!window.confirm(warn)) {
                return;
            }
            btn.prop('disabled', true);
            Ajax.call([{
                methodname: 'local_learnlogic_unlock_editorial',
                args: {problemid: Number(state.problem && state.problem.id) || Number(state.cfg.problemId) || 0}
            }])[0].then(function(data) {
                if (!state.problem) {
                    return;
                }
                state.problem.editorialUnlocked = true;
                state.problem.editorialXpBlocked = !!(data && data.xpBlocked);
                state.problem.solutions = (data && data.solutions) || [];
                renderSolution(root);
            }).catch(function() {
                btn.prop('disabled', false);
                window.alert(state.strings.editorialunlockfail || 'Could not unlock editorial.');
            });
        });

        root.on('click', '[data-action="editorial-lang"]', function(e) {
            e.preventDefault();
            state.editorialLang = $(this).attr('data-lang') || state.editorialLang;
            renderSolution(root);
        });

        root.on('submit', '[data-region="discussion-compose"]', function(e) {
            e.preventDefault();
            const form = $(this);
            const body = String(form.find('[data-region="discussion-body"]').val() || '').trim();
            if (!body) {
                return;
            }
            const title = String(form.find('[data-region="discussion-title"]').val() || '').trim();
            const editId = parseInt(form.attr('data-edit-id'), 10) || Number(state.discussionEditId || 0);
            form.find('button[type="submit"]').prop('disabled', true);
            Ajax.call([{
                methodname: 'local_learnlogic_post_discussion',
                args: {
                    problemid: Number(state.problem && state.problem.id) || Number(state.cfg.problemId) || 0,
                    body: body,
                    title: (editId > 0 || state.discussionReplyTo < 1) ? title : '',
                    parentid: editId > 0 ? 0 : Number(state.discussionReplyTo || 0),
                    deleteid: 0,
                    voteid: 0,
                    editid: editId > 0 ? editId : 0
                }
            }])[0].then(function() {
                state.discussionReplyTo = 0;
                state.discussionEditId = 0;
                state.discussionComposeOpen = false;
                loadDiscussion(root);
            }).catch(function() {
                form.find('button[type="submit"]').prop('disabled', false);
                window.alert(state.strings.discussionerror || 'Could not post.');
            });
        });

        root.on('click', '[data-action="discussion-compose-open"]', function(e) {
            e.preventDefault();
            state.discussionComposeOpen = true;
            state.discussionReplyTo = 0;
            state.discussionEditId = 0;
            renderDiscussion(root, state.discussionPosts || []);
            root.find('[data-region="discussion-body"]').trigger('focus');
        });

        root.on('click', '[data-action="discussion-compose-cancel"]', function(e) {
            e.preventDefault();
            state.discussionComposeOpen = false;
            state.discussionReplyTo = 0;
            state.discussionEditId = 0;
            renderDiscussion(root, state.discussionPosts || []);
        });

        root.on('click', '[data-action="discussion-sort"]', function(e) {
            e.preventDefault();
            state.discussionSort = $(this).attr('data-sort') || 'hot';
            loadDiscussion(root);
        });

        root.on('click', '[data-action="discussion-vote"]', function(e) {
            e.preventDefault();
            if (!state.cfg.canAttempt) {
                return;
            }
            const id = parseInt($(this).attr('data-post-id'), 10) || 0;
            if (!id) {
                return;
            }
            const btn = $(this);
            btn.prop('disabled', true);
            Ajax.call([{
                methodname: 'local_learnlogic_post_discussion',
                args: {
                    problemid: Number(state.problem && state.problem.id) || Number(state.cfg.problemId) || 0,
                    body: '',
                    title: '',
                    parentid: 0,
                    deleteid: 0,
                    voteid: id,
                    editid: 0
                }
            }])[0].then(function(data) {
                const updated = data && data.post;
                if (updated && updated.id) {
                    state.discussionPosts = (state.discussionPosts || []).map((p) =>
                        Number(p.id) === Number(updated.id) ? Object.assign({}, p, updated) : p
                    );
                    renderDiscussion(root, state.discussionPosts, {threads: null});
                } else {
                    loadDiscussion(root);
                }
            }).catch(function() {
                btn.prop('disabled', false);
            });
        });

        root.on('click', '[data-action="discussion-toggle-replies"]', function(e) {
            e.preventDefault();
            const id = parseInt($(this).attr('data-post-id'), 10) || 0;
            state.discussionCollapsed[id] = !state.discussionCollapsed[id];
            renderDiscussion(root, state.discussionPosts || []);
        });

        root.on('click', '[data-action="discussion-edit"]', function(e) {
            e.preventDefault();
            state.discussionEditId = parseInt($(this).attr('data-post-id'), 10) || 0;
            state.discussionReplyTo = 0;
            state.discussionComposeOpen = false;
            renderDiscussion(root, state.discussionPosts || []);
            root.find('[data-region="discussion-body"]').trigger('focus');
        });

        root.on('click', '[data-action="discussion-cancel-edit"]', function(e) {
            e.preventDefault();
            state.discussionEditId = 0;
            renderDiscussion(root, state.discussionPosts || []);
        });

        root.on('click', '[data-action="discussion-reply"]', function(e) {
            e.preventDefault();
            state.discussionReplyTo = parseInt($(this).attr('data-post-id'), 10) || 0;
            state.discussionEditId = 0;
            state.discussionComposeOpen = false;
            renderDiscussion(root, state.discussionPosts || []);
            const ta = root.find('[data-region="discussion-body"]');
            if (ta.length) {
                ta.trigger('focus');
            }
        });

        root.on('click', '[data-action="discussion-cancel-reply"]', function(e) {
            e.preventDefault();
            state.discussionReplyTo = 0;
            renderDiscussion(root, state.discussionPosts || []);
        });

        root.on('click', '[data-action="discussion-delete"]', function(e) {
            e.preventDefault();
            const id = parseInt($(this).attr('data-post-id'), 10) || 0;
            if (!id) {
                return;
            }
            if (!window.confirm(state.strings.discussiondeleteconfirm || 'Delete this post?')) {
                return;
            }
            Ajax.call([{
                methodname: 'local_learnlogic_post_discussion',
                args: {
                    problemid: Number(state.problem && state.problem.id) || Number(state.cfg.problemId) || 0,
                    body: '',
                    title: '',
                    parentid: 0,
                    deleteid: id,
                    voteid: 0,
                    editid: 0
                }
            }])[0].then(function() {
                state.discussionEditId = 0;
                loadDiscussion(root);
            }).catch(function() {
                window.alert(state.strings.discussionerror || 'Could not delete post.');
            });
        });

        root.on('click', '[data-subs-filter]', function() {
            state.subsFilter = $(this).attr('data-subs-filter') || 'all';
            renderSubsList(root, state.subs || []);
        });

        root.on('click', '[data-sub-id]', function(e) {
            if ($(e.target).closest('[data-action="subs-restore"], [data-copy]').length) {
                return;
            }
            const id = parseInt($(this).attr('data-sub-id'), 10) || 0;
            const row = (state.subs || []).find((s) => Number(s.id) === id);
            if (row) {
                renderSubsDetail(root, row);
            }
        });

        root.on('keydown', '.ll-np__subs-row', function(e) {
            if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                $(this).trigger('click');
            }
        });

        root.on('click', '[data-action="subs-back"]', function(e) {
            e.preventDefault();
            renderSubsList(root, state.subs || []);
        });

        root.on('click', '[data-action="subs-restore"]', function(e) {
            e.preventDefault();
            const id = parseInt($(this).attr('data-sub-id'), 10) || 0;
            const row = (state.subs || []).find((s) => Number(s.id) === id);
            if (!row) {
                return;
            }
            if (row.language) {
                state.language = row.language;
                root.find('[data-region="language"]').val(state.language);
                root.find('[data-region="status-lang"]').text(state.language);
                if (state.ace) {
                    try {
                        if (state.ace.kind === 'monaco') {
                            state.ace.session.setMode(state.language);
                        } else {
                            state.ace.session.setMode(aceModeFor(state.language));
                        }
                    } catch (err) { /* ignore */ }
                }
            }
            setCode(root, row.code || '', {force: true, resetCursor: true});
            rememberCode(state.language, row.code || '');
            scheduleDraft(root);
            root.find('[data-left]').removeClass('is-active');
            root.find('[data-left="desc"]').addClass('is-active');
            root.find('[data-region="desc"], [data-region="solution"], [data-region="subs"], [data-region="discussion"]')
                .attr('hidden', true);
            root.find('[data-region="desc"]').removeAttr('hidden');
            setTimeout(resizeAce, 40);
        });

        root.on('click', '[data-right]', function() {
            const tab = $(this).data('right');
            root.find('[data-right]').removeClass('is-active');
            $(this).addClass('is-active');
            root.find('[data-region="samples"], [data-region="hidden"], [data-region="custom"], [data-region="results"]')
                .attr('hidden', true);
            root.find('[data-region="' + tab + '"]').removeAttr('hidden');
        });

        root.on('click', '[data-sample-idx]', function() {
            state.sampleIndex = parseInt($(this).attr('data-sample-idx'), 10) || 0;
            renderSampleView(root);
        });

        root.on('click', '[data-copy]', function(e) {
            e.preventDefault();
            if (state.cfg && state.cfg.contest && state.cfg.contest.blockClipboard) {
                return;
            }
            const text = $(this).attr('data-copy') || '';
            if (navigator.clipboard && navigator.clipboard.writeText) {
                navigator.clipboard.writeText(text).catch(() => null);
            }
        });

        root.on('input', '[data-region="sidebar-search"]', function() {
            state.listFilter.search = $(this).val() || '';
            renderSidebar(root);
        });

        root.on('click', '[data-diff]', function() {
            root.find('[data-diff]').removeClass('is-active');
            $(this).addClass('is-active');
            state.listFilter.difficulty = $(this).attr('data-diff') || '';
            renderSidebar(root);
        });

        const onLangChange = function() {
            const next = $(this).val();
            const prev = state.language;
            if (!next || next === prev) {
                return;
            }
            rememberCode(prev, getCode(root));
            saveDraft(root, prev);
            state.language = next;
            root.find('[data-region="language"]').val(state.language);
            setCode(root, codeForLang(state.language), {force: true, resetCursor: true});
            rememberCode(state.language, getCode(root));
            root.find('[data-region="status-lang"]').text(state.language);
            renderSolution(root);
            if (state.problem && state.problem.id) {
                persistLanguage(state.problem.id, state.language);
            }
            if (state.ace) {
                try {
                    if (state.ace.kind === 'monaco') {
                        state.ace.session.setMode(state.language);
                    } else {
                        state.ace.session.setMode(aceModeFor(state.language));
                    }
                } catch (e) { /* ignore */ }
            }
        };
        root.on('change', '[data-region="language"]', onLangChange);
        root.on('input', '[data-region="editor"]', () => scheduleDraft(root));

        root.on('click', '[data-action="focus-page"]', (e) => {
            e.preventDefault();
            toggleBrowserFullscreen(root);
        });
        root.on('click', '[data-action="focus-desc"]', (e) => {
            e.preventDefault();
            togglePanelFocus(root, 'desc');
        });
        root.on('click', '[data-action="focus-right"]', (e) => {
            e.preventDefault();
            togglePanelFocus(root, 'right');
        });
        root.on('click', '[data-action="focus-editor"]', (e) => {
            e.preventDefault();
            togglePanelFocus(root, 'editor');
        });
        root.on('click', '[data-action="go-list"]', function(e) {
            e.preventDefault();
            e.stopPropagation();
            goToList(root, $(this).attr('href'));
        });

        // Sidebar problem links must also leave fullscreen cleanly.
        root.on('click', 'a.ll-np__plist-item', function(e) {
            const href = $(this).attr('href');
            if (!href || href === '#') {
                return;
            }
            if (document.fullscreenElement || document.webkitFullscreenElement) {
                e.preventDefault();
                clearUiLocks(root);
                exitBrowserFullscreen().then(() => {
                    window.location.assign(href);
                });
                window.setTimeout(() => window.location.assign(href), 200);
            }
        });

        const onFsChange = () => {
            syncFullscreenButtons(root);
            setTimeout(resizeAce, 80);
        };
        document.addEventListener('fullscreenchange', onFsChange);
        document.addEventListener('webkitfullscreenchange', onFsChange);

        $(document).on('keydown.llnpfs', (e) => {
            if (e.key !== 'Escape') {
                return;
            }
            let handled = false;
            if (root.is('.ll-np--focus-desc, .ll-np--focus-right, .ll-np--focus-editor')) {
                clearPanelFocus(root);
                handled = true;
            }
            if (document.fullscreenElement || document.webkitFullscreenElement) {
                exitBrowserFullscreen();
                handled = true;
            }
            if (handled) {
                setTimeout(resizeAce, 50);
            }
        });

        const run = (mode) => {
            if (!cfg.canAttempt) {
                Notification.addNotification({message: 'No attempt permission', type: 'error'});
                return;
            }
            if (state.busy) {
                return;
            }
            state.busy = true;

            const runLabel = root.find('[data-region="run-label"]');
            const submitLabel = root.find('[data-region="submit-label"]');
            const actionBtns = root.find('[data-action="run"], [data-action="submit"]');
            const prevRun = runLabel.text();
            const prevSubmit = submitLabel.text();

            actionBtns.addClass('is-busy').attr('aria-busy', 'true');
            if (mode === 'submit') {
                submitLabel.text(state.strings.submitting || 'Submitting…');
                setPanelLoader(root, 'hidden', true);
            } else {
                runLabel.text(state.strings.running || 'Running…');
                setPanelLoader(root, 'samples', true);
            }

            const done = () => {
                state.busy = false;
                actionBtns.removeClass('is-busy').attr('aria-busy', 'false');
                runLabel.text(prevRun);
                submitLabel.text(prevSubmit);
                setPanelLoader(root, 'samples', false);
            };

            const args = {
                problemid: state.problem.id,
                language: state.language,
                code: getCode(root),
                mode: mode === 'custom' ? 'custom' : 'sample',
                stdin: root.find('[data-region="custom-stdin"]').val() || '',
                expected: root.find('[data-region="custom-expected"]').val() || ''
            };

            let method;
            let callArgs;
            // Interview embeds reuse battle shell CSS but must call NexPractice judge APIs.
            if (state.cfg.contest && state.cfg.contest.contestId) {
                if (mode === 'submit') {
                    method = 'local_nexcontest_submit_code';
                    callArgs = {
                        contestid: state.cfg.contest.contestId,
                        problemid: args.problemid,
                        language: args.language,
                        code: args.code,
                        useshield: !!state.cfg.contest.shieldArmed
                    };
                } else {
                    method = 'local_nexcontest_run_code';
                    callArgs = {
                        contestid: state.cfg.contest.contestId,
                        problemid: args.problemid,
                        language: args.language,
                        code: args.code,
                        mode: mode === 'custom' ? 'custom' : 'sample',
                        custominput: args.stdin || ''
                    };
                }
            } else if (state.cfg.battle && state.cfg.battle.battleId && !state.cfg.interview) {
                // Battle: submit decides the duel; sample/custom run stays non-deciding.
                if (mode === 'submit') {
                    method = 'local_nexbattleground_submit_code';
                    callArgs = {
                        battleid: state.cfg.battle.battleId,
                        language: args.language,
                        code: args.code
                    };
                } else if (mode === 'custom') {
                    method = 'local_learnlogic_run_code';
                    callArgs = args;
                } else {
                    method = 'local_nexbattleground_run_code';
                    callArgs = {
                        battleid: state.cfg.battle.battleId,
                        language: args.language,
                        code: args.code
                    };
                }
            } else {
                method = mode === 'submit' ? 'local_learnlogic_submit_code' : 'local_learnlogic_run_code';
                callArgs = mode === 'submit'
                    ? {problemid: args.problemid, language: args.language, code: args.code}
                    : args;
            }

            Promise.resolve(Ajax.call([{methodname: method, args: callArgs}])[0])
                .then((payload) => {
                    // Battle/contest submit returns flattened payload + judgeJson.
                    let judge = payload;
                    if (state.cfg.contest && payload && payload.judgeJson) {
                        try {
                            judge = Object.assign({}, JSON.parse(payload.judgeJson), {
                                statusLabel: payload.statusLabel,
                                allPassed: payload.allPassed,
                                passed: payload.passed,
                                total: payload.total,
                                message: payload.message,
                                penaltyWaived: payload.penaltyWaived
                            });
                        } catch (e) {
                            judge = payload;
                        }
                        if (mode === 'submit' && payload.useshield !== undefined) {
                            // no-op; shield armed state cleared by contest chrome
                        }
                        if (mode === 'submit' && state.cfg.contest) {
                            state.cfg.contest.shieldArmed = false;
                        }
                    } else if (state.cfg.battle && mode === 'submit' && payload && payload.judgeJson) {
                        try {
                            judge = Object.assign({}, JSON.parse(payload.judgeJson), {
                                statusLabel: payload.statusLabel,
                                allPassed: payload.allPassed,
                                passed: payload.passed,
                                total: payload.total,
                                message: payload.message,
                                xpAwarded: payload.xpAwarded
                            });
                        } catch (e) {
                            judge = payload;
                        }
                    } else if (state.cfg.battle && mode !== 'submit' && payload && payload.resultJson) {
                        try {
                            judge = JSON.parse(payload.resultJson);
                        } catch (e) {
                            judge = payload;
                        }
                    }
                    renderResults(root, judge, mode);
                    if (mode === 'submit' && !state.cfg.battle && !state.cfg.contest) {
                        // Refresh cache quietly; stay on the current console/result view.
                        if (root.find('[data-left="subs"]').hasClass('is-active')) {
                            loadSubs(root);
                        } else {
                            state.subs = null;
                        }
                        toastXp(root, payload && payload.xpAwarded);
                    }
                    if (mode === 'submit' && state.cfg.battle && typeof state.cfg.battle.onResult === 'function') {
                        state.cfg.battle.onResult(payload);
                    }
                    if (mode === 'submit' && state.cfg.contest && typeof state.cfg.contest.onResult === 'function') {
                        state.cfg.contest.onResult(payload, judge);
                    }
                    if (mode === 'submit' && state.cfg.interview && typeof state.cfg.interview.onResult === 'function') {
                        state.cfg.interview.onResult(judge || payload);
                    }
                    return null;
                })
                .catch((err) => {
                    Notification.exception(err);
                    return null;
                })
                .then(done, done);
        };

        root.off('click.llnp-run')
            .on('click.llnp-run', '[data-action="run"]', () => {
                const custom = root.find('[data-region="custom-toggle"]').is(':checked');
                run(custom ? 'custom' : 'sample');
            });
        root.off('click.llnp-submit')
            .on('click.llnp-submit', '[data-action="submit"]', () => run('submit'));

        root.on('change', '[data-region="custom-toggle"]', function() {
            const on = !!this.checked;
            root.find('[data-region="custom-panel"]').attr('hidden', !on);
            root.toggleClass('ll-np--custom-open', on);
            setTimeout(resizeAce, 40);
        });

        root.on('click', '[data-action="close-console"]', () => hideConsole(root));

        root.on('click', '[data-case-idx]', function() {
            const idx = String($(this).attr('data-case-idx'));
            const host = root.find('[data-region="results"]');
            host.find('[data-case-idx]').removeClass('is-on is-active');
            $(this).addClass('is-on is-active');
            host.find('[data-case-panel]').attr('hidden', true);
            host.find('[data-case-panel="' + idx + '"]').removeAttr('hidden');
            // On submit overview, scroll the detail into view.
            const detail = host.find('.ll-res__detail');
            if (detail.length) {
                detail[0].scrollIntoView({behavior: 'smooth', block: 'nearest'});
            }
        });

        root.on('click', '[data-action="reset-code"]', function(e) {
            e.preventDefault();
            e.stopPropagation();
            const starter = starterForLang(state.language);
            const msg = state.strings.resetconfirm
                || 'Reset this editor to the starter template? Your current code for this language will be replaced.';
            if (!window.confirm(msg)) {
                return;
            }
            setCode(root, starter, {force: true, resetCursor: true});
            rememberCode(state.language, starter);
            // Drop stale empty/old local buffer so reload keeps starter.
            try {
                if (state.problem && state.problem.id) {
                    window.localStorage.setItem(bufKey(state.problem.id, state.language), starter);
                }
            } catch (err) { /* ignore */ }
            scheduleDraft(root);
            if (state.ace && typeof state.ace.gotoLine === 'function') {
                try {
                    state.ace.gotoLine(1, 0, true);
                } catch (err2) { /* ignore */ }
            }
            if (state.ace && state.ace.kind === 'monaco' && state.ace._m) {
                try {
                    state.ace._m.setPosition({lineNumber: 1, column: 1});
                    state.ace._m.setScrollTop(0);
                    state.ace._m.focus();
                } catch (err3) { /* ignore */ }
            }
        });

        $(document).on('click.llnphistory', (e) => {
            if (!$(e.target).closest('.ll-np__morewrap').length) {
                root.find('[data-region="editor-settings"]').attr('hidden', true);
                root.find('[data-action="editor-more"]').attr('aria-expanded', 'false');
            }
        });

        root.on('click', '[data-action="editor-more"]', function(e) {
            e.preventDefault();
            e.stopPropagation();
            const menu = root.find('[data-region="editor-settings"]');
            const open = menu.attr('hidden') != null;
            menu.attr('hidden', open ? null : true);
            $(this).attr('aria-expanded', open ? 'true' : 'false');
        });

        root.on('click', '[data-theme-set]', function(e) {
            e.preventDefault();
            e.stopPropagation();
            state.theme = $(this).attr('data-theme-set') || 'light';
            applyTheme(root);
        });

        root.on('click', '[data-tab]', function() {
            state.editor.tab = parseInt($(this).attr('data-tab'), 10) || 4;
            persistEditor();
            applyEditorPrefs(root);
        });
        root.on('click', '[data-ac]', function() {
            state.editor.ac = $(this).attr('data-ac') === '1';
            persistEditor();
            applyEditorPrefs(root);
        });
        root.on('click', '[data-wrap]', function() {
            state.editor.wrap = $(this).attr('data-wrap') === '1';
            persistEditor();
            applyEditorPrefs(root);
        });

        bindResizers(root);
    };

    const fetchProblem = function(problemId) {
        // Contest mode: load via contest API (drafts + unlock checks).
        if (state.cfg && state.cfg.contest && state.cfg.contest.contestId) {
            return Ajax.call([{
                methodname: 'local_nexcontest_get_problem',
                args: {
                    contestid: state.cfg.contest.contestId,
                    problemid: problemId
                }
            }])[0].then(function(res) {
                let data = null;
                try {
                    data = JSON.parse(res.problemJson || 'null');
                } catch (e) {
                    data = null;
                }
                if (!data) {
                    throw new Error('Could not load contest problem ' + problemId);
                }
                // Normalize draft into drafts[] shape expected by pickLanguage/fillProblem.
                data.drafts = normalizeDrafts(data.drafts);
                const seen = {};
                data.drafts.forEach(function(d) {
                    if (d && d.language) {
                        seen[d.language] = true;
                    }
                });
                if (data.draft && data.defaultlanguage && !seen[data.defaultlanguage]) {
                    data.drafts.push({language: data.defaultlanguage, code: data.draft});
                }
                if (data.languages && data.languages.length) {
                    data.languages.forEach(function(l) {
                        if (l.draft && l.language && !seen[l.language]) {
                            data.drafts.push({
                                language: l.language,
                                code: l.draft,
                                timemodified: Number(l.timemodified) || 0
                            });
                            seen[l.language] = true;
                        }
                    });
                }
                return data;
            });
        }

        const wwwroot = (window.M && window.M.cfg && window.M.cfg.wwwroot) || '';
        const sesskey = (window.M && window.M.cfg && window.M.cfg.sesskey) || '';
        const url = (state.cfg && state.cfg.problemDataUrl)
            || (wwwroot + '/local/learnlogic/ajax/get_problem.php');
        const body = new URLSearchParams();
        body.set('id', String(problemId));
        body.set('sesskey', sesskey);
        return fetch(url, {
            method: 'POST',
            credentials: 'same-origin',
            headers: {
                'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8',
                'X-Requested-With': 'XMLHttpRequest'
            },
            body: body.toString()
        }).then((res) => res.text().then((text) => {
            let data = null;
            try {
                data = JSON.parse(text);
            } catch (e) {
                return null;
            }
            if (!data || data.error) {
                return null;
            }
            return data;
        })).catch(() => null).then((data) => {
            if (data) {
                return data;
            }
            // Fallback: Moodle WS (needs upgrade so the function is registered).
            return Ajax.call([{
                methodname: 'local_learnlogic_get_problem',
                args: {problemid: problemId}
            }])[0].catch(function() {
                return null;
            });
        }).then((data) => {
            if (data) {
                return data;
            }
            throw new Error('Could not load problem ' + problemId +
                '. Re-install NexPractice, visit Notifications to upgrade, then purge caches.');
        });
    };

    const reloadProblem = function(problemId, cfgPatch) {
        const root = $('[data-region="ll-ide"]');
        problemId = parseInt(problemId, 10) || 0;
        if (!root.length || problemId < 1) {
            return;
        }
        if (cfgPatch) {
            state.cfg = Object.assign({}, state.cfg || {}, cfgPatch);
        }
        // Keep previous problem buffer before switching.
        if (state.problem && state.problem.id && state.language) {
            rememberCode(state.language, getCode(root));
        }
        const sameProblem = state.bootedProblemId === problemId && !!state.problem;
        root.attr('data-problemid', String(problemId));
        fetchProblem(problemId).then((p) => {
            state.problem = p;
            state.bootedProblemId = problemId;
            state.language = pickLanguage(problemId, p, {preferCurrent: sameProblem});
            persistLanguage(problemId, state.language);
            fillProblem(root, p, {preserveEditor: sameProblem});
            if (!state.aceReady) {
                initEditor(root, state.cfg || {});
            } else {
                resizeAce();
            }
            applyTheme(root);
            if (typeof state.cfg.onReady === 'function') {
                state.cfg.onReady();
            }
            setTimeout(resizeAce, 100);
            return null;
        }).catch(Notification.exception);
    };

    const init = function(cfg) {
        cfg = cfg || {};
        state.cfg = cfg;
        state.strings = cfg.strings || {};
        try {
            const stored = window.localStorage.getItem(THEME_KEY)
                || window.localStorage.getItem(THEME_KEY_LEGACY);
            if (stored === 'dark' || stored === 'light' || stored === 'contrast') {
                state.theme = stored;
            } else {
                state.theme = 'light';
            }
        } catch (e) {
            state.theme = 'light';
        }

        const root = $('[data-region="ll-ide"]');
        if (!root.length) {
            return;
        }
        document.body.classList.add('has-ll-ide');
        if (cfg.battle || cfg.interview || cfg.contest) {
            root.addClass('ll-np--battle');
            document.body.classList.add('ll-np-battle');
        }
        if (cfg.contest) {
            root.addClass('ll-np--contest');
            document.body.classList.add('ll-np-contest');
        }
        if (cfg.interview) {
            root.addClass('ll-np--interview');
            document.body.classList.add('ll-np-interview');
        }

        // Apply saved editor theme (code surface only — page chrome stays light).
        state.editor = readEditor();
        applyTheme(root);
        applyEditorPrefs(root);
        syncFullscreenButtons(root);

        // Theme pills must work even while problem data is still loading.
        root.off('click.lltheme').on('click.lltheme', '[data-theme-set]', function(e) {
            e.preventDefault();
            e.stopPropagation();
            state.theme = $(this).attr('data-theme-set') || 'light';
            applyTheme(root);
        });

        // Sidebar closed by default; only open if user previously opened it.
        // Battle / interview / contest mode: never show the practice problem list sidebar.
        let sidebarOpen = false;
        if (!cfg.battle && !cfg.interview && !cfg.contest) {
            try {
                sidebarOpen = window.localStorage.getItem(SIDEBAR_KEY) === '1';
            } catch (e) { /* ignore */ }
        }
        setSidebarOpen(root, sidebarOpen);

        const problemId = parseInt(cfg.problemId || root.data('problemid'), 10) || 0;
        if (problemId < 1) {
            root.find('[data-region="problem-title"]').text('Problem unavailable');
            root.find('[data-region="statement"]').html(
                '<p class="ll-np__empty">No problem is loaded. Pick a ready problem from NexPractice, ' +
                'or ask your teacher to publish one.</p>'
            );
            return;
        }
        if (state.bootInFlight && state.bootedProblemId === problemId) {
            return;
        }
        if (state.bootedProblemId === problemId && state.problem && state.aceReady) {
            state.cfg = Object.assign({}, state.cfg || {}, cfg);
            if (typeof cfg.onReady === 'function') {
                cfg.onReady();
            }
            return;
        }
        state.bootInFlight = true;
        state.bootedProblemId = problemId;
        const boot = () => {
            fetchProblem(problemId).then((p) => {
                state.problem = p;
                state.language = pickLanguage(problemId, p);
                persistLanguage(problemId, state.language);
                fillProblem(root, p);
                bind(root, cfg);
                initEditor(root, cfg);
                applyTheme(root);
                state.bootInFlight = false;
                if (typeof cfg.onReady === 'function') {
                    cfg.onReady();
                }
                setTimeout(resizeAce, 100);
                return null;
            }).catch((err) => {
                state.bootInFlight = false;
                if (!state.aceReady) {
                    state.bootedProblemId = 0;
                }
                Notification.exception(err);
            });
        };
        boot();
    };

    return {init, reloadProblem};
});
