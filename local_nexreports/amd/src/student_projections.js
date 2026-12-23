/**
 * NexReports Student Projections.
 *
 * @module     local_nexreports/student_projections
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

    const fillNamedSelect = function(select, options, selected, allLabel) {
        if (!select) {
            return;
        }
        const keep = String(selected == null ? '' : selected).trim();
        select.innerHTML = '<option value="">' + esc(allLabel) + '</option>' +
            (options || []).map(function(o) {
                return '<option value="' + esc(o.id) + '">' + esc(o.name) + '</option>';
            }).join('');
        select.selectedIndex = 0;
        if (keep) {
            for (let i = 0; i < select.options.length; i++) {
                if (select.options[i].value === keep) {
                    select.selectedIndex = i;
                    break;
                }
            }
        }
    };

    const createLearnerCombo = function(root, getFilters, onSelect) {
        const container = root.querySelector('[data-combo="learner"]');
        if (!container) {
            return {setSelected: function() {}, getSelected: function() { return 0; }};
        }
        const toggle = container.querySelector('.nxr-combo__toggle');
        const valueEl = container.querySelector('.nxr-combo__value');
        const panel = container.querySelector('.nxr-combo__panel');
        const input = container.querySelector('.nxr-combo__search');
        const list = container.querySelector('.nxr-combo__list');
        const placeholder = container.getAttribute('data-placeholder') || 'Select a learner';
        let selectedId = 0;
        let selectedName = '';
        let options = [];
        let timer = null;
        let seq = 0;
        let activeIndex = -1;

        const rows = function() {
            return Array.prototype.slice.call(list.querySelectorAll('.nxr-combo__option'));
        };

        const paintMessage = function(msg) {
            list.innerHTML = '<li class="nxr-combo__empty">' + esc(msg) + '</li>';
            activeIndex = -1;
        };

        const paint = function() {
            if (!options.length) {
                paintMessage(label(root, 'nomatches', 'No matches found'));
                return;
            }
            list.innerHTML = options.map(function(o) {
                return '<li class="nxr-combo__option" role="option" data-id="' + esc(o.id) + '">' +
                    esc(o.name) + '</li>';
            }).join('');
            activeIndex = -1;
        };

        const highlight = function(index) {
            const items = rows();
            if (!items.length) {
                return;
            }
            activeIndex = Math.max(0, Math.min(items.length - 1, index));
            items.forEach(function(el, i) {
                el.classList.toggle('is-active', i === activeIndex);
            });
        };

        const fetch = function(query) {
            const filters = getFilters();
            if (!filters.year) {
                options = [];
                seq++;
                paintMessage(label(root, 'select-year-first', 'Select a year first'));
                return;
            }
            const id = ++seq;
            paintMessage(label(root, 'searching', 'Searching…'));
            Ajax.call([{
                methodname: 'local_nexreports_get_student_projections',
                args: {
                    userid: selectedId || 0,
                    year: filters.year,
                    department: filters.department,
                    learnersearch: query || '',
                    metaonly: true,
                    institution: filters.institution,
                },
            }])[0].then(function(data) {
                if (id !== seq) {
                    return null;
                }
                options = data.learners || [];
                if (!options.length && query) {
                    paintMessage(label(root, 'nomatches', 'No matches found'));
                    return null;
                }
                paint();
                return null;
            }).catch(function() {
                if (id === seq) {
                    paintMessage(label(root, 'loaderror', 'Could not load'));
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
            fetch('');
        };

        const choose = function(id, name) {
            selectedId = Number(id) || 0;
            selectedName = selectedId ? name : '';
            valueEl.textContent = selectedId ? selectedName : placeholder;
            container.classList.toggle('is-filtered', !!selectedId);
            close();
            onSelect(selectedId, selectedName);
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
                fetch(query);
            }, 250);
        });
        list.addEventListener('click', function(event) {
            const option = event.target.closest('.nxr-combo__option');
            if (option) {
                choose(option.getAttribute('data-id'), option.textContent);
            }
        });
        input.addEventListener('keydown', function(event) {
            if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
                event.preventDefault();
                highlight(activeIndex + (event.key === 'ArrowDown' ? 1 : -1));
            } else if (event.key === 'Enter') {
                event.preventDefault();
                const item = rows()[activeIndex];
                if (item) {
                    choose(item.getAttribute('data-id'), item.textContent);
                }
            } else if (event.key === 'Escape') {
                close();
                toggle.focus();
            }
        });
        document.addEventListener('click', function(event) {
            if (!panel.hidden && !container.contains(event.target)) {
                close();
            }
        });

        return {
            setSelected: function(id, name, seedOptions) {
                selectedId = Number(id) || 0;
                selectedName = selectedId && name ? name : '';
                valueEl.textContent = selectedId ? selectedName : placeholder;
                container.classList.toggle('is-filtered', !!selectedId);
                if (seedOptions) {
                    options = seedOptions.slice();
                }
            },
            getSelected: function() {
                return selectedId;
            },
        };
    };

    const CHART_W = 640;
    const CHART_H = 260;
    const CHART_PAD = {t: 28, r: 16, b: 48, l: 42};

    const sharedMax = function(values, floor) {
        let max = floor || 0;
        (values || []).forEach(function(v) {
            const num = Number(v) || 0;
            if (num > max) {
                max = num;
            }
        });
        return max;
    };

    const ensureTooltip = function() {
        let tip = document.querySelector('.nxr-proj-tooltip');
        if (!tip) {
            tip = document.createElement('div');
            tip.className = 'nxr-proj-tooltip';
            tip.hidden = true;
            document.body.appendChild(tip);
        }
        return tip;
    };

    const bindChartTooltip = function(host, items) {
        if (!host) {
            return;
        }
        const tip = ensureTooltip();
        const show = function(e, html) {
            tip.innerHTML = html;
            tip.hidden = false;
            const pad = 12;
            tip.style.left = (e.clientX + pad) + 'px';
            tip.style.top = (e.clientY + pad) + 'px';
            const rect = tip.getBoundingClientRect();
            if (rect.right > window.innerWidth - 8) {
                tip.style.left = Math.max(8, e.clientX - rect.width - pad) + 'px';
            }
            if (rect.bottom > window.innerHeight - 8) {
                tip.style.top = Math.max(8, e.clientY - rect.height - pad) + 'px';
            }
        };
        host.querySelectorAll('[data-tip]').forEach(function(el) {
            const i = Number(el.getAttribute('data-tip'));
            const item = items[i];
            if (!item) {
                return;
            }
            el.addEventListener('mousemove', function(e) { show(e, item); });
            el.addEventListener('mouseenter', function(e) { show(e, item); });
            el.addEventListener('mouseleave', function() { tip.hidden = true; });
        });
    };

    const renderBarChart = function(host, labels, values, seriesLabel, tipNames) {
        if (!host) {
            return;
        }
        const root = host.closest('[data-region="nxr-student-projections"]') || document.body;
        if (!values || !values.length) {
            host.innerHTML = '<p class="nxr-empty">' + esc(label(root, 'nodata', 'No data')) + '</p>';
            return;
        }
        const n = values.length;
        const pad = CHART_PAD;
        const innerW = CHART_W - pad.l - pad.r;
        const innerH = CHART_H - pad.t - pad.b;
        const gap = Math.max(6, Math.min(16, innerW / n * 0.22));
        const barW = Math.max(12, (innerW / n) - gap);
        const tips = [];

        let grid = '';
        for (let g = 0; g <= 4; g++) {
            const pct = g * 25;
            const yy = pad.t + innerH - (pct / 100) * innerH;
            grid += '<line class="nxr-proj-grid" x1="' + pad.l + '" y1="' + yy.toFixed(1) +
                '" x2="' + (CHART_W - pad.r) + '" y2="' + yy.toFixed(1) + '"/>' +
                '<text class="nxr-proj-axis-label" x="' + (pad.l - 6) + '" y="' + (yy + 3).toFixed(1) +
                '" text-anchor="end">' + pct + '</text>';
        }

        const bars = values.map(function(v, i) {
            const num = Number(v) || 0;
            const h = (Math.min(100, Math.max(0, num)) / 100) * innerH;
            const x = pad.l + i * (innerW / n) + gap / 2;
            const y = pad.t + innerH - Math.max(2, h);
            const labelText = labels[i] || ('#' + (i + 1));
            const full = (tipNames && tipNames[i]) ? tipNames[i] : labelText;
            tips.push('<strong>' + esc(labelText) + '</strong><br>' +
                esc(full) + '<br><span>' + esc(num) + '%</span>');
            return '<rect class="nxr-proj-bar" x="' + x.toFixed(1) + '" y="' + y.toFixed(1) +
                '" width="' + barW.toFixed(1) + '" height="' + Math.max(2, h).toFixed(1) +
                '" rx="5" data-tip="' + i + '"/>' +
                '<text class="nxr-proj-bar-value" x="' + (x + barW / 2).toFixed(1) + '" y="' +
                (y - 6).toFixed(1) + '" text-anchor="middle">' + esc(num) + '%</text>' +
                '<text class="nxr-proj-bar-label" x="' + (x + barW / 2).toFixed(1) + '" y="' +
                (CHART_H - 18).toFixed(1) + '" text-anchor="middle">' + esc(labelText) + '</text>';
        }).join('');

        host.innerHTML =
            '<div class="nxr-proj-chart-wrap">' +
            '<svg class="nxr-chart__svg nxr-proj-chart" viewBox="0 0 ' + CHART_W + ' ' + CHART_H +
            '" role="img" aria-label="' + esc(seriesLabel || '') + '">' +
            grid +
            '<line class="nxr-proj-axis" x1="' + pad.l + '" y1="' + (pad.t + innerH) +
            '" x2="' + (CHART_W - pad.r) + '" y2="' + (pad.t + innerH) + '"/>' +
            bars + '</svg>' +
            '<div class="nxr-proj-legend">' + esc(seriesLabel || '') + '</div></div>';
        bindChartTooltip(host, tips);
    };

    const renderLineChart = function(host, labels, values, seriesLabel, emptyMsg, tipNames) {
        if (!host) {
            return;
        }
        if (!values || !values.length) {
            host.innerHTML = '<p class="nxr-empty">' + esc(emptyMsg || 'No rating history yet.') + '</p>';
            return;
        }
        const pad = CHART_PAD;
        const innerW = CHART_W - pad.l - pad.r;
        const innerH = CHART_H - pad.t - pad.b;
        const nums = values.map(Number);
        const max = Math.max.apply(null, nums.concat([1]));
        const min = Math.min.apply(null, nums);
        const range = Math.max(1, max - Math.min(min, max * 0.9));
        const base = Math.min(min, max - range);
        const n = values.length;
        const tips = [];

        const xy = function(i, v) {
            const x = pad.l + (n <= 1 ? innerW / 2 : (i / (n - 1)) * innerW);
            const y = pad.t + innerH - (((Number(v) || 0) - base) / range) * innerH;
            return {x: x, y: y};
        };

        let grid = '';
        for (let g = 0; g <= 4; g++) {
            const val = base + (range * g / 4);
            const y = pad.t + innerH - ((val - base) / range) * innerH;
            grid += '<line class="nxr-proj-grid" x1="' + pad.l + '" y1="' + y.toFixed(1) +
                '" x2="' + (CHART_W - pad.r) + '" y2="' + y.toFixed(1) + '"/>' +
                '<text class="nxr-proj-axis-label" x="' + (pad.l - 6) + '" y="' + (y + 3).toFixed(1) +
                '" text-anchor="end">' + Math.round(val) + '</text>';
        }

        const pts = values.map(function(v, i) {
            const p = xy(i, v);
            return p.x.toFixed(1) + ',' + p.y.toFixed(1);
        }).join(' ');
        const first = xy(0, values[0]);
        const last = xy(n - 1, values[n - 1]);
        const area = pts + ' ' + last.x.toFixed(1) + ',' + (pad.t + innerH).toFixed(1) +
            ' ' + first.x.toFixed(1) + ',' + (pad.t + innerH).toFixed(1);

        const dots = values.map(function(v, i) {
            const p = xy(i, v);
            const date = labels[i] || '';
            const name = (tipNames && tipNames[i]) ? tipNames[i] : '';
            tips.push('<strong>' + esc(seriesLabel || 'Rating') + '</strong><br>' +
                esc(date) + (name ? '<br>' + esc(name) : '') +
                '<br><span>' + esc(v) + '</span>');
            return '<circle class="nxr-proj-dot" cx="' + p.x.toFixed(1) + '" cy="' + p.y.toFixed(1) +
                '" r="5" data-tip="' + i + '"/>';
        }).join('');

        const xLabels = [0, Math.floor((n - 1) / 2), n - 1].filter(function(v, i, a) {
            return a.indexOf(v) === i && v >= 0 && v < n;
        }).map(function(i) {
            const p = xy(i, values[i]);
            return '<text class="nxr-proj-bar-label" x="' + p.x.toFixed(1) + '" y="' +
                (CHART_H - 18).toFixed(1) + '" text-anchor="middle">' +
                esc(labels[i] || '') + '</text>';
        }).join('');

        host.innerHTML =
            '<div class="nxr-proj-chart-wrap">' +
            '<svg class="nxr-chart__svg nxr-proj-chart" viewBox="0 0 ' + CHART_W + ' ' + CHART_H +
            '" role="img" aria-label="' + esc(seriesLabel || '') + '">' +
            grid +
            '<line class="nxr-proj-axis" x1="' + pad.l + '" y1="' + (pad.t + innerH) +
            '" x2="' + (CHART_W - pad.r) + '" y2="' + (pad.t + innerH) + '"/>' +
            '<polygon class="nxr-proj-area" points="' + area + '"/>' +
            '<polyline class="nxr-proj-line" fill="none" points="' + pts + '"/>' +
            dots + xLabels + '</svg>' +
            '<div class="nxr-proj-legend">' + esc(seriesLabel || '') + '</div></div>';
        bindChartTooltip(host, tips);
    };

    const ratio = function(a, b) {
        return String(a) + ' / ' + String(b);
    };

    const emhBar = function(easy, medium, hard) {
        const e = Number(easy) || 0;
        const m = Number(medium) || 0;
        const h = Number(hard) || 0;
        const total = e + m + h;
        if (total <= 0) {
            return '<div class="nxr-proj-emh nxr-proj-emh--empty">No difficulty data</div>';
        }
        const pe = (e / total) * 100;
        const pm = (m / total) * 100;
        const ph = (h / total) * 100;
        return '<div class="nxr-proj-emh">' +
            '<div class="nxr-proj-emh__track">' +
            '<span class="nxr-proj-emh__seg is-easy" style="width:' + pe + '%"></span>' +
            '<span class="nxr-proj-emh__seg is-medium" style="width:' + pm + '%"></span>' +
            '<span class="nxr-proj-emh__seg is-hard" style="width:' + ph + '%"></span>' +
            '</div>' +
            '<div class="nxr-proj-emh__legend">' +
            '<span class="is-easy">Easy ' + e + '</span>' +
            '<span class="is-medium">Medium ' + m + '</span>' +
            '<span class="is-hard">Hard ' + h + '</span>' +
            '</div></div>';
    };

    const renderLearner = function(root, learner) {
        const host = root.querySelector('[data-region="learner-summary"]');
        if (!host || !learner || !learner.userid) {
            if (host) {
                host.hidden = true;
                host.innerHTML = '';
            }
            return;
        }
        host.hidden = false;
        host.innerHTML =
            '<div class="nxr-proj-learner">' +
            '<div class="nxr-proj-learner__main">' +
            '<a class="nxr-proj-learner__name" href="' + esc(learner.url || '#') + '">' +
            esc(learner.fullname || '') + '</a>' +
            '<div class="nxr-proj-learner__meta">' +
            esc(learner.username || '') + ' · ' + esc(learner.email || '') +
            '</div></div>' +
            '<div class="nxr-proj-learner__chips">' +
            '<span>' + esc(label(root, 'institution', 'College')) + ': ' +
            esc(learner.institution || '—') + '</span>' +
            '<span>' + esc(label(root, 'department', 'Department')) + ': ' +
            esc(learner.department || '—') + '</span>' +
            '<span>' + esc(label(root, 'yearofpassing', 'Year')) + ': ' +
            esc(learner.yearofpassing || '—') + '</span>' +
            '</div></div>';
    };

    const renderBody = function(root, data) {
        const host = root.querySelector('[data-region="report-body"]');
        if (!host) {
            return;
        }
        const quizzes = data.timedquizzes || [];
        const courses = data.courses || [];
        const totals = data.coursetotals || {};
        const portfolio = data.portfolio || {};
        const chart = data.timedquizchart || {labels: [], values: []};

        let html = '';

        html += '<section class="nxr-proj-section">' +
            '<header class="nxr-proj-section__head"><h3>' +
            esc(label(root, 'timedquizzes', 'Timed quiz projections')) +
            '</h3></header>' +
            '<div class="nxr-proj-grid">' +
            '<div class="nxr-proj-chart-host" data-region="timed-chart"></div>' +
            '<div class="nxr-table-wrap"><table class="nxr-table"><thead><tr>' +
            '<th>' + esc(label(root, 'quiz', 'Quiz')) + '</th>' +
            '<th>' + esc(label(root, 'course', 'Course')) + '</th>' +
            '<th>' + esc(label(root, 'score', 'Score')) + '</th>' +
            '<th>' + esc(label(root, 'percent', '% / 100')) + '</th>' +
            '<th>' + esc(label(root, 'closed', 'Closed on')) + '</th>' +
            '</tr></thead><tbody>';
        if (!quizzes.length) {
            html += '<tr><td colspan="5" class="nxr-muted">' +
                esc(label(root, 'nodata', 'No data')) + '</td></tr>';
        } else {
            quizzes.forEach(function(q) {
                const title = q.shortname || q.assessmentlabel || q.name;
                html += '<tr><td><a href="' + esc(q.quizurl) + '" title="' + esc(q.name) + '">' +
                    esc(title) + '</a>' +
                    (q.name && title !== q.name
                        ? '<div class="nxr-muted nxr-proj-quiz-orig">' + esc(q.name) + '</div>'
                        : '') +
                    '</td>' +
                    '<td>' + esc(q.coursename) + '</td>' +
                    '<td>' + esc(q.grade) + ' / ' + esc(q.grademax) + '</td>' +
                    '<td><strong>' + esc(q.percent) + '%</strong></td>' +
                    '<td>' + esc(q.timecloselabel) + '</td></tr>';
            });
        }
        html += '</tbody></table></div></div></section>';

        html += '<section class="nxr-proj-section">' +
            '<header class="nxr-proj-section__head"><h3>' +
            esc(label(root, 'coursepractice', 'Course practice breakdown')) +
            '</h3>' +
            '<div class="nxr-proj-totals">' +
            '<span>' + esc(totals.coursecount || 0) + ' courses</span>' +
            '<span>' + esc(label(root, 'practicetests', 'Practice')) + ': ' +
            ratio(totals.practicecompleted || 0, totals.practicetests || 0) + '</span>' +
            '<span>' + esc(label(root, 'codingsolved', 'Coding')) + ': ' +
            ratio(totals.codingsolved || 0, totals.codingtotal || 0) + '</span>' +
            '<span>' + esc(label(root, 'mcqattended', 'MCQ')) + ': ' +
            ratio(totals.mcqattended || 0, totals.mcqtotal || 0) + '</span>' +
            '</div></header>' +
            '<div class="nxr-table-wrap"><table class="nxr-table"><thead><tr>' +
            '<th>' + esc(label(root, 'course', 'Course')) + '</th>' +
            '<th>' + esc(label(root, 'practicetests', 'Practice tests')) + '</th>' +
            '<th>' + esc(label(root, 'practicecompleted', 'Completed')) + '</th>' +
            '<th>' + esc(label(root, 'codingsolved', 'Coding')) + '</th>' +
            '<th>' + esc(label(root, 'mcqattended', 'MCQ')) + '</th>' +
            '</tr></thead><tbody>';
        if (!courses.length) {
            html += '<tr><td colspan="5" class="nxr-muted">' +
                esc(label(root, 'nodata', 'No data')) + '</td></tr>';
        } else {
            courses.forEach(function(c) {
                html += '<tr><td><a href="' + esc(c.courseurl) + '">' + esc(c.coursename) +
                    '</a></td>' +
                    '<td>' + esc(c.practicetests) + '</td>' +
                    '<td>' + esc(c.practicecompleted) + '</td>' +
                    '<td>' + ratio(c.codingsolved, c.codingtotal) + '</td>' +
                    '<td>' + ratio(c.mcqattended, c.mcqtotal) + '</td></tr>';
            });
        }
        html += '</tbody></table></div></section>';

        html += '<section class="nxr-proj-section">' +
            '<header class="nxr-proj-section__head"><h3>' +
            esc(label(root, 'portfolio', 'Portfolio analysis')) +
            '</h3></header>';
        if (!portfolio.available) {
            html += '<p class="nxr-empty">NexPortfolio is not installed.</p></section>';
        } else {
            ['leetcode', 'codechef'].forEach(function(key) {
                const p = portfolio[key] || {};
                html += '<div class="nxr-proj-platform">' +
                    '<div class="nxr-proj-platform__meta">' +
                    '<h4>' + esc(p.label || key) + '</h4>';
                if (!p.connected) {
                    html += '<p class="nxr-muted">' +
                        esc(label(root, 'notconnected', 'Not connected')) + '</p>';
                } else {
                    html += '<p><strong>@' + esc(p.handle) + '</strong> · ' +
                        esc(label(root, 'rating', 'Rating')) + ' ' + esc(p.rating) +
                        ' · ' + esc(label(root, 'bestrating', 'Best')) + ' ' + esc(p.bestrating) +
                        ' · ' + esc(label(root, 'contests', 'Contests')) + ' ' + esc(p.contests) +
                        ' · ' + esc(label(root, 'solved', 'Solved')) + ' ' + esc(p.solved) + '</p>';
                    if (key === 'leetcode') {
                        html += '<div class="nxr-proj-emh-block"><div class="nxr-proj-emh-title">' +
                            esc(label(root, 'leetcode-breakdown', 'Difficulty breakdown')) +
                            '</div>' + emhBar(p.easy, p.medium, p.hard) + '</div>';
                    }
                }
                html += '</div><div class="nxr-proj-chart-host" data-region="rating-' +
                    esc(key) + '"></div></div>';
            });

            const gh = portfolio.github || {};
            html += '<div class="nxr-proj-github"><h4>' +
                esc(label(root, 'github', 'GitHub summary')) + '</h4>';
            if (!gh.connected) {
                html += '<p class="nxr-muted">' +
                    esc(label(root, 'notconnected', 'Not connected')) + '</p>';
            } else {
                html += '<div class="nxr-proj-github__head">' +
                    (gh.avatarurl ? '<img src="' + esc(gh.avatarurl) + '" alt="" width="40" height="40">' : '') +
                    '<div><a href="' + esc(gh.profileurl) + '" target="_blank" rel="noopener">' +
                    esc(gh.login) + '</a>' +
                    '<div class="nxr-proj-learner__meta">' +
                    esc(label(root, 'repos', 'Repos')) + ': ' + esc(gh.publicrepos) + ' · ' +
                    esc(label(root, 'contributions', 'Contributions')) + ': ' +
                    esc(gh.contributionsyear) + ' · ' +
                    esc(label(root, 'stars', 'Stars')) + ': ' + esc(gh.starsreceived) + ' · ' +
                    esc(label(root, 'followers', 'Followers')) + ': ' + esc(gh.followers) +
                    '</div></div></div>';
                html += '<h5>' + esc(label(root, 'projects', 'Projects')) +
                    ' (' + esc(gh.projectcount || 0) + ')</h5>';
                if (!(gh.projects || []).length) {
                    html += '<p class="nxr-muted">' + esc(label(root, 'nodata', 'No data')) + '</p>';
                } else {
                    html += '<div class="nxr-table-wrap"><table class="nxr-table"><thead><tr>' +
                        '<th>Repo</th><th>Language</th><th>Stars</th><th>Forks</th><th>Last push</th>' +
                        '</tr></thead><tbody>';
                    (gh.projects || []).forEach(function(p) {
                        html += '<tr><td><a href="' + esc(p.url) + '" target="_blank" rel="noopener">' +
                            esc(p.fullname || p.name) + '</a>' +
                            (p.pinned ? ' ★' : '') +
                            (p.description ? '<div class="nxr-muted">' + esc(p.description) + '</div>' : '') +
                            '</td><td>' + esc(p.language || '—') + '</td>' +
                            '<td>' + esc(p.stars) + '</td><td>' + esc(p.forks) + '</td>' +
                            '<td>' + esc(p.lastpush || '—') + '</td></tr>';
                    });
                    html += '</tbody></table></div>';
                }
            }
            html += '</div></section>';
        }

        host.innerHTML = html;

        renderBarChart(
            host.querySelector('[data-region="timed-chart"]'),
            chart.labels || [],
            chart.values || [],
            label(root, 'percent', '% out of 100'),
            chart.names || []
        );

        ['leetcode', 'codechef'].forEach(function(key) {
            const p = portfolio[key] || {};
            const c = p.chart || {labels: [], values: [], names: []};
            renderLineChart(
                host.querySelector('[data-region="rating-' + key + '"]'),
                c.labels || [],
                c.values || [],
                (p.label || key) + ' rating',
                label(root, 'norating', 'No rating history yet.'),
                c.names || []
            );
        });
    };

    return {
        init: function(cfg) {
            cfg = cfg || {};
            const root = document.querySelector('[data-region="nxr-student-projections"]');
            if (!root) {
                return;
            }

            let selectedUserid = cfg.userid || 0;
            let suppressChange = false;
            let userPrimed = cfg.userid || 0;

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

            const syncExportLinks = function(scopeRoot, opts) {
                opts = opts || {};
                const exportBase = scopeRoot.getAttribute('data-export-url');
                if (!exportBase) {
                    return;
                }
                const filters = getFilters();
                const year = opts.year != null ? opts.year : filters.year;
                const department = opts.department != null ? opts.department : filters.department;
                const institution = opts.institution != null ? opts.institution : filters.institution;
                const userid = opts.userid != null ? opts.userid : selectedUserid;
                try {
                    if (TableExport && TableExport.sync) {
                        const url = new URL(exportBase, window.location.origin);
                        url.searchParams.set('userid', String(userid || 0));
                        url.searchParams.set('year', year || '');
                        url.searchParams.set('department', department || '');
                        url.searchParams.set('institution', institution || '');
                        TableExport.sync(scopeRoot, url);
                    }
                    const allBtn = scopeRoot.querySelector('[data-action="export-all-pdf"]');
                    if (allBtn) {
                        const allUrl = new URL(exportBase, window.location.origin);
                        allUrl.searchParams.set('format', 'pdf');
                        allUrl.searchParams.set('exportall', '1');
                        allUrl.searchParams.set('year', year || '');
                        allUrl.searchParams.set('department', department || '');
                        allUrl.searchParams.set('institution', institution || '');
                        allBtn.setAttribute('href', allUrl.toString());
                        allBtn.setAttribute('aria-disabled', year ? 'false' : 'true');
                        allBtn.classList.toggle('is-disabled', !year);
                    }
                } catch (err) { /* ignore */ }
            };

            const showIdle = function(msg) {
                const host = root.querySelector('[data-region="report-body"]');
                const summary = root.querySelector('[data-region="learner-summary"]');
                if (summary) {
                    summary.hidden = true;
                    summary.innerHTML = '';
                }
                if (host) {
                    host.innerHTML = '<p class="nxr-empty nxr-empty--idle">' + esc(
                        msg || label(root, 'choose', 'Choose your filters, then click Show reports.')
                    ) + '</p>';
                }
            };

            const learnerCombo = createLearnerCombo(root, getFilters, function(userid) {
                selectedUserid = userid || 0;
                showIdle();
            });

            const applyCascadeSelects = function(data) {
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
            };

            const load = function(opts) {
                opts = opts || {};
                const filters = getFilters();
                let userid = learnerCombo.getSelected ? learnerCombo.getSelected() : selectedUserid;
                if (opts.usePrimed && userPrimed) {
                    userid = userPrimed;
                }
                const host = root.querySelector('[data-region="report-body"]');
                if (host && !opts.metaonly) {
                    host.innerHTML = '<p class="nxr-empty">' +
                        esc(label(root, 'searching', 'Loading…')) + '</p>';
                }
                return Ajax.call([{
                    methodname: 'local_nexreports_get_student_projections',
                    args: {
                        userid: opts.metaonly ? 0 : (userid || 0),
                        year: filters.year,
                        department: filters.department,
                        learnersearch: '',
                        metaonly: !!opts.metaonly,
                        institution: filters.institution,
                    },
                }])[0].then(function(data) {
                    suppressChange = true;
                    applyCascadeSelects(data);
                    if (data.learners && data.learners.length) {
                        const sel = data.selecteduserid || userid || 0;
                        let name = '';
                        (data.learners || []).forEach(function(o) {
                            if (Number(o.id) === Number(sel)) {
                                name = o.name;
                            }
                        });
                        learnerCombo.setSelected(sel, name, data.learners);
                        selectedUserid = sel;
                    }
                    suppressChange = false;
                    if (opts.metaonly) {
                        return data;
                    }
                    if (!data.selecteduserid) {
                        showIdle();
                        return data;
                    }
                    renderLearner(root, data.learner);
                    renderBody(root, data);
                    syncExportLinks(root, {
                        userid: data.selecteduserid || 0,
                        year: data.selectedyear || '',
                        department: data.selecteddepartment || '',
                        institution: data.selectedinstitution || '',
                    });
                    return data;
                }).catch(function() {
                    if (host) {
                        host.innerHTML = '<p class="nxr-empty">' +
                            esc(label(root, 'loaderror', 'Could not load')) + '</p>';
                    }
                });
            };

            root.addEventListener('change', function(e) {
                if (suppressChange) {
                    return;
                }
                if (e.target.matches('[data-filter="college"], [data-filter="year"], [data-filter="department"]')) {
                    if (e.target.matches('[data-filter="college"], [data-filter="year"]')) {
                        const dept = root.querySelector('[data-filter="department"]');
                        if (dept) {
                            dept.value = '';
                        }
                    }
                    learnerCombo.setSelected(0, '');
                    selectedUserid = 0;
                    showIdle();
                    syncExportLinks(root, {});
                    load({metaonly: true});
                }
            });

            root.addEventListener('click', function(e) {
                const allBtn = e.target.closest('[data-action="export-all-pdf"]');
                if (allBtn) {
                    const filters = getFilters();
                    syncExportLinks(root, filters);
                    if (!filters.year) {
                        e.preventDefault();
                        window.alert(label(root, 'export-all-need-filters',
                            'Select a year of passing (and college/department if needed) before exporting all.'));
                        return;
                    }
                    // Allow navigation with href rebuilt above.
                    return;
                }
                const btn = e.target.closest('[data-action="show-reports"]');
                if (btn) {
                    load({});
                }
            });

            if (TableExport && TableExport.bind) {
                TableExport.bind(root);
            }

            load({metaonly: true, usePrimed: true}).then(function() {
                syncExportLinks(root, {});
                if (userPrimed) {
                    load({usePrimed: true});
                } else {
                    showIdle();
                }
            });
        }
    };
});
