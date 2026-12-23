/**
 * NexReports Course Activity Completion (overall + quiz section/question marks).
 *
 * @module     local_nexreports/course_activity_completion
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

    const reviewLink = function(url, text) {
        if (!url) {
            return '<span class="nxr-muted">—</span>';
        }
        return '<a href="' + esc(url) + '" target="_blank" rel="noopener noreferrer">' + esc(text) + '</a>';
    };

    const overallColumns = function(root) {
        return [
            {key: 'rank', label: '#', type: 'num', sortKey: 'rank'},
            {key: 'firstname', label: label(root, 'firstname', 'First name'), type: 'str', sortKey: 'firstname', link: true},
            {key: 'lastname', label: label(root, 'lastname', 'Last name'), type: 'str', sortKey: 'lastname'},
            {key: 'username', label: label(root, 'username', 'Register Number'), type: 'str', sortKey: 'username'},
            {key: 'email', label: label(root, 'email', 'Email'), type: 'str', sortKey: 'email'},
            {key: 'institution', label: label(root, 'institution', 'Institution'), type: 'str', sortKey: 'institution'},
            {key: 'department', label: label(root, 'department', 'Department'), type: 'str', sortKey: 'department'},
            {key: 'yearofpassing', label: label(root, 'yearofpassing', 'Year of passing'), type: 'str', sortKey: 'yearofpassing'},
            {key: 'completedlabel', label: label(root, 'status', 'Status'), type: 'str', sortKey: 'completedlabel'},
            {key: 'review', label: label(root, 'review', 'Review'), type: 'str', sortKey: 'attemptid', review: true},
            {key: 'completedon', label: label(root, 'completedon', 'Completed on'), type: 'time', sortKey: 'completedontime'},
            {key: 'grade', label: label(root, 'grade', 'Grade'), type: 'num', sortKey: 'gradevalue'},
            {key: 'totalmark', label: label(root, 'totalmark', 'Total mark'), type: 'num', sortKey: 'totalmarkvalue'},
            {
                key: 'gradepercent',
                label: label(root, 'gradepercent', 'Grade %'),
                type: 'num',
                sortKey: 'gradepercentvalue',
                donut: true,
            },
            {key: 'passgrade', label: label(root, 'passmark', 'Pass mark'), type: 'num', sortKey: 'passgradevalue'},
            {key: 'gradedon', label: label(root, 'gradedon', 'Graded on'), type: 'time', sortKey: 'gradedontime'},
            {key: 'firstaccess', label: label(root, 'firstaccess', 'First access'), type: 'time', sortKey: 'firstaccesstime'},
            {key: 'lastaccess', label: label(root, 'lastaccess', 'Last access'), type: 'time', sortKey: 'lastaccesstime'},
            {key: 'visits', label: label(root, 'visits', 'Visits'), type: 'num', sortKey: 'visits'},
            {key: 'timespent', label: label(root, 'timespent', 'Time spent'), type: 'num', sortKey: 'timespent', duration: true},
        ];
    };

    const marksBaseColumns = function(root) {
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
            {key: 'review', label: label(root, 'review', 'Review'), type: 'str', sortKey: 'attemptid', review: true},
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

    const buildMarksColumns = function(root, viewmode, sections, questions) {
        const cols = marksBaseColumns(root);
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

    const normalizeMarksRow = function(row) {
        const out = Object.assign({}, row);
        (row.sections || []).forEach(function(cell) {
            out['sec_' + cell.key] = cell.earned === '' ? '—' : cell.earned;
            out['sec_' + cell.key + '_num'] = cell.earnednum;
            out['sec_' + cell.key + '_url'] = cell.reviewquestionurl || '';
        });
        (row.questions || []).forEach(function(cell) {
            out['q_' + cell.key] = cell.earned === '' ? '—' : cell.earned;
            out['q_' + cell.key + '_num'] = cell.earnednum;
            out['q_' + cell.key + '_url'] = cell.reviewquestionurl || '';
        });
        return out;
    };

    const sortValue = function(row, col) {
        if (col.type === 'num' || col.type === 'time') {
            const raw = row[col.sortKey];
            const n = Number(raw);
            if (raw == null || raw === '' || Number.isNaN(n) || n < 0) {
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

    const fillActivitiesForCourse = function(select, courseid, options, selected) {
        if (!select) {
            return;
        }
        const key = String(courseid || 0);
        if (select.getAttribute('data-course') === key && select.options.length) {
            if (selected != null && select.querySelector('option[value="' + selected + '"]')) {
                select.value = String(selected);
            }
            return;
        }
        select.innerHTML = (options || []).map(function(o) {
            return '<option value="' + esc(o.id) + '" data-isquiz="' + (Number(o.isquiz) ? '1' : '0') + '">' +
                esc(o.name) + '</option>';
        }).join('');
        if (!options || !options.length) {
            select.innerHTML = '<option value="0" data-isquiz="0">—</option>';
        }
        select.setAttribute('data-course', key);
        select.value = String(selected || (options[0] && options[0].id) || 0);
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

    const selectedActivityIsQuiz = function(root) {
        const activity = root.querySelector('[data-filter="activity"]');
        if (!activity || !activity.options.length) {
            return false;
        }
        const opt = activity.options[activity.selectedIndex];
        return !!(opt && opt.getAttribute('data-isquiz') === '1');
    };

    const syncMarksViewVisibility = function(root) {
        const wrap = root.querySelector('[data-region="marks-view-wrap"]');
        if (!wrap) {
            return;
        }
        const isQuiz = selectedActivityIsQuiz(root);
        wrap.hidden = !isQuiz;
        if (!isQuiz) {
            const vm = root.querySelector('[data-filter="viewmode"]');
            if (vm) {
                vm.value = 'overall';
            }
        }
    };

    const currentViewmode = function(root) {
        if (!selectedActivityIsQuiz(root)) {
            return 'overall';
        }
        const vm = root.querySelector('[data-filter="viewmode"]');
        const v = vm ? (vm.value || 'overall') : 'overall';
        return (v === 'section' || v === 'question') ? v : 'overall';
    };

    const gradeDonut = function(row) {
        const raw = Number(row.gradepercentvalue);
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

    const clearKpis = function(root) {
        const host = root.querySelector('[data-region="cac-kpis"]');
        if (host) {
            host.hidden = true;
            host.innerHTML = '';
        }
        const avgs = root.querySelector('[data-region="section-avgs"]');
        if (avgs) {
            avgs.innerHTML = '';
        }
    };

    const renderOverallKpis = function(root, summary) {
        const host = root.querySelector('[data-region="cac-kpis"]');
        if (!host) {
            return;
        }
        summary = summary || {};
        const enrolled = Number(summary.enrolled) || 0;
        if (!enrolled) {
            clearKpis(root);
            return;
        }
        const items = [
            {key: 'enrolled', label: label(root, 'kpi-enrolled', 'Enrolled'), value: String(enrolled)},
            {key: 'completed', label: label(root, 'kpi-completed', 'Completed'), value: String(Number(summary.completed) || 0)},
            {key: 'inprogress', label: label(root, 'kpi-inprogress', 'In progress'), value: String(Number(summary.inprogress) || 0)},
            {key: 'notstarted', label: label(root, 'kpi-notstarted', 'Not started'), value: String(Number(summary.notstarted) || 0)},
            {key: 'risk', label: label(root, 'kpi-failed', 'Failed'), value: String(Number(summary.failed) || 0)},
            {
                key: 'progress',
                label: label(root, 'kpi-avggrade', 'Avg grade'),
                value: clampPct(summary.avggradepercent) + '%',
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
            esc(label(root, 'kpi-title', 'Activity completion')) + '">' +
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

    const renderAssessmentKpis = function(root, kpis) {
        const host = root.querySelector('[data-region="cac-kpis"]');
        if (!host) {
            return;
        }
        if (!kpis || !kpis.length) {
            clearKpis(root);
            return;
        }
        const keyMap = {
            learners: 'enrolled',
            finished: 'completed',
            avgpercent: 'progress',
            passrate: 'inprogress',
        };
        host.hidden = false;
        host.innerHTML =
            '<div class="nxr-acs-stats" role="group">' +
            kpis.map(function(k) {
                const css = keyMap[k.key] || 'enrolled';
                return '<div class="nxr-acs-hstat nxr-acs-hstat--' + esc(css) + '">' +
                    '<span class="nxr-acs-hstat__icon" aria-hidden="true"></span>' +
                    '<div class="nxr-acs-hstat__body">' +
                    '<strong class="nxr-acs-hstat__value">' + esc(k.value) + '</strong>' +
                    '<span class="nxr-acs-hstat__label">' + esc(k.label) + '</span>' +
                    '</div></div>';
            }).join('') +
            '</div>';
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
                '</div><div class="nxr-section-avgs__grid">' +
                questionavgs.map(function(s) {
                    const pct = s.avgpercent >= 0 ? (s.avgpercent + '%') : '—';
                    return '<div class="nxr-section-avg">' +
                        '<div class="nxr-section-avg__name">' + esc(s.sectionname) + ' · ' + esc(s.name) + '</div>' +
                        '<div class="nxr-section-avg__marks">' + esc(s.avgmark) + ' / ' + esc(s.maxmark) + '</div>' +
                        '<div class="nxr-section-avg__meta">' + esc(pct) + '</div></div>';
                }).join('') + '</div>';
            return;
        }
        if (viewmode === 'section' && sectionavgs && sectionavgs.length) {
            host.innerHTML =
                '<div class="nxr-section-avgs__title">' +
                esc(label(root, 'section-avgs', 'Section averages')) +
                '</div><div class="nxr-section-avgs__grid">' +
                sectionavgs.map(function(s) {
                    const pct = s.avgpercent >= 0 ? (s.avgpercent + '%') : '—';
                    return '<div class="nxr-section-avg">' +
                        '<div class="nxr-section-avg__name">' + esc(s.name) + '</div>' +
                        '<div class="nxr-section-avg__marks">' + esc(s.avgmark) + ' / ' + esc(s.maxmark) + '</div>' +
                        '<div class="nxr-section-avg__meta">' + esc(pct) + ' · ' + esc(s.questioncount) + ' Qs</div></div>';
                }).join('') + '</div>';
            return;
        }
        host.innerHTML = '';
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

    const overallCell = function(row, col, displayRank, root) {
        if (col.key === 'rank') {
            return String(displayRank);
        }
        if (col.review) {
            return reviewLink(row.reviewurl, label(root, 'review', 'Review'));
        }
        if (col.donut) {
            return gradeDonut(row);
        }
        if (col.duration) {
            const secs = row.timespent != null ? row.timespent : ((Number(row.timespentminutes) || 0) * 60);
            return esc(formatDuration(secs));
        }
        let value = row[col.key];
        if (value == null || value === '') {
            value = '—';
        }
        if (col.link) {
            return '<a href="' + esc(row.url) + '">' + esc(value) + '</a>';
        }
        return esc(value);
    };

    const renderOverallTable = function(root, rows, cols, sortKey, sortDir, pageStart) {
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
                return '<tr>' + cols.map(function(col) {
                    const html = overallCell(r, col, pageStart + idx + 1, root);
                    if (col.donut) {
                        return '<td class="nxr-table__num nxr-table__donut">' + html + '</td>';
                    }
                    if (col.review) {
                        return '<td>' + html + '</td>';
                    }
                    return '<td' + (col.type === 'num' || col.type === 'time' ? ' class="nxr-table__num"' : '') + '>' +
                        html + '</td>';
                }).join('') + '</tr>';
            }).join('') +
            '</tbody></table></div>';
    };

    const marksCellHtml = function(row, col, index, root) {
        if (col.key === 'rank') {
            return String(index + 1);
        }
        if (col.review) {
            return reviewLink(row.reviewurl, label(root, 'review', 'Review'));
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
            const text = row['sec_' + col.sectionKey] || '—';
            const url = row['sec_' + col.sectionKey + '_url'] || '';
            return url && text !== '—' ? reviewLink(url, text) : esc(text);
        }
        if (col.questionKey) {
            const text = row['q_' + col.questionKey] || '—';
            const url = row['q_' + col.questionKey + '_url'] || '';
            return url && text !== '—' ? reviewLink(url, text) : esc(text);
        }
        const v = row[col.key];
        return v == null || v === '' ? '—' : esc(v);
    };

    const renderMarksTable = function(root, rows, cols, sortKey, sortDir, offset, viewmode) {
        const host = root.querySelector('[data-region="report-table"]');
        if (!host) {
            return;
        }
        if (!rows.length) {
            host.innerHTML = '<p class="nxr-empty">' + esc(root.getAttribute('data-label-nodata')) + '</p>';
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
                const active = col.key === sortKey ? (' is-' + sortDir) : '';
                html += '<th rowspan="2" class="nxr-th-sort' + active + '" data-sort="' + esc(col.key) + '">' +
                    esc(col.label) + '</th>';
            });
            groups.forEach(function(g) {
                html += '<th colspan="' + g.span + '" class="nxr-th-section">' + esc(g.name) + '</th>';
            });
            html += '</tr><tr>';
            markCols.forEach(function(col) {
                const active = col.key === sortKey ? (' is-' + sortDir) : '';
                html += '<th class="nxr-th-sort nxr-th-question' + active + '" data-sort="' + esc(col.key) + '">' +
                    esc(col.label) + '</th>';
            });
            html += '</tr>';
        } else {
            html += '<tr>';
            cols.forEach(function(col) {
                const active = col.key === sortKey ? (' is-' + sortDir) : '';
                html += '<th class="nxr-th-sort' + active + '" data-sort="' + esc(col.key) + '">' +
                    esc(col.label) + '</th>';
            });
            html += '</tr>';
        }
        html += '</thead><tbody>';
        rows.forEach(function(row, i) {
            html += '<tr>';
            cols.forEach(function(col) {
                html += '<td>' + marksCellHtml(row, col, offset + i, root) + '</td>';
            });
            html += '</tr>';
        });
        html += '</tbody></table></div>';
        host.innerHTML = html;
    };

    const init = function(cfg) {
        cfg = cfg || {};
        const root = document.querySelector('[data-region="nxr-course-activity-completion"]');
        if (!root) {
            return;
        }
        TableExport.bind(root);

        const isAkshayaInstitution = function(name) {
            const n = String(name || '').toUpperCase().replace(/[^A-Z0-9]+/g, ' ').trim();
            if (!n) {
                return false;
            }
            return n.indexOf('AKSHAYA') !== -1 || n === 'ACET' || n.indexOf('ACETCBE') !== -1;
        };

        const resolveInstitution = function() {
            const filters = currentFilters();
            if (filters.institution) {
                return filters.institution;
            }
            const college = root.querySelector('[data-filter="college"]');
            if (college && college.options.length && college.selectedIndex >= 0) {
                const opt = college.options[college.selectedIndex];
                const fromOpt = (opt && (opt.value || opt.textContent)) || '';
                if (fromOpt && isAkshayaInstitution(fromOpt)) {
                    return opt.value || fromOpt.trim();
                }
            }
            return lastInstitution || institutionPrimed || '';
        };

        const buildExportUrl = function(format) {
            const filters = currentFilters();
            const marks = viewmode !== 'overall';
            const base = marks
                ? (root.getAttribute('data-assessment-export-url') || '')
                : (root.getAttribute('data-export-url') || '');
            if (!base) {
                return '';
            }
            const u = new URL(base, window.location.origin);
            u.searchParams.set('format', format || 'csv');
            u.searchParams.set('courseid', String(filters.courseid || 0));
            u.searchParams.set('cmid', String(filters.cmid || 0));
            u.searchParams.set('institution', resolveInstitution());
            u.searchParams.set('year', filters.year || '');
            u.searchParams.set('department', filters.department || '');
            u.searchParams.set('search', filters.search || '');
            if (marks) {
                u.searchParams.set('viewmode', viewmode);
            }
            return u.toString();
        };

        const suggestSubject = function() {
            const activity = root.querySelector('[data-filter="activity"]');
            if (!activity || !activity.options.length) {
                return '';
            }
            let name = activity.options[activity.selectedIndex]
                ? (activity.options[activity.selectedIndex].textContent || '')
                : '';
            name = name.replace(/\s*\([^)]*\)\s*$/, '').trim();
            name = name.replace(/\bweek\s*[-:]?\s*\d+\b/ig, '').trim();
            name = name.replace(/^[\s\-–—:]+|[\s\-–—:]+$/g, '');
            return name.toUpperCase();
        };

        const askAkshayaSubject = function(onDone) {
            let modal = root.querySelector('[data-region="akshaya-subject-modal"]');
            if (!modal) {
                modal = document.createElement('div');
                modal.className = 'nxr-akshaya-subject';
                modal.setAttribute('data-region', 'akshaya-subject-modal');
                modal.setAttribute('hidden', 'hidden');
                modal.innerHTML =
                    '<div class="nxr-akshaya-subject__backdrop" data-action="akshaya-cancel"></div>' +
                    '<div class="nxr-akshaya-subject__panel" role="dialog" aria-modal="true">' +
                    '<h3 class="nxr-akshaya-subject__title">' +
                    esc(label(root, 'akshaya-subject', 'Subject')) + '</h3>' +
                    '<p class="nxr-akshaya-subject__hint">' +
                    esc(label(root, 'akshaya-subject-prompt',
                        'Enter the subject name for the PDF title (e.g. DATA STRUCTURES)')) +
                    '</p>' +
                    '<label class="nxr-akshaya-subject__field">' +
                    '<span>' + esc(label(root, 'akshaya-subject', 'Subject')) + '</span>' +
                    '<input type="text" data-region="akshaya-subject-input" maxlength="120" autocomplete="off">' +
                    '</label>' +
                    '<p class="nxr-akshaya-subject__error" data-region="akshaya-subject-error" hidden></p>' +
                    '<div class="nxr-akshaya-subject__actions">' +
                    '<button type="button" class="nxr-btn nxr-btn--secondary" data-action="akshaya-cancel">' +
                    esc(label(root, 'akshaya-cancel', 'Cancel')) + '</button>' +
                    '<button type="button" class="nxr-btn nxr-btn--primary" data-action="akshaya-export">' +
                    esc(label(root, 'akshaya-export', 'Export PDF')) + '</button>' +
                    '</div></div>';
                root.appendChild(modal);
            }
            const input = modal.querySelector('[data-region="akshaya-subject-input"]');
            const err = modal.querySelector('[data-region="akshaya-subject-error"]');
            const finish = function(value) {
                modal.setAttribute('hidden', 'hidden');
                document.body.classList.remove('nxr-akshaya-subject-open');
                onDone(value);
            };
            const submit = function() {
                const value = (input.value || '').trim();
                if (!value) {
                    if (err) {
                        err.hidden = false;
                        err.textContent = label(root, 'akshaya-subject-required',
                            'Please enter a subject name.');
                    }
                    if (input) {
                        input.focus();
                    }
                    return;
                }
                finish(value);
            };
            modal._akshayaSubmit = submit;
            modal._akshayaCancel = function() {
                finish(null);
            };
            if (err) {
                err.hidden = true;
                err.textContent = '';
            }
            if (input) {
                input.value = suggestSubject();
            }
            modal.removeAttribute('hidden');
            document.body.classList.add('nxr-akshaya-subject-open');
            window.setTimeout(function() {
                if (input) {
                    input.focus();
                    input.select();
                }
            }, 0);
        };

        // Capture-phase: rebuild URL from live filters and force Akshaya PDF template.
        root.addEventListener('click', function(e) {
            const link = e.target.closest('[data-export-format="pdf"]');
            if (!link || !root.contains(link)) {
                return;
            }
            const institution = resolveInstitution();
            if (!isAkshayaInstitution(institution)) {
                // Still refresh href so institution/department are current for the server matcher.
                const fresh = buildExportUrl('pdf');
                if (fresh) {
                    link.href = fresh;
                }
                return;
            }
            e.preventDefault();
            e.stopPropagation();
            e.stopImmediatePropagation();
            askAkshayaSubject(function(subject) {
                if (!subject) {
                    return;
                }
                const fresh = buildExportUrl('pdf');
                if (!fresh) {
                    return;
                }
                try {
                    const u = new URL(fresh, window.location.origin);
                    u.searchParams.set('format', 'pdf');
                    u.searchParams.set('pdftemplate', 'akshaya');
                    u.searchParams.set('subject', subject);
                    u.searchParams.set('institution', institution);
                    window.location.href = u.toString();
                } catch (ignore) {
                    // ignore
                }
            });
        }, true);

        root.addEventListener('click', function(e) {
            const modal = root.querySelector('[data-region="akshaya-subject-modal"]');
            if (!modal || modal.hasAttribute('hidden')) {
                return;
            }
            if (e.target.closest('[data-action="akshaya-cancel"]')) {
                e.preventDefault();
                if (modal._akshayaCancel) {
                    modal._akshayaCancel();
                }
                return;
            }
            if (e.target.closest('[data-action="akshaya-export"]')) {
                e.preventDefault();
                if (modal._akshayaSubmit) {
                    modal._akshayaSubmit();
                }
            }
        });

        root.addEventListener('keydown', function(e) {
            const modal = root.querySelector('[data-region="akshaya-subject-modal"]');
            if (!modal || modal.hasAttribute('hidden')) {
                return;
            }
            if (e.key === 'Escape') {
                e.preventDefault();
                if (modal._akshayaCancel) {
                    modal._akshayaCancel();
                }
                return;
            }
            if (e.key === 'Enter' && e.target &&
                    e.target.getAttribute('data-region') === 'akshaya-subject-input') {
                e.preventDefault();
                if (modal._akshayaSubmit) {
                    modal._akshayaSubmit();
                }
            }
        });

        let seq = 0;
        let coursePrimed = cfg.courseid || 0;
        let cmPrimed = cfg.cmid || 0;
        let yearPrimed = cfg.year || '';
        let departmentPrimed = cfg.department || '';
        let institutionPrimed = cfg.institution || '';
        let lastInstitution = cfg.institution || '';
        let allRows = [];
        let cols = overallColumns(root);
        let viewmode = 'overall';
        let page = 1;
        let pageSize = 25;
        let sortKey = 'lastname';
        let sortDir = 'asc';
        let suppressChange = false;

        const paint = function() {
            const sorted = sortRows(allRows, cols, sortKey, sortDir);
            const total = sorted.length;
            const pages = Math.max(1, Math.ceil(total / pageSize) || 1);
            if (page > pages) {
                page = pages;
            }
            const start = (page - 1) * pageSize;
            const slice = sorted.slice(start, start + pageSize);
            if (viewmode === 'overall') {
                renderOverallTable(root, slice, cols, sortKey, sortDir, start);
            } else {
                renderMarksTable(root, slice, cols, sortKey, sortDir, start, viewmode);
            }
            renderPager(root, page, pageSize, total);
        };

        const showIdle = function(msg) {
            const host = root.querySelector('[data-region="report-table"]');
            const pager = root.querySelector('[data-region="pager"]');
            clearKpis(root);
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

        const applyCascadeSelects = function(data, keepCourse, keepCmid) {
            suppressChange = true;
            fillCourseOnce(
                root.querySelector('[data-filter="course"]'),
                data.courses,
                keepCourse != null ? keepCourse : data.selectedcourseid,
                root.getAttribute('data-label-select-course') || 'Select a course'
            );
            const activitySel = root.querySelector('[data-filter="activity"]');
            if (data.activities && data.activities.length) {
                fillActivitiesForCourse(
                    activitySel,
                    data.selectedcourseid,
                    data.activities,
                    keepCmid != null ? keepCmid : data.selectedcmid
                );
            } else if (data.quizzes && data.quizzes.length) {
                // Marks API only returns quizzes — keep a fuller list if already loaded.
                if (!activitySel || !activitySel.options.length ||
                        activitySel.getAttribute('data-course') !== String(data.selectedcourseid || 0)) {
                    fillActivitiesForCourse(
                        activitySel,
                        data.selectedcourseid,
                        data.quizzes.map(function(o) {
                            return {id: o.id, name: o.name, isquiz: 1};
                        }),
                        keepCmid != null ? keepCmid : data.selectedcmid
                    );
                } else if (activitySel && data.selectedcmid) {
                    activitySel.value = String(data.selectedcmid);
                }
            }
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
            syncMarksViewVisibility(root);
            window.setTimeout(function() {
                suppressChange = false;
            }, 0);
        };

        const clearCascadeSelects = function() {
            suppressChange = true;
            const activity = root.querySelector('[data-filter="activity"]');
            if (activity) {
                activity.removeAttribute('data-course');
                activity.innerHTML = '<option value="0" data-isquiz="0">—</option>';
            }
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
            syncMarksViewVisibility(root);
            window.setTimeout(function() {
                suppressChange = false;
            }, 0);
        };

        const currentFilters = function() {
            const course = root.querySelector('[data-filter="course"]');
            const activity = root.querySelector('[data-filter="activity"]');
            const college = root.querySelector('[data-filter="college"]');
            const year = root.querySelector('[data-filter="year"]');
            const department = root.querySelector('[data-filter="department"]');
            const search = root.querySelector('[data-filter="search"]');
            return {
                courseid: course && course.options.length
                    ? (parseInt(course.value, 10) || 0)
                    : (coursePrimed || 0),
                cmid: activity && activity.options.length
                    ? (parseInt(activity.value, 10) || 0)
                    : (cmPrimed || 0),
                institution: college ? (college.value || '') : '',
                year: year ? (year.value || '') : '',
                department: department ? (department.value || '') : '',
                search: search ? (search.value || '') : '',
            };
        };

        const syncExport = function(data) {
            try {
                if (data && data.selectedinstitution) {
                    lastInstitution = data.selectedinstitution;
                }
                const marks = viewmode !== 'overall';
                const base = marks
                    ? (root.getAttribute('data-assessment-export-url') || '')
                    : (root.getAttribute('data-export-url') || '');
                if (!base) {
                    return;
                }
                const url = new URL(base, window.location.origin);
                url.searchParams.set('courseid', String(data.selectedcourseid || 0));
                url.searchParams.set('cmid', String(data.selectedcmid || 0));
                url.searchParams.set('institution', data.selectedinstitution || '');
                url.searchParams.set('year', data.selectedyear || '');
                url.searchParams.set('department', data.selecteddepartment || '');
                url.searchParams.set('search', data.search || '');
                if (marks) {
                    url.searchParams.set('viewmode', viewmode);
                }
                TableExport.sync(root, url);
            } catch (ignore) {
                // ignore
            }
        };

        const load = function(opts) {
            opts = opts || {};
            const id = ++seq;
            const host = root.querySelector('[data-region="report-table"]');
            const filters = currentFilters();
            let courseid = filters.courseid;
            let cmid = filters.cmid;
            let yearValue = filters.year;
            let departmentValue = filters.department;
            let institutionValue = filters.institution;

            if (opts.usePrimedFilters) {
                if (cmPrimed) {
                    cmid = cmPrimed;
                }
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
                cmid = 0;
            } else if (courseid <= 1) {
                clearCascadeSelects();
                if (!opts.cascadeOnly) {
                    showIdle(root.getAttribute('data-label-select-course') || 'Select a course first');
                }
                return;
            }

            viewmode = opts.cascadeOnly || opts.primeOnly ? 'overall' : currentViewmode(root);

            if (!opts.cascadeOnly && !opts.primeOnly && host) {
                host.innerHTML = '<div class="nxr-skeleton nxr-skeleton--table"></div>';
            }

            const useMarks = !opts.primeOnly && !opts.cascadeOnly && viewmode !== 'overall';
            const request = useMarks
                ? {
                    methodname: 'local_nexreports_get_course_assessment_report',
                    args: {
                        courseid: courseid,
                        cmid: cmid,
                        search: filters.search,
                        limit: 2000,
                        year: yearValue,
                        department: departmentValue,
                        institution: institutionValue,
                        viewmode: viewmode,
                    },
                }
                : {
                    methodname: 'local_nexreports_get_course_activity_completion',
                    args: {
                        courseid: courseid,
                        cmid: cmid,
                        groupid: 0,
                        search: filters.search,
                        limit: 2000,
                        year: yearValue,
                        department: departmentValue,
                        institution: institutionValue,
                        completionstatus: 'all',
                    },
                };

            Ajax.call([request])[0].then(function(data) {
                if (id !== seq) {
                    return null;
                }
                const keepCourse = coursePrimed;
                const keepCmid = cmPrimed;
                const keepYear = yearPrimed;
                const keepDepartment = departmentPrimed;
                const keepInstitution = institutionPrimed;
                coursePrimed = 0;
                cmPrimed = 0;
                yearPrimed = '';
                departmentPrimed = '';
                institutionPrimed = '';

                if (opts.primeOnly) {
                    applyCascadeSelects(data, keepCourse || 0, keepCmid || 0);
                    const courseSel = root.querySelector('[data-filter="course"]');
                    if (courseSel && keepCourse) {
                        courseSel.value = String(keepCourse);
                        if (courseSel.value !== String(keepCourse)) {
                            courseSel.value = '0';
                        }
                    }
                    if (keepCourse > 1) {
                        if (keepCmid) {
                            cmPrimed = keepCmid;
                        }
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

                applyCascadeSelects(
                    data,
                    data.selectedcourseid,
                    opts.cascadeOnly && keepCmid ? keepCmid : data.selectedcmid
                );

                if (opts.cascadeOnly) {
                    showIdle();
                    return null;
                }

                if (useMarks) {
                    cols = buildMarksColumns(root, viewmode, data.sections || [], data.questions || []);
                    allRows = (data.rows || []).map(normalizeMarksRow);
                    renderAssessmentKpis(root, data.kpis || []);
                    renderAvgs(root, viewmode, data.sectionavgs || [], data.questionavgs || []);
                } else {
                    viewmode = 'overall';
                    cols = overallColumns(root);
                    allRows = data.rows || [];
                    renderOverallKpis(root, data.summary || null);
                    renderAvgs(root, 'overall', [], []);
                }
                if (!opts.keepPage) {
                    page = 1;
                }
                sortKey = 'lastname';
                sortDir = 'asc';
                paint();
                syncExport(data);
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
                if (suppressChange) {
                    return;
                }
                const a = root.querySelector('[data-filter="activity"]');
                const c = root.querySelector('[data-filter="college"]');
                const y = root.querySelector('[data-filter="year"]');
                const d = root.querySelector('[data-filter="department"]');
                if (a) {
                    a.removeAttribute('data-course');
                    a.innerHTML = '';
                }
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
                    load({cascadeOnly: true});
                } else {
                    clearCascadeSelects();
                }
            });
        }
        const activity = root.querySelector('[data-filter="activity"]');
        if (activity) {
            activity.addEventListener('change', function() {
                if (suppressChange) {
                    return;
                }
                syncMarksViewVisibility(root);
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
                    sortDir = 'asc';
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
