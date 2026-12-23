/**
 * NexContest ICPC leaderboard board.
 *
 * @module local_nexcontest/standings
 */
define(['core/ajax', 'core/notification'], function(Ajax, Notification) {
    let cfg = {};
    let timer = null;
    let institution = '';

    const call = function(methodname, args) {
        return Ajax.call([{methodname: methodname, args: args || {}}])[0];
    };

    const esc = function(value) {
        return String(value == null ? '' : value)
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;');
    };

    const fillInstitutions = function(list) {
        const sel = document.querySelector('[data-filter="institution"]');
        if (!sel) {
            return;
        }
        const prev = institution;
        const allLabel = (cfg.strings || {}).allcolleges || 'All colleges';
        let html = '<option value="">' + esc(allLabel) + '</option>';
        (list || []).forEach(function(name) {
            html += '<option value="' + esc(name) + '">' + esc(name) + '</option>';
        });
        sel.innerHTML = html;
        sel.value = prev || '';
        if (prev && sel.value !== prev) {
            const extra = document.createElement('option');
            extra.value = prev;
            extra.textContent = prev;
            sel.appendChild(extra);
            sel.value = prev;
        }
    };

    const cellHtml = function(c) {
        let cls = 'nxc-cell';
        let inner = '';
        const wrongs = (c.wrongs != null)
            ? (c.wrongs | 0)
            : Math.max(0, ((c.attempts | 0) - (c.accepted ? 1 : 0)));
        if (c.accepted) {
            cls += ' is-ac';
            inner = '<span class="nxc-cell__tries">+' + esc(wrongs) + '</span>';
            if (c.solveminutes != null) {
                inner += '<span class="nxc-cell__time">' + esc(c.solveminutes) + '</span>';
            }
        } else if (wrongs > 0 || (c.attempts | 0) > 0) {
            cls += ' is-wa';
            const n = wrongs > 0 ? wrongs : (c.attempts | 0);
            inner = '<span class="nxc-cell__tries">-' + esc(n) + '</span>';
        } else {
            cls += ' is-empty';
            inner = '';
        }
        return '<td class="' + cls + '">' + inner + '</td>';
    };

    const render = function(data) {
        const root = document.querySelector('[data-region="table"]');
        const freeze = document.querySelector('[data-region="freeze"]');
        const s = cfg.strings || {};
        if (freeze) {
            freeze.hidden = !data.frozen;
        }
        fillInstitutions(data.institutions || []);
        if (!root) {
            return;
        }
        if (!data.rows || !data.rows.length) {
            root.innerHTML = '<p class="nxc-muted">' +
                esc(s.norankings || 'No leaderboard entries yet.') + '</p>';
            return;
        }
        const probs = data.problems || [];
        let head = '<th class="nxc-col-rank">' + esc(s.rank || 'Rank') + '</th>' +
            '<th class="nxc-col-name">' + esc(s.entrant || 'Entrant') + '</th>' +
            '<th class="nxc-col-college">' + esc(s.college || 'College') + '</th>' +
            '<th class="nxc-col-score">' + esc(s.score || 'Points') + '</th>' +
            '<th class="nxc-col-solved">' + esc(s.solved || 'Solved') + '</th>' +
            '<th class="nxc-col-penalty">' + esc(s.penalty || 'Penalty') + '</th>';
        probs.forEach(function(p) {
            const pts = (p.points | 0);
            const tip = esc(p.codeletter) + (pts ? (' · ' + pts + ' pts') : '');
            head += '<th class="nxc-col-prob" title="' + tip + '">' +
                esc(p.codeletter) +
                (pts ? '<span class="nxc-col-prob__pts">' + esc(pts) + '</span>' : '') +
                '</th>';
        });

        const body = data.rows.map(function(r) {
            let cells = '';
            (r.cells || []).forEach(function(c) {
                cells += cellHtml(c);
            });
            const college = (r.institution && String(r.institution).trim())
                ? String(r.institution).trim()
                : '—';
            return '<tr class="' + (r.isyou ? 'is-you' : '') + '">' +
                '<td class="nxc-col-rank">' + esc(r.rank) + '</td>' +
                '<td class="nxc-col-name">' + esc(r.displayname) +
                (r.isyou ? ' <span class="nxc-you-tag">you</span>' : '') + '</td>' +
                '<td class="nxc-col-college" title="' + esc(college) + '">' + esc(college) + '</td>' +
                '<td class="nxc-col-score">' + esc(r.score != null ? r.score : 0) + '</td>' +
                '<td class="nxc-col-solved">' + esc(r.solved) + '</td>' +
                '<td class="nxc-col-penalty">' + esc(r.penalty) + '</td>' +
                cells + '</tr>';
        }).join('');

        const hint = s.icpchint
            ? ('<p class="nxc-board-hint">' + esc(s.icpchint) + '</p>')
            : '';

        root.innerHTML = hint +
            '<div class="nxc-board-scroll">' +
            '<table class="nxc-board nxc-board--icpc"><thead><tr>' + head +
            '</tr></thead><tbody>' + body + '</tbody></table></div>';
    };

    const load = function() {
        call('local_nexcontest_get_standings', {
            contestid: cfg.contestId,
            limit: 100,
            offset: 0,
            institution: institution || ''
        }).then(function(res) {
            let data = {};
            try {
                data = JSON.parse(res.standingsJson || '{}');
            } catch (e) {
                data = {};
            }
            render(data);
        }).catch(Notification.exception);
    };

    return {
        init: function(config) {
            cfg = config || {};
            institution = '';
            const root = document.querySelector('[data-region="nxc-standings"]');
            if (root) {
                root.addEventListener('change', function(ev) {
                    if (ev.target && ev.target.matches('[data-filter="institution"]')) {
                        institution = ev.target.value || '';
                        load();
                    }
                });
            }
            load();
            timer = setInterval(load, 15000);
        }
    };
});
