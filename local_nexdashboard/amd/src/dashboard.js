/**
 * Student dashboard — first UI + Phase 2 widgets + skeleton.
 *
 * @module     local_nexdashboard/dashboard
 * @copyright  2026 Nex Academy
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
define(['jquery', 'core/ajax', 'core/notification'], function($, Ajax, Notification) {

    const esc = (s) => String(s == null ? '' : s)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');

    let strings = {};
    let shareText = '';
    let analyticsState = {
        period: 'weekly',
        metric: 'xp',
        charts: null,
        totalXp: 0,
        totalSolved: 0,
        totalTimeMinutes: 0,
    };
    let continueState = {
        cards: [],
        page: 0,
        pageSize: 4,
    };

    const metricLabel = (metric) => {
        if (metric === 'solved') {
            return strings.problemssolved || 'Problems Solved';
        }
        if (metric === 'time') {
            return strings.timespent || 'Time Spent';
        }
        return strings.xpearned || 'XP Earned';
    };

    const totalMetricLabel = (metric) => {
        if (metric === 'solved') {
            return strings.totalproblemssolved || 'Total Problems Solved';
        }
        if (metric === 'time') {
            return strings.totaltimespent || 'Total Time Spent';
        }
        return strings.totalxpearned || 'Total XP Earned';
    };

    const formatMetricValue = (metric, value) => {
        const n = Math.round(Number(value) || 0);
        if (metric === 'time') {
            // Same display as hero Learning time (shared minute proxy).
            const h = Math.floor(n / 60);
            const m = n % 60;
            return h + 'h ' + m + 'm';
        }
        return String(n);
    };

    const niceMax = (raw) => {
        const m = Math.max(0, Number(raw) || 0);
        if (m <= 0) {
            return 100;
        }
        const pad = m * 1.15;
        const mag = Math.pow(10, Math.floor(Math.log10(pad)));
        const norm = pad / mag;
        let nice;
        if (norm <= 1) {
            nice = 1;
        } else if (norm <= 2) {
            nice = 2;
        } else if (norm <= 5) {
            nice = 5;
        } else {
            nice = 10;
        }
        return nice * mag;
    };

    const getChartBundle = () => {
        const charts = analyticsState.charts || {};
        const period = charts[analyticsState.period] || charts.weekly || {};
        // Never fall back to XP for other metrics — that is what made Problems Solved /
        // Time Spent look like XP under the wrong labels.
        if (Object.prototype.hasOwnProperty.call(period, analyticsState.metric)) {
            return period[analyticsState.metric];
        }
        return null;
    };

    const renderAnalyticsMetrics = (root) => {
        const metric = analyticsState.metric || 'xp';
        const bundle = getChartBundle();
        const avg = bundle ? Math.round(Number(bundle.avg) || 0) : 0;
        const trend = bundle ? Number(bundle.trend) || 0 : 0;

        let total = 0;
        if (metric === 'solved') {
            total = analyticsState.totalSolved || 0;
        } else if (metric === 'time') {
            total = analyticsState.totalTimeMinutes || 0;
        } else {
            total = analyticsState.totalXp || 0;
        }

        root.find('[data-region="total-metric-label"]').text(totalMetricLabel(metric));
        root.find('[data-region="total-xp"]').text(formatMetricValue(metric, total));
        root.find('[data-region="avg-xp"]').text(formatMetricValue(metric, avg));
        root.find('[data-region="avg-label"]').text(
            (bundle && bundle.avgLabel) || strings.perweek || 'Per week'
        );
        root.find('[data-region="trend"]').text((trend > 0 ? '+' : '') + trend + '%');
    };

    const formatAxisTick = (metric, value) => {
        const n = Math.round(Number(value) || 0);
        if (metric === 'time') {
            const h = Math.round(n / 60);
            return h + 'hrs';
        }
        return String(n);
    };

    const formatDelta = (metric, delta) => {
        const d = Math.round(Number(delta) || 0);
        if (!d) {
            return '';
        }
        const sign = d > 0 ? '+' : '';
        if (metric === 'time') {
            const abs = Math.abs(d);
            const h = Math.floor(abs / 60);
            const m = abs % 60;
            if (h && m) {
                return sign + h + 'h ' + m + 'm';
            }
            if (h) {
                return sign + h + 'hrs';
            }
            return sign + m + 'm';
        }
        return sign + d;
    };

    /** Smooth cubic path through points (Catmull-Rom → Bezier). */
    const smoothLinePath = (coords) => {
        if (!coords.length) {
            return '';
        }
        if (coords.length === 1) {
            return 'M' + coords[0].x.toFixed(1) + ' ' + coords[0].y.toFixed(1);
        }
        let d = 'M' + coords[0].x.toFixed(1) + ' ' + coords[0].y.toFixed(1);
        for (let i = 0; i < coords.length - 1; i++) {
            const p0 = coords[i === 0 ? 0 : i - 1];
            const p1 = coords[i];
            const p2 = coords[i + 1];
            const p3 = coords[i + 2] || p2;
            const cp1x = p1.x + (p2.x - p0.x) / 6;
            const cp1y = p1.y + (p2.y - p0.y) / 6;
            const cp2x = p2.x - (p3.x - p1.x) / 6;
            const cp2y = p2.y - (p3.y - p1.y) / 6;
            d += ' C' + cp1x.toFixed(1) + ' ' + cp1y.toFixed(1) + ',' +
                cp2x.toFixed(1) + ' ' + cp2y.toFixed(1) + ',' +
                p2.x.toFixed(1) + ' ' + p2.y.toFixed(1);
        }
        return d;
    };

    const renderChart = (root) => {
        const host = root.find('[data-region="xp-chart"]');
        const bundle = getChartBundle();
        const pts = (bundle && bundle.series) || [];
        const metric = analyticsState.metric || 'xp';

        if (!pts.length) {
            host.html('<p class="nxd-empty">' + esc(strings.chartempty || 'No data for this period yet.') + '</p>');
            return;
        }

        const values = pts.map((p) => Number(p.value != null ? p.value : p.xp) || 0);
        const maxY = niceMax(Math.max(...values, 0));
        const ticks = [0, 0.25, 0.5, 0.75, 1].map((t) => Math.round(maxY * t));

        const W = 720;
        const H = 240;
        const pad = {l: 44, r: 18, t: 22, b: 36};
        const iw = W - pad.l - pad.r;
        const ih = H - pad.t - pad.b;
        const n = pts.length;
        const xAt = (i) => pad.l + (n === 1 ? iw / 2 : (i / (n - 1)) * iw);
        const yAt = (v) => pad.t + ih - (Math.max(0, Math.min(maxY, v)) / maxY) * ih;

        const coords = pts.map((p, i) => ({
            x: xAt(i),
            y: yAt(values[i]),
            label: p.label,
            value: values[i],
            i: i,
        }));

        const line = smoothLinePath(coords);
        const baseY = pad.t + ih;
        const area = line +
            ' L' + coords[coords.length - 1].x.toFixed(1) + ' ' + baseY.toFixed(1) +
            ' L' + coords[0].x.toFixed(1) + ' ' + baseY.toFixed(1) + ' Z';

        const grid = ticks.map((t) => {
            const y = yAt(t);
            return '<line class="nxd-areachart__grid" x1="' + pad.l + '" y1="' + y +
                '" x2="' + (W - pad.r) + '" y2="' + y + '"/>' +
                '<text class="nxd-areachart__ytick" x="' + (pad.l - 8) + '" y="' + (y + 4) +
                '" text-anchor="end">' + esc(formatAxisTick(metric, t)) + '</text>';
        }).join('');

        const step = n > 10 ? Math.ceil(n / 7) : 1;
        const xticks = coords.map((c, i) => {
            if (i % step !== 0 && i !== n - 1) {
                return '';
            }
            return '<text class="nxd-areachart__xtick" x="' + c.x + '" y="' + (H - 12) +
                '" text-anchor="middle">' + esc(c.label) + '</text>';
        }).join('');

        const bars = coords.map((c) => {
            const h = Math.max(0, baseY - c.y);
            return '<rect class="nxd-areachart__bar" data-i="' + c.i + '" x="' + (c.x - 10) +
                '" y="' + c.y + '" width="20" height="' + h + '" rx="10"/>';
        }).join('');

        const dots = coords.map((c) =>
            '<circle class="nxd-areachart__dot" data-i="' + c.i + '" cx="' + c.x + '" cy="' + c.y +
            '" r="5" tabindex="0" role="img" aria-label="' + esc(c.label) + ', ' +
            esc(formatMetricValue(metric, c.value)) + '"/>'
        ).join('');

        const hits = coords.map((c) =>
            '<rect class="nxd-areachart__hit" data-i="' + c.i + '" x="' + (c.x - iw / Math.max(n, 1) / 2) +
            '" y="' + pad.t + '" width="' + Math.max(24, iw / Math.max(n, 1)) +
            '" height="' + ih + '"/>'
        ).join('');

        host.html(
            '<div class="nxd-areachart" data-metric="' + esc(metric) + '">' +
                '<svg viewBox="0 0 ' + W + ' ' + H + '" preserveAspectRatio="xMidYMid meet" class="nxd-areachart__svg" role="img">' +
                    '<defs>' +
                        '<linearGradient id="nxd-area-fill" x1="0" y1="0" x2="0" y2="1">' +
                            '<stop offset="0%" stop-color="#2563eb" stop-opacity="0.28"/>' +
                            '<stop offset="100%" stop-color="#2563eb" stop-opacity="0.02"/>' +
                        '</linearGradient>' +
                        '<linearGradient id="nxd-bar-fill" x1="0" y1="0" x2="0" y2="1">' +
                            '<stop offset="0%" stop-color="#60a5fa" stop-opacity="0.35"/>' +
                            '<stop offset="100%" stop-color="#2563eb" stop-opacity="0.08"/>' +
                        '</linearGradient>' +
                    '</defs>' +
                    grid +
                    bars +
                    '<path class="nxd-areachart__area" d="' + area + '" fill="url(#nxd-area-fill)"/>' +
                    '<path class="nxd-areachart__line" d="' + line + '" fill="none"/>' +
                    '<line class="nxd-areachart__guide" data-region="chart-guide" x1="0" y1="' + pad.t +
                        '" x2="0" y2="' + baseY + '" hidden/>' +
                    hits +
                    dots +
                    xticks +
                '</svg>' +
                '<div class="nxd-areachart__tip" data-region="chart-tooltip" hidden></div>' +
            '</div>'
        );

        const tip = host.find('[data-region="chart-tooltip"]');
        const guide = host.find('[data-region="chart-guide"]');

        const hideTip = () => {
            tip.attr('hidden', true).empty();
            guide.attr('hidden', true);
            host.find('.nxd-areachart__dot').removeClass('is-active');
            host.find('.nxd-areachart__bar').removeClass('is-active');
        };

        const showTip = (i) => {
            const c = coords[i];
            if (!c) {
                return;
            }
            const prev = i > 0 ? values[i - 1] : c.value;
            const delta = c.value - prev;
            const deltaTxt = formatDelta(metric, delta);
            const up = delta >= 0;
            tip.html(
                '<em>' + esc(c.label) + '</em>' +
                '<strong>' + esc(formatMetricValue(metric, c.value)) + '</strong>' +
                (deltaTxt
                    ? ('<span class="' + (up ? 'is-up' : 'is-down') + '">' +
                        (up ? '↗ ' : '↘ ') + esc(deltaTxt) + '</span>')
                    : '')
            ).removeAttr('hidden');

            host.find('.nxd-areachart__dot').removeClass('is-active');
            host.find('.nxd-areachart__bar').removeClass('is-active');
            host.find('.nxd-areachart__dot[data-i="' + i + '"]').addClass('is-active');
            host.find('.nxd-areachart__bar[data-i="' + i + '"]').addClass('is-active');

            guide.attr({x1: c.x, x2: c.x}).removeAttr('hidden');

            const box = host[0].getBoundingClientRect();
            const left = (c.x / W) * box.width - 52;
            const top = Math.max(4, (c.y / H) * box.height - 78);
            tip.css({
                left: Math.max(8, Math.min(box.width - 120, left)) + 'px',
                top: top + 'px',
            });
        };

        host.find('.nxd-areachart__hit, .nxd-areachart__dot').on('mouseenter focus', function() {
            showTip(parseInt($(this).attr('data-i'), 10));
        });
        host.find('.nxd-areachart').on('mouseleave', hideTip);
        host.find('.nxd-areachart__dot').on('blur', hideTip);
    };

    const refreshAnalytics = (root) => {
        renderAnalyticsMetrics(root);
        renderChart(root);
    };

    const applyLabels = (root) => {
        root.find('[data-label]').each(function() {
            const key = $(this).attr('data-label');
            if (strings[key]) {
                $(this).text(strings[key]);
            }
        });
    };

    const setLoading = (root, loading) => {
        root.toggleClass('is-loading', !!loading);
        root.toggleClass('is-error', false);
        root.attr('aria-busy', loading ? 'true' : 'false');
        const skel = root.find('[data-region="skeleton"]');
        const content = root.find('[data-region="content"]');
        const err = root.find('[data-region="error"]');
        if (loading) {
            skel.attr('aria-hidden', 'false').removeAttr('hidden');
            content.attr('hidden', true);
            err.attr('hidden', true);
        } else {
            skel.attr('aria-hidden', 'true').attr('hidden', true);
            content.removeAttr('hidden');
            err.attr('hidden', true);
        }
    };

    const setError = (root, message) => {
        root.removeClass('is-loading').addClass('is-error');
        root.attr('aria-busy', 'false');
        root.find('[data-region="skeleton"]').attr('hidden', true).attr('aria-hidden', 'true');
        root.find('[data-region="content"]').attr('hidden', true);
        root.find('[data-region="error"]').removeAttr('hidden');
        root.find('[data-region="error-message"]').text(
            message || strings.loaderror || 'Could not load the dashboard.'
        );
    };

    const continueTone = (i) => {
        const tones = ['rose', 'sky', 'butter', 'mint'];
        return tones[i % tones.length];
    };

    // Outline icons for the white source pill (course / practice / lab).
    const continueSourceIcon = (source) => {
        if (source === 'practice') {
            return '<svg class="nxd-ccard__tag-ico" viewBox="0 0 24 24" aria-hidden="true">' +
                '<path fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" ' +
                'stroke-linejoin="round" d="M8 7l-4 5 4 5M16 7l4 5-4 5M13 5l-2 14"/>' +
                '</svg>';
        }
        if (source === 'codelab') {
            return '<svg class="nxd-ccard__tag-ico" viewBox="0 0 24 24" aria-hidden="true">' +
                '<path fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" ' +
                'stroke-linejoin="round" d="M9 3h6M10 3v5.2L5.4 18.2A2 2 0 007.2 21h9.6a2 2 0 001.8-2.8L14 8.2V3"/>' +
                '<path fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" d="M8.5 14h7"/>' +
                '</svg>';
        }
        return '<svg class="nxd-ccard__tag-ico" viewBox="0 0 24 24" aria-hidden="true">' +
            '<path fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" ' +
            'stroke-linejoin="round" d="M4 5.5A2.5 2.5 0 016.5 3H12v16H6.5A2.5 2.5 0 014 16.5v-11z"/>' +
            '<path fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" ' +
            'stroke-linejoin="round" d="M20 5.5A2.5 2.5 0 0017.5 3H12v16h5.5a2.5 2.5 0 002.5-2.5v-11z"/>' +
            '</svg>';
    };

    const resolveContinuePageSize = () => 4;

    const syncContinuePageSize = (root, resetPage) => {
        const next = resolveContinuePageSize();
        if (next === continueState.pageSize) {
            return false;
        }
        const oldSize = continueState.pageSize || 4;
        const firstIndex = continueState.page * oldSize;
        continueState.pageSize = next;
        if (resetPage) {
            continueState.page = 0;
        } else {
            continueState.page = Math.floor(firstIndex / next);
        }
        return true;
    };

    const continuePageCount = () => {
        const size = continueState.pageSize || 4;
        return Math.max(1, Math.ceil((continueState.cards || []).length / size));
    };

    const updateContinueNav = (root) => {
        const total = (continueState.cards || []).length;
        const pages = continuePageCount();
        const page = Math.max(0, Math.min(continueState.page, pages - 1));
        continueState.page = page;
        const prev = root.find('[data-region="continue-prev"]');
        const next = root.find('[data-region="continue-next"]');
        const showNav = total > (continueState.pageSize || 4);
        prev.prop('disabled', !showNav || page <= 0)
            .attr('aria-label', strings.prevpage || 'Previous');
        next.prop('disabled', !showNav || page >= pages - 1)
            .attr('aria-label', strings.nextpage || 'Next');
        root.find('.nxd-continue-nav__btn').toggleClass('is-hidden', !showNav);
    };

    const paintContinuePage = (root) => {
        const grid = root.find('[data-region="continue-grid"]');
        const cards = continueState.cards || [];
        syncContinuePageSize(root, false);
        if (!cards.length) {
            grid.removeAttr('data-count');
            grid.removeAttr('data-pagesize');
            grid.html('<p class="nxd-empty">' + esc(strings.nocourses || 'Nothing to continue yet.') + '</p>');
            updateContinueNav(root);
            return;
        }
        const size = continueState.pageSize || 4;
        const pages = continuePageCount();
        continueState.page = Math.max(0, Math.min(continueState.page, pages - 1));
        const start = continueState.page * size;
        const pageCards = cards.slice(start, start + size);
        grid.attr('data-count', String(pageCards.length));
        grid.attr('data-pagesize', String(size));
        const progressLabel = strings.progress || 'Progress';
        grid.html(pageCards.map((c, i) => {
            const idx = start + i;
            const pct = Math.max(0, Math.min(100, Number(c.progress) || 0));
            const tone = continueTone(idx);
            const source = c.source || 'course';
            const badge = String(c.badge || c.source || 'Course');
            const done = Math.max(0, Number(c.completedCount) || 0);
            const total = Math.max(0, Number(c.contentCount) || 0);
            const activitiesTpl = strings.activitiesprogress || '{$a->done} / {$a->total} activities';
            const meta = total > 0
                ? activitiesTpl.replace('{$a->done}', String(done)).replace('{$a->total}', String(total))
                : (c.subtitle || '');
            return '<a class="nxd-ccard nxd-ccard--' + esc(tone) + '" href="' + esc(c.url) + '">' +
                '<div class="nxd-ccard__body">' +
                    '<span class="nxd-ccard__tag">' +
                        continueSourceIcon(source) +
                        esc(badge) +
                    '</span>' +
                    '<h3 class="nxd-ccard__title">' + esc(c.title) + '</h3>' +
                    (meta ? '<p class="nxd-ccard__meta">' + esc(meta) + '</p>' : '') +
                    '<div class="nxd-ccard__progress" aria-label="' + esc(progressLabel) + ' ' + pct + '%">' +
                        '<div class="nxd-ccard__bar" role="progressbar" aria-valuenow="' + pct +
                            '" aria-valuemin="0" aria-valuemax="100">' +
                            '<span style="width:' + pct + '%"></span>' +
                        '</div>' +
                        '<span class="nxd-ccard__pct">' + pct + '%</span>' +
                    '</div>' +
                '</div>' +
                '</a>';
        }).join(''));
        updateContinueNav(root);
    };

    const renderContinue = (root, cards) => {
        continueState.cards = Array.isArray(cards) ? cards.slice() : [];
        continueState.page = 0;
        syncContinuePageSize(root, true);
        paintContinuePage(root);
    };

    const GOAL_RING_C = 2 * Math.PI * 48;

    const setGoalRing = (root, pct) => {
        const dial = root.find('[data-region="goal-dial"]');
        const p = clampPct(pct);
        dial.attr('data-pct', String(p));
        const len = (p / 100) * GOAL_RING_C;
        dial.find('.nxd-goals__prog').css('stroke-dasharray', len.toFixed(2) + ' ' + GOAL_RING_C.toFixed(2));
    };

    const renderGoal = (root, goal, streak) => {
        if (!goal) {
            return;
        }
        const card = root.find('[data-region="goal-card"]');
        const current = Number(goal.current) || 0;
        const target = Number(goal.target) || 5;
        const pct = goal.pct != null ? goal.pct : (current / Math.max(1, target)) * 100;
        setGoalRing(root, pct);
        card.toggleClass('is-done', !!goal.done);

        root.find('[data-region="goal-status"]').html(
            'Weekly Goal: <strong data-region="goal-count">' +
            current + '/' + target + ' learning</strong>'
        );

        const longest = Number((streak && streak.longest) || 0);
        const dayWord = longest === 1
            ? (strings.streakday || '{$a} Day').replace('{$a}', String(longest))
            : (strings.streakdays || '{$a} Days').replace('{$a}', String(longest));
        root.find('[data-region="goal-longest"]').text(dayWord);
        root.find('[data-region="goal-range"]').text(goal.weekRange || '');

        const choices = goal.choices || [3, 5, 7];
        root.find('[data-region="goal-choices"]').html(choices.map((n) => {
            const active = Number(n) === Number(goal.target) ? ' is-active' : '';
            return '<button type="button" class="nxd-goals__chip' + active + '" data-goal="' + n + '">' +
                n + '</button>';
        }).join(''));
    };

    const renderStreakWeek = (root, days, weekLabels) => {
        const host = root.find('[data-region="streak-week"]');
        const labels = (weekLabels && weekLabels.length)
            ? weekLabels
            : ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
        const head = '<div class="nxd-cal__head">' + labels.map(function(l) {
            return '<span>' + esc(l) + '</span>';
        }).join('') + '</div>';
        const cells = (days || []).map(function(d) {
            if (d.empty || !d.label) {
                return '<span class="nxd-cal__cell is-empty"></span>';
            }
            let cls = 'nxd-cal__cell';
            if (d.isFuture) {
                cls += ' is-future';
            }
            if (d.inStreak) {
                cls += ' is-streak';
            }
            if (d.isToday) {
                cls += ' is-today';
            }
            if (d.active && !d.inStreak) {
                cls += ' is-active';
            }
            return '<span class="' + cls + '">' + esc(d.label) + '</span>';
        }).join('');
        host.html('<div class="nxd-cal">' + head + '<div class="nxd-cal__grid">' + cells + '</div></div>');
    };


    const polarPoint = (angle, radius, cx, cy) => ({
        x: cx + (radius * Math.cos(angle)),
        y: cy + (radius * Math.sin(angle)),
    });

    const buildSkillRadarSvg = (skills) => {
        const n = Math.max(3, skills.length);
        const size = 360;
        const cx = size / 2;
        const cy = size / 2;
        const maxR = 112;
        const labelR = maxR + 28;
        const levels = [0.25, 0.5, 0.75, 1];
        const gradId = 'nxd-sradar-grad-' + String(Date.now()).slice(-6);

        let sum = 0;
        skills.forEach((s) => {
            sum += Math.max(0, Math.min(100, Number(s.accuracy) || 0));
        });
        const avg = skills.length ? Math.round(sum / skills.length) : 0;
        const trendUp = avg >= 40;

        const rings = levels.map((level) => {
            return '<circle class="nxd-sradar__ring" cx="' + cx + '" cy="' + cy +
                '" r="' + (maxR * level).toFixed(1) + '"></circle>';
        }).join('');

        let axes = '';
        let pts = [];
        let nodes = '';
        let labels = '';
        skills.forEach((s, i) => {
            const angle = (-Math.PI / 2) + ((Math.PI * 2 * i) / n);
            const pct = Math.max(0, Math.min(100, Number(s.accuracy) || 0));
            const tip = polarPoint(angle, maxR, cx, cy);
            const val = polarPoint(angle, Math.max(8, maxR * (pct / 100)), cx, cy);
            const lab = polarPoint(angle, labelR, cx, cy);
            pts.push(val.x.toFixed(1) + ',' + val.y.toFixed(1));
            axes += '<line class="nxd-sradar__axis" x1="' + cx + '" y1="' + cy +
                '" x2="' + tip.x.toFixed(1) + '" y2="' + tip.y.toFixed(1) + '"></line>';
            nodes += '<g class="nxd-sradar__node" data-idx="' + i + '"' +
                ' data-name="' + esc(s.name) + '"' +
                ' data-pct="' + pct + '"' +
                ' data-meta="' + esc(String(s.accepted || 0) + '/' + String(s.attempts || 0)) + '"' +
                ' data-url="' + esc(s.url || '#') + '">' +
                '<circle class="nxd-sradar__hit" cx="' + val.x.toFixed(1) + '" cy="' + val.y.toFixed(1) +
                '" r="14"></circle>' +
                '<circle class="nxd-sradar__dot" cx="' + val.x.toFixed(1) + '" cy="' + val.y.toFixed(1) +
                '" r="4.5"></circle>' +
                '</g>';
            const anchor = Math.abs(Math.cos(angle)) < 0.35 ? 'middle'
                : (Math.cos(angle) > 0 ? 'start' : 'end');
            const dx = anchor === 'middle' ? 0 : (anchor === 'start' ? 4 : -4);
            const short = String(s.name || '').length > 14
                ? (String(s.name).slice(0, 13) + '…')
                : s.name;
            labels += '<text class="nxd-sradar__label" x="' + (lab.x + dx).toFixed(1) +
                '" y="' + lab.y.toFixed(1) + '" text-anchor="' + anchor +
                '" dominant-baseline="middle">' + esc(short) + '</text>';
        });

        const centerArrow = trendUp ? '↑' : '↓';
        const center = '<text class="nxd-sradar__center" x="' + cx + '" y="' + (cy + 1) +
            '" text-anchor="middle" dominant-baseline="middle">' +
            centerArrow + ' ' + avg + '%</text>';

        return '<div class="nxd-sradar" data-region="skill-radar">' +
            '<svg class="nxd-sradar__svg" viewBox="0 0 ' + size + ' ' + size +
            '" role="img" aria-label="' + esc(strings.skillmap || 'Skill focus') + '">' +
            '<defs>' +
                '<radialGradient id="' + gradId + '" cx="50%" cy="50%" r="65%">' +
                    '<stop offset="0%" stop-color="#bfdbfe" stop-opacity="0.95"/>' +
                    '<stop offset="45%" stop-color="#60a5fa" stop-opacity="0.88"/>' +
                    '<stop offset="100%" stop-color="#2563eb" stop-opacity="0.92"/>' +
                '</radialGradient>' +
            '</defs>' +
            rings + axes +
            '<polygon class="nxd-sradar__area" points="' + pts.join(' ') +
            '" style="fill:url(#' + gradId + ')"></polygon>' +
            nodes + labels + center +
            '</svg>' +
            '<div class="nxd-sradar__tip" data-region="radar-tip" hidden></div>' +
            '</div>';
    };

    const bindSkillRadar = (root) => {
        const wrap = root.find('[data-region="skill-radar"]');
        if (!wrap.length || wrap.data('radar-bound')) {
            return;
        }
        wrap.data('radar-bound', 1);
        const tip = wrap.find('[data-region="radar-tip"]');
        const hide = () => {
            tip.attr('hidden', true).removeClass('is-on');
            wrap.find('.nxd-sradar__node.is-hot').removeClass('is-hot');
        };
        const show = (el, e) => {
            wrap.find('.nxd-sradar__node.is-hot').removeClass('is-hot');
            el.addClass('is-hot');
            tip.html(
                '<strong>' + esc(el.attr('data-name') || '') + '</strong>' +
                '<span>' + esc(el.attr('data-pct') || '0') + '% · ' +
                esc(el.attr('data-meta') || '') + ' solved</span>'
            ).removeAttr('hidden').addClass('is-on');
            const rect = wrap[0].getBoundingClientRect();
            tip.css({
                left: Math.min(rect.width - 12, Math.max(12, e.clientX - rect.left)) + 'px',
                top: Math.max(12, e.clientY - rect.top) + 'px',
            });
        };
        wrap.on('pointerenter', '.nxd-sradar__node', function(e) {
            show($(this), e);
        });
        wrap.on('pointermove', '.nxd-sradar__node', function(e) {
            if (!tip.hasClass('is-on')) {
                return;
            }
            const rect = wrap[0].getBoundingClientRect();
            tip.css({
                left: Math.min(rect.width - 12, Math.max(12, e.clientX - rect.left)) + 'px',
                top: Math.max(12, e.clientY - rect.top) + 'px',
            });
        });
        wrap.on('pointerleave', '.nxd-sradar__node', hide);
        wrap.on('click', '.nxd-sradar__node', function(e) {
            const url = $(this).attr('data-url');
            if (url && url !== '#') {
                window.location.href = url;
            }
            e.preventDefault();
        });
    };

    const renderSkills = (root, skills) => {
        const host = root.find('[data-region="skills-list"]');
        const card = root.find('[data-region="skills-card"]');
        if (!skills || !skills.length) {
            host.html('<p class="nxd-empty">' + esc(strings.skillmap_empty || '') + '</p>');
            return;
        }
        card.removeAttr('hidden');
        host.html(buildSkillRadarSvg(skills.slice(0, 5)));
        bindSkillRadar(root);
    };

    const renderTracks = (root, tracks) => {
        const card = root.find('[data-region="tracks-card"]');
        const host = root.find('[data-region="tracks-list"]');
        if (!tracks || !tracks.length) {
            if (!root.data('hascodelab')) {
                card.attr('hidden', true);
            } else {
                host.html('<p class="nxd-empty">' + esc(strings.tracks_empty || '') + '</p>');
            }
            return;
        }
        card.removeAttr('hidden');
        const tones = ['wrangling', 'eda', 'ml', 'nlp'];
        const list = tracks.slice(0, 4);
        const size = 120;
        const cx = size / 2;
        const r = 48;
        const c = 2 * Math.PI * r;
        host.html('<div class="nxd-tdonuts">' + list.map((t, i) => {
            const pct = Math.max(0, Math.min(100, Number(t.pct) || 0));
            const tone = tones.indexOf(t.key) >= 0 ? t.key : ('t' + (i % 4));
            const offset = c * (1 - (pct / 100));
            const done = Number(t.done) || 0;
            const total = Number(t.total) || 0;
            return '<a class="nxd-tdonut nxd-tdonut--' + esc(tone) + '" href="' + esc(t.url) + '"' +
                ' aria-label="' + esc(t.label) + ': ' + pct + '%">' +
                '<div class="nxd-tdonut__chart" aria-hidden="true">' +
                    '<svg viewBox="0 0 ' + size + ' ' + size + '">' +
                    '<circle class="nxd-tdonut__track" cx="' + cx + '" cy="' + cx + '" r="' + r + '"></circle>' +
                    '<circle class="nxd-tdonut__fill" cx="' + cx + '" cy="' + cx + '" r="' + r +
                    '" stroke-dasharray="' + c.toFixed(2) + '" stroke-dashoffset="' + offset.toFixed(2) +
                    '"></circle></svg>' +
                    '<span class="nxd-tdonut__pct">' + pct + '%</span>' +
                '</div>' +
                '<strong class="nxd-tdonut__name">' + esc(t.label) + '</strong>' +
                '<span class="nxd-tdonut__meta">' + esc(done) + ' / ' + esc(total) + '</span>' +
                '</a>';
        }).join('') + '</div>');
    };

    const renderStuck = (root, stuck) => {
        const card = root.find('[data-region="stuck-card"]');
        const host = root.find('[data-region="stuck-list"]');
        if (!stuck || !stuck.length) {
            card.attr('hidden', true);
            host.empty();
            return;
        }
        card.removeAttr('hidden');
        host.html(stuck.map((s) => {
            return '<div class="nxd-stuck-item">' +
                '<strong>' + esc(s.title) + '</strong>' +
                '<span>' + esc(s.detail) + '</span>' +
                '<div class="nxd-stuck-item__actions">' +
                    '<a class="nxd-welcome__cta nxd-welcome__cta--sm" href="' + esc(s.url) + '">' +
                        esc(s.cta || strings.retry || 'Retry') + '</a>' +
                    '<a class="nxd-link" href="' + esc(s.helpUrl || '#') + '">' +
                        esc(s.helpCta || strings.askforhelp || 'Ask for help') + '</a>' +
                '</div></div>';
        }).join(''));
    };

    const renderOnline = (root, online) => {
        const card = root.find('[data-region="online-card"]');
        if (!online || !online.enabled) {
            card.attr('hidden', true);
            return;
        }
        card.removeAttr('hidden');
        root.find('[data-region="online-count"]').text(String(online.count || 0));
        root.find('[data-region="online-period"]').text(
            online.period || strings.onlineperioddefault || ''
        );
        if (online.url) {
            root.find('[data-region="online-link"]').attr('href', online.url).removeAttr('hidden');
        } else {
            root.find('[data-region="online-link"]').attr('hidden', true);
        }
        const list = root.find('[data-region="online-list"]');
        const users = online.users || [];
        if (!users.length) {
            list.html('<p class="nxd-empty">' + esc(strings.onlineempty || 'No one online right now.') + '</p>');
            return;
        }
        list.html(users.map((u) => {
            const pic = u.haspicture && u.picture
                ? '<img class="nxd-online__pic" src="' + esc(u.picture) + '" alt="">'
                : '<span class="nxd-online__pic nxd-online__pic--empty" aria-hidden="true"></span>';
            const me = u.isMe ? ' is-me' : '';
            return '<a class="nxd-online__row' + me + '" href="' + esc(u.url) + '">' +
                pic +
                '<span class="nxd-online__body">' +
                    '<strong>' + esc(u.name) + '</strong>' +
                    '<em>' + esc(u.timeago) + '</em>' +
                '</span>' +
                '</a>';
        }).join(''));
    };

    const renderPeers = (root, peers, links) => {
        const card = root.find('[data-region="peers-card"]');
        if (!peers || !peers.enabled) {
            card.attr('hidden', true);
            return;
        }
        card.removeAttr('hidden');
        const title = peers.institution
            ? (strings.peers_college || '{$a} leaderboard').replace('{$a}', peers.institution)
            : (strings.peers_global || 'Overall leaderboard');
        root.find('[data-region="peers-title"]').text(title);
        const rankText = peers.rank
            ? (strings.yourrank || 'Your rank') + ': #' + peers.rank +
                (peers.total ? ' / ' + peers.total : '')
            : '';
        root.find('[data-region="peers-rank"]').text(rankText);
        root.find('[data-region="peers-link"]').attr(
            'href',
            peers.url || (links && links.overallLeaderboard) || '#'
        );
        root.find('[data-region="peers-list"]').html((peers.peers || []).map((p) => {
            return '<div class="nxd-peer' + (p.isMe ? ' is-me' : '') + '">' +
                '<span class="nxd-peer__rank">#' + esc(p.rank) + '</span>' +
                '<span class="nxd-peer__name">' + esc(p.name) + '</span>' +
                '<span class="nxd-peer__xp">' + esc(p.xp) + ' XP</span></div>';
        }).join(''));
    };

    const renderDeadlines = (root, deadlines, links) => {
        const host = root.find('[data-region="deadlines-list"]');
        root.find('[data-region="calendar-link"]').attr('href', (links && links.calendar) || '#');
        if (!deadlines || !deadlines.length) {
            host.html('<p class="nxd-empty">' + esc(strings.deadlines_empty || '') + '</p>');
            return;
        }
        const titleLbl = strings.deadlinetitle || 'Title';
        const typeLbl = strings.deadlinetype || 'Type';
        const courseLbl = strings.deadlinecourse || 'Course';
        const rows = deadlines.map((d, i) => {
            const type = d.typeLabel || d.type || '';
            const course = d.courseName || '—';
            const cta = d.cta || strings.opennow || 'Open';
            return '<tr class="nxd-dtable__row">' +
                '<td class="nxd-dtable__idx">' + (i + 1) + '</td>' +
                '<td class="nxd-dtable__title">' +
                    '<a href="' + esc(d.url) + '">' + esc(d.title) + '</a>' +
                '</td>' +
                '<td class="nxd-dtable__meta">' +
                    '<span class="nxd-dtable__ico nxd-dtable__ico--type" aria-hidden="true"></span>' +
                    esc(type) + (d.when ? ' · ' + esc(d.when) : '') +
                '</td>' +
                '<td class="nxd-dtable__course">' +
                    '<span class="nxd-dtable__avatar" aria-hidden="true">' +
                        esc((course || '?').charAt(0).toUpperCase()) +
                    '</span>' +
                    '<span>' + esc(course) + '</span>' +
                '</td>' +
                '<td class="nxd-dtable__action">' +
                    '<a class="nxd-dtable__btn" href="' + esc(d.url) + '">' + esc(cta) + '</a>' +
                '</td>' +
                '</tr>';
        }).join('');

        host.html(
            '<table class="nxd-dtable">' +
                '<thead><tr>' +
                    '<th class="nxd-dtable__idx" scope="col">#</th>' +
                    '<th scope="col">' + esc(titleLbl) + '</th>' +
                    '<th scope="col">' + esc(typeLbl) + '</th>' +
                    '<th scope="col">' + esc(courseLbl) + '</th>' +
                    '<th scope="col"><span class="sr-only">Action</span></th>' +
                '</tr></thead>' +
                '<tbody>' + rows + '</tbody>' +
            '</table>'
        );
    };

    const activitySourceLabel = (source) => {
        if (source === 'codelab') {
            return strings.codelab || 'CodeLab';
        }
        if (source === 'course') {
            return strings.courses || 'Course';
        }
        return strings.practicelabel || strings.practice || 'Practice';
    };

    const renderActivity = (root, items) => {
        const host = root.find('[data-region="activity-list"]');
        if (!items || !items.length) {
            host.html('<p class="nxd-empty">' + esc(strings.recentactivity_empty || '') + '</p>');
            return;
        }
        const okIcon = '<svg class="nxd-activity__icon" viewBox="0 0 24 24" aria-hidden="true">' +
            '<circle cx="12" cy="12" r="10" fill="currentColor"></circle>' +
            '<path d="M7.5 12.5l3 3 6-6" fill="none" stroke="#fff" stroke-width="2.2" ' +
            'stroke-linecap="round" stroke-linejoin="round"></path></svg>';
        const pendingIcon = '<svg class="nxd-activity__icon" viewBox="0 0 24 24" aria-hidden="true">' +
            '<circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" stroke-width="1.75"></circle>' +
            '</svg>';
        host.html(items.map((a) => {
            const ok = !!a.ok;
            const source = a.source || 'practice';
            const statusLabel = ok
                ? (strings.activityok || 'Accepted')
                : (strings.activityfail || 'Incomplete');
            const subParts = [activitySourceLabel(source), a.detail]
                .filter((part) => part && String(part).trim());
            const sub = subParts.map((part) => esc(part)).join(
                '<span class="nxd-activity__sep" aria-hidden="true"> · </span>'
            );
            const when = a.when ? String(a.when) : '';
            return '<a class="nxd-activity__row' + (ok ? ' is-ok' : ' is-pending') +
                '" href="' + esc(a.url) + '">' +
                '<span class="nxd-activity__body">' +
                    '<strong class="nxd-activity__title">' + esc(a.title) + '</strong>' +
                    (sub ? '<span class="nxd-activity__sub">' + sub + '</span>' : '') +
                    (when ? '<span class="nxd-activity__when">' + esc(when) + '</span>' : '') +
                '</span>' +
                '<span class="nxd-activity__status" aria-label="' + esc(statusLabel) + '">' +
                    (ok ? okIcon : pendingIcon) +
                '</span>' +
                '</a>';
        }).join(''));
    };

    const renderMonth = (root, month) => {
        if (!month) {
            return;
        }
        shareText = month.shareText || '';
        root.find('[data-region="month-label"]').text(month.label || '');
        root.find('[data-region="month-course-coding"]').text(String(month.courseCodingSolved || 0));
        root.find('[data-region="month-course-mcq"]').text(String(month.courseMcqCorrect || 0));
        root.find('[data-region="month-practice"]').text(String(month.practiceSolved || 0));
        root.find('[data-region="month-battles"]').text(String(month.battlesWon || 0));
        root.find('[data-region="month-interviews"]').text(String(month.interviewsCompleted || 0));
        root.find('[data-region="month-xp"]').text(String(month.xp || 0));
    };

    const RING_C = 2 * Math.PI * 42;

    const clampPct = (n) => Math.max(0, Math.min(100, Math.round(Number(n) || 0)));

    const setRing = (root, region, pct) => {
        const dial = root.find('[data-region="' + region + '"]');
        if (!dial.length) {
            return;
        }
        const p = clampPct(pct);
        dial.attr('data-pct', String(p));
        const len = (p / 100) * RING_C;
        dial.find('.nxd-wring__prog').css('stroke-dasharray', len.toFixed(2) + ' ' + RING_C.toFixed(2));
    };

    const formatCompact = (n) => {
        const v = Math.round(Number(n) || 0);
        if (v >= 1000000) {
            const m = v / 1000000;
            return (Math.abs(m - Math.round(m)) < 0.05 ? String(Math.round(m)) : m.toFixed(1)) + 'M';
        }
        if (v >= 1000) {
            const k = v / 1000;
            return (Math.abs(k - Math.round(k)) < 0.05 ? String(Math.round(k)) : k.toFixed(1)) + 'K';
        }
        return String(v);
    };

    const learningHoursFromMinutes = (minutes) => Math.max(0, Math.floor((Number(minutes) || 0) / 60));

    const welcomeSubText = (goalPct, hoursTarget) => {
        const tpl = strings.welcomesub
            || "You've completed {$a->pct}% of your weekly goal. Keep going to hit {$a->hours} learning hours!";
        return tpl
            .replace('{$a->pct}', String(clampPct(goalPct)))
            .replace('{$a->hours}', String(hoursTarget || 20));
    };

    const renderWelcomeRings = (root, opts) => {
        opts = opts || {};
        const streak = Number(opts.streak) || 0;
        const longest = Number(opts.longest) || 0;
        const hours = Number(opts.hours);
        const xp = Number(opts.xp) || 0;
        const hoursKnown = Number.isFinite(hours);

        root.find('[data-region="hero-streak"]').text(String(streak));
        setRing(root, 'ring-streak', (streak / Math.max(longest, streak, 7)) * 100);

        if (hoursKnown) {
            root.find('[data-region="learning-hours"]').text(String(hours));
            setRing(root, 'ring-hours', (hours / 20) * 100);
        }

        root.find('[data-region="hero-xp"]').text(formatCompact(xp));
        setRing(root, 'ring-xp', (xp / Math.max(4000, xp * 0.9 || 1)) * 100);
    };

    const render = (root, data) => {
        root.data('hascodelab', !!data.hasCodeLab);

        const firstname = (data.displayname || '').trim().split(/\s+/)[0]
            || (data.welcomeback || '').replace(/^Welcome back,\s*/i, '').replace(/\s*👋?\s*$/, '')
            || 'there';
        let welcomeName = firstname;
        if (data.welcomeback && String(data.welcomeback).indexOf('👋') !== -1) {
            welcomeName = String(data.welcomeback)
                .replace(/^Welcome back,\s*/i, '')
                .replace(/\s*👋\s*$/, '')
                .trim() || firstname;
        }
        root.find('[data-region="welcome"]').html(
            'Welcome back, <span class="nxd-welcome__name">' + esc(welcomeName) + '&nbsp;👋</span>'
        );

        const goal = data.goal || {};
        root.find('[data-region="welcome-sub"]').text(welcomeSubText(goal.pct || 0, 20));

        const links = data.links || {};
        root.find('[data-region="view-all"]').attr('href', links.mycourses || '/my/courses.php');

        if (data.learningTimePending || !data.learningTime) {
            setLearningTimeLoading(root, true);
        } else {
            setLearningTimeLoading(root, false);
        }

        renderContinue(root, data.continueCards || []);
        renderGoal(root, data.goal || null, data.streak || null);
        renderSkills(root, data.skills || []);
        renderTracks(root, data.tracks || []);
        renderStuck(root, data.stuck || []);
        renderPeers(root, data.peers || {}, data.links || {});
        renderOnline(root, data.onlineUsers || null);
        renderDeadlines(root, data.deadlines || [], data.links || {});
        renderActivity(root, data.recentActivity || []);
        renderMonth(root, data.monthSummary || null);

        const an = data.analytics || {};
        analyticsState.totalXp = an.totalXp || 0;
        analyticsState.totalSolved = an.totalSolved || 0;
        analyticsState.totalTimeMinutes = an.totalTimeMinutes || 0;
        analyticsState.charts = an.charts || null;
        // Fallback if charts missing (older payload) — seed XP only; never invent solved/time from XP.
        if (!analyticsState.charts && an.series) {
            analyticsState.charts = {
                weekly: {
                    xp: {
                        series: (an.series || []).map((p) => ({label: p.label, value: Number(p.xp) || 0})),
                        avg: an.avgPerWeek || 0,
                        trend: an.trendPct || 0,
                        avgLabel: strings.perweek || 'Per week',
                    },
                },
            };
        }
        const periodEl = root.find('[data-region="analytics-period"]');
        const metricEl = root.find('[data-region="analytics-metric"]');
        if (periodEl.length) {
            analyticsState.period = periodEl.val() || 'weekly';
        }
        if (metricEl.length) {
            analyticsState.metric = metricEl.val() || 'xp';
        }
        refreshAnalytics(root);

        const st = data.streak || {};
        const dayWord = strings.days || 'days';
        root.find('[data-region="streak-current"]').text(String(st.current || 0));
        root.find('[data-region="streak-longest-val"]').text(String(st.longest || 0));
        // Keep both day labels in sync (current + longest).
        root.find('.nxd-streak__stat-value [data-label="days"]').text(dayWord);
        renderStreakWeek(root, st.days || [], st.weekLabels || []);

        const pl = data.player || {};
        root.find('[data-region="stat-course-coding"]').text(String(pl.courseCodingSolved || 0));
        root.find('[data-region="stat-course-mcq"]').text(String(pl.courseMcqCorrect || 0));
        root.find('[data-region="stat-practice"]').text(String(pl.practiceSolved || 0));
        root.find('[data-region="stat-battles"]').text(String(pl.battlesWon || 0));
        const platTotal = pl.platformsTotal || 5;
        root.find('[data-region="stat-platforms"]').text(
            String(pl.platformsConnected || 0) + ' / ' + String(platTotal)
        );
        root.find('[data-region="stat-github"]').text(
            pl.githubConnected
                ? (strings.githubyes || 'Connected')
                : (strings.githubno || 'Not connected')
        );
        root.find('[data-region="stat-interviews"]').text(String(pl.interviewsTaken || 0));
        root.find('[data-region="stat-streak"]').text(String(pl.streak || 0));

        const hours = data.learningTimePending
            ? NaN
            : learningHoursFromMinutes(an.totalTimeMinutes || 0);
        renderWelcomeRings(root, {
            streak: st.current != null ? st.current : (pl.streak || 0),
            longest: st.longest || 0,
            hours: hours,
            xp: an.totalXp || 0,
        });
    };

    /**
     * Skeleton state for hero Learning hours (+ analytics Time metric when selected).
     *
     * @param {jQuery} root
     * @param {boolean} on
     */
    const setLearningTimeLoading = (root, on) => {
        root.toggleClass('nxd--time-loading', !!on);
        const hero = root.find('[data-region="learning-hours"]');
        hero.toggleClass('nxd-skel-inline', !!on);
        if (on) {
            hero.text('');
            hero.attr('aria-busy', 'true');
        } else {
            hero.removeAttr('aria-busy');
        }
        const total = root.find('[data-region="total-xp"]');
        if (analyticsState.metric === 'time') {
            total.toggleClass('nxd-skel-inline', !!on);
            root.find('[data-region="analytics-total-metric"]').toggleClass('is-time-loading', !!on);
            if (on) {
                total.attr('aria-busy', 'true');
            } else {
                total.removeAttr('aria-busy');
            }
        } else {
            total.removeClass('nxd-skel-inline').removeAttr('aria-busy');
            root.find('[data-region="analytics-total-metric"]').removeClass('is-time-loading');
        }
        root.find('[data-region="xp-chart"]').toggleClass('nxd-chart--time-loading',
            !!on && analyticsState.metric === 'time');
    };

    /**
     * Apply deferred learning-time payload.
     *
     * @param {jQuery} root
     * @param {object} data
     */
    const applyLearningTime = (root, data) => {
        data = data || {};
        const minutes = Number(data.totalTimeMinutes) || 0;
        analyticsState.totalTimeMinutes = minutes;
        const charts = analyticsState.charts || {};
        ['daily', 'weekly', 'monthly'].forEach((period) => {
            if (!charts[period]) {
                charts[period] = {};
            }
            if (data.charts && data.charts[period]) {
                charts[period].time = data.charts[period];
            }
        });
        analyticsState.charts = charts;
        setLearningTimeLoading(root, false);
        const hours = learningHoursFromMinutes(minutes);
        root.find('[data-region="learning-hours"]').text(String(hours));
        setRing(root, 'ring-hours', (hours / 20) * 100);
        refreshAnalytics(root);
    };

    /**
     * Fetch learning time after the main dashboard is visible.
     *
     * @param {jQuery} root
     */
    const loadLearningTime = (root) => {
        setLearningTimeLoading(root, true);
        Ajax.call([{methodname: 'local_nexdashboard_get_learning_time', args: {}}])[0]
            .then((data) => {
                applyLearningTime(root, data || {});
                return null;
            })
            .catch(() => {
                setLearningTimeLoading(root, false);
                root.find('[data-region="learning-hours"]').text('0');
                setRing(root, 'ring-hours', 0);
                analyticsState.totalTimeMinutes = 0;
                refreshAnalytics(root);
            });
    };

    const load = (root) => {
        setLoading(root, true);
        Ajax.call([{methodname: 'local_nexdashboard_get_dashboard', args: {}}])[0]
            .then((data) => {
                render(root, data || {});
                setLoading(root, false);
                window.requestAnimationFrame(function() {
                    if (syncContinuePageSize(root, false)) {
                        paintContinuePage(root);
                    }
                });
                // Defer expensive learning-time calc so the shell paints first.
                if (!data || data.learningTimePending || !data.learningTime) {
                    loadLearningTime(root);
                }
                return null;
            })
            .catch((err) => {
                setError(root, (err && err.message) || strings.loaderror);
            });
    };

    const markPrimaryNav = (which) => {
        const pathOf = (href) => {
            try {
                return new URL(href, window.location.origin).pathname.replace(/\/+$/, '') || '/';
            } catch (e) {
                return '';
            }
        };
        const isLeaderboardPath = (p) => p.indexOf('/local/nexdashboard/leaderboard') === 0;
        const isDashboardPath = (p) => {
            // Never treat overall leaderboard as the Dashboard item.
            if (isLeaderboardPath(p)) {
                return false;
            }
            return p === '/my'
                || p === '/my/index.php'
                || p === '/local/nexdashboard'
                || p === '/local/nexdashboard/index.php';
        };
        const isMatch = (href) => {
            const p = pathOf(href);
            if (which === 'dashboard') {
                return isDashboardPath(p);
            }
            return p.indexOf('/my/courses') !== -1 || p.indexOf('/local/nexcourse') === 0;
        };
        const nodes = document.querySelectorAll(
            '.primary-navigation a, .moremenu a, .navbar .nav-link, .edw-nav a, [role="menubar"] a'
        );
        nodes.forEach((a) => {
            const href = a.getAttribute('href') || '';
            const p = pathOf(href);
            // On dashboard, clear a false active state from the Leaderboard nav item.
            if (which === 'dashboard' && isLeaderboardPath(p)) {
                a.classList.remove('active');
                a.removeAttribute('aria-current');
                const item = a.closest('.nav-item, li');
                if (item) {
                    item.classList.remove('active');
                }
                return;
            }
            if (!isMatch(href)) {
                return;
            }
            a.classList.add('active');
            a.setAttribute('aria-current', 'page');
            const item = a.closest('.nav-item, li');
            if (item) {
                item.classList.add('active');
            }
        });
    };

    const init = function(cfg) {
        strings = (cfg && cfg.strings) || {};
        const root = $('[data-region="nxd-dashboard"]');
        if (!root.length) {
            return;
        }
        markPrimaryNav('dashboard');
        applyLabels(root);
        root.find('[data-region="retry"]').on('click', function() {
            load(root);
        });
        root.on('change', '[data-region="analytics-period"], [data-region="analytics-metric"]', function() {
            analyticsState.period = root.find('[data-region="analytics-period"]').val() || 'weekly';
            analyticsState.metric = root.find('[data-region="analytics-metric"]').val() || 'xp';
            // Keep skeleton if Time Spent is selected while still loading.
            if (root.hasClass('nxd--time-loading') && analyticsState.metric === 'time') {
                setLearningTimeLoading(root, true);
            } else {
                root.find('[data-region="total-xp"]').removeClass('nxd-skel-inline').removeAttr('aria-busy');
                root.find('[data-region="analytics-total-metric"]').removeClass('is-time-loading');
                root.find('[data-region="xp-chart"]').removeClass('nxd-chart--time-loading');
            }
            refreshAnalytics(root);
        });
        root.on('click', '[data-region="continue-prev"]', function() {
            if (continueState.page <= 0) {
                return;
            }
            continueState.page -= 1;
            paintContinuePage(root);
        });
        root.on('click', '[data-region="continue-next"]', function() {
            if (continueState.page >= continuePageCount() - 1) {
                return;
            }
            continueState.page += 1;
            paintContinuePage(root);
        });
        let continueResizeTimer = null;
        $(window).on('resize.nxdContinue', function() {
            window.clearTimeout(continueResizeTimer);
            continueResizeTimer = window.setTimeout(function() {
                if (!continueState.cards.length) {
                    return;
                }
                if (syncContinuePageSize(root, false)) {
                    paintContinuePage(root);
                }
            }, 120);
        });
        root.on('click', '[data-goal]', function() {
            const target = parseInt($(this).attr('data-goal'), 10);
            if (![3, 5, 7].includes(target)) {
                return;
            }
            Ajax.call([{methodname: 'local_nexdashboard_set_goal', args: {target: target}}])[0]
                .then((goal) => {
                    const st = {
                        longest: parseInt(root.find('[data-region="streak-longest-val"]').text(), 10) || 0,
                    };
                    renderGoal(root, goal || {}, st);
                    return null;
                })
                .catch(Notification.exception);
        });
        root.find('[data-region="copy-summary"]').on('click', function() {
            const btn = $(this);
            const text = shareText || '';
            if (!text) {
                return;
            }
            const done = () => {
                btn.text(strings.copied || 'Copied');
                setTimeout(() => btn.text(strings.copysummary || 'Copy summary'), 1600);
            };
            if (navigator.clipboard && navigator.clipboard.writeText) {
                navigator.clipboard.writeText(text).then(done).catch(() => {
                    window.prompt('Copy summary', text);
                });
            } else {
                window.prompt('Copy summary', text);
                done();
            }
        });
        load(root);
    };

    return {init};
});
