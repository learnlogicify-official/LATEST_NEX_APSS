/* global window, document */
(function (global) {


    'use strict';

    const qs = (sel, root) => (root || document).querySelector(sel);
    const qsa = (sel, root) => Array.prototype.slice.call((root || document).querySelectorAll(sel));

    const ICONS = {
        mail: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"><rect x="3" y="5" width="18" height="14" rx="2"/><path d="M3 7l9 7 9-7"/></svg>',
        lock: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"><rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/></svg>',
        user: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"><circle cx="12" cy="8" r="3.5"/><path d="M5 19a7 7 0 0 1 14 0"/></svg>',
        avatar: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6"><circle cx="12" cy="8" r="3.25"/><path d="M5.5 19.2a6.5 6.5 0 0 1 13 0"/><rect x="3.5" y="3.5" width="17" height="17" rx="4.5" opacity="0"/></svg>'
    };

    const pathHay = () => ((window.location.pathname || '') + (window.location.search || '')).toLowerCase();

    const inferMode = (cfg) => {
        const path = pathHay();
        if (/signup/.test(path)) {
            return 'signup';
        }
        if (/forgot/.test(path)) {
            return 'forgot';
        }
        if (/confirm/.test(path)) {
            return 'confirm';
        }
        if (/verify/.test(path)) {
            return 'message';
        }
        return (cfg && cfg.mode) || 'login';
    };

    const findLoginForm = () => qs('#login') ||
        qs('form#login') ||
        qs('form[action*="login/index.php"]') ||
        qs('form[action*="login/index"]') ||
        qs('.login-form form') ||
        qs('.login-container form') ||
        qs('.login-wrapper form') ||
        qs('#region-main form') ||
        qs('form.mform') ||
        qs('main form') ||
        qs('form');

    const isRealSignupForm = (form) => {
        if (!form || !form.querySelector) {
            return false;
        }
        // Continue / single-button forms after signup must not count as signup.
        if (form.closest('.continuebutton, .singlebutton, .login-form-submit')) {
            return false;
        }
        const id = (form.id || '').toLowerCase();
        const action = (form.getAttribute('action') || '').toLowerCase();
        // Never treat the Moodle login form as signup.
        if (id === 'login' || /login\/index|\/login\/?$/.test(action)) {
            return false;
        }
        if (form.querySelector('input[name="logintoken"], .login-form-username')) {
            if (!form.querySelector('input[name="firstname"], #id_firstname, input[name="email2"], #id_email2')) {
                return false;
            }
        }
        // Real signup always has firstname and/or confirm-email.
        if (form.querySelector(
            'input[name="firstname"], #id_firstname, input[name="email2"], #id_email2'
        )) {
            return true;
        }
        if (action.indexOf('signup') >= 0 && form.querySelector(
            'input[name="email"], #id_email, input[name="username"], #id_username'
        )) {
            return true;
        }
        return false;
    };

    const findSignupForm = () => {
        const candidates = [
            qs('#signupform'),
            qs('form[action*="signup.php"]'),
            qs('form[action*="signup"]'),
            qs('#region-main form.mform'),
            qs('form.mform')
        ];
        for (let i = 0; i < candidates.length; i++) {
            if (isRealSignupForm(candidates[i])) {
                return candidates[i];
            }
        }
        const all = qsa('#region-main form, form.mform, form');
        for (let j = 0; j < all.length; j++) {
            if (isRealSignupForm(all[j])) {
                return all[j];
            }
        }
        return null;
    };

    const findForgotForm = () => {
        const candidates = [
            qs('form[action*="forgot_password"]'),
            qs('form[action*="forgot"]'),
            qs('#region-main form.mform'),
            qs('#region-main form'),
            qs('form.mform'),
            qs('form')
        ];
        for (let i = 0; i < candidates.length; i++) {
            const form = candidates[i];
            if (!form || form.closest('.continuebutton, .singlebutton')) {
                continue;
            }
            const action = (form.getAttribute('action') || '').toLowerCase();
            if ((form.id || '') === 'login' || /login\/index/.test(action)) {
                continue;
            }
            if (isRealSignupForm(form)) {
                continue;
            }
            if (form.querySelector('input[name="username"], input[name="email"], #id_username, #id_email')) {
                return form;
            }
        }
        return null;
    };

    const findNoticeEl = () => {
        const byId = qs('#notice') || qs('.generalbox#notice') || qs('[id="notice"]');
        if (byId) {
            return byId;
        }
        // Only treat generic generalbox as notice when the signup form is gone.
        if (findSignupForm()) {
            return null;
        }
        return qs('#region-main .generalbox') ||
            qs('.login-container > .generalbox') ||
            qs('.login-wrapper .generalbox');
    };

    const findContinueEl = () => qs('.continuebutton') ||
        qs('.singlebutton') ||
        qs('#region-main .continuebutton') ||
        qs('#region-main .singlebutton');

    const pageLooksLikeEmailConfirmNotice = () => {
        if (findNoticeEl()) {
            return true;
        }
        const root = qs('.login-container') || qs('#region-main') || document.body;
        const hay = ((root && root.textContent) || '').toLowerCase();
        return !findSignupForm() &&
            hay.indexOf('confirmation') >= 0 &&
            (hay.indexOf('email') >= 0 || hay.indexOf('e-mail') >= 0);
    };

    const findMessageBlock = () => {
        const notice = findNoticeEl();
        if (notice) {
            return notice;
        }
        const cont = findContinueEl();
        if (cont && !findSignupForm()) {
            return cont;
        }
        const main = qs('#region-main');
        if (!main) {
            return null;
        }
        // Never fall back to .login-wrapper / .login-container — RemUI wraps auth chrome there.
        return qs('.card .card-body', main) ||
            qs('.generalbox', main) ||
            (pageLooksLikeEmailConfirmNotice() ? main : null);
    };

    const findAuthBlock = (mode) => {
        if (mode === 'signup') {
            return findSignupForm() || findMessageBlock();
        }
        if (mode === 'forgot') {
            return findForgotForm() || findMessageBlock();
        }
        if (mode === 'login') {
            return findLoginForm() || findMessageBlock();
        }
        return findMessageBlock();
    };

    const moveNoticeContent = (host) => {
        if (!host) {
            return;
        }
        // Drop login/signup forms accidentally relocated on earlier passes.
        qsa('form', host).forEach((form) => {
            if (form.closest('.continuebutton, .singlebutton')) {
                return;
            }
            const action = (form.getAttribute('action') || '').toLowerCase();
            if ((form.id || '') === 'login' || /login\/index/.test(action) || isRealSignupForm(form)) {
                if (form.parentNode) {
                    form.parentNode.removeChild(form);
                }
            }
        });
        const notice = findNoticeEl();
        const cont = findContinueEl();
        if (notice && !host.contains(notice)) {
            host.appendChild(notice);
        }
        if (cont && !host.contains(cont)) {
            host.appendChild(cont);
        }
        if (!host.querySelector('#notice, .generalbox, .continuebutton, .singlebutton')) {
            const block = findMessageBlock();
            if (block && !host.contains(block) && block.id !== 'region-main' &&
                !block.classList.contains('login-wrapper') &&
                !block.classList.contains('login-container')) {
                host.appendChild(block);
            }
        }
    };

    const resolveLoginNode = (form) => {
        if (!form) {
            return null;
        }
        const container = form.closest('.login-container, .login-wrapper, .card, .loginform');
        if (container && container !== form && container.id !== 'region-main') {
            const hasChrome = !!(
                qs('h1, h2, h3, .login-heading, .login-logo, img', container) &&
                Array.prototype.some.call(
                    container.querySelectorAll('h1, h2, h3, .login-heading, .login-logo'),
                    (el) => !form.contains(el)
                )
            );
            if (!hasChrome) {
                return container;
            }
        }
        return form;
    };

    const resolveShellMode = (mode, cfg) => {
        if (mode === 'confirm') {
            return 'message';
        }
        if (mode === 'signup' && cfg && cfg.signupEnabled === false) {
            return 'message';
        }
        // After account creation Moodle prints #notice + Continue on signup.php.
        // Prefer notice even if a stray login form is still in the DOM.
        if (mode === 'signup' && (findNoticeEl() || pageLooksLikeEmailConfirmNotice())) {
            return 'message';
        }
        if (mode === 'signup' && !findSignupForm() && (findContinueEl() || findMessageBlock())) {
            return 'message';
        }
        if (mode === 'forgot' && !findForgotForm() && (findNoticeEl() || findMessageBlock())) {
            return 'message';
        }
        return mode;
    };

    const applyMessageChrome = (cfg, shell) => {
        if (!shell) {
            return;
        }
        shell.classList.remove('nxl-mode-signup', 'nxl-mode-login', 'nxl-mode-forgot');
        shell.classList.add('nxl-mode-message');
        document.body.classList.remove('nxl-body-signup', 'nxl-body-login', 'nxl-body-forgot');
        document.body.classList.add('nxl-body-message');
        const title = qs('.nxl-panel__title', shell);
        const sub = qs('.nxl-panel__sub', shell);
        const s = (cfg && cfg.strings) || {};
        if (title) {
            title.textContent = s.headingConfirm || s.headingMessage || 'Confirm your email';
        }
        // Continue already leaves this page — no extra Log in link in the subtitle/CTA.
        if (sub) {
            sub.textContent = s.subConfirm || s.subMessage || '';
            if (!sub.textContent.trim()) {
                sub.hidden = true;
            } else {
                sub.hidden = false;
            }
        }
        const cta = qs('.nxl-panel__cta', shell);
        if (cta) {
            cta.innerHTML = '';
            cta.hidden = true;
        }
    };

    const escapeHtml = (str) => String(str || '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');

    const panelCopy = (cfg, shellMode) => {
        const s = cfg.strings || {};
        const loginUrl = cfg.loginUrl || '/login/index.php';
        const signupUrl = cfg.signupUrl || '/login/signup.php';
        const loginLink = '<a href="' + loginUrl + '">' + (s.loginLink || s.backToLogin || 'Log in') + '</a>';
        const signupLink = '<a href="' + signupUrl + '">' + (s.signupLink || 'Sign up') + '</a>';

        if (shellMode === 'signup') {
            return {
                title: s.headingSignup || 'Create your account',
                sub: s.subSignup || 'Fill in the details below to get started.',
                topCta: (s.alreadyMember || 'Already have an account?') + ' ' +
                    '<a class="nxl-btn-chip" href="' + loginUrl + '">' + (s.loginLink || 'Log in') + '</a>'
            };
        }
        if (shellMode === 'forgot') {
            return {
                title: s.headingForgot || 'Reset password',
                sub: s.subForgot || 'Enter your username or email and we will send reset instructions.',
                topCta: '<a class="nxl-btn-chip" href="' + loginUrl + '">' +
                    (s.loginLink || s.backToLogin || 'Log in') + '</a>'
            };
        }
        if (shellMode === 'message') {
            const raw = cfg.mode || 'login';
            let title = s.headingMessage || 'Check your inbox';
            let sub = s.subMessage || '';
            if (raw === 'confirm' || raw === 'signup') {
                title = s.headingConfirm || title;
                sub = s.subConfirm || sub;
                // Continue handles navigation — skip Log in link/chip.
                return {title: title, sub: sub, topCta: ''};
            }
            if (raw === 'forgot') {
                title = s.headingForgot || title;
                sub = s.subForgot || sub;
            }
            if (raw === 'signup' && cfg.signupEnabled === false) {
                title = s.headingSignup || title;
                sub = 'Self-registration is not enabled on this site. ' + loginLink;
                return {title: title, sub: sub, topCta: loginLink};
            }
            return {title: title, sub: (sub ? sub + ' ' : '') + loginLink, topCta: loginLink};
        }
        return {
            title: s.headingLogin || 'Welcome back!',
            sub: s.subLogin || 'Sign in to continue where you left off.',
            topCta: (s.notMember || "Don't have an account?") + ' ' +
                '<a class="nxl-btn-chip" href="' + signupUrl + '">' + (s.signupLink || 'Sign up') + '</a>'
        };
    };

    const showcaseCards = (cfg) => {
        const cards = (cfg.showcaseCards && cfg.showcaseCards.length)
            ? cfg.showcaseCards
            : [
                {text: 'Polish your story in NexResume', status: 'working'},
                {text: 'Climb live ranks on NexBattleground', status: 'done'},
                {text: 'Publish projects on NexPortfolio', status: 'done'},
                {text: 'Queue next problems in NexPractice DSA arena', status: 'done'},
                {text: 'Save NexInterview feedback to your profile', status: 'done'},
                {text: 'Launch a hands-on lab in NexCodeLab', status: 'done'}
            ];
        const render = (card) => {
            const active = card.status === 'working';
            return '<div class="nxl-glass-card' + (active ? ' is-working' : ' is-done') + '" data-nxl-card>' +
                '<p class="nxl-glass-card__text">' + escapeHtml(card.text) +
                (active ? '<span class="nxl-cursor" aria-hidden="true"></span>' : '') + '</p>' +
                '<span class="nxl-glass-card__status">' +
                    '<span class="nxl-dot" aria-hidden="true"></span>' +
                    escapeHtml(active ? 'Working...' : 'Done') +
                '</span>' +
            '</div>';
        };
        const once = cards.map(render).join('');
        return '<div class="nxl-glass-roll" data-region="nxl-roll" aria-hidden="true">' +
            '<div class="nxl-glass-track" data-region="nxl-track">' + once + once + '</div>' +
        '</div>';
    };

    const startCardRoll = (shell) => {
        const track = qs('[data-region="nxl-track"]', shell);
        if (!track || track.dataset.nxlRolling === '1') {
            return;
        }
        track.dataset.nxlRolling = '1';
        const cards = qsa('[data-nxl-card]', track);
        if (cards.length < 4) {
            return;
        }
        const half = Math.floor(cards.length / 2);
        let index = 0;
        const markActive = () => {
            qsa('[data-nxl-card]', track).forEach((el, i) => {
                const on = (i % half) === (index % half);
                el.classList.toggle('is-working', on);
                el.classList.toggle('is-done', !on);
                const status = qs('.nxl-glass-card__status', el);
                const text = qs('.nxl-glass-card__text', el);
                if (status) {
                    status.innerHTML = '<span class="nxl-dot" aria-hidden="true"></span>' +
                        (on ? 'Working...' : 'Done');
                }
                if (text) {
                    let cursor = qs('.nxl-cursor', text);
                    if (on && !cursor) {
                        cursor = document.createElement('span');
                        cursor.className = 'nxl-cursor';
                        cursor.setAttribute('aria-hidden', 'true');
                        text.appendChild(cursor);
                    } else if (!on && cursor && cursor.parentNode) {
                        cursor.parentNode.removeChild(cursor);
                    }
                }
            });
        };
        markActive();
        setInterval(() => {
            index = (index + 1) % half;
            markActive();
        }, 2800);
    };

    const buildShell = (cfg, shellMode) => {
        let shell = qs('.nxl-shell');
        if (shell) {
            return shell;
        }

        const copy = panelCopy(cfg, shellMode);
        const brand = escapeHtml(cfg.brand || 'Nex.AI');
        const s = cfg.strings || {};
        const year = new Date().getFullYear();
        const showcaseTitle = escapeHtml(cfg.showcaseTitle ||
            'Practice. Compete. Showcase your work.');
        const showcaseSub = escapeHtml(cfg.showcaseSub ||
            'NexPractice, NexInterview, NexCodeLab, NexCourse, NexResume, NexBattleground, and NexPortfolio — one platform from skill-building to career-ready proof.');
        const logoUrl = cfg.logoUrl || '';
        const logoUrlDark = cfg.logoUrlDark || logoUrl;
        const logo = logoUrl
            ? '<span class="nxl-brandbar__logo"><img src="' + escapeHtml(logoUrl) + '" alt="LearnLogicify"></span>'
            : '<span class="nxl-brandbar__logo"><span class="nxl-brandbar__mark" aria-hidden="true"></span></span>';
        const legal = (s.legal || 'By continuing, you acknowledge our Privacy Policy.')
            .replace(/Privacy Policy/i, '<a href="' + (cfg.homeUrl || '/') + '">' +
                (s.privacy || 'Privacy Policy') + '</a>');
        // Showcase float sits on blue — prefer RemUI dark-mode logo when available.
        const floatLogo = (logoUrlDark || logoUrl)
            ? '<img src="' + escapeHtml(logoUrlDark || logoUrl) + '" alt="">'
            : '<span class="nxl-float-mark__inner"></span>';

        shell = document.createElement('div');
        shell.className = 'nxl-shell nxl-mode-' + shellMode;
        shell.setAttribute('data-region', 'nxl-shell');
        shell.innerHTML =
            '<div class="nxl-stage">' +
                '<section class="nxl-panel">' +
                    '<header class="nxl-panel__top">' +
                        '<a class="nxl-brandbar" href="' + (cfg.homeUrl || '/') + '">' +
                            logo +
                            '<span class="nxl-brandbar__name">' + brand + '</span>' +
                        '</a>' +
                        '<div class="nxl-panel__cta">' + (copy.topCta || '') + '</div>' +
                    '</header>' +
                    '<div class="nxl-panel__body">' +
                        '<div class="nxl-avatar" aria-hidden="true">' + ICONS.avatar + '</div>' +
                        '<h2 class="nxl-panel__title">' + copy.title + '</h2>' +
                        '<p class="nxl-panel__sub">' + copy.sub + '</p>' +
                        (shellMode === 'login'
                            ? '<div class="nxl-idp-host" data-region="nxl-idp"></div>' +
                              '<div class="nxl-or" data-region="nxl-or" hidden>' +
                                ((s.orContinue) || 'Or') +
                              '</div>'
                            : '') +
                        '<div class="nxl-form-host" data-region="nxl-form-host"></div>' +
                        '<p class="nxl-legal">' + legal + '</p>' +
                    '</div>' +
                    '<footer class="nxl-panel__foot">' +
                        '<span class="nxl-copy">© ' + year + ' ' + brand + '</span>' +
                        '<div class="nxl-lang-slot" data-region="nxl-lang" hidden></div>' +
                    '</footer>' +
                '</section>' +
                '<aside class="nxl-showcase" aria-label="' + brand + '">' +
                    '<div class="nxl-showcase__tiles" aria-hidden="true"></div>' +
                    '<div class="nxl-showcase__copy">' +
                        '<h2 class="nxl-showcase__title">' + showcaseTitle + '</h2>' +
                        '<p class="nxl-showcase__sub">' + showcaseSub + '</p>' +
                    '</div>' +
                    '<div class="nxl-showcase__visual" aria-hidden="true">' +
                        '<div class="nxl-float-mark">' + floatLogo + '</div>' +
                        showcaseCards(cfg) +
                    '</div>' +
                '</aside>' +
            '</div>';

        document.body.appendChild(shell);
        document.body.classList.add('nxl-shell-ready', 'nxl-active', 'nxl-body-' + shellMode);
        document.documentElement.classList.remove('nxl-pending');
        const splash = document.getElementById('nxl-splash');
        if (splash && splash.parentNode) {
            splash.parentNode.removeChild(splash);
        }
        startCardRoll(shell);
        return shell;
    };

    const moveAlerts = (host) => {
        qsa('.alert, .notifysuccess, .notifyproblem, .notifytiny, .loginerrors, [data-region="login-error"]')
            .filter((el) => !host.contains(el))
            .forEach((el) => host.insertBefore(el, host.firstChild));
    };

    const collectExtras = (host) => {
        [
            '.login-languagemenu',
            '.login-instructions',
            '.login-form-forgotpassword',
            '.forgetpass',
            '.login-signup',
            '.loginguest',
            '.login-form-guestlogin',
            'form[action*="guestlogin"]',
            '.potentialidps',
            '.login-identityproviders',
            '.login-extra'
        ].forEach((sel) => {
            qsa(sel).forEach((el) => {
                if (!el || host.contains(el) || el.closest('.nxl-shell')) {
                    return;
                }
                if (el.id === 'region-main' || el === document.body) {
                    return;
                }
                host.appendChild(el);
            });
        });
    };

    const moveLanguage = (shell, host) => {
        const slot = qs('[data-region="nxl-lang"]', shell);
        if (!slot) {
            return;
        }
        const lang = qs('.login-languagemenu', host) || qs('.login-languagemenu');
        if (lang && !slot.contains(lang)) {
            slot.appendChild(lang);
            slot.hidden = false;
        } else if (!slot.childElementCount) {
            slot.hidden = true;
        }
    };

    const moveIdps = (shell, host) => {
        const idpHost = qs('[data-region="nxl-idp"]', shell);
        const or = qs('[data-region="nxl-or"]', shell);
        if (!idpHost) {
            return;
        }
        const idps = qs('.potentialidps, .login-identityproviders', host) ||
            qs('.potentialidps, .login-identityproviders');
        if (idps && !idpHost.contains(idps)) {
            idpHost.appendChild(idps.closest('.potentialidps, .login-identityproviders') || idps);
            if (or) {
                or.hidden = false;
            }
        } else if (!idpHost.childElementCount && or) {
            or.hidden = true;
        }
    };

    const ensureSignup = (cfg, host) => {
        // Top-bar Sign up covers this; keep a quiet fallback if signup CTA missing.
        if (qs('.nxl-panel__cta a[href*="signup"]') ||
            qs('.login-signup, a[href*="signup.php"], .nxl-signup-fallback', host)) {
            return;
        }
        const wrap = document.createElement('div');
        wrap.className = 'login-signup nxl-signup-fallback';
        const s = cfg.strings || {};
        wrap.innerHTML = '<a href="' + (cfg.signupUrl || '/login/signup.php') + '">' +
            (s.createAccount || s.signupLink || 'Create a new account') + '</a>';
        host.appendChild(wrap);
    };

    const wrapFields = (root) => {
        qsa('input[type="text"], input[type="email"], input[type="password"]', root).forEach((input) => {
            if (input.closest('.nxl-field') || input.type === 'hidden') {
                return;
            }
            // Skip Moodle's intentionally hidden username on set-password form.
            const inlineStyle = (input.getAttribute('style') || '').replace(/\s+/g, '').toLowerCase();
            if (input.style.display === 'none' || inlineStyle.indexOf('display:none') >= 0) {
                const hideItem = input.closest('.fitem, .form-group, .mb-3');
                if (hideItem) {
                    hideItem.style.setProperty('display', 'none', 'important');
                }
                return;
            }
            if (input.name === 'username' && qs('input[name="password2"], #id_password2', root)) {
                const hideItem = input.closest('.fitem, .form-group, .mb-3') || input;
                hideItem.style.setProperty('display', 'none', 'important');
                return;
            }
            const wrap = document.createElement('div');
            wrap.className = 'nxl-field';
            const icon = document.createElement('span');
            icon.className = 'nxl-field__icon';
            const name = (input.name || input.id || input.type || '').toLowerCase();
            let kind = 'user';
            let placeholder = 'Username';
            if (input.type === 'password' || name.indexOf('pass') >= 0) {
                kind = 'lock';
                placeholder = name.indexOf('confirm') >= 0 || name.indexOf('password2') >= 0
                    ? 'Confirm password'
                    : 'Password';
            } else if (input.type === 'email' || name.indexOf('email') >= 0) {
                kind = 'mail';
                placeholder = name.indexOf('email2') >= 0 ? 'Confirm email' : 'Email address';
            } else if (name.indexOf('firstname') >= 0) {
                kind = 'user';
                placeholder = 'First name';
            } else if (name.indexOf('lastname') >= 0) {
                kind = 'user';
                placeholder = 'Last name';
            } else if (name.indexOf('user') >= 0) {
                kind = 'mail';
                placeholder = 'Username or email';
            }
            icon.innerHTML = ICONS[kind] || ICONS.user;
            input.parentNode.insertBefore(wrap, input);
            wrap.appendChild(icon);
            wrap.appendChild(input);
            // Always use our placeholder for consistent login/signup look.
            input.setAttribute('placeholder', placeholder);
        });
    };

    const hideGeo = (root) => {
        ['city', 'country'].forEach((name) => {
            const input = qs('#id_' + name + ', [name="' + name + '"], select[name="' + name + '"]', root);
            if (!input) {
                return;
            }
            if (input.tagName === 'SELECT' && (!input.value || input.value === '0')) {
                const opt = qs('option[value="IN"]', input) ||
                    Array.prototype.find.call(input.options || [], (o) => o.value && o.value !== '0');
                if (opt) {
                    input.value = opt.value;
                }
            } else if (input.tagName !== 'SELECT' && !String(input.value || '').trim()) {
                input.value = '-';
            }
            input.removeAttribute('required');
            const item = input.closest('.fitem, .form-group, .mb-3, .row') || input.parentElement;
            if (item) {
                item.classList.add('nxl-hide-geo');
                item.style.display = 'none';
            }
        });
    };

    const pairNames = (root) => {
        if (qs('.nxl-name-row', root)) {
            return;
        }
        const firstInp = qs('input[name="firstname"], #id_firstname', root);
        const lastInp = qs('input[name="lastname"], #id_lastname', root);
        const firstItem = firstInp && (
            firstInp.closest('#fitem_id_firstname, .fitem_id_firstname, .fitem, .form-group, .mb-3') ||
            firstInp.parentElement
        );
        const lastItem = lastInp && (
            lastInp.closest('#fitem_id_lastname, .fitem_id_lastname, .fitem, .form-group, .mb-3') ||
            lastInp.parentElement
        );
        if (!firstItem || !lastItem || firstItem === lastItem || !firstItem.parentNode) {
            return;
        }
        const row = document.createElement('div');
        row.className = 'nxl-name-row';
        firstItem.parentNode.insertBefore(row, firstItem);
        row.appendChild(firstItem);
        row.appendChild(lastItem);
    };

    const markFull = (root) => {
        qsa('#fitem_id_policyagreed, #fitem_id_passwordpolicy, #fitem_id_recaptcha, ' +
            '.fitem_actionbuttons, #fgroup_id_buttonar, .fstatic, .checkbox, .form-check, ' +
            '.g-recaptcha, [id*="recaptcha"], #fitem_id_username, #fitem_id_email2, ' +
            '#fitem_id_password, .fitem_id_username', root)
            .forEach((el) => el.classList.add('nxl-span-2'));
    };

    const restylePasswordPolicy = (root) => {
        const isPolicyText = function(text) {
            return /password must|at least \d+ character|special character/i.test(text);
        };

        const originals = [];
        qsa(
            '#fitem_id_passwordpolicy, .fitem_id_passwordpolicy, [data-groupname="passwordpolicy"], ' +
            '[id*="passwordpolicy"], .fstatic, .form-control-static, .form-text, ' +
            '.fitem, .form-group, .mb-3, .row',
            root
        ).forEach(function(el) {
            if (!el || el.closest('.nxl-pass-tip') || el.classList.contains('nxl-pass-tip')) {
                return;
            }
            if (el.querySelector('input, select, textarea, button, label[for]')) {
                if (el.querySelector('input, select, textarea, button')) {
                    return;
                }
            }
            const text = (el.textContent || '').replace(/\s+/g, ' ').trim();
            if (!text || text.length > 600 || !isPolicyText(text)) {
                return;
            }
            originals.push({el: el, text: text});
        });

        let tip = qs('.nxl-pass-tip', root);
        if (!tip && originals.length) {
            tip = document.createElement('div');
            tip.className = 'nxl-pass-tip nxl-span-2';
            tip.setAttribute('role', 'note');
            const label = document.createElement('span');
            label.className = 'nxl-pass-tip__label';
            label.textContent = 'Password tips';
            const textEl = document.createElement('p');
            textEl.className = 'nxl-pass-tip__text';
            textEl.textContent = originals[0].text;
            tip.appendChild(label);
            tip.appendChild(textEl);

            const passwordInput = qs('input[name="password"], #id_password', root);
            const passwordItem =
                qs('#fitem_id_password, .fitem_id_password, [data-fieldtype="password"]', root) ||
                (passwordInput ? passwordInput.closest('.fitem, .form-group, .mb-3, .row') : null);

            if (passwordItem && passwordItem.parentNode) {
                passwordItem.parentNode.insertBefore(tip, passwordItem);
                passwordItem.classList.add('nxl-span-2');
            } else if (originals[0].el.parentNode) {
                originals[0].el.parentNode.insertBefore(tip, originals[0].el);
            }
        }

        originals.forEach(function(item) {
            let row = item.el;
            const outer = item.el.closest('.fitem, .form-group, .mb-3, .row.fitem, .row');
            if (outer && !outer.querySelector('input, select, textarea, button') &&
                !outer.classList.contains('nxl-pass-tip')) {
                row = outer;
            }
            row.classList.add('nxl-pass-policy-original');
            row.style.cssText = 'display:none!important;visibility:hidden!important;height:0!important;' +
                'overflow:hidden!important;margin:0!important;padding:0!important;border:0!important;';
            row.setAttribute('aria-hidden', 'true');
            if (row.parentNode) {
                row.parentNode.removeChild(row);
            }
        });

        qsa('p, .felement, .col-md-9, .form-control-static, .fstatic', root).forEach(function(el) {
            if (el.closest('.nxl-pass-tip') || el.querySelector('input, select, textarea, button')) {
                return;
            }
            const text = (el.textContent || '').replace(/\s+/g, ' ').trim();
            if (!isPolicyText(text)) {
                return;
            }
            const row = el.closest('.fitem, .form-group, .mb-3, .row') || el;
            if (row.querySelector('input, select, textarea, button') || row.classList.contains('nxl-pass-tip')) {
                return;
            }
            if (row.parentNode) {
                row.parentNode.removeChild(row);
            }
        });

        const usernameItem = qs('#fitem_id_username, .fitem_id_username', root);
        if (usernameItem) {
            usernameItem.classList.add('nxl-span-2');
        }
    };

    const tidySignup = (host) => {
        qsa('h1, h2, .login-heading', host).forEach((el) => {
            if (!el.closest('.nxl-panel')) {
                el.style.display = 'none';
            }
        });
        hideGeo(host);
        restylePasswordPolicy(host);
        markFull(host);
        pairNames(host);
        wrapFields(host);
    };

    const tidyMessage = (host) => {
        qsa('h1, h2, h3, .login-heading', host).forEach((el) => {
            if (!el.closest('.nxl-panel')) {
                el.style.display = 'none';
            }
        });
    };

    const isSetPasswordForm = (root) => !!(
        qs('input[name="password2"], #id_password2, input[name="token"]', root) &&
        qs('input[name="password"], #id_password', root)
    );

    const applyForgotChrome = (cfg, shell, host) => {
        if (!shell) {
            return;
        }
        const s = (cfg && cfg.strings) || {};
        const title = qs('.nxl-panel__title', shell);
        const sub = qs('.nxl-panel__sub', shell);
        const setting = isSetPasswordForm(host || shell);
        shell.classList.toggle('nxl-forgot-set', setting);
        if (title) {
            title.textContent = setting
                ? (s.headingSetPassword || s.headingForgot || 'Set a new password')
                : (s.headingForgot || 'Reset password');
        }
        if (sub) {
            sub.textContent = setting
                ? (s.subSetPassword || 'Choose a strong password to secure your account.')
                : (s.subForgot || 'Enter your username or email and we will send reset instructions.');
        }
    };

    const tidyForgot = (host) => {
        tidyMessage(host);
        // Hide Moodle field labels / section headers — placeholders carry the hint.
        qsa(
            'label, .col-form-label, .fitemtitle, legend, .ftoggler, .collapsible-actions, ' +
            '.fdescription.required, .required-indicator',
            host
        ).forEach((el) => {
            if (el.closest('.form-check, .checkbox') || el.htmlFor === 'id_logoutothersessions') {
                return;
            }
            if (el.closest('#fitem_id_logoutothersessions, .fitem_id_logoutothersessions')) {
                // Keep checkbox label text.
                if (el.tagName === 'LABEL' || el.classList.contains('form-check-label')) {
                    return;
                }
            }
            el.style.display = 'none';
            el.setAttribute('aria-hidden', 'true');
        });
        // Drop Cancel — Save changes is the only CTA (matches signup).
        qsa('.btn-cancel, #id_cancel, input[name="cancel"], button[name="cancel"]', host).forEach((el) => {
            const wrap = el.closest('.fitem, .btn-cancel, .mb-3, span[data-fieldtype]') || el;
            wrap.style.setProperty('display', 'none', 'important');
            el.style.setProperty('display', 'none', 'important');
        });
        // Username static → read-only field look (one icon only).
        qsa('#fitem_id_username2, .fitem_id_username2', host).forEach((item) => {
            if (item.dataset.nxlReadonly === '1') {
                // Deduplicate icons if a prior pass left extras.
                qsa('.nxl-field__icon', item).forEach((ic, idx) => {
                    if (idx > 0 && ic.parentNode) {
                        ic.parentNode.removeChild(ic);
                    }
                });
                return;
            }
            const existing = qs('.nxl-field--readonly', item);
            if (existing) {
                item.dataset.nxlReadonly = '1';
                qsa('.nxl-field__icon', existing).forEach((ic, idx) => {
                    if (idx > 0 && ic.parentNode) {
                        ic.parentNode.removeChild(ic);
                    }
                });
                return;
            }
            const staticEl = qs('.form-control-static, [data-fieldtype="static"]', item) ||
                qs('.felement', item) || item;
            const text = (staticEl.textContent || '').replace(/\s+/g, ' ').trim();
            if (!text || text.length > 80) {
                return;
            }
            const wrap = document.createElement('div');
            wrap.className = 'nxl-field nxl-field--readonly';
            const icon = document.createElement('span');
            icon.className = 'nxl-field__icon';
            icon.innerHTML = ICONS.user;
            const fake = document.createElement('div');
            fake.className = 'nxl-readonly';
            fake.textContent = text;
            wrap.appendChild(icon);
            wrap.appendChild(fake);
            const target = qs('.felement', item) || item;
            target.innerHTML = '';
            target.appendChild(wrap);
            item.dataset.nxlReadonly = '1';
        });
        // Never show the browser-autofill-only hidden username row.
        qsa('#fitem_id_username, .fitem_id_username', host).forEach((item) => {
            if (qs('input[name="password2"], #id_password2', host)) {
                item.style.setProperty('display', 'none', 'important');
            }
        });
        restylePasswordPolicy(host);
        wrapFields(host);
        // Checkbox help icon / label polish.
        qsa('#fitem_id_logoutothersessions label, .fitem_id_logoutothersessions label', host).forEach((lab) => {
            lab.style.display = '';
            lab.removeAttribute('aria-hidden');
        });
    };

    const tidyLogin = (host) => {
        qsa(
            'h1, h2, h3, .login-heading, .login-logo, .login-divider, ' +
            '.logo, .site-logo, .edw-login-logo, .login-welcome, ' +
            '[data-region="login-welcome"], .welcome-text',
            host
        ).forEach((el) => {
            if (el.closest('.nxl-panel__title') || el.closest('.nxl-panel__sub')) {
                return;
            }
            el.style.display = 'none';
            el.setAttribute('aria-hidden', 'true');
        });

        qsa('p, .description, .login-instructions, .login-desc, .edw-login-desc', host).forEach((el) => {
            if (el.closest('form') && el.querySelector('input, button, a.btn')) {
                return;
            }
            const text = (el.textContent || '').trim().toLowerCase();
            if (!text) {
                return;
            }
            if (
                text.indexOf('welcome') >= 0 ||
                text.indexOf('enter your details') >= 0 ||
                text.indexOf('log in your account') >= 0 ||
                text.indexOf('login to your account') >= 0 ||
                text.indexOf('sign in to your') >= 0
            ) {
                el.style.display = 'none';
                el.setAttribute('aria-hidden', 'true');
            }
        });

        qsa('img', host).forEach((img) => {
            if (img.closest('.potentialidps') || img.closest('.login-identityproviders')) {
                return;
            }
            const w = img.naturalWidth || img.width || 0;
            const h = img.naturalHeight || img.height || 0;
            if ((w >= 32 || h >= 32) && !img.closest('a[href*="auth"]')) {
                const parent = img.closest('.login-logo, .logo, div, p, figure') || img;
                if (!parent.closest('form') || parent === img.parentElement) {
                    if (!img.closest('.login-form-username, .login-form-password, .fitem, .form-group')) {
                        img.style.display = 'none';
                        if (parent !== img) {
                            parent.style.display = 'none';
                        }
                    }
                }
            }
        });

        // Hide native signup block — top chip handles it.
        qsa('.login-signup, .nxl-signup-fallback', host).forEach((el) => {
            el.style.display = 'none';
            el.setAttribute('aria-hidden', 'true');
        });

        qsa('a[href*="cookies"], .cookiesnotice, #cookiesnotice', host).forEach((el) => {
            const wrap = el.closest('.cookiesnotice, .login-extra, p, div') || el;
            wrap.classList.add('nxl-cookies');
        });
    };

    const relocate = (cfg, shell, shellMode) => {
        const host = qs('[data-region="nxl-form-host"]', shell);
        if (!host) {
            return;
        }

        // Re-check on every pass — notice can appear after first paint / container_end_all.
        const liveMode = resolveShellMode(cfg.mode || shellMode, cfg);
        if (liveMode === 'message') {
            applyMessageChrome(cfg, shell);
            moveNoticeContent(host);
            moveAlerts(host);
            tidyMessage(host);
            return;
        }

        if (!host.querySelector('form, input[name="username"], input[type="password"], .generalbox, .continuebutton')) {
            const block = findAuthBlock(cfg.mode || liveMode);
            if (!block) {
                host.innerHTML = '<p class="nxl-panel__sub">Could not find Moodle auth content.</p>';
                return;
            }
            let node = block;
            if (liveMode === 'login') {
                node = resolveLoginNode(block.tagName === 'FORM' ? block : (findLoginForm() || block));
            }
            if (node && !host.contains(node) &&
                !node.classList.contains('login-wrapper') &&
                !(liveMode === 'signup' && node.id === 'login')) {
                host.appendChild(node);
            }
            moveAlerts(host);
        }

        if (liveMode === 'signup') {
            tidySignup(host);
        } else if (liveMode === 'forgot') {
            tidyForgot(host);
            applyForgotChrome(cfg, shell, host);
        } else {
            collectExtras(host);
            tidyLogin(host);
            wrapFields(host);
            moveLanguage(shell, host);
            moveIdps(shell, host);
            ensureSignup(cfg, host);
        }
    };

    const init = (cfg) => {
        cfg = cfg || {};
        if (!document.body) {
            return;
        }
        cfg.mode = inferMode(cfg);
        let shellMode = resolveShellMode(cfg.mode, cfg);
        document.body.classList.add('nxl-active', 'nxl-page-' + cfg.mode);
        const shell = buildShell(cfg, shellMode);
        const run = () => {
            shellMode = resolveShellMode(cfg.mode, cfg);
            relocate(cfg, shell, shellMode);
        };
        run();
        setTimeout(run, 50);
        setTimeout(run, 300);
        setTimeout(run, 1000);
    };

    var run = function (cfg) {
        cfg = cfg || global.NEXLOGIN_CFG || {};
        if (!document.body) { return; }
        if (cfg.cssUrl && !document.querySelector('link[data-nxl-css]')) {
            var link = document.createElement('link');
            link.rel = 'stylesheet';
            link.href = cfg.cssUrl;
            link.setAttribute('data-nxl-css', '1');
            document.head.appendChild(link);
        }
        init(cfg);
    };
    global.NexLoginInline = run;

})(typeof window !== 'undefined' ? window : this);
