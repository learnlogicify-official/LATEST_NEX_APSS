/**
 * NexNav collapsible rail (starts collapsed) + scrub top-menu links.
 *
 * @module     local_nexnav/sidebar
 * @copyright  2026 Nex Academy
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
define([], function() {

    const STORAGE_KEY = 'nexnav_expanded';

    const prefixes = [
        '/local/learnlogic/',
        '/local/nexcodelab/',
        '/local/nexstack/',
        '/local/nexinterview/',
        '/local/nexcontest/',
        '/local/nexbattleground/',
        '/local/nexportfolio/',
        '/local/nexresume/',
        '/local/nexcourse/',
        '/local/nexreports/',
        '/local/nexailab/',
        '/local/nexqbank/',
        '/local/nexdashboard/leaderboard',
        '/local/nexpass/'
    ];

    const isNexHref = (href) => {
        if (!href) {
            return false;
        }
        return prefixes.some((p) => href.indexOf(p) !== -1);
    };

    const hideEl = (el) => {
        if (!el || el.getAttribute('data-nexnav-hidden') === '1') {
            return;
        }
        el.style.display = 'none';
        el.setAttribute('data-nexnav-hidden', '1');
    };

    const scrubTopNav = () => {
        // Entire primary / custom menus move to the left rail.
        document.querySelectorAll(
            '.primary-navigation, .moremenu, nav.moremenu, .custom-menu, .custom_menu, #carousel-nav'
        ).forEach(hideEl);

        document.querySelectorAll(
            '.navbar a[href], header.navbar a[href], .top-nav a[href], .main-navigation a[href]'
        ).forEach((a) => {
            const href = a.getAttribute('href') || '';
            const item = a.closest('li, .nav-item, .dropdown-item, .menu-item') || a;

            // Hide Nex plugin links that leaked into chrome.
            if (isNexHref(href)) {
                hideEl(item);
                return;
            }

            // Hide core primary destinations that now live in the rail.
            const cores = ['/my/courses.php', '/admin/search.php', '/my/index.php'];
            if (cores.some((p) => href.indexOf(p) !== -1)
                || /\/my\/?(\?|$)/.test(href)
                || /\/(\?|$|#)/.test(href) && a.closest('.primary-navigation, .moremenu')) {
                hideEl(item);
            }
        });
    };

    const setExpanded = (expanded) => {
        document.body.classList.toggle('nexnav-expanded', expanded);
        const btn = document.querySelector('[data-action="nexnav-toggle"]');
        if (btn) {
            btn.setAttribute('aria-expanded', expanded ? 'true' : 'false');
        }
        try {
            window.localStorage.setItem(STORAGE_KEY, expanded ? '1' : '0');
        } catch (e) {
            // Ignore.
        }
    };

    const init = () => {
        const rail = document.querySelector('[data-region="nexnav-rail"]');
        if (!rail) {
            return;
        }
        document.body.classList.add('nexnav-on');

        // Default: collapsed. Only expand if user previously chose expand.
        let expanded = false;
        try {
            expanded = window.localStorage.getItem(STORAGE_KEY) === '1';
        } catch (e) {
            expanded = false;
        }
        setExpanded(expanded);

        const toggle = rail.querySelector('[data-action="nexnav-toggle"]');
        if (toggle) {
            toggle.addEventListener('click', () => {
                setExpanded(!document.body.classList.contains('nexnav-expanded'));
            });
        }

        scrubTopNav();
        window.setTimeout(scrubTopNav, 400);
        window.setTimeout(scrubTopNav, 1200);
        const obs = new MutationObserver(() => scrubTopNav());
        obs.observe(document.body, {childList: true, subtree: true});
    };

    return {init: init};
});
