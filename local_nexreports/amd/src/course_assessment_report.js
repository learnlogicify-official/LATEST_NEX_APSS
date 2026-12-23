/**
 * NexReports Assessment report — section or question marks.
 *
 * @module     local_nexreports/course_assessment_report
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

    const label = function(root, key, fallback) {
        return root.getAttribute('data-label-' + key) || fallback;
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

    const fillNamedSelect = function(select, options, selected, allLabel) {
        if (!select) {
            return;
        }
        const keep = String(selected || '');
        select.innerHTML = '<option value="">' + esc(allLabel) + '</option>' +
            (options || []).map(function(o) {
                return '<option value="' + esc(o.id) + '">' + esc(o.name) + '</option>';
            }).join('');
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

    const fillQuizSelect = function(select, options, selected, emptyLabel) {
        if (!select) {
            return;
        }
        if (!options || !options.length) {
            select.innerHTML = '<option value="0">' + esc(emptyLabel || '—') + '</option>';
            select.value = '0';
            return;
        }
        select.innerHTML = options.map(function(o) {
            return '<option value="' + esc(o.id) + '">' + esc(o.name) + '</option>';
        }).join('');
        const want = String(selected || options[0].id);
        select.value = want;
        if (select.value !== want) {
            select.selectedIndex = 0;
        }
    };

    const baseColumns = function(root) {
        return [
            {key: 'rank', label: '#', type: 'num', sortKey: 'rank'},
            {key: 'firstname', label: label(root, 'firstname', 'First name'), type: 'str', sortKey: 'firstname', link: true},
            {key: 'lastname', label: label(root, 'lastname', 'Last name'), type: 'str', sortKey: 'lastname'},
            {key: 'username', label: label(root, 'username', 'Register Number'), type: 'str', sortKey: 'username'},
            {key: 'email', label: label(root, 'email', 'Email'), type: 'str', sortKey: 'email'},
            {key: 'institution', label: label(root, 'institution', 'Institution'), type: 'str', sortKey: 'institution'},
            {key: 'department', label: label(root, 'department', 'Department'), type: 'str', sortKey: 'department'},
            {key: 'yearofpassing', label: label(root, 'yearofpassing', 'Year of passing'), type: 'str', sortKey: 'yearofpassing'},
            {key: 'status', label: label(root, 'status', 'Status'), type: 'str', sortKey: 'status'},
            {key: 'attempttime', label: label(root, 'attempttime', 'Finished'), type: 'time', sortKey: 'attempttimestamp'},
            {key: 'grade', label: label(root, 'grade', 'Grade'), type: 'num', sortKey: 'gradenum'},
            {key: 'percent', label: label(root, 'percent', '%'), type: 'num', sortKey: 'percentnum', suffix: '%'},
        ];
    };

    const formatMark = function(n) {
        const v = Number(n);
        if (n == null || n === '' || Number.isNaN(v)) {
            return '';
        }
        if (Math.abs(v - Math.round(v)) < 1e-9) {
            return String(Math.round(v));
        }
        return String(Math.round(v * 100) / 100);
    };

    const markHeaderLabel = function(name, maxmark) {
        const max = formatMark(maxmark);
        if (!max) {
            return name || '';
        }
        return (name || '') + ' (' + max + ')';
    };

    const buildColumns = function(root, viewmode, sections, questions) {
        const cols = baseColumns(root);
        if (viewmode === 'question') {
            const sectionMax = {};
            (sections || []).forEach(function(sec) {
                sectionMax[sec.key] = sec.maxmark;
            });
            (questions || []).forEach(function(q) {
                cols.push({
                    key: 'q_' + q.key,
                    label: markHeaderLabel(q.shortname || q.name, q.maxmark),
                    type: 'num',
                    sortKey: 'q_' + q.key + '_num',
                    questionKey: q.key,
                    sectionkey: q.sectionkey,
                    sectionname: markHeaderLabel(q.sectionname, sectionMax[q.sectionkey]),
                    headerGroup: true,
                });
            });
        } else {
            (sections || []).forEach(function(sec) {
                cols.push({
                    key: 'sec_' + sec.key,
                    label: markHeaderLabel(sec.name, sec.maxmark),
                    type: 'num',
                    sortKey: 'sec_' + sec.key + '_num',
                    sectionKey: sec.key,
                });
            });
        }
        return cols;
    };

    const normalizeRow = function(row) {
        const out = Object.assign({}, row);
        (row.sections || []).forEach(function(cell) {
            out['sec_' + cell.key] = cell.earned === '' ? '—' : cell.earned;
            out['sec_' + cell.key + '_num'] = cell.earnednum;
            out['sec_' + cell.key + '_pct'] = cell.percent;
        });
        (row.questions || []).forEach(function(cell) {
            out['q_' + cell.key] = cell.earned === '' ? '—' : cell.earned;
            out['q_' + cell.key + '_num'] = cell.earnednum;
            out['q_' + cell.key + '_pct'] = cell.percent;
        });
        return out;
    };

    const sortValue = function(row, col) {
        if (col.type === 'num' || col.type === 'time') {
            const n = Number(row[col.sortKey]);
            if (row[col.sortKey] == null || row[col.sortKey] === '' || Number.isNaN(n) || n < 0) {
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

    const cellHtml = function(row, col, index) {
        if (col.key === 'rank') {
            return String(index + 1);
        }
        if (col.link && row.url) {
            return '<a href="' + esc(row.url) + '">' + esc(row[col.key] || '') + '</a>';
        }
        if (col.key === 'percent') {
            return row.percentnum >= 0 ? esc(row.percent) + '%' : '—';
        }
        if (col.key === 'grade') {
            return row.gradenum >= 0 ? esc(row.grade) : '—';
        }
        if (col.sectionKey) {
            return esc(row['sec_' + col.sectionKey] || '—');
        }
        if (col.questionKey) {
            return esc(row['q_' + col.questionKey] || '—');
        }
        const v = row[col.key];
        return v == null || v === '' ? '—' : esc(v);
    };

    const renderTable = function(root, rows, cols, sortKey, sortDir, offset, viewmode) {
        const host = root.querySelector('[data-region="report-table"]');
        if (!host) {
            return;
        }
        if (!rows.length) {
            host.innerHTML = '<p class="nxr-muted">' + esc(label(root, 'nodata', 'No data')) + '</p>';
            return;
        }

        const base = cols.filter(function(c) {
            return !c.headerGroup;
        });
        const markCols = cols.filter(function(c) {
            return !!c.headerGroup;
        });

        let html = '<div class="nxr-table-wrap"><table class="nxr-table nxr-table--assessment"><thead>';

        if (viewmode === 'question' && markCols.length) {
            const groups = [];
            markCols.forEach(function(col) {
                const last = groups[groups.length - 1];
                if (last && last.key === col.sectionkey) {
                    last.span += 1;
                } else {
                    groups.push({key: col.sectionkey, name: col.sectionname || '', span: 1});
                }
            });
            html += '<tr>';
            base.forEach(function(col) {
                html += '<th rowspan="2" data-sort="' + esc(col.key) + '" class="' +
                    (col.key === sortKey ? (' is-' + sortDir) : '') + '">' + esc(col.label) + '</th>';
            });
            groups.forEach(function(g) {
                html += '<th colspan="' + g.span + '" class="nxr-th-section">' + esc(g.name) + '</th>';
            });
            html += '</tr><tr>';
            markCols.forEach(function(col) {
                const active = col.key === sortKey ? (' is-' + sortDir) : '';
                html += '<th data-sort="' + esc(col.key) + '" class="nxr-th-question' + active + '">' +
                    esc(col.label) + '</th>';
            });
            html += '</tr>';
        } else {
            html += '<tr>';
            cols.forEach(function(col) {
                const active = col.key === sortKey ? (' is-' + sortDir) : '';
                html += '<th data-sort="' + esc(col.key) + '" class="' + active + '">' + esc(col.label) + '</th>';
            });
            html += '</tr>';
        }

        html += '</thead><tbody>';
        rows.forEach(function(row, i) {
            html += '<tr>';
            cols.forEach(function(col) {
                html += '<td>' + cellHtml(row, col, offset + i) + '</td>';
            });
            html += '</tr>';
        });
        html += '</tbody></table></div>';
        host.innerHTML = html;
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
                '<span class="nxr-pager__meta">' + esc(from + '–' + to + ' / ' + total) + '</span>' +
                '<button type="button" data-page="' + (page - 1) + '"' + (page <= 1 ? ' disabled' : '') + '>Prev</button>' +
                '<button type="button" data-page="' + (page + 1) + '"' + (page >= pages ? ' disabled' : '') + '>Next</button>' +
            '</div>';
    };

    const renderKpis = function(root, kpis) {
        const host = root.querySelector('[data-region="kpis"]');
        if (!host) {
            return;
        }
        if (!kpis || !kpis.length) {
            host.innerHTML = '';
            return;
        }
        host.innerHTML = kpis.map(function(k) {
            return '<div class="nxr-kpi">' +
                '<div class="nxr-kpi__value">' + esc(k.value) + '</div>' +
                '<div class="nxr-kpi__label">' + esc(k.label) + '</div>' +
                '</div>';
        }).join('');
    };

    const renderAvgs = function(root, viewmode, sectionavgs, questionavgs) {
        const host = root.querySelector('[data-region="section-avgs"]');
        if (!host) {
            return;
        }
        if (viewmode === 'question') {
            if (!questionavgs || !questionavgs.length) {
                host.innerHTML = '';
                return;
            }
            host.innerHTML =
                '<div class="nxr-section-avgs__title">' +
                    esc(label(root, 'question-avgs', 'Question averages')) +
                '</div>' +
                '<div class="nxr-section-avgs__grid">' +
                questionavgs.map(function(s) {
                    const pct = s.avgpercent >= 0 ? (s.avgpercent + '%') : '—';
                    return '<div class="nxr-section-avg">' +
                        '<div class="nxr-section-avg__name">' + esc(s.sectionname) + ' · ' + esc(s.name) + '</div>' +
                        '<div class="nxr-section-avg__marks">' + esc(s.avgmark) + ' / ' + esc(s.maxmark) + '</div>' +
                        '<div class="nxr-section-avg__meta">' + esc(pct) + '</div>' +
                        '</div>';
                }).join('') +
                '</div>';
            return;
        }
        if (!sectionavgs || !sectionavgs.length) {
            host.innerHTML = '';
            return;
        }
        host.innerHTML =
            '<div class="nxr-section-avgs__title">' +
                esc(label(root, 'section-avgs', 'Section averages')) +
            '</div>' +
            '<div class="nxr-section-avgs__grid">' +
            sectionavgs.map(function(s) {
                const pct = s.avgpercent >= 0 ? (s.avgpercent + '%') : '—';
                return '<div class="nxr-section-avg">' +
                    '<div class="nxr-section-avg__name">' + esc(s.name) + '</div>' +
                    '<div class="nxr-section-avg__marks">' + esc(s.avgmark) + ' / ' + esc(s.maxmark) + '</div>' +
                    '<div class="nxr-section-avg__meta">' + esc(pct) + ' · ' + esc(s.questioncount) + ' Qs</div>' +
                    '</div>';
            }).join('') +
            '</div>';
    };

    const init = function(config) {
        config = config || {};
        const root = document.querySelector('[data-region="nxr-course-assessment-report"]');
        if (!root) {
            return;
        }
        TableExport.bind(root);

        let allRows = [];
        let viewmode = config.viewmode === 'question' ? 'question' : 'section';
        let cols = buildColumns(root, viewmode, [], []);
        let sortKey = 'lastname';
        let sortDir = 'asc';
        let page = 1;
        const pageSize = 50;
        let seq = 0;
        let suppressChange = false;
        let coursePrimed = config.courseid || 0;
        let cmidPrimed = config.cmid || 0;
        let yearPrimed = config.year || '';
        let departmentPrimed = config.department || '';
        let institutionPrimed = config.institution || '';

        const viewmodeSelect = root.querySelector('[data-filter="viewmode"]');
        if (viewmodeSelect) {
            viewmodeSelect.value = viewmode;
        }

        const paint = function() {
            const sorted = sortRows(allRows, cols, sortKey, sortDir);
            const total = sorted.length;
            const pages = Math.max(1, Math.ceil(total / pageSize));
            page = Math.min(Math.max(1, page), pages);
            const start = (page - 1) * pageSize;
            renderTable(root, sorted.slice(start, start + pageSize), cols, sortKey, sortDir, start, viewmode);
            renderPager(root, page, pageSize, total);
        };


        const showIdle = function(msg) {
            const host = root.querySelector('[data-region="report-table"]');
            const pager = root.querySelector('[data-region="pager"]');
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

        const primeFilters = function() {
            load({primeOnly: true});
        };

        const load = function(opts) {
            opts = opts || {};
            const id = ++seq;
            const host = root.querySelector('[data-region="report-table"]');
            if (!opts.cascadeOnly && !opts.primeOnly && host) {
                host.innerHTML = '<div class="nxr-skeleton nxr-skeleton--table"></div>';
            }
            const course = root.querySelector('[data-filter="course"]');
            const quiz = root.querySelector('[data-filter="quiz"]');
            const college = root.querySelector('[data-filter="college"]');
            const year = root.querySelector('[data-filter="year"]');
            const department = root.querySelector('[data-filter="department"]');
            const search = root.querySelector('[data-filter="search"]');
            const modeEl = root.querySelector('[data-filter="viewmode"]');
            let courseid = course && course.options.length
                ? (parseInt(course.value, 10) || 0)
                : (coursePrimed || 0);
            const cmid = quiz && quiz.options.length
                ? (parseInt(quiz.value, 10) || 0)
                : (cmidPrimed || 0);
            viewmode = modeEl && modeEl.value === 'question' ? 'question' : 'section';
            let yearValue = year ? (year.value || '') : '';
            let departmentValue = department ? (department.value || '') : '';
            let institutionValue = college ? (college.value || '') : '';
            if (opts.usePrimed) {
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
                showIdle(root.getAttribute('data-label-select-course') || 'Select a course first');
                return;
            }

            Ajax.call([{
                methodname: 'local_nexreports_get_course_assessment_report',
                args: {
                    courseid: courseid,
                    cmid: cmid,
                    search: search ? search.value : '',
                    limit: 2000,
                    year: yearValue,
                    department: departmentValue,
                    institution: institutionValue,
                    viewmode: viewmode,
                },
            }])[0].then(function(data) {
                if (id !== seq) {
                    return null;
                }
                const keepCourse = coursePrimed;
                const keepCmid = cmidPrimed;
                const keepYear = yearPrimed;
                const keepDepartment = departmentPrimed;
                const keepInstitution = institutionPrimed;
                coursePrimed = 0;
                cmidPrimed = 0;
                yearPrimed = '';
                departmentPrimed = '';
                institutionPrimed = '';
                if (!opts.primeOnly) {
                    viewmode = data.selectedviewmode === 'question' ? 'question' : 'section';
                }
                suppressChange = true;
                fillCourseOnce(root.querySelector('[data-filter="course"]'), data.courses,
                    opts.primeOnly ? keepCourse : data.selectedcourseid,
                    root.getAttribute('data-label-select-course') || 'Select a course');
                fillQuizSelect(
                    root.querySelector('[data-filter="quiz"]'),
                    data.quizzes,
                    data.selectedcmid,
                    label(root, 'select-quiz', 'No quizzes')
                );
                if (root.querySelector('[data-filter="viewmode"]')) {
                    root.querySelector('[data-filter="viewmode"]').value = viewmode;
                }
                if (root.querySelector('[data-filter="college"]')) {
                    fillNamedSelect(
                        root.querySelector('[data-filter="college"]'),
                        data.colleges,
                        data.selectedinstitution,
                        label(root, 'all-colleges', 'All colleges')
                    );
                }
                fillNamedSelect(
                    root.querySelector('[data-filter="year"]'),
                    data.years,
                    data.selectedyear,
                    label(root, 'all-years', 'All years')
                );
                fillNamedSelect(
                    root.querySelector('[data-filter="department"]'),
                    data.departments,
                    data.selecteddepartment,
                    label(root, 'all-departments', 'All departments')
                );
                window.setTimeout(function() {
                    suppressChange = false;
                }, 0);

                if (opts.primeOnly) {
                    const courseSel = root.querySelector('[data-filter="course"]');
                    if (courseSel && keepCourse) {
                        courseSel.value = String(keepCourse);
                    }
                    if (keepCmid) {
                        const q = root.querySelector('[data-filter="quiz"]');
                        if (q) { q.value = String(keepCmid); }
                    }
                    if (keepYear) {
                        const y = root.querySelector('[data-filter="year"]');
                        if (y) { y.value = keepYear; }
                    }
                    if (keepDepartment) {
                        const d = root.querySelector('[data-filter="department"]');
                        if (d) { d.value = keepDepartment; }
                    }
                    if (keepInstitution) {
                        const c = root.querySelector('[data-filter="college"]');
                        if (c) { c.value = keepInstitution; }
                    }
                    const kpis = root.querySelector('[data-region="kpis"]');
                    if (kpis) { kpis.innerHTML = ''; }
                    showIdle();
                    return null;
                }

                cols = buildColumns(root, viewmode, data.sections || [], data.questions || []);
                allRows = (data.rows || []).map(normalizeRow);
                renderKpis(root, data.kpis || []);
                renderAvgs(root, viewmode, data.sectionavgs || [], data.questionavgs || []);
                if (!opts.keepPage) {
                    page = 1;
                }
                paint();

                const url = new URL(root.getAttribute('data-export-url'), window.location.origin);
                url.searchParams.set('courseid', String(data.selectedcourseid || 0));
                url.searchParams.set('cmid', String(data.selectedcmid || 0));
                url.searchParams.set('institution', data.selectedinstitution || '');
                url.searchParams.set('year', data.selectedyear || '');
                url.searchParams.set('department', data.selecteddepartment || '');
                url.searchParams.set('search', data.search || '');
                url.searchParams.set('viewmode', viewmode);
                TableExport.sync(root, url);
                return null;
            }).catch(function(ex) {
                if (id !== seq) {
                    return;
                }
                if (opts.cascadeOnly || opts.primeOnly) {
                    if (!allRows || !allRows.length) {
                        showIdle();
                    }
                    return;
                }
                if (host) {
                    let detail = '';
                    if (ex) {
                        detail = ex.error || ex.message || '';
                        if (ex.errorcode) {
                            detail = (detail ? detail + ' ' : '') + '(' + ex.errorcode + ')';
                        }
                    }
                    host.innerHTML = '<p class="nxr-error">' +
                        esc(label(root, 'loaderror', 'Failed to load')) +
                        (detail ? '<br><small>' + esc(detail) + '</small>' : '') +
                        '</p>';
                }
            });
        };

        let timer = null;
        const search = root.querySelector('[data-filter="search"]');
        if (search) {
            /* Search applies on Show reports */
        }
        const course = root.querySelector('[data-filter="course"]');
        if (course) {
            course.addEventListener('change', function() {
                if (suppressChange) {
                    return;
                }
                const c = root.querySelector('[data-filter="college"]');
                const y = root.querySelector('[data-filter="year"]');
                const d = root.querySelector('[data-filter="department"]');
                const q = root.querySelector('[data-filter="quiz"]');
                if (c) {
                    c.value = '';
                }
                if (y) {
                    y.value = '';
                }
                if (d) {
                    d.value = '';
                }
                if (q) {
                    q.innerHTML = '';
                }
            });
        }
        ['quiz', 'viewmode'].forEach(function(name) {
            const el = root.querySelector('[data-filter="' + name + '"]');
            if (el) {
                el.addEventListener('change', function() {
                    if (suppressChange) {
                        return;
                    }
                    /* Applied on Show reports */
                });
            }
        });
        const collegeFilter = root.querySelector('[data-filter="college"]');
        if (collegeFilter) {
            collegeFilter.addEventListener('change', function() {
                if (suppressChange) {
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
            });
        }
        const year = root.querySelector('[data-filter="year"]');
        if (year) {
            year.addEventListener('change', function() {
                if (suppressChange) {
                    return;
                }
                const d = root.querySelector('[data-filter="department"]');
                if (d) {
                    d.value = '';
                }
            });
        }
        const department = root.querySelector('[data-filter="department"]');
        if (department) {
            department.addEventListener('change', function() {
                if (suppressChange) {
                    return;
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
            const th = e.target.closest('th[data-sort]');
            if (th && root.contains(th)) {
                const key = th.getAttribute('data-sort');
                if (key === sortKey) {
                    sortDir = sortDir === 'asc' ? 'desc' : 'asc';
                } else {
                    sortKey = key;
                    sortDir = (key === 'percent' || key === 'grade' || key.indexOf('sec_') === 0 ||
                        key.indexOf('q_') === 0 || key === 'attempttime' || key === 'rank') ? 'desc' : 'asc';
                }
                page = 1;
                paint();
                return;
            }
            const btn = e.target.closest('[data-page]');
            if (btn && root.contains(btn) && !btn.disabled) {
                page = parseInt(btn.getAttribute('data-page'), 10) || 1;
                paint();
            }
        });

        primeFilters();
    };

    return {init: init};
});
