/**
 * Monaco PHP highlighter for snippets without <?php.
 *
 * Built-in monaco "php" starts in HTML mode and only tokenizes after <?php.
 * NexPractice / CodeRunner PHP answers are usually bare PHP, so map to this.
 *
 * @module     local_learnlogic/monaco_php_snippet
 * @copyright  2026 Nex Academy
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
define([], function() {

    const LANG_ID = 'php-snippet';

    /**
     * @param {object} monaco
     * @return {string} language id to use for PHP
     */
    const ensure = (monaco) => {
        if (!monaco || !monaco.languages) {
            return 'php';
        }
        const exists = (monaco.languages.getLanguages() || []).some((l) => l && l.id === LANG_ID);
        if (exists) {
            return LANG_ID;
        }

        monaco.languages.register({id: LANG_ID, extensions: ['.php'], aliases: ['PHP Snippet']});
        monaco.languages.setLanguageConfiguration(LANG_ID, {
            wordPattern: /(-?\d*\.\d\w*)|([^\`\~\!\@\#\%\^\&\*\(\)\-\=\+\[\{\]\}\\\|\;\:\'\"\,\.\<\>\/\?\s]+)/g,
            comments: {
                lineComment: '//',
                blockComment: ['/*', '*/']
            },
            brackets: [
                ['{', '}'],
                ['[', ']'],
                ['(', ')']
            ],
            autoClosingPairs: [
                {open: '{', close: '}', notIn: ['string']},
                {open: '[', close: ']', notIn: ['string']},
                {open: '(', close: ')', notIn: ['string']},
                {open: '"', close: '"', notIn: ['string']},
                {open: "'", close: "'", notIn: ['string', 'comment']}
            ],
            surroundingPairs: [
                {open: '{', close: '}'},
                {open: '[', close: ']'},
                {open: '(', close: ')'},
                {open: '"', close: '"'},
                {open: "'", close: "'"}
            ]
        });

        // Monarch tokenizer starting in PHP (not HTML) — adapted from monaco-editor php.ts.
        monaco.languages.setMonarchTokensProvider(LANG_ID, {
            defaultToken: '',
            tokenPostfix: '',
            tokenizer: {
                root: [
                    {include: 'phpRoot'}
                ],
                phpRoot: [
                    [
                        /[a-zA-Z_]\w*/,
                        {
                            cases: {
                                '@phpKeywords': {token: 'keyword.php'},
                                '@phpCompileTimeConstants': {token: 'constant.php'},
                                '@default': 'identifier.php'
                            }
                        }
                    ],
                    [
                        /[$a-zA-Z_]\w*/,
                        {
                            cases: {
                                '@phpPreDefinedVariables': {token: 'variable.predefined.php'},
                                '@default': 'variable.php'
                            }
                        }
                    ],
                    [/[{}]/, 'delimiter.bracket.php'],
                    [/[\[\]]/, 'delimiter.array.php'],
                    [/[()]/, 'delimiter.parenthesis.php'],
                    [/[ \t\r\n]+/],
                    [/(#|\/\/)$/, 'comment.php'],
                    [/(#|\/\/)/, 'comment.php', '@phpLineComment'],
                    [/\/\*/, 'comment.php', '@phpComment'],
                    [/"/, 'string.php', '@phpDoubleQuoteString'],
                    [/'/, 'string.php', '@phpSingleQuoteString'],
                    [/[\+\-\*\%\&\|\^\~\!\=\<\>\/\?\;\:\.\,\@]/, 'delimiter.php'],
                    [/\d*\d+[eE]([\-+]?\d+)?/, 'number.float.php'],
                    [/\d*\.\d+([eE]([\-+]?\d+)?)?/, 'number.float.php'],
                    [/0[xX][0-9a-fA-F']*[0-9a-fA-F]/, 'number.hex.php'],
                    [/0[0-7']*[0-7]/, 'number.octal.php'],
                    [/0[bB][0-1']*[0-1]/, 'number.binary.php'],
                    [/\d[\d']*/, 'number.php'],
                    [/\d/, 'number.php']
                ],
                phpComment: [
                    [/\*\//, 'comment.php', '@pop'],
                    [/[^*]+/, 'comment.php'],
                    [/./, 'comment.php']
                ],
                phpLineComment: [
                    [/.$/, 'comment.php', '@pop'],
                    [/[^?]+$/, 'comment.php', '@pop'],
                    [/[^?]+/, 'comment.php'],
                    [/./, 'comment.php']
                ],
                phpDoubleQuoteString: [
                    [/[^\\"]+/, 'string.php'],
                    [/@escapes/, 'string.escape.php'],
                    [/\\./, 'string.escape.invalid.php'],
                    [/"/, 'string.php', '@pop']
                ],
                phpSingleQuoteString: [
                    [/[^\\']+/, 'string.php'],
                    [/@escapes/, 'string.escape.php'],
                    [/\\./, 'string.escape.invalid.php'],
                    [/'/, 'string.php', '@pop']
                ]
            },
            phpKeywords: [
                'abstract', 'and', 'array', 'as', 'break', 'callable', 'case', 'catch', 'cfunction',
                'class', 'clone', 'const', 'continue', 'declare', 'default', 'do', 'else', 'elseif',
                'enddeclare', 'endfor', 'endforeach', 'endif', 'endswitch', 'endwhile', 'extends',
                'false', 'final', 'finally', 'fn', 'for', 'foreach', 'function', 'global', 'goto',
                'if', 'implements', 'interface', 'instanceof', 'insteadof', 'match', 'namespace',
                'new', 'null', 'object', 'old_function', 'or', 'private', 'protected', 'public',
                'readonly', 'resource', 'static', 'switch', 'throw', 'trait', 'try', 'true', 'use',
                'var', 'while', 'xor', 'yield', 'die', 'echo', 'empty', 'exit', 'eval', 'include',
                'include_once', 'isset', 'list', 'require', 'require_once', 'return', 'print',
                'unset', '__construct', '__destruct'
            ],
            phpCompileTimeConstants: [
                '__CLASS__', '__DIR__', '__FILE__', '__LINE__', '__NAMESPACE__',
                '__METHOD__', '__FUNCTION__', '__TRAIT__'
            ],
            phpPreDefinedVariables: [
                '$GLOBALS', '$_SERVER', '$_GET', '$_POST', '$_FILES', '$_REQUEST', '$_SESSION',
                '$_ENV', '$_COOKIE', '$php_errormsg', '$HTTP_RAW_POST_DATA',
                '$http_response_header', '$argc', '$argv'
            ],
            escapes: /\\(?:[abfnrtv\\"']|x[0-9A-Fa-f]{1,4}|u[0-9A-Fa-f]{4}|U[0-9A-Fa-f]{8})/
        });

        return LANG_ID;
    };

    return {
        LANG_ID: LANG_ID,
        ensure: ensure
    };
});
