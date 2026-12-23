/**
 * NexReports Portfolio — connected learners (per-platform nested columns).
 *
 * @module     local_nexreports/portfolio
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

    const dash = '—';

    const label = function(root, key, fallback) {
        return root.getAttribute('data-label-' + key) || fallback;
    };

    const fillSelect = function(select, options, allLabel, selected, blankAll) {
        if (!select) {
            return;
        }
        const allValue = blankAll ? '' : '0';
        select.innerHTML = '<option value="' + allValue + '">' + esc(allLabel) + '</option>' +
            (options || []).map(function(o) {
                return '<option value="' + esc(o.id) + '">' + esc(o.name) + '</option>';
            }).join('');
        const want = selected == null || selected === '' ? allValue : String(selected);
        select.value = want;
        if (select.value !== want) {
            select.value = allValue;
        }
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
        if (!keep && select.value !== '') {
            select.selectedIndex = 0;
        }
    };

    const syncNamedSelect = function(select, selected) {
        if (!select) {
            return;
        }
        const keep = String(selected == null ? '' : selected).trim();
        if (!keep) {
            select.selectedIndex = 0;
            return;
        }
        for (let i = 0; i < select.options.length; i++) {
            if (select.options[i].value === keep) {
                select.selectedIndex = i;
                return;
            }
        }
        select.selectedIndex = 0;
    };

    const clearKpis = function(root) {
        const host = root.querySelector('[data-region="portfolio-kpis"]');
        if (host) {
            host.hidden = true;
            host.innerHTML = '';
        }
    };

    const renderKpis = function(root, summary) {
        const host = root.querySelector('[data-region="portfolio-kpis"]');
        if (!host) {
            return;
        }
        summary = summary || {};
        const connected = Number(summary.connectedlearners) || 0;
        if (!connected) {
            clearKpis(root);
            return;
        }
        const items = [
            {key: 'enrolled', label: label(root, 'connected', 'Connected learners'), value: String(connected)},
            {
                key: 'progress',
                label: label(root, 'platformlinks', 'Platform links'),
                value: String(Number(summary.platformlinks) || 0),
            },
            {
                key: 'completed',
                label: label(root, 'totalsolved', 'Problems solved'),
                value: String(Number(summary.totalsolved) || 0),
            },
            {
                key: 'visits',
                label: label(root, 'easy', 'Easy'),
                value: String(Number(summary.totaleasy) || 0),
            },
            {
                key: 'inprogress',
                label: label(root, 'medium', 'Medium'),
                value: String(Number(summary.totalmedium) || 0),
            },
            {
                key: 'risk',
                label: label(root, 'hard', 'Hard'),
                value: String(Number(summary.totalhard) || 0),
            },
            {
                key: 'notstarted',
                label: label(root, 'totalcontests', 'Contests'),
                value: String(Number(summary.totalcontests) || 0),
            },
        ];
        host.hidden = false;
        host.innerHTML =
            '<div class="nxr-acs-stats" role="group" aria-label="' +
            esc(label(root, 'kpi-title', 'Portfolio summary')) + '">' +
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

    const cell = function(v, connected) {
        if (!connected) {
            return '<td class="nxr-pf-empty">' + dash + '</td>';
        }
        if (v === 0 || v === '0') {
            return '<td class="nxr-pf-num">0</td>';
        }
        return '<td class="nxr-pf-num">' + esc(v) + '</td>';
    };

    const textCell = function(v, connected, cls) {
        if (!connected) {
            return '<td class="nxr-pf-empty">' + dash + '</td>';
        }
        const text = String(v == null ? '' : v).trim();
        if (!text) {
            return '<td class="nxr-pf-empty">' + dash + '</td>';
        }
        return '<td class="' + (cls || 'nxr-pf-text') + '" title="' + esc(text) + '">' + esc(text) + '</td>';
    };

    const difficultyCell = function(m) {
        if (!m || !m.connected) {
            return '<td class="nxr-pf-empty">' + dash + '</td>';
        }
        const easy = Number(m.easy) || 0;
        const medium = Number(m.medium) || 0;
        const hard = Number(m.hard) || 0;
        if (!easy && !medium && !hard) {
            return '<td class="nxr-pf-empty">' + dash + '</td>';
        }
        return '<td class="nxr-pf-diff">' +
            '<div class="nxr-pf-diff__row">' +
            '<span class="nxr-pf-diff__chip nxr-pf-diff__chip--easy" title="Easy">E ' + esc(easy) + '</span>' +
            '<span class="nxr-pf-diff__chip nxr-pf-diff__chip--medium" title="Medium">M ' + esc(medium) + '</span>' +
            '<span class="nxr-pf-diff__chip nxr-pf-diff__chip--hard" title="Hard">H ' + esc(hard) + '</span>' +
            '</div></td>';
    };

    const handleCell = function(m) {
        if (!m || !m.connected) {
            return '<td class="nxr-pf-empty">' + dash + '</td>';
        }
        const h = String(m.handle || '');
        const short = h.length > 18 ? (h.slice(0, 16) + '…') : h;
        return '<td class="nxr-pf-handle" title="@' + esc(h) + '">@' + esc(short) + '</td>';
    };

    const analysisCell = function(m) {
        if (!m || !m.connected) {
            return '<td class="nxr-pf-empty">' + dash + '</td>';
        }
        const text = String(m.contestanalysis || '').trim();
        if (!text) {
            return '<td class="nxr-pf-empty">' + dash + '</td>';
        }
        return '<td class="nxr-pf-analysis" title="' + esc(text) + '">' +
            '<div class="nxr-pf-analysis__inner">' + esc(text) + '</div></td>';
    };

    const renderTable = function(root, rows, cols) {
        const host = root.querySelector('[data-region="portfolio-table"]');
        if (!host) {
            return;
        }
        if (!rows.length) {
            host.innerHTML = '<p class="nxr-empty">' + esc(root.getAttribute('data-label-nodata')) + '</p>';
            return;
        }

        // handle, solved, difficulty, rating, best, contests, analysis, streak, max, active, rank, top%, sync
        const groupSpan = 13;
        let top = '<tr>' +
            '<th rowspan="2">#</th>' +
            '<th rowspan="2">' + esc(label(root, 'firstname', 'First name')) + '</th>' +
            '<th rowspan="2">' + esc(label(root, 'lastname', 'Last name')) + '</th>' +
            '<th rowspan="2">' + esc(label(root, 'username', 'Register Number')) + '</th>' +
            '<th rowspan="2">' + esc(label(root, 'institution', 'College')) + '</th>' +
            '<th rowspan="2">' + esc(label(root, 'yearofpassing', 'Year of passing')) + '</th>' +
            '<th rowspan="2">' + esc(label(root, 'department', 'Department')) + '</th>' +
            '<th rowspan="2">' + esc(label(root, 'openportfolio', 'Open portfolio')) + '</th>';
        cols.forEach(function(c) {
            top += '<th class="nxr-pf-group nxr-pf-group--' + esc(c.id) + '" colspan="' + groupSpan + '">' +
                esc(c.short || c.name) + '</th>';
        });
        top += '</tr><tr>';
        cols.forEach(function() {
            top += '<th class="nxr-pf-sub">' + esc(label(root, 'handle', 'Handle')) + '</th>' +
                '<th class="nxr-pf-sub">' + esc(label(root, 'solved', 'Solved')) + '</th>' +
                '<th class="nxr-pf-sub nxr-pf-sub--diff">E / M / H</th>' +
                '<th class="nxr-pf-sub">' + esc(label(root, 'rating', 'Rating')) + '</th>' +
                '<th class="nxr-pf-sub">' + esc(label(root, 'best', 'Best')) + '</th>' +
                '<th class="nxr-pf-sub">' + esc(label(root, 'contests', 'Contests')) + '</th>' +
                '<th class="nxr-pf-sub nxr-pf-sub--analysis">' +
                esc(label(root, 'contestanalysis', 'Contest analysis')) + '</th>' +
                '<th class="nxr-pf-sub">' + esc(label(root, 'streak', 'Streak')) + '</th>' +
                '<th class="nxr-pf-sub">' + esc(label(root, 'maxstreak', 'Max streak')) + '</th>' +
                '<th class="nxr-pf-sub">' + esc(label(root, 'activedays', 'Active days')) + '</th>' +
                '<th class="nxr-pf-sub">' + esc(label(root, 'rank', 'Rank')) + '</th>' +
                '<th class="nxr-pf-sub">' + esc(label(root, 'toppercent', 'Top %')) + '</th>' +
                '<th class="nxr-pf-sub">' + esc(label(root, 'lastsync', 'Last sync')) + '</th>';
        });
        top += '</tr>';

        const body = rows.map(function(r) {
            const byKey = {};
            (r.platformstats || []).forEach(function(m) {
                byKey[m.platform] = m;
            });
            let cells = '<td>' + esc(r.rank) + '</td>' +
                '<td class="nxr-pf-learner"><a href="' + esc(r.url) + '">' + esc(r.firstname || '') + '</a></td>' +
                '<td>' + esc(r.lastname || '') + '</td>' +
                '<td>' + esc(r.username || '') + '</td>' +
                '<td>' + esc(r.institution || dash) + '</td>' +
                '<td>' + esc(r.yearofpassing || dash) + '</td>' +
                '<td>' + esc(r.department || dash) + '</td>' +
                '<td class="nxr-pf-portfolio">' +
                (r.portfolioUrl
                    ? ('<a class="nxr-pf-portfolio__link" href="' + esc(r.portfolioUrl) +
                        '" target="_blank" rel="noopener noreferrer">' +
                        esc(label(root, 'openportfolio', 'Open portfolio')) + '</a>')
                    : dash) +
                '</td>';
            cols.forEach(function(c) {
                const m = byKey[c.id] || {connected: false};
                const topPct = m.toppercentage
                    ? (String(m.toppercentage).indexOf('%') >= 0
                        ? m.toppercentage
                        : (m.toppercentage + '%'))
                    : '';
                cells += handleCell(m) +
                    cell(m.solved, m.connected) +
                    difficultyCell(m) +
                    cell(m.rating || dash, m.connected) +
                    cell(m.bestrating || dash, m.connected) +
                    cell(m.contests, m.connected) +
                    analysisCell(m) +
                    cell(m.streak, m.connected) +
                    cell(m.maxstreak, m.connected) +
                    cell(m.activedays, m.connected) +
                    textCell(m.ranktext, m.connected, 'nxr-pf-text') +
                    textCell(topPct, m.connected, 'nxr-pf-num') +
                    textCell(m.lastfetch, m.connected, 'nxr-pf-text');
            });
            return '<tr>' + cells + '</tr>';
        }).join('');

        host.innerHTML =
            '<div class="nxr-table-wrap nxr-table-wrap--portfolio">' +
            '<table class="nxr-table nxr-table--portfolio">' +
            '<thead>' + top + '</thead><tbody>' + body + '</tbody></table></div>';
    };

    const applyCascadeSelects = function(root, data) {
        fillSelect(
            root.querySelector('[data-filter="cohort"]'),
            data.cohorts || [],
            root.getAttribute('data-label-all-cohorts'),
            data.selectedcohortid,
            false
        );
        fillSelect(
            root.querySelector('[data-filter="platform"]'),
            data.platforms || [],
            root.getAttribute('data-label-all-platforms'),
            data.selectedplatform || '',
            true
        );
        fillNamedSelect(
            root.querySelector('[data-filter="college"]'),
            data.colleges || [],
            data.selectedinstitution,
            root.getAttribute('data-label-all-colleges') || 'All colleges'
        );
        fillNamedSelect(
            root.querySelector('[data-filter="year"]'),
            data.years || [],
            data.selectedyear,
            root.getAttribute('data-label-all-years') || 'All years'
        );
        fillNamedSelect(
            root.querySelector('[data-filter="department"]'),
            data.departments || [],
            data.selecteddepartment,
            root.getAttribute('data-label-all-departments') || 'All departments'
        );
    };

    const init = function() {
        const root = document.querySelector('[data-region="nxr-portfolio"]');
        if (!root) {
            return;
        }
        TableExport.bind(root);
        let seq = 0;
        let suppressChange = false;

        const showIdle = function() {
            clearKpis(root);
            const host = root.querySelector('[data-region="portfolio-table"]');
            if (host) {
                host.innerHTML = '<p class="nxr-empty nxr-empty--idle">' +
                    esc(label(root, 'choose', 'Choose your filters, then click Show reports.')) +
                    '</p>';
            }
        };

        const load = function(opts) {
            opts = opts || {};
            const id = ++seq;
            const host = root.querySelector('[data-region="portfolio-table"]');
            if (!opts.cascadeOnly && !opts.primeOnly && host) {
                host.innerHTML = '<div class="nxr-skeleton nxr-skeleton--table"></div>';
            }
            const college = root.querySelector('[data-filter="college"]');
            const year = root.querySelector('[data-filter="year"]');
            const department = root.querySelector('[data-filter="department"]');
            const cohort = root.querySelector('[data-filter="cohort"]');
            const platform = root.querySelector('[data-filter="platform"]');
            const search = root.querySelector('[data-filter="search"]');

            Ajax.call([{
                methodname: 'local_nexreports_get_portfolio_learners',
                args: {
                    cohortid: cohort ? (parseInt(cohort.value, 10) || 0) : 0,
                    platform: platform ? (platform.value || '') : '',
                    search: search ? search.value : '',
                    limit: 500,
                    institution: college ? (college.value || '') : '',
                    year: year ? (year.value || '') : '',
                    department: department ? (department.value || '') : '',
                    metaonly: !!(opts.primeOnly || opts.cascadeOnly),
                },
            }])[0].then(function(data) {
                if (id !== seq) {
                    return null;
                }
                suppressChange = true;
                applyCascadeSelects(root, data);
                const intendedCollege = data.selectedinstitution || '';
                const intendedYear = data.selectedyear || '';
                const intendedDepartment = data.selecteddepartment || '';
                window.setTimeout(function() {
                    syncNamedSelect(root.querySelector('[data-filter="college"]'), intendedCollege);
                    syncNamedSelect(root.querySelector('[data-filter="year"]'), intendedYear);
                    syncNamedSelect(root.querySelector('[data-filter="department"]'), intendedDepartment);
                    suppressChange = false;
                }, 0);

                if (opts.primeOnly || opts.cascadeOnly) {
                    if (opts.primeOnly) {
                        showIdle();
                    }
                    return null;
                }

                renderKpis(root, data.summary || null);
                renderTable(root, data.rows || [], data.platformcolumns || []);
                try {
                    const url = new URL(root.getAttribute('data-export-url'), window.location.origin);
                    url.searchParams.set('cohortid', String(data.selectedcohortid || 0));
                    url.searchParams.set('platform', data.selectedplatform || '');
                    url.searchParams.set('search', data.search || '');
                    url.searchParams.set('institution', intendedCollege);
                    url.searchParams.set('year', intendedYear);
                    url.searchParams.set('department', intendedDepartment);
                    TableExport.sync(root, url);
                } catch (ignore) {
                    // Export sync must not fail the report.
                }
                return null;
            }).catch(function() {
                if (id !== seq || !host || opts.cascadeOnly) {
                    return;
                }
                clearKpis(root);
                host.innerHTML = '<p class="nxr-empty">' +
                    esc(root.getAttribute('data-label-loaderror')) + '</p>';
            });
        };

        const onFilterChange = function(clearYear, clearDept) {
            return function() {
                if (suppressChange) {
                    return;
                }
                if (clearYear) {
                    const y = root.querySelector('[data-filter="year"]');
                    if (y) {
                        y.value = '';
                    }
                }
                if (clearDept) {
                    const d = root.querySelector('[data-filter="department"]');
                    if (d) {
                        d.value = '';
                    }
                }
                showIdle();
                load({cascadeOnly: true});
            };
        };

        const collegeFilter = root.querySelector('[data-filter="college"]');
        if (collegeFilter) {
            collegeFilter.addEventListener('change', onFilterChange(true, true));
        }
        const yearFilter = root.querySelector('[data-filter="year"]');
        if (yearFilter) {
            yearFilter.addEventListener('change', onFilterChange(false, true));
        }
        const deptFilter = root.querySelector('[data-filter="department"]');
        if (deptFilter) {
            deptFilter.addEventListener('change', onFilterChange(false, false));
        }
        const cohortFilter = root.querySelector('[data-filter="cohort"]');
        if (cohortFilter) {
            cohortFilter.addEventListener('change', onFilterChange(false, false));
        }
        const platformFilter = root.querySelector('[data-filter="platform"]');
        if (platformFilter) {
            platformFilter.addEventListener('change', onFilterChange(false, false));
        }

        const setRefreshStatus = function(msg, visible) {
            const el = root.querySelector('[data-region="refresh-status"]');
            if (!el) {
                return;
            }
            el.textContent = msg || '';
            el.hidden = !visible;
        };

        const filterArgs = function() {
            const college = root.querySelector('[data-filter="college"]');
            const year = root.querySelector('[data-filter="year"]');
            const department = root.querySelector('[data-filter="department"]');
            const cohort = root.querySelector('[data-filter="cohort"]');
            const platform = root.querySelector('[data-filter="platform"]');
            const search = root.querySelector('[data-filter="search"]');
            return {
                cohortid: cohort ? (parseInt(cohort.value, 10) || 0) : 0,
                platform: platform ? (platform.value || '') : '',
                search: search ? search.value : '',
                institution: college ? (college.value || '') : '',
                year: year ? (year.value || '') : '',
                department: department ? (department.value || '') : '',
            };
        };

        let refreshing = false;

        const runRefresh = function() {
            const btn = root.querySelector('[data-action="refresh-portfolios"]');
            const totals = {refreshed: 0, failed: 0, skipped: 0};

            const step = function(offset) {
                const args = filterArgs();
                args.offset = offset;
                args.batchsize = 20;
                return Ajax.call([{
                    methodname: 'local_nexreports_refresh_portfolio_learners',
                    args: args,
                }])[0].then(function(res) {
                    if (!res || !Number(res.available)) {
                        setRefreshStatus(
                            (res && res.message) ? res.message : label(root, 'refreshing', 'Refreshing…'),
                            true
                        );
                        return res;
                    }
                    totals.refreshed += Number(res.refreshed) || 0;
                    totals.failed += Number(res.failed) || 0;
                    totals.skipped += Number(res.skipped) || 0;
                    if (res.message) {
                        setRefreshStatus(res.message, true);
                    }
                    if (!Number(res.done) && Number(res.nextOffset) > offset) {
                        return step(Number(res.nextOffset) || 0);
                    }
                    const doneTpl = label(root, 'refresh-done',
                        'Portfolio refresh complete: {$a->refreshed} updated, {$a->failed} failed (of {$a->total} links).');
                    const doneMsg = doneTpl
                        .replace('{$a->refreshed}', String(totals.refreshed))
                        .replace('{$a->failed}', String(totals.failed))
                        .replace('{$a->total}', String(Number(res.total) || 0));
                    setRefreshStatus(doneMsg, true);
                    if (Number(res.total) > 0) {
                        load();
                    }
                    return res;
                });
            };

            return step(0).finally(function() {
                refreshing = false;
                if (btn) {
                    btn.disabled = false;
                }
            });
        };

        root.addEventListener('click', function(e) {
            const showBtn = e.target.closest('[data-action="show-reports"]');
            if (showBtn) {
                e.preventDefault();
                load();
                return;
            }

            const refreshBtn = e.target.closest('[data-action="refresh-portfolios"]');
            if (!refreshBtn || refreshing) {
                return;
            }
            e.preventDefault();
            const confirmMsg = label(root, 'refresh-confirm',
                'Refresh portfolio stats for learners matching the current filters?');
            if (!window.confirm(confirmMsg)) {
                return;
            }
            refreshing = true;
            refreshBtn.disabled = true;
            setRefreshStatus(label(root, 'refreshing', 'Refreshing portfolios…'), true);
            runRefresh().catch(function() {
                setRefreshStatus(root.getAttribute('data-label-loaderror') || 'Could not load data.', true);
            });
        });

        load({primeOnly: true});
    };

    return {init: init};
});
