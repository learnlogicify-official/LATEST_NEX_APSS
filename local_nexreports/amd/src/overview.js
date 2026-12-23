/**
 * NexReports full-width overview (v2).
 *
 * @module     local_nexreports/overview
 * @copyright  2026 Nex Academy
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
define(['core/ajax', 'core/notification'], function(Ajax, Notification) {
    'use strict';

    const COLORS = {
        active: '#3b82f6',
        enrolments: '#1e3a8a',
        completions: '#93c5fd',
        timespent: '#2563eb'
    };

    const CHART_W = 640;
    const CHART_H = 240;
    const CHART_PAD = {t: 18, r: 16, b: 30, l: 16};

    let lastActivity = null;
    let lastTimespent = null;
    let timespentUserId = 0;
    let searchTimer = null;

    const esc = (s) => String(s == null ? '' : s)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');

    const label = (root, key, fallback) => root.getAttribute('data-label-' + key) || fallback || '';

    const fmt = (n) => {
        const v = Number(n) || 0;
        return v.toLocaleString();
    };

    const formatHM = (minutes) => {
        const m = Math.max(0, Math.round(Number(minutes) || 0));
        const h = Math.floor(m / 60);
        const mm = m % 60;
        return h + 'h ' + mm + 'm';
    };

    const changePill = (root, change) => {
        const c = Number(change) || 0;
        const abs = Math.abs(c).toFixed(Math.abs(c) % 1 ? 1 : 0);
        if (c > 0) {
            return '<span class="nxr-kpi__change is-up">' + esc(abs) + '% ' +
                esc(label(root, 'pct-up', 'Up')) + '</span>';
        }
        if (c < 0) {
            return '<span class="nxr-kpi__change is-down">' + esc(abs) + '% ' +
                esc(label(root, 'pct-down', 'Down')) + '</span>';
        }
        return '<span class="nxr-kpi__change is-flat">0%</span>';
    };

    const shortDate = (text) => {
        const raw = String(text || '');
        // Expect YYYY-MM-DD → "4 Sept"
        const m = raw.match(/^(\d{4})-(\d{2})-(\d{2})$/);
        if (!m) {
            return raw.length > 10 ? raw.slice(0, 9) + '…' : raw;
        }
        const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sept', 'Oct', 'Nov', 'Dec'];
        return String(parseInt(m[3], 10)) + ' ' + months[parseInt(m[2], 10) - 1];
    };

    const changeHtml = (kpi) => {
        if (kpi.static) {
            return '';
        }
        const c = Number(kpi.change) || 0;
        const abs = Math.abs(c).toFixed(Math.abs(c) % 1 ? 1 : 0);
        if (c > 0) {
            return '<span class="nxr-kpi__change is-up">+' + esc(abs) + '%</span>';
        }
        if (c < 0) {
            return '<span class="nxr-kpi__change is-down">' + esc(abs) + '%</span>';
        }
        return '<span class="nxr-kpi__change is-flat">0%</span>';
    };

    const renderKpis = (root, kpis) => {
        const host = root.querySelector('[data-region="kpis"]');
        if (!host) {
            return;
        }
        if (!kpis || !kpis.length) {
            host.innerHTML = '';
            return;
        }
        host.innerHTML = kpis.map(function(kpi) {
            const hint = kpi.hint ? String(kpi.hint) : '';
            return (
                '<article class="nxr-kpi nxr-kpi--' + esc(kpi.tone || 'slate') + '"' +
                    (hint ? ' title="' + esc(hint) + '"' : '') + '>' +
                    '<div class="nxr-kpi__top">' +
                        '<span class="nxr-kpi__label">' + esc(kpi.label) + '</span>' +
                        (hint ? '<span class="nxr-kpi__hint">' + esc(hint) + '</span>' : '') +
                    '</div>' +
                    '<strong class="nxr-kpi__value">' + esc(fmt(kpi.value)) + '</strong>' +
                    changeHtml(kpi) +
                '</article>'
            );
        }).join('');
    };

    let lastPopular = [];
    let lastRealtime = [];

    const renderPeople = (root, users, query) => {
        const list = root.querySelector('[data-region="realtime"]');
        const empty = root.querySelector('[data-region="realtime-empty"]');
        if (!list) {
            return;
        }
        const q = String(query == null ? '' : query).trim().toLowerCase();
        const labelsHost = root.querySelector('[data-region="popular-panel"]') || root;
        const activeLabel = labelsHost.getAttribute('data-label-active') || 'Active';
        const inactiveLabel = labelsHost.getAttribute('data-label-inactive') || 'Inactive';
        const filtered = (users || []).filter(function(u) {
            if (!q) {
                return true;
            }
            return String(u.fullname || '').toLowerCase().indexOf(q) !== -1;
        });
        if (!filtered.length) {
            list.innerHTML = '';
            if (empty) {
                empty.hidden = false;
            }
            return;
        }
        if (empty) {
            empty.hidden = true;
        }
        list.innerHTML = filtered.map(function(u) {
            const isActive = !!u.active;
            return (
                '<tr>' +
                    '<td><a href="' + esc(u.url) + '">' + esc(u.fullname) + '</a></td>' +
                    '<td>' + esc(u.onlinesince || '') + '</td>' +
                    '<td><span class="nxr-status ' + (isActive ? 'is-active' : 'is-inactive') + '">' +
                        esc(isActive ? activeLabel : inactiveLabel) +
                    '</span></td>' +
                '</tr>'
            );
        }).join('');
    };

    const renderPopular = (root, courses, query) => {
        const list = root.querySelector('[data-region="popular"]');
        const empty = root.querySelector('[data-region="popular-empty"]');
        if (!list) {
            return;
        }
        const q = String(query == null ? '' : query).trim().toLowerCase();
        const filtered = (courses || []).filter(function(c) {
            if (!q) {
                return true;
            }
            return String(c.name || '').toLowerCase().indexOf(q) !== -1;
        });
        if (!filtered.length) {
            list.innerHTML = '';
            if (empty) {
                empty.hidden = false;
            }
            return;
        }
        if (empty) {
            empty.hidden = true;
        }
        list.innerHTML = filtered.map(function(c) {
            const rank = Number(c.rank) || 0;
            const trophy = (rank >= 1 && rank <= 3)
                ? '<span class="nxr-trophy nxr-trophy--' + rank + '" aria-hidden="true"></span>'
                : '';
            return (
                '<tr>' +
                    '<td><span class="nxr-rank">' + trophy + esc(rank || '') + '</span></td>' +
                    '<td><a href="' + esc(c.url) + '">' + esc(c.name) + '</a></td>' +
                    '<td class="nxr-num">' + esc(fmt(c.enrolments)) + '</td>' +
                '</tr>'
            );
        }).join('');
    };

    const wireTableSearch = (root) => {
        const popularSearch = root.querySelector('[data-filter="popular-search"]');
        const realtimeSearch = root.querySelector('[data-filter="realtime-search"]');
        if (popularSearch) {
            popularSearch.addEventListener('input', function() {
                renderPopular(root, lastPopular, popularSearch.value);
            });
        }
        if (realtimeSearch) {
            realtimeSearch.addEventListener('input', function() {
                renderPeople(root, lastRealtime, realtimeSearch.value);
            });
        }
    };

    const sharedMax = (seriesList) => {
        let max = 1;
        (seriesList || []).forEach(function(series) {
            (series.values || []).forEach(function(v) {
                const n = Number(v) || 0;
                if (n > max) {
                    max = n;
                }
            });
        });
        return max;
    };

    const pointX = (i, n) => {
        const innerW = CHART_W - CHART_PAD.l - CHART_PAD.r;
        return CHART_PAD.l + (n <= 1 ? innerW / 2 : (i / (n - 1)) * innerW);
    };

    const pointY = (value, max) => {
        const innerH = CHART_H - CHART_PAD.t - CHART_PAD.b;
        return CHART_PAD.t + innerH - (((Number(value) || 0) / max) * innerH);
    };

    const polyline = (values, max) => {
        const n = values.length;
        if (!n) {
            return '';
        }
        return values.map(function(v, i) {
            return pointX(i, n).toFixed(1) + ',' + pointY(v, max).toFixed(1);
        }).join(' ');
    };

    const axisLabels = (labels) => {
        const n = labels.length;
        if (!n) {
            return '';
        }
        const stride = Math.max(1, Math.ceil(n / 7));
        return labels.map(function(text, i) {
            if (i % stride !== 0 && i !== n - 1) {
                return '';
            }
            const x = pointX(i, n);
            return '<text x="' + x.toFixed(1) + '" y="' + (CHART_H - 8) +
                '" text-anchor="middle" fill="#64748b" font-size="11">' +
                esc(shortDate(text)) + '</text>';
        }).join('');
    };

    const bindChartHover = (host, labels, series, formatValue) => {
        const tip = host.querySelector('.nxr-chart__tip');
        const guide = host.querySelector('.nxr-chart__guide');
        const markers = host.querySelectorAll('.nxr-chart__marker');
        if (!tip || !guide) {
            return;
        }
        const max = sharedMax(series);
        const show = function(event) {
            const rect = host.getBoundingClientRect();
            const n = (labels || []).length || 1;
            const ratio = rect.width ? (event.clientX - rect.left) / rect.width : 0;
            const index = Math.max(0, Math.min(n - 1, Math.round(ratio * (n - 1))));
            const x = pointX(index, n);
            const leftPct = (x / CHART_W) * 100;
            guide.style.left = leftPct + '%';
            tip.style.left = leftPct + '%';

            let tipTop = 100;
            Array.prototype.forEach.call(markers, function(marker, mi) {
                const seriesDef = series[mi];
                if (!seriesDef) {
                    marker.style.display = 'none';
                    return;
                }
                marker.style.display = '';
                const y = pointY((seriesDef.values || [])[index], max);
                const topPct = (y / CHART_H) * 100;
                marker.style.left = leftPct + '%';
                marker.style.top = topPct + '%';
                marker.style.color = seriesDef.color;
                tipTop = Math.min(tipTop, topPct);
            });
            tip.style.top = Math.max(6, tipTop - 14) + '%';

            let rows = '';
            series.forEach(function(s) {
                const raw = (s.values || [])[index];
                const shown = formatValue ? formatValue(raw) : fmt(raw);
                rows += '<div class="nxr-chart__tip-row">' +
                    '<span class="nxr-chart__tip-dot" style="background:' + esc(s.color) + '"></span>' +
                    '<span class="nxr-chart__tip-name">' + esc(s.name) + '</span>' +
                    '<span class="nxr-chart__tip-value">' + esc(shown) + '</span>' +
                    '</div>';
            });
            tip.innerHTML = '<div class="nxr-chart__tip-title">' + esc(shortDate(labels[index] || '')) +
                '</div>' + rows;
            host.classList.add('is-hovering');
        };
        const hide = function() {
            host.classList.remove('is-hovering');
        };
        host.onpointermove = show;
        host.onpointerleave = hide;
        host.onpointercancel = hide;
    };

    const renderMultiChart = (host, labels, series, formatValue) => {
        const max = sharedMax(series);
        const lines = series.map(function(s) {
            const pts = polyline(s.values || [], max);
            if (!pts) {
                return '';
            }
            return '<polyline fill="none" stroke="' + esc(s.color) +
                '" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" points="' +
                pts + '"></polyline>';
        }).join('');

        const markers = series.map(function() {
            return '<span class="nxr-chart__marker"></span>';
        }).join('');

        host.innerHTML =
            '<svg class="nxr-chart__svg" viewBox="0 0 ' + CHART_W + ' ' + CHART_H +
            '" preserveAspectRatio="none" role="img" focusable="false">' +
            '<line x1="' + CHART_PAD.l + '" y1="' + (CHART_H - CHART_PAD.b) +
            '" x2="' + (CHART_W - CHART_PAD.r) + '" y2="' + (CHART_H - CHART_PAD.b) +
            '" stroke="#e5e7eb"></line>' +
            lines + axisLabels(labels || []) + '</svg>' +
            '<div class="nxr-chart__overlay">' +
                '<span class="nxr-chart__guide"></span>' +
                markers +
                '<div class="nxr-chart__tip" role="status"></div>' +
            '</div>';

        bindChartHover(host, labels || [], series, formatValue);
    };

    const renderStatus = (root, activity) => {
        const summary = root.querySelector('[data-region="status-summary"]');
        const chart = root.querySelector('[data-region="status-chart"]');
        const empty = root.querySelector('[data-region="status-empty"]');
        const legend = root.querySelector('[data-region="status-legend"]');
        const updated = root.querySelector('[data-region="status-updated"]');
        if (!summary || !chart) {
            return;
        }
        if (updated) {
            updated.textContent = label(root, 'lastupdated', 'Last updated just now');
        }

        const labels = (activity && activity.labels) || [];
        const active = (activity && activity.active) || [];
        const enrolments = (activity && activity.enrolments) || [];
        const completions = (activity && activity.completions) || [];

        summary.innerHTML =
            '<div class="nxr-summary__primary">' +
                '<p class="nxr-summary__value">' + esc(fmt(activity.averageactive)) + '</p>' +
                changePill(root, activity.activechange) +
                '<p class="nxr-summary__label">' + esc(label(root, 'averageactive', 'Average active users')) + '</p>' +
            '</div>' +
            '<div class="nxr-summary__side">' +
                '<div>' + esc(label(root, 'totalactive', 'Total active users')) +
                    ': <strong>' + esc(fmt(activity.totalactive)) + '</strong></div>' +
                '<div>' + esc(label(root, 'totalenrolments', 'Total course enrolments')) +
                    ': <strong>' + esc(fmt(activity.totalenrolments)) + '</strong></div>' +
                '<div>' + esc(label(root, 'totalcompletions', 'Total course completions')) +
                    ': <strong>' + esc(fmt(activity.totalcompletions)) + '</strong></div>' +
            '</div>';

        if (!labels.length) {
            chart.innerHTML = '';
            if (legend) {
                legend.hidden = true;
            }
            if (empty) {
                empty.hidden = false;
            }
            return;
        }
        if (empty) {
            empty.hidden = true;
        }
        if (legend) {
            legend.hidden = false;
        }

        renderMultiChart(chart, labels, [
            {name: label(root, 'series-active', 'Active users'), color: COLORS.active, values: active},
            {name: label(root, 'series-enrolments', 'Course enrolment'), color: COLORS.enrolments, values: enrolments},
            {name: label(root, 'series-completions', 'Course completion'), color: COLORS.completions, values: completions}
        ]);
    };

    const renderTimespent = (root, data) => {
        const summary = root.querySelector('[data-region="timespent-summary"]');
        const chart = root.querySelector('[data-region="timespent-chart"]');
        const empty = root.querySelector('[data-region="timespent-empty"]');
        if (!summary || !chart) {
            return;
        }

        if (!data || data.available === false) {
            summary.innerHTML = '<p class="nxr-empty">' +
                esc(label(root, 'timespent-unavailable', 'Time spent needs the standard log store enabled')) +
                '</p>';
            chart.innerHTML = '';
            if (empty) {
                empty.hidden = true;
            }
            return;
        }

        summary.innerHTML =
            '<div class="nxr-summary__primary">' +
                '<p class="nxr-summary__value">' + esc(formatHM(data.average)) + '</p>' +
                changePill(root, data.change) +
                '<p class="nxr-summary__label">' + esc(label(root, 'avg-timespent', 'Average time spent / day')) + '</p>' +
            '</div>' +
            '<div class="nxr-summary__side">' +
                '<div>' + esc(label(root, 'total-timespent', 'Total time spent')) +
                    ': <strong>' + esc(formatHM(data.total)) + '</strong></div>' +
            '</div>';

        const labels = data.labels || [];
        const values = data.values || [];
        if (!labels.length) {
            chart.innerHTML = '';
            if (empty) {
                empty.hidden = false;
            }
            return;
        }
        if (empty) {
            empty.hidden = true;
        }

        renderMultiChart(chart, labels, [
            {
                name: label(root, 'series-timespent', 'Time spent'),
                color: COLORS.timespent,
                values: values
            }
        ], formatHM);
    };

    const setTimespentUserLabel = (root, name) => {
        const value = root.querySelector('[data-region="timespent-user-value"]');
        if (value) {
            value.textContent = name || label(root, 'all-users', 'All users');
        }
    };

    const loadTimespentUser = (root, days, userid) => {
        Ajax.call([{
            methodname: 'local_nexreports_get_timespent_site',
            args: {days: days, userid: userid || 0}
        }])[0].then(function(data) {
            lastTimespent = data;
            renderTimespent(root, data);
        }).catch(function(err) {
            Notification.exception(err);
        });
    };

    const fillUserOptions = (root, options) => {
        const list = root.querySelector('[data-region="timespent-user-list"]');
        if (!list) {
            return;
        }
        const allLabel = label(root, 'all-users', 'All users');
        const rows = [{id: 0, name: allLabel}].concat(options || []);
        list.innerHTML = rows.map(function(opt) {
            const selected = Number(opt.id) === Number(timespentUserId) ? ' is-selected' : '';
            return '<li class="nxr-combo__option' + selected + '" data-id="' + esc(opt.id) +
                '" data-name="' + esc(opt.name) + '">' + esc(opt.name) + '</li>';
        }).join('');
    };

    const searchUsers = (root, query) => {
        Ajax.call([{
            methodname: 'local_nexreports_search_options',
            args: {type: 'user', query: query || '', limit: 20}
        }])[0].then(function(data) {
            fillUserOptions(root, data.options || []);
        }).catch(function() {
            fillUserOptions(root, []);
        });
    };

    const wireUserCombo = (root, getDays) => {
        const combo = root.querySelector('[data-region="timespent-user"]');
        const toggle = root.querySelector('[data-region="timespent-user-toggle"]');
        const panel = root.querySelector('[data-region="timespent-user-panel"]');
        const search = root.querySelector('[data-region="timespent-user-search"]');
        const list = root.querySelector('[data-region="timespent-user-list"]');
        if (!combo || !toggle || !panel || !list) {
            return;
        }

        const close = function() {
            panel.hidden = true;
            combo.classList.remove('is-open');
            toggle.setAttribute('aria-expanded', 'false');
        };
        const open = function() {
            panel.hidden = false;
            combo.classList.add('is-open');
            toggle.setAttribute('aria-expanded', 'true');
            searchUsers(root, search ? search.value : '');
            if (search) {
                window.setTimeout(function() { search.focus(); }, 0);
            }
        };

        toggle.addEventListener('click', function(e) {
            e.preventDefault();
            if (panel.hidden) {
                open();
            } else {
                close();
            }
        });

        if (search) {
            search.addEventListener('input', function() {
                window.clearTimeout(searchTimer);
                searchTimer = window.setTimeout(function() {
                    searchUsers(root, search.value);
                }, 220);
            });
        }

        list.addEventListener('click', function(e) {
            const item = e.target.closest('.nxr-combo__option');
            if (!item) {
                return;
            }
            timespentUserId = Number(item.getAttribute('data-id')) || 0;
            setTimespentUserLabel(root, item.getAttribute('data-name'));
            close();
            loadTimespentUser(root, getDays(), timespentUserId);
        });

        document.addEventListener('click', function(e) {
            if (!combo.contains(e.target)) {
                close();
            }
        });
    };

    const DONUT_COLORS = {
        '81-100': '#1e3a8a',
        '61-80': '#2563eb',
        '41-60': '#60a5fa',
        '21-40': '#94a3b8',
        '0-20': '#e2e8f0'
    };

    let progressState = {
        courseid: 0,
        institution: '',
        year: '',
        department: ''
    };

    const fillSelect = function(select, options, selected, allLabel) {
        if (!select) {
            return;
        }
        const keep = selected == null ? '' : String(selected);
        let html = '';
        if (allLabel != null) {
            html += '<option value="">' + esc(allLabel) + '</option>';
        }
        (options || []).forEach(function(o) {
            html += '<option value="' + esc(o.id) + '">' + esc(o.name) + '</option>';
        });
        select.innerHTML = html || (allLabel != null ? '<option value="">' + esc(allLabel) + '</option>' : '');
        if (keep) {
            select.value = keep;
            if (select.value !== keep) {
                select.selectedIndex = 0;
            }
        } else {
            select.selectedIndex = 0;
        }
    };

    const renderProgressDonut = function(host, buckets, studentsLabel) {
        if (!host) {
            return;
        }
        const items = (buckets || []).map(function(b) {
            return {
                key: b.key,
                label: b.label,
                count: Number(b.count) || 0,
                color: DONUT_COLORS[b.key] || '#94a3b8'
            };
        });
        const total = items.reduce(function(sum, b) { return sum + b.count; }, 0);
        const size = 200;
        const cx = size / 2;
        const cy = size / 2;
        const r = 72;
        const stroke = 28;
        const circ = 2 * Math.PI * r;
        let offset = 0;
        let arcs = '';
        if (total <= 0) {
            arcs = '<circle cx="' + cx + '" cy="' + cy + '" r="' + r +
                '" fill="none" stroke="#e2e8f0" stroke-width="' + stroke + '"></circle>';
        } else {
            items.forEach(function(b) {
                if (b.count <= 0) {
                    return;
                }
                const len = (b.count / total) * circ;
                arcs += '<circle class="nxr-donut__seg" data-label="' + esc(b.label) +
                    '" data-count="' + esc(b.count) +
                    '" cx="' + cx + '" cy="' + cy + '" r="' + r +
                    '" fill="none" stroke="' + esc(b.color) +
                    '" stroke-width="' + stroke +
                    '" stroke-dasharray="' + len + ' ' + (circ - len) +
                    '" stroke-dashoffset="' + (-offset) +
                    '" transform="rotate(-90 ' + cx + ' ' + cy + ')"></circle>';
                offset += len;
            });
        }
        const legend = items.map(function(b) {
            return '<li class="nxr-donut__legend-item">' +
                '<span class="nxr-donut__swatch" style="background:' + esc(b.color) + '"></span>' +
                '<span class="nxr-donut__legend-label">' + esc(b.label) + '</span>' +
                '<strong class="nxr-donut__legend-count">' + esc(b.count) + ' ' +
                esc(studentsLabel || 'students') + '</strong></li>';
        }).join('');

        host.innerHTML =
            '<div class="nxr-donut__chart">' +
            '<svg viewBox="0 0 ' + size + ' ' + size + '" aria-hidden="true">' + arcs + '</svg>' +
            '<div class="nxr-donut__tip" data-region="donut-tip"></div>' +
            '</div>' +
            '<ul class="nxr-donut__legend">' + legend + '</ul>';

        const tip = host.querySelector('[data-region="donut-tip"]');
        host.querySelectorAll('.nxr-donut__seg').forEach(function(seg) {
            seg.addEventListener('mouseenter', function() {
                host.classList.add('is-hovering');
                if (tip) {
                    tip.innerHTML = '<strong>' + esc(seg.getAttribute('data-label')) + '</strong>' +
                        esc(seg.getAttribute('data-count')) + ' ' + esc(studentsLabel || 'students');
                }
            });
            seg.addEventListener('mouseleave', function() {
                host.classList.remove('is-hovering');
            });
        });
    };

    const renderCourseProgress = function(root, data) {
        const panel = root.querySelector('[data-region="course-progress"]');
        if (!panel || !data) {
            return;
        }
        const courseSel = panel.querySelector('[data-filter="progress-course"]');
        const collegeSel = panel.querySelector('[data-filter="progress-college"]');
        const yearSel = panel.querySelector('[data-filter="progress-year"]');
        const deptSel = panel.querySelector('[data-filter="progress-department"]');
        const collegeWrap = panel.querySelector('[data-region="progress-college-wrap"]');
        const deptWrap = panel.querySelector('[data-region="progress-department-wrap"]');
        const avgBox = panel.querySelector('[data-region="progress-average"]');
        const avgVal = panel.querySelector('[data-region="progress-average-value"]');
        const avgLabel = panel.querySelector('[data-region="progress-average-label"]');
        const donut = panel.querySelector('[data-region="progress-donut"]');
        const empty = panel.querySelector('[data-region="progress-empty"]');

        if (collegeWrap) {
            collegeWrap.hidden = !Number(data.showcollege);
        }
        if (deptWrap) {
            deptWrap.hidden = !Number(data.showdepartment);
        }

        fillSelect(courseSel, data.courses || [], data.selectedcourseid || 0, null);
        fillSelect(
            collegeSel,
            data.colleges || [],
            data.selectedinstitution || '',
            panel.getAttribute('data-label-all-colleges') || 'All colleges'
        );
        fillSelect(
            yearSel,
            data.years || [],
            data.selectedyear || '',
            panel.getAttribute('data-label-all-years') || 'All years'
        );
        fillSelect(
            deptSel,
            data.departments || [],
            data.selecteddepartment || '',
            panel.getAttribute('data-label-all-departments') || 'All departments'
        );

        progressState.courseid = Number(data.selectedcourseid) || 0;
        progressState.institution = data.selectedinstitution || '';
        progressState.year = data.selectedyear || '';
        progressState.department = data.selecteddepartment || '';

        const avg = Number(data.average) || 0;
        const display = avg ? Number(avg.toPrecision(2)) : 0;
        if (avgVal) {
            avgVal.textContent = display + '%';
        }
        if (avgLabel) {
            avgLabel.textContent = panel.getAttribute('data-label-average') || 'Average course progress';
        }
        if (avgBox) {
            avgBox.hidden = !progressState.courseid;
        }

        const hasData = !!data.available && progressState.courseid > 0;
        if (donut) {
            donut.hidden = !hasData;
            if (hasData) {
                renderProgressDonut(
                    donut,
                    data.buckets || [],
                    panel.getAttribute('data-label-students') || 'students'
                );
            } else {
                donut.innerHTML = '';
            }
        }
        if (empty) {
            empty.hidden = hasData;
            if (!progressState.courseid) {
                empty.textContent = panel.getAttribute('data-label-nocourseprogress') ||
                    'Select a course to see progress';
            } else if (!hasData) {
                empty.textContent = label(root, 'nodata', 'No data');
            }
        }
    };

    const loadCourseProgress = function(root) {
        const panel = root.querySelector('[data-region="course-progress"]');
        if (!panel) {
            return;
        }
        panel.classList.add('is-loading');
        Ajax.call([{
            methodname: 'local_nexreports_get_course_progress',
            args: {
                courseid: progressState.courseid || 0,
                groupid: 0,
                year: progressState.year || '',
                department: progressState.department || '',
                institution: progressState.institution || ''
            }
        }])[0].then(function(data) {
            renderCourseProgress(root, data);
            panel.classList.remove('is-loading');
        }).catch(function(err) {
            panel.classList.remove('is-loading');
            Notification.exception(err);
        });
    };

    const wireCourseProgress = function(root) {
        const panel = root.querySelector('[data-region="course-progress"]');
        if (!panel) {
            return;
        }
        const onChange = function(kind) {
            const courseSel = panel.querySelector('[data-filter="progress-course"]');
            const collegeSel = panel.querySelector('[data-filter="progress-college"]');
            const yearSel = panel.querySelector('[data-filter="progress-year"]');
            const deptSel = panel.querySelector('[data-filter="progress-department"]');
            progressState.courseid = Number(courseSel && courseSel.value) || 0;
            progressState.institution = (collegeSel && collegeSel.value) || '';
            progressState.year = (yearSel && yearSel.value) || '';
            progressState.department = (deptSel && deptSel.value) || '';
            if (kind === 'course') {
                progressState.institution = '';
                progressState.year = '';
                progressState.department = '';
            } else if (kind === 'college') {
                progressState.year = '';
                progressState.department = '';
            } else if (kind === 'year') {
                progressState.department = '';
            }
            loadCourseProgress(root);
        };
        const courseSel = panel.querySelector('[data-filter="progress-course"]');
        const collegeSel = panel.querySelector('[data-filter="progress-college"]');
        const yearSel = panel.querySelector('[data-filter="progress-year"]');
        const deptSel = panel.querySelector('[data-filter="progress-department"]');
        if (courseSel) {
            courseSel.addEventListener('change', function() { onChange('course'); });
        }
        if (collegeSel) {
            collegeSel.addEventListener('change', function() { onChange('college'); });
        }
        if (yearSel) {
            yearSel.addEventListener('change', function() { onChange('year'); });
        }
        if (deptSel) {
            deptSel.addEventListener('change', function() { onChange('department'); });
        }
    };

    const toDateInputValue = function(uts) {
        const d = new Date((Number(uts) || 0) * 1000);
        if (!uts || Number.isNaN(d.getTime())) {
            const now = new Date();
            const y = now.getFullYear();
            const m = String(now.getMonth() + 1).padStart(2, '0');
            const day = String(now.getDate()).padStart(2, '0');
            return y + '-' + m + '-' + day;
        }
        const y = d.getFullYear();
        const m = String(d.getMonth() + 1).padStart(2, '0');
        const day = String(d.getDate()).padStart(2, '0');
        return y + '-' + m + '-' + day;
    };

    const dateInputToUnix = function(value) {
        const raw = String(value || '').trim();
        const m = raw.match(/^(\d{4})-(\d{2})-(\d{2})$/);
        if (!m) {
            return 0;
        }
        const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]), 0, 0, 0, 0);
        return Math.floor(d.getTime() / 1000);
    };

    const renderDailyBars = function(host, labels, values) {
        if (!host) {
            return;
        }
        const vals = (values || []).map(function(v) { return Number(v) || 0; });
        const labs = labels || [];
        const max = Math.max(1, ...vals);
        const w = 640;
        const h = 180;
        const pad = {t: 12, r: 8, b: 28, l: 8};
        const innerW = w - pad.l - pad.r;
        const innerH = h - pad.t - pad.b;
        const n = Math.max(vals.length, 1);
        const gap = 2;
        const barW = Math.max(2, (innerW - gap * (n - 1)) / n);
        let bars = '';
        vals.forEach(function(v, i) {
            const bh = Math.max(0, (v / max) * innerH);
            const x = pad.l + i * (barW + gap);
            const y = pad.t + innerH - bh;
            // Invisible full-height hit target so empty hours still receive hover.
            bars += '<rect class="nxr-chart__bar-hit" x="' + x + '" y="' + pad.t +
                '" width="' + barW + '" height="' + innerH +
                '" fill="rgba(0,0,0,0.001)" data-index="' + i +
                '" data-label="' + esc(labs[i] || '') +
                '" data-value="' + esc(v) + '"></rect>';
            bars += '<rect class="nxr-chart__bar" data-index="' + i + '" x="' + x + '" y="' + y +
                '" width="' + barW + '" height="' + Math.max(bh, v > 0 ? 2 : 0) + '"></rect>';
        });
        let ticks = '';
        [0, 6, 12, 18, 23].forEach(function(i) {
            if (!labs[i]) {
                return;
            }
            const x = pad.l + i * (barW + gap) + barW / 2;
            ticks += '<text x="' + x + '" y="' + (h - 8) +
                '" text-anchor="middle" class="nxr-chart__tick">' + esc(labs[i]) + '</text>';
        });
        host.innerHTML =
            '<svg class="nxr-chart__svg" viewBox="0 0 ' + w + ' ' + h +
            '" preserveAspectRatio="none" aria-hidden="true">' + bars + ticks + '</svg>' +
            '<div class="nxr-chart__tip" data-region="daily-tip"></div>';

        const tip = host.querySelector('[data-region="daily-tip"]');
        const showTip = function(barHit, clientX) {
            if (!tip || !barHit) {
                return;
            }
            const rect = host.getBoundingClientRect();
            const left = Math.max(8, Math.min(rect.width - 120, clientX - rect.left - 40));
            tip.style.left = left + 'px';
            tip.style.top = '8px';
            tip.innerHTML = '<div class="nxr-chart__tip-title">' + esc(barHit.getAttribute('data-label')) +
                '</div><div class="nxr-chart__tip-row"><span class="nxr-chart__tip-value">' +
                esc(barHit.getAttribute('data-value')) + '</span></div>';
            host.classList.add('is-hovering');
            const idx = barHit.getAttribute('data-index');
            host.querySelectorAll('.nxr-chart__bar').forEach(function(bar) {
                bar.classList.toggle('is-active', bar.getAttribute('data-index') === idx);
            });
        };
        const hideTip = function() {
            host.classList.remove('is-hovering');
            host.querySelectorAll('.nxr-chart__bar.is-active').forEach(function(bar) {
                bar.classList.remove('is-active');
            });
        };
        host.onpointermove = function(event) {
            const hit = event.target && event.target.closest
                ? event.target.closest('.nxr-chart__bar-hit')
                : null;
            if (hit) {
                showTip(hit, event.clientX);
            }
        };
        host.onpointerleave = hideTip;
        host.onpointercancel = hideTip;
    };

    const setDailySkeleton = function(panel, loading) {
        if (!panel) {
            return;
        }
        const body = panel.querySelector('[data-region="daily-body"]');
        const skeleton = panel.querySelector('[data-region="daily-skeleton"]');
        panel.classList.toggle('is-loading', !!loading);
        if (body) {
            body.hidden = !!loading;
        }
        if (skeleton) {
            skeleton.hidden = !loading;
        }
    };

    const renderDailyActivity = function(root, data) {
        const panel = root.querySelector('[data-region="daily-activity"]');
        if (!panel || !data) {
            return;
        }
        const dayInput = panel.querySelector('[data-filter="daily-day"]');
        const stats = panel.querySelector('[data-region="daily-stats"]');
        const chart = panel.querySelector('[data-region="daily-chart"]');
        const empty = panel.querySelector('[data-region="daily-empty"]');
        if (dayInput && data.daystart) {
            dayInput.value = toDateInputValue(data.daystart);
        }
        const cards = [
            ['registrations', data.registrations],
            ['enrolments', data.enrolments],
            ['coursecompletions', data.coursecompletions],
            ['activitycompletions', data.activitycompletions],
            ['visits', data.visits],
            ['learners', data.onlinelearners],
            ['teachers', data.onlineteachers]
        ];
        if (stats) {
            stats.innerHTML = cards.map(function(pair) {
                return '<div class="nxr-stat">' +
                    '<strong class="nxr-stat__value">' + esc(fmt(pair[1])) + '</strong>' +
                    '<span class="nxr-stat__label">' +
                    esc(panel.getAttribute('data-label-' + pair[0]) || pair[0]) +
                    '</span></div>';
            }).join('');
        }
        const hasChart = (data.visitsbyhour || []).some(function(v) { return Number(v) > 0; });
        if (chart) {
            chart.hidden = false;
            renderDailyBars(chart, data.labels || [], data.visitsbyhour || []);
        }
        if (empty) {
            empty.hidden = hasChart || Number(data.visits) > 0 || Number(data.registrations) > 0 ||
                Number(data.enrolments) > 0;
        }
        setDailySkeleton(panel, false);
    };

    const loadDailyActivity = function(root) {
        const panel = root.querySelector('[data-region="daily-activity"]');
        if (!panel) {
            return;
        }
        const dayInput = panel.querySelector('[data-filter="daily-day"]');
        const daystart = dayInput ? dateInputToUnix(dayInput.value) : 0;
        setDailySkeleton(panel, true);
        Ajax.call([{
            methodname: 'local_nexreports_get_daily_activity',
            args: {daystart: daystart}
        }])[0].then(function(data) {
            renderDailyActivity(root, data);
        }).catch(function(err) {
            setDailySkeleton(panel, false);
            Notification.exception(err);
        });
    };

    const renderInactiveUsers = function(root, data) {
        const panel = root.querySelector('[data-region="inactive-users"]');
        if (!panel || !data) {
            return;
        }
        const monthsSel = panel.querySelector('[data-filter="inactive-months"]');
        const list = panel.querySelector('[data-region="inactive-rows"]');
        const empty = panel.querySelector('[data-region="inactive-empty"]');
        if (monthsSel && String(data.months) !== '' && monthsSel.value !== String(data.months)) {
            monthsSel.value = String(data.months);
        }
        const rows = data.rows || [];
        if (!list) {
            return;
        }
        if (!rows.length) {
            list.innerHTML = '';
            if (empty) {
                empty.hidden = false;
            }
            return;
        }
        if (empty) {
            empty.hidden = true;
        }
        list.innerHTML = rows.map(function(r) {
            return '<tr>' +
                '<td>' + esc(r.rank) + '</td>' +
                '<td><a href="' + esc(r.url) + '">' + esc(r.fullname) + '</a></td>' +
                '<td>' + esc(r.email) + '</td>' +
                '</tr>';
        }).join('');
    };

    let inactiveSearchTimer = null;
    const loadInactiveUsers = function(root) {
        const panel = root.querySelector('[data-region="inactive-users"]');
        if (!panel) {
            return;
        }
        const monthsSel = panel.querySelector('[data-filter="inactive-months"]');
        const searchInput = panel.querySelector('[data-filter="inactive-search"]');
        const months = monthsSel ? Number(monthsSel.value) : 1;
        const search = searchInput ? String(searchInput.value || '').trim() : '';
        panel.classList.add('is-loading');
        Ajax.call([{
            methodname: 'local_nexreports_get_inactive_users',
            args: {months: months, search: search, limit: 100}
        }])[0].then(function(data) {
            renderInactiveUsers(root, data);
            panel.classList.remove('is-loading');
        }).catch(function(err) {
            panel.classList.remove('is-loading');
            Notification.exception(err);
        });
    };

    const wireDailyAndInactive = function(root) {
        const dayInput = root.querySelector('[data-filter="daily-day"]');
        if (dayInput) {
            if (!dayInput.value) {
                dayInput.value = toDateInputValue(Math.floor(Date.now() / 1000));
            }
            dayInput.addEventListener('change', function() {
                loadDailyActivity(root);
            });
        }
        const monthsSel = root.querySelector('[data-filter="inactive-months"]');
        const searchInput = root.querySelector('[data-filter="inactive-search"]');
        if (monthsSel) {
            monthsSel.addEventListener('change', function() {
                loadInactiveUsers(root);
            });
        }
        if (searchInput) {
            searchInput.addEventListener('input', function() {
                window.clearTimeout(inactiveSearchTimer);
                inactiveSearchTimer = window.setTimeout(function() {
                    loadInactiveUsers(root);
                }, 280);
            });
        }
    };

    const load = (root, days) => {
        root.classList.add('is-loading');
        Ajax.call([{
            methodname: 'local_nexreports_get_dashboard',
            args: {days: days}
        }])[0].then(function(data) {
            renderKpis(root, data.kpis || []);
            lastRealtime = data.realtimeusers || [];
            lastPopular = data.popularcourses || [];
            const popularSearch = root.querySelector('[data-filter="popular-search"]');
            const realtimeSearch = root.querySelector('[data-filter="realtime-search"]');
            renderPeople(root, lastRealtime, realtimeSearch ? realtimeSearch.value : '');
            renderPopular(root, lastPopular, popularSearch ? popularSearch.value : '');
            lastActivity = data.activity || {};
            lastTimespent = data.timespent || {};
            // Keep selected user when switching period.
            if (timespentUserId > 0) {
                loadTimespentUser(root, days, timespentUserId);
            } else {
                renderTimespent(root, lastTimespent);
            }
            renderStatus(root, lastActivity);
            root.classList.remove('is-loading');
        }).catch(function(err) {
            root.classList.remove('is-loading');
            Notification.exception(err);
        });
    };

    const init = (cfg) => {
        const root = document.querySelector('[data-region="nxr-overview"]');
        if (!root) {
            return;
        }
        cfg = cfg || {};
        let days = Number(cfg.defaultDays) === 30 ? 30 : 7;
        timespentUserId = 0;
        setTimespentUserLabel(root, label(root, 'all-users', 'All users'));

        root.querySelectorAll('.nxr-period__btn').forEach(function(btn) {
            btn.addEventListener('click', function() {
                days = Number(btn.getAttribute('data-days')) === 30 ? 30 : 7;
                root.querySelectorAll('.nxr-period__btn').forEach(function(b) {
                    b.classList.toggle('is-active', Number(b.getAttribute('data-days')) === days);
                });
                load(root, days);
            });
        });

        wireUserCombo(root, function() { return days; });
        wireTableSearch(root);
        wireCourseProgress(root);
        wireDailyAndInactive(root);
        loadCourseProgress(root);
        loadDailyActivity(root);
        loadInactiveUsers(root);

        let resizeTimer = null;
        window.addEventListener('resize', function() {
            window.clearTimeout(resizeTimer);
            resizeTimer = window.setTimeout(function() {
                if (lastActivity) {
                    renderStatus(root, lastActivity);
                }
                if (lastTimespent) {
                    renderTimespent(root, lastTimespent);
                }
            }, 160);
        });

        load(root, days);
    };

    return {init: init};
});
