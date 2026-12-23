/**
 * NexReports Learner Course Activities.
 *
 * @module     local_nexreports/learner_course_activities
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

    const clampPct = function(n) {
        const v = Number(n);
        if (Number.isNaN(v)) {
            return 0;
        }
        return Math.max(0, Math.min(100, Math.round(v * 10) / 10));
    };

    const columns = function(root) {
        return [
            {key: 'activity', label: label(root, 'activity', 'Activity'), type: 'str', sortKey: 'activity'},
            {key: 'type', label: label(root, 'type', 'Type'), type: 'str', sortKey: 'type'},
            {key: 'status', label: label(root, 'status', 'Status'), type: 'str', sortKey: 'status', status: true},
            {key: 'completedon', label: label(root, 'completedon', 'Completed on'), type: 'time', sortKey: 'completedontime'},
            {key: 'grade', label: label(root, 'grade', 'Grade'), type: 'num', sortKey: 'gradevalue'},
            {key: 'gradedon', label: label(root, 'gradedon', 'Graded on'), type: 'time', sortKey: 'gradedontime'},
            {key: 'attempts', label: label(root, 'attempts', 'Attempts'), type: 'num', sortKey: 'attempts'},
            {key: 'highestgrade', label: label(root, 'highestgrade', 'Highest grade'), type: 'num', sortKey: 'highestgradevalue'},
            {key: 'lowestgrade', label: label(root, 'lowestgrade', 'Lowest grade'), type: 'num', sortKey: 'lowestgradevalue'},
            {key: 'firstaccess', label: label(root, 'firstaccess', 'First access'), type: 'time', sortKey: 'firstaccesstime'},
            {key: 'lastaccess', label: label(root, 'lastaccess', 'Last access'), type: 'time', sortKey: 'lastaccesstime'},
            {key: 'visits', label: label(root, 'visits', 'Visits'), type: 'num', sortKey: 'visits'},
            {key: 'timespent', label: label(root, 'timespent', 'Time spent'), type: 'num', sortKey: 'timespent', duration: true},
        ];
    };

    const sortValue = function(row, col) {
        if (col.type === 'num' || col.type === 'time') {
            const raw = row[col.sortKey];
            const n = Number(raw);
            if (raw == null || raw === '' || Number.isNaN(n) || n < 0 || (col.type === 'time' && n <= 0)) {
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

    const fillNamedSelect = function(select, options, selected, allLabel) {
        if (!select) {
            return;
        }
        const keep = String(selected == null ? '' : selected);
        const prefix = allLabel != null
            ? '<option value="">' + esc(allLabel) + '</option>'
            : '';
        select.innerHTML = prefix + (options || []).map(function(o) {
            return '<option value="' + esc(o.id) + '">' + esc(o.name) + '</option>';
        }).join('');
        select.value = keep;
        if (select.value !== keep && select.options.length) {
            select.selectedIndex = 0;
        }
    };

    const createCombo = function(root, container, opts) {
        if (!container) {
            return {setSelected: function() {}, getSelected: function() {
                return opts.stringId ? '' : 0;
            }, setOptions: function() {}};
        }
        const toggle = container.querySelector('.nxr-combo__toggle');
        const valueEl = container.querySelector('.nxr-combo__value');
        const panel = container.querySelector('.nxr-combo__panel');
        const input = container.querySelector('.nxr-combo__search');
        const list = container.querySelector('.nxr-combo__list');
        const placeholder = container.getAttribute('data-placeholder') || '';
        const stringId = !!opts.stringId;
        let options = [];
        let selectedId = stringId ? '-1' : 0;
        let selectedName = '';
        let activeIndex = -1;
        let timer = null;
        let seq = 0;

        const isEmpty = function(id) {
            if (stringId) {
                return id === '' || id == null || String(id) === '-1';
            }
            return !Number(id);
        };

        const paint = function(message) {
            if (message) {
                list.innerHTML = '<li class="nxr-combo__msg">' + esc(message) + '</li>';
                return;
            }
            const emptyId = stringId ? '-1' : '0';
            list.innerHTML =
                '<li class="nxr-combo__option' + (isEmpty(selectedId) ? ' is-selected' : '') +
                    '" role="option" data-id="' + emptyId + '">' + esc(placeholder) + '</li>' +
                options.map(function(option) {
                    if (stringId && String(option.id) === '-1') {
                        return '';
                    }
                    return '<li class="nxr-combo__option' +
                        (String(option.id) === String(selectedId) ? ' is-selected' : '') +
                        '" role="option" data-id="' + esc(option.id) + '">' +
                        esc(option.name) + '</li>';
                }).join('');
            activeIndex = -1;
        };

        const fetchLocal = function(query) {
            const q = String(query || '').toLowerCase();
            const source = opts.getOptions ? opts.getOptions() : options;
            options = (source || []).filter(function(o) {
                if (stringId && String(o.id) === '-1') {
                    return false;
                }
                return !q || String(o.name).toLowerCase().indexOf(q) !== -1;
            });
            if (!options.length && q) {
                paint(label(root, 'nomatches', 'No matches found'));
            } else {
                paint(null);
            }
        };

        const fetchRemote = function(query) {
            const id = ++seq;
            paint(label(root, 'searching', 'Searching…'));
            opts.search(query).then(function(result) {
                if (id !== seq) {
                    return null;
                }
                if (result && result.__emptyMessage) {
                    options = [];
                    paint(result.__emptyMessage);
                    return null;
                }
                options = result || [];
                if (!options.length && query) {
                    paint(label(root, 'nomatches', 'No matches found'));
                    return null;
                }
                paint(null);
                return null;
            }).catch(function() {
                if (id === seq) {
                    paint(label(root, 'loaderror', 'Could not load'));
                }
            });
        };

        const close = function() {
            panel.hidden = true;
            toggle.setAttribute('aria-expanded', 'false');
            container.classList.remove('is-open');
        };

        const open = function() {
            panel.hidden = false;
            toggle.setAttribute('aria-expanded', 'true');
            container.classList.add('is-open');
            input.value = '';
            input.focus();
            if (opts.search) {
                fetchRemote('');
            } else {
                fetchLocal('');
            }
        };

        const choose = function(id, name) {
            if (stringId) {
                selectedId = (id == null || id === '') ? '-1' : String(id);
            } else {
                selectedId = Number(id) || 0;
            }
            selectedName = isEmpty(selectedId) ? '' : name;
            valueEl.textContent = isEmpty(selectedId) ? placeholder : selectedName;
            container.classList.toggle('is-filtered', !isEmpty(selectedId));
            close();
            if (opts.onSelect) {
                opts.onSelect(selectedId, selectedName);
            }
        };

        toggle.addEventListener('click', function() {
            if (panel.hidden) {
                open();
            } else {
                close();
            }
        });
        input.addEventListener('input', function() {
            window.clearTimeout(timer);
            const query = input.value;
            timer = window.setTimeout(function() {
                if (opts.search) {
                    fetchRemote(query);
                } else {
                    fetchLocal(query);
                }
            }, 250);
        });
        list.addEventListener('click', function(event) {
            const option = event.target.closest('.nxr-combo__option');
            if (option) {
                choose(option.getAttribute('data-id'), option.textContent);
            }
        });
        document.addEventListener('click', function(event) {
            if (!panel.hidden && !container.contains(event.target)) {
                close();
            }
        });

        return {
            setSelected: function(id, name, seed) {
                if (stringId) {
                    selectedId = (id == null || id === '') ? '-1' : String(id);
                } else {
                    selectedId = Number(id) || 0;
                }
                selectedName = (!isEmpty(selectedId) && name) ? name : '';
                valueEl.textContent = isEmpty(selectedId) ? placeholder : selectedName;
                container.classList.toggle('is-filtered', !isEmpty(selectedId));
                if (seed) {
                    options = seed.slice();
                }
            },
            getSelected: function() {
                return selectedId;
            },
            setOptions: function(listOptions) {
                options = listOptions || [];
            },
        };
    };

    const clearKpis = function(root) {
        const host = root.querySelector('[data-region="lca-kpis"]');
        if (host) {
            host.hidden = true;
            host.innerHTML = '';
        }
    };

    const learnerDetailHtml = function(root, summary) {
        const name = summary.fullname || '';
        const url = summary.url || '';
        const statusCls = Number(summary.statusactive) ? 'is-active' : 'is-inactive';
        const nameHtml = url
            ? '<a class="nxr-learner-detail__name" href="' + esc(url) + '">' + esc(name) + '</a>'
            : '<span class="nxr-learner-detail__name">' + esc(name) + '</span>';
        const meta = [
            {label: label(root, 'username', 'Register Number'), value: summary.username || '—'},
            {label: label(root, 'email', 'Email'), value: summary.email || '—'},
            {label: label(root, 'institution', 'Institution'), value: summary.institution || '—'},
            {label: label(root, 'department', 'Department'), value: summary.department || '—'},
            {label: label(root, 'yearofpassing', 'Year of passing'), value: summary.yearofpassing || '—'},
        ];
        if (summary.coursename) {
            meta.unshift({label: label(root, 'coursename', 'Course'), value: summary.coursename});
        }
        return '<div class="nxr-learner-detail">' +
            '<div class="nxr-learner-detail__identity">' +
            nameHtml +
            '<span class="nxr-status ' + statusCls + '">' + esc(summary.status || '—') + '</span>' +
            '</div>' +
            '<div class="nxr-learner-detail__meta">' +
            meta.map(function(item) {
                return '<span><strong>' + esc(item.label) + ':</strong> ' + esc(item.value) + '</span>';
            }).join('') +
            '</div></div>';
    };

    const renderKpis = function(root, summary) {
        const host = root.querySelector('[data-region="lca-kpis"]');
        if (!host) {
            return;
        }
        summary = summary || {};
        if (!summary.fullname) {
            clearKpis(root);
            return;
        }
        const items = [
            {
                key: 'enrolled',
                label: label(root, 'coursename', 'Course'),
                value: summary.coursename || '—',
            },
            {key: 'status', label: label(root, 'status', 'Status'), value: summary.status || '—'},
            {key: 'lastaccess', label: label(root, 'lastaccess', 'Last access'), value: summary.lastaccess || '—'},
            {
                key: 'visits',
                label: label(root, 'visitsoncourse', 'Visits'),
                value: String(Number(summary.visitsoncourse || 0).toLocaleString()),
            },
            {
                key: 'completed',
                label: label(root, 'enrollmentdate', 'Enrollment date'),
                value: summary.enrolledon || '—',
            },
            {
                key: 'time',
                label: label(root, 'timespent', 'Time spent'),
                value: formatDuration(summary.timespent),
            },
            {
                key: 'progress',
                label: label(root, 'marks', 'Marks'),
                value: String(Number(summary.marks || 0)),
            },
            {
                key: 'inprogress',
                label: label(root, 'totalgrade', 'Grade'),
                value: clampPct(summary.gradepercent) + '%',
            },
        ];
        const title = summary.fullname || label(root, 'select-learner', 'Learner');
        host.hidden = false;
        host.innerHTML =
            learnerDetailHtml(root, summary) +
            '<div class="nxr-acs-stats" role="group" aria-label="' + esc(title) + '">' +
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

    const cellValue = function(row, col) {
        if (col.duration) {
            return formatDuration(row[col.sortKey]);
        }
        let value = row[col.key];
        if (value == null || value === '') {
            value = '—';
        }
        return String(value);
    };

    const renderTable = function(root, rows, cols, sortKey, sortDir) {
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
            rows.map(function(r) {
                return '<tr>' + cols.map(function(col) {
                    const text = cellValue(r, col);
                    if (col.status) {
                        return '<td><span class="nxr-lcp-status nxr-lcp-status--' + esc(r.statuskey || '') + '">' +
                            esc(text) + '</span></td>';
                    }
                    return '<td>' + esc(text) + '</td>';
                }).join('') + '</tr>';
            }).join('') +
            '</tbody></table></div>';
    };

    const init = function(cfg) {
        cfg = cfg || {};
        const root = document.querySelector('[data-region="nxr-learner-course-activities"]');
        if (!root) {
            return;
        }
        TableExport.bind(root);
        const cols = columns(root);
        let seq = 0;
        let allRows = [];
        let page = 1;
        let pageSize = 25;
        let sortKey = 'activity';
        let sortDir = 'asc';
        let suppressChange = false;
        let selectedUserid = cfg.userid || 0;
        let selectedSection = -1;
        let sectionOptions = [];
        let lastSummary = null;
        let coursePrimed = cfg.courseid || 0;
        let userPrimed = cfg.userid || 0;
        let yearPrimed = cfg.year || '';
        let departmentPrimed = cfg.department || '';
        let institutionPrimed = cfg.institution || '';

        const getCourseId = function() {
            const course = root.querySelector('[data-filter="course"]');
            return course ? (parseInt(course.value, 10) || 0) : 0;
        };

        const getFilters = function() {
            const college = root.querySelector('[data-filter="college"]');
            const year = root.querySelector('[data-filter="year"]');
            const department = root.querySelector('[data-filter="department"]');
            return {
                institution: college ? (college.value || '') : '',
                year: year ? (year.value || '') : '',
                department: department ? (department.value || '') : '',
            };
        };

        const showIdle = function(msg) {
            clearKpis(root);
            lastSummary = null;
            allRows = [];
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
        };

        const clearCascadeSelects = function() {
            ['college', 'year', 'department'].forEach(function(key) {
                const el = root.querySelector('[data-filter="' + key + '"]');
                if (el) {
                    el.innerHTML = '<option value=""></option>';
                    el.value = '';
                }
            });
        };

        const applyCascadeSelects = function(data, courseid) {
            fillCourseOnce(
                root.querySelector('[data-filter="course"]'),
                data.courses,
                courseid != null ? courseid : data.selectedcourseid,
                label(root, 'select-course', 'Select a course')
            );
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
                data.selectedyear
                    ? label(root, 'all-departments', 'All departments')
                    : label(root, 'select-year-first', 'Select a year first')
            );
            fillNamedSelect(
                root.querySelector('[data-filter="activitytype"]'),
                data.activitytypes,
                data.selectedactivitytype || ''
            );
            sectionOptions = data.sections || [];
        };

        const learnerCombo = createCombo(root, root.querySelector('[data-combo="learner"]'), {
            search: function(query) {
                const filters = getFilters();
                if (!filters.year) {
                    return Promise.resolve({
                        __emptyMessage: label(root, 'select-year-first', 'Select a year first'),
                    });
                }
                if (getCourseId() <= 1) {
                    return Promise.resolve({
                        __emptyMessage: label(root, 'select-course-first', 'Select a course first'),
                    });
                }
                return Ajax.call([{
                    methodname: 'local_nexreports_get_learner_course_activities',
                    args: {
                        courseid: getCourseId(),
                        userid: selectedUserid || 0,
                        section: selectedSection,
                        search: '',
                        activitytype: '',
                        completionstatus: 'all',
                        learnersearch: query || '',
                        metaonly: true,
                        year: filters.year,
                        department: filters.department,
                        institution: filters.institution,
                    },
                }])[0].then(function(data) {
                    return data.learners || [];
                });
            },
            onSelect: function(userid) {
                selectedUserid = Number(userid) || 0;
                showIdle();
            },
        });

        const sectionCombo = createCombo(root, root.querySelector('[data-combo="section"]'), {
            stringId: true,
            getOptions: function() {
                return sectionOptions;
            },
            onSelect: function(section) {
                selectedSection = parseInt(section, 10);
                if (Number.isNaN(selectedSection)) {
                    selectedSection = -1;
                }
                showIdle();
            },
        });

        const paint = function() {
            const sorted = sortRows(allRows, cols, sortKey, sortDir);
            const total = sorted.length;
            const pages = Math.max(1, Math.ceil(total / pageSize) || 1);
            if (page > pages) {
                page = pages;
            }
            const start = (page - 1) * pageSize;
            renderTable(root, sorted.slice(start, start + pageSize), cols, sortKey, sortDir);
            renderPager(root, page, pageSize, total);
            renderKpis(root, lastSummary);
        };

        const load = function(opts) {
            opts = opts || {};
            const id = ++seq;
            const host = root.querySelector('[data-region="report-table"]');
            const search = root.querySelector('[data-filter="search"]');
            const activitytype = root.querySelector('[data-filter="activitytype"]');
            const completionstatus = root.querySelector('[data-filter="completionstatus"]');
            const college = root.querySelector('[data-filter="college"]');
            const year = root.querySelector('[data-filter="year"]');
            const department = root.querySelector('[data-filter="department"]');
            let courseid = getCourseId();
            let userid = learnerCombo.getSelected();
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
                userid = 0;
            } else if (opts.cascadeOnly) {
                if (opts.resetLearner) {
                    userid = 0;
                    selectedUserid = 0;
                    learnerCombo.setSelected(0, '', []);
                }
                if (opts.resetSection) {
                    selectedSection = -1;
                    sectionCombo.setSelected('-1', label(root, 'all-sections', 'All sections'), []);
                }
                if (courseid <= 1) {
                    clearCascadeSelects();
                    return;
                }
            } else {
                if (opts.usePrimed && userPrimed) {
                    userid = userPrimed;
                }
                userid = Number(userid) || selectedUserid || 0;
                courseid = courseid || coursePrimed || 0;
                if (courseid <= 1) {
                    showIdle(label(root, 'select-course-first', 'Select a course first'));
                    return;
                }
                if (userid <= 0) {
                    showIdle(label(root, 'select-learner', 'Select a learner'));
                    return;
                }
            }

            if (!opts.cascadeOnly && !opts.primeOnly && host) {
                host.innerHTML = '<div class="nxr-skeleton nxr-skeleton--table"></div>';
            }

            Ajax.call([{
                methodname: 'local_nexreports_get_learner_course_activities',
                args: {
                    courseid: courseid,
                    userid: userid,
                    section: selectedSection,
                    search: search ? search.value : '',
                    activitytype: activitytype ? (activitytype.value || '') : '',
                    completionstatus: completionstatus ? (completionstatus.value || 'all') : 'all',
                    learnersearch: '',
                    metaonly: !!(opts.primeOnly || opts.cascadeOnly),
                    year: yearValue,
                    department: departmentValue,
                    institution: institutionValue,
                },
            }])[0].then(function(data) {
                if (id !== seq) {
                    return null;
                }
                const keepCourse = coursePrimed;
                const keepUser = userPrimed;
                const keepYear = yearPrimed;
                const keepDepartment = departmentPrimed;
                const keepInstitution = institutionPrimed;
                coursePrimed = 0;
                userPrimed = 0;
                yearPrimed = '';
                departmentPrimed = '';
                institutionPrimed = '';
                suppressChange = true;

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
                        if (keepUser) {
                            userPrimed = keepUser;
                            selectedUserid = keepUser;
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

                applyCascadeSelects(data, data.selectedcourseid);

                selectedSection = data.selectedsection != null ? data.selectedsection : selectedSection;
                sectionOptions = data.sections || [];
                let sectionName = label(root, 'all-sections', 'All sections');
                (data.sections || []).forEach(function(s) {
                    if (String(s.id) === String(selectedSection)) {
                        sectionName = s.name;
                    }
                });
                sectionCombo.setSelected(String(selectedSection), sectionName, data.sections || []);
                sectionCombo.setOptions(data.sections || []);

                if (opts.cascadeOnly) {
                    const keepSelected = selectedUserid || keepUser;
                    const stillThere = (data.learners || []).some(function(o) {
                        return Number(o.id) === Number(keepSelected);
                    });
                    if (keepSelected && stillThere) {
                        const name = (data.learners || []).find(function(o) {
                            return Number(o.id) === Number(keepSelected);
                        });
                        selectedUserid = keepSelected;
                        learnerCombo.setSelected(keepSelected, name ? name.name : '', data.learners || []);
                    } else if (keepUser > 0) {
                        selectedUserid = keepUser;
                        learnerCombo.setSelected(keepUser, '', data.learners || []);
                    } else {
                        selectedUserid = 0;
                        learnerCombo.setSelected(0, '', data.learners || []);
                    }
                    window.setTimeout(function() {
                        suppressChange = false;
                    }, 0);
                    return null;
                }

                selectedUserid = data.selecteduserid || 0;
                const selectedName = (data.summary && data.summary.fullname) || '';
                learnerCombo.setSelected(data.selecteduserid, selectedName, data.learners || []);
                window.setTimeout(function() {
                    suppressChange = false;
                }, 0);
                allRows = data.rows || [];
                lastSummary = data.summary || null;
                if (!opts.keepPage) {
                    page = 1;
                }
                paint();
                try {
                    const url = new URL(root.getAttribute('data-export-url'), window.location.origin);
                    url.searchParams.set('courseid', String(data.selectedcourseid || 0));
                    url.searchParams.set('userid', String(data.selecteduserid || 0));
                    url.searchParams.set('section', String(data.selectedsection));
                    url.searchParams.set('search', data.search || '');
                    url.searchParams.set('activitytype', data.selectedactivitytype || '');
                    url.searchParams.set('completionstatus', data.selectedcompletionstatus || 'all');
                    url.searchParams.set('institution', data.selectedinstitution || '');
                    url.searchParams.set('year', data.selectedyear || '');
                    url.searchParams.set('department', data.selecteddepartment || '');
                    TableExport.sync(root, url);
                } catch (ignore) {
                    // Export sync must not fail the report.
                }
                return null;
            }).catch(function(ex) {
                if (id !== seq) {
                    return;
                }
                if (opts.cascadeOnly || opts.primeOnly) {
                    return;
                }
                clearKpis(root);
                if (host) {
                    let detail = '';
                    if (ex) {
                        detail = ex.error || ex.message || '';
                    }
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
                showIdle();
                if ((parseInt(course.value, 10) || 0) > 1) {
                    load({cascadeOnly: true, resetLearner: true, resetSection: true});
                } else {
                    clearCascadeSelects();
                    learnerCombo.setSelected(0, '', []);
                    selectedUserid = 0;
                    selectedSection = -1;
                    sectionCombo.setSelected('-1', label(root, 'all-sections', 'All sections'), []);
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
                showIdle();
                if (getCourseId() > 1) {
                    load({cascadeOnly: true, resetLearner: true});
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
                showIdle();
                if (getCourseId() > 1) {
                    load({cascadeOnly: true, resetLearner: true});
                }
            });
        }
        const department = root.querySelector('[data-filter="department"]');
        if (department) {
            department.addEventListener('change', function() {
                if (suppressChange) {
                    return;
                }
                showIdle();
                if (getCourseId() > 1) {
                    load({cascadeOnly: true, resetLearner: true});
                }
            });
        }
        const activitytype = root.querySelector('[data-filter="activitytype"]');
        if (activitytype) {
            activitytype.addEventListener('change', function() {
                if (!suppressChange) {
                    showIdle();
                }
            });
        }
        const completionstatus = root.querySelector('[data-filter="completionstatus"]');
        if (completionstatus) {
            completionstatus.addEventListener('change', function() {
                if (!suppressChange) {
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
            const th = e.target.closest('th[data-sort]');
            if (th && root.contains(th)) {
                const key = th.getAttribute('data-sort');
                if (key === sortKey) {
                    sortDir = sortDir === 'asc' ? 'desc' : 'asc';
                } else {
                    sortKey = key;
                    sortDir = (key === 'activity' || key === 'type' || key === 'status') ? 'asc' : 'desc';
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
