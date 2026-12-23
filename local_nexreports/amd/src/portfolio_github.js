/**
 * NexReports Portfolio — GitHub contribution / repo leaderboard.
 *
 * @module     local_nexreports/portfolio_github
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
        const host = root.querySelector('[data-region="portfolio-github-kpis"]');
        if (host) {
            host.hidden = true;
            host.innerHTML = '';
        }
    };

    const renderKpis = function(root, summary) {
        const host = root.querySelector('[data-region="portfolio-github-kpis"]');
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
            {key: 'enrolled', label: label(root, 'connected', 'GitHub connected'), value: String(connected)},
            {
                key: 'progress',
                label: label(root, 'contributions', 'Contributions'),
                value: String(Number(summary.totalcontributions) || 0),
            },
            {
                key: 'completed',
                label: label(root, 'repos', 'Repositories'),
                value: String(Number(summary.totalrepos) || 0),
            },
            {
                key: 'visits',
                label: label(root, 'stars', 'Stars'),
                value: String(Number(summary.totalstars) || 0),
            },
            {
                key: 'inprogress',
                label: label(root, 'projects', 'Projects'),
                value: String(Number(summary.totalprojects) || 0),
            },
        ];
        host.hidden = false;
        host.innerHTML =
            '<div class="nxr-acs-stats" role="group" aria-label="' +
            esc(label(root, 'kpi-title', 'GitHub summary')) + '">' +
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

    const num = function(v) {
        return '<td class="nxr-pgh-num">' + esc(v != null ? v : 0) + '</td>';
    };

    const renderTable = function(root, rows) {
        const host = root.querySelector('[data-region="portfolio-github-table"]');
        if (!host) {
            return;
        }
        if (!rows.length) {
            host.innerHTML = '<p class="nxr-empty">' + esc(root.getAttribute('data-label-nodata')) + '</p>';
            return;
        }

        const head = '<tr>' +
            '<th>#</th>' +
            '<th>' + esc(label(root, 'firstname', 'First name')) + '</th>' +
            '<th>' + esc(label(root, 'lastname', 'Last name')) + '</th>' +
            '<th>' + esc(label(root, 'username', 'Register Number')) + '</th>' +
            '<th>' + esc(label(root, 'institution', 'College')) + '</th>' +
            '<th>' + esc(label(root, 'yearofpassing', 'Year of passing')) + '</th>' +
            '<th>' + esc(label(root, 'department', 'Department')) + '</th>' +
            '<th>' + esc(label(root, 'openportfolio', 'Open portfolio')) + '</th>' +
            '<th>' + esc(label(root, 'login', 'GitHub')) + '</th>' +
            '<th class="nxr-pgh-num">' + esc(label(root, 'contributions', 'Contributions')) + '</th>' +
            '<th class="nxr-pgh-num">' + esc(label(root, 'commits', 'Commits')) + '</th>' +
            '<th class="nxr-pgh-num">' + esc(label(root, 'prs', 'PRs')) + '</th>' +
            '<th class="nxr-pgh-num">' + esc(label(root, 'issues', 'Issues')) + '</th>' +
            '<th class="nxr-pgh-num">' + esc(label(root, 'reviews', 'Reviews')) + '</th>' +
            '<th class="nxr-pgh-num">' + esc(label(root, 'repos', 'Repos')) + '</th>' +
            '<th class="nxr-pgh-num">' + esc(label(root, 'followers', 'Followers')) + '</th>' +
            '<th class="nxr-pgh-num">' + esc(label(root, 'following', 'Following')) + '</th>' +
            '<th class="nxr-pgh-num">' + esc(label(root, 'stars', 'Stars')) + '</th>' +
            '<th class="nxr-pgh-num">' + esc(label(root, 'forks', 'Forks')) + '</th>' +
            '<th class="nxr-pgh-num">' + esc(label(root, 'projects', 'Projects')) + '</th>' +
            '<th>' + esc(label(root, 'lastfetch', 'Last updated')) + '</th>' +
            '</tr>';

        const body = rows.map(function(r) {
            const profile = r.profileurl || ('https://github.com/' + (r.login || ''));
            return '<tr>' +
                '<td>' + esc(r.rank) + '</td>' +
                '<td class="nxr-pgh-learner"><a href="' + esc(r.url) + '">' + esc(r.firstname || '') + '</a></td>' +
                '<td>' + esc(r.lastname || '') + '</td>' +
                '<td>' + esc(r.username || '') + '</td>' +
                '<td>' + esc(r.institution || dash) + '</td>' +
                '<td>' + esc(r.yearofpassing || dash) + '</td>' +
                '<td>' + esc(r.department || dash) + '</td>' +
                '<td class="nxr-pgh-portfolio">' +
                (r.portfolioUrl
                    ? ('<a class="nxr-pgh-portfolio__link" href="' + esc(r.portfolioUrl) +
                        '" target="_blank" rel="noopener noreferrer">' +
                        esc(label(root, 'openportfolio', 'Open portfolio')) + '</a>')
                    : dash) +
                '</td>' +
                '<td class="nxr-pgh-login"><a href="' + esc(profile) + '" target="_blank" rel="noopener">@' +
                esc(r.login || '') + '</a></td>' +
                num(r.contributionsyear) +
                num(r.commitsyear) +
                num(r.prsyear) +
                num(r.issuesyear) +
                num(r.reviewsyear) +
                num(r.publicrepos) +
                num(r.followers) +
                num(r.following) +
                num(r.starsreceived) +
                num(r.forksreceived) +
                num(r.projectcount) +
                '<td>' + esc(r.lastfetch || dash) + '</td>' +
                '</tr>';
        }).join('');

        host.innerHTML =
            '<div class="nxr-table-wrap nxr-table-wrap--portfolio-github">' +
            '<table class="nxr-table nxr-table--portfolio-github">' +
            '<thead>' + head + '</thead><tbody>' + body + '</tbody></table></div>';
    };

    const applyCascadeSelects = function(root, data) {
        fillSelect(
            root.querySelector('[data-filter="cohort"]'),
            data.cohorts || [],
            root.getAttribute('data-label-all-cohorts'),
            data.selectedcohortid,
            false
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
        const root = document.querySelector('[data-region="nxr-portfolio-github"]');
        if (!root) {
            return;
        }
        TableExport.bind(root);
        let seq = 0;
        let suppressChange = false;

        const showIdle = function() {
            clearKpis(root);
            const host = root.querySelector('[data-region="portfolio-github-table"]');
            if (host) {
                host.innerHTML = '<p class="nxr-empty nxr-empty--idle">' +
                    esc(label(root, 'choose', 'Choose your filters, then click Show reports.')) +
                    '</p>';
            }
        };

        const load = function(opts) {
            opts = opts || {};
            const id = ++seq;
            const host = root.querySelector('[data-region="portfolio-github-table"]');
            if (!opts.cascadeOnly && !opts.primeOnly && host) {
                host.innerHTML = '<div class="nxr-skeleton nxr-skeleton--table"></div>';
            }
            const college = root.querySelector('[data-filter="college"]');
            const year = root.querySelector('[data-filter="year"]');
            const department = root.querySelector('[data-filter="department"]');
            const cohort = root.querySelector('[data-filter="cohort"]');
            const search = root.querySelector('[data-filter="search"]');

            Ajax.call([{
                methodname: 'local_nexreports_get_portfolio_github',
                args: {
                    cohortid: cohort ? (parseInt(cohort.value, 10) || 0) : 0,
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
                renderTable(root, data.rows || []);
                try {
                    const url = new URL(root.getAttribute('data-export-url'), window.location.origin);
                    url.searchParams.set('cohortid', String(data.selectedcohortid || 0));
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

        root.addEventListener('click', function(e) {
            const showBtn = e.target.closest('[data-action="show-reports"]');
            if (showBtn) {
                e.preventDefault();
                load();
            }
        });

        load({primeOnly: true});
    };

    return {init: init};
});
