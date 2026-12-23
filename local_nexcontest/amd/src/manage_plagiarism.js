/**
 * Contest plagiarism review: scan, side-by-side, void/DQ/undo.
 *
 * @module local_nexcontest/manage_plagiarism
 */
define(['core/ajax', 'core/notification'], function(Ajax, Notification) {
    let cfg = {};
    let strings = {};
    let currentMatchId = 0;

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

    const root = function() {
        return document.querySelector('[data-region="nxc-plagiarism"]');
    };

    const setStatus = function(text, isError) {
        const el = document.querySelector('[data-region="scan-status"]');
        if (!el) {
            return;
        }
        if (!text) {
            el.hidden = true;
            el.textContent = '';
            return;
        }
        el.hidden = false;
        el.textContent = text;
        el.classList.toggle('is-error', !!isError);
    };

    const statusLabel = function(st) {
        if (st === 'confirmed') {
            return strings.statusconfirmed || 'Confirmed';
        }
        if (st === 'dismissed') {
            return strings.statusdismissed || 'Dismissed';
        }
        return strings.statusopen || 'Open';
    };

    const aiBadge = function(score) {
        const s = Number(score) || 0;
        if (s < 25) {
            return '';
        }
        const cls = s >= 55 ? 'is-high' : 'is-mid';
        return '<span class="nxc-plag-ai ' + cls + '" title="' + esc(strings.aihint || '') + '">' +
            esc(strings.aiscore || 'AI') + ' ' + Math.round(s) + '%</span>';
    };

    const renderMatches = function(payload) {
        const box = document.querySelector('[data-region="match-list"]');
        if (!box) {
            return;
        }
        const matches = payload.matches || [];
        if (!matches.length) {
            box.innerHTML = '<p class="ll-empty">' + esc(strings.nomatches || 'No matches.') + '</p>';
            return;
        }
        box.innerHTML = matches.map(function(m) {
            const voidTags = (m.voideda ? ' · ' + esc(strings.voided) : '') +
                (m.voidedb ? ' · ' + esc(strings.voided) : '');
            return '<article class="nxc-plag-card" data-matchid="' + m.id + '">' +
                '<div class="nxc-plag-card__top">' +
                '<span class="nxc-plag-card__sim">' + Math.round(m.similarity) + '%</span>' +
                '<span class="ll-chip">' + esc(m.codeletter || ('#' + m.problemid)) + '</span>' +
                '<span class="ll-chip">' + esc(statusLabel(m.status)) + '</span>' +
                aiBadge(m.aiscorea) + aiBadge(m.aiscoreb) +
                '</div>' +
                '<div class="nxc-plag-card__names">' +
                esc(m.displaynamea) + ' <span class="nxc-plag-card__vs">vs</span> ' + esc(m.displaynameb) +
                voidTags +
                '</div>' +
                '<div class="nxc-plag-card__actions">' +
                '<button type="button" class="ll-btn ll-btn--primary" data-action="review" data-matchid="' +
                m.id + '">' + esc(strings.sidebyside || 'Compare') + '</button>' +
                '</div>' +
                '</article>';
        }).join('');
    };

    const renderLog = function(rows) {
        const box = document.querySelector('[data-region="mod-log"]');
        if (!box) {
            return;
        }
        if (!rows || !rows.length) {
            box.innerHTML = '<p class="nxc-plag__muted">—</p>';
            return;
        }
        box.innerHTML = '<ul class="nxc-plag-loglist">' + rows.map(function(r) {
            const when = r.timecreated
                ? new Date(r.timecreated * 1000).toLocaleString()
                : '';
            const undoBtn = r.canundo
                ? ' <button type="button" class="ll-btn ll-btn--ghost ll-btn--sm" data-action="undo" data-modlogid="' +
                    r.id + '">' + esc(strings.undo || 'Undo') + '</button>'
                : (r.undone ? ' <span class="nxc-plag__muted">(undone)</span>' : '');
            return '<li><strong>' + esc(r.actiontype) + '</strong> · ' + esc(r.actor || '') +
                '<br/><span class="nxc-plag__muted">' + esc(when) + '</span>' + undoBtn + '</li>';
        }).join('') + '</ul>';
    };

    const refresh = function() {
        const statusEl = document.querySelector('[data-region="status-filter"]');
        const status = statusEl ? statusEl.value : 'open';
        setStatus(strings.loading || 'Loading…');
        return call('local_nexcontest_list_plagiarism', {
            contestid: cfg.contestid,
            status: status,
            limit: 100,
            offset: 0
        }).then(function(res) {
            const payload = JSON.parse(res.resultJson || '{}');
            renderMatches(payload);
            renderLog(payload.modlog || []);
            setStatus('');
        }).catch(function(err) {
            setStatus((err && err.message) || 'Error', true);
            Notification.exception(err);
        });
    };

    const scan = function() {
        const th = document.querySelector('[data-region="threshold"]');
        const pf = document.querySelector('[data-region="problem-filter"]');
        const threshold = th ? parseFloat(th.value) : 70;
        const problemid = pf ? parseInt(pf.value, 10) || 0 : 0;
        setStatus(strings.scanning || 'Scanning…');
        return call('local_nexcontest_scan_plagiarism', {
            contestid: cfg.contestid,
            threshold: threshold,
            problemid: problemid
        }).then(function(res) {
            const r = JSON.parse(res.resultJson || '{}');
            const msg = (strings.scanok || 'Done.')
                .replace('{$a->matches}', String(r.matches || 0))
                .replace('{$a->compared}', String(r.compared || 0));
            setStatus(msg);
            return refresh();
        }).catch(function(err) {
            setStatus((err && err.message) || 'Scan failed', true);
            Notification.exception(err);
        });
    };

    const flagChips = function(flags) {
        if (!flags || !flags.length) {
            return '';
        }
        return '<div class="nxc-plag-flags">' + flags.map(function(f) {
            return '<span class="ll-chip">' + esc(f) + '</span>';
        }).join('') + '</div>';
    };

    const renderPane = function(side, label) {
        const voided = side.voided
            ? '<span class="ll-chip nxc-plag-chip--warn">' + esc(strings.voided || 'Voided') + '</span>'
            : '';
        const dq = side.disqualified
            ? '<span class="ll-chip nxc-plag-chip--warn">' + esc(strings.disqualified || 'DQ') + '</span>'
            : '';
        return '<div class="nxc-plag-pane__head">' +
            '<strong>' + esc(side.displayname) + '</strong> ' +
            '<span class="nxc-plag__muted">@' + esc(side.username) + '</span> ' +
            '<span class="ll-chip">' + esc(side.language) + '</span> ' +
            aiBadge(side.aiscore) + voided + dq +
            '</div>' +
            flagChips(side.aiflags) +
            '<pre class="nxc-plag-code"><code>' + esc(side.code) + '</code></pre>' +
            '<div class="nxc-plag-pane__actions" data-side="' + esc(label) + '">' +
            (side.voided
                ? '<button type="button" class="ll-btn ll-btn--ghost" data-action="restore-sub" data-sid="' +
                    side.submissionid + '">' + esc(strings.restore || 'Restore marks') + '</button>'
                : '<button type="button" class="ll-btn ll-btn--ghost" data-action="void-sub" data-sid="' +
                    side.submissionid + '">' + esc(strings.voidmarks || 'Take marks back') + '</button>') +
            (side.disqualified
                ? '<button type="button" class="ll-btn ll-btn--ghost" data-action="reinstate-user" data-uid="' +
                    side.userid + '">' + esc(strings.reinstate || 'Reinstate') + '</button>'
                : '<button type="button" class="ll-btn ll-btn--ghost" data-action="dq-user" data-uid="' +
                    side.userid + '">' + esc(strings.dqentrant || 'Remove from leaderboard') + '</button>') +
            '</div>';
    };

    const openReview = function(matchid) {
        currentMatchId = matchid;
        const modal = document.querySelector('[data-region="review-modal"]');
        if (!modal) {
            return;
        }
        modal.hidden = false;
        document.querySelector('[data-region="pane-a"]').innerHTML = esc(strings.loading || '…');
        document.querySelector('[data-region="pane-b"]').innerHTML = '';
        call('local_nexcontest_get_plagiarism_match', {matchid: matchid}).then(function(res) {
            const d = JSON.parse(res.resultJson || '{}');
            const title = document.querySelector('[data-region="review-title"]');
            if (title) {
                title.textContent = (strings.sidebyside || 'Compare') + ' · ' +
                    Math.round(d.similarity) + '% · ' + (d.codeletter || ('#' + d.problemid));
            }
            const meta = document.querySelector('[data-region="review-meta"]');
            if (meta) {
                meta.innerHTML = '<span class="nxc-plag-card__sim">' + Math.round(d.similarity) + '%</span> ' +
                    '<span class="ll-chip">' + esc(statusLabel(d.status)) + '</span> ' +
                    '<span class="nxc-plag__muted">' + esc(d.algorithm || '') + '</span>';
            }
            document.querySelector('[data-region="pane-a"]').innerHTML = renderPane(d.sidea, 'a');
            document.querySelector('[data-region="pane-b"]').innerHTML = renderPane(d.sideb, 'b');

            const foot = document.querySelector('[data-region="review-actions"]');
            if (foot && d.status === 'open') {
                foot.innerHTML =
                    '<label class="nxc-plag__field nxc-plag__field--inline">' +
                    '<span>' + esc(strings.confirm || 'Confirm') + '</span>' +
                    '<select data-region="penalty-mode" class="nxc-plag__select">' +
                    '<option value="void_both">' + esc(strings.penaltyvoidboth) + '</option>' +
                    '<option value="void_a">' + esc(strings.penaltyvoida) + '</option>' +
                    '<option value="void_b">' + esc(strings.penaltyvoidb) + '</option>' +
                    '<option value="dq_both">' + esc(strings.penaltydqboth) + '</option>' +
                    '<option value="dq_a">' + esc(strings.penaltydqa) + '</option>' +
                    '<option value="dq_b">' + esc(strings.penaltydqb) + '</option>' +
                    '<option value="none">' + esc(strings.penaltynone) + '</option>' +
                    '</select></label>' +
                    '<button type="button" class="ll-btn ll-btn--primary" data-action="confirm-match">' +
                    esc(strings.apply || 'Apply') + '</button>' +
                    '<button type="button" class="ll-btn ll-btn--ghost" data-action="dismiss-match">' +
                    esc(strings.dismiss || 'Dismiss') + '</button>';
            } else if (foot) {
                foot.innerHTML = '<button type="button" class="ll-btn ll-btn--ghost" data-action="close-review">' +
                    esc(strings.closereview || 'Close') + '</button>';
            }
        }).catch(function(err) {
            Notification.exception(err);
        });
    };

    const closeReview = function() {
        const modal = document.querySelector('[data-region="review-modal"]');
        if (modal) {
            modal.hidden = true;
        }
        currentMatchId = 0;
    };

    const act = function(action, extra) {
        const args = Object.assign({
            action: action,
            contestid: cfg.contestid,
            matchid: currentMatchId || 0,
            submissionid: 0,
            userid: 0,
            modlogid: 0,
            penalty: 'void_both',
            reason: 'plagiarism'
        }, extra || {});
        return call('local_nexcontest_plagiarism_action', args).then(function(res) {
            const r = JSON.parse(res.resultJson || '{}');
            if (r.message) {
                setStatus(r.message);
            }
            return refresh().then(function() {
                if (currentMatchId) {
                    openReview(currentMatchId);
                }
            });
        }).catch(function(err) {
            Notification.exception(err);
        });
    };

    const onClick = function(e) {
        const btn = e.target.closest('[data-action]');
        if (!btn || !root() || !root().contains(btn)) {
            return;
        }
        const action = btn.getAttribute('data-action');
        if (action === 'scan') {
            scan();
        } else if (action === 'refresh') {
            refresh();
        } else if (action === 'review') {
            openReview(parseInt(btn.getAttribute('data-matchid'), 10));
        } else if (action === 'close-review') {
            closeReview();
        } else if (action === 'confirm-match') {
            const sel = document.querySelector('[data-region="penalty-mode"]');
            act('confirm', {penalty: sel ? sel.value : 'void_both'});
        } else if (action === 'dismiss-match') {
            act('dismiss');
        } else if (action === 'void-sub') {
            act('void', {submissionid: parseInt(btn.getAttribute('data-sid'), 10)});
        } else if (action === 'restore-sub') {
            act('restore', {submissionid: parseInt(btn.getAttribute('data-sid'), 10)});
        } else if (action === 'dq-user') {
            act('dq', {userid: parseInt(btn.getAttribute('data-uid'), 10)});
        } else if (action === 'reinstate-user') {
            act('reinstate', {userid: parseInt(btn.getAttribute('data-uid'), 10)});
        } else if (action === 'undo') {
            act('undo', {modlogid: parseInt(btn.getAttribute('data-modlogid'), 10)});
            closeReview();
        }
    };

    const onChange = function(e) {
        if (e.target && e.target.matches('[data-region="status-filter"]')) {
            refresh();
        }
    };

    return {
        init: function(config) {
            cfg = config || {};
            strings = cfg.strings || {};
            document.addEventListener('click', onClick);
            document.addEventListener('change', onChange);
            refresh();
        }
    };
});
