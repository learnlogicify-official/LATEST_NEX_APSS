/**
 * NexPractice problem list.
 *
 * @module     local_learnlogic/list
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
        completed: {label: 'Completed', action: 'Solve Again', btn: 'll-action--done'},
        inprogress: {label: 'In Progress', action: 'Continue', btn: 'll-action--progress'},
        battled: {label: 'Battled', action: 'Solve', btn: 'll-action--battle'},
        notstarted: {label: 'Not Started', action: 'Solve', btn: 'll-action--solve'}
    };

    const statusMetaFor = function(root, status) {
        const base = statusMeta[status] || statusMeta.notstarted;
        if (status === 'battled') {
            return {
                label: root.attr('data-label-battled') || base.label,
                action: root.attr('data-label-battled-action') || base.action,
                btn: base.btn,
            };
        }
        return base;
    };

    let state = {page: 0, sort: 'newest'};
    const selectedTagIds = new Set();
    const selectedCompanyIds = new Set();
    const sortLabels = {
        newest: 'Newest',
        oldest: 'Oldest',
        name_asc: 'Name A–Z',
        name_desc: 'Name Z–A',
        difficulty: 'Difficulty',
        solvers: 'Most solved',
        acceptance: 'Highest acceptance'
    };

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
        dial.find('.ll-wring__prog').css('stroke-dasharray', len.toFixed(2) + ' ' + RING_C.toFixed(2));
    };

    const renderHeader = (root, st, counts) => {
        const total = (counts && counts.all != null) ? counts.all : (st.total || 0);
        const solved = st.solved || 0;
        const streak = Number(st.streak || 0);
        const longest = Number(st.longest || 0);
        const xp = Number(st.xp || 0);
        const rankedTotal = Number(st.rankedtotal || 0);
        const rankNum = st.rank && st.xp > 0 ? Number(st.rank) : 0;
        const rank = (rankNum > 0 && rankedTotal > 0)
            ? (rankNum + ' / ' + rankedTotal)
            : 'N/A';

        const solvedPct = total > 0 ? Math.round((solved / total) * 100) : 0;
        const streakDen = Math.max(longest, streak, 7);
        const xpCap = Math.max(4000, Math.round(xp * 0.9) || 1);
        const rankPct = (rankNum > 0 && rankedTotal > 0)
            ? Math.round((1 - ((rankNum - 1) / Math.max(1, rankedTotal))) * 100)
            : 0;

        setHeaderRing(root, 'solved', solved, solvedPct);
        setHeaderRing(root, 'streak', streak, Math.round((streak / streakDen) * 100));
        setHeaderRing(root, 'xp', xp, Math.round((xp / xpCap) * 100));
        setHeaderRing(root, 'rank', rank, rankPct);
    };

    const renderTags = (root, tags, selectedIds) => {
        const popular = (tags || []).slice(0, 8);
        const rest = (tags || []).slice(8);
        const isActive = (id) => selectedIds.has(String(id));
        const chip = (t) =>
            '<button type="button" class="ll-tagchip' + (isActive(t.id) ? ' is-active' : '') +
            '" data-tagid="' + esc(t.id) + '">' + esc(t.name) +
            ' <span class="ll-tagchip__n">(' + esc(t.count || 0) + ')</span></button>';

        root.find('[data-region="popular-tags"]').html(
            popular.map((t) => chip(t)).join('')
        );
        root.find('[data-region="tag-cloud"]').html(
            rest.map((t) => chip(t)).join('') ||
            '<span class="ll-muted">No more tags</span>'
        );
        root.find('[data-action="clear-tag-filters"]').prop('hidden', selectedIds.size === 0);
    };

    const renderCompanies = (root, companies, selectedIds) => {
        const list = companies || [];
        const host = root.find('[data-region="popular-companies"]');
        if (!host.length) {
            return;
        }
        if (!list.length) {
            root.find('.ll-populartags--companies, [data-region="company-cloud"]').attr('hidden', true);
            return;
        }
        root.find('.ll-populartags--companies').removeAttr('hidden');
        const popular = list.slice(0, 8);
        const rest = list.slice(8);
        const isActive = (id) => selectedIds.has(String(id));
        const chip = (t) =>
            '<button type="button" class="ll-tagchip ll-tagchip--company' +
            (isActive(t.id) ? ' is-active' : '') +
            '" data-companyid="' + esc(t.id) + '">' + esc(t.name) +
            ' <span class="ll-tagchip__n">(' + esc(t.count || 0) + ')</span></button>';

        host.html(popular.map((t) => chip(t)).join(''));
        root.find('[data-region="company-cloud"]').html(
            rest.map((t) => chip(t)).join('') ||
            '<span class="ll-muted">No more companies</span>'
        );
        root.find('[data-action="clear-company-filters"]').prop('hidden', selectedIds.size === 0);
    };

    const renderCards = (root, problems) => {
        if (!problems || !problems.length) {
            root.find('[data-region="grid"]').html(
                '<p class="ll-empty">No problems match your filters.</p>'
            );
            return;
        }
        const html = problems.map((p) => {
            const meta = statusMetaFor(root, p.userstatus);
            const tags = (p.tags || []).slice(0, 3).map((t) =>
                '<span class="ll-ptag">' + esc(t.name) + '</span>'
            ).join('');
            const companies = (p.companies || []).slice(0, 2).map((t) =>
                '<span class="ll-ptag ll-ptag--company">' + esc(t.name) + '</span>'
            ).join('');
            const battledBadge = (p.battled && p.userstatus === 'completed')
                ? '<span class="ll-battlebadge" title="' + esc(root.attr('data-label-battled') || 'Battled') +
                    '">' + esc(root.attr('data-label-battled') || 'Battled') + '</span>'
                : '';
            const showStatus = p.userstatus && p.userstatus !== 'notstarted';
            return '<article class="ll-pcard ll-pcard--' + esc(p.userstatus) + '">' +
                '<div class="ll-pcard__main">' +
                    '<a class="ll-pcard__identity" href="' + esc(p.url) + '">' +
                        '<span class="ll-pcard__num">' + esc(p.number || p.id) + '</span>' +
                        '<span class="ll-pcard__title">' + esc(p.name) + battledBadge + '</span>' +
                    '</a>' +
                    '<a class="ll-action ' + meta.btn + '" href="' + esc(p.url) + '">' +
                        esc(meta.action) + '</a>' +
                '</div>' +
                ((tags || companies || showStatus)
                    ? '<div class="ll-pcard__tags">' +
                        (showStatus
                            ? '<span class="ll-statuspill ll-statuspill--' + esc(p.userstatus) + '">' +
                                esc(meta.label) + '</span>'
                            : '') +
                        tags + companies +
                      '</div>'
                    : '') +
                '<div class="ll-pcard__aside">' +
                    '<div class="ll-pcard__meta">' +
                        '<span title="Solvers"><span class="ll-ico ll-ico--users" aria-hidden="true"></span> ' +
                            esc(p.solvers || 0) + '</span>' +
                        '<span title="Acceptance"><span class="ll-ico ll-ico--pct" aria-hidden="true"></span> ' +
                            esc(p.acceptance || 0) + '%</span>' +
                        '<span class="ll-diffbadge ll-diffbadge--' + esc(p.difficulty) + '">' +
                            esc(diffLabel(p.difficulty)) + '</span>' +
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
        let controls = '<button type="button" class="ll-pager__btn" data-page="' +
            (page - 1) + '" ' + (page <= 0 ? 'disabled' : '') + '>Prev</button>';
        let prev = null;
        nums.forEach((n) => {
            if (prev !== null && n > prev + 1) {
                controls += '<span class="ll-pager__ellipsis" aria-hidden="true">…</span>';
            }
            controls += '<button type="button" class="ll-pager__btn' +
                (n === page ? ' is-active' : '') + '" data-page="' + n + '"' +
                (n === page ? ' aria-current="page"' : '') + '>' + (n + 1) + '</button>';
            prev = n;
        });
        controls += '<button type="button" class="ll-pager__btn" data-page="' +
            (page + 1) + '" ' + (page >= pages - 1 ? 'disabled' : '') + '>Next</button>';

        pager.removeAttr('hidden').html(
            '<div class="ll-pager__meta">Showing ' + from + '–' + to + ' of ' + total + '</div>' +
            '<div class="ll-pager__controls">' + controls + '</div>'
        );
    };

    const load = (root) => {
        const search = root.find('[data-filter="search"]').val() || '';
        const difficulty = root.find('[data-filter="difficulty"]').val() || '';
        const userstatus = root.find('[data-filter="userstatus"]').val() || 'all';
        const sort = root.find('[data-filter="sort"]').val() || state.sort || 'newest';
        const tagids = [...selectedTagIds].map((id) => parseInt(id, 10)).filter((id) => id > 0);
        const companyids = [...selectedCompanyIds].map((id) => parseInt(id, 10)).filter((id) => id > 0);
        state.sort = sort;

        Ajax.call([{
            methodname: 'local_learnlogic_get_problems',
            args: {
                search: search,
                difficulty: difficulty,
                userstatus: userstatus,
                tagid: 0,
                tagids: tagids,
                companyids: companyids,
                page: state.page,
                perpage: PERPAGE,
                sort: sort,
                maxtime: 0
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
            root.find('[data-count="battled"]').text('(' + (c.battled || 0) + ')');
            root.find('[data-count="notstarted"]').text('(' + (c.notstarted || 0) + ')');
            root.find('[data-region="found-count"]').text(
                (data.total || 0) + ' Problems Found'
            );
            renderTags(root, data.tags || [], selectedTagIds);
            renderCompanies(root, data.companies || [], selectedCompanyIds);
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
        const root = $('[data-region="ll-list"]');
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
            root.find('[data-diff]').removeClass('is-active');
            $(this).addClass('is-active');
            root.find('[data-filter="difficulty"]').val(diff);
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
            const id = String($(this).attr('data-tagid') || '');
            if (!id) {
                return;
            }
            if (selectedTagIds.has(id)) {
                selectedTagIds.delete(id);
            } else {
                selectedTagIds.add(id);
            }
            resetAndLoad(root);
        });

        root.on('click', '[data-companyid]', function(e) {
            e.preventDefault();
            const id = String($(this).attr('data-companyid') || '');
            if (!id) {
                return;
            }
            if (selectedCompanyIds.has(id)) {
                selectedCompanyIds.delete(id);
            } else {
                selectedCompanyIds.add(id);
            }
            resetAndLoad(root);
        });

        root.on('click', '[data-action="clear-tag-filters"]', function(e) {
            e.preventDefault();
            selectedTagIds.clear();
            resetAndLoad(root);
        });

        root.on('click', '[data-action="clear-company-filters"]', function(e) {
            e.preventDefault();
            selectedCompanyIds.clear();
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

        root.on('click', '[data-action="toggle-companies"]', function(e) {
            e.preventDefault();
            const cloud = root.find('[data-region="company-cloud"]');
            const open = cloud.attr('hidden') !== undefined;
            if (open) {
                cloud.removeAttr('hidden');
                $(this).text('Hide Companies');
            } else {
                cloud.attr('hidden', true);
                $(this).text('Show All Companies');
            }
        });

        const closeSort = () => {
            root.find('[data-region="sort-panel"]').attr('hidden', true);
            root.find('[data-action="toggle-sort"]').attr('aria-expanded', 'false');
        };

        root.on('click', '[data-action="toggle-sort"]', function(e) {
            e.preventDefault();
            e.stopPropagation();
            const panel = root.find('[data-region="sort-panel"]');
            const open = panel.attr('hidden') !== undefined;
            if (open) {
                panel.removeAttr('hidden');
                $(this).attr('aria-expanded', 'true');
            } else {
                closeSort();
            }
        });

        root.on('click', '[data-sort]', function(e) {
            e.preventDefault();
            const sort = $(this).attr('data-sort') || 'newest';
            root.find('[data-sort]').removeClass('is-active');
            $(this).addClass('is-active');
            root.find('[data-filter="sort"]').val(sort);
            root.find('[data-region="sort-label"]').text(sortLabels[sort] || sort);
            closeSort();
            resetAndLoad(root);
        });

        $(document).on('click.llsort', function(e) {
            if (!$(e.target).closest('[data-region="sort-menu"]').length) {
                closeSort();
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

        $(document).on('keydown.llsearch', function(e) {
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
