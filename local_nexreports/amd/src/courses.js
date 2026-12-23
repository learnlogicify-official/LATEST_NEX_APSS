/**
 * NexReports All Courses Summary — KPIs, course cards, learner popup.
 *
 * @module     local_nexreports/courses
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

    const formatWhen = function(ts) {
        const n = Number(ts) || 0;
        if (!n) {
            return '—';
        }
        try {
            return new Date(n * 1000).toLocaleDateString(undefined, {
                year: 'numeric', month: 'short', day: 'numeric'
            });
        } catch (e) {
            return '—';
        }
    };

    const drill = function(url) {
        return '<a class="nxr-drill" href="' + esc(url) + '" title="Open report" aria-label="Open report">' +
            '<span class="nxr-drill__icon" aria-hidden="true"></span></a>';
    };

    const clampPct = function(n) {
        const v = Number(n) || 0;
        return Math.max(0, Math.min(100, v));
    };

    const healthTone = function(avgprogress, enrolments) {
        if (!enrolments) {
            return 'idle';
        }
        const p = clampPct(avgprogress);
        if (p < 35) {
            return 'risk';
        }
        if (p < 70) {
            return 'watch';
        }
        return 'healthy';
    };

    const progressBar = function(pct) {
        const p = clampPct(pct);
        return '<div class="nxr-acs-bar" title="' + esc(p) + '%">' +
            '<div class="nxr-acs-bar__track"><span class="nxr-acs-bar__fill" style="width:' + p + '%"></span></div>' +
            '<span class="nxr-acs-bar__label">' + esc(p) + '%</span></div>';
    };

    const statusBtn = function(root, r, status, count, cls) {
        const n = Math.max(0, Number(count) || 0);
        const titles = {
            completed: label(root, 'leg-completed', 'Completed'),
            inprogress: label(root, 'leg-inprogress', 'In progress'),
            notstarted: label(root, 'leg-notstarted', 'Not started'),
        };
        const disabled = n <= 0 ? ' disabled' : '';
        return '<button type="button" class="nxr-acs-stat nxr-acs-stat--' + esc(cls) + '"' +
            ' data-action="open-acs-learners"' +
            ' data-courseid="' + esc(r.courseid) + '"' +
            ' data-coursename="' + esc(r.name) + '"' +
            ' data-status="' + esc(status) + '"' +
            ' data-count="' + esc(n) + '"' +
            disabled +
            ' title="' + esc(titles[status] + ' — view learners') + '">' +
            '<span class="nxr-acs-stat__n">' + esc(n) + '</span>' +
            '<span class="nxr-acs-stat__l">' + esc(titles[status]) + '</span>' +
            '</button>';
    };

    const engagementBar = function(root, r) {
        const enrolled = Math.max(0, Number(r.enrolments) || 0);
        if (!enrolled) {
            return '<div class="nxr-acs-card__funnel nxr-acs-card__funnel--empty">—</div>';
        }
        const completed = Math.max(0, Number(r.completed) || 0);
        const inprogress = Math.max(0, Number(r.inprogress) || 0);
        const notstarted = Math.max(0, Number(r.notstarted) || 0);
        return '<div class="nxr-acs-card__funnel" role="group" aria-label="' +
            esc(label(root, 'col-engagement', 'Engagement')) + '">' +
            statusBtn(root, r, 'completed', completed, 'done') +
            statusBtn(root, r, 'inprogress', inprogress, 'active') +
            statusBtn(root, r, 'notstarted', notstarted, 'idle') +
            '</div>';
    };

    const healthChip = function(root, tone) {
        const map = {
            risk: label(root, 'health-risk', 'Needs attention'),
            watch: label(root, 'health-watch', 'Watch'),
            healthy: label(root, 'health-ok', 'Healthy'),
            idle: label(root, 'health-idle', 'No enrolments'),
        };
        return '<span class="nxr-acs-statuspill nxr-acs-statuspill--' + esc(tone) + '">' +
            esc(map[tone] || tone) + '</span>';
    };

    const ringStyle = function(completed, inprogress, notstarted, enrolled) {
        const e = Math.max(1, enrolled);
        const c = (Math.max(0, completed) / e) * 100;
        const i = (Math.max(0, inprogress) / e) * 100;
        const n = Math.max(0, 100 - c - i);
        return 'background: conic-gradient(' +
            '#16a34a 0 ' + c + '%, ' +
            '#f59e0b ' + c + '% ' + (c + i) + '%, ' +
            '#cbd5e1 ' + (c + i) + '% 100%)';
    };

    const selectedExclude = function(root) {
        return Array.prototype.slice.call(root.querySelectorAll('[data-exclude]:checked'))
            .map(function(el) { return el.value; })
            .filter(Boolean)
            .join(',');
    };

    const currentEnrolment = function(root) {
        const el = root.querySelector('[data-filter="enrolment"]');
        return el ? String(el.value || '').trim() : '';
    };

    const updateExcludeSummary = function(root) {
        const summary = root.querySelector('[data-region="exclude-summary"]');
        if (!summary) {
            return;
        }
        const labels = Array.prototype.slice.call(root.querySelectorAll('[data-exclude]:checked'))
            .map(function(el) {
                const span = el.parentElement && el.parentElement.querySelector('span');
                return span ? span.textContent.trim() : el.value;
            });
        const fallback = root.getAttribute('data-label-exclude') || 'Exclude';
        summary.textContent = labels.length ? labels.join(', ') : fallback;
    };

    const bindExclude = function(root) {
        const wrap = root.querySelector('[data-region="exclude-wrap"]');
        const toggle = root.querySelector('[data-region="exclude-toggle"]');
        const menu = root.querySelector('[data-region="exclude-menu"]');
        if (!wrap || !toggle || !menu) {
            return;
        }
        toggle.addEventListener('click', function(e) {
            e.preventDefault();
            const open = menu.hasAttribute('hidden');
            if (open) {
                menu.removeAttribute('hidden');
            } else {
                menu.setAttribute('hidden', 'hidden');
            }
            toggle.setAttribute('aria-expanded', open ? 'true' : 'false');
        });
        menu.addEventListener('change', function() {
            updateExcludeSummary(root);
        });
        document.addEventListener('click', function(e) {
            if (!wrap.contains(e.target)) {
                menu.setAttribute('hidden', 'hidden');
                toggle.setAttribute('aria-expanded', 'false');
            }
        });
        updateExcludeSummary(root);
    };

    const clearKpis = function(root) {
        const host = root.querySelector('[data-region="acs-kpis"]');
        if (!host) {
            return;
        }
        host.innerHTML = '';
        host.hidden = true;
    };

    const renderKpis = function(root, rows) {
        const host = root.querySelector('[data-region="acs-kpis"]');
        if (!host) {
            return;
        }
        if (!rows.length) {
            clearKpis(root);
            return;
        }
        let enrolled = 0;
        let completed = 0;
        let inprogress = 0;
        let notstarted = 0;
        let timeSum = 0;
        let progressSum = 0;
        let progressWeight = 0;
        let risk = 0;
        rows.forEach(function(r) {
            const e = Number(r.enrolments) || 0;
            enrolled += e;
            completed += Number(r.completed) || 0;
            inprogress += Number(r.inprogress) || 0;
            notstarted += Number(r.notstarted) || 0;
            timeSum += Number(r.totaltimespent) || 0;
            if (e > 0) {
                progressSum += (Number(r.avgprogress) || 0) * e;
                progressWeight += e;
            }
            if (healthTone(r.avgprogress, e) === 'risk') {
                risk += 1;
            }
        });
        const avgProgress = progressWeight ? Math.round((progressSum / progressWeight) * 10) / 10 : 0;
        const items = [
            {key: 'courses', label: label(root, 'kpi-courses', 'Courses'), value: String(rows.length)},
            {key: 'enrolled', label: label(root, 'kpi-enrolled', 'Enrolled'), value: String(enrolled)},
            {key: 'completed', label: label(root, 'kpi-completed', 'Completed'), value: String(completed)},
            {key: 'inprogress', label: label(root, 'leg-inprogress', 'In progress'), value: String(inprogress)},
            {key: 'notstarted', label: label(root, 'leg-notstarted', 'Not started'), value: String(notstarted)},
            {key: 'progress', label: label(root, 'kpi-progress', 'Avg progress'), value: avgProgress + '%'},
            {key: 'risk', label: label(root, 'kpi-risk', 'Needs attention'), value: String(risk)},
            {key: 'time', label: label(root, 'kpi-time', 'Total time spent'), value: formatDuration(timeSum)},
        ];
        host.hidden = false;
        host.innerHTML =
            '<div class="nxr-acs-stats" role="group" aria-label="' +
            esc(label(root, 'hero-title', 'How your courses are doing')) + '">' +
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
                'Tip: click a Completed / In progress / Not started number to see the learners.')) +
            '</p>';
    };

    const fillFilters = function(root, data) {
        const pill = root.querySelector('[data-region="enrolment-label"]');
        if (pill && data.enrolmentlabel) {
            pill.textContent = data.enrolmentlabel;
        }
    };

    const sortRows = function(rows, viewMode) {
        const copy = rows.slice();
        if (viewMode === 'classic') {
            copy.sort(function(a, b) {
                return String(a.name || '').localeCompare(String(b.name || ''));
            });
            return copy;
        }
        copy.sort(function(a, b) {
            const ae = Number(a.enrolments) || 0;
            const be = Number(b.enrolments) || 0;
            if (!ae && be) {
                return 1;
            }
            if (ae && !be) {
                return -1;
            }
            const ap = clampPct(a.avgprogress);
            const bp = clampPct(b.avgprogress);
            if (ap !== bp) {
                return ap - bp;
            }
            return be - ae;
        });
        return copy;
    };

    const showIdle = function(root, message) {
        const host = root.querySelector('[data-region="courses-table"]');
        const pager = root.querySelector('[data-region="pager"]');
        clearKpis(root);
        if (host) {
            host.innerHTML = '<p class="nxr-empty nxr-empty--idle">' + esc(message) + '</p>';
        }
        if (pager) {
            pager.innerHTML = '';
        }
    };

    const renderCards = function(root, rows, startIndex) {
        const start = Math.max(0, Number(startIndex) || 0);
        return '<div class="nxr-acs-cards">' +
            rows.map(function(r, i) {
                const tone = healthTone(r.avgprogress, r.enrolments);
                const enrolled = Math.max(0, Number(r.enrolments) || 0);
                const num = start + i + 1;
                const openUrl = Number(r.totalactivities) > 0 ? r.activitiesurl : r.url;
                const openLabel = Number(r.totalactivities) > 0
                    ? label(root, 'link-activities', 'Activities')
                    : label(root, 'col-course', 'Course');
                return '<article class="nxr-acs-card nxr-acs-card--' + esc(tone) + '">' +
                    '<div class="nxr-acs-card__main">' +
                    '<a class="nxr-acs-card__identity" href="' + esc(r.url) + '">' +
                    '<span class="nxr-acs-card__num">' + esc(num) + '</span>' +
                    '<span class="nxr-acs-card__title">' + esc(r.name) + '</span>' +
                    '</a>' +
                    '<a class="nxr-acs-action" href="' + esc(openUrl) + '">' + esc(openLabel) + '</a>' +
                    '</div>' +
                    '<div class="nxr-acs-card__tags">' +
                    healthChip(root, tone) +
                    (r.category ? '<span class="nxr-acs-ptag">' + esc(r.category) + '</span>' : '') +
                    '</div>' +
                    '<div class="nxr-acs-card__aside">' +
                    '<div class="nxr-acs-card__meta">' +
                    '<span title="' + esc(label(root, 'col-enrolled', 'Enrolled')) + '">' +
                    esc(enrolled) + ' ' + drill(r.completionurl) + '</span>' +
                    '<span title="' + esc(label(root, 'col-progress', 'Avg progress')) + '">' +
                    esc(clampPct(r.avgprogress)) + '%</span>' +
                    '<span title="' + esc(label(root, 'col-grade', 'Avg grade')) + '">' +
                    esc(r.avggrade) + '</span>' +
                    '<span title="' + esc(label(root, 'col-avgtime', 'Avg time')) + '">' +
                    esc(formatDuration(r.avgtimespent)) + '</span>' +
                    '</div></div>' +
                    engagementBar(root, r) +
                    '</article>';
            }).join('') +
            '</div>' +
            '<p class="nxr-acs-legend">' +
            '<span><i class="nxr-acs-dot is-done"></i>' + esc(label(root, 'leg-completed', 'Completed')) + '</span>' +
            '<span><i class="nxr-acs-dot is-active"></i>' + esc(label(root, 'leg-inprogress', 'In progress')) + '</span>' +
            '<span><i class="nxr-acs-dot is-idle"></i>' + esc(label(root, 'leg-notstarted', 'Not started')) + '</span>' +
            '</p>';
    };

    const clickableCount = function(root, r, status, count) {
        const n = Math.max(0, Number(count) || 0);
        return '<button type="button" class="nxr-acs-countbtn"' +
            ' data-action="open-acs-learners"' +
            ' data-courseid="' + esc(r.courseid) + '"' +
            ' data-coursename="' + esc(r.name) + '"' +
            ' data-status="' + esc(status) + '"' +
            ' data-count="' + esc(n) + '"' +
            (n ? '' : ' disabled') + '>' + esc(n) + '</button>';
    };

    const renderClassicTable = function(root, rows) {
        return '<div class="nxr-table-wrap nxr-table-wrap--acs"><table class="nxr-table nxr-table--acs">' +
            '<thead><tr>' +
            '<th class="nxr-col-course">Course Name</th>' +
            '<th class="nxr-col-category">Category</th>' +
            '<th class="nxr-table__num">Enrolled</th>' +
            '<th class="nxr-table__num">Completed</th>' +
            '<th class="nxr-table__num">Not<br>Started</th>' +
            '<th class="nxr-table__num">In<br>Progress</th>' +
            '<th class="nxr-table__num nxr-col-wide">At Least One<br>Activity Started</th>' +
            '<th class="nxr-table__num">Total<br>Activities</th>' +
            '<th class="nxr-table__num">Avg.<br>Progress</th>' +
            '<th class="nxr-table__num">Avg.<br>Grade</th>' +
            '<th class="nxr-table__num">Highest<br>Grade</th>' +
            '<th class="nxr-table__num">Lowest<br>Grade</th>' +
            '<th class="nxr-table__num nxr-col-time">Total<br>Time Spent</th>' +
            '<th class="nxr-table__num nxr-col-time">Avg.<br>Time Spent</th>' +
            '</tr></thead><tbody>' +
            rows.map(function(r) {
                return '<tr>' +
                    '<td class="nxr-col-course"><a href="' + esc(r.url) + '">' + esc(r.name) + '</a></td>' +
                    '<td class="nxr-col-category">' + esc(r.category) + '</td>' +
                    '<td class="nxr-table__num">' + esc(r.enrolments) + ' ' + drill(r.completionurl) + '</td>' +
                    '<td class="nxr-table__num">' + clickableCount(root, r, 'completed', r.completed) + '</td>' +
                    '<td class="nxr-table__num">' + clickableCount(root, r, 'notstarted', r.notstarted) + '</td>' +
                    '<td class="nxr-table__num">' + clickableCount(root, r, 'inprogress', r.inprogress) + '</td>' +
                    '<td class="nxr-table__num nxr-col-wide">' + esc(r.atleastoneactivitystarted) + '</td>' +
                    '<td class="nxr-table__num">' + esc(r.totalactivities) +
                        (Number(r.totalactivities) > 0 ? (' ' + drill(r.activitiesurl)) : '') + '</td>' +
                    '<td class="nxr-table__num">' + esc(r.avgprogress) + '%</td>' +
                    '<td class="nxr-table__num">' + esc(r.avggrade) + '</td>' +
                    '<td class="nxr-table__num">' + esc(r.highestgrade) + '</td>' +
                    '<td class="nxr-table__num">' + esc(r.lowestgrade) + '</td>' +
                    '<td class="nxr-table__num nxr-col-time">' + esc(formatDuration(r.totaltimespent)) + '</td>' +
                    '<td class="nxr-table__num nxr-col-time">' + esc(formatDuration(r.avgtimespent)) + '</td>' +
                    '</tr>';
            }).join('') +
            '</tbody></table></div>' +
            '<p class="nxr-acs-hint">' +
            esc(label(root, 'click-hint', 'Tip: click a Completed / In progress / Not started number to see the learners.')) +
            '</p>';
    };

    const renderTable = function(root, rows, viewMode, startIndex) {
        const host = root.querySelector('[data-region="courses-table"]');
        if (!host) {
            return;
        }
        if (!rows.length) {
            host.innerHTML = '<p class="nxr-empty">' + esc(root.getAttribute('data-label-nodata')) + '</p>';
            return;
        }
        host.innerHTML = viewMode === 'classic'
            ? renderClassicTable(root, rows)
            : renderCards(root, rows, startIndex);
    };

    const renderPager = function(root, page, pageSize, total) {
        const host = root.querySelector('[data-region="pager"]');
        const info = root.querySelector('[data-region="table-info"]');
        if (!host) {
            return;
        }
        const pages = Math.max(1, Math.ceil(total / pageSize) || 1);
        const from = total ? ((page - 1) * pageSize) + 1 : 0;
        const to = Math.min(total, page * pageSize);
        if (info) {
            info.hidden = !total;
            info.textContent = total
                ? ('Showing ' + from + '–' + to + ' of ' + total)
                : '';
        }
        host.innerHTML = '<div class="nxr-pager">' +
            '<label class="nxr-pager__size">' +
            'Rows <select data-filter="pagesize">' +
            [10, 25, 50, 100].map(function(n) {
                return '<option value="' + n + '"' + (n === pageSize ? ' selected' : '') + '>' + n + '</option>';
            }).join('') +
            '</select></label>' +
            '<button type="button" data-page="prev"' + (page <= 1 ? ' disabled' : '') + '>Prev</button>' +
            '<span class="nxr-pager__page">' + page + ' / ' + pages + '</span>' +
            '<button type="button" data-page="next"' + (page >= pages ? ' disabled' : '') + '>Next</button>' +
            '</div>';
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

    const ensureModal = function(root) {
        let modal = root.querySelector('[data-region="acs-modal"]');
        if (modal) {
            return modal;
        }
        modal = document.createElement('div');
        modal.className = 'nxr-acs-modal';
        modal.setAttribute('data-region', 'acs-modal');
        modal.setAttribute('hidden', 'hidden');
        modal.innerHTML =
            '<div class="nxr-acs-modal__backdrop" data-action="close-acs-modal"></div>' +
            '<div class="nxr-acs-modal__panel" role="dialog" aria-modal="true" aria-labelledby="nxr-acs-modal-title">' +
            '<header class="nxr-acs-modal__head">' +
            '<div><p class="nxr-acs-modal__eyebrow" data-region="acs-modal-status"></p>' +
            '<h3 id="nxr-acs-modal-title" data-region="acs-modal-title"></h3>' +
            '<p class="nxr-acs-modal__sub" data-region="acs-modal-sub"></p></div>' +
            '<button type="button" class="nxr-acs-modal__close" data-action="close-acs-modal" aria-label="Close">×</button>' +
            '</header>' +
            '<div class="nxr-acs-modal__filters">' +
            '<label class="nxr-acs-modal__filter is-college" data-region="acs-modal-college-wrap">' +
            '<span>' + esc(label(root, 'college', 'College')) + '</span>' +
            '<select data-region="acs-modal-college"></select></label>' +
            '<label class="nxr-acs-modal__filter">' +
            '<span>' + esc(label(root, 'yearofpassing', 'Year of passing')) + '</span>' +
            '<select data-region="acs-modal-year"></select></label>' +
            '<label class="nxr-acs-modal__filter is-department" data-region="acs-modal-department-wrap">' +
            '<span>' + esc(label(root, 'department', 'Department')) + '</span>' +
            '<select data-region="acs-modal-department"></select></label>' +
            '</div>' +
            '<div class="nxr-acs-modal__tools">' +
            '<input type="search" class="nxr-acs-modal__search" data-region="acs-modal-search" ' +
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
            '<div class="nxr-acs-modal__body" data-region="acs-modal-body"></div>' +
            '</div>';
        root.appendChild(modal);
        TableExport.bind(modal);
        return modal;
    };

    const closeModal = function(root) {
        const modal = root.querySelector('[data-region="acs-modal"]');
        if (modal) {
            modal.setAttribute('hidden', 'hidden');
            document.body.classList.remove('nxr-acs-modal-open');
        }
    };

    const modalFilterValues = function(modal) {
        const college = modal.querySelector('[data-region="acs-modal-college"]');
        const year = modal.querySelector('[data-region="acs-modal-year"]');
        const department = modal.querySelector('[data-region="acs-modal-department"]');
        const search = modal.querySelector('[data-region="acs-modal-search"]');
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
            url.searchParams.set('status', String(meta.status));
            url.searchParams.set('enrolment', currentEnrolment(root) || 'all');
            url.searchParams.set('exclude', selectedExclude(root));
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
            '<th class="nxr-table__num">' + esc(label(root, 'progress', 'Progress')) + '</th>' +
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
                    '<td class="nxr-table__num">' + esc(clampPct(r.progress)) + '%</td>' +
                    '<td class="nxr-table__num">' + esc(formatDuration(r.timespent)) + '</td>' +
                    '</tr>';
            }).join('') +
            '</tbody></table></div>';
    };

    const paintModalLearners = function(root, modal, data) {
        const sub = modal.querySelector('[data-region="acs-modal-sub"]');
        const body = modal.querySelector('[data-region="acs-modal-body"]');
        const collegeWrap = modal.querySelector('[data-region="acs-modal-college-wrap"]');
        const deptWrap = modal.querySelector('[data-region="acs-modal-department-wrap"]');
        const rows = data.rows || [];
        modal._acsRows = rows;
        if (collegeWrap) {
            collegeWrap.hidden = !(Number(data.showcollege) === 1);
        }
        if (deptWrap) {
            deptWrap.hidden = Number(data.showdepartment) === 0;
        }
        fillNamedSelect(
            modal.querySelector('[data-region="acs-modal-college"]'),
            data.colleges || [],
            data.selectedinstitution || '',
            label(root, 'all-colleges', 'All colleges')
        );
        fillNamedSelect(
            modal.querySelector('[data-region="acs-modal-year"]'),
            data.years || [],
            data.selectedyear || '',
            label(root, 'all-years', 'All years')
        );
        fillNamedSelect(
            modal.querySelector('[data-region="acs-modal-department"]'),
            data.departments || [],
            data.selecteddepartment || '',
            label(root, 'all-departments', 'All departments')
        );
        if (sub) {
            sub.textContent = (data.count || rows.length) + ' ' + label(root, 'learners', 'learners');
        }
        if (body) {
            body.innerHTML = renderLearnerTable(root, rows);
        }
    };

    const loadModalLearners = function(root, modal, meta, opts) {
        opts = opts || {};
        const sub = modal.querySelector('[data-region="acs-modal-sub"]');
        const body = modal.querySelector('[data-region="acs-modal-body"]');
        const filters = modalFilterValues(modal);
        const id = (modal._acsSeq = (modal._acsSeq || 0) + 1);
        if (sub) {
            sub.textContent = label(root, 'loading-learners', 'Loading learners…');
        }
        if (body && !opts.keepBody) {
            body.innerHTML = '<div class="nxr-skeleton nxr-skeleton--table"></div>';
        }
        syncModalExport(root, modal, meta);
        Ajax.call([{
            methodname: 'local_nexreports_get_courses_summary_learners',
            args: {
                courseid: parseInt(meta.courseid, 10) || 0,
                status: String(meta.status || 'completed'),
                enrolment: currentEnrolment(root) || 'all',
                exclude: selectedExclude(root),
                limit: 2000,
                institution: filters.institution,
                year: filters.year,
                department: filters.department,
                search: filters.search,
            },
        }])[0].then(function(data) {
            if (id !== modal._acsSeq) {
                return null;
            }
            paintModalLearners(root, modal, data || {});
            syncModalExport(root, modal, meta);
            return null;
        }).catch(function(err) {
            if (id !== modal._acsSeq) {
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

    const openLearners = function(root, meta) {
        const modal = ensureModal(root);
        const title = modal.querySelector('[data-region="acs-modal-title"]');
        const statusEl = modal.querySelector('[data-region="acs-modal-status"]');
        const search = modal.querySelector('[data-region="acs-modal-search"]');
        const statusLabels = {
            completed: label(root, 'leg-completed', 'Completed'),
            inprogress: label(root, 'leg-inprogress', 'In progress'),
            notstarted: label(root, 'leg-notstarted', 'Not started'),
        };
        modal._acsMeta = meta;
        if (title) {
            title.textContent = meta.coursename || '';
        }
        if (statusEl) {
            statusEl.textContent = statusLabels[meta.status] || meta.status;
            statusEl.className = 'nxr-acs-modal__eyebrow is-' + (meta.status || 'idle');
        }
        if (search) {
            search.value = '';
        }
        ['acs-modal-college', 'acs-modal-year', 'acs-modal-department'].forEach(function(region) {
            const el = modal.querySelector('[data-region="' + region + '"]');
            if (el) {
                el.innerHTML = '<option value=""></option>';
                el.value = '';
            }
        });
        modal.removeAttribute('hidden');
        document.body.classList.add('nxr-acs-modal-open');
        loadModalLearners(root, modal, meta);
    };

    const syncViewToggle = function(root, viewMode) {
        root.querySelectorAll('[data-action="set-acs-view"]').forEach(function(btn) {
            const active = btn.getAttribute('data-view') === viewMode;
            btn.classList.toggle('is-active', active);
            btn.setAttribute('aria-pressed', active ? 'true' : 'false');
        });
    };

    const init = function() {
        const root = document.querySelector('[data-region="nxr-courses"]');
        if (!root) {
            return;
        }
        TableExport.bind(root);
        let seq = 0;
        let allRows = [];
        let page = 1;
        let pageSize = 12;
        let viewMode = 'slim'; // slim cards | classic table
        let modalSearchTimer = null;

        const paint = function() {
            const sorted = sortRows(allRows, viewMode);
            const total = sorted.length;
            const pages = Math.max(1, Math.ceil(total / pageSize) || 1);
            if (page > pages) {
                page = pages;
            }
            const start = (page - 1) * pageSize;
            renderKpis(root, allRows);
            renderTable(root, sorted.slice(start, start + pageSize), viewMode, start);
            renderPager(root, page, pageSize, total);
            syncViewToggle(root, viewMode);
        };

        const load = function() {
            const enrolmentValue = currentEnrolment(root);
            if (!enrolmentValue) {
                showIdle(
                    root,
                    root.getAttribute('data-label-select-enrolment') ||
                        'Select an enrolment period first'
                );
                return;
            }
            const id = ++seq;
            const host = root.querySelector('[data-region="courses-table"]');
            if (host) {
                host.innerHTML = '<div class="nxr-skeleton nxr-skeleton--table"></div>';
            }
            clearKpis(root);
            const search = root.querySelector('[data-filter="search"]');
            Ajax.call([{
                methodname: 'local_nexreports_get_courses_summary',
                args: {
                    enrolment: enrolmentValue,
                    exclude: selectedExclude(root),
                    search: search ? search.value : '',
                    limit: 500,
                },
            }])[0].then(function(data) {
                if (id !== seq) {
                    return null;
                }
                fillFilters(root, data);
                allRows = data.rows || [];
                page = 1;
                paint();
                try {
                    const exportBase = root.getAttribute('data-export-url') || '';
                    if (exportBase) {
                        const url = new URL(exportBase, window.location.origin);
                        url.searchParams.set('enrolment', data.enrolment || 'all');
                        url.searchParams.set('exclude', data.exclude || '');
                        url.searchParams.set('search', data.search || '');
                        TableExport.sync(root, url);
                    }
                } catch (ignore) {
                    // Export link sync must not fail the report render.
                }
                return null;
            }).catch(function(err) {
                if (id === seq && host) {
                    let detail = '';
                    if (err && typeof err === 'object') {
                        detail = err.message || err.error || err.exception || '';
                    } else if (typeof err === 'string') {
                        detail = err;
                    }
                    clearKpis(root);
                    host.innerHTML = '<p class="nxr-error">' +
                        esc(root.getAttribute('data-label-loaderror')) +
                        (detail ? '<br><span class="nxr-muted">' + esc(detail) + '</span>' : '') +
                        '</p>';
                }
            });
        };

        bindExclude(root);
        syncViewToggle(root, viewMode);
        root.addEventListener('click', function(e) {
            const closeBtn = e.target.closest('[data-action="close-acs-modal"]');
            if (closeBtn) {
                e.preventDefault();
                closeModal(root);
                return;
            }
            const learnerBtn = e.target.closest('[data-action="open-acs-learners"]');
            if (learnerBtn && !learnerBtn.disabled) {
                e.preventDefault();
                openLearners(root, {
                    courseid: learnerBtn.getAttribute('data-courseid'),
                    coursename: learnerBtn.getAttribute('data-coursename'),
                    status: learnerBtn.getAttribute('data-status'),
                    count: learnerBtn.getAttribute('data-count'),
                });
                return;
            }
            const viewBtn = e.target.closest('[data-action="set-acs-view"]');
            if (viewBtn) {
                e.preventDefault();
                const next = viewBtn.getAttribute('data-view') || 'slim';
                if (next !== viewMode) {
                    viewMode = next;
                    pageSize = viewMode === 'classic' ? 25 : 12;
                    page = 1;
                    if (allRows.length) {
                        paint();
                    } else {
                        syncViewToggle(root, viewMode);
                    }
                }
                return;
            }
            const showBtn = e.target.closest('[data-action="show-reports"]');
            if (showBtn) {
                e.preventDefault();
                load();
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
        root.addEventListener('input', function(e) {
            if (e.target && e.target.matches('[data-region="acs-modal-search"]')) {
                const modal = root.querySelector('[data-region="acs-modal"]');
                if (!modal || !modal._acsMeta) {
                    return;
                }
                window.clearTimeout(modalSearchTimer);
                modalSearchTimer = window.setTimeout(function() {
                    loadModalLearners(root, modal, modal._acsMeta);
                }, 280);
            }
        });
        root.addEventListener('change', function(e) {
            if (e.target && e.target.matches('[data-filter="pagesize"]')) {
                pageSize = parseInt(e.target.value, 10) || (viewMode === 'classic' ? 25 : 12);
                page = 1;
                paint();
                return;
            }
            if (e.target && (
                e.target.matches('[data-region="acs-modal-college"]') ||
                e.target.matches('[data-region="acs-modal-year"]') ||
                e.target.matches('[data-region="acs-modal-department"]')
            )) {
                const modal = root.querySelector('[data-region="acs-modal"]');
                if (modal && modal._acsMeta) {
                    loadModalLearners(root, modal, modal._acsMeta);
                }
            }
        });
        document.addEventListener('keydown', function(e) {
            if (e.key === 'Escape') {
                closeModal(root);
            }
        });
        showIdle(
            root,
            root.getAttribute('data-label-choose') ||
                'Choose your filters, then click Show reports.'
        );
    };

    return {init: init};
});
