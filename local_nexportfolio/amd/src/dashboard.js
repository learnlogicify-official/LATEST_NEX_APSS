/**
 * Coding portfolio dashboard.
 *
 * @module     local_nexportfolio/dashboard
 * @copyright  2026 Nex Academy
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
define(['core/ajax', 'core/notification'], function(Ajax, Notification) {

    const PLATFORM_META = {
        leetcode: {color: '#FFA116', label: 'LeetCode'},
        codechef: {color: '#5B4638', label: 'CodeChef'},
        codeforces: {color: '#1F8ACB', label: 'Codeforces'},
        geeksforgeeks: {color: '#2F8D46', label: 'GeeksforGeeks'},
        codingninjas: {color: '#FC4F41', label: 'Coding Ninjas'}
    };

    const PLATFORM_URLS = {
        leetcode: (h) => 'https://leetcode.com/u/' + encodeURIComponent(h) + '/',
        codechef: (h) => 'https://www.codechef.com/users/' + encodeURIComponent(h),
        codeforces: (h) => 'https://codeforces.com/profile/' + encodeURIComponent(h),
        geeksforgeeks: (h) => 'https://www.geeksforgeeks.org/user/' + encodeURIComponent(h) + '/',
        codingninjas: (h) => 'https://www.naukri.com/code360/profile/' + encodeURIComponent(h)
    };

    const ACCENT = '#0f766e';

    const pad = (n) => (n < 10 ? '0' + n : String(n));
    const ymd = (d) => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());

    const formatWhen = (ts, neverStr) => {
        if (!ts) {
            return neverStr;
        }
        try {
            return new Date(ts * 1000).toLocaleString();
        } catch (e) {
            return neverStr;
        }
    };

    const relativeWhen = (ts, neverStr) => {
        const t = Number(ts || 0);
        if (!t) {
            return neverStr || 'Never';
        }
        const sec = Math.max(0, Math.floor(Date.now() / 1000) - t);
        if (sec < 60) {
            return 'just now';
        }
        if (sec < 3600) {
            return Math.floor(sec / 60) + 'm ago';
        }
        if (sec < 86400) {
            return Math.floor(sec / 3600) + 'h ago';
        }
        if (sec < 86400 * 14) {
            return Math.floor(sec / 86400) + 'd ago';
        }
        return formatWhen(t, neverStr);
    };

    const heatLevel = (count) => {
        if (!count) {
            return 0;
        }
        if (count === 1) {
            return 1;
        }
        if (count <= 3) {
            return 2;
        }
        if (count <= 6) {
            return 3;
        }
        return 4;
    };

    const escapeHtml = (s) => {
        return String(s == null ? '' : s)
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;');
    };

    const parseDetail = (p) => {
        try {
            return JSON.parse(p.datajson || '{}') || {};
        } catch (e) {
            return {};
        }
    };

    const computeStreaksFromDates = (dateKeys) => {
        const uniq = Array.from(new Set((dateKeys || []).filter(Boolean))).sort();
        if (!uniq.length) {
            return {current: 0, max: 0};
        }
        let max = 1;
        let run = 1;
        for (let i = 1; i < uniq.length; i++) {
            const prev = new Date(uniq[i - 1] + 'T12:00:00');
            const cur = new Date(uniq[i] + 'T12:00:00');
            const diff = Math.round((cur - prev) / 86400000);
            if (diff === 1) {
                run++;
                max = Math.max(max, run);
            } else {
                run = 1;
            }
        }
        const today = new Date();
        today.setHours(12, 0, 0, 0);
        const last = new Date(uniq[uniq.length - 1] + 'T12:00:00');
        const gap = Math.round((today - last) / 86400000);
        let current = 0;
        if (gap === 0 || gap === 1) {
            current = 1;
            for (let i = uniq.length - 2; i >= 0; i--) {
                const a = new Date(uniq[i] + 'T12:00:00');
                const b = new Date(uniq[i + 1] + 'T12:00:00');
                if (Math.round((b - a) / 86400000) === 1) {
                    current++;
                } else {
                    break;
                }
            }
        }
        return {current: current, max: max};
    };

    const renderHeatmap = (root, points, strings, streakHint) => {
        strings = strings || {};
        const platformLabels = strings.heatmapPlatforms || {};
        const map = {};
        const breakdownMap = {};
        const yearsFound = {};
        (points || []).forEach((p) => {
            if (!p || !p.date) {
                return;
            }
            const count = parseInt(p.count, 10) || 0;
            map[p.date] = count;
            breakdownMap[p.date] = p.breakdown || {};
            const y = String(p.date).slice(0, 4);
            if (/^\d{4}$/.test(y) && count > 0) {
                yearsFound[y] = true;
            }
        });

        const thisYear = new Date().getFullYear();
        Object.keys(map).forEach((key) => {
            if ((map[key] || 0) > 0) {
                const y = String(key).slice(0, 4);
                if (/^\d{4}$/.test(y)) {
                    yearsFound[y] = true;
                }
            }
        });
        yearsFound[String(thisYear)] = true;
        const yearList = Object.keys(yearsFound)
            .filter((y) => /^\d{4}$/.test(y))
            .sort((a, b) => Number(b) - Number(a));
        // All time | Current (rolling 12mo) | calendar years.
        const yearOptions = ['all', 'current'].concat(yearList);

        const wrap = root.closest('.np-heatmap-wrap') || root.parentElement;
        let tooltip = wrap ? wrap.querySelector('[data-region="heatmap-tooltip"]') : null;
        if (wrap && !tooltip) {
            tooltip = document.createElement('div');
            tooltip.className = 'np-heat-tooltip';
            tooltip.setAttribute('data-region', 'heatmap-tooltip');
            tooltip.hidden = true;
            wrap.appendChild(tooltip);
        }

        const formatHeatDate = (key) => {
            try {
                const d = new Date(key + 'T12:00:00');
                return d.toLocaleDateString(undefined, {
                    weekday: 'short',
                    month: 'short',
                    day: 'numeric',
                    year: 'numeric'
                });
            } catch (e) {
                return key;
            }
        };

        const showTooltip = (cell, date, count) => {
            if (!tooltip || !wrap) {
                return;
            }
            const bd = breakdownMap[date] || {};
            const title = document.createElement('div');
            title.className = 'np-heat-tooltip__title';
            title.textContent = formatHeatDate(date);
            tooltip.replaceChildren(title);

            const total = document.createElement('div');
            total.className = 'np-heat-tooltip__total';
            total.textContent = count > 0
                ? ((strings.heatmap_tooltip_total || 'Total') + ': ' + count)
                : (strings.heatmap_tooltip_none || 'No activity');
            tooltip.appendChild(total);

            if (count > 0) {
                const list = document.createElement('ul');
                list.className = 'np-heat-tooltip__list';
                Object.keys(bd).sort().forEach((key) => {
                    const n = parseInt(bd[key], 10) || 0;
                    if (n <= 0) {
                        return;
                    }
                    const li = document.createElement('li');
                    const label = platformLabels[key] || key;
                    const unit = key === 'github'
                        ? (strings.heatmap_github_unit || 'contributions')
                        : (strings.heatmap_coding_unit || 'activities');
                    li.textContent = label + ': ' + n + ' ' + unit;
                    list.appendChild(li);
                });
                if (list.childElementCount) {
                    tooltip.appendChild(list);
                }
            }

            tooltip.hidden = false;
            const rect = cell.getBoundingClientRect();
            const wrapRect = wrap.getBoundingClientRect();
            tooltip.style.left = (rect.left - wrapRect.left + (rect.width / 2)) + 'px';
            tooltip.style.top = (rect.top - wrapRect.top - 8) + 'px';
            tooltip.style.transform = 'translate(-50%, -100%)';
        };

        const hideTooltip = () => {
            if (tooltip) {
                tooltip.hidden = true;
            }
        };

        let selectedYear = root.getAttribute('data-year') || 'all';
        if (!selectedYear || yearOptions.indexOf(selectedYear) < 0) {
            selectedYear = 'all';
        }

        const syncActiveDaysStat = (filter) => {
            const dash = root.closest('[data-region="dash"]') ||
                document.querySelector('[data-region="dash"]');
            const valueEl = (dash || document).querySelector('[data-region="active-days-value"]');
            if (!valueEl) {
                return;
            }
            const heatPoints = (dash && dash._heatPoints) || points || [];
            valueEl.textContent = fmtCount(countActiveDays(heatPoints, filter));
        };

        const paint = () => {
            root.setAttribute('data-year', selectedYear);
            const today = new Date();
            today.setHours(0, 0, 0, 0);

            const useAll = selectedYear === 'all';
            const useRolling = selectedYear === 'current';
            const yearNum = (/^\d{4}$/.test(selectedYear)) ? Number(selectedYear) : thisYear;

            let rangeStart;
            let end;
            if (useAll) {
                // Lifetime: earliest active year → today.
                let earliest = thisYear;
                Object.keys(map).forEach((key) => {
                    if ((map[key] || 0) <= 0) {
                        return;
                    }
                    const y = Number(String(key).slice(0, 4));
                    if (y && y < earliest) {
                        earliest = y;
                    }
                });
                rangeStart = new Date(earliest, 0, 1);
                end = today;
            } else if (useRolling) {
                rangeStart = new Date(today);
                rangeStart.setDate(rangeStart.getDate() - 364);
                rangeStart.setHours(0, 0, 0, 0);
                end = today;
            } else {
                rangeStart = new Date(yearNum, 0, 1);
                end = (yearNum === thisYear) ? today : new Date(yearNum, 11, 31);
                end.setHours(0, 0, 0, 0);
            }

            const startMonth = rangeStart.getMonth();
            const startYear = rangeStart.getFullYear();
            const endMonth = end.getMonth();
            const endYear = end.getFullYear();

            let submissions = 0;
            const activeDates = [];
            Object.keys(map).forEach((key) => {
                const parts = String(key).split('-');
                if (parts.length !== 3) {
                    return;
                }
                const d = new Date(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]));
                d.setHours(0, 0, 0, 0);
                if (d < rangeStart || d > end) {
                    return;
                }
                const c = map[key] || 0;
                if (c > 0) {
                    submissions += c;
                    activeDates.push(key);
                }
            });
            const streaks = computeStreaksFromDates(activeDates);
            const maxStreak = Math.max(streaks.max, (streakHint && streakHint.max) || 0);
            const currentStreak = (useRolling || useAll)
                ? Math.max(streaks.current, (streakHint && streakHint.current) || 0)
                : streaks.current;

            const shell = document.createElement('div');
            shell.className = 'np-heatview';

            const head = document.createElement('div');
            head.className = 'np-heatview__head';
            head.innerHTML =
                '<div class="np-heatview__stats">' +
                '<span>' + escapeHtml(strings.submissions || 'Submissions') +
                ' <strong>' + fmtCount(submissions) + '</strong></span>' +
                '<span>' + escapeHtml(strings.maxstreakdot || 'Max.Streak') +
                ' <strong>' + fmtCount(maxStreak) + '</strong></span>' +
                '<span>' + escapeHtml(strings.currentstreakdot || 'Current.Streak') +
                ' <strong>' + fmtCount(currentStreak) + '</strong></span>' +
                '</div>' +
                '<div class="np-heatview__tools">' +
                '<label class="np-heatview__year">' +
                '<select data-region="heat-year" aria-label="Period"></select>' +
                '</label>' +
                '<button type="button" class="np-heatview__scroll" data-action="heat-end" ' +
                'aria-label="Scroll to latest" title="Latest">»</button>' +
                '</div>';
            shell.appendChild(head);

            const select = head.querySelector('[data-region="heat-year"]');
            yearOptions.forEach((y) => {
                const opt = document.createElement('option');
                opt.value = y;
                if (y === 'all') {
                    opt.textContent = strings.heatalltime || 'All time';
                } else if (y === 'current') {
                    opt.textContent = strings.heatcurrent || 'Current';
                } else {
                    opt.textContent = y;
                }
                if (y === selectedYear) {
                    opt.selected = true;
                }
                select.appendChild(opt);
            });
            select.addEventListener('change', () => {
                selectedYear = select.value;
                paint();
            });

            // Keep Problem Solving "Active days" in sync with this filter.
            syncActiveDaysStat(selectedYear);

            const scroller = document.createElement('div');
            scroller.className = 'np-heatview__scrollbox';
            scroller.setAttribute('data-region', 'heat-scroll');

            const monthsRow = document.createElement('div');
            monthsRow.className = 'np-heatview__months';

            // Walk months from rangeStart → end (may cross year boundary for rolling view).
            let yWalk = startYear;
            let mWalk = startMonth;
            while (yWalk < endYear || (yWalk === endYear && mWalk <= endMonth)) {
                const m = mWalk;
                const yForMonth = yWalk;
                const monthBlock = document.createElement('div');
                monthBlock.className = 'np-heatview__month';

                const weeksRow = document.createElement('div');
                weeksRow.className = 'np-heatview__weeks';

                const first = new Date(yForMonth, m, 1);
                const last = new Date(yForMonth, m + 1, 0);
                last.setHours(0, 0, 0, 0);
                let cursor = new Date(first);
                cursor.setDate(cursor.getDate() - cursor.getDay()); // Sunday start

                while (cursor <= last) {
                    const week = document.createElement('div');
                    week.className = 'np-heatview__week';
                    for (let d = 0; d < 7; d++) {
                        const cell = document.createElement('span');
                        const inMonth = cursor.getMonth() === m && cursor.getFullYear() === yForMonth;
                        const key = ymd(cursor);
                        const future = cursor > today;
                        const beforeRange = cursor < rangeStart;
                        if (!inMonth || future || beforeRange) {
                            cell.className = 'np-heat np-heat--pad';
                        } else {
                            const count = map[key] || 0;
                            const level = heatLevel(count);
                            cell.className = 'np-heat np-heat--' + level;
                            cell.setAttribute('tabindex', '0');
                            cell.setAttribute('role', 'gridcell');
                            cell.setAttribute('aria-label', formatHeatDate(key) + ', ' + count);
                            cell.addEventListener('mouseenter', () => showTooltip(cell, key, count));
                            cell.addEventListener('mouseleave', hideTooltip);
                            cell.addEventListener('focus', () => showTooltip(cell, key, count));
                            cell.addEventListener('blur', hideTooltip);
                        }
                        week.appendChild(cell);
                        cursor.setDate(cursor.getDate() + 1);
                    }
                    weeksRow.appendChild(week);
                }

                const label = document.createElement('div');
                label.className = 'np-heatview__mlabel';
                label.textContent = first.toLocaleString(undefined, {month: 'short'});

                monthBlock.appendChild(weeksRow);
                monthBlock.appendChild(label);
                monthsRow.appendChild(monthBlock);

                mWalk += 1;
                if (mWalk > 11) {
                    mWalk = 0;
                    yWalk += 1;
                }
            }

            scroller.appendChild(monthsRow);
            shell.appendChild(scroller);

            const foot = document.createElement('div');
            foot.className = 'np-heatview__foot';
            foot.innerHTML =
                '<div class="np-heatmap__legend">' +
                '<span>Less</span>' +
                '<span class="np-heat np-heat--0"></span>' +
                '<span class="np-heat np-heat--1"></span>' +
                '<span class="np-heat np-heat--2"></span>' +
                '<span class="np-heat np-heat--3"></span>' +
                '<span class="np-heat np-heat--4"></span>' +
                '<span>More</span></div>';
            shell.appendChild(foot);

            root.innerHTML = '';
            root.appendChild(shell);
            if (wrap && tooltip) {
                wrap.appendChild(tooltip);
            }

            head.querySelector('[data-action="heat-end"]').addEventListener('click', () => {
                scroller.scrollLeft = scroller.scrollWidth;
            });

            // Default to latest months.
            requestAnimationFrame(() => {
                scroller.scrollLeft = scroller.scrollWidth;
            });
        };

        paint();
    };

    const ratingAreaSvg = (history) => {
        const pts = (history || []).map((h) => Number(h.rating)).filter((n) => !isNaN(n) && n > 0);
        if (pts.length < 2) {
            return '<div class="np-rating-area np-rating-area--empty"></div>';
        }
        const w = 640;
        const h = 180;
        const padX = 8;
        const padY = 12;
        const min = Math.min.apply(null, pts);
        const max = Math.max.apply(null, pts);
        const span = Math.max(1, max - min);
        const coords = pts.map((v, i) => {
            const x = padX + (i / (pts.length - 1)) * (w - padX * 2);
            const y = h - padY - ((v - min) / span) * (h - padY * 2);
            return {x: x, y: y};
        });
        const line = coords.map((c) => c.x.toFixed(1) + ',' + c.y.toFixed(1)).join(' ');
        const area = padX + ',' + (h - 2) + ' ' + line + ' ' + (w - padX) + ',' + (h - 2);
        const gid = 'np-rg-' + Math.random().toString(36).slice(2, 9);
        return '' +
            '<svg class="np-rating-area" viewBox="0 0 ' + w + ' ' + h + '" width="100%" height="' + h +
            '" preserveAspectRatio="none" aria-hidden="true">' +
            '<defs><linearGradient id="' + gid + '" x1="0" y1="0" x2="0" y2="1">' +
            '<stop offset="0%" stop-color="' + ACCENT + '" stop-opacity="0.28"/>' +
            '<stop offset="100%" stop-color="' + ACCENT + '" stop-opacity="0.02"/>' +
            '</linearGradient></defs>' +
            '<polygon fill="url(#' + gid + ')" points="' + area + '"></polygon>' +
            '<polyline fill="none" stroke="' + ACCENT + '" stroke-width="2.5" stroke-linecap="round" ' +
            'stroke-linejoin="round" points="' + line + '"></polyline>' +
            '</svg>';
    };

    const emhFromPlatform = (p) => {
        const detail = parseDetail(p);
        const diff = detail.problemsByDifficulty || {};
        const easy = Number(diff.easy || 0);
        const medium = Number(diff.medium || 0);
        const hard = Number(diff.hard || 0);
        const tagged = easy + medium + hard;
        const explicitOthers = Number(diff.others || diff.other || 0);
        const solved = Number(p.totalsolved || 0);
        // Uncategorized = remainder of solved − EMH (or explicit "others" when present).
        const others = Math.max(explicitOthers, Math.max(0, solved - tagged));
        return {
            easy: easy,
            medium: medium,
            hard: hard,
            others: others
        };
    };

    /** Compact x-axis labels for platform columns. */
    const axisPlatLabel = (label) => {
        const s = String(label || '');
        if (/coding\s*ninjas/i.test(s)) {
            return 'Ninjas';
        }
        if (/geeksforgeeks|gfg/i.test(s)) {
            return 'GFG';
        }
        if (/codeforces/i.test(s)) {
            return 'Codeforces';
        }
        if (/codechef/i.test(s)) {
            return 'CodeChef';
        }
        if (/leetcode/i.test(s)) {
            return 'LeetCode';
        }
        return s.length > 10 ? s.slice(0, 9) + '…' : s;
    };

    const collectContestHistory = (platforms) => {
        const items = [];
        (platforms || []).filter((p) => p.connected).forEach((p) => {
            const detail = parseDetail(p);
            const history = Array.isArray(detail.contestHistory) ? detail.contestHistory : [];
            const meta = PLATFORM_META[p.platform] || {label: p.label};
            history.forEach((c) => {
                items.push({
                    platform: p.platform,
                    platformLabel: p.label || meta.label,
                    name: c.name || 'Contest',
                    date: c.date || '',
                    rank: c.rank,
                    rating: c.rating,
                    problemsSolved: c.problemsSolved,
                    totalProblems: c.totalProblems
                });
            });
        });
        items.sort((a, b) => String(b.date).localeCompare(String(a.date)));
        return items;
    };

    const platformProfileUrl = (platform, handle) => {
        const fn = PLATFORM_URLS[platform];
        if (!fn || !handle) {
            return '';
        }
        return fn(handle);
    };

    const initialsFrom = (name) => {
        const parts = String(name || '').trim().split(/\s+/).filter(Boolean);
        if (!parts.length) {
            return '?';
        }
        return parts.slice(0, 2).map((p) => p.charAt(0).toUpperCase()).join('');
    };

    const fmtCount = (n) => {
        const v = Number(n) || 0;
        try {
            return v.toLocaleString();
        } catch (e) {
            return String(v);
        }
    };

    const shortPlatLabel = (label) => {
        const s = String(label || '');
        if (/coding\s*ninjas/i.test(s)) {
            return 'Coding Ninjas';
        }
        if (/geeksforgeeks|gfg/i.test(s)) {
            return 'GeeksforGeeks';
        }
        return s;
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
            const p3 = coords[i + 2 < coords.length ? i + 2 : i + 1];
            const cp1x = p1.x + (p2.x - p0.x) / 6;
            const cp1y = p1.y + (p2.y - p0.y) / 6;
            const cp2x = p2.x - (p3.x - p1.x) / 6;
            const cp2y = p2.y - (p3.y - p1.y) / 6;
            d += ' C' + cp1x.toFixed(1) + ' ' + cp1y.toFixed(1) + ', ' +
                cp2x.toFixed(1) + ' ' + cp2y.toFixed(1) + ', ' +
                p2.x.toFixed(1) + ' ' + p2.y.toFixed(1);
        }
        return d;
    };

    /**
     * Concentric ring gauges — stats reveal on hover; arcs animate in.
     */
    const ringGaugeHtml = (segments, total, centerValue, centerSub) => {
        const segs = (segments || []).filter((s) => Number(s.value) >= 0);
        const sum = total > 0 ? total : segs.reduce((a, s) => a + Number(s.value || 0), 0);
        const center = centerValue == null ? fmtCount(sum) : String(centerValue);
        const n = Math.max(1, segs.length);
        const size = n >= 4 ? 210 : 188;
        const cx = size / 2;
        const cy = size / 2;
        const max = Math.max(1, ...segs.map((s) => Number(s.value) || 0), sum);
        const stroke = n >= 4 ? 12 : 13;
        const step = n >= 4 ? 17 : 19;
        const baseR = n >= 4 ? 84 : 74;

        const rings = segs.map((s, i) => {
            const r = baseR - i * step;
            const circ = 2 * Math.PI * r;
            const val = Number(s.value) || 0;
            const pct = sum > 0 ? Math.round((val / sum) * 100) : 0;
            const frac = max > 0 ? Math.min(1, val / max) : 0;
            const len = frac * circ * 0.78;
            const gap = Math.max(0.01, circ - len);
            return '' +
                '<g class="np-gauge__ring" data-idx="' + i + '" data-label="' +
                escapeHtml(s.label) + '" data-value="' + escapeHtml(fmtCount(val)) +
                '" data-pct="' + pct + '%" data-color="' + escapeHtml(s.color) + '">' +
                '<circle class="np-gauge__hit" cx="' + cx + '" cy="' + cy + '" r="' + r +
                '" fill="none" stroke="transparent" stroke-width="' + (stroke + 10) + '"></circle>' +
                '<circle class="np-gauge__track" cx="' + cx + '" cy="' + cy + '" r="' + r +
                '" fill="none" stroke-width="' + stroke + '"></circle>' +
                '<circle class="np-gauge__arc" cx="' + cx + '" cy="' + cy + '" r="' + r +
                '" fill="none" stroke="' + escapeHtml(s.color) + '" stroke-width="' + stroke +
                '" stroke-linecap="round" stroke-dasharray="' + len.toFixed(2) + ' ' + gap.toFixed(2) +
                '" stroke-dashoffset="' + len.toFixed(2) +
                '" transform="rotate(140 ' + cx + ' ' + cy + ')"></circle></g>';
        }).join('');

        const legend = segs.map((s, i) => {
            const val = Number(s.value) || 0;
            const pct = sum > 0 ? Math.round((val / sum) * 100) : 0;
            return '' +
                '<li class="np-gauge__row" data-idx="' + i + '" tabindex="0">' +
                '<span class="np-gauge__swatch" style="background:' + escapeHtml(s.color) + '"></span>' +
                '<span class="np-gauge__name">' + escapeHtml(shortPlatLabel(s.label)) + '</span>' +
                '<span class="np-gauge__stat" aria-hidden="true">' +
                '<strong>' + fmtCount(val) + '</strong>' +
                '<em>' + pct + '%</em></span></li>';
        }).join('');

        return '' +
            '<div class="np-gauge" data-chart="gauge">' +
            (centerSub ? '<div class="np-gauge__sub">' + escapeHtml(centerSub) + '</div>' : '') +
            '<div class="np-gauge__chart" style="width:' + size + 'px;height:' + size + 'px">' +
            '<svg class="np-gauge__svg" viewBox="0 0 ' + size + ' ' + size +
            '" width="' + size + '" height="' + size + '" role="img">' +
            rings +
            '</svg>' +
            '<div class="np-gauge__center">' +
            '<strong class="np-gauge__total">' + escapeHtml(center) + '</strong>' +
            '<div class="np-gauge__hint" hidden>' +
            '<span class="np-gauge__hint-dot"></span>' +
            '<em class="np-gauge__hint-name"></em>' +
            '<strong class="np-gauge__hint-val"></strong>' +
            '<span class="np-gauge__hint-pct"></span>' +
            '</div></div></div>' +
            '<ul class="np-gauge__legend">' + (legend || '<li class="np-gauge__empty">—</li>') +
            '</ul></div>';
    };

    /** Vertical columns — larger bars; grow-in + hover tip animations. */
    const columnChartHtml = (segments, total, centerSub) => {
        const segs = (segments || []).filter((s) => Number(s.value) > 0)
            .sort((a, b) => Number(b.value) - Number(a.value));
        const sum = total > 0 ? total : segs.reduce((a, s) => a + Number(s.value || 0), 0);
        const maxVal = Math.max(1, ...segs.map((s) => Number(s.value) || 0));
        if (!segs.length) {
            return '<div class="np-cols np-cols--empty">—</div>';
        }
        const w = Math.max(340, segs.length * 88);
        const h = 268;
        const padT = 28;
        const padB = 48;
        const padX = 18;
        const gap = 16;
        const barW = Math.min(58, (w - padX * 2 - gap * (segs.length - 1)) / segs.length);
        const baseY = h - padB;
        const bars = segs.map((s, i) => {
            const val = Number(s.value) || 0;
            const bh = Math.max(8, ((h - padT - padB) * val) / maxVal);
            const x = padX + i * (barW + gap);
            const y = baseY - bh;
            const pct = sum > 0 ? Math.round((val / sum) * 100) : 0;
            const axisLabel = axisPlatLabel(s.label);
            const cxBar = x + barW / 2;
            return '' +
                '<g class="np-cols__bar" data-idx="' + i + '" data-label="' +
                escapeHtml(shortPlatLabel(s.label)) + '" data-value="' + escapeHtml(fmtCount(val)) +
                '" data-pct="' + pct + '%" data-color="' + escapeHtml(s.color) + '">' +
                '<rect class="np-cols__track" x="' + x.toFixed(1) + '" y="' + padT +
                '" width="' + barW.toFixed(1) + '" height="' + (h - padT - padB) + '" rx="12"></rect>' +
                '<rect class="np-cols__fill" x="' + x.toFixed(1) + '" y="' + baseY.toFixed(1) +
                '" width="' + barW.toFixed(1) + '" height="0" rx="12" fill="' + escapeHtml(s.color) +
                '" data-y="' + y.toFixed(1) + '" data-h="' + bh.toFixed(1) + '"></rect>' +
                '<text class="np-cols__val" x="' + cxBar.toFixed(1) + '" y="' +
                Math.max(padT + 16, y - 10).toFixed(1) + '" text-anchor="middle">' +
                fmtCount(val) + '</text>' +
                '<text class="np-cols__label" x="' + cxBar.toFixed(1) + '" y="' +
                (h - 16) + '" text-anchor="middle">' +
                escapeHtml(axisLabel) + '</text></g>';
        }).join('');

        return '' +
            '<div class="np-cols" data-chart="columns">' +
            (centerSub ? '<div class="np-cols__sub">' + escapeHtml(centerSub) + '</div>' : '') +
            '<div class="np-cols__stage">' +
            '<svg class="np-cols__svg" viewBox="0 0 ' + w + ' ' + h +
            '" width="100%" height="' + h + '" preserveAspectRatio="xMidYMid meet" role="img">' +
            bars +
            '</svg>' +
            '<div class="np-cols__tip" hidden>' +
            '<span class="np-cols__tip-dot"></span>' +
            '<em class="np-cols__tip-name"></em>' +
            '<strong class="np-cols__tip-val"></strong>' +
            '<span class="np-cols__tip-pct"></span>' +
            '</div></div></div>';
    };

    const wireDistCharts = (root) => {
        if (!root) {
            return;
        }

        root.querySelectorAll('[data-chart="gauge"]').forEach((gauge) => {
            const totalEl = gauge.querySelector('.np-gauge__total');
            const hint = gauge.querySelector('.np-gauge__hint');
            const hintDot = gauge.querySelector('.np-gauge__hint-dot');
            const hintName = gauge.querySelector('.np-gauge__hint-name');
            const hintVal = gauge.querySelector('.np-gauge__hint-val');
            const hintPct = gauge.querySelector('.np-gauge__hint-pct');
            const baseTotal = totalEl ? totalEl.textContent : '';

            const setActive = (idx) => {
                gauge.querySelectorAll('.np-gauge__ring, .np-gauge__row').forEach((el) => {
                    el.classList.toggle('is-active', el.getAttribute('data-idx') === String(idx));
                    el.classList.toggle('is-dim', idx != null && el.getAttribute('data-idx') !== String(idx));
                });
                const ring = idx == null ? null : gauge.querySelector('.np-gauge__ring[data-idx="' + idx + '"]');
                if (!ring || !hint) {
                    if (hint) {
                        hint.hidden = true;
                        hint.classList.remove('is-on');
                    }
                    if (totalEl) {
                        totalEl.hidden = false;
                        totalEl.textContent = baseTotal;
                    }
                    return;
                }
                if (totalEl) {
                    totalEl.hidden = true;
                }
                hint.hidden = false;
                if (hintDot) {
                    hintDot.style.background = ring.getAttribute('data-color') || '#64748b';
                }
                if (hintName) {
                    hintName.textContent = ring.getAttribute('data-label') || '';
                }
                if (hintVal) {
                    hintVal.textContent = ring.getAttribute('data-value') || '';
                }
                if (hintPct) {
                    hintPct.textContent = ring.getAttribute('data-pct') || '';
                }
                hint.classList.remove('is-on');
                void hint.offsetWidth;
                hint.classList.add('is-on');
            };

            const clear = () => setActive(null);

            gauge.querySelectorAll('.np-gauge__ring, .np-gauge__row').forEach((el) => {
                const idx = el.getAttribute('data-idx');
                el.addEventListener('mouseenter', () => setActive(idx));
                el.addEventListener('mouseleave', clear);
                el.addEventListener('focus', () => setActive(idx));
                el.addEventListener('blur', clear);
            });

            requestAnimationFrame(() => {
                gauge.classList.add('is-in');
                gauge.querySelectorAll('.np-gauge__arc').forEach((arc, i) => {
                    arc.style.transition = 'stroke-dashoffset 0.85s cubic-bezier(.22,.9,.28,1) ' +
                        (i * 0.08) + 's';
                    requestAnimationFrame(() => {
                        arc.setAttribute('stroke-dashoffset', '0');
                    });
                });
            });
        });

        root.querySelectorAll('[data-chart="columns"]').forEach((cols) => {
            const tip = cols.querySelector('.np-cols__tip');
            const tipDot = cols.querySelector('.np-cols__tip-dot');
            const tipName = cols.querySelector('.np-cols__tip-name');
            const tipVal = cols.querySelector('.np-cols__tip-val');
            const tipPct = cols.querySelector('.np-cols__tip-pct');
            const stage = cols.querySelector('.np-cols__stage') || cols;

            const placeTip = (bar) => {
                if (!tip || !bar) {
                    return;
                }
                const fill = bar.querySelector('.np-cols__fill');
                const svg = cols.querySelector('.np-cols__svg');
                if (!fill || !svg) {
                    return;
                }
                const ctm = fill.getScreenCTM();
                const stageBox = stage.getBoundingClientRect();
                if (!ctm) {
                    return;
                }
                const x = Number(fill.getAttribute('x') || 0);
                const ww = Number(fill.getAttribute('width') || 0);
                const y = Number(fill.getAttribute('data-y') || fill.getAttribute('y') || 0);
                const pt = svg.createSVGPoint();
                pt.x = x + ww / 2;
                pt.y = y;
                const screen = pt.matrixTransform(ctm);
                tip.style.left = (screen.x - stageBox.left) + 'px';
                tip.style.top = (screen.y - stageBox.top - 8) + 'px';
            };

            const setActive = (bar) => {
                cols.querySelectorAll('.np-cols__bar').forEach((el) => {
                    el.classList.toggle('is-active', el === bar);
                    el.classList.toggle('is-dim', !!bar && el !== bar);
                });
                if (!bar || !tip) {
                    if (tip) {
                        tip.hidden = true;
                        tip.classList.remove('is-on');
                    }
                    return;
                }
                if (tipDot) {
                    tipDot.style.background = bar.getAttribute('data-color') || '#64748b';
                }
                if (tipName) {
                    tipName.textContent = bar.getAttribute('data-label') || '';
                }
                if (tipVal) {
                    tipVal.textContent = bar.getAttribute('data-value') || '';
                }
                if (tipPct) {
                    tipPct.textContent = bar.getAttribute('data-pct') || '';
                }
                tip.hidden = false;
                placeTip(bar);
                tip.classList.remove('is-on');
                void tip.offsetWidth;
                tip.classList.add('is-on');
            };

            cols.querySelectorAll('.np-cols__bar').forEach((bar) => {
                bar.addEventListener('mouseenter', () => setActive(bar));
                bar.addEventListener('mouseleave', () => setActive(null));
            });

            requestAnimationFrame(() => {
                cols.classList.add('is-in');
                cols.querySelectorAll('.np-cols__fill').forEach((fill, i) => {
                    const y = fill.getAttribute('data-y');
                    const hh = fill.getAttribute('data-h');
                    fill.style.transition = 'height 0.7s cubic-bezier(.22,.9,.28,1) ' +
                        (i * 0.07) + 's, y 0.7s cubic-bezier(.22,.9,.28,1) ' + (i * 0.07) + 's';
                    requestAnimationFrame(() => {
                        fill.setAttribute('height', hh);
                        fill.setAttribute('y', y);
                    });
                });
            });
        });
    };

    const donutHtml = (segments, total, centerValue, centerSub) => {
        // Kept as alias — DSA uses ring gauges; platforms use columns via callers.
        return ringGaugeHtml(segments, total, centerValue, centerSub);
    };

    const contestBarsHtml = (segments, total, strings) => {
        const segs = (segments || []).filter((s) => Number(s.value) > 0)
            .sort((a, b) => Number(b.value) - Number(a.value));
        const sum = total > 0 ? total : segs.reduce((a, s) => a + Number(s.value || 0), 0);
        if (!segs.length || sum <= 0) {
            return '<p class="np-card__empty">' +
                escapeHtml((strings && strings.nocontests) || 'No contests attended yet.') + '</p>';
        }

        const maxVal = Math.max.apply(null, segs.map((s) => Number(s.value) || 0));

        return '' +
            '<div class="np-cbar" data-region="contest-bars">' +
            '<ul class="np-cbar__list">' +
            segs.map((s) => {
                const val = Number(s.value) || 0;
                const pct = sum > 0 ? Math.round((val / sum) * 100) : 0;
                const barW = maxVal > 0 ? Math.max(8, Math.round((val / maxVal) * 100)) : 0;
                const tip = shortPlatLabel(s.label) + ': ' + fmtCount(val) + ' (' + pct + '%)';
                return '' +
                    '<li class="np-cbar__row" title="' + escapeHtml(tip) + '">' +
                    '<div class="np-cbar__name">' + escapeHtml(shortPlatLabel(s.label)) + '</div>' +
                    '<div class="np-cbar__track" aria-hidden="true">' +
                    '<span class="np-cbar__fill" style="width:' + barW + '%;background:' +
                    escapeHtml(s.color) + '"></span></div>' +
                    '<div class="np-cbar__nums">' +
                    '<strong>' + fmtCount(val) + '</strong>' +
                    '<em>' + pct + '%</em></div></li>';
            }).join('') +
            '</ul></div>';
    };

    const LANG_COLORS = {
        JavaScript: '#f1e05a',
        TypeScript: '#3178c6',
        Python: '#3572A5',
        Java: '#b07219',
        HTML: '#e34c26',
        CSS: '#563d7c',
        PHP: '#4F5D95',
        'C++': '#f34b7d',
        C: '#555555',
        'C#': '#178600',
        Go: '#00ADD8',
        Rust: '#dea584',
        Ruby: '#701516',
        Swift: '#F05138',
        Kotlin: '#A97BFF',
        Dart: '#00B4AB',
        Shell: '#89e051',
        Vue: '#41b883',
        SCSS: '#c6538c',
        Markdown: '#083fa1'
    };

    const renderProjects = (listEl, projects, strings, limit, mode) => {
        if (!listEl) {
            return;
        }
        const full = mode === 'full';
        const items = (projects || []).slice(0, limit || (full ? 20 : 8));
        if (!items.length) {
            listEl.innerHTML = '<p class="np-card__empty">' +
                escapeHtml(strings.projects_empty || 'No projects yet.') + '</p>';
            return;
        }

        const wrapClass = full ? 'np-projects' : 'np-projects np-projects--compact';
        const canPin = !!(strings && strings._canPin);
        listEl.innerHTML = '<div class="' + wrapClass + '">' + items.map((p) => {
            let languages = [];
            try {
                languages = JSON.parse(p.languages || '[]');
            } catch (e2) {
                languages = [];
            }
            if (!Array.isArray(languages)) {
                languages = [];
            }

            let topics = [];
            try {
                topics = JSON.parse(p.topics || '[]');
            } catch (e3) {
                topics = [];
            }
            if (!Array.isArray(topics)) {
                topics = [];
            }

            const bodyText = (p.readme || p.description || '').trim();
            const badges = [];
            if (p.pinned) {
                badges.push('<span class="np-badge np-badge--pin">' +
                    escapeHtml(strings.pinned || 'Pinned') + '</span>');
            }
            if (p.is_fork) {
                badges.push('<span class="np-badge np-badge--muted">' +
                    escapeHtml(strings.project_fork || 'Fork') + '</span>');
            }
            if (p.visibility && String(p.visibility).toLowerCase() === 'private') {
                badges.push('<span class="np-badge np-badge--warn">' +
                    escapeHtml(strings.project_private || 'Private') + '</span>');
            }

            if (!full) {
                const stack = languages.length
                    ? languages.slice(0, 3).map((l) => l.name).join(', ')
                    : (p.primary_language || '');
                const desc = bodyText
                    ? escapeHtml(bodyText.length > 120 ? bodyText.slice(0, 120) + '…' : bodyText)
                    : '';
                return '' +
                    '<article class="np-project np-project--compact' +
                    (p.pinned ? ' is-pinned' : '') + '">' +
                    '<div class="np-project__head">' +
                    '<h4 class="np-project__title"><a href="' + escapeHtml(p.url) +
                    '" target="_blank" rel="noopener">' + escapeHtml(p.fullname || p.name) + '</a></h4>' +
                    (p.pinned
                        ? '<span class="np-badge np-badge--pin">' +
                            escapeHtml(strings.pinned || 'Pinned') + '</span>'
                        : '') +
                    '</div>' +
                    (desc ? '<div class="np-project__desc">' + desc + '</div>' : '') +
                    '<div class="np-project__meta">' +
                    '<span>★ ' + (p.stars || 0) + '</span>' +
                    '<span>⑂ ' + (p.forks || 0) + '</span>' +
                    (stack ? '<span>' + escapeHtml(stack) + '</span>' : '') +
                    '</div></article>';
            }

            const readmeHtml = bodyText
                ? '<div class="np-project__readme">' +
                    '<div class="np-project__readme-label">' +
                    escapeHtml(strings.project_readme || 'README.md overview') + '</div>' +
                    '<div class="np-project__desc">' +
                    escapeHtml(bodyText.length > 900 ? bodyText.slice(0, 900) + '…' : bodyText) +
                    '</div></div>'
                : '<div class="np-project__desc np-project__desc--empty">' +
                    escapeHtml(strings.project_no_description || 'No README.md found for this repository.') +
                    '</div>';

            const stackRows = languages.length
                ? '<div class="np-project__stack">' +
                    '<div class="np-project__stack-label">' +
                    escapeHtml(strings.project_stack || 'Tech stack') + '</div>' +
                    '<ul class="np-langbars">' +
                    languages.slice(0, 6).map((l) => {
                        const pct = Math.max(0, Math.min(100, Number(l.pct) || 0));
                        const color = LANG_COLORS[l.name] || '#64748b';
                        return '<li class="np-langbars__row">' +
                            '<div class="np-langbars__top">' +
                            '<span class="np-langbars__name">' +
                            '<i class="np-langbars__dot" style="background:' + escapeHtml(color) +
                            '"></i>' + escapeHtml(l.name) + '</span>' +
                            '<strong>' + pct + '%</strong></div>' +
                            '<div class="np-langbars__track"><span style="width:' + pct +
                            '%;background:' + escapeHtml(color) + '"></span></div></li>';
                    }).join('') +
                    '</ul></div>'
                : (p.primary_language
                    ? '<div class="np-project__stack"><span class="np-tag">' +
                        escapeHtml(p.primary_language) + '</span></div>'
                    : '');

            const topicsHtml = topics.length
                ? '<div class="np-project__topics">' +
                    topics.slice(0, 8).map((t) =>
                        '<span class="np-tag">' + escapeHtml(t) + '</span>').join('') +
                    '</div>'
                : '';

            let updated = '';
            if (p.lastpush) {
                try {
                    updated = new Date(Number(p.lastpush) * 1000).toLocaleDateString();
                } catch (e4) {
                    updated = '';
                }
            }

            return '' +
                '<article class="np-project' + (p.pinned ? ' is-pinned' : '') + '">' +
                '<div class="np-project__head">' +
                '<h4 class="np-project__title"><a href="' + escapeHtml(p.url) +
                '" target="_blank" rel="noopener">' + escapeHtml(p.fullname || p.name) + '</a></h4>' +
                '<div class="np-project__head-actions">' +
                (canPin
                    ? '<button type="button" class="np-project__pin' + (p.pinned ? ' is-on' : '') +
                        '" data-action="toggle-pin" data-project-id="' + escapeHtml(p.id) +
                        '" title="' + escapeHtml(p.pinned
                            ? (strings.unpin || 'Unpin')
                            : (strings.pin || 'Pin')) + '">' +
                        (p.pinned ? '★' : '☆') + '</button>'
                    : '') +
                (badges.length ? '<div class="np-project__badges">' + badges.join('') + '</div>' : '') +
                '</div></div>' +
                '<div class="np-project__meta">' +
                '<span>★ ' + fmtCount(p.stars) + ' ' +
                escapeHtml(strings.project_stars || 'Stars') + '</span>' +
                '<span>⑂ ' + fmtCount(p.forks) + ' ' +
                escapeHtml(strings.project_forks || 'Forks') + '</span>' +
                (updated ? '<span>' + escapeHtml(strings.project_updated || 'Last push') +
                    ': ' + escapeHtml(updated) + '</span>' : '') +
                '</div>' +
                readmeHtml +
                stackRows +
                topicsHtml +
                '</article>';
        }).join('') + '</div>';
    };

    const renderGithubFull = (gh, strings) => {
        const stats = (gh && gh.stats) || {};
        const profileUrl = gh.profileurl || stats.profileurl || ('https://github.com/' + gh.login);
        const bits = [
            [stats.contributionsyear, strings.github_contributions || 'Contributions'],
            [stats.publicrepos, strings.github_repos || 'Repositories'],
            [stats.followers, strings.github_followers || 'Followers'],
            [stats.following, strings.github_following || 'Following'],
            [stats.starsreceived, strings.github_stars_received || 'Stars'],
            [stats.forksreceived, strings.github_forks_received || 'Forks'],
            [stats.gists, strings.github_gists || 'Gists'],
            [stats.contributedto, strings.github_contributed_to || 'Contributed to']
        ];
        if (stats.hasgraphql) {
            bits.push(
                [stats.commitsyear, strings.github_commits || 'Commits'],
                [stats.prsyear, strings.github_prs || 'Pull requests'],
                [stats.issuesyear, strings.github_issues || 'Issues'],
                [stats.reviewsyear, strings.github_reviews || 'Reviews']
            );
        }
        return '' +
            '<div class="np-gh-full">' +
            '<a class="np-gh-full__link" href="' + escapeHtml(profileUrl) +
            '" target="_blank" rel="noopener">@' + escapeHtml(gh.login) + '</a>' +
            (stats.bio ? '<p class="np-gh-full__bio">' + escapeHtml(stats.bio) + '</p>' : '') +
            '<ul class="np-gh-compact np-gh-compact--full">' +
            bits.map((b) => '<li><strong>' + fmtCount(b[0]) + '</strong><span>' +
                escapeHtml(b[1]) + '</span></li>').join('') +
            '</ul></div>';
    };

    const renderGithubStats = (gh, strings) => {
        gh = gh || {};
        if (!gh.enabled || !gh.connected || !gh.login) {
            return '';
        }
        const stats = gh.stats || {};
        const profileUrl = gh.profileurl || stats.profileurl || ('https://github.com/' + gh.login);
        const meta = [];
        if (stats.company) {
            meta.push(stats.company);
        }
        if (stats.location) {
            meta.push(stats.location);
        }
        return '' +
            '<div class="np-side__section">' +
            '<h3>' + escapeHtml(strings.developmentstats || 'Development Stats') + '</h3>' +
            '<a class="np-side__gh" href="' + escapeHtml(profileUrl) + '" target="_blank" rel="noopener">' +
            '<span class="np-side__plat-dot" style="background:#24292f"></span>' +
            '<span class="np-side__plat-name">@' + escapeHtml(gh.login) + '</span>' +
            '<span class="np-side__check" aria-hidden="true">✓</span>' +
            '<span class="np-side__ext" aria-hidden="true">↗</span>' +
            '</a>' +
            (meta.length ? '<div class="np-side__meta">' + escapeHtml(meta.join(' · ')) + '</div>' : '') +
            '<ul class="np-side__gh-metrics">' +
            '<li><strong>' + fmtCount(stats.contributionsyear) + '</strong>' +
            '<span>' + escapeHtml(strings.github_contributions || 'Contributions') + '</span></li>' +
            '<li><strong>' + fmtCount(stats.publicrepos) + '</strong>' +
            '<span>' + escapeHtml(strings.github_repos || 'Repositories') + '</span></li>' +
            '<li><strong>' + fmtCount(stats.followers) + '</strong>' +
            '<span>' + escapeHtml(strings.github_followers || 'Followers') + '</span></li>' +
            '</ul></div>';
    };

    const ratingHistoryFor = (p) => {
        const detail = parseDetail(p);
        const contests = Array.isArray(detail.contestHistory) ? detail.contestHistory.slice() : [];

        // Prefer explicit ratingHistory when present (Codeforces seeds old→new).
        let hist = Array.isArray(detail.ratingHistory) ? detail.ratingHistory.slice() : [];
        hist = hist.map((h) => ({
            date: h.date || '',
            rating: Number(h.rating),
            name: h.name || h.title || h.contestName || '',
            rank: h.rank
        })).filter((h) => !isNaN(h.rating) && h.rating >= 0);
        hist.sort((a, b) => String(a.date).localeCompare(String(b.date)));
        if (hist.length >= 2) {
            return hist;
        }

        // Build from contest history — includes contest name + date + rating.
        const fromContests = contests
            .filter((c) => c && c.rating != null && Number(c.rating) > 0)
            .map((c) => ({
                date: c.date || '',
                rating: Number(c.rating),
                name: c.name || c.title || c.contestName || '',
                rank: c.rank,
                oldRating: c.oldRating != null ? Number(c.oldRating) : null
            }))
            .filter((h) => !isNaN(h.rating) && h.rating > 0);
        fromContests.sort((a, b) => String(a.date).localeCompare(String(b.date)));

        if (fromContests.length >= 2) {
            return fromContests.map((h) => ({
                date: h.date,
                rating: h.rating,
                name: h.name,
                rank: h.rank
            }));
        }

        // Single contest: plot oldRating → newRating so the graph still renders.
        if (fromContests.length === 1) {
            const c = fromContests[0];
            const old = (c.oldRating != null && !isNaN(c.oldRating)) ? c.oldRating : 0;
            return [
                {date: c.date, rating: old, name: c.name, rank: c.rank},
                {date: c.date, rating: c.rating, name: c.name, rank: c.rank}
            ];
        }

        return hist.length ? hist : fromContests;
    };

    const collectRatingSeries = (connected) => {
        return (connected || []).map((p) => {
            const meta = PLATFORM_META[p.platform] || {color: '#64748b', label: p.label};
            const hist = ratingHistoryFor(p);
            const detail = parseDetail(p);
            const stats = detail.stats || {};
            const ratings = hist.map((h) => h.rating);
            const maxFromHist = ratings.length ? Math.max.apply(null, ratings) : 0;
            const current = p.rating
                ? Math.round(p.rating)
                : (ratings.length ? Math.round(ratings[ratings.length - 1]) : 0);
            return {
                platform: p.platform,
                label: p.label || meta.label,
                color: meta.color,
                handle: p.handle || '',
                hist: hist,
                current: current,
                max: Math.round(Number(stats.maxRating) || maxFromHist || current || 0),
                contests: Number(p.contests || 0),
                ranktext: p.ranktext || '',
                topPercentage: detail.topPercentage != null ? detail.topPercentage : stats.topPercentage
            };
        }).filter((s) => s.hist.length >= 2 || s.current > 0);
    };

    const renderRatingChart = (mountEl, seriesList, strings, activeKey) => {
        if (!mountEl) {
            return;
        }
        strings = strings || {};
        const list = seriesList || [];
        if (!list.length) {
            mountEl.innerHTML = '<p class="np-card__empty">' +
                escapeHtml(strings.noratinghistory || 'No rating history yet.') + '</p>';
            return;
        }

        let active = list.find((s) => s.platform === activeKey) || list[0];
        const paint = () => {
            const hist = active.hist || [];
            const color = active.color || ACCENT;
            const pts = hist.map((h, i) => ({
                xIndex: i,
                rating: h.rating,
                date: h.date,
                name: h.name || '',
                rank: h.rank
            }));

            const tabs = list.map((s) => {
                const isOn = s.platform === active.platform;
                return '<button type="button" class="np-rating-tab' + (isOn ? ' is-active' : '') +
                    '" data-platform="' + escapeHtml(s.platform) + '" style="--tab-color:' +
                    escapeHtml(s.color) + '">' +
                    '<span class="np-rating-tab__dot"></span>' +
                    '<span class="np-rating-tab__label">' + escapeHtml(shortPlatLabel(s.label)) + '</span>' +
                    '<span class="np-rating-tab__val">' + (s.current ? fmtCount(s.current) : '—') +
                    '</span></button>';
            }).join('');

            const metaBits = [];
            if (active.current) {
                metaBits.push('<span><em>' + escapeHtml(strings.rating || 'Rating') +
                    '</em> <strong style="color:' + escapeHtml(color) + '">' +
                    fmtCount(active.current) + '</strong></span>');
            }
            if (active.max) {
                metaBits.push('<span><em>' + escapeHtml(strings.maxcolon || 'max') +
                    '</em> <strong>' + fmtCount(active.max) + '</strong></span>');
            }
            if (active.contests) {
                metaBits.push('<span><em>' + escapeHtml(strings.contests || 'Contests') +
                    '</em> <strong>' + fmtCount(active.contests) + '</strong></span>');
            }
            if (active.topPercentage != null && active.topPercentage !== '') {
                metaBits.push('<span><em>' + escapeHtml(strings.toppercent || 'Top') +
                    '</em> <strong>' + escapeHtml(String(active.topPercentage)) + '%</strong></span>');
            }

            let chartHtml = '<p class="np-card__empty">' +
                escapeHtml(strings.noratinghistory || 'No rating history yet.') + '</p>';

            if (pts.length >= 2) {
                const w = 720;
                const h = 220;
                const padL = 44;
                const padR = 16;
                const padT = 18;
                const padB = 36;
                const ratings = pts.map((p) => p.rating);
                let min = Math.min.apply(null, ratings);
                let max = Math.max.apply(null, ratings);
                if (min === max) {
                    min = Math.max(0, min - 50);
                    max = max + 50;
                }
                const span = Math.max(1, max - min);
                const coords = pts.map((p, i) => {
                    const x = padL + (i / (pts.length - 1)) * (w - padL - padR);
                    const y = padT + (1 - ((p.rating - min) / span)) * (h - padT - padB);
                    return {x: x, y: y, p: p};
                });
                const line = coords.map((c) => c.x.toFixed(1) + ',' + c.y.toFixed(1)).join(' ');
                const smooth = smoothLinePath(coords);
                const areaPath = smooth + ' L' + (w - padR) + ' ' + (h - padB) +
                    ' L' + padL + ' ' + (h - padB) + ' Z';
                const gid = 'np-rg-' + Math.random().toString(36).slice(2, 9);

                const yTicks = [min, min + span / 2, max].map((v) => {
                    const y = padT + (1 - ((v - min) / span)) * (h - padT - padB);
                    return '<g class="np-rating-axis">' +
                        '<line x1="' + padL + '" x2="' + (w - padR) + '" y1="' + y.toFixed(1) +
                        '" y2="' + y.toFixed(1) + '" stroke="#e8eef5" stroke-width="1"/>' +
                        '<text x="' + (padL - 8) + '" y="' + (y + 3).toFixed(1) +
                        '" text-anchor="end" class="np-rating-axis__label">' +
                        Math.round(v) + '</text></g>';
                }).join('');

                const xLabels = [];
                const labelIdx = [0, Math.floor((pts.length - 1) / 2), pts.length - 1];
                labelIdx.forEach((idx) => {
                    const c = coords[idx];
                    if (!c || !c.p.date) {
                        return;
                    }
                    xLabels.push('<text x="' + c.x.toFixed(1) + '" y="' + (h - 10) +
                        '" text-anchor="middle" class="np-rating-axis__label">' +
                        escapeHtml(c.p.date) + '</text>');
                });

                const dots = coords.map((c, i) => {
                    return '<g class="np-rating-pt" data-idx="' + i + '">' +
                        '<circle class="np-rating-pt__hit" cx="' + c.x.toFixed(1) + '" cy="' +
                        c.y.toFixed(1) + '" r="14" fill="transparent"></circle>' +
                        '<circle class="np-rating-pt__dot" cx="' + c.x.toFixed(1) + '" cy="' +
                        c.y.toFixed(1) + '" r="3.5" fill="#fff" stroke="' + escapeHtml(color) +
                        '" stroke-width="2.25"></circle></g>';
                }).join('');

                chartHtml =
                    '<div class="np-rating-chart" data-region="rating-chart">' +
                    '<svg class="np-rating-area" viewBox="0 0 ' + w + ' ' + h +
                    '" width="100%" height="' + h + '" preserveAspectRatio="xMidYMid meet" role="img">' +
                    '<defs><linearGradient id="' + gid + '" x1="0" y1="0" x2="0" y2="1">' +
                    '<stop offset="0%" stop-color="' + escapeHtml(color) + '" stop-opacity="0.22"/>' +
                    '<stop offset="100%" stop-color="' + escapeHtml(color) + '" stop-opacity="0"/>' +
                    '</linearGradient></defs>' +
                    yTicks +
                    '<path fill="url(#' + gid + ')" d="' + areaPath + '"></path>' +
                    '<path fill="none" stroke="' + escapeHtml(color) +
                    '" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" d="' +
                    smooth + '"></path>' +
                    dots +
                    xLabels.join('') +
                    '</svg>' +
                    '<div class="np-rating-tip" data-region="rating-tip" hidden></div>' +
                    '<div class="np-rating-legend">' +
                    '<span class="np-rating-legend__swatch" style="background:' + escapeHtml(color) +
                    '"></span>' +
                    '<span>' + escapeHtml(shortPlatLabel(active.label)) + ' ' +
                    escapeHtml(strings.rating || 'Rating') + '</span>' +
                    (active.handle ? '<span class="np-rating-legend__handle">@' +
                        escapeHtml(active.handle) + '</span>' : '') +
                    '</div></div>';
            }

            mountEl.innerHTML =
                '<div class="np-rating-tabs">' + tabs + '</div>' +
                '<div class="np-rating-meta">' + metaBits.join('') + '</div>' +
                chartHtml;

            mountEl.querySelectorAll('.np-rating-tab').forEach((btn) => {
                btn.addEventListener('click', () => {
                    const key = btn.getAttribute('data-platform');
                    active = list.find((s) => s.platform === key) || active;
                    paint();
                });
            });

            const tip = mountEl.querySelector('[data-region="rating-tip"]');
            const chart = mountEl.querySelector('[data-region="rating-chart"]');
            if (tip && chart && pts.length >= 2) {
                const showTip = (idx, el) => {
                    const p = pts[idx];
                    if (!p) {
                        return;
                    }
                    const contestName = p.name || (strings.contest || 'Contest');
                    const dateText = p.date || '—';
                    tip.innerHTML =
                        '<div class="np-rating-tip__name">' + escapeHtml(contestName) + '</div>' +
                        '<div class="np-rating-tip__row">' +
                        '<span>' + escapeHtml(strings.rating || 'Rating') + '</span>' +
                        '<strong style="color:' + escapeHtml(color) + '">' +
                        fmtCount(p.rating) + '</strong></div>' +
                        '<div class="np-rating-tip__row">' +
                        '<span>' + escapeHtml(strings.date || 'Date') + '</span>' +
                        '<strong>' + escapeHtml(dateText) + '</strong></div>';
                    tip.hidden = false;
                    const rect = el.getBoundingClientRect();
                    const box = chart.getBoundingClientRect();
                    let left = rect.left - box.left + rect.width / 2;
                    tip.style.left = left + 'px';
                    tip.style.top = (rect.top - box.top - 8) + 'px';
                    tip.style.transform = 'translate(-50%, -100%)';
                };
                const hideTip = () => {
                    tip.hidden = true;
                };
                mountEl.querySelectorAll('.np-rating-pt').forEach((g) => {
                    const idx = parseInt(g.getAttribute('data-idx'), 10);
                    const hit = g.querySelector('.np-rating-pt__hit');
                    g.addEventListener('mouseenter', () => showTip(idx, hit || g));
                    g.addEventListener('mouseleave', hideTip);
                    g.addEventListener('focusin', () => showTip(idx, hit || g));
                    g.addEventListener('focusout', hideTip);
                });
            }
        };

        paint();
    };

    const pickRatingPlatform = (connected) => {
        const series = collectRatingSeries(connected);
        const withHist = series.filter((s) => s.hist.length >= 2);
        const lc = withHist.find((s) => s.platform === 'leetcode');
        return lc || withHist[0] || series[0] || null;
    };

    const countActiveDays = (heatPoints, filter) => {
        // filter: 'all' | 'YYYY' | 'current' (rolling ~12 months)
        const mode = filter || 'all';
        const today = new Date();
        today.setHours(0, 0, 0, 0);
        const thisYear = today.getFullYear();
        let rangeStart = null;
        let rangeEnd = today;
        let yearPrefix = '';

        if (mode === 'current') {
            rangeStart = new Date(today);
            rangeStart.setDate(rangeStart.getDate() - 364);
            rangeStart.setHours(0, 0, 0, 0);
        } else if (mode !== 'all' && /^\d{4}$/.test(String(mode))) {
            yearPrefix = String(mode);
            const y = Number(mode);
            rangeStart = new Date(y, 0, 1);
            rangeEnd = (y === thisYear) ? today : new Date(y, 11, 31);
            rangeEnd.setHours(0, 0, 0, 0);
        }

        const seen = {};
        let fromHeat = 0;
        (heatPoints || []).forEach((pt) => {
            if (!pt || !pt.date) {
                return;
            }
            if ((parseInt(pt.count, 10) || 0) <= 0) {
                return;
            }
            if (yearPrefix && String(pt.date).slice(0, 4) !== yearPrefix) {
                return;
            }
            if (rangeStart) {
                const parts = String(pt.date).split('-');
                if (parts.length !== 3) {
                    return;
                }
                const d = new Date(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]));
                d.setHours(0, 0, 0, 0);
                if (d < rangeStart || d > rangeEnd) {
                    return;
                }
            }
            const bd = pt.breakdown || {};
            let coding = 0;
            Object.keys(bd).forEach((k) => {
                if (k !== 'github') {
                    coding += Number(bd[k]) || 0;
                }
            });
            if (!Object.keys(bd).length) {
                coding = parseInt(pt.count, 10) || 0;
            }
            if (coding <= 0 || seen[pt.date]) {
                return;
            }
            seen[pt.date] = true;
            fromHeat++;
        });
        return fromHeat;
    };

    const renderContestHistory = (items, strings, limit) => {
        const rows = (items || []).slice(0, limit || 25);
        if (!rows.length) {
            return '<p class="np-card__empty">' +
                escapeHtml(strings.nocontests || 'No contests attended yet.') + '</p>';
        }
        return '' +
            '<div class="np-chistory">' +
            '<div class="np-chistory__head" aria-hidden="true">' +
            '<span>' + escapeHtml(strings.contest || 'Contest') + '</span>' +
            '<span>' + escapeHtml(strings.platforms || 'Platform') + '</span>' +
            '<span>' + escapeHtml(strings.date || 'Date') + '</span>' +
            '<span>' + escapeHtml(strings.rank || 'Rank') + '</span>' +
            '<span>' + escapeHtml(strings.rating || 'Rating') + '</span>' +
            '<span>' + escapeHtml(strings.solved || 'Solved') + '</span>' +
            '</div>' +
            '<ul class="np-chistory__list">' +
            rows.map((c) => {
                const meta = PLATFORM_META[c.platform] || {color: '#64748b'};
                let solved = '—';
                if (c.problemsSolved != null && c.problemsSolved !== '') {
                    solved = c.totalProblems
                        ? fmtCount(c.problemsSolved) + '/' + fmtCount(c.totalProblems)
                        : fmtCount(c.problemsSolved);
                }
                const rank = (c.rank != null && c.rank !== '') ? fmtCount(c.rank) : '—';
                const rating = (c.rating != null && Number(c.rating) > 0) ? fmtCount(c.rating) : '—';
                return '<li class="np-chistory__row">' +
                    '<div class="np-chistory__contest">' +
                    '<span class="np-side__plat-dot" style="background:' + escapeHtml(meta.color) +
                    '"></span>' +
                    '<span class="np-chistory__name" title="' + escapeHtml(c.name) + '">' +
                    escapeHtml(c.name) + '</span></div>' +
                    '<div class="np-chistory__plat">' + escapeHtml(c.platformLabel || '') + '</div>' +
                    '<div class="np-chistory__date">' + escapeHtml(c.date || '—') + '</div>' +
                    '<div class="np-chistory__rank">' + escapeHtml(String(rank)) + '</div>' +
                    '<div class="np-chistory__rating">' + escapeHtml(String(rating)) + '</div>' +
                    '<div class="np-chistory__solved">' + escapeHtml(String(solved)) + '</div>' +
                    '</li>';
            }).join('') +
            '</ul></div>';
    };

    const renderAlerts = (connected, strings, neverStr) => {
        const alerts = [];
        (connected || []).forEach((p) => {
            if (p.lasterror) {
                alerts.push({
                    kind: 'error',
                    text: (p.label || p.platform) + ': ' + p.lasterror
                });
            } else if (p.note && !/browser import/i.test(String(p.note))) {
                alerts.push({
                    kind: 'warn',
                    text: (p.label || p.platform) + ': ' + p.note
                });
            }
        });
        if (!alerts.length) {
            const latest = (connected || []).reduce((max, p) => Math.max(max, Number(p.lastfetch || 0)), 0);
            if (latest) {
                alerts.push({
                    kind: 'ok',
                    text: (strings.lastfetched || 'Last updated') + ': ' + relativeWhen(latest, neverStr)
                });
            }
        }
        if (!alerts.length) {
            return '';
        }
        return '<div class="np-alerts">' + alerts.slice(0, 4).map((a) =>
            '<div class="np-alert np-alert--' + escapeHtml(a.kind) + '">' +
            escapeHtml(a.text) + '</div>').join('') + '</div>';
    };

    const githubHeatPoints = (merged) => {
        return (merged || []).map((p) => {
            const bd = p.breakdown || {};
            const count = Number(bd.github || 0);
            return {
                date: p.date,
                count: count,
                breakdown: count > 0 ? {github: count} : {}
            };
        }).filter((p) => p.date);
    };

    const codingHeatPoints = (merged) => {
        return (merged || []).map((p) => {
            const bd = p.breakdown || {};
            const keys = Object.keys(bd).filter((k) => k !== 'github');
            let count = 0;
            const next = {};
            keys.forEach((k) => {
                const n = Number(bd[k] || 0);
                if (n > 0) {
                    next[k] = n;
                    count += n;
                }
            });
            if (!keys.length && Number(p.count || 0) > 0 && !bd.github) {
                count = Number(p.count || 0);
            }
            return {
                date: p.date,
                count: count,
                breakdown: next
            };
        }).filter((p) => p.date);
    };

    const renderCodolioDash = (dashEl, data, cfg) => {
        if (!dashEl) {
            return;
        }
        const strings = Object.assign({}, (cfg && cfg.strings) || {});
        const canManage = !!(cfg && cfg.canManage);
        strings._canPin = canManage && !!(cfg && cfg.ismine !== false);
        const connectUrl = (cfg && cfg.connectUrl) || '';
        const devUrl = (cfg && cfg.devUrl) || connectUrl;
        const solvingUrl = (cfg && cfg.solvingUrl) || '';
        const tab = (cfg && cfg.activeTab) === 'dev' ? 'dev' : 'solving';
        const user = (cfg && cfg.user) || {};
        const platforms = data.platforms || [];
        const connected = platforms.filter((p) => p.connected);
        const gh = data.github || {};
        const hasGithub = !!(gh.enabled && gh.connected && gh.login);
        const projects = data.projects || [];
        const stats = gh.stats || {};

        let heatPoints = [];
        try {
            heatPoints = JSON.parse(data.mergedheatmap || '[]');
        } catch (e) {
            heatPoints = [];
        }

        const displayName = user.fullname || stats.name ||
            (hasGithub ? gh.login : '') ||
            (connected[0] && connected[0].handle) ||
            (strings.profile || 'Profile');
        const handle = hasGithub
            ? '@' + gh.login
            : (connected[0] && connected[0].handle ? '@' + connected[0].handle : '');
        const avatarUrl = gh.avatarurl || user.avatarurl || '';
        const avatarHtml = avatarUrl
            ? '<img class="np-side__avatar" src="' + escapeHtml(avatarUrl) + '" alt="">'
            : '<div class="np-side__avatar np-side__avatar--initials">' +
                escapeHtml(initialsFrom(displayName)) + '</div>';

        const profileBlock =
            '<div class="np-side__profile">' +
            avatarHtml +
            '<div class="np-side__name">' + escapeHtml(displayName) + '</div>' +
            (handle ? '<div class="np-side__handle">' + escapeHtml(handle) + '</div>' : '') +
            '</div>';

        if (tab === 'dev') {
            const projectCount = Number(data.projectcount || projects.length || 0);
            const connectGh = canManage && connectUrl
                ? '<a class="np-side__add" href="' + escapeHtml(connectUrl) + '">' +
                    escapeHtml(strings.githubconnect || 'GitHub projects') + '</a>'
                : '';
            const solvingLink = solvingUrl
                ? '<a class="np-side__rank-link" href="' + escapeHtml(solvingUrl) + '">' +
                    escapeHtml(strings.problemsolvingstats || 'Problem Solving Stats') + '</a>'
                : '';

            dashEl.innerHTML =
                '<aside class="np-side">' +
                profileBlock +
                renderGithubStats(gh, strings) +
                (hasGithub ? '' : '<div class="np-side__section">' + connectGh + '</div>') +
                '<div class="np-side__rank">' +
                '<div class="np-side__rank-num">' + fmtCount(projectCount) + '</div>' +
                '<div class="np-side__rank-label">' + escapeHtml(strings.projects || 'Projects') + '</div>' +
                solvingLink +
                '</div>' +
                '</aside>' +
                '<main class="np-main">' +
                '<div class="np-main__row np-main__row--devstats">' +
                '<div class="np-statcard"><div class="np-statcard__value">' +
                fmtCount(stats.contributionsyear) + '</div><div class="np-statcard__label">' +
                escapeHtml(strings.github_contributions || 'Contributions') + '</div></div>' +
                '<div class="np-statcard"><div class="np-statcard__value">' +
                fmtCount(stats.publicrepos) + '</div><div class="np-statcard__label">' +
                escapeHtml(strings.github_repos || 'Repositories') + '</div></div>' +
                '<div class="np-statcard"><div class="np-statcard__value">' +
                fmtCount(stats.followers) + '</div><div class="np-statcard__label">' +
                escapeHtml(strings.github_followers || 'Followers') + '</div></div>' +
                '<div class="np-statcard"><div class="np-statcard__value">' +
                fmtCount(stats.starsreceived) + '</div><div class="np-statcard__label">' +
                escapeHtml(strings.github_stars_received || 'Stars') + '</div></div>' +
                '</div>' +
                (hasGithub
                    ? '<div class="np-main__row"><div class="np-heatcard">' +
                        '<div class="np-heatmap-wrap np-heatmap-wrap--codolio">' +
                        '<div class="np-heatmap" data-region="heatmap"></div>' +
                        '</div></div></div>' +
                        '<div class="np-main__row"><div class="np-card">' +
                        '<header class="np-card__head"><h3 class="np-card__name">' +
                        escapeHtml(strings.github_stats_title || 'GitHub') + '</h3></header>' +
                        '<div data-region="github-panel"></div></div></div>'
                    : '') +
                '<div class="np-main__row"><div class="np-card">' +
                '<header class="np-card__head"><h3 class="np-card__name">' +
                escapeHtml(strings.projects || 'Projects') + '</h3>' +
                '<span class="np-card__count">' + fmtCount(projectCount) + '</span></header>' +
                '<div data-region="projects"></div></div></div>' +
                '</main>';

            const ghPanel = dashEl.querySelector('[data-region="github-panel"]');
            if (ghPanel && hasGithub) {
                ghPanel.innerHTML = renderGithubFull(gh, strings);
            }
            const projectsEl = dashEl.querySelector('[data-region="projects"]');
            if (projects.length) {
                renderProjects(projectsEl, projects, strings, 20, 'full');
            } else if (projectsEl) {
                projectsEl.innerHTML = '<p class="np-card__empty">' +
                    escapeHtml(strings.projects_empty || 'No projects yet.') + '</p>';
            }
            dashEl._heatPoints = githubHeatPoints(heatPoints);
            dashEl._heatStreakHint = {current: 0, max: 0};
            return;
        }

        // —— Problem Solving Stats ——
        let easy = 0;
        let medium = 0;
        let hard = 0;
        let others = 0;
        connected.forEach((p) => {
            const e = emhFromPlatform(p);
            easy += e.easy;
            medium += e.medium;
            hard += e.hard;
            others += e.others;
        });
        const emhTotal = easy + medium + hard + others;
        const totalSolved = Number(data.totalsolved || 0) || emhTotal;
        const totalContests = Number(data.totalcontests || 0);
        const codingHeat = codingHeatPoints(heatPoints);
        const activedays = countActiveDays(codingHeat, 'all');
        const contestHistory = collectContestHistory(connected);

        const platformRows = connected.map((p) => {
            const meta = PLATFORM_META[p.platform] || {color: '#64748b', label: p.label};
            const url = platformProfileUrl(p.platform, p.handle);
            const link = url
                ? '<a class="np-side__ext" href="' + escapeHtml(url) +
                    '" target="_blank" rel="noopener" aria-label="Open">↗</a>'
                : '<span class="np-side__ext" aria-hidden="true">↗</span>';
            let status;
            if (p.lasterror) {
                status = '<span class="np-side__plat-err" title="' + escapeHtml(p.lasterror) + '">!</span>';
            } else if (p.verified || p.lastfetch) {
                status = '<span class="np-side__check" title="' +
                    escapeHtml(relativeWhen(p.lastfetch, strings.never || 'Never')) +
                    '" aria-hidden="true">✓</span>';
            } else {
                status = '<span class="np-side__plat-pending" title="Not synced yet">·</span>';
            }
            const sync = p.lastfetch
                ? '<span class="np-side__plat-sync">' +
                    escapeHtml(relativeWhen(p.lastfetch, strings.never || 'Never')) + '</span>'
                : '';
            return '<li class="np-side__plat">' +
                '<span class="np-side__plat-dot" style="background:' + escapeHtml(meta.color) + '"></span>' +
                '<div class="np-side__plat-text">' +
                '<span class="np-side__plat-name">' + escapeHtml(p.label || meta.label) + '</span>' +
                (p.handle ? '<span class="np-side__plat-handle">@' + escapeHtml(p.handle) + '</span>' : '') +
                sync +
                '</div>' +
                '<span class="np-side__plat-solved" title="' +
                escapeHtml(strings.solved || 'Solved') + '">' + fmtCount(p.totalsolved) + '</span>' +
                status +
                link +
                '</li>';
        }).join('');

        const addPlatform = canManage && connectUrl
            ? '<a class="np-side__add" href="' + escapeHtml(connectUrl) + '">' +
                escapeHtml(strings.addplatform || 'Add Platform') + '</a>'
            : '';

        const contestByPlat = connected.map((p) => {
            const meta = PLATFORM_META[p.platform] || {color: '#64748b', label: p.label};
            return {
                value: Number(p.contests || 0),
                color: meta.color,
                label: p.label || meta.label
            };
        }).filter((s) => s.value > 0);

        const contestChartHtml = contestBarsHtml(contestByPlat, totalContests, strings);

        const dsaDonut = donutHtml(
            [
                {value: easy, color: '#22c55e', label: strings.easy || 'Easy'},
                {value: medium, color: '#f59e0b', label: strings.medium || 'Medium'},
                {value: hard, color: '#ef4444', label: strings.hard || 'Hard'},
                {value: others, color: '#64748b', label: strings.others || 'Others'}
            ],
            emhTotal,
            fmtCount(emhTotal || totalSolved),
            strings.bydifficulty || 'Based on Difficulty'
        );

        const platformSolvedSegs = connected.map((p) => {
            const meta = PLATFORM_META[p.platform] || {color: '#64748b', label: p.label};
            return {
                value: Number(p.totalsolved || 0),
                color: meta.color,
                label: p.label || meta.label
            };
        }).filter((s) => s.value > 0);
        const platformSolvedTotal = platformSolvedSegs.reduce((a, s) => a + s.value, 0);
        const platformDonut = columnChartHtml(
            platformSolvedSegs,
            platformSolvedTotal,
            strings.byplatform || 'By Platform'
        );

        const ratingSeries = collectRatingSeries(connected);
        const defaultRating = pickRatingPlatform(connected);
        const alertsHtml = renderAlerts(connected, strings, strings.never || 'Never');
        const historyCardBody = renderContestHistory(contestHistory, strings, 30);
        const devLink = canManage && (devUrl || connectUrl)
            ? '<a class="np-side__rank-link" href="' + escapeHtml(devUrl || connectUrl) + '">' +
                escapeHtml(strings.developmentstats || 'Development Stats') + '</a>'
            : '';

        dashEl.innerHTML =
            '<aside class="np-side">' +
            profileBlock +
            '<div class="np-side__section">' +
            '<h3>' + escapeHtml(strings.problemsolvingstats || 'Problem Solving Stats') + '</h3>' +
            '<ul class="np-side__platforms">' + platformRows + '</ul>' +
            addPlatform +
            '</div>' +
            '<div class="np-side__rank">' +
            '<div class="np-side__rank-num">' + fmtCount(connected.length) + '</div>' +
            '<div class="np-side__rank-label">' + escapeHtml(strings.platforms || 'Platforms') + '</div>' +
            devLink +
            '</div>' +
            '</aside>' +
            '<main class="np-main">' +
            alertsHtml +
            '<div class="np-main__row np-main__row--top">' +
            '<div class="np-statcard">' +
            '<div class="np-statcard__value">' + fmtCount(totalSolved) + '</div>' +
            '<div class="np-statcard__label">' + escapeHtml(strings.questionsolved || 'Questions Solved') + '</div>' +
            '</div>' +
            '<div class="np-statcard np-statcard--activedays">' +
            '<div class="np-statcard__value" data-region="active-days-value">' + fmtCount(activedays) + '</div>' +
            '<div class="np-statcard__label">' + escapeHtml(strings.activedays || 'Active days') + '</div>' +
            '</div>' +
            '<div class="np-heatcard">' +
            '<div class="np-heatmap-wrap np-heatmap-wrap--codolio">' +
            '<div class="np-heatmap" data-region="heatmap"></div>' +
            '</div></div></div>' +
            '<div class="np-main__row np-main__row--mid">' +
            '<div class="np-card np-card--contests">' +
            '<header class="np-card__head"><h3 class="np-card__name">' +
            escapeHtml(strings.contestattended || 'Contests Attended') + '</h3></header>' +
            '<div class="np-contests-chart">' +
            '<div class="np-statcard__value np-statcard__value--inline">' + fmtCount(totalContests) + '</div>' +
            contestChartHtml +
            '</div>' +
            '</div>' +
            '<div class="np-card np-card--dist">' +
            '<header class="np-card__head"><h3 class="np-card__name">' +
            escapeHtml(strings.questiondistribution || 'Question Distribution') + '</h3></header>' +
            '<div class="np-dist-grid np-dist-grid--two">' +
            '<section class="np-dist-panel">' +
            '<h4 class="np-dist-panel__title">' + escapeHtml(strings.dsa || 'DSA') + '</h4>' +
            dsaDonut +
            '</section>' +
            '<section class="np-dist-panel">' +
            '<h4 class="np-dist-panel__title">' + escapeHtml(strings.platforms || 'Platforms') + '</h4>' +
            platformDonut +
            '</section>' +
            '</div></div></div>' +
            '<div class="np-main__row">' +
            '<div class="np-card np-card--chistory">' +
            '<header class="np-card__head"><h3 class="np-card__name">' +
            escapeHtml(strings.contesthistory || 'Contest History') + '</h3>' +
            '<span class="np-card__count">' + fmtCount(contestHistory.length) + '</span></header>' +
            historyCardBody +
            '</div></div>' +
            '<div class="np-main__row">' +
            '<div class="np-card np-card--rating">' +
            '<header class="np-card__head">' +
            '<h3 class="np-card__name">' + escapeHtml(strings.ratingtrend || 'Rating') + '</h3>' +
            '</header>' +
            '<div data-region="rating-panel"></div>' +
            '</div></div></main>';

        renderRatingChart(
            dashEl.querySelector('[data-region="rating-panel"]'),
            ratingSeries,
            strings,
            defaultRating ? defaultRating.platform : ''
        );

        dashEl._heatPoints = codingHeat;
        dashEl._heatStreakHint = {
            current: Number(data.currentstreak || 0),
            max: Number(data.maxstreak || 0)
        };
        wireDistCharts(dashEl);
    };

    const portfolioArgs = (cfg) => {
        const uid = Number(cfg && cfg.userid) || 0;
        return uid > 0 ? {userid: uid} : {};
    };

    const copyShareLink = (url, strings) => {
        const done = () => {
            Notification.addNotification({
                message: (strings && strings.sharecopied) || 'Portfolio link copied.',
                type: 'success'
            });
        };
        const fail = () => {
            Notification.addNotification({
                message: (strings && strings.sharefailed) || 'Could not copy the link.',
                type: 'error'
            });
        };
        if (navigator.clipboard && navigator.clipboard.writeText) {
            navigator.clipboard.writeText(url).then(done).catch(fail);
            return;
        }
        try {
            const ta = document.createElement('textarea');
            ta.value = url;
            ta.setAttribute('readonly', '');
            ta.style.position = 'absolute';
            ta.style.left = '-9999px';
            document.body.appendChild(ta);
            ta.select();
            document.execCommand('copy');
            document.body.removeChild(ta);
            done();
        } catch (err) {
            fail();
        }
    };

    const togglePin = (projectId, root, cfg) => {
        return Ajax.call([{
            methodname: 'local_nexportfolio_toggle_pin',
            args: {projectid: Number(projectId)}
        }])[0].then(() => loadPortfolio(root, cfg)).catch(Notification.exception);
    };

    const loadPortfolio = (root, cfg) => {
        return Ajax.call([{
            methodname: 'local_nexportfolio_get_portfolio',
            args: portfolioArgs(cfg)
        }])[0].then((data) => {
            if (data && typeof data.ismine === 'boolean') {
                cfg.ismine = data.ismine;
            }
            if (data && data.userid) {
                cfg.userid = data.userid;
            }
            const empty = root.querySelector('[data-region="empty"]');
            const emptyText = root.querySelector('[data-region="empty-text"]');
            const dashEl = root.querySelector('[data-region="dash"]');
            const refreshAllBtn = root.querySelector('[data-action="refresh-all"]');
            const tab = (cfg && cfg.activeTab) === 'dev' ? 'dev' : 'solving';

            const connected = (data.platforms || []).filter((p) => p.connected);
            const hasGithub = !!(data.github && data.github.enabled && data.github.connected && data.github.login);

            const headerEl = root.querySelector('[data-region="nxf-header"]') || root;
            const RING_C = 2 * Math.PI * 42;
            const setHeaderRing = (key, value, pct) => {
                const valEl = headerEl.querySelector('[data-header-stat="' + key + '"]')
                    || root.querySelector('[data-header-stat="' + key + '"]');
                if (valEl) {
                    valEl.textContent = String(value);
                }
                const dial = headerEl.querySelector('[data-region="ring-' + key + '"]')
                    || root.querySelector('[data-region="ring-' + key + '"]');
                if (!dial) {
                    return;
                }
                const p = Math.max(0, Math.min(100, Number(pct) || 0));
                dial.setAttribute('data-pct', String(p));
                const prog = dial.querySelector('.nxf-wring__prog');
                if (prog) {
                    const len = (p / 100) * RING_C;
                    prog.style.strokeDasharray = len.toFixed(2) + ' ' + RING_C.toFixed(2);
                }
            };

            const solved = data.totalsolved || 0;
            const contests = data.totalcontests || 0;
            const streak = data.currentstreak || 0;
            const maxstreak = data.maxstreak || 0;
            const projects = data.projectcount || 0;
            const streakDen = Math.max(maxstreak, streak, 7);

            setHeaderRing('solved', solved, Math.min(100, Math.round((solved / 200) * 100)));
            setHeaderRing('contests', contests, Math.min(100, Math.round((contests / 30) * 100)));
            setHeaderRing('streak', streak, Math.round((streak / streakDen) * 100));
            setHeaderRing('maxstreak', maxstreak, Math.min(100, Math.round((maxstreak / 30) * 100)));
            setHeaderRing('projects', projects, Math.min(100, Math.round((projects / 15) * 100)));

            const hasSolving = connected.length > 0;
            const hasDev = hasGithub || (data.projects || []).length > 0;
            const hasContent = tab === 'dev' ? hasDev : hasSolving;

            if (!hasContent) {
                if (empty) {
                    empty.hidden = false;
                }
                if (emptyText) {
                    emptyText.textContent = tab === 'dev'
                        ? (cfg.strings.nodevelopment || 'No GitHub profile connected yet.')
                        : (cfg.strings.noconnections || 'No platforms connected yet.');
                }
                if (dashEl) {
                    dashEl.hidden = true;
                    dashEl.innerHTML = '';
                }
                if (refreshAllBtn) {
                    refreshAllBtn.disabled = true;
                }
                return data;
            }

            if (empty) {
                empty.hidden = true;
            }
            if (dashEl) {
                dashEl.hidden = false;
                renderCodolioDash(dashEl, data, cfg);
                const heat = dashEl.querySelector('[data-region="heatmap"]');
                if (heat) {
                    renderHeatmap(
                        heat,
                        dashEl._heatPoints || [],
                        cfg.strings,
                        dashEl._heatStreakHint || {}
                    );
                }
            }
            if (refreshAllBtn) {
                refreshAllBtn.disabled = !cfg.canManage;
            }
            return data;
        }).catch(Notification.exception);
    };

    const refreshOne = (platform, btn, root, cfg) => {
        if (btn) {
            btn.disabled = true;
            btn.textContent = cfg.strings.refreshing;
        }
        return Ajax.call([{
            methodname: 'local_nexportfolio_refresh_platform',
            args: {platform: platform, force: true}
        }])[0].then(() => loadPortfolio(root, cfg)).catch(Notification.exception).finally(() => {
            if (btn) {
                btn.disabled = false;
                btn.textContent = cfg.strings.refresh;
            }
        });
    };

    const refreshAll = async (root, cfg, btn) => {
        if (btn) {
            btn.disabled = true;
            btn.textContent = cfg.strings.refreshing;
        }
        try {
            const data = await Ajax.call([{
                methodname: 'local_nexportfolio_get_portfolio',
                args: portfolioArgs(cfg)
            }])[0];
            const list = (data.platforms || []).filter((p) => p.connected);
            for (let i = 0; i < list.length; i++) {
                await Ajax.call([{
                    methodname: 'local_nexportfolio_refresh_platform',
                    args: {platform: list[i].platform, force: true}
                }])[0];
            }
            await loadPortfolio(root, cfg);
        } catch (e) {
            Notification.exception(e);
        } finally {
            if (btn) {
                btn.disabled = false;
                btn.textContent = cfg.strings.refreshall;
            }
        }
    };

    const init = (cfg) => {
        const root = document.getElementById('np-dashboard');
        if (!root) {
            return;
        }
        cfg = cfg || {};
        cfg.strings = cfg.strings || {};
        if (typeof cfg.ismine !== 'boolean') {
            cfg.ismine = true;
        }

        root.addEventListener('click', (e) => {
            const share = e.target.closest('[data-action="share-portfolio"]');
            if (share) {
                const url = share.getAttribute('data-share-url') || cfg.shareUrl || window.location.href;
                copyShareLink(url, cfg.strings);
                return;
            }
            const pinBtn = e.target.closest('[data-action="toggle-pin"]');
            if (pinBtn) {
                if (!cfg.canManage) {
                    return;
                }
                pinBtn.disabled = true;
                togglePin(pinBtn.getAttribute('data-project-id'), root, cfg)
                    .finally(() => {
                        pinBtn.disabled = false;
                    });
                return;
            }
            const one = e.target.closest('[data-action="refresh"]');
            if (one) {
                refreshOne(one.getAttribute('data-platform'), one, root, cfg);
                return;
            }
            const all = e.target.closest('[data-action="refresh-all"]');
            if (all) {
                refreshAll(root, cfg, all);
            }
        });

        loadPortfolio(root, cfg);
    };

    return {init: init};
});
