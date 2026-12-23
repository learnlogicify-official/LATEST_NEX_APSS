/**
 * NexReports NexInterview — attempt ledger with scores and feedback links.
 *
 * @module     local_nexreports/nexinterview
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

    const clampPct = function(n) {
        const v = Number(n);
        if (Number.isNaN(v)) {
            return 0;
        }
        return Math.max(0, Math.min(100, Math.round(v)));
    };

    const scoreDonut = function(raw, display) {
        if (display === '—' || display === '' || display == null) {
            return '<span class="nxr-muted">' + dash + '</span>';
        }
        const n = Number(raw);
        if (raw == null || Number.isNaN(n) || n < 0) {
            return '<span class="nxr-muted">' + dash + '</span>';
        }
        const pct = clampPct(n);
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

    const renderDimCell = function(raw) {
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

    const syncStatusSelect = function(select, selected) {
        if (!select) {
            return;
        }
        const want = String(selected == null || selected === '' ? 'all' : selected);
        select.value = want;
        if (select.value !== want) {
            select.value = 'all';
        }
    };

    const clearKpis = function(root) {
        const host = root.querySelector('[data-region="interview-kpis"]');
        if (host) {
            host.hidden = true;
            host.innerHTML = '';
        }
    };

    const renderKpis = function(root, summary) {
        const host = root.querySelector('[data-region="interview-kpis"]');
        if (!host) {
            return;
        }
        summary = summary || {};
        const attempts = Number(summary.totalattempts) || 0;
        if (!attempts) {
            clearKpis(root);
            return;
        }
        const items = [
            {
                key: 'enrolled',
                label: label(root, 'learners', 'Learners'),
                value: String(Number(summary.learners) || 0),
            },
            {
                key: 'visits',
                label: label(root, 'totalattempts', 'Attempts'),
                value: String(attempts),
            },
            {
                key: 'completed',
                label: label(root, 'completedcount', 'Completed'),
                value: String(Number(summary.completed) || 0),
            },
            {
                key: 'inprogress',
                label: label(root, 'inprogress', 'In progress'),
                value: String(Number(summary.inprogress) || 0),
            },
            {
                key: 'progress',
                label: label(root, 'avgscore', 'Avg score'),
                valueHtml: scoreDonut(summary.avgscore, String(Number(summary.avgscore) || 0)),
            },
        ];
        host.hidden = false;
        host.innerHTML =
            '<div class="nxr-acs-stats" role="group" aria-label="' +
            esc(label(root, 'kpi-title', 'Interview summary')) + '">' +
            items.map(function(item) {
                const valueInner = item.valueHtml != null
                    ? item.valueHtml
                    : esc(item.value);
                return '<div class="nxr-acs-hstat nxr-acs-hstat--' + esc(item.key) + '">' +
                    '<span class="nxr-acs-hstat__icon" aria-hidden="true"></span>' +
                    '<div class="nxr-acs-hstat__body">' +
                    '<strong class="nxr-acs-hstat__value">' + valueInner + '</strong>' +
                    '<span class="nxr-acs-hstat__label">' + esc(item.label) + '</span>' +
                    '</div></div>';
            }).join('') +
            '</div>';
    };

    const renderTable = function(root, rows) {
        const host = root.querySelector('[data-region="interview-table"]');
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
            '<th>' + esc(label(root, 'track', 'Track')) + '</th>' +
            '<th>' + esc(label(root, 'status', 'Status')) + '</th>' +
            '<th class="nxr-iv-num nxr-pr-donut">' + esc(label(root, 'score', 'Overall')) + '</th>' +
            '<th class="nxr-pr-tags-col">' + esc(label(root, 'dimensions', 'Dimension scores')) + '</th>' +
            '<th>' + esc(label(root, 'started', 'Started')) + '</th>' +
            '<th>' + esc(label(root, 'completed', 'Completed')) + '</th>' +
            '<th>' + esc(label(root, 'feedback', 'Feedback')) + '</th>' +
            '</tr>';

        const body = rows.map(function(r) {
            const feedback = r.feedbackurl
                ? ('<a href="' + esc(r.feedbackurl) + '">' +
                    esc(r.feedbacklabel || label(root, 'feedback', 'View')) + '</a>')
                : dash;
            return '<tr>' +
                '<td>' + esc(r.rank) + '</td>' +
                '<td class="nxr-iv-learner"><a href="' + esc(r.url) + '">' + esc(r.firstname || '') + '</a></td>' +
                '<td>' + esc(r.lastname || '') + '</td>' +
                '<td>' + esc(r.username || '') + '</td>' +
                '<td>' + esc(r.institution || dash) + '</td>' +
                '<td>' + esc(r.yearofpassing || dash) + '</td>' +
                '<td>' + esc(r.department || dash) + '</td>' +
                '<td>' + esc(r.track || dash) + '</td>' +
                '<td>' + esc(r.status || dash) + '</td>' +
                '<td class="nxr-iv-num nxr-pr-donut">' +
                    scoreDonut(r.score, r.scoredisplay) + '</td>' +
                '<td class="nxr-pr-tags-col">' + renderDimCell(r.dimensions) + '</td>' +
                '<td>' + esc(r.started || dash) + '</td>' +
                '<td>' + esc(r.completed || dash) + '</td>' +
                '<td class="nxr-iv-feedback">' + feedback + '</td>' +
                '</tr>';
        }).join('');

        host.innerHTML =
            '<div class="nxr-table-wrap nxr-table-wrap--interview">' +
            '<table class="nxr-table nxr-table--interview">' +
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
        fillNamedSelect(
            root.querySelector('[data-filter="track"]'),
            data.tracks || [],
            data.selectedtrack,
            root.getAttribute('data-label-all-tracks') || 'All tracks'
        );
        syncStatusSelect(root.querySelector('[data-filter="status"]'), data.selectedstatus);
    };

    const init = function() {
        const root = document.querySelector('[data-region="nxr-interview"]');
        if (!root) {
            return;
        }
        TableExport.bind(root);
        let seq = 0;
        let suppressChange = false;

        const showIdle = function() {
            clearKpis(root);
            const host = root.querySelector('[data-region="interview-table"]');
            if (host) {
                host.innerHTML = '<p class="nxr-empty nxr-empty--idle">' +
                    esc(label(root, 'choose', 'Choose your filters, then click Show reports.')) +
                    '</p>';
            }
        };

        const load = function(opts) {
            opts = opts || {};
            const id = ++seq;
            const host = root.querySelector('[data-region="interview-table"]');
            if (!opts.cascadeOnly && !opts.primeOnly && host) {
                host.innerHTML = '<div class="nxr-skeleton nxr-skeleton--table"></div>';
            }
            const college = root.querySelector('[data-filter="college"]');
            const year = root.querySelector('[data-filter="year"]');
            const department = root.querySelector('[data-filter="department"]');
            const cohort = root.querySelector('[data-filter="cohort"]');
            const track = root.querySelector('[data-filter="track"]');
            const status = root.querySelector('[data-filter="status"]');
            const search = root.querySelector('[data-filter="search"]');

            Ajax.call([{
                methodname: 'local_nexreports_get_interview_attempts',
                args: {
                    cohortid: cohort ? (parseInt(cohort.value, 10) || 0) : 0,
                    search: search ? search.value : '',
                    limit: 500,
                    institution: college ? (college.value || '') : '',
                    year: year ? (year.value || '') : '',
                    department: department ? (department.value || '') : '',
                    status: status ? (status.value || 'all') : 'all',
                    track: track ? (track.value || '') : '',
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
                const intendedTrack = data.selectedtrack || '';
                window.setTimeout(function() {
                    syncNamedSelect(root.querySelector('[data-filter="college"]'), intendedCollege);
                    syncNamedSelect(root.querySelector('[data-filter="year"]'), intendedYear);
                    syncNamedSelect(root.querySelector('[data-filter="department"]'), intendedDepartment);
                    syncNamedSelect(root.querySelector('[data-filter="track"]'), intendedTrack);
                    syncStatusSelect(root.querySelector('[data-filter="status"]'), data.selectedstatus);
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
                    url.searchParams.set('status', data.selectedstatus || 'all');
                    url.searchParams.set('track', intendedTrack);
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
        ['department', 'cohort', 'track', 'status'].forEach(function(name) {
            const el = root.querySelector('[data-filter="' + name + '"]');
            if (el) {
                el.addEventListener('change', onFilterChange(false, false));
            }
        });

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
