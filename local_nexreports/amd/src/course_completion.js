/**
 * NexReports Course Completion — Progress or Grades (activity marks) view.
 *
 * @module     local_nexreports/course_completion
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

    /** Edwiser-style HHH:MM:SS (hours may exceed 24). */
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

    const clampPct = function(n) {
        const v = Number(n);
        if (Number.isNaN(v)) {
            return 0;
        }
        return Math.max(0, Math.min(100, Math.round(v * 10) / 10));
    };

    const currentViewmode = function(root) {
        const vm = root.querySelector('[data-filter="viewmode"]');
        return vm && vm.value === 'grades' ? 'grades' : 'progress';
    };

    const progressDonut = function(row) {
        const raw = Number(row.progress);
        if (raw == null || Number.isNaN(raw) || raw < 0) {
            return '<span class="nxr-muted">—</span>';
        }
        const pct = clampPct(raw);
        const done = Math.max(0, Math.min(100, pct));
        let color = '#16a34a';
        if (pct < 40) {
            color = '#ea580c';
        } else if (pct < 70) {
            color = '#f59e0b';
        }
        const style = 'background: conic-gradient(' + color + ' 0 ' + done + '%, #e2e8f0 ' + done + '% 100%);';
        return '<span class="nxr-mini-donut nxr-mini-donut--static" style="' + style + '" title="' +
            esc(pct + '%') + '">' +
            '<span class="nxr-mini-donut__hole">' + esc(pct) + '%</span></span>';
    };

    const columns = function(root) {
        return [
            {key: 'rank', label: '#', type: 'num', sortKey: 'rank'},
            {key: 'firstname', label: label(root, 'firstname', 'First name'), type: 'str', sortKey: 'firstname', link: true},
            {key: 'lastname', label: label(root, 'lastname', 'Last name'), type: 'str', sortKey: 'lastname'},
            {key: 'username', label: label(root, 'username', 'Register Number'), type: 'str', sortKey: 'username'},
            {key: 'email', label: label(root, 'email', 'Email'), type: 'str', sortKey: 'email'},
            {key: 'institution', label: label(root, 'institution', 'Institution'), type: 'str', sortKey: 'institution'},
            {key: 'department', label: label(root, 'department', 'Department'), type: 'str', sortKey: 'department'},
            {key: 'yearofpassing', label: label(root, 'yearofpassing', 'Year of passing'), type: 'str', sortKey: 'yearofpassing'},
            {key: 'enrolledon', label: label(root, 'enrolledon', 'Enrolled on'), type: 'time', sortKey: 'enrolledontime'},
            {key: 'lastaccess', label: label(root, 'lastaccess', 'Last access'), type: 'time', sortKey: 'lastaccesstime'},
            {key: 'progress', label: label(root, 'progress', 'Progress'), type: 'num', sortKey: 'progress', donut: true},
            {key: 'completedlabel', label: label(root, 'status', 'Status'), type: 'str', sortKey: 'completedlabel'},
            {key: 'completedon', label: label(root, 'completedon', 'Completed on'), type: 'time', sortKey: 'completedontime'},
            {key: 'completedactivities', label: label(root, 'completedactivities', 'Completed activities'), type: 'num', sortKey: 'completedactivities'},
            {key: 'totalactivities', label: label(root, 'totalactivities', 'Total activities'), type: 'num', sortKey: 'totalactivities'},
            {key: 'codingsolved', label: label(root, 'codingsolved', 'Coding solved'), type: 'num', sortKey: 'codingsolved'},
            {key: 'codingtotal', label: label(root, 'codingtotal', 'Coding total'), type: 'num', sortKey: 'codingtotal'},
            {key: 'visits', label: label(root, 'visits', 'Visits'), type: 'num', sortKey: 'visits'},
            {key: 'timespent', label: label(root, 'timespent', 'Time spent'), type: 'num', sortKey: 'timespent', duration: true},
        ];
    };

    const sortValue = function(row, col) {
        if (col.type === 'num' || col.type === 'time') {
            let raw = row[col.sortKey];
            if (col.duration && (raw == null || raw === '')) {
                raw = (Number(row.timespentminutes) || 0) * 60;
            }
            const n = Number(raw);
            if (raw == null || raw === '' || Number.isNaN(n) || (col.type === 'time' && n <= 0)) {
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

    const clearCascadeSelects = function(root) {
        ['college', 'year', 'department'].forEach(function(key) {
            const el = root.querySelector('[data-filter="' + key + '"]');
            if (el) {
                el.innerHTML = '<option value=""></option>';
                el.value = '';
            }
        });
    };

    const applyCascadeSelects = function(root, data, courseid) {
        const cid = courseid != null ? courseid : data.selectedcourseid;
        fillCourseOnce(
            root.querySelector('[data-filter="course"]'),
            data.courses,
            cid,
            root.getAttribute('data-label-select-course') || 'Select a course'
        );
        if (root.querySelector('[data-filter="college"]')) {
            fillNamedSelect(
                root.querySelector('[data-filter="college"]'),
                data.colleges,
                data.selectedinstitution,
                root.getAttribute('data-label-all-colleges') || 'All colleges',
                data.selectedcourseid
            );
        }
        fillNamedSelect(
            root.querySelector('[data-filter="year"]'),
            data.years,
            data.selectedyear,
            root.getAttribute('data-label-all-years') || 'All years',
            data.selectedcourseid
        );
        fillNamedSelect(
            root.querySelector('[data-filter="department"]'),
            data.departments,
            data.selecteddepartment,
            root.getAttribute('data-label-all-departments') || 'All departments',
            data.selectedcourseid
        );
    };

    const clearKpis = function(root) {
        const host = root.querySelector('[data-region="cc-kpis"]');
        if (host) {
            host.hidden = true;
            host.innerHTML = '';
        }
    };

    const renderKpis = function(root, summary) {
        const host = root.querySelector('[data-region="cc-kpis"]');
        if (!host) {
            return;
        }
        summary = summary || {};
        const enrolled = Number(summary.enrolled) || 0;
        if (!enrolled) {
            clearKpis(root);
            return;
        }
        const codingSolved = Number(summary.codingsolved) || 0;
        const codingTotal = Number(summary.codingtotal) || 0;
        const items = [
            {key: 'enrolled', label: label(root, 'kpi-enrolled', 'Enrolled'), value: String(enrolled)},
            {key: 'completed', label: label(root, 'kpi-completed', 'Completed'), value: String(Number(summary.completed) || 0)},
            {key: 'inprogress', label: label(root, 'kpi-inprogress', 'In progress'), value: String(Number(summary.inprogress) || 0)},
            {key: 'notstarted', label: label(root, 'kpi-notstarted', 'Not started'), value: String(Number(summary.notstarted) || 0)},
            {
                key: 'progress',
                label: label(root, 'kpi-avgprogress', 'Avg progress'),
                value: clampPct(summary.avgprogress) + '%',
            },
            {
                key: 'coding',
                label: label(root, 'kpi-coding', 'Coding solved'),
                value: codingSolved + ' / ' + codingTotal,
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
            esc(label(root, 'kpi-title', 'Course completion')) + '">' +
            items.map(function(item) {
                return '<div class="nxr-acs-hstat nxr-acs-hstat--' + esc(item.key) + '">' +
                    '<span class="nxr-acs-hstat__icon" aria-hidden="true"></span>' +
                    '<div class="nxr-acs-hstat__body">' +
                    '<strong class="nxr-acs-hstat__value">' + esc(item.value) + '</strong>' +
                    '<span class="nxr-acs-hstat__label">' + esc(item.label) + '</span>' +
                    '</div></div>';
            }).join('') +
            '</div>';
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

    const cellHtml = function(row, col, displayRank) {
        if (col.key === 'rank') {
            return esc(String(displayRank));
        }
        if (col.donut) {
            return progressDonut(row);
        }
        if (col.duration) {
            const secs = row.timespent != null ? row.timespent : ((Number(row.timespentminutes) || 0) * 60);
            return esc(formatDuration(secs));
        }
        let value = row[col.key];
        if (value == null || value === '') {
            value = '—';
        }
        if (col.link && row.url) {
            return '<a href="' + esc(row.url) + '">' + esc(value) + '</a>';
        }
        return esc(String(value));
    };

    const renderProgressTable = function(root, rows, cols, sortKey, sortDir, pageStart) {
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
                    return '<td>' + cellHtml(r, col, displayRank) + '</td>';
                }).join('') + '</tr>';
            }).join('') +
            '</tbody></table></div>';
    };

    const renderGradesTable = function(root, sections, rows, pageStart, coursetotalmax) {
        const host = root.querySelector('[data-region="report-table"]');
        if (!host) {
            return;
        }
        if (!(sections || []).length) {
            host.innerHTML = '<p class="nxr-empty">' +
                esc(label(root, 'noactivities', 'No gradeable activities in this course.')) + '</p>';
            return;
        }
        if (!rows.length) {
            host.innerHTML = '<p class="nxr-empty">' + esc(root.getAttribute('data-label-nodata')) + '</p>';
            return;
        }

        let top = '<tr>' +
            '<th rowspan="2">#</th>' +
            '<th rowspan="2">' + esc(label(root, 'firstname', 'First name')) + '</th>' +
            '<th rowspan="2">' + esc(label(root, 'lastname', 'Last name')) + '</th>' +
            '<th rowspan="2">' + esc(label(root, 'username', 'Register Number')) + '</th>' +
            '<th rowspan="2">' + esc(label(root, 'email', 'Email')) + '</th>' +
            '<th rowspan="2">' + esc(label(root, 'institution', 'College')) + '</th>' +
            '<th rowspan="2">' + esc(label(root, 'yearofpassing', 'Year of passing')) + '</th>' +
            '<th rowspan="2">' + esc(label(root, 'department', 'Department')) + '</th>';

        sections.forEach(function(sec) {
            const span = (sec.activities || []).length;
            if (!span) {
                return;
            }
            top += '<th class="nxr-pf-group" colspan="' + span + '">' + esc(sec.name) + '</th>';
        });
        top += '<th rowspan="2" class="nxr-cg-total">' + esc(label(root, 'total', 'Total'));
        if (coursetotalmax) {
            top += '<span class="nxr-cg-max"> / ' + esc(coursetotalmax) + '</span>';
        }
        top += '</th></tr><tr>';

        sections.forEach(function(sec) {
            (sec.activities || []).forEach(function(act) {
                let title = act.name || '';
                if (act.maxgrade) {
                    title += ' (' + label(root, 'max', 'Max') + ' ' + act.maxgrade + ')';
                }
                top += '<th class="nxr-pf-sub" title="' + esc(title) + '">' + esc(act.name) +
                    (act.maxgrade ? '<span class="nxr-cg-max">/' + esc(act.maxgrade) + '</span>' : '') +
                    '</th>';
            });
        });
        top += '</tr>';

        const body = rows.map(function(r, idx) {
            const byCm = {};
            (r.gradecells || []).forEach(function(c) {
                byCm[String(c.cmid)] = c;
            });
            let cells = '<td>' + esc(pageStart + idx + 1) + '</td>' +
                '<td class="nxr-pf-learner"><a href="' + esc(r.url) + '">' + esc(r.firstname || '') + '</a></td>' +
                '<td>' + esc(r.lastname || '') + '</td>' +
                '<td>' + esc(r.username || '') + '</td>' +
                '<td>' + esc(r.email || '') + '</td>' +
                '<td>' + esc(r.institution || '—') + '</td>' +
                '<td>' + esc(r.yearofpassing || '—') + '</td>' +
                '<td>' + esc(r.department || '—') + '</td>';
            sections.forEach(function(sec) {
                (sec.activities || []).forEach(function(act) {
                    const cell = byCm[String(act.cmid)] || {display: '—', value: -1};
                    const empty = cell.value == null || Number(cell.value) < 0;
                    cells += '<td class="nxr-pf-num' + (empty ? ' nxr-pf-empty' : '') + '">' +
                        esc(cell.display || '—') + '</td>';
                });
            });
            const totalEmpty = r.totalvalue == null || Number(r.totalvalue) < 0;
            cells += '<td class="nxr-pf-num nxr-cg-total' + (totalEmpty ? ' nxr-pf-empty' : '') + '">' +
                esc(r.total || '—') + '</td>';
            return '<tr>' + cells + '</tr>';
        }).join('');

        host.innerHTML =
            '<div class="nxr-table-wrap nxr-table-wrap--portfolio nxr-table-wrap--course-grades">' +
            '<table class="nxr-table nxr-table--portfolio nxr-table--course-grades">' +
            '<thead>' + top + '</thead><tbody>' + body + '</tbody></table></div>';
    };

    const syncExport = function(root, data, viewmode) {
        try {
            const base = viewmode === 'grades'
                ? (root.getAttribute('data-grades-export-url') || root.getAttribute('data-export-url'))
                : root.getAttribute('data-export-url');
            const url = new URL(base, window.location.origin);
            url.searchParams.set('courseid', String(data.selectedcourseid || 0));
            url.searchParams.set('institution', data.selectedinstitution || '');
            url.searchParams.set('year', data.selectedyear || '');
            url.searchParams.set('department', data.selecteddepartment || '');
            url.searchParams.set('search', data.search || '');
            TableExport.sync(root, url);
        } catch (ignore) {
            // Export sync must not fail the report.
        }
    };

    const init = function(cfg) {
        cfg = cfg || {};
        const root = document.querySelector('[data-region="nxr-course-completion"]');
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
        let gradeSections = [];
        let coursetotalmax = '';
        let viewmode = 'progress';
        let page = 1;
        let pageSize = 25;
        let sortKey = 'lastname';
        let sortDir = 'asc';
        let suppressChange = false;

        const paint = function() {
            if (viewmode === 'grades') {
                const total = allRows.length;
                const pages = Math.max(1, Math.ceil(total / pageSize) || 1);
                if (page > pages) {
                    page = pages;
                }
                const start = (page - 1) * pageSize;
                renderGradesTable(root, gradeSections, allRows.slice(start, start + pageSize), start, coursetotalmax);
                renderPager(root, page, pageSize, total);
                return;
            }
            const sorted = sortRows(allRows, cols, sortKey, sortDir);
            const total = sorted.length;
            const pages = Math.max(1, Math.ceil(total / pageSize) || 1);
            if (page > pages) {
                page = pages;
            }
            const start = (page - 1) * pageSize;
            renderProgressTable(root, sorted.slice(start, start + pageSize), cols, sortKey, sortDir, start);
            renderPager(root, page, pageSize, total);
        };

        const showIdle = function(msg) {
            clearKpis(root);
            gradeSections = [];
            coursetotalmax = '';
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

        const load = function(opts) {
            opts = opts || {};
            const id = ++seq;
            const host = root.querySelector('[data-region="report-table"]');
            const course = root.querySelector('[data-filter="course"]');
            const college = root.querySelector('[data-filter="college"]');
            const year = root.querySelector('[data-filter="year"]');
            const department = root.querySelector('[data-filter="department"]');
            const search = root.querySelector('[data-filter="search"]');
            let courseid = course && course.options.length
                ? (parseInt(course.value, 10) || 0)
                : (coursePrimed || 0);
            let yearValue = year ? (year.value || '') : '';
            let departmentValue = department ? (department.value || '') : '';
            let institutionValue = college ? (college.value || '') : '';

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
                clearCascadeSelects(root);
                if (!opts.cascadeOnly) {
                    showIdle(root.getAttribute('data-label-select-course') || 'Select a course first');
                }
                return;
            }

            viewmode = opts.cascadeOnly || opts.primeOnly ? currentViewmode(root) : currentViewmode(root);
            const useGrades = !opts.primeOnly && !opts.cascadeOnly && viewmode === 'grades';

            if (!opts.cascadeOnly && !opts.primeOnly && host) {
                host.innerHTML = '<div class="nxr-skeleton nxr-skeleton--table"></div>';
            }

            const request = useGrades
                ? {
                    methodname: 'local_nexreports_get_course_grades',
                    args: {
                        courseid: courseid,
                        search: search ? search.value : '',
                        limit: 2000,
                        year: yearValue,
                        department: departmentValue,
                        institution: institutionValue,
                    },
                }
                : {
                    methodname: 'local_nexreports_get_course_completion',
                    args: {
                        courseid: courseid,
                        cohortid: 0,
                        groupid: 0,
                        search: search ? search.value : '',
                        limit: 2000,
                        year: yearValue,
                        department: departmentValue,
                        institution: institutionValue,
                        metaonly: !!(opts.primeOnly || opts.cascadeOnly),
                    },
                };

            Ajax.call([request])[0].then(function(data) {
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
                suppressChange = true;

                if (opts.primeOnly) {
                    applyCascadeSelects(root, data, keepCourse || 0);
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
                        window.setTimeout(function() {
                            suppressChange = false;
                        }, 0);
                        load({cascadeOnly: true, usePrimedFilters: true});
                        return null;
                    }
                    window.setTimeout(function() {
                        suppressChange = false;
                    }, 0);
                    showIdle();
                    return null;
                }

                applyCascadeSelects(root, data, data.selectedcourseid);
                window.setTimeout(function() {
                    suppressChange = false;
                }, 0);

                if (opts.cascadeOnly) {
                    if (!allRows || !allRows.length) {
                        showIdle(root);
                    }
                    return null;
                }

                allRows = (data.rows || []).map(function(r) {
                    const tot = Number(r.totalactivities) || 0;
                    const comp = Number(r.completedactivities) || 0;
                    if (tot > 0 && comp > tot) {
                        r.completedactivities = tot;
                    }
                    return r;
                });
                if (useGrades) {
                    viewmode = 'grades';
                    gradeSections = data.sections || [];
                    coursetotalmax = data.coursetotalmax || '';
                    clearKpis(root);
                } else {
                    viewmode = 'progress';
                    gradeSections = [];
                    coursetotalmax = '';
                    renderKpis(root, data.summary || null);
                }
                if (!opts.keepPage) {
                    page = 1;
                }
                paint();
                syncExport(root, data, viewmode);
                return null;
            }).catch(function(ex) {
                if (id !== seq) {
                    return;
                }
                if (opts.cascadeOnly || opts.primeOnly) {
                    if (!allRows || !allRows.length) {
                        showIdle(root);
                    }
                    return;
                }
                if (!opts.cascadeOnly && host) {
                    let detail = '';
                    if (ex) {
                        detail = ex.error || ex.message || '';
                        if (ex.errorcode) {
                            detail = (detail ? detail + ' ' : '') + '(' + ex.errorcode + ')';
                        }
                    }
                    clearKpis(root);
                    host.innerHTML = '<p class="nxr-error">' +
                        esc(root.getAttribute('data-label-loaderror')) +
                        (detail ? '<br><small>' + esc(detail) + '</small>' : '') +
                        '</p>';
                }
            });
        };

        const course = root.querySelector('[data-filter="course"]');
        if (course) {
            course.addEventListener('change', function() {
                if (suppressChange) {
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
                    clearCascadeSelects(root);
                }
            });
        }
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
                if ((parseInt((root.querySelector('[data-filter="course"]') || {}).value, 10) || 0) > 1) {
                    load({cascadeOnly: true});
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
                if ((parseInt((root.querySelector('[data-filter="course"]') || {}).value, 10) || 0) > 1) {
                    load({cascadeOnly: true});
                }
            });
        }
        const department = root.querySelector('[data-filter="department"]');
        if (department) {
            department.addEventListener('change', function() {
                if (suppressChange) {
                    return;
                }
                if ((parseInt((root.querySelector('[data-filter="course"]') || {}).value, 10) || 0) > 1) {
                    load({cascadeOnly: true});
                }
            });
        }
        const viewmodeEl = root.querySelector('[data-filter="viewmode"]');
        if (viewmodeEl) {
            viewmodeEl.addEventListener('change', function() {
                if (suppressChange) {
                    return;
                }
                viewmode = currentViewmode(root);
                clearKpis(root);
                allRows = [];
                gradeSections = [];
                coursetotalmax = '';
                const cid = parseInt((root.querySelector('[data-filter="course"]') || {}).value, 10) || 0;
                if (cid > 1) {
                    load();
                } else {
                    showIdle();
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
            if (viewmode === 'grades') {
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
                return;
            }
            const th = e.target.closest('th[data-sort]');
            if (th && root.contains(th)) {
                const key = th.getAttribute('data-sort');
                if (key === sortKey) {
                    sortDir = sortDir === 'asc' ? 'desc' : 'asc';
                } else {
                    sortKey = key;
                    sortDir = key === 'progress' || key === 'completedactivities' || key === 'totalactivities' ||
                        key === 'codingsolved' || key === 'codingtotal' || key === 'visits' || key === 'timespent' ||
                        key === 'enrolledon' || key === 'lastaccess' || key === 'completedon'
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
            }
        });
        load({primeOnly: true});
    };

    return {init: init};
});
