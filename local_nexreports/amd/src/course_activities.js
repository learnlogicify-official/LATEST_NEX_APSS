/**
 * NexReports Course Activities Summary.
 *
 * @module     local_nexreports/course_activities
 * @copyright  2026 Nex Academy
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
define(['core/ajax', 'local_nexreports/table_export'], function(Ajax, TableExport) {

    const esc = function(s) {
        return String(s == null ? '' : s)
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;');
    };

    const formatDuration = function(seconds) {
        let secs = Math.max(0, Math.floor(Number(seconds) || 0));
        const h = Math.floor(secs / 3600);
        const m = Math.floor((secs % 3600) / 60);
        const s = secs % 60;
        const pad = function(n) {
            return n < 10 ? '0' + n : String(n);
        };
        return pad(h) + ':' + pad(m) + ':' + pad(s);
    };

    const label = function(root, key, fallback) {
        return root.getAttribute('data-label-' + key) || fallback;
    };

    const clampPct = function(value) {
        const n = Number(value);
        if (Number.isNaN(n)) {
            return 0;
        }
        return Math.max(0, Math.min(100, Math.round(n * 10) / 10));
    };

    const columns = function(root) {
        return [
            {key: 'rank', label: '#', type: 'num', sortKey: 'rank'},
            {key: 'name', label: label(root, 'activity', 'Activity'), type: 'str', sortKey: 'name', link: true},
            {key: 'type', label: label(root, 'type', 'Type'), type: 'str', sortKey: 'type'},
            {key: 'status', label: label(root, 'status', 'Status'), type: 'str', sortKey: 'status'},
            {key: 'learnerscompleted', label: label(root, 'completed', 'Completed'), type: 'num', sortKey: 'learnerscompleted'},
            {
                key: 'learnersnotcompleted',
                label: label(root, 'notcompleted', 'Not completed'),
                type: 'num',
                sortKey: 'learnersnotcompleted',
                notCompleted: true,
            },
            {
                key: 'completionrate',
                label: label(root, 'completionrate', 'Completion %'),
                type: 'num',
                sortKey: 'completionrate',
                donut: true,
            },
            {key: 'totalgrade', label: label(root, 'totalgrade', 'Total grade'), type: 'num', sortKey: 'totalgrade'},
            {key: 'averagegrade', label: label(root, 'avggrade', 'Avg grade'), type: 'num', sortKey: 'averagegrade'},
            {key: 'totalvisits', label: label(root, 'visits', 'Visits'), type: 'num', sortKey: 'totalvisits'},
            {key: 'totaltimespent', label: label(root, 'timespent', 'Time spent'), type: 'num', sortKey: 'totaltimespent', duration: true},
        ];
    };

    const sortValue = function(row, col) {
        if (col.type === 'num') {
            let raw = row[col.sortKey];
            if (col.duration && (raw == null || raw === '')) {
                raw = (Number(row.totaltimespentminutes) || 0) * 60;
            }
            const n = Number(raw);
            if (raw == null || raw === '' || Number.isNaN(n)) {
                return null;
            }
            return n;
        }
        return String(row[col.sortKey] == null ? '' : row[col.sortKey]).toLowerCase();
    };

    const sortRows = function(rows, cols, sortKey, sortDir) {
        const col = cols.find(function(c) {
            return c.key === sortKey;
        });
        if (!col) {
            return rows.slice();
        }
        const dir = sortDir === 'desc' ? -1 : 1;
        return rows.slice().sort(function(a, b) {
            const av = sortValue(a, col);
            const bv = sortValue(b, col);
            if (av === null && bv === null) {
                return 0;
            }
            if (av === null) {
                return 1;
            }
            if (bv === null) {
                return -1;
            }
            if (av < bv) {
                return -1 * dir;
            }
            if (av > bv) {
                return 1 * dir;
            }
            return 0;
        });
    };

    const fillCourseOnce = function(select, options, selected, placeholder) {
        if (!select) {
            return;
        }
        const ph = placeholder || 'Select a course';
        if (select.getAttribute('data-primed') === '1') {
            if (selected != null && Number(selected) > 0) {
                select.value = String(selected);
            }
            return;
        }
        select.innerHTML = '<option value="0">' + esc(ph) + '</option>' +
            (options || []).map(function(o) {
                return '<option value="' + esc(o.id) + '">' + esc(o.name) + '</option>';
            }).join('');
        const want = Number(selected) > 0 ? String(selected) : '0';
        select.value = want;
        if (select.value !== want) {
            select.value = '0';
        }
        select.setAttribute('data-primed', '1');
    };

    const fillNamedSelect = function(select, options, selected, allLabel, courseid) {
        if (!select) {
            return;
        }
        const key = String(courseid || 0);
        const keep = String(selected || '');
        select.innerHTML = '<option value="">' + esc(allLabel) + '</option>' +
            (options || []).map(function(o) {
                return '<option value="' + esc(o.id) + '">' + esc(o.name) + '</option>';
            }).join('');
        select.setAttribute('data-course', key);
        select.value = '';
        if (keep) {
            for (let i = 0; i < select.options.length; i++) {
                if (select.options[i].value === keep) {
                    select.selectedIndex = i;
                    break;
                }
            }
        }
    };

    const clearKpis = function(root) {
        const host = root.querySelector('[data-region="cas-kpis"]');
        if (host) {
            host.hidden = true;
            host.innerHTML = '';
        }
    };

    const renderKpis = function(root, summary) {
        const host = root.querySelector('[data-region="cas-kpis"]');
        if (!host) {
            return;
        }
        summary = summary || {};
        const activities = Number(summary.activities) || 0;
        if (!activities) {
            clearKpis(root);
            return;
        }
        const items = [
            {key: 'courses', label: label(root, 'kpi-activities', 'Activities'), value: String(activities)},
            {key: 'enrolled', label: label(root, 'kpi-enrolled', 'Enrolled'), value: String(Number(summary.enrolled) || 0)},
            {
                key: 'progress',
                label: label(root, 'kpi-avgcompletion', 'Avg completion'),
                value: clampPct(summary.avgcompletion) + '%',
            },
            {
                key: 'completed',
                label: label(root, 'kpi-completed', 'Completed'),
                value: String(Number(summary.learnerscompleted) || 0),
            },
            {
                key: 'inprogress',
                label: label(root, 'kpi-inprogress-acts', 'In progress'),
                value: String(Number(summary.inprogressactivities) || 0),
            },
            {
                key: 'notstarted',
                label: label(root, 'kpi-notstarted-acts', 'Not started'),
                value: String(Number(summary.notstartedactivities) || 0),
            },
            {key: 'visits', label: label(root, 'kpi-visits', 'Visits'), value: String(Number(summary.totalvisits) || 0)},
            {
                key: 'time',
                label: label(root, 'kpi-time', 'Total time spent'),
                value: formatDuration(summary.totaltimespent),
            },
        ];
        host.hidden = false;
        host.innerHTML =
            '<div class="nxr-acs-stats" role="group" aria-label="' +
            esc(label(root, 'kpi-title', 'Activity summary')) + '">' +
            items.map(function(item) {
                return '<div class="nxr-acs-hstat nxr-acs-hstat--' + esc(item.key) + '">' +
                    '<span class="nxr-acs-hstat__icon" aria-hidden="true"></span>' +
                    '<div class="nxr-acs-hstat__body">' +
                    '<strong class="nxr-acs-hstat__value">' + esc(item.value) + '</strong>' +
                    '<span class="nxr-acs-hstat__label">' + esc(item.label) + '</span>' +
                    '</div></div>';
            }).join('') +
            '</div>' +
            '<p class="nxr-acs-stats__hint">' +
            esc(label(root, 'click-hint',
                'Tip: click Completion % or Not completed to see learners who still need to finish.')) +
            '</p>';
    };

    const renderPager = function(root, page, pageSize, total) {
        const host = root.querySelector('[data-region="pager"]');
        if (!host) {
            return;
        }
        const pages = Math.max(1, Math.ceil(total / pageSize));
        page = Math.min(Math.max(1, page), pages);
        const from = total ? ((page - 1) * pageSize + 1) : 0;
        const to = Math.min(total, page * pageSize);
        host.innerHTML =
            '<div class="nxr-pager">' +
            '<span class="nxr-pager__info">Showing ' + from + ' to ' + to + ' of ' + total + ' entries</span>' +
            '<label class="nxr-pager__size">Show ' +
            '<select data-filter="pagesize">' +
            [10, 25, 50, 100].map(function(n) {
                return '<option value="' + n + '"' + (n === pageSize ? ' selected' : '') + '>' + n + '</option>';
            }).join('') +
            '</select></label>' +
            '<div class="nxr-pager__btns">' +
            '<button type="button" class="nxr-pager__btn" data-page="prev"' + (page <= 1 ? ' disabled' : '') + '>Prev</button>' +
            '<span class="nxr-pager__page">Page ' + page + ' / ' + pages + '</span>' +
            '<button type="button" class="nxr-pager__btn" data-page="next"' + (page >= pages ? ' disabled' : '') + '>Next</button>' +
            '</div></div>';
    };

    const notCompletedButton = function(root, row) {
        const n = Math.max(0, Number(row.learnersnotcompleted) || 0);
        return '<button type="button" class="nxr-acs-countbtn"' +
            ' data-action="open-not-completed"' +
            ' data-courseid="' + esc(row.courseid) + '"' +
            ' data-cmid="' + esc(row.cmid) + '"' +
            ' data-activity="' + esc(row.name) + '"' +
            ' data-count="' + esc(n) + '"' +
            (n ? '' : ' disabled') + '>' + esc(n) + '</button>';
    };

    const miniDonut = function(root, row) {
        const pct = clampPct(row.completionrate);
        const n = Math.max(0, Number(row.learnersnotcompleted) || 0);
        const done = Math.max(0, Math.min(100, pct));
        const style = 'background: conic-gradient(#16a34a 0 ' + done + '%, #e2e8f0 ' + done + '% 100%);';
        return '<button type="button" class="nxr-mini-donut"' +
            ' data-action="open-not-completed"' +
            ' data-courseid="' + esc(row.courseid) + '"' +
            ' data-cmid="' + esc(row.cmid) + '"' +
            ' data-activity="' + esc(row.name) + '"' +
            ' data-count="' + esc(n) + '"' +
            ' title="' + esc(label(root, 'notcompleted', 'Not completed') + ': ' + n) + '"' +
            ' style="' + style + '"' +
            (n ? '' : ' disabled') + '>' +
            '<span class="nxr-mini-donut__hole">' + esc(pct) + '%</span></button>';
    };

    const cellValue = function(row, col, displayRank) {
        if (col.key === 'rank') {
            return String(displayRank);
        }
        if (col.duration) {
            const secs = row.totaltimespent != null
                ? row.totaltimespent
                : ((Number(row.totaltimespentminutes) || 0) * 60);
            return formatDuration(secs);
        }
        let value = row[col.key];
        if (value == null || value === '') {
            value = '—';
        }
        return String(value);
    };

    const renderTable = function(root, rows, cols, sortKey, sortDir, pageStart) {
        const host = root.querySelector('[data-region="report-table"]');
        if (!host) {
            return;
        }
        if (!rows.length) {
            host.innerHTML = '<p class="nxr-empty">' + esc(root.getAttribute('data-label-nodata')) + '</p>';
            return;
        }
        host.innerHTML =
            '<div class="nxr-table-wrap"><table class="nxr-table"><thead><tr>' +
            cols.map(function(col) {
                let cls = '';
                if (sortKey === col.key) {
                    cls = sortDir === 'desc' ? ' is-desc' : ' is-asc';
                }
                return '<th class="nxr-th-sort' + cls + '" data-sort="' + esc(col.key) + '" scope="col">' +
                    esc(col.label) + '</th>';
            }).join('') +
            '</tr></thead><tbody>' +
            rows.map(function(r, idx) {
                const displayRank = pageStart + idx + 1;
                return '<tr>' + cols.map(function(col) {
                    if (col.donut) {
                        return '<td class="nxr-table__num nxr-table__donut">' + miniDonut(root, r) + '</td>';
                    }
                    if (col.notCompleted) {
                        return '<td class="nxr-table__num">' + notCompletedButton(root, r) + '</td>';
                    }
                    const text = cellValue(r, col, displayRank);
                    if (col.link) {
                        return '<td><a href="' + esc(r.url) + '">' + esc(text) + '</a></td>';
                    }
                    return '<td' + (col.type === 'num' ? ' class="nxr-table__num"' : '') + '>' + esc(text) + '</td>';
                }).join('') + '</tr>';
            }).join('') +
            '</tbody></table></div>';
    };

    const ensureModal = function(root) {
        let modal = root.querySelector('[data-region="cas-modal"]');
        if (modal) {
            return modal;
        }
        modal = document.createElement('div');
        modal.className = 'nxr-acs-modal';
        modal.setAttribute('data-region', 'cas-modal');
        modal.setAttribute('hidden', 'hidden');
        modal.innerHTML =
            '<div class="nxr-acs-modal__backdrop" data-action="close-cas-modal"></div>' +
            '<div class="nxr-acs-modal__panel" role="dialog" aria-modal="true" aria-labelledby="nxr-cas-modal-title">' +
            '<header class="nxr-acs-modal__head">' +
            '<div><p class="nxr-acs-modal__eyebrow is-notstarted" data-region="cas-modal-status"></p>' +
            '<h3 id="nxr-cas-modal-title" data-region="cas-modal-title"></h3>' +
            '<p class="nxr-acs-modal__sub" data-region="cas-modal-sub"></p></div>' +
            '<button type="button" class="nxr-acs-modal__close" data-action="close-cas-modal" aria-label="Close">×</button>' +
            '</header>' +
            '<div class="nxr-acs-modal__filters">' +
            '<label class="nxr-acs-modal__filter is-college" data-region="cas-modal-college-wrap">' +
            '<span>' + esc(label(root, 'college', 'College')) + '</span>' +
            '<select data-region="cas-modal-college"></select></label>' +
            '<label class="nxr-acs-modal__filter">' +
            '<span>' + esc(label(root, 'yearofpassing', 'Year of passing')) + '</span>' +
            '<select data-region="cas-modal-year"></select></label>' +
            '<label class="nxr-acs-modal__filter is-department" data-region="cas-modal-department-wrap">' +
            '<span>' + esc(label(root, 'department', 'Department')) + '</span>' +
            '<select data-region="cas-modal-department"></select></label>' +
            '</div>' +
            '<div class="nxr-acs-modal__tools">' +
            '<input type="search" class="nxr-acs-modal__search" data-region="cas-modal-search" ' +
            'placeholder="' + esc(label(root, 'search-learners', 'Search learners')) + '">' +
            '<div class="nxr-table-export" data-region="table-export">' +
            '<button type="button" class="nxr-table-export__toggle" aria-haspopup="true" aria-expanded="false"' +
            ' title="' + esc(label(root, 'export', 'Export')) + '"' +
            ' aria-label="' + esc(label(root, 'export', 'Export')) + '">' +
            '<span class="nxr-table-export__dots" aria-hidden="true"></span></button>' +
            '<ul class="nxr-table-export__menu" role="menu" hidden>' +
            '<li role="none"><a role="menuitem" data-export-format="csv" href="#">' +
            esc(label(root, 'export-csv', 'CSV')) + '</a></li>' +
            '<li role="none"><a role="menuitem" data-export-format="excel" href="#">' +
            esc(label(root, 'export-excel', 'Excel')) + '</a></li>' +
            '<li role="none"><a role="menuitem" data-export-format="pdf" href="#">' +
            esc(label(root, 'export-pdf', 'PDF')) + '</a></li>' +
            '</ul></div></div>' +
            '<div class="nxr-acs-modal__body" data-region="cas-modal-body"></div>' +
            '</div>';
        root.appendChild(modal);
        TableExport.bind(modal);
        return modal;
    };

    const closeModal = function(root) {
        const modal = root.querySelector('[data-region="cas-modal"]');
        if (modal) {
            modal.setAttribute('hidden', 'hidden');
            document.body.classList.remove('nxr-acs-modal-open');
        }
    };

    const modalFilterValues = function(modal) {
        const college = modal.querySelector('[data-region="cas-modal-college"]');
        const year = modal.querySelector('[data-region="cas-modal-year"]');
        const department = modal.querySelector('[data-region="cas-modal-department"]');
        const search = modal.querySelector('[data-region="cas-modal-search"]');
        return {
            institution: college ? (college.value || '') : '',
            year: year ? (year.value || '') : '',
            department: department ? (department.value || '') : '',
            search: search ? (search.value || '') : '',
        };
    };

    const syncModalExport = function(root, modal, meta) {
        try {
            const base = root.getAttribute('data-learners-export-url') || '';
            if (!base || !modal) {
                return;
            }
            const filters = modalFilterValues(modal);
            const url = new URL(base, window.location.origin);
            url.searchParams.set('courseid', String(meta.courseid));
            url.searchParams.set('cmid', String(meta.cmid));
            url.searchParams.set('completionstatus', 'notcompleted');
            url.searchParams.set('institution', filters.institution);
            url.searchParams.set('year', filters.year);
            url.searchParams.set('department', filters.department);
            url.searchParams.set('search', filters.search);
            TableExport.sync(modal, url);
        } catch (e) {
            // ignore
        }
    };

    const renderLearnerTable = function(root, rows) {
        if (!rows.length) {
            return '<p class="nxr-empty">' + esc(label(root, 'no-learners', 'No learners in this group.')) + '</p>';
        }
        const dash = '—';
        return '<div class="nxr-table-wrap nxr-table-wrap--acs-learners">' +
            '<table class="nxr-table nxr-table--acs-learners">' +
            '<thead><tr>' +
            '<th>' + esc(label(root, 'register-number', 'Register Number')) + '</th>' +
            '<th>' + esc(label(root, 'firstname', 'First name')) + '</th>' +
            '<th>' + esc(label(root, 'lastname', 'Last name')) + '</th>' +
            '<th>' + esc(label(root, 'email', 'Email')) + '</th>' +
            '<th>' + esc(label(root, 'college', 'College')) + '</th>' +
            '<th>' + esc(label(root, 'department', 'Department')) + '</th>' +
            '<th>' + esc(label(root, 'yearofpassing', 'Year of passing')) + '</th>' +
            '<th>' + esc(label(root, 'status', 'Status')) + '</th>' +
            '<th class="nxr-table__num">' + esc(label(root, 'timespent', 'Time spent')) + '</th>' +
            '</tr></thead><tbody>' +
            rows.map(function(r) {
                return '<tr>' +
                    '<td>' + esc(r.username || dash) + '</td>' +
                    '<td>' + esc(r.firstname || dash) + '</td>' +
                    '<td>' + esc(r.lastname || dash) + '</td>' +
                    '<td>' + esc(r.email || dash) + '</td>' +
                    '<td>' + esc(r.institution || dash) + '</td>' +
                    '<td>' + esc(r.department || dash) + '</td>' +
                    '<td>' + esc(r.yearofpassing || dash) + '</td>' +
                    '<td>' + esc(r.completedlabel || dash) + '</td>' +
                    '<td class="nxr-table__num">' + esc(formatDuration(r.timespent)) + '</td>' +
                    '</tr>';
            }).join('') +
            '</tbody></table></div>';
    };

    const paintModalLearners = function(root, modal, data) {
        const sub = modal.querySelector('[data-region="cas-modal-sub"]');
        const body = modal.querySelector('[data-region="cas-modal-body"]');
        const collegeWrap = modal.querySelector('[data-region="cas-modal-college-wrap"]');
        const deptWrap = modal.querySelector('[data-region="cas-modal-department-wrap"]');
        const rows = data.rows || [];
        if (collegeWrap) {
            collegeWrap.hidden = !(Number(data.showcollege) === 1);
        }
        if (deptWrap) {
            deptWrap.hidden = Number(data.showdepartment) === 0;
        }
        fillNamedSelect(
            modal.querySelector('[data-region="cas-modal-college"]'),
            data.colleges || [],
            data.selectedinstitution || '',
            label(root, 'all-colleges', 'All colleges')
        );
        fillNamedSelect(
            modal.querySelector('[data-region="cas-modal-year"]'),
            data.years || [],
            data.selectedyear || '',
            label(root, 'all-years', 'All years')
        );
        fillNamedSelect(
            modal.querySelector('[data-region="cas-modal-department"]'),
            data.departments || [],
            data.selecteddepartment || '',
            label(root, 'all-departments', 'All departments')
        );
        if (sub) {
            sub.textContent = rows.length + ' ' + label(root, 'learners', 'learners');
        }
        if (body) {
            body.innerHTML = renderLearnerTable(root, rows);
        }
    };

    const loadModalLearners = function(root, modal, meta, opts) {
        opts = opts || {};
        const sub = modal.querySelector('[data-region="cas-modal-sub"]');
        const body = modal.querySelector('[data-region="cas-modal-body"]');
        const filters = opts.forceFilters || modalFilterValues(modal);
        const id = (modal._casSeq = (modal._casSeq || 0) + 1);
        if (sub) {
            sub.textContent = label(root, 'loading-learners', 'Loading learners…');
        }
        if (body && !opts.keepBody) {
            body.innerHTML = '<div class="nxr-skeleton nxr-skeleton--table"></div>';
        }
        try {
            const base = root.getAttribute('data-learners-export-url') || '';
            if (base) {
                const url = new URL(base, window.location.origin);
                url.searchParams.set('courseid', String(meta.courseid));
                url.searchParams.set('cmid', String(meta.cmid));
                url.searchParams.set('completionstatus', 'notcompleted');
                url.searchParams.set('institution', filters.institution || '');
                url.searchParams.set('year', filters.year || '');
                url.searchParams.set('department', filters.department || '');
                url.searchParams.set('search', filters.search || '');
                TableExport.sync(modal, url);
            }
        } catch (ignore) {
            // ignore
        }
        Ajax.call([{
            methodname: 'local_nexreports_get_course_activity_completion',
            args: {
                courseid: parseInt(meta.courseid, 10) || 0,
                cmid: parseInt(meta.cmid, 10) || 0,
                groupid: 0,
                search: filters.search || '',
                limit: 2000,
                year: filters.year || '',
                department: filters.department || '',
                institution: filters.institution || '',
                completionstatus: 'notcompleted',
            },
        }])[0].then(function(data) {
            if (id !== modal._casSeq) {
                return null;
            }
            paintModalLearners(root, modal, data || {});
            syncModalExport(root, modal, meta);
            return null;
        }).catch(function(err) {
            if (id !== modal._casSeq) {
                return;
            }
            let detail = '';
            if (err && typeof err === 'object') {
                detail = err.message || err.error || '';
            }
            if (body) {
                body.innerHTML = '<p class="nxr-error">' +
                    esc(root.getAttribute('data-label-loaderror') || 'Could not load learners.') +
                    (detail ? '<br><span class="nxr-muted">' + esc(detail) + '</span>' : '') +
                    '</p>';
            }
        });
    };

    const openNotCompleted = function(root, meta) {
        const modal = ensureModal(root);
        const title = modal.querySelector('[data-region="cas-modal-title"]');
        const statusEl = modal.querySelector('[data-region="cas-modal-status"]');
        const search = modal.querySelector('[data-region="cas-modal-search"]');
        const page = currentFilters(root);
        modal._casMeta = meta;
        if (title) {
            title.textContent = meta.activity || '';
        }
        if (statusEl) {
            statusEl.textContent = label(root, 'notcompleted', 'Not completed');
        }
        if (search) {
            search.value = '';
        }
        ['cas-modal-college', 'cas-modal-year', 'cas-modal-department'].forEach(function(region) {
            const el = modal.querySelector('[data-region="' + region + '"]');
            if (el) {
                el.innerHTML = '<option value=""></option>';
                el.value = '';
            }
        });
        modal.removeAttribute('hidden');
        document.body.classList.add('nxr-acs-modal-open');
        loadModalLearners(root, modal, meta, {
            forceFilters: {
                institution: page.institution || '',
                year: page.year || '',
                department: page.department || '',
                search: '',
            },
        });
    };

    const currentFilters = function(root) {
        const course = root.querySelector('[data-filter="course"]');
        const college = root.querySelector('[data-filter="college"]');
        const year = root.querySelector('[data-filter="year"]');
        const department = root.querySelector('[data-filter="department"]');
        const search = root.querySelector('[data-filter="search"]');
        return {
            courseid: course ? (parseInt(course.value, 10) || 0) : 0,
            institution: college ? (college.value || '') : '',
            year: year ? (year.value || '') : '',
            department: department ? (department.value || '') : '',
            search: search ? (search.value || '') : '',
        };
    };

    const init = function(cfg) {
        cfg = cfg || {};
        const root = document.querySelector('[data-region="nxr-course-activities"]');
        if (!root) {
            return;
        }
        TableExport.bind(root);
        const cols = columns(root);
        let seq = 0;
        let coursePrimed = cfg.courseid || 0;
        let yearPrimed = cfg.year || '';
        let departmentPrimed = cfg.department || '';
        let institutionPrimed = cfg.institution || '';
        let allRows = [];
        let lastSummary = null;
        let page = 1;
        let pageSize = 25;
        let sortKey = 'name';
        let sortDir = 'asc';
        let suppressFilterChange = false;
        let modalSearchTimer = null;

        const paint = function() {
            const sorted = sortRows(allRows, cols, sortKey, sortDir);
            const total = sorted.length;
            const pages = Math.max(1, Math.ceil(total / pageSize) || 1);
            if (page > pages) {
                page = pages;
            }
            const start = (page - 1) * pageSize;
            renderTable(root, sorted.slice(start, start + pageSize), cols, sortKey, sortDir, start);
            renderPager(root, page, pageSize, total);
        };

        const showIdle = function(msg) {
            const host = root.querySelector('[data-region="report-table"]');
            const pager = root.querySelector('[data-region="pager"]');
            clearKpis(root);
            lastSummary = null;
            if (host) {
                host.innerHTML = '<p class="nxr-empty nxr-empty--idle">' + esc(
                    msg ||
                    root.getAttribute('data-label-choose') ||
                    'Choose your filters, then click Show reports.'
                ) + '</p>';
            }
            if (pager) {
                pager.innerHTML = '';
            }
            allRows = [];
        };

        const applyCascadeSelects = function(data, keepCourse) {
            suppressFilterChange = true;
            fillCourseOnce(
                root.querySelector('[data-filter="course"]'),
                data.courses,
                keepCourse != null ? keepCourse : data.selectedcourseid,
                root.getAttribute('data-label-select-course') || 'Select a course'
            );
            if (root.querySelector('[data-filter="college"]')) {
                fillNamedSelect(
                    root.querySelector('[data-filter="college"]'),
                    data.colleges || [],
                    data.selectedinstitution || '',
                    root.getAttribute('data-label-all-colleges') || 'All colleges',
                    data.selectedcourseid
                );
            }
            fillNamedSelect(
                root.querySelector('[data-filter="year"]'),
                data.years || [],
                data.selectedyear || '',
                root.getAttribute('data-label-all-years') || 'All years',
                data.selectedcourseid
            );
            fillNamedSelect(
                root.querySelector('[data-filter="department"]'),
                data.departments || [],
                data.selecteddepartment || '',
                root.getAttribute('data-label-all-departments') || 'All departments',
                data.selectedcourseid
            );
            window.setTimeout(function() {
                suppressFilterChange = false;
            }, 0);
        };

        const clearCascadeSelects = function() {
            suppressFilterChange = true;
            ['college', 'year', 'department'].forEach(function(name) {
                fillNamedSelect(
                    root.querySelector('[data-filter="' + name + '"]'),
                    [],
                    '',
                    root.getAttribute(
                        name === 'college' ? 'data-label-all-colleges'
                            : (name === 'year' ? 'data-label-all-years' : 'data-label-all-departments')
                    ) || 'All',
                    0
                );
            });
            window.setTimeout(function() {
                suppressFilterChange = false;
            }, 0);
        };

        const load = function(opts) {
            opts = opts || {};
            const id = ++seq;
            const host = root.querySelector('[data-region="report-table"]');
            const filters = currentFilters(root);
            let courseid = filters.courseid;
            let yearValue = filters.year;
            let departmentValue = filters.department;
            let institutionValue = filters.institution;

            if (opts.usePrimedFilters) {
                if (institutionPrimed) {
                    institutionValue = institutionPrimed;
                }
                if (yearPrimed) {
                    yearValue = yearPrimed;
                }
                if (departmentPrimed) {
                    departmentValue = departmentPrimed;
                }
            }

            if (opts.primeOnly) {
                courseid = 0;
            } else if (courseid <= 1) {
                clearCascadeSelects();
                if (!opts.cascadeOnly) {
                    showIdle(root.getAttribute('data-label-select-course') || 'Select a course first');
                }
                return;
            }

            if (!opts.cascadeOnly && !opts.primeOnly && host) {
                host.innerHTML = '<div class="nxr-skeleton nxr-skeleton--table"></div>';
            }

            Ajax.call([{
                methodname: 'local_nexreports_get_course_activities_summary',
                args: {
                    courseid: courseid,
                    groupid: 0,
                    search: filters.search,
                    limit: 2000,
                    year: yearValue,
                    department: departmentValue,
                    institution: institutionValue,
                    metaonly: !!(opts.primeOnly || opts.cascadeOnly),
                },
            }])[0].then(function(data) {
                if (id !== seq) {
                    return null;
                }
                const keepCourse = coursePrimed;
                const keepYear = yearPrimed;
                const keepDepartment = departmentPrimed;
                const keepInstitution = institutionPrimed;
                coursePrimed = 0;
                yearPrimed = '';
                departmentPrimed = '';
                institutionPrimed = '';

                if (opts.primeOnly) {
                    applyCascadeSelects(data, keepCourse || 0);
                    const courseSel = root.querySelector('[data-filter="course"]');
                    if (courseSel && keepCourse) {
                        courseSel.value = String(keepCourse);
                        if (courseSel.value !== String(keepCourse)) {
                            courseSel.value = '0';
                        }
                    }
                    if (keepCourse > 1) {
                        if (keepInstitution) {
                            institutionPrimed = keepInstitution;
                        }
                        if (keepYear) {
                            yearPrimed = keepYear;
                        }
                        if (keepDepartment) {
                            departmentPrimed = keepDepartment;
                        }
                        load({cascadeOnly: true, usePrimedFilters: true});
                        return null;
                    }
                    showIdle();
                    return null;
                }

                applyCascadeSelects(data, data.selectedcourseid);

                if (opts.cascadeOnly) {
                    if (!allRows || !allRows.length) {
                        showIdle();
                    }
                    return null;
                }

                allRows = data.rows || [];
                lastSummary = data.summary || null;
                renderKpis(root, lastSummary);
                if (!opts.keepPage) {
                    page = 1;
                }
                paint();
                try {
                    const url = new URL(root.getAttribute('data-export-url'), window.location.origin);
                    url.searchParams.set('courseid', String(data.selectedcourseid || 0));
                    url.searchParams.set('institution', data.selectedinstitution || '');
                    url.searchParams.set('year', data.selectedyear || '');
                    url.searchParams.set('department', data.selecteddepartment || '');
                    url.searchParams.set('search', data.search || '');
                    TableExport.sync(root, url);
                } catch (ignore) {
                    // Export sync must not fail the report.
                }
                return null;
            }).catch(function(err) {
                if (id !== seq) {
                    return;
                }
                if (opts.cascadeOnly || opts.primeOnly) {
                    if (!allRows || !allRows.length) {
                        showIdle();
                    }
                    return;
                }
                clearKpis(root);
                if (host) {
                    let detail = '';
                    if (err && typeof err === 'object') {
                        detail = err.message || err.error || '';
                    }
                    host.innerHTML = '<p class="nxr-error">' +
                        esc(root.getAttribute('data-label-loaderror')) +
                        (detail ? '<br><span class="nxr-muted">' + esc(detail) + '</span>' : '') +
                        '</p>';
                }
            });
        };

        const course = root.querySelector('[data-filter="course"]');
        if (course) {
            course.addEventListener('change', function() {
                if (suppressFilterChange) {
                    return;
                }
                const c = root.querySelector('[data-filter="college"]');
                const y = root.querySelector('[data-filter="year"]');
                const d = root.querySelector('[data-filter="department"]');
                if (c) {
                    c.value = '';
                }
                if (y) {
                    y.value = '';
                }
                if (d) {
                    d.value = '';
                }
                allRows = [];
                showIdle();
                if ((parseInt(course.value, 10) || 0) > 1) {
                    load({cascadeOnly: true});
                } else {
                    clearCascadeSelects();
                }
            });
        }
        const college = root.querySelector('[data-filter="college"]');
        if (college) {
            college.addEventListener('change', function() {
                if (suppressFilterChange) {
                    return;
                }
                const y = root.querySelector('[data-filter="year"]');
                const d = root.querySelector('[data-filter="department"]');
                if (y) {
                    y.value = '';
                }
                if (d) {
                    d.value = '';
                }
                if ((parseInt((root.querySelector('[data-filter="course"]') || {}).value, 10) || 0) > 1) {
                    load({cascadeOnly: true});
                }
            });
        }
        const year = root.querySelector('[data-filter="year"]');
        if (year) {
            year.addEventListener('change', function() {
                if (suppressFilterChange) {
                    return;
                }
                const d = root.querySelector('[data-filter="department"]');
                if (d) {
                    d.value = '';
                }
                if ((parseInt((root.querySelector('[data-filter="course"]') || {}).value, 10) || 0) > 1) {
                    load({cascadeOnly: true});
                }
            });
        }

        root.addEventListener('click', function(e) {
            const showBtn = e.target.closest('[data-action="show-reports"]');
            if (showBtn) {
                e.preventDefault();
                load();
                return;
            }
            const openBtn = e.target.closest('[data-action="open-not-completed"]');
            if (openBtn && root.contains(openBtn) && !openBtn.disabled) {
                e.preventDefault();
                openNotCompleted(root, {
                    courseid: openBtn.getAttribute('data-courseid'),
                    cmid: openBtn.getAttribute('data-cmid'),
                    activity: openBtn.getAttribute('data-activity'),
                });
                return;
            }
            const closeBtn = e.target.closest('[data-action="close-cas-modal"]');
            if (closeBtn && root.contains(closeBtn)) {
                e.preventDefault();
                closeModal(root);
                return;
            }
            const th = e.target.closest('th[data-sort]');
            if (th && root.contains(th)) {
                const key = th.getAttribute('data-sort');
                if (key === sortKey) {
                    sortDir = sortDir === 'asc' ? 'desc' : 'asc';
                } else {
                    sortKey = key;
                    sortDir = key === 'learnerscompleted' || key === 'learnersnotcompleted' ||
                        key === 'completionrate' || key === 'totalgrade' || key === 'averagegrade' ||
                        key === 'totalvisits' || key === 'totaltimespent'
                        ? 'desc' : 'asc';
                }
                page = 1;
                paint();
                return;
            }
            const btn = e.target.closest('[data-page]');
            if (!btn || btn.disabled) {
                return;
            }
            if (btn.getAttribute('data-page') === 'prev') {
                page = Math.max(1, page - 1);
            } else if (btn.getAttribute('data-page') === 'next') {
                page = page + 1;
            }
            paint();
        });

        root.addEventListener('change', function(e) {
            if (e.target && e.target.matches('[data-filter="pagesize"]')) {
                pageSize = parseInt(e.target.value, 10) || 25;
                page = 1;
                paint();
                return;
            }
            const modal = root.querySelector('[data-region="cas-modal"]');
            if (!modal || modal.hasAttribute('hidden') || !modal._casMeta) {
                return;
            }
            if (e.target && (
                e.target.matches('[data-region="cas-modal-college"]') ||
                e.target.matches('[data-region="cas-modal-year"]') ||
                e.target.matches('[data-region="cas-modal-department"]')
            )) {
                if (e.target.matches('[data-region="cas-modal-college"]')) {
                    const y = modal.querySelector('[data-region="cas-modal-year"]');
                    const d = modal.querySelector('[data-region="cas-modal-department"]');
                    if (y) {
                        y.value = '';
                    }
                    if (d) {
                        d.value = '';
                    }
                } else if (e.target.matches('[data-region="cas-modal-year"]')) {
                    const d = modal.querySelector('[data-region="cas-modal-department"]');
                    if (d) {
                        d.value = '';
                    }
                }
                loadModalLearners(root, modal, modal._casMeta);
            }
        });

        root.addEventListener('input', function(e) {
            const modal = root.querySelector('[data-region="cas-modal"]');
            if (!modal || modal.hasAttribute('hidden') || !modal._casMeta) {
                return;
            }
            if (e.target && e.target.matches('[data-region="cas-modal-search"]')) {
                window.clearTimeout(modalSearchTimer);
                modalSearchTimer = window.setTimeout(function() {
                    loadModalLearners(root, modal, modal._casMeta, {keepBody: true});
                }, 280);
            }
        });

        document.addEventListener('keydown', function(e) {
            if (e.key === 'Escape') {
                closeModal(root);
            }
        });

        load({primeOnly: true});
    };

    return {init: init};
});
