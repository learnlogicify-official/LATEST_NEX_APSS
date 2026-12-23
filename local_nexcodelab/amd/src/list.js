/**
 * NexCodeLab problem list.
 *
 * @module     local_nexcodelab/list
 * @copyright  2026 Nex Academy
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
define(['jquery', 'core/ajax', 'core/notification'], function($, Ajax, Notification) {

    const PERPAGE = 20;

    const esc = (s) => String(s == null ? '' : s)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');

    const statusMeta = {
        completed: {label: 'Completed', action: 'Solve Again', btn: 'ncl-action--done'},
        inprogress: {label: 'In Progress', action: 'Continue', btn: 'ncl-action--progress'},
        notstarted: {label: 'Not Started', action: 'Solve', btn: 'ncl-action--solve'}
    };

    let state = {page: 0};

    const diffLabel = (d) => {
        const map = {easy: 'Easy', medium: 'Medium', hard: 'Hard', veryhard: 'Very Hard'};
        return map[d] || d;
    };

    const RING_C = 2 * Math.PI * 42;

    const setHeaderRing = (root, key, value, pct) => {
        root.find('[data-header-stat="' + key + '"]').text(String(value));
        const dial = root.find('[data-region="ring-' + key + '"]');
        if (!dial.length) {
            return;
        }
        const p = Math.max(0, Math.min(100, Number(pct) || 0));
        dial.attr('data-pct', String(p));
        const len = (p / 100) * RING_C;
        dial.find('.ncl-wring__prog').css('stroke-dasharray', len.toFixed(2) + ' ' + RING_C.toFixed(2));
    };

    const renderHeader = (root, st, counts) => {
        const total = (counts && counts.all != null) ? counts.all : (st.total || 0);
        const solved = st.solved || 0;
        const streak = Number(st.streak || 0);
        const longest = Number(st.longest || 0);
        const xp = Number(st.xp || 0);
        const rankNum = st.rank && st.xp > 0 ? Number(st.rank) : 0;
        const rank = rankNum > 0 ? String(rankNum) : 'N/A';

        const solvedPct = total > 0 ? Math.round((solved / total) * 100) : 0;
        const streakDen = Math.max(longest, streak, 7);
        const xpCap = Math.max(4000, Math.round(xp * 0.9) || 1);
        const rankPct = rankNum > 0 ? Math.min(100, Math.max(8, 100 - ((rankNum - 1) * 4))) : 0;

        setHeaderRing(root, 'solved', solved, solvedPct);
        setHeaderRing(root, 'streak', streak, Math.round((streak / streakDen) * 100));
        setHeaderRing(root, 'xp', xp, Math.round((xp / xpCap) * 100));
        setHeaderRing(root, 'rank', rank, rankPct);
    };

    const renderTags = (root, tags, selectedId) => {
        const popular = (tags || []).slice(0, 8);
        const rest = (tags || []).slice(8);
        const chip = (t, active) =>
            '<button type="button" class="ncl-tagchip' + (active ? ' is-active' : '') +
            '" data-tagid="' + esc(t.id) + '">' + esc(t.name) +
            ' <span class="ncl-tagchip__n">(' + esc(t.count || 0) + ')</span></button>';

        root.find('[data-region="popular-tags"]').html(
            popular.map((t) => chip(t, String(t.id) === String(selectedId))).join('')
        );
        root.find('[data-region="tag-cloud"]').html(
            rest.map((t) => chip(t, String(t.id) === String(selectedId))).join('') ||
            '<span class="ncl-muted">No more tags</span>'
        );
    };

    const renderCards = (root, problems) => {
        if (!problems || !problems.length) {
            root.find('[data-region="grid"]').html(
                '<p class="ncl-empty">No problems match your filters.</p>'
            );
            return;
        }
        const html = problems.map((p) => {
            const meta = statusMeta[p.userstatus] || statusMeta.notstarted;
            const tags = (p.tags || []).slice(0, 4).map((t) =>
                '<span class="ncl-ptag">' + esc(t.name) + '</span>'
            ).join('');
            return '<article class="ncl-pcard ncl-pcard--' + esc(p.userstatus) + '">' +
                '<div class="ncl-pcard__left">' +
                    '<div class="ncl-pcard__num">' + esc(p.number || p.id) + '</div>' +
                    '<div class="ncl-diffbadge ncl-diffbadge--' + esc(p.difficulty) + '">' +
                        esc(diffLabel(p.difficulty)) + '</div>' +
                    (p.track ? '<div class="ncl-trackbadge">' + esc(p.track) + '</div>' : '') +
                '</div>' +
                '<div class="ncl-pcard__body">' +
                    '<div class="ncl-pcard__topline">' +
                        '<h3 class="ncl-pcard__title"><a href="' + esc(p.url) + '">' + esc(p.name) + '</a></h3>' +
                        '<span class="ncl-statuspill ncl-statuspill--' + esc(p.userstatus) + '">' +
                            esc(meta.label) + '</span>' +
                    '</div>' +
                    '<div class="ncl-pcard__tags">' + tags + '</div>' +
                    '<div class="ncl-pcard__meta">' +
                        '<span><span class="ncl-ico ncl-ico--users" aria-hidden="true"></span> ' +
                            esc(p.solvers || 0) + '</span>' +
                        '<span><span class="ncl-ico ncl-ico--pct" aria-hidden="true"></span> ' +
                            esc(p.acceptance || 0) + '%</span>' +
                        '<span><span class="ncl-ico ncl-ico--clock" aria-hidden="true"></span> ' +
                            esc(p.estimateminutes || 15) + ' min</span>' +
                        '<a class="ncl-action ' + meta.btn + '" href="' + esc(p.url) + '">' +
                            esc(meta.action) + '</a>' +
                    '</div>' +
                '</div>' +
                '</article>';
        }).join('');
        root.find('[data-region="grid"]').html(html);
    };

    const pageWindow = (current, pages) => {
        if (pages <= 7) {
            return Array.from({length: pages}, (_, i) => i);
        }
        const set = new Set([0, pages - 1, current]);
        for (let i = current - 1; i <= current + 1; i++) {
            if (i >= 0 && i < pages) {
                set.add(i);
            }
        }
        return Array.from(set).sort((a, b) => a - b);
    };

    const renderPager = (root, total, page, perpage) => {
        const pager = root.find('[data-region="pager"]');
        const pages = Math.max(1, Math.ceil((total || 0) / perpage));
        if (!total || pages <= 1) {
            pager.attr('hidden', true).empty();
            return;
        }
        const from = page * perpage + 1;
        const to = Math.min(total, (page + 1) * perpage);
        const nums = pageWindow(page, pages);
        let controls = '<button type="button" class="ncl-pager__btn" data-page="' +
            (page - 1) + '" ' + (page <= 0 ? 'disabled' : '') + '>Prev</button>';
        let prev = null;
        nums.forEach((n) => {
            if (prev !== null && n > prev + 1) {
                controls += '<span class="ncl-pager__ellipsis" aria-hidden="true">…</span>';
            }
            controls += '<button type="button" class="ncl-pager__btn' +
                (n === page ? ' is-active' : '') + '" data-page="' + n + '"' +
                (n === page ? ' aria-current="page"' : '') + '>' + (n + 1) + '</button>';
            prev = n;
        });
        controls += '<button type="button" class="ncl-pager__btn" data-page="' +
            (page + 1) + '" ' + (page >= pages - 1 ? 'disabled' : '') + '>Next</button>';

        pager.removeAttr('hidden').html(
            '<div class="ncl-pager__meta">Showing ' + from + '–' + to + ' of ' + total + '</div>' +
            '<div class="ncl-pager__controls">' + controls + '</div>'
        );
    };

    const load = (root) => {
        const search = root.find('[data-filter="search"]').val() || '';
        const difficulty = root.find('[data-filter="difficulty"]').val() || '';
        const track = root.find('[data-filter="track"]').val() || '';
        const userstatus = root.find('[data-filter="userstatus"]').val() || 'all';
        const tagid = parseInt(root.find('[data-filter="tagid"]').val() || '0', 10) || 0;

        Ajax.call([{
            methodname: 'local_nexcodelab_get_problems',
            args: {
                search: search,
                difficulty: difficulty,
                track: track,
                userstatus: userstatus,
                tagid: tagid,
                page: state.page,
                perpage: PERPAGE
            }
        }])[0].then((data) => {
            const total = data.total || 0;
            const pages = Math.max(1, Math.ceil(total / PERPAGE));
            if (state.page > pages - 1) {
                state.page = Math.max(0, pages - 1);
                if (total > 0) {
                    load(root);
                    return null;
                }
            }
            renderHeader(root, data.stats || {}, data.counts || {});
            const c = data.counts || {};
            root.find('[data-count="all"]').text('(' + (c.all || 0) + ')');
            root.find('[data-count="completed"]').text('(' + (c.completed || 0) + ')');
            root.find('[data-count="inprogress"]').text('(' + (c.inprogress || 0) + ')');
            root.find('[data-count="notstarted"]').text('(' + (c.notstarted || 0) + ')');
            root.find('[data-region="found-count"]').text(
                (data.total || 0) + ' Problems Found'
            );
            renderTags(root, data.tags || [], tagid);
            renderCards(root, data.problems || []);
            renderPager(root, total, state.page, PERPAGE);
            return null;
        }).catch(Notification.exception);
    };

    const resetAndLoad = (root) => {
        state.page = 0;
        load(root);
    };

    const init = function() {
        const root = $('[data-region="ncl-list"]');
        if (!root.length) {
            return;
        }

        let timer = null;
        const schedule = () => {
            clearTimeout(timer);
            timer = setTimeout(() => resetAndLoad(root), 180);
        };

        root.on('input', '[data-filter="search"]', schedule);

        root.on('click', '[data-diff]', function(e) {
            e.preventDefault();
            const diff = $(this).attr('data-diff') || '';
            root.find('[data-region="diff-pills"] [data-diff]').removeClass('is-active');
            $(this).addClass('is-active');
            root.find('[data-filter="difficulty"]').val(diff);
            resetAndLoad(root);
        });

        root.on('click', '[data-track]', function(e) {
            e.preventDefault();
            const track = $(this).attr('data-track') || '';
            root.find('[data-region="track-pills"] [data-track]').removeClass('is-active');
            $(this).addClass('is-active');
            root.find('[data-filter="track"]').val(track);
            resetAndLoad(root);
        });

        root.on('click', '[data-status]', function(e) {
            e.preventDefault();
            const status = $(this).attr('data-status') || 'all';
            root.find('[data-status]').removeClass('is-active');
            $(this).addClass('is-active');
            root.find('[data-filter="userstatus"]').val(status);
            resetAndLoad(root);
        });

        root.on('click', '[data-tagid]', function(e) {
            e.preventDefault();
            const id = $(this).attr('data-tagid');
            const cur = root.find('[data-filter="tagid"]').val();
            const next = String(cur) === String(id) ? '0' : id;
            root.find('[data-filter="tagid"]').val(next);
            resetAndLoad(root);
        });

        root.on('click', '[data-action="toggle-tags"]', function(e) {
            e.preventDefault();
            const cloud = root.find('[data-region="tag-cloud"]');
            const open = cloud.attr('hidden') !== undefined;
            if (open) {
                cloud.removeAttr('hidden');
                $(this).text('Hide Tags');
            } else {
                cloud.attr('hidden', true);
                $(this).text('Show All Tags');
            }
        });

        root.on('click', '[data-region="pager"] [data-page]', function(e) {
            e.preventDefault();
            if ($(this).is(':disabled') || $(this).hasClass('is-active')) {
                return;
            }
            const next = parseInt($(this).attr('data-page'), 10);
            if (isNaN(next) || next < 0) {
                return;
            }
            state.page = next;
            load(root);
            const anchor = root.find('[data-region="grid"]')[0];
            if (anchor && anchor.scrollIntoView) {
                anchor.scrollIntoView({behavior: 'smooth', block: 'start'});
            }
        });

        $(document).on('keydown.nclsearch', function(e) {
            if ((e.metaKey || e.ctrlKey) && (e.key === 'k' || e.key === 'K')) {
                const input = root.find('[data-filter="search"]');
                if (input.length) {
                    e.preventDefault();
                    input.trigger('focus');
                }
            }
        });

        load(root);
    };

    return {init};
});
