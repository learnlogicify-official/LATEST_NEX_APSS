/**
 * NexContest arena chrome — hub problem list, then Practice IDE per problem.
 *
 * @module local_nexcontest/contest
 */
define(['core/ajax', 'core/notification', 'local_learnlogic/problem'], function(Ajax, Notification, Problem) {
    const NAV_KEY = 'nexcontest.nav.v1';
    let cfg = {};
    let state = {
        contest: null,
        ideReady: false,
        chromeMounted: false,
        navMounted: false,
        railToggleMounted: false,
        navOpen: false,
        shieldArmed: false,
        currentProblemId: 0,
        page: 0,
        perpage: 20,
        total: 0,
        lockedStage: false,
        activeStageId: 0,
        timeleft: 0,
        lastClockText: '',
        problems: [],
        expandedStages: {},
        hubMode: true,
        clipboardLockOn: false,
        clipboardLockBound: false,
        clipboardToastTimer: null
    };

    const readNavOpen = function(hubDefault) {
        try {
            const raw = window.localStorage.getItem(NAV_KEY);
            if (raw === '1') {
                return true;
            }
            if (raw === '0') {
                return false;
            }
        } catch (e) { /* ignore */ }
        return !!hubDefault;
    };

    const writeNavOpen = function(open) {
        try {
            window.localStorage.setItem(NAV_KEY, open ? '1' : '0');
        } catch (e) { /* ignore */ }
    };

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

    const formatTime = function(secs) {
        secs = Math.max(0, secs | 0);
        const h = Math.floor(secs / 3600);
        const m = Math.floor((secs % 3600) / 60);
        const s = secs % 60;
        const pad = function(n) {
            return n < 10 ? '0' + n : String(n);
        };
        return (h > 0 ? h + ':' : '') + pad(m) + ':' + pad(s);
    };

    const toastClipboard = function() {
        const msg = (cfg.strings || {}).clipboardlocked || 'Copy and paste are disabled for this contest.';
        let el = document.querySelector('.nxc-clipboard-toast');
        if (!el) {
            el = document.createElement('div');
            el.className = 'nxc-clipboard-toast';
            el.setAttribute('role', 'status');
            document.body.appendChild(el);
        }
        el.textContent = msg;
        el.classList.add('is-on');
        window.clearTimeout(state.clipboardToastTimer);
        state.clipboardToastTimer = window.setTimeout(function() {
            el.classList.remove('is-on');
        }, 1600);
    };

    const isClipboardShortcut = function(e) {
        const key = (e.key || '').toLowerCase();
        const code = e.code || '';
        const mod = e.ctrlKey || e.metaKey;
        if (mod && (key === 'c' || key === 'v' || key === 'x' || key === 'insert'
                || code === 'KeyC' || code === 'KeyV' || code === 'KeyX' || code === 'Insert')) {
            return true;
        }
        // Shift+Insert paste, Ctrl+Insert copy.
        if (key === 'insert' || code === 'Insert') {
            if (e.shiftKey || e.ctrlKey || e.metaKey) {
                return true;
            }
        }
        return false;
    };

    const blockEvent = function(e) {
        e.preventDefault();
        e.stopPropagation();
        if (typeof e.stopImmediatePropagation === 'function') {
            e.stopImmediatePropagation();
        }
        toastClipboard();
        return false;
    };

    const installClipboardLock = function() {
        if (state.clipboardLockBound) {
            return;
        }
        state.clipboardLockBound = true;
        const opts = {capture: true, passive: false};

        const onClip = function(e) {
            if (!state.clipboardLockOn) {
                return;
            }
            blockEvent(e);
            try {
                if (e.clipboardData && typeof e.clipboardData.clearData === 'function') {
                    e.clipboardData.clearData();
                }
            } catch (err) { /* ignore */ }
        };
        document.addEventListener('copy', onClip, opts);
        document.addEventListener('cut', onClip, opts);
        document.addEventListener('paste', onClip, opts);
        document.addEventListener('beforeinput', function(e) {
            if (!state.clipboardLockOn) {
                return;
            }
            const t = e.inputType || '';
            if (t === 'insertFromPaste' || t === 'insertFromDrop'
                    || t === 'insertFromYank' || t === 'insertFromPasteAsQuotation'
                    || t === 'insertReplacementText') {
                blockEvent(e);
            }
        }, opts);
        document.addEventListener('contextmenu', function(e) {
            if (!state.clipboardLockOn) {
                return;
            }
            blockEvent(e);
        }, opts);
        document.addEventListener('dragstart', function(e) {
            if (!state.clipboardLockOn) {
                return;
            }
            blockEvent(e);
        }, opts);
        document.addEventListener('drop', function(e) {
            if (!state.clipboardLockOn) {
                return;
            }
            blockEvent(e);
        }, opts);
        document.addEventListener('dragover', function(e) {
            if (!state.clipboardLockOn) {
                return;
            }
            e.preventDefault();
        }, opts);
        document.addEventListener('keydown', function(e) {
            if (!state.clipboardLockOn) {
                return;
            }
            if (isClipboardShortcut(e)) {
                blockEvent(e);
            }
            // PrintScreen cannot be blocked; soft-notify only.
            if (e.key === 'PrintScreen' || e.code === 'PrintScreen') {
                toastClipboard();
            }
        }, opts);
        document.addEventListener('click', function(e) {
            if (!state.clipboardLockOn) {
                return;
            }
            const copyBtn = e.target && e.target.closest
                ? e.target.closest('[data-copy], .ll-np__copy')
                : null;
            if (copyBtn) {
                blockEvent(e);
            }
        }, opts);

        // Deter page scripts / extensions that call the async Clipboard API.
        try {
            if (navigator.clipboard) {
                const locked = function() {
                    if (!state.clipboardLockOn) {
                        return null;
                    }
                    toastClipboard();
                    return Promise.reject(new Error('clipboard locked'));
                };
                const writeText = navigator.clipboard.writeText
                    ? navigator.clipboard.writeText.bind(navigator.clipboard) : null;
                const readText = navigator.clipboard.readText
                    ? navigator.clipboard.readText.bind(navigator.clipboard) : null;
                if (writeText) {
                    navigator.clipboard.writeText = function(text) {
                        const blocked = locked();
                        return blocked || writeText(text);
                    };
                }
                if (readText) {
                    navigator.clipboard.readText = function() {
                        const blocked = locked();
                        return blocked || readText();
                    };
                }
            }
        } catch (err) { /* ignore */ }
    };

    const applyClipboardLock = function(contest) {
        const want = !!(contest && contest.blockclipboard)
            && !(contest && contest.ismanager)
            && !cfg.canManage;
        state.clipboardLockOn = want;
        document.body.classList.toggle('nxc-clipboard-lock', want);
        if (want) {
            installClipboardLock();
        }
        if (state.cfgContest) {
            state.cfgContest.blockClipboard = want;
        }
    };

    const showOverlay = function(root, msg, opts) {
        opts = opts || {};
        const overlay = root.querySelector('[data-region="overlay"]');
        const msgEl = root.querySelector('[data-region="overlay-msg"]');
        const regBtn = root.querySelector('[data-action="register"]');
        if (msgEl) {
            msgEl.textContent = msg || '';
        }
        if (regBtn) {
            regBtn.hidden = !!opts.hideRegister;
        }
        if (overlay) {
            overlay.hidden = false;
        }
    };

    const hideOverlay = function(root) {
        const overlay = root.querySelector('[data-region="overlay"]');
        const regBtn = root.querySelector('[data-action="register"]');
        if (overlay) {
            overlay.hidden = true;
        }
        if (regBtn) {
            regBtn.hidden = false;
        }
    };

    const problemUrl = function(problemId) {
        const base = (cfg.hubUrl || window.location.pathname).split('?')[0];
        return base + '?id=' + encodeURIComponent(cfg.contestId) +
            '&problemid=' + encodeURIComponent(problemId);
    };

    const updateChrome = function(root) {
        const c = state.contest || {};
        const ent = c.entrant || {};
        const clock = root.querySelector('[data-region="clock"]');
        const clockStat = root.querySelector('[data-region="clock-stat"]');
        const solved = root.querySelector('[data-region="solved"]');
        const score = root.querySelector('[data-region="score"]');
        const penalty = root.querySelector('[data-region="penalty"]');
        const rank = root.querySelector('[data-region="rank"]');
        const freeze = root.querySelector('[data-region="freeze"]');
        const title = root.querySelector('[data-region="contest-title"]');
        const hubTitle = root.querySelector('[data-region="hub-title"]');
        if (title && c.name) {
            title.textContent = c.name;
        }
        if (hubTitle && c.name) {
            hubTitle.textContent = c.name;
        }
        if (clock) {
            const next = formatTime(state.timeleft);
            if (next !== state.lastClockText) {
                clock.textContent = next;
                clock.classList.remove('is-ticking');
                // Force reflow so the tick animation restarts each second.
                void clock.offsetWidth;
                clock.classList.add('is-ticking');
                state.lastClockText = next;
            }
        }
        if (clockStat) {
            clockStat.classList.toggle('is-warn', state.timeleft > 0 && state.timeleft <= 300);
            clockStat.classList.toggle('is-critical', state.timeleft > 0 && state.timeleft <= 60);
            clockStat.classList.toggle('is-ended', state.timeleft <= 0);
        }
        if (solved) {
            solved.textContent = String(ent.solved || 0);
        }
        if (score) {
            score.textContent = String(ent.score || 0);
        }
        if (penalty) {
            penalty.textContent = String(ent.penalty || 0);
        }
        if (rank) {
            rank.textContent = ent.rank ? String(ent.rank) : '—';
        }
        if (freeze) {
            freeze.hidden = !c.frozen;
        }
        updateShield(root);
    };

    const updateShield = function(root) {
        const btn = root.querySelector('[data-action="toggle-shield"]');
        if (!btn) {
            return;
        }
        const s = cfg.strings || {};
        const c = state.contest || {};
        const ent = c.entrant || {};
        const available = !!ent.shieldavailable;
        btn.hidden = !c.shieldenabled;
        btn.setAttribute('title', s.shieldhint || '');
        if (!available) {
            btn.disabled = true;
            btn.classList.remove('is-armed');
            btn.textContent = s.shieldused || 'Shield used';
            state.shieldArmed = false;
            if (state.cfgContest) {
                state.cfgContest.shieldArmed = false;
            }
            return;
        }
        btn.disabled = false;
        btn.classList.toggle('is-armed', state.shieldArmed);
        btn.textContent = state.shieldArmed
            ? (s.shieldarmed || 'Shield armed')
            : (s.useshield || 'Arm shield');
        if (state.cfgContest) {
            state.cfgContest.shieldArmed = state.shieldArmed;
        }
    };

    const mountHubChrome = function(root) {
        const chrome = root.querySelector('[data-region="contest-chrome"]');
        const slot = root.querySelector('[data-region="hub-chrome-slot"]');
        if (chrome && slot && chrome.parentElement !== slot) {
            slot.appendChild(chrome);
        }
        if (chrome) {
            chrome.hidden = false;
            chrome.classList.add('is-mounted');
        }
        // Hub uses stage tabs in the main panel — keep the left stage rail hidden.
        const nav = root.querySelector('[data-region="contest-nav"]');
        if (nav) {
            nav.hidden = true;
            nav.classList.add('is-mounted');
        }
        state.navOpen = false;
        applyNavOpen(root);
    };

    const mountChrome = function(root, ide) {
        if (state.chromeMounted) {
            return;
        }
        const chrome = root.querySelector('[data-region="contest-chrome"]');
        const right = ide.querySelector('.ll-np__topbar-right');
        if (!chrome || !right) {
            return;
        }
        const anchor = right.querySelector('[data-action="focus-page"]') || right.firstChild;
        right.insertBefore(chrome, anchor);
        chrome.hidden = false;
        chrome.classList.add('is-mounted');
        state.chromeMounted = true;
    };

    const mountRailToggle = function(root, ide) {
        if (state.hubMode || state.railToggleMounted) {
            return;
        }
        const btn = root.querySelector('[data-region="contest-nav-rail-toggle"]');
        const rail = ide && ide.querySelector('[data-region="rail"]');
        if (!btn || !rail) {
            return;
        }
        rail.insertBefore(btn, rail.firstChild);
        btn.classList.add('is-mounted');
        state.railToggleMounted = true;
    };

    const mountNav = function(root, ide) {
        const nav = root.querySelector('[data-region="contest-nav"]')
            || (ide && ide.querySelector('[data-region="contest-nav"]'));
        const body = ide && ide.querySelector('.ll-np__body');
        if (!nav || !body) {
            return;
        }
        if (!state.navMounted) {
            body.insertBefore(nav, body.firstChild);
            nav.classList.add('is-mounted');
            state.navMounted = true;
        }
        mountRailToggle(root, ide);
        applyNavOpen(root, ide);
    };

    const applyNavOpen = function(root, ide) {
        ide = ide || root.querySelector('[data-region="ll-ide"]');
        const nav = root.querySelector('[data-region="contest-nav"]')
            || (ide && ide.querySelector('[data-region="contest-nav"]'));
        const hubBody = root.querySelector('[data-region="hub-body"]');
        const open = !!state.navOpen;
        if (nav) {
            nav.hidden = !open;
            nav.classList.toggle('is-collapsed', !open);
        }
        if (hubBody) {
            hubBody.classList.toggle('nxc-hub__body--nav-collapsed', !open);
            hubBody.classList.toggle('nxc-hub__body--nav-open', open);
        }
        if (ide) {
            ide.classList.toggle('ll-np--contest-nav', open);
            ide.classList.toggle('ll-np--contest-nav-collapsed', !open);
        }
        const s = cfg.strings || {};
        root.querySelectorAll('[data-action="toggle-contest-nav"]').forEach(function(btn) {
            btn.setAttribute('aria-pressed', open ? 'true' : 'false');
            btn.classList.toggle('is-active', open);
            const label = btn.querySelector('[data-region="nav-toggle-label"]');
            const region = btn.getAttribute('data-region') || '';
            if (region === 'contest-nav-rail-toggle') {
                if (label) {
                    label.textContent = s.stages || 'Stages';
                }
                btn.setAttribute('title', s.stages || 'Stages');
            } else if (region === 'hub-nav-toggle') {
                if (label) {
                    label.textContent = open
                        ? (s.hidestages || 'Hide stages')
                        : (s.showstages || 'Show stages');
                }
            } else if (btn.classList.contains('nxc-contest-nav__collapse')) {
                btn.setAttribute('title', s.hidestages || 'Hide stages');
                btn.setAttribute('aria-label', s.hidestages || 'Hide stages');
            }
        });
        window.setTimeout(function() {
            try {
                window.dispatchEvent(new Event('resize'));
            } catch (e) { /* ignore */ }
        }, 40);
    };

    const stageKey = function(st) {
        return String(st && st.id != null ? st.id : 0);
    };

    const ensureExpandedDefaults = function() {
        const stages = (state.contest && state.contest.stages) || [];
        if (!Object.keys(state.expandedStages).length) {
            let opened = false;
            stages.forEach(function(st) {
                const key = stageKey(st);
                if (st.unlocked && !opened) {
                    state.expandedStages[key] = true;
                    opened = true;
                } else {
                    state.expandedStages[key] = false;
                }
            });
        }
        if (state.currentProblemId) {
            const cur = state.problems.find(function(p) {
                return p.problemid === state.currentProblemId;
            });
            if (cur) {
                state.expandedStages[String(cur.stageid || 0)] = true;
            }
        }
    };

    const renderStageSidebar = function(root) {
        const el = root.querySelector('[data-region="stages"]');
        if (!el) {
            return;
        }
        const s = cfg.strings || {};
        const stages = (state.contest && state.contest.stages) || [];
        ensureExpandedDefaults();

        const byStage = {};
        state.problems.forEach(function(p) {
            const key = String(p.stageid || 0);
            if (!byStage[key]) {
                byStage[key] = [];
            }
            byStage[key].push(p);
        });

        if (!stages.length) {
            el.innerHTML = '<p class="nxc-muted">' + esc(s.loading || 'Loading…') + '</p>';
            return;
        }

        el.innerHTML = stages.map(function(st) {
            const key = stageKey(st);
            const open = !!state.expandedStages[key];
            const probs = byStage[key] || [];
            const locked = !st.unlocked;
            const head =
                '<button type="button" class="nxc-stage-acc__head' +
                (locked ? ' is-locked' : '') + (open ? ' is-open' : '') +
                '" data-action="toggle-stage" data-stageid="' + esc(key) + '"' +
                (locked ? ' disabled' : '') + '>' +
                '<span class="nxc-stage-acc__chev" aria-hidden="true"></span>' +
                '<span class="nxc-stage-acc__meta">' +
                '<strong>' + esc(st.name) + '</strong>' +
                '<span>' + esc(st.solved) + '/' + esc(st.problemcount) +
                (locked
                    ? (' · ' + esc(s.stagelocked || 'Locked') +
                        (st.need > 0
                            ? (' (' + esc(s.unlockneedprogress || 'Need {$a} from previous')
                                .replace('{$a}', String(st.need)) + ')')
                            : ''))
                    : '') +
                '</span></span></button>';

            const list = open && !locked
                ? ('<div class="nxc-stage-acc__list">' +
                    (probs.map(function(p) {
                        const cls = [
                            'nxc-prob',
                            'is-' + p.status,
                            p.unlocked ? '' : 'is-locked',
                            p.problemid === state.currentProblemId ? 'is-active' : ''
                        ].join(' ');
                        return '<button type="button" class="' + cls + '" data-problemid="' + p.problemid + '"' +
                            (p.unlocked ? '' : ' disabled') + '>' +
                            '<strong>' + esc(p.codeletter) + '</strong>' +
                            '<span>' + esc(p.name) + '</span></button>';
                    }).join('') || '<p class="nxc-muted">' + esc(s.noproblems || 'No problems') + '</p>') +
                    '</div>')
                : '';

            return '<div class="nxc-stage-acc' + (open ? ' is-open' : '') +
                (locked ? ' is-locked' : '') + '">' + head + list + '</div>';
        }).join('');
    };

    const stagesList = function() {
        const stages = (state.contest && state.contest.stages) || [];
        if (stages.length) {
            return stages;
        }
        return [{id: 0, name: (cfg.strings || {}).problems || 'Problems', unlocked: true, solved: 0, problemcount: 0}];
    };

    const ensureActiveStage = function() {
        const stages = stagesList();
        const current = stages.find(function(st) {
            return (st.id | 0) === (state.activeStageId | 0);
        });
        if (current && current.unlocked) {
            return state.activeStageId | 0;
        }
        const firstOpen = stages.find(function(st) {
            return !!st.unlocked;
        }) || stages[0];
        state.activeStageId = firstOpen ? (firstOpen.id | 0) : 0;
        return state.activeStageId;
    };

    const renderStageTabs = function(root) {
        const tabs = root.querySelector('[data-region="stage-tabs"]');
        if (!tabs || !state.hubMode) {
            return;
        }
        const s = cfg.strings || {};
        const stages = stagesList();
        ensureActiveStage();
        tabs.innerHTML = stages.map(function(st) {
            const id = st.id | 0;
            const active = id === (state.activeStageId | 0);
            const locked = !st.unlocked;
            const progress = esc(st.solved || 0) + '/' + esc(st.problemcount || 0);
            return '<button type="button" role="tab" class="nxc-stage-tab' +
                (active ? ' is-active' : '') + (locked ? ' is-locked' : '') + '"' +
                ' data-action="select-stage" data-stageid="' + esc(id) + '"' +
                ' aria-selected="' + (active ? 'true' : 'false') + '"' +
                (locked ? ' disabled aria-disabled="true"' : '') + '>' +
                '<span class="nxc-stage-tab__name">' + esc(st.name) + '</span>' +
                '<span class="nxc-stage-tab__meta">' +
                (locked
                    ? esc(s.stagelocked || 'Locked')
                    : progress) +
                '</span></button>';
        }).join('');
    };

    const renderHubPager = function(root) {
        const pager = root.querySelector('[data-region="hub-pager"]');
        if (!pager) {
            return;
        }
        const s = cfg.strings || {};
        const total = state.total | 0;
        const per = Math.max(1, state.perpage | 0);
        const page = state.page | 0;
        const pages = Math.max(1, Math.ceil(total / per));
        if (total < 1 || pages <= 1) {
            pager.hidden = true;
            pager.innerHTML = '';
            return;
        }
        const from = page * per + 1;
        const to = Math.min(total, (page + 1) * per);
        const range = (s.showingrange || 'Showing {$a->from}–{$a->to} of {$a->total}')
            .replace('{$a->from}', String(from))
            .replace('{$a->to}', String(to))
            .replace('{$a->total}', String(total));
        pager.hidden = false;
        pager.innerHTML =
            '<button type="button" class="ll-btn ll-btn--ghost" data-action="hub-prev"' +
            (page <= 0 ? ' disabled' : '') + '>' + esc(s.prevpage || 'Previous') + '</button>' +
            '<span class="nxc-hub__pager-label">' + esc(range) + '</span>' +
            '<button type="button" class="ll-btn ll-btn--ghost" data-action="hub-next"' +
            (page >= pages - 1 ? ' disabled' : '') + '>' + esc(s.nextpage || 'Next') + '</button>';
    };

    const renderHubList = function(root) {
        const list = root.querySelector('[data-region="hub-problist"]');
        if (!list) {
            return;
        }
        const s = cfg.strings || {};
        renderStageTabs(root);

        if (state.lockedStage) {
            list.innerHTML = '<div class="nxc-hub-locked">' +
                '<strong>' + esc(s.stagelocked || 'Locked') + '</strong>' +
                '<p>' + esc(s.stagelockedhint || 'This stage is locked.') + '</p></div>';
            renderHubPager(root);
            return;
        }

        if (!state.problems.length) {
            list.innerHTML = '<p class="nxc-muted">' + esc(s.noproblems || 'No problems') + '</p>';
            renderHubPager(root);
            return;
        }

        list.innerHTML = '<div class="nxc-hub-stage__rows">' + state.problems.map(function(p) {
            const statusLabel = p.status === 'accepted'
                ? (s.statusaccepted || 'Accepted')
                : (p.status === 'attempted'
                    ? (s.statusattempted || 'Attempted')
                    : (s.statusunsolved || 'Unsolved'));
            const diff = String(p.difficulty || '').toLowerCase().replace(/\s+/g, '');
            return '<button type="button" class="nxc-hub-row is-' + esc(p.status) +
                '" data-problemid="' + p.problemid + '">' +
                '<span class="nxc-hub-row__letter">' + esc(p.codeletter) + '</span>' +
                '<span class="nxc-hub-row__name">' + esc(p.name) + '</span>' +
                '<span class="nxc-hub-row__diff' + (diff ? ' nxc-hub-row__diff--' + esc(diff) : '') + '">' +
                esc(p.difficulty || '') + '</span>' +
                '<span class="nxc-hub-row__pts">' + esc(p.points || 0) + ' pts</span>' +
                '<span class="nxc-hub-row__status">' + esc(statusLabel) + '</span>' +
                '<span class="nxc-hub-row__cta">' + esc(s.openproblem || 'Open') + '</span>' +
                '</button>';
        }).join('') + '</div>';
        renderHubPager(root);
    };

    const hubFilterValue = function(root, region, fallback) {
        const el = root.querySelector('[data-region="' + region + '"]');
        if (el && el.value != null) {
            return el.value;
        }
        // IDE sidebar filters.
        const side = root.querySelector('[data-region="' + fallback + '"]');
        return side ? side.value : '';
    };

    const loadProblems = function(root) {
        const search = state.hubMode
            ? hubFilterValue(root, 'hub-search', 'search')
            : ((root.querySelector('[data-region="search"]') || {}).value || '');
        const status = state.hubMode
            ? (hubFilterValue(root, 'hub-status', 'status-filter') || 'any')
            : ((root.querySelector('[data-region="status-filter"]') || {}).value || 'any');
        const difficulty = state.hubMode
            ? (hubFilterValue(root, 'hub-difficulty', '') || '')
            : '';
        const stageid = state.hubMode ? ensureActiveStage() : 0;
        const perpage = state.hubMode ? (state.perpage | 0) : 200;
        const page = state.hubMode ? (state.page | 0) : 0;
        return call('local_nexcontest_list_problems', {
            contestid: cfg.contestId,
            stageid: stageid,
            status: status || 'any',
            search: search || '',
            difficulty: difficulty || '',
            page: page,
            perpage: perpage
        }).then(function(res) {
            let items = [];
            try {
                items = JSON.parse(res.itemsJson || '[]');
            } catch (e) {
                items = [];
            }
            state.problems = items;
            state.total = res.total | 0;
            state.page = res.page | 0;
            state.perpage = res.perpage | 0;
            state.lockedStage = !!res.locked;
            // If a locked stage was forced somehow, snap back to an open tab.
            if (state.lockedStage && state.hubMode) {
                ensureActiveStage();
                if ((state.activeStageId | 0) !== (stageid | 0)) {
                    state.page = 0;
                    return loadProblems(root);
                }
            }
            renderStageSidebar(root);
            if (state.hubMode) {
                renderHubList(root);
            }
            return items;
        });
    };

    const ensureIde = function(root, problemId) {
        const host = root.querySelector('[data-region="ide-host"]');
        const ide = root.querySelector('[data-region="ll-ide"]');
        if (!host || !ide || !problemId) {
            return;
        }
        host.hidden = false;
        ide.setAttribute('data-problemid', String(problemId));
        ide.classList.add('ll-np--battle');
        ide.classList.add('ll-np--battle-full');
        ide.classList.add('ll-np--contest');
        document.body.classList.add('ll-np-battle');
        document.body.classList.add('ll-np-contest');
        document.body.classList.add('nxc-contest');

        ide.querySelectorAll('[data-action="go-list"]').forEach(function(a) {
            a.setAttribute('href', cfg.hubUrl || cfg.lobbyUrl || '#');
        });

        ide.querySelectorAll('[data-left="solution"]').forEach(function(btn) {
            btn.hidden = true;
        });

        if (!state.ideReady) {
            state.cfgContest = {
                contestId: cfg.contestId,
                shieldArmed: state.shieldArmed,
                blockClipboard: !!state.clipboardLockOn,
                onResult: function(payload) {
                    const accepted = !!(payload && payload.accepted);
                    const waived = !!(payload && (payload.penaltyWaived || payload.penaltywaived));
                    // One wrong while armed consumes the shield — disarm; updateShield disables the control.
                    const consumed = waived || (state.shieldArmed && !accepted);
                    if (consumed) {
                        state.shieldArmed = false;
                        if (state.cfgContest) {
                            state.cfgContest.shieldArmed = false;
                        }
                        if (state.contest && state.contest.entrant) {
                            state.contest.entrant.shieldavailable = false;
                        }
                        const msg = (cfg.strings || {}).shieldconsumed;
                        if (msg) {
                            Notification.addNotification({
                                message: msg,
                                type: 'info'
                            });
                        }
                    }
                    let contest = null;
                    try {
                        contest = JSON.parse(payload.contestJson || 'null');
                    } catch (e) {
                        contest = null;
                    }
                    if (contest) {
                        state.contest = contest;
                        state.timeleft = contest.timeleft | 0;
                        applyClipboardLock(contest);
                        updateChrome(root);
                        renderStageSidebar(root);
                    } else {
                        updateShield(root);
                    }
                    loadProblems(root);
                }
            };
            Problem.init({
                problemId: problemId,
                listUrl: cfg.hubUrl || cfg.lobbyUrl,
                canAttempt: !!cfg.canAttempt,
                canManage: false,
                aceBaseUrl: cfg.aceBaseUrl || '',
                strings: cfg.practiceStrings || {},
                contest: state.cfgContest,
                onReady: function() {
                    mountChrome(root, ide);
                    mountNav(root, ide);
                    updateChrome(root);
                }
            });
            state.ideReady = true;
            window.setTimeout(function() {
                mountChrome(root, ide);
                mountNav(root, ide);
            }, 0);
        } else {
            Problem.reloadProblem(problemId, {contest: state.cfgContest});
            mountChrome(root, ide);
            mountNav(root, ide);
        }
        state.currentProblemId = problemId;
    };

    const openProblem = function(root, problemId) {
        problemId = problemId | 0;
        if (problemId < 1) {
            return;
        }
        const item = (state.problems || []).find(function(p) {
            return (p.problemid | 0) === problemId;
        });
        if (item && item.unlocked === false) {
            Notification.addNotification({
                message: (cfg.strings || {}).stagelocked || 'This problem is locked until you unlock the stage.',
                type: 'error'
            });
            return;
        }
        if (state.hubMode) {
            window.location.href = problemUrl(problemId);
            return;
        }
        // Re-clicking the active problem must not re-pick language / reshuffle the editor.
        if (state.ideReady && problemId === state.currentProblemId) {
            return;
        }
        ensureIde(root, problemId);
        try {
            window.history.replaceState({}, '', problemUrl(problemId));
        } catch (e) { /* ignore */ }
        loadProblems(root);
    };

    const refreshContest = function(root) {
        return call('local_nexcontest_get_contest', {contestid: cfg.contestId}).then(function(res) {
            let contest = null;
            try {
                contest = JSON.parse(res.contestJson || 'null');
            } catch (e) {
                contest = null;
            }
            state.contest = contest;
            if (!contest) {
                return null;
            }
            state.timeleft = contest.timeleft | 0;
            applyClipboardLock(contest);
            updateChrome(root);

            if (!contest.entrant) {
                showOverlay(root, (cfg.strings || {}).notregistered || 'Register before entering.');
                const host = root.querySelector('[data-region="ide-host"]');
                if (host) {
                    host.hidden = true;
                }
                const hub = root.querySelector('[data-region="contest-hub"]');
                if (hub) {
                    hub.hidden = true;
                }
                return contest;
            }

            // Students: hide problems before start and after end.
            const visible = contest.problemsvisible !== false && contest.problemsvisible !== 0;
            const isMgr = !!(contest.ismanager || cfg.canManage);
            if (!visible && !isMgr) {
                let waitMsg;
                if (contest.phase === 'past') {
                    waitMsg = (cfg.strings || {}).contestended ||
                        'This contest has ended. Problems are locked and the leaderboard is frozen.';
                } else {
                    waitMsg = (cfg.strings || {}).contestnotstarted ||
                        'This contest has not started yet. Problems unlock at the start time.';
                    if ((contest.phase === 'upcoming') && (contest.timeleft | 0) > 0) {
                        waitMsg += ' ' + ((cfg.strings || {}).startsIn || 'Starts in') +
                            ' ' + formatTime(contest.timeleft | 0) + '.';
                    }
                }
                showOverlay(root, waitMsg, {hideRegister: true});
                const host = root.querySelector('[data-region="ide-host"]');
                if (host) {
                    host.hidden = true;
                }
                const hub = root.querySelector('[data-region="contest-hub"]');
                if (hub) {
                    hub.hidden = true;
                }
                const nav = root.querySelector('[data-region="contest-nav"]');
                if (nav && state.hubMode) {
                    nav.hidden = true;
                }
                return contest;
            }

            hideOverlay(root);
            if (state.hubMode) {
                mountHubChrome(root);
                ensureActiveStage();
                loadProblems(root);
            } else {
                // IDE page: always boot Practice once (currentProblemId is pre-set from URL).
                const pid = (cfg.initialProblemId | 0) || state.currentProblemId;
                if (pid > 0 && !state.ideReady) {
                    ensureIde(root, pid);
                }
                loadProblems(root);
            }
            return contest;
        });
    };

    const bind = function(root) {
        root.addEventListener('click', function(ev) {
            const reg = ev.target.closest('[data-action="register"]');
            if (reg) {
                call('local_nexcontest_register', {contestid: cfg.contestId}).then(function() {
                    return refreshContest(root);
                }).catch(Notification.exception);
                return;
            }
            const shield = ev.target.closest('[data-action="toggle-shield"]');
            if (shield) {
                const ent = (state.contest && state.contest.entrant) || {};
                if (ent.shieldavailable) {
                    state.shieldArmed = !state.shieldArmed;
                    updateShield(root);
                }
                return;
            }
            const navToggle = ev.target.closest('[data-action="toggle-contest-nav"]');
            if (navToggle) {
                state.navOpen = !state.navOpen;
                writeNavOpen(state.navOpen);
                applyNavOpen(root);
                return;
            }
            const toggle = ev.target.closest('[data-action="toggle-stage"]');
            if (toggle) {
                const sid = toggle.getAttribute('data-stageid') || '0';
                state.expandedStages[sid] = !state.expandedStages[sid];
                renderStageSidebar(root);
                return;
            }
            const stageTab = ev.target.closest('[data-action="select-stage"]');
            if (stageTab) {
                if (stageTab.disabled || stageTab.classList.contains('is-locked')) {
                    return;
                }
                const sid = parseInt(stageTab.getAttribute('data-stageid'), 10) || 0;
                if (sid === (state.activeStageId | 0)) {
                    return;
                }
                state.activeStageId = sid;
                state.page = 0;
                loadProblems(root).catch(Notification.exception);
                return;
            }
            const prev = ev.target.closest('[data-action="hub-prev"]');
            if (prev) {
                if (state.page > 0) {
                    state.page -= 1;
                    loadProblems(root).catch(Notification.exception);
                }
                return;
            }
            const next = ev.target.closest('[data-action="hub-next"]');
            if (next) {
                const pages = Math.max(1, Math.ceil((state.total | 0) / Math.max(1, state.perpage | 0)));
                if (state.page < pages - 1) {
                    state.page += 1;
                    loadProblems(root).catch(Notification.exception);
                }
                return;
            }
            const prob = ev.target.closest('[data-problemid]');
            if (prob) {
                openProblem(root, parseInt(prob.getAttribute('data-problemid'), 10));
            }
        });

        const filterRegions = state.hubMode
            ? ['hub-search', 'hub-status', 'hub-difficulty']
            : ['search', 'status-filter'];
        filterRegions.forEach(function(region) {
            const el = root.querySelector('[data-region="' + region + '"]');
            if (!el) {
                return;
            }
            const handler = function() {
                state.page = 0;
                loadProblems(root);
            };
            el.addEventListener('change', handler);
            if (region === 'search' || region === 'hub-search') {
                let t = null;
                el.addEventListener('input', function() {
                    clearTimeout(t);
                    t = setTimeout(handler, 250);
                });
            }
        });
    };

    return {
        init: function(config) {
            cfg = config || {};
            state.hubMode = !!cfg.hubMode;
            state.currentProblemId = cfg.initialProblemId | 0;
            // Hub defaults open; IDE defaults collapsed. Preference persists across both.
            state.navOpen = readNavOpen(state.hubMode);
            const root = document.querySelector('[data-region="nxc-contest"]');
            if (!root) {
                return;
            }
            bind(root);
            if (state.hubMode) {
                mountHubChrome(root);
                applyNavOpen(root);
            }
            refreshContest(root).catch(Notification.exception);
            window.setInterval(function() {
                if (state.timeleft > 0) {
                    state.timeleft -= 1;
                    updateChrome(root);
                    if (state.timeleft <= 0) {
                        refreshContest(root).catch(function() { /* ignore */ });
                    }
                }
            }, 1000);
            window.setInterval(function() {
                refreshContest(root).catch(function() { /* ignore */ });
            }, 30000);
        }
    };
});
