/**
 * NexReports NexPractice — XP leaderboard with solve counts and streaks.
 *
 * @module     local_nexreports/nexpractice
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
        const host = root.querySelector('[data-region="practice-kpis"]');
        if (host) {
            host.hidden = true;
            host.innerHTML = '';
        }
    };

    const renderKpis = function(root, summary) {
        const host = root.querySelector('[data-region="practice-kpis"]');
        if (!host) {
            return;
        }
        summary = summary || {};
        const active = Number(summary.activepracticers) || 0;
        if (!active) {
            clearKpis(root);
            return;
        }
        const items = [
            {key: 'enrolled', label: label(root, 'active', 'Active practicers'), value: String(active)},
            {
                key: 'progress',
                label: label(root, 'totalxp', 'Total XP'),
                value: String(Number(summary.totalxp) || 0),
            },
            {
                key: 'completed',
                label: label(root, 'problemssolved', 'Problems solved'),
                value: String(Number(summary.problemssolved) || 0),
            },
            {
                key: 'visits',
                label: label(root, 'easysolved', 'Easy solved'),
                value: String(Number(summary.easysolved) || 0),
            },
            {
                key: 'inprogress',
                label: label(root, 'mediumsolved', 'Medium solved'),
                value: String(Number(summary.mediumsolved) || 0),
            },
            {
                key: 'risk',
                label: label(root, 'hardsolved', 'Hard solved'),
                value: String(Number(summary.hardsolved) || 0),
            },
            {
                key: 'notstarted',
                label: label(root, 'veryhardsolved', 'Very hard solved'),
                value: String(Number(summary.veryhardsolved) || 0),
            },
            {
                key: 'time',
                label: label(root, 'avgstreak', 'Avg. streak'),
                value: String(Number(summary.avgstreak) || 0),
            },
        ];
        host.hidden = false;
        host.innerHTML =
            '<div class="nxr-acs-stats" role="group" aria-label="' +
            esc(label(root, 'kpi-title', 'Practice summary')) + '">' +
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

    const renderTagCell = function(raw) {
        const text = String(raw == null ? '' : raw).trim();
        if (!text) {
            return '<span class="nxr-muted">' + dash + '</span>';
        }
        const parts = text.split(';').map(function(p) {
            return p.trim();
        }).filter(Boolean);
        if (!parts.length) {
            return '<span class="nxr-muted">' + dash + '</span>';
        }
        return '<div class="nxr-pr-tags">' + parts.map(function(p) {
            return '<span class="nxr-pr-tag">' + esc(p) + '</span>';
        }).join('') + '</div>';
    };

    const renderTable = function(root, rows) {
        const host = root.querySelector('[data-region="practice-table"]');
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
            '<th class="nxr-pr-num">' + esc(label(root, 'practicexp', 'Practice XP')) + '</th>' +
            '<th class="nxr-pr-num">' + esc(label(root, 'totalxp', 'Total XP')) + '</th>' +
            '<th class="nxr-pr-num">' + esc(label(root, 'bonusxp', 'Bonus XP')) + '</th>' +
            '<th class="nxr-pr-num">' + esc(label(root, 'solved', 'Solved')) + '</th>' +
            '<th class="nxr-pr-num">' + esc(label(root, 'easysolved', 'Easy')) + '</th>' +
            '<th class="nxr-pr-num">' + esc(label(root, 'mediumsolved', 'Medium')) + '</th>' +
            '<th class="nxr-pr-num">' + esc(label(root, 'hardsolved', 'Hard')) + '</th>' +
            '<th class="nxr-pr-num">' + esc(label(root, 'veryhardsolved', 'Very hard')) + '</th>' +
            '<th class="nxr-pr-tags-col">' + esc(label(root, 'tags', 'Tags solved')) + '</th>' +
            '<th class="nxr-pr-tags-col">' + esc(label(root, 'companies', 'Companies')) + '</th>' +
            '<th class="nxr-pr-num">' + esc(label(root, 'streak', 'Streak')) + '</th>' +
            '<th class="nxr-pr-num">' + esc(label(root, 'longest', 'Longest')) + '</th>' +
            '<th class="nxr-pr-num">' + esc(label(root, 'attempts', 'Attempts')) + '</th>' +
            '<th>' + esc(label(root, 'lastactivity', 'Last activity')) + '</th>' +
            '</tr>';

        const body = rows.map(function(r) {
            return '<tr>' +
                '<td>' + esc(r.rank) + '</td>' +
                '<td class="nxr-pr-learner"><a href="' + esc(r.url) + '">' + esc(r.firstname || '') + '</a></td>' +
                '<td>' + esc(r.lastname || '') + '</td>' +
                '<td>' + esc(r.username || '') + '</td>' +
                '<td>' + esc(r.institution || dash) + '</td>' +
                '<td>' + esc(r.yearofpassing || dash) + '</td>' +
                '<td>' + esc(r.department || dash) + '</td>' +
                '<td class="nxr-pr-num">' + esc(r.practicexp != null ? r.practicexp : 0) + '</td>' +
                '<td class="nxr-pr-num">' + esc(r.xp) + '</td>' +
                '<td class="nxr-pr-num">' + esc(r.bonusxp != null ? r.bonusxp : 0) + '</td>' +
                '<td class="nxr-pr-num">' + esc(r.solved) + '</td>' +
                '<td class="nxr-pr-num">' + esc(r.easysolved != null ? r.easysolved : 0) + '</td>' +
                '<td class="nxr-pr-num">' + esc(r.mediumsolved != null ? r.mediumsolved : 0) + '</td>' +
                '<td class="nxr-pr-num">' + esc(r.hardsolved != null ? r.hardsolved : 0) + '</td>' +
                '<td class="nxr-pr-num">' + esc(r.veryhardsolved != null ? r.veryhardsolved : 0) + '</td>' +
                '<td class="nxr-pr-tags-col">' + renderTagCell(r.tags) + '</td>' +
                '<td class="nxr-pr-tags-col">' + renderTagCell(r.companies) + '</td>' +
                '<td class="nxr-pr-num">' + esc(r.streak) + '</td>' +
                '<td class="nxr-pr-num">' + esc(r.longest) + '</td>' +
                '<td class="nxr-pr-num">' + esc(r.attempts) + '</td>' +
                '<td>' + esc(r.lastactivity || dash) + '</td>' +
                '</tr>';
        }).join('');

        host.innerHTML =
            '<div class="nxr-table-wrap nxr-table-wrap--practice">' +
            '<table class="nxr-table nxr-table--practice">' +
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
        const root = document.querySelector('[data-region="nxr-practice"]');
        if (!root) {
            return;
        }
        TableExport.bind(root);
        let seq = 0;
        let suppressChange = false;

        const showIdle = function() {
            clearKpis(root);
            const host = root.querySelector('[data-region="practice-table"]');
            if (host) {
                host.innerHTML = '<p class="nxr-empty nxr-empty--idle">' +
                    esc(label(root, 'choose', 'Choose your filters, then click Show reports.')) +
                    '</p>';
            }
        };

        const load = function(opts) {
            opts = opts || {};
            const id = ++seq;
            const host = root.querySelector('[data-region="practice-table"]');
            if (!opts.cascadeOnly && !opts.primeOnly && host) {
                host.innerHTML = '<div class="nxr-skeleton nxr-skeleton--table"></div>';
            }
            const college = root.querySelector('[data-filter="college"]');
            const year = root.querySelector('[data-filter="year"]');
            const department = root.querySelector('[data-filter="department"]');
            const cohort = root.querySelector('[data-filter="cohort"]');
            const search = root.querySelector('[data-filter="search"]');

            Ajax.call([{
                methodname: 'local_nexreports_get_practice_leaderboard',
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
