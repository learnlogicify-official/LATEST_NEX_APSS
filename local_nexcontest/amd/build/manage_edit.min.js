/**
 * Contest manage edit: stage rows + practice problem picker.
 *
 * @module local_nexcontest/manage_edit
 */
define(['core/ajax', 'core/notification', 'core/str'], function(Ajax, Notification, Str) {
    let cfg = {};
    let selected = {};
    let difficulty = '';
    let categoryId = 0;
    let attachedFilter = 'notin';
    let searchTimer = null;
    let strings = {};
    let categoriesLoaded = false;

    const call = function(methodname, args) {
        return Ajax.call([{methodname: methodname, args: args || {}}])[0];
    };

    const esc = function(value) {
        return String(value == null ? '' : value)
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;');
    };

    const rootEl = function() {
        return document.querySelector('[data-region="nxc-manage-edit"]');
    };

    const syncSelectedInputs = function() {
        const box = document.querySelector('[data-region="selected-ids"]');
        if (!box) {
            return;
        }
        box.innerHTML = Object.keys(selected).map(function(id) {
            return '<input type="hidden" name="problemids[]" value="' + esc(id) + '"/>';
        }).join('');
        const count = document.querySelector('[data-region="selected-count"]');
        const clearBtn = document.querySelector('[data-action="clear-selection"]');
        const n = Object.keys(selected).length;
        if (count) {
            count.textContent = n
                ? ((strings.selectedcount || '{$a} selected').replace('{$a}', String(n)))
                : '';
        }
        if (clearBtn) {
            clearBtn.hidden = n < 1;
        }
    };

    const stageCount = function() {
        return document.querySelectorAll('[data-region="stage-list"] [data-region="stage-row"]').length;
    };

    const renumberStages = function() {
        const rows = document.querySelectorAll('[data-region="stage-list"] [data-region="stage-row"]');
        rows.forEach(function(row, i) {
            const no = row.querySelector('input[name="stageno[]"]');
            const name = row.querySelector('input[name="stagename[]"]');
            const unlock = row.querySelector('input[name="unlockcount[]"]');
            if (no) {
                no.value = String(i + 1);
            }
            if (name && !String(name.value || '').trim()) {
                name.value = 'Stage ' + (i + 1);
            }
            if (unlock && i === 0) {
                unlock.value = '0';
            }
        });
        syncAttachStageOptions();
    };

    const syncAttachStageOptions = function() {
        const sel = document.querySelector('[data-region="attach-stage"]');
        const hiddenNo = document.querySelector('[data-region="attach-stageno"]');
        if (!sel) {
            return;
        }
        const prev = sel.value;
        const rows = document.querySelectorAll('[data-region="stage-list"] [data-region="stage-row"]:not([hidden])');
        const opts = [];
        rows.forEach(function(row) {
            const no = row.querySelector('input[name="stageno[]"]');
            const name = row.querySelector('input[name="stagename[]"]');
            const idInput = row.getAttribute('data-stageid') || '0';
            const stageno = no ? no.value : '1';
            const label = stageno + '. ' + ((name && name.value) || ('Stage ' + stageno));
            opts.push({id: idInput, label: label, stageno: stageno});
        });
        if (!opts.length) {
            opts.push({id: '0', label: 'Stage 1', stageno: '1'});
        }
        sel.innerHTML = opts.map(function(o) {
            return '<option value="' + esc(o.id) + '" data-stageno="' + esc(o.stageno) + '">' +
                esc(o.label) + '</option>';
        }).join('');
        if (prev && sel.querySelector('option[value="' + prev + '"]')) {
            sel.value = prev;
        }
        const opt = sel.options[sel.selectedIndex];
        if (hiddenNo && opt) {
            hiddenNo.value = opt.getAttribute('data-stageno') || '1';
        }
    };

    const addStage = function() {
        const list = document.querySelector('[data-region="stage-list"]');
        const tpl = document.querySelector('[data-region="stage-row-template"]');
        if (!list || !tpl) {
            return;
        }
        const node = tpl.content.cloneNode(true);
        list.appendChild(node);
        renumberStages();
        toggleFormat();
    };

    const removeStage = function(row) {
        if (stageCount() <= 1) {
            return;
        }
        row.remove();
        renumberStages();
    };

    const toggleFormat = function() {
        const sel = document.querySelector('[data-action="toggle-format"]');
        const isStage = sel && sel.value === 'stage_round';
        const hintPath = document.querySelector('[data-region="stage-hint-path"]');
        const hintFlat = document.querySelector('[data-region="stage-hint-flat"]');
        const addBtn = document.querySelector('[data-region="add-stage-btn"]');
        const list = document.querySelector('[data-region="stage-list"]');
        if (hintPath) {
            hintPath.hidden = !isStage;
        }
        if (hintFlat) {
            hintFlat.hidden = !!isStage;
        }
        if (addBtn) {
            addBtn.hidden = !isStage;
        }
        if (list) {
            list.classList.toggle('is-flat', !isStage);
            const rows = list.querySelectorAll('[data-region="stage-row"]');
            rows.forEach(function(row, i) {
                if (!isStage && i > 0) {
                    row.hidden = true;
                } else {
                    row.hidden = false;
                }
                const remove = row.querySelector('[data-action="remove-stage"]');
                if (remove) {
                    remove.hidden = !isStage || rows.length <= 1;
                }
            });
        }
    };

    const fillCategoryOptions = function(categories) {
        const sel = document.querySelector('[data-region="picker-category"]');
        if (!sel || !categories || !categories.length) {
            return;
        }
        const prev = String(categoryId);
        const keep = [
            '<option value="0">' + esc(strings.filterbankany || 'Any question bank') + '</option>',
            '<option value="-1">' + esc(strings.filterbanknone || 'No linked bank / uncategorized') + '</option>'
        ];
        const opts = categories.map(function(c) {
            return '<option value="' + esc(c.id) + '">' + esc(c.name) + '</option>';
        });
        sel.innerHTML = keep.concat(opts).join('');
        if (sel.querySelector('option[value="' + prev + '"]')) {
            sel.value = prev;
        } else {
            sel.value = '0';
            categoryId = 0;
        }
        categoriesLoaded = true;
    };

    const renderResults = function(data) {
        const box = document.querySelector('[data-region="picker-results"]');
        if (!box) {
            return;
        }
        if (data && data.categories) {
            fillCategoryOptions(data.categories);
        }
        const items = (data && data.items) || [];
        if (!items.length) {
            box.innerHTML = '<p class="ll-empty">' +
                esc(strings.pickerempty || 'No matching practice problems.') + '</p>';
            return;
        }
        box.innerHTML = items.map(function(p) {
            const isAttached = !!p.attached;
            const checked = selected[p.id] ? ' checked' : '';
            const disabled = isAttached ? ' disabled' : '';
            const rowClass = 'nxc-picker-row' + (isAttached ? ' is-attached' : '');
            const diff = String(p.difficulty || '').toLowerCase().replace(/\s+/g, '');
            const bank = p.category
                ? '<span class="nxc-picker-row__bank" title="' + esc(p.category) + '">' +
                    esc((strings.pickerbank || 'Bank: {$a}').replace('{$a}', p.category)) + '</span>'
                : '<span class="nxc-picker-row__bank nxc-picker-row__bank--none">' +
                    esc(strings.filterbanknone || 'Uncategorized') + '</span>';
            const badge = isAttached
                ? '<span class="nxc-picker-row__badge">' +
                    esc(strings.alreadyattached || 'Already on contest') + '</span>'
                : '';
            return '<label class="' + rowClass + '">' +
                '<input type="checkbox" data-action="toggle-pick" data-id="' + esc(p.id) + '"' +
                checked + disabled + '/>' +
                '<span class="nxc-picker-row__main">' +
                '<span class="nxc-picker-row__name">' + esc(p.name) + '</span>' +
                bank +
                '</span>' +
                '<span class="nxc-hub-row__diff nxc-hub-row__diff--' + esc(diff) + '">' +
                esc(p.difficulty || '') + '</span>' +
                '<span class="nxc-picker-row__pts">' + esc(p.points || 0) + ' pts</span>' +
                badge +
                '<span class="nxc-picker-row__id">#' + esc(p.id) + '</span>' +
                '</label>';
        }).join('') +
            '<p class="nxc-picker__meta">' +
            esc((data.total | 0) + ' total · page ' + ((data.page | 0) + 1)) +
            '</p>';
    };

    const loadPicker = function() {
        const root = rootEl();
        const input = document.querySelector('[data-action="picker-search"]');
        const box = document.querySelector('[data-region="picker-results"]');
        if (!box) {
            return;
        }
        box.innerHTML = '<p class="ll-empty">' +
            esc(strings.pickerloading || 'Searching…') + '</p>';
        call('local_nexcontest_search_practice_problems', {
            contestid: (cfg.contestId | 0) || (root ? (root.getAttribute('data-contestid') | 0) : 0),
            search: input ? input.value : '',
            difficulty: difficulty,
            categoryid: categoryId | 0,
            attachedfilter: attachedFilter || 'notin',
            page: 0,
            perpage: 24
        }).then(renderResults).catch(Notification.exception);
    };

    const bind = function() {
        const root = rootEl();
        if (!root) {
            return;
        }
        root.addEventListener('click', function(ev) {
            const add = ev.target.closest('[data-action="add-stage"]');
            if (add) {
                ev.preventDefault();
                addStage();
                return;
            }
            const rem = ev.target.closest('[data-action="remove-stage"]');
            if (rem) {
                ev.preventDefault();
                const row = rem.closest('[data-region="stage-row"]');
                if (row) {
                    removeStage(row);
                }
                return;
            }
            const diffBtn = ev.target.closest('[data-action="picker-diff"]');
            if (diffBtn) {
                ev.preventDefault();
                difficulty = diffBtn.getAttribute('data-diff') || '';
                root.querySelectorAll('[data-action="picker-diff"]').forEach(function(b) {
                    b.classList.toggle('is-active', b === diffBtn);
                });
                loadPicker();
                return;
            }
            const clear = ev.target.closest('[data-action="clear-selection"]');
            if (clear) {
                ev.preventDefault();
                selected = {};
                syncSelectedInputs();
                loadPicker();
            }
        });
        root.addEventListener('change', function(ev) {
            if (ev.target.matches('[data-action="toggle-format"]')) {
                toggleFormat();
                return;
            }
            if (ev.target.matches('[data-region="attach-stage"]')) {
                const hiddenNo = document.querySelector('[data-region="attach-stageno"]');
                const opt = ev.target.options[ev.target.selectedIndex];
                if (hiddenNo && opt) {
                    hiddenNo.value = opt.getAttribute('data-stageno') || '1';
                }
                return;
            }
            if (ev.target.matches('[data-action="picker-category"]')) {
                categoryId = parseInt(ev.target.value, 10) || 0;
                loadPicker();
                return;
            }
            if (ev.target.matches('[data-action="picker-attached"]')) {
                attachedFilter = ev.target.value || 'notin';
                loadPicker();
                return;
            }
            if (ev.target.matches('[data-action="toggle-pick"]')) {
                const id = parseInt(ev.target.getAttribute('data-id'), 10);
                if (ev.target.disabled) {
                    return;
                }
                if (ev.target.checked) {
                    selected[id] = true;
                } else {
                    delete selected[id];
                }
                syncSelectedInputs();
            }
            if (ev.target.matches('input[name="stageno[]"], input[name="stagename[]"]')) {
                syncAttachStageOptions();
            }
        });
        const search = root.querySelector('[data-action="picker-search"]');
        if (search) {
            search.addEventListener('input', function() {
                clearTimeout(searchTimer);
                searchTimer = setTimeout(loadPicker, 280);
            });
            search.addEventListener('keydown', function(ev) {
                if (ev.key === 'Enter') {
                    ev.preventDefault();
                    clearTimeout(searchTimer);
                    loadPicker();
                }
            });
        }
    };

    return {
        init: function(config) {
            cfg = config || {};
            strings = cfg.strings || {};
            selected = {};
            categoryId = 0;
            attachedFilter = 'notin';
            categoriesLoaded = false;
            (cfg.preselected || []).forEach(function(id) {
                selected[id | 0] = true;
            });
            Str.get_strings([
                {key: 'pickerempty', component: 'local_nexcontest'},
                {key: 'pickerloading', component: 'local_nexcontest'},
                {key: 'selectedcount', component: 'local_nexcontest'},
                {key: 'alreadyattached', component: 'local_nexcontest'},
                {key: 'filterbankany', component: 'local_nexcontest'},
                {key: 'filterbanknone', component: 'local_nexcontest'},
                {key: 'pickerbank', component: 'local_nexcontest'}
            ]).then(function(arr) {
                strings.pickerempty = arr[0];
                strings.pickerloading = arr[1];
                strings.selectedcount = arr[2];
                strings.alreadyattached = arr[3];
                strings.filterbankany = arr[4];
                strings.filterbanknone = arr[5];
                strings.pickerbank = arr[6];
                syncSelectedInputs();
            }).catch(function() {
                syncSelectedInputs();
            });
            bind();
            toggleFormat();
            loadPicker();
        }
    };
});
