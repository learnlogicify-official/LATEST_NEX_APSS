/**
 * NexContest lobby — NexPractice-styled status tabs + problem cards.
 *
 * @module local_nexcontest/lobby
 */
define(['core/ajax', 'core/notification'], function(Ajax, Notification) {
    let cfg = {};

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

    const formatDuration = function(secs) {
        const s = Math.max(0, secs | 0);
        const h = Math.floor(s / 3600);
        const m = Math.floor((s % 3600) / 60);
        if (h > 0) {
            return h + 'h ' + m + 'm';
        }
        return m + 'm';
    };

    const phaseLabel = function(phase, s) {
        if (phase === 'live') {
            return s.live || 'Live';
        }
        if (phase === 'upcoming') {
            return s.upcoming || 'Upcoming';
        }
        if (phase === 'past') {
            return s.past || 'Past';
        }
        return phase || '';
    };

    const primaryAction = function(c, s) {
        if (c.canenter || (c.registered && c.phase === 'live')) {
            return '<a class="ll-action ll-action--solve" href="' + esc(c.url) + '">' +
                esc(s.enter || 'Enter') + '</a>';
        }
        if (c.canregister) {
            return '<button type="button" class="ll-action ll-action--solve" data-action="register" data-id="' +
                c.id + '">' + esc(s.register || 'Register') + '</button>';
        }
        if (c.registered && c.phase === 'upcoming') {
            return '<span class="ll-action ll-action--done">' +
                esc(s.waitingstart || 'Starts soon') + '</span>';
        }
        if (c.phase === 'past') {
            return '<a class="ll-action ll-action--done" href="' + esc(c.standingsurl) + '">' +
                esc(s.viewstandings || 'Leaderboard') + '</a>';
        }
        if (c.registered) {
            return '<a class="ll-action ll-action--done" href="' + esc(c.url) + '">' +
                esc(s.opencontest || 'Open') + '</a>';
        }
        return '<a class="ll-action ll-action--solve" href="' + esc(c.standingsurl) + '">' +
            esc(s.viewstandings || 'Leaderboard') + '</a>';
    };

    const setFoundCount = function(n) {
        const el = document.querySelector('[data-region="found-count"]');
        if (!el) {
            return;
        }
        const s = cfg.strings || {};
        const label = s.contestsfound || '{$a} contests';
        el.textContent = label.replace('{$a}', String(n));
    };

    const render = function(items) {
        const root = document.querySelector('[data-region="contest-list"]');
        if (!root) {
            return;
        }
        const s = cfg.strings || {};
        setFoundCount(items.length);
        if (!items.length) {
            root.innerHTML = '<p class="ll-empty">' + esc(s.nocontests || 'No contests') + '</p>';
            return;
        }
        root.innerHTML = items.map(function(c, idx) {
            const phase = String(c.phase || 'upcoming');
            const tags = [];
            tags.push('<span class="ll-statuspill ll-statuspill--' + esc(phase) + '">' +
                esc(phaseLabel(phase, s)) + '</span>');
            if (c.formatlabel) {
                tags.push('<span class="ll-ptag">' + esc(c.formatlabel) + '</span>');
            }
            if (c.registered) {
                tags.push('<span class="ll-statuspill ll-statuspill--completed">' +
                    esc(s.registered || 'Registered') + '</span>');
            }
            const summary = c.summary
                ? '<p class="nxc-pcard__summary">' + esc(c.summary) + '</p>'
                : '';

            return '<article class="ll-pcard ll-pcard--' + esc(phase) + '">' +
                '<div class="ll-pcard__main">' +
                    '<a class="ll-pcard__identity" href="' + esc(c.url) + '">' +
                        '<span class="ll-pcard__num">' + esc(idx + 1) + '</span>' +
                        '<span class="ll-pcard__title">' + esc(c.name) + '</span>' +
                    '</a>' +
                    primaryAction(c, s) +
                '</div>' +
                '<div class="ll-pcard__tags">' + tags.join('') + '</div>' +
                summary +
                '<div class="ll-pcard__aside">' +
                    '<div class="ll-pcard__meta">' +
                        '<span>' + esc(c.problemcount) + ' ' + esc(s.problems || 'Problems') + '</span>' +
                        '<span>' + esc(c.stagecount) + ' ' + esc(s.stages || 'Stages') + '</span>' +
                        '<span>' + esc(c.registrations) + ' ' + esc(s.registrations || 'Regs') + '</span>' +
                        '<span>' + esc(formatDuration(c.duration)) + '</span>' +
                    '</div>' +
                    '<a class="nxc-pcard__lb" href="' + esc(c.standingsurl) + '">' +
                        esc(s.viewstandings || 'Leaderboard') + '</a>' +
                '</div>' +
                '</article>';
        }).join('');
    };

    const load = function(tab) {
        const root = document.querySelector('[data-region="contest-list"]');
        const s = cfg.strings || {};
        if (root) {
            root.innerHTML = '<p class="ll-empty">' + esc(s.loading || 'Loading…') + '</p>';
        }
        setFoundCount(0);
        call('local_nexcontest_list_contests', {tab: tab || 'all'}).then(function(res) {
            let items = [];
            try {
                items = JSON.parse(res.itemsJson || '[]');
            } catch (e) {
                items = [];
            }
            render(items);
        }).catch(Notification.exception);
    };

    const bind = function() {
        const tabs = document.querySelector('[data-region="lobby-tabs"]');
        if (tabs) {
            tabs.addEventListener('click', function(ev) {
                const btn = ev.target.closest('[data-tab]');
                if (!btn || !tabs.contains(btn)) {
                    return;
                }
                tabs.querySelectorAll('[data-tab]').forEach(function(b) {
                    b.classList.remove('is-active');
                    b.setAttribute('aria-selected', 'false');
                });
                btn.classList.add('is-active');
                btn.setAttribute('aria-selected', 'true');
                load(btn.getAttribute('data-tab') || 'all');
            });
        }

        const list = document.querySelector('[data-region="contest-list"]');
        if (list) {
            list.addEventListener('click', function(ev) {
                const btn = ev.target.closest('[data-action="register"]');
                if (!btn) {
                    return;
                }
                const id = parseInt(btn.getAttribute('data-id'), 10) || 0;
                if (!id) {
                    return;
                }
                btn.disabled = true;
                call('local_nexcontest_register', {contestid: id}).then(function() {
                    const active = document.querySelector('[data-region="lobby-tabs"] .is-active');
                    load(active ? active.getAttribute('data-tab') : 'live');
                }).catch(function(err) {
                    btn.disabled = false;
                    Notification.exception(err);
                });
            });
        }
    };

    return {
        init: function(config) {
            cfg = config || {};
            bind();
            load('live');
        }
    };
});
