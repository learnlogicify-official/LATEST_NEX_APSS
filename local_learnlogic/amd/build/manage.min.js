define(['jquery', 'local_learnlogic/monaco_php_snippet'], function($, MonacoPhpSnippet) {

    const normalize = (s) => String(s || '').toLowerCase().trim();

    const rowTagTokens = (el, attr) => {
        return normalize(el.attr(attr)).split(/\s+/).filter(Boolean);
    };

    const initChipTagFilter = (root, options) => {
        const {
            rows,
            rowTagsAttr = 'data-tags',
            searchInput,
            countEl,
            formatCount,
            onApply,
        } = options;

        const selectedTags = new Set();
        const chips = root.find('[data-action="toggle-tag-filter"]');
        const clearBtn = root.find('[data-action="clear-filters"]');

        const updateChips = () => {
            chips.each(function() {
                const tag = normalize($(this).attr('data-tag'));
                $(this).toggleClass('is-active', selectedTags.has(tag));
            });
        };

        const hasActiveFilters = () => {
            if (selectedTags.size > 0) {
                return true;
            }
            return searchInput && normalize(searchInput.val()) !== '';
        };

        const apply = () => {
            const q = searchInput ? normalize(searchInput.val()) : '';
            let visible = 0;

            rows.each(function() {
                const el = $(this);
                const nameHay = normalize(el.attr('data-name'));
                const tagHay = normalize(el.attr(rowTagsAttr));
                const hay = (nameHay + ' ' + tagHay).trim();
                const textMatch = !q || hay.indexOf(q) !== -1;
                const tokens = rowTagTokens(el, rowTagsAttr);
                const tagMatch = selectedTags.size === 0 ||
                    [...selectedTags].some((tag) => tokens.includes(tag));
                const show = textMatch && tagMatch;
                el.toggle(show);
                if (show) {
                    visible++;
                }
            });

            if (countEl && countEl.length) {
                countEl.text(formatCount(visible, rows.length));
            }
            if (clearBtn.length) {
                clearBtn.prop('hidden', !hasActiveFilters());
            }
            updateChips();
            if (typeof onApply === 'function') {
                onApply();
            }
        };

        chips.on('click', function(e) {
            e.preventDefault();
            const tag = normalize($(this).attr('data-tag'));
            if (selectedTags.has(tag)) {
                selectedTags.delete(tag);
            } else {
                selectedTags.add(tag);
            }
            apply();
        });

        clearBtn.on('click', function(e) {
            e.preventDefault();
            selectedTags.clear();
            if (searchInput) {
                searchInput.val('');
            }
            apply();
        });

        if (searchInput) {
            searchInput.on('input', apply);
        }

        apply();
    };

    const pageWindow = (current, pages) => {
        if (pages <= 7) {
            return Array.from({length: pages}, (_, i) => i);
        }
        const set = new Set([0, pages - 1, current]);
        for (let i = current - 1; i <= current + 1; i++) {
            if (i >= 0 && i < pages) {
                set.add(i);
            }
        }
        return Array.from(set).sort((a, b) => a - b);
    };

    const renderPager = (pager, total, page, perpage) => {
        const pages = Math.max(1, Math.ceil((total || 0) / perpage));
        if (!pager || !pager.length) {
            return;
        }
        if (!total || pages <= 1) {
            pager.attr('hidden', true).empty();
            return;
        }
        const from = page * perpage + 1;
        const to = Math.min(total, (page + 1) * perpage);
        const nums = pageWindow(page, pages);
        let controls = '<button type="button" class="ll-pager__btn" data-page="' +
            (page - 1) + '" ' + (page <= 0 ? 'disabled' : '') + '>Prev</button>';
        let prev = null;
        nums.forEach((n) => {
            if (prev !== null && n > prev + 1) {
                controls += '<span class="ll-pager__ellipsis" aria-hidden="true">…</span>';
            }
            controls += '<button type="button" class="ll-pager__btn' +
                (n === page ? ' is-active' : '') + '" data-page="' + n + '"' +
                (n === page ? ' aria-current="page"' : '') + '>' + (n + 1) + '</button>';
            prev = n;
        });
        controls += '<button type="button" class="ll-pager__btn" data-page="' +
            (page + 1) + '" ' + (page >= pages - 1 ? 'disabled' : '') + '>Next</button>';

        pager.removeAttr('hidden').html(
            '<div class="ll-pager__meta">Showing ' + from + '–' + to + ' of ' + total + '</div>' +
            '<div class="ll-pager__controls">' + controls + '</div>'
        );
    };

    const initManageList = (root) => {
        const form = root.find('[data-region="bulk-companies-form"]');
        const rows = root.find('[data-region="manage-list"] .ll-manage-tr');
        if (!rows.length) {
            return;
        }

        const PERPAGE = 25;
        let page = 0;
        const selectedTags = new Set();
        const cbs = rows.find('.ll-manage-tr__cb');
        const checkAll = root.find('[data-action="check-all"]');
        const selEl = root.find('[data-region="bulk-selected"]');
        const companiesInput = root.find('[data-region="bulk-companies-input"]');
        const modeSelect = root.find('[data-region="bulk-companies-mode"]');
        const submitBtn = root.find('[data-action="bulk-companies-submit"]');
        const deleteBtn = root.find('[data-action="bulk-delete-submit"]');
        const exportBtn = root.find('[data-action="bulk-export-submit"]');
        const searchInput = root.find('[data-action="filter-manage"]');
        const countEl = root.find('[data-region="manage-count"]');
        const chips = root.find('[data-action="toggle-tag-filter"]');
        const clearBtn = root.find('[data-action="clear-filters"]');
        const pager = root.find('[data-region="pager"]');
        const selectedLabel = String(selEl.text() || '').replace(/^\d+\s*/, '') || 'selected';
        const confirmBulkDeleteTpl = root.attr('data-confirm-bulk-delete')
            || 'Permanently delete {$a} selected problem(s)? This cannot be undone.';

        const updateChips = () => {
            chips.each(function() {
                const tag = normalize($(this).attr('data-tag'));
                $(this).toggleClass('is-active', selectedTags.has(tag));
            });
        };

        const hasActiveFilters = () => {
            if (selectedTags.size > 0) {
                return true;
            }
            return normalize(searchInput.val()) !== '';
        };

        const updateSel = () => {
            const visible = cbs.filter(function() {
                return $(this).closest('tr').is(':visible');
            });
            const n = visible.filter(':checked').length;
            selEl.text(n + ' ' + selectedLabel);
            const companies = normalize(companiesInput.val());
            const mode = String(modeSelect.val() || 'add');
            const canSubmit = n > 0 && (mode === 'replace' || companies !== '');
            submitBtn.prop('disabled', !canSubmit);
            deleteBtn.prop('disabled', n < 1);
            exportBtn.prop('disabled', n < 1);
            if (checkAll.length) {
                checkAll.prop('checked', visible.length > 0 && n === visible.length);
                checkAll.prop('indeterminate', n > 0 && n < visible.length);
            }
        };

        const apply = (resetPage) => {
            if (resetPage) {
                page = 0;
            }
            const q = normalize(searchInput.val());
            const matches = [];

            rows.each(function() {
                const el = $(this);
                const nameHay = normalize(el.attr('data-name'));
                const tagHay = normalize(el.attr('data-tags'));
                const hay = (nameHay + ' ' + tagHay).trim();
                const textMatch = !q || hay.indexOf(q) !== -1;
                const tokens = rowTagTokens(el, 'data-tags');
                const tagMatch = selectedTags.size === 0 ||
                    [...selectedTags].some((tag) => tokens.includes(tag));
                if (textMatch && tagMatch) {
                    matches.push(el);
                }
            });

            const total = matches.length;
            const pages = Math.max(1, Math.ceil(total / PERPAGE) || 1);
            if (page > pages - 1) {
                page = Math.max(0, pages - 1);
            }
            const start = page * PERPAGE;
            const end = start + PERPAGE;

            rows.hide();
            matches.forEach((el, idx) => {
                if (idx >= start && idx < end) {
                    el.show();
                }
            });

            if (countEl.length) {
                countEl.text(total + ' / ' + rows.length);
            }
            if (clearBtn.length) {
                clearBtn.prop('hidden', !hasActiveFilters());
            }
            updateChips();
            renderPager(pager, total, page, PERPAGE);
            updateSel();
        };

        chips.on('click', function(e) {
            e.preventDefault();
            const tag = normalize($(this).attr('data-tag'));
            if (selectedTags.has(tag)) {
                selectedTags.delete(tag);
            } else {
                selectedTags.add(tag);
            }
            apply(true);
        });

        clearBtn.on('click', function(e) {
            e.preventDefault();
            selectedTags.clear();
            searchInput.val('');
            apply(true);
        });

        searchInput.on('input', function() {
            apply(true);
        });

        root.on('click', '[data-region="pager"] [data-page]', function(e) {
            e.preventDefault();
            if ($(this).is(':disabled') || $(this).hasClass('is-active')) {
                return;
            }
            const next = parseInt($(this).attr('data-page'), 10);
            if (isNaN(next) || next < 0) {
                return;
            }
            page = next;
            apply(false);
        });

        cbs.on('change', updateSel);
        companiesInput.on('input', updateSel);
        modeSelect.on('change', updateSel);

        checkAll.on('change', function() {
            const on = checkAll.prop('checked');
            rows.filter(':visible').find('.ll-manage-tr__cb').prop('checked', on);
            updateSel();
        });

        root.on('click', '[data-action="select-visible"]', function(e) {
            e.preventDefault();
            rows.filter(':visible').find('.ll-manage-tr__cb').prop('checked', true);
            updateSel();
        });

        root.on('click', '[data-action="select-none"]', function(e) {
            e.preventDefault();
            cbs.prop('checked', false);
            if (checkAll.length) {
                checkAll.prop('checked', false).prop('indeterminate', false);
            }
            updateSel();
        });

        rows.on('click', function(e) {
            if ($(e.target).is('a, input, button, label, select')) {
                return;
            }
            const cb = $(this).find('.ll-manage-tr__cb');
            if (!cb.length || !$(this).is(':visible')) {
                return;
            }
            cb.prop('checked', !cb.prop('checked')).trigger('change');
        });

        if (form.length) {
            form.on('submit', function(e) {
                const checked = cbs.filter(':checked').length;
                if (checked < 1) {
                    e.preventDefault();
                    return;
                }

                const submitter = (e.originalEvent && e.originalEvent.submitter)
                    ? e.originalEvent.submitter
                    : null;
                const isDelete = submitter
                    && ($(submitter).attr('data-action') === 'bulk-delete-submit'
                        || String($(submitter).val() || '') === 'bulkdelete');

                if (isDelete) {
                    const msg = String(confirmBulkDeleteTpl).replace('{$a}', String(checked));
                    if (!window.confirm(msg)) {
                        e.preventDefault();
                    }
                    return;
                }

                const companies = normalize(companiesInput.val());
                const mode = String(modeSelect.val() || 'add');
                if (mode === 'add' && !companies) {
                    e.preventDefault();
                    return;
                }
                if (mode === 'replace') {
                    const msg = companies
                        ? ('Replace company tags on ' + checked + ' problem(s)?')
                        : ('Clear all company tags on ' + checked + ' problem(s)?');
                    if (!window.confirm(msg)) {
                        e.preventDefault();
                    }
                }
            });
        }

        apply(true);
    };

    const initImport = (root) => {
        const form = root.find('[data-region="import-form"]');
        if (!form.length) {
            return;
        }

        const rows = form.find('.ll-import-tr');
        const cbs = form.find('.ll-import-tr__cb');
        const selEl = form.find('[data-region="import-selected"]');
        const filterInput = root.find('[data-action="filter-import"]');
        const checkAll = form.find('[data-action="check-all"]');

        const updateSel = () => {
            const visible = cbs.filter(function() {
                return $(this).closest('tr').is(':visible');
            });
            const n = visible.filter(':checked').length;
            selEl.text(n + ' selected');
            form.find('[data-action="import-submit"]').prop('disabled', n < 1);
            if (checkAll.length) {
                checkAll.prop('checked', visible.length > 0 && n === visible.length);
            }
        };

        cbs.on('change', updateSel);

        checkAll.on('change', function() {
            const on = checkAll.prop('checked');
            rows.filter(':visible').find('.ll-import-tr__cb').prop('checked', on);
            updateSel();
        });

        form.on('click', '[data-action="select-all"]', function(e) {
            e.preventDefault();
            rows.filter(':visible').find('.ll-import-tr__cb').prop('checked', true);
            updateSel();
        });
        form.on('click', '[data-action="select-new"]', function(e) {
            e.preventDefault();
            cbs.prop('checked', false);
            rows.filter(':visible').not('.is-imported').find('.ll-import-tr__cb').prop('checked', true);
            updateSel();
        });
        form.on('click', '[data-action="select-none"]', function(e) {
            e.preventDefault();
            cbs.prop('checked', false);
            if (checkAll.length) {
                checkAll.prop('checked', false);
            }
            updateSel();
        });

        rows.on('click', function(e) {
            if ($(e.target).is('a, input, button, label')) {
                return;
            }
            const cb = $(this).find('.ll-import-tr__cb');
            cb.prop('checked', !cb.prop('checked')).trigger('change');
        });

        filterInput.on('input', function() {
            const q = normalize(filterInput.val());
            rows.each(function() {
                const el = $(this);
                const hay = normalize(el.attr('data-search'));
                el.toggle(!q || hay.indexOf(q) !== -1);
            });
            updateSel();
        });

        updateSel();
    };

    const initManageTags = (root) => {
        const rows = root.find('[data-region="tags-list"] .ll-manage-tags-tr');
        if (!rows.length) {
            return;
        }

        root.on('click', '[data-action="start-rename"]', function(e) {
            e.preventDefault();
            const row = $(this).closest('tr');
            root.find('[data-region="tag-rename-form"]').attr('hidden', true);
            root.find('[data-region="tag-label"]').removeAttr('hidden');
            row.find('[data-region="tag-label"]').attr('hidden', true);
            const form = row.find('[data-region="tag-rename-form"]');
            form.removeAttr('hidden');
            form.find('input[name="tagname"]').trigger('focus').select();
        });

        root.on('click', '[data-action="cancel-rename"]', function(e) {
            e.preventDefault();
            const row = $(this).closest('tr');
            row.find('[data-region="tag-rename-form"]').attr('hidden', true);
            row.find('[data-region="tag-label"]').removeAttr('hidden');
        });

        initChipTagFilter(root, {
            rows: rows,
            searchInput: root.find('[data-action="filter-tags"]'),
            countEl: root.find('[data-region="tags-count"]'),
            formatCount: (visible, total) => visible + ' / ' + total + ' tags',
        });
    };

    const MONACO_VS = 'https://cdn.jsdelivr.net/npm/monaco-editor@0.52.2/min/vs';
    const MONACO_LANG = {
        python3: 'python',
        python: 'python',
        java: 'java',
        cpp: 'cpp',
        c: 'c',
        javascript: 'javascript',
        js: 'javascript',
        php: 'php-snippet'
    };

    let monacoLoading = null;

    const monacoLangFor = (lang) => {
        const key = String(lang || '').toLowerCase().trim();
        const mapped = MONACO_LANG[key] || key.replace(/\d+$/, '') || 'plaintext';
        if ((mapped === 'php-snippet' || key === 'php') && window.monaco) {
            return MonacoPhpSnippet.ensure(window.monaco);
        }
        return mapped;
    };

    const loadMonaco = () => {
        if (window.monaco && window.monaco.editor) {
            return Promise.resolve(window.monaco);
        }
        if (monacoLoading) {
            return monacoLoading;
        }
        monacoLoading = new Promise(function(resolve, reject) {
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
            monacoLoading = null;
            throw err;
        });
        return monacoLoading;
    };

    const fitemOf = (el) => {
        const $el = $(el);
        // Prefer the full Moodle form row. Do NOT match [data-fieldtype] first —
        // that is usually only the .felement column and leaves the label behind.
        let fitem = $el.closest('.fitem');
        if (!fitem.length) {
            fitem = $el.closest('.mb-3.row, .form-group.row, .mb-3, .form-group');
        }
        if (!fitem.length) {
            const fe = $el.closest('[data-fieldtype]');
            if (fe.length) {
                const row = fe.parent('.row, .fitem, .mb-3, .form-group');
                fitem = row.length ? row : fe;
            }
        }
        return fitem.length ? fitem : $el.parent();
    };

    const wrapCodeBlock = (title, help, fitem) => {
        const block = $('<div class="ll-codeblock"></div>');
        const head = $('<div class="ll-codeblock__head"></div>');
        head.append($('<strong class="ll-codeblock__title"></strong>').text(title || ''));
        if (help) {
            head.append($('<p class="ll-codeblock__help"></p>').text(help));
        }
        block.append(head);
        if (fitem && fitem.length) {
            // Hide Moodle's duplicate uppercase label — block title replaces it.
            fitem.find('> .col-md-3, > .fitemtitle, > .col-form-label, label.col-form-label')
                .addClass('ll-codeblock__moodle-label');
            block.append(fitem);
        }
        return block;
    };

    const appendStaticHelp = (panel, fieldName) => {
        const helpId = '#fitem_id_' + fieldName + ', #id_' + fieldName;
        let help = $(helpId);
        if (!help.length) {
            return null;
        }
        // Prefer the fitem wrapper for static help text.
        const wrap = help.closest('.fitem, .mb-3, .form-group');
        const node = wrap.length ? wrap.first() : help.first();
        panel.append(node);
        node.addClass('ll-codeblock__static-help');
        return node;
    };

    const aceModeFor = (lang) => {
        const map = {
            python3: 'ace/mode/python',
            python: 'ace/mode/python',
            java: 'ace/mode/java',
            cpp: 'ace/mode/c_cpp',
            c: 'ace/mode/c_cpp',
            javascript: 'ace/mode/javascript',
            php: 'ace/mode/php',
        };
        return map[String(lang || '').toLowerCase()] || 'ace/mode/text';
    };

    /**
     * Mount Ace on a textarea (reliable on manage edit — CodeRunner Ace is already loaded).
     */
    const mountAceOnTextarea = (ta, lang) => {
        const $ta = $(ta);
        if ($ta.data('ll-ace-ready') || $ta.data('ll-monaco-ready')) {
            return $ta.data('ll-ace-editor') || null;
        }
        if (typeof window.ace === 'undefined' || !window.ace || !window.ace.edit) {
            return null;
        }
        $ta.data('ll-ace-ready', true);

        const host = $('<div class="ll-manage-monaco-host ll-manage-ace-host" data-ll-editor-host="ace"></div>');
        $ta.addClass('ll-manage-monaco-source is-monaco is-ace').attr('hidden', 'hidden');
        $ta.after(host);

        const editor = window.ace.edit(host[0]);
        editor.setOptions({
            fontSize: '13px',
            showPrintMargin: false,
            wrap: true,
            useSoftTabs: true,
            tabSize: 4,
            minLines: 14,
            maxLines: 28,
        });
        editor.$blockScrolling = Infinity;
        try {
            editor.setTheme('ace/theme/tomorrow_night');
        } catch (e) { /* optional */ }
        try {
            editor.session.setMode(aceModeFor(lang));
        } catch (e) { /* optional */ }
        editor.session.setValue($ta.val() || '');
        editor.session.on('change', function() {
            $ta.val(editor.getValue());
        });
        const form = $ta.closest('form');
        form.on('submit.llAceField', function() {
            $ta.val(editor.getValue());
        });
        $ta.data('ll-ace-editor', editor);
        return editor;
    };

    const mountMonacoOnTextarea = (monaco, ta, lang) => {
        const $ta = $(ta);
        if ($ta.data('ll-monaco-ready')) {
            return $ta.data('ll-monaco-editor') || null;
        }

        // Replace any Ace host with Monaco.
        const aceEd = $ta.data('ll-ace-editor');
        if (aceEd && typeof aceEd.getValue === 'function') {
            $ta.val(aceEd.getValue());
            try {
                aceEd.destroy();
            } catch (e) { /* ignore */ }
        }
        $ta.next('.ll-manage-monaco-host, .ll-manage-ace-host').remove();
        $ta.removeData('ll-ace-ready').removeData('ll-ace-editor');

        $ta.data('ll-monaco-ready', true);

        MonacoPhpSnippet.ensure(monaco);

        const host = $('<div class="ll-manage-monaco-host" data-ll-editor-host="monaco"></div>');
        $ta.addClass('ll-manage-monaco-source is-monaco').attr('hidden', 'hidden');
        $ta.after(host);

        const editor = monaco.editor.create(host[0], {
            value: $ta.val() || '',
            language: monacoLangFor(lang),
            theme: 'vs-dark',
            automaticLayout: true,
            minimap: {enabled: false},
            fontSize: 13,
            lineNumbers: 'on',
            scrollBeyondLastLine: false,
            wordWrap: 'on',
            tabSize: 4,
            insertSpaces: true,
            renderLineHighlight: 'line',
            padding: {top: 8, bottom: 8}
        });

        editor.onDidChangeModelContent(function() {
            $ta.val(editor.getValue());
        });

        const form = $ta.closest('form');
        form.on('submit.llMonacoField', function() {
            $ta.val(editor.getValue());
        });

        $ta.data('ll-monaco-editor', editor);
        window.setTimeout(function() {
            editor.layout();
        }, 40);
        return editor;
    };

    const codeFieldsForLang = (lang) => {
        return $('textarea[name="preload_' + lang + '"], textarea[name="template_' + lang + '"]');
    };

    const enhanceLangFields = (langs) => {
        const attachAce = () => {
            let n = 0;
            langs.forEach(function(lang) {
                codeFieldsForLang(lang).each(function() {
                    if (mountAceOnTextarea(this, lang)) {
                        n += 1;
                    }
                });
            });
            return n;
        };

        // Ace is already on this page via local_learnlogic_load_ace — use it immediately.
        if (!attachAce()) {
            let tries = 0;
            const timer = window.setInterval(function() {
                tries += 1;
                if (attachAce() || tries >= 50) {
                    window.clearInterval(timer);
                }
            }, 100);
        }

        // Upgrade to Monaco when/if the CDN bundle loads.
        const withTimeout = Promise.race([
            loadMonaco(),
            new Promise(function(resolve, reject) {
                window.setTimeout(function() {
                    reject(new Error('monaco timeout'));
                }, 8000);
            })
        ]);
        withTimeout.then(function(monaco) {
            langs.forEach(function(lang) {
                codeFieldsForLang(lang).each(function() {
                    mountMonacoOnTextarea(monaco, this, lang);
                });
            });
        }).catch(function(err) {
            // eslint-disable-next-line no-console
            console.warn('NexPractice manage Monaco unavailable; using Ace', err);
        });
    };

    const initLangCodeTabs = () => {
        const preloadFields = $('textarea[name^="preload_"]');
        const templateFields = $('textarea[name^="template_"]');
        if (!preloadFields.length && !templateFields.length) {
            return;
        }

        const langs = [];
        const seen = {};
        preloadFields.add(templateFields).each(function() {
            const name = String($(this).attr('name') || '');
            const lang = name.replace(/^(preload_|template_)/, '');
            if (lang && !seen[lang]) {
                seen[lang] = true;
                langs.push(lang);
            }
        });
        if (!langs.length) {
            return;
        }

        let mount = $('[data-region="ll-lang-code-tabs"]');
        if (!mount.length) {
            const first = fitemOf(preloadFields.first());
            mount = $('<div class="ll-langtabs-mount" data-region="ll-lang-code-tabs"></div>');
            first.before(mount);
        }
        mount.empty().addClass('ll-langtabs');

        const labelStarter = String(mount.attr('data-label-starter') || 'Starter code (editor)');
        const labelWrapper = String(mount.attr('data-label-wrapper') || 'Predefined code (wrapper)');
        const helpStarter = String(mount.attr('data-help-starter') || '');
        const helpWrapper = String(mount.attr('data-help-wrapper') || '');

        const nav = $('<div class="ll-langtabs__nav" role="tablist" data-region="ll-lang-tabs-nav"></div>');
        const body = $('<div class="ll-langtabs__body"></div>');
        mount.append(nav).append(body);

        const panels = {};
        langs.forEach(function(lang, idx) {
            const btn = $('<button type="button" class="ll-langtabs__tab" role="tab"></button>')
                .text(lang)
                .attr('data-action', 'lang-tab')
                .attr('data-lang', lang)
                .attr('aria-selected', idx === 0 ? 'true' : 'false')
                .toggleClass('is-active', idx === 0);
            nav.append(btn);

            const panel = $('<div class="ll-langtabs__panel" role="tabpanel" data-region="ll-lang-panel"></div>')
                .attr('data-lang', lang)
                .toggleClass('is-active', idx === 0);
            if (idx !== 0) {
                panel.attr('hidden', 'hidden');
            }
            body.append(panel);
            panels[lang] = panel;

            const enabled = $('input[name="lang_enabled_' + lang + '"], input[name="lang_enabled_' + lang + '[]"]');
            if (enabled.length) {
                const enItem = fitemOf(enabled.first());
                enItem.addClass('ll-langtabs__enable');
                panel.append(enItem);
            }

            const preload = $('textarea[name="preload_' + lang + '"]');
            if (preload.length) {
                panel.append(wrapCodeBlock(labelStarter, helpStarter, fitemOf(preload.first())));
                // Move Moodle static help into the block (or hide if we already showed copy).
                const ph = appendStaticHelp(panel, 'preload_help_' + lang);
                if (ph) {
                    ph.attr('hidden', 'hidden');
                }
            }

            const template = $('textarea[name="template_' + lang + '"]');
            if (template.length) {
                panel.append(wrapCodeBlock(labelWrapper, helpWrapper, fitemOf(template.first())));
                const th = appendStaticHelp(panel, 'template_help_' + lang);
                if (th) {
                    th.attr('hidden', 'hidden');
                }
            }
        });

        // Safety: hide any orphaned labels left outside the tabs after a bad prior move.
        $('label[for^="id_preload_"], label[for^="id_template_"]').each(function() {
            const lab = $(this);
            if (!lab.closest('[data-region="ll-lang-panel"]').length &&
                    !lab.closest('.ll-langtabs').length) {
                const row = lab.closest('.fitem, .mb-3, .form-group, .row');
                (row.length ? row : lab).addClass('ll-langtabs-orphan').attr('hidden', 'hidden');
            }
        });

        const activate = (lang) => {
            nav.find('[data-action="lang-tab"]').each(function() {
                const on = String($(this).attr('data-lang')) === lang;
                $(this).toggleClass('is-active', on).attr('aria-selected', on ? 'true' : 'false');
            });
            Object.keys(panels).forEach(function(key) {
                const panel = panels[key];
                const on = key === lang;
                panel.toggleClass('is-active', on);
                if (on) {
                    panel.removeAttr('hidden');
                } else {
                    panel.attr('hidden', 'hidden');
                }
            });
            const panel = panels[lang];
            if (!panel) {
                return;
            }
            window.setTimeout(function() {
                panel.find('textarea[name^="preload_"], textarea[name^="template_"]').each(function() {
                    const $ta = $(this);
                    const monacoEd = $ta.data('ll-monaco-editor');
                    if (monacoEd && typeof monacoEd.layout === 'function') {
                        monacoEd.layout();
                    }
                    const aceEd = $ta.data('ll-ace-editor');
                    if (aceEd && typeof aceEd.resize === 'function') {
                        aceEd.resize();
                    }
                });
                panel.find('.ll-manage-monaco-host, .ll-manage-ace-host').each(function() {
                    // Force a reflow so Ace/Monaco fill the padded panel width.
                    this.style.width = '100%';
                });
            }, 40);
        };

        nav.on('click', '[data-action="lang-tab"]', function(e) {
            e.preventDefault();
            activate(String($(this).attr('data-lang') || ''));
        });

        activate(langs[0]);
        enhanceLangFields(langs);
    };

    const initCodeEditors = () => {
        if (typeof window.ace === 'undefined' || !window.ace || !window.ace.edit) {
            return;
        }
        const fields = $('textarea[name^="solution_code_"]');
        if (!fields.length) {
            return;
        }

        fields.each(function() {
            const ta = $(this);
            if (ta.data('ll-ace-ready') || ta.data('ll-monaco-ready')) {
                return;
            }
            ta.data('ll-ace-ready', true);

            const name = String(ta.attr('name') || '');
            const lang = name.replace(/^solution_code_/, '') ||
                String(ta.attr('data-ll-code-lang') || 'text');

            const host = $('<div class="ll-manage-ace-host" aria-hidden="true"></div>');
            ta.addClass('ll-manage-code-source is-ace').attr('hidden', true);
            ta.after(host);

            const editor = window.ace.edit(host[0]);
            editor.setOptions({
                fontSize: '13px',
                showPrintMargin: false,
                wrap: true,
                useSoftTabs: true,
                tabSize: 4,
                minLines: 12,
                maxLines: 28,
            });
            editor.$blockScrolling = Infinity;
            try {
                editor.setTheme('ace/theme/tomorrow_night');
            } catch (e) { /* theme optional */ }
            try {
                editor.session.setMode(aceModeFor(lang));
            } catch (e) { /* mode optional */ }
            editor.session.setValue(ta.val() || '');
            editor.session.on('change', function() {
                ta.val(editor.getValue());
            });

            const form = ta.closest('form');
            form.on('submit.llAce', function() {
                ta.val(editor.getValue());
            });
        });
    };

    const init = () => {
        const manage = $('[data-region="ll-manage"]');
        if (manage.length) {
            initManageList(manage);
        }
        const tagmanage = $('[data-region="ll-manage-tags"]');
        if (tagmanage.length) {
            initManageTags(tagmanage);
        }
        const imp = $('[data-region="ll-import"]');
        if (imp.length) {
            initImport(imp);
        }
        initLangCodeTabs();
        initCodeEditors();
        // Ace may finish loading after AMD boot — retry briefly.
        let tries = 0;
        const waitAce = window.setInterval(function() {
            tries += 1;
            if (typeof window.ace !== 'undefined' && window.ace && window.ace.edit) {
                initCodeEditors();
                // Also retry lang fields if tabs already built.
                $('textarea[name^="preload_"], textarea[name^="template_"]').each(function() {
                    const name = String($(this).attr('name') || '');
                    const lang = name.replace(/^(preload_|template_)/, '');
                    mountAceOnTextarea(this, lang);
                });
                window.clearInterval(waitAce);
            } else if (tries >= 40) {
                window.clearInterval(waitAce);
            }
        }, 100);
    };

    return {init: init};
});
