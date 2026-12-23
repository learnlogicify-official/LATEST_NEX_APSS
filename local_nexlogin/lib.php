<?php
// This file is part of Moodle - http://moodle.org/
/**
 * Library for local_nexlogin.
 *
 * @package    local_nexlogin
 * @copyright  2026 Nex Academy
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

defined('MOODLE_INTERNAL') || die();

/**
 * Whether NexLogin chrome is enabled.
 */
function local_nexlogin_enabled(): bool {
    $enabled = get_config('local_nexlogin', 'enable');
    return $enabled === false || $enabled === '' || (bool) $enabled;
}

/**
 * Cache-busted plugin file URL.
 */
function local_nexlogin_file_url(string $path): moodle_url {
    $rev = (int) (get_config('local_nexlogin', 'version') ?: time());
    return new moodle_url($path, ['v' => $rev]);
}

/**
 * Soft-normalise custom menu to avoid PHP 8 fatals in third-party plugins
 * (e.g. Edwiser Reports calling array_unshift on explode(null)).
 */
function local_nexlogin_normalise_custommenu(): void {
    global $CFG;
    if (!isset($CFG->custommenuitems) || $CFG->custommenuitems === null) {
        $CFG->custommenuitems = '';
    } else if (!is_string($CFG->custommenuitems)) {
        $CFG->custommenuitems = (string) $CFG->custommenuitems;
    }
}

/**
 * Runs at end of setup.php — earliest safe point to harden CFG.
 */
function local_nexlogin_after_config(): void {
    local_nexlogin_normalise_custommenu();
}

/**
 * Raw request path used when $PAGE is not ready yet.
 */
function local_nexlogin_request_haystack(): string {
    global $SCRIPT, $PAGE;

    $parts = [
        $SCRIPT ?? '',
        $_SERVER['REQUEST_URI'] ?? '',
        $_SERVER['SCRIPT_NAME'] ?? '',
        $_SERVER['PHP_SELF'] ?? '',
        $_SERVER['PATH_INFO'] ?? '',
        !empty($PAGE) ? (string) ($PAGE->pagetype ?? '') : '',
        !empty($PAGE) ? (string) ($PAGE->pagelayout ?? '') : '',
        !empty($PAGE) ? (string) ($PAGE->bodyid ?? '') : '',
    ];
    return strtolower(implode(' ', $parts));
}

/**
 * Detect Moodle auth pages (login / signup / forgot / confirm).
 */
function local_nexlogin_is_auth_page(): bool {
    global $PAGE;

    if (!empty($PAGE)) {
        $pagetype = (string) ($PAGE->pagetype ?? '');
        if (strpos($pagetype, 'login-') === 0) {
            return true;
        }
        if ((string) ($PAGE->pagelayout ?? '') === 'login') {
            return true;
        }
        $bodyid = (string) ($PAGE->bodyid ?? '');
        if (strpos($bodyid, 'page-login') === 0) {
            return true;
        }
    }

    $hay = local_nexlogin_request_haystack();
    foreach ([
        '/login/', 'login/index', 'login/signup', 'login/forgot', 'login/confirm',
        'login/verify', 'login-index', 'login-signup', 'login-forgot', 'login-confirm',
        'pagelayout-login', 'page-login',
    ] as $n) {
        if (strpos($hay, $n) !== false) {
            return true;
        }
    }
    return false;
}

/**
 * Skip Moodle exception pages.
 */
function local_nexlogin_is_error_page(): bool {
    global $PAGE;
    if (!empty($PAGE)) {
        $pagetype = (string) ($PAGE->pagetype ?? '');
        if ($pagetype !== '' && (strpos($pagetype, 'error') !== false || $pagetype === 'site-errors')) {
            return true;
        }
    }
    $hay = local_nexlogin_request_haystack();
    return strpos($hay, '/error/') !== false || strpos($hay, 'pagetype-error') !== false;
}

/**
 * @return string login|signup|forgot|confirm|message
 */
function local_nexlogin_page_mode(): string {
    $hay = local_nexlogin_request_haystack();
    if (strpos($hay, 'signup') !== false) {
        return 'signup';
    }
    if (strpos($hay, 'forgot') !== false || strpos($hay, 'forgotten') !== false) {
        return 'forgot';
    }
    if (strpos($hay, 'confirm') !== false) {
        return 'confirm';
    }
    if (strpos($hay, 'verify') !== false) {
        return 'message';
    }
    return 'login';
}

/**
 * Whether Moodle self-registration is configured.
 */
function local_nexlogin_signup_enabled(): bool {
    global $CFG;
    if (empty($CFG->registerauth)) {
        return false;
    }
    try {
        $authplugin = get_auth_plugin($CFG->registerauth);
        if (!$authplugin) {
            return false;
        }
        if (method_exists($authplugin, 'can_signup')) {
            return (bool) $authplugin->can_signup();
        }
        return true;
    } catch (\Throwable $e) {
        return !empty($CFG->registerauth);
    }
}

/**
 * Resolve a theme setting file URL if present.
 */
function local_nexlogin_theme_setting_url(\theme_config $theme, string $key): string {
    try {
        if (empty($theme->settings->$key) || !method_exists($theme, 'setting_file_url')) {
            return '';
        }
        $url = $theme->setting_file_url($key, $key);
        if (!$url) {
            return '';
        }
        return is_object($url) && method_exists($url, 'out')
            ? $url->out(false)
            : (string) $url;
    } catch (\Throwable $e) {
        return '';
    }
}

/**
 * Load RemUI (or current) theme config.
 */
function local_nexlogin_load_theme(): ?\theme_config {
    global $PAGE;

    $names = ['remui'];
    if (!empty($PAGE->theme) && !empty($PAGE->theme->name)) {
        array_unshift($names, $PAGE->theme->name);
    }
    foreach (array_values(array_unique($names)) as $name) {
        try {
            $theme = \theme_config::load($name);
            if ($theme) {
                return $theme;
            }
        } catch (\Throwable $e) {
            continue;
        }
    }
    return null;
}

/**
 * Bundled fallback mark (only if RemUI has no uploaded logos).
 */
function local_nexlogin_plugin_logo_url(): string {
    foreach (['ll-logo.png', 'learnlogicify-logo.png', 'll-mark.png', 'logo.png'] as $file) {
        $path = __DIR__ . '/pix/' . $file;
        if (is_readable($path)) {
            return local_nexlogin_file_url('/local/nexlogin/pix/' . $file)->out(false);
        }
    }
    return '';
}

/**
 * RemUI light-mode logo (logo → logomini → loginpanellogo).
 */
function local_nexlogin_resolve_logo_light_url(): string {
    $theme = local_nexlogin_load_theme();
    if ($theme) {
        foreach (['logo', 'logomini', 'loginpanellogo'] as $key) {
            $url = local_nexlogin_theme_setting_url($theme, $key);
            if ($url !== '') {
                return $url;
            }
        }
    }

    global $OUTPUT;
    try {
        if (!empty($OUTPUT) && method_exists($OUTPUT, 'get_logo_url')) {
            $core = $OUTPUT->get_logo_url(null, 240);
            if ($core instanceof moodle_url) {
                return $core->out(false);
            }
        }
    } catch (\Throwable $e) {
        // continue
    }

    return local_nexlogin_plugin_logo_url();
}

/**
 * RemUI dark-mode logo (darkmodelogo → darkmodelogomini → light fallback).
 */
function local_nexlogin_resolve_logo_dark_url(): string {
    $theme = local_nexlogin_load_theme();
    if ($theme) {
        foreach (['darkmodelogo', 'darkmodelogomini'] as $key) {
            $url = local_nexlogin_theme_setting_url($theme, $key);
            if ($url !== '') {
                return $url;
            }
        }
    }
    return local_nexlogin_resolve_logo_light_url();
}

/**
 * Default logo for the light login panel — RemUI light logo.
 */
function local_nexlogin_resolve_logo_url(): string {
    return local_nexlogin_resolve_logo_light_url();
}

/**
 * Whether NexLogin should inject chrome on this request.
 */
function local_nexlogin_should_apply(): bool {
    return local_nexlogin_enabled()
        && local_nexlogin_is_auth_page()
        && !local_nexlogin_is_error_page();
}

/**
 * Config array passed to the browser.
 */
function local_nexlogin_js_config(): array {
    global $CFG;

    $brand = trim((string) (get_config('local_nexlogin', 'brandname') ?: ''));
    if ($brand === '' || strcasecmp($brand, 'Nex Academy') === 0 || strcasecmp($brand, 'NexAcademy') === 0) {
        $brand = get_string('brandname_default', 'local_nexlogin');
    }
    $tagline = trim((string) (get_config('local_nexlogin', 'tagline')
        ?: get_string('tagline_default', 'local_nexlogin')));
    $showcaseTitle = trim((string) (get_config('local_nexlogin', 'showcase_title') ?: ''));
    if ($showcaseTitle === '' || stripos($showcaseTitle, 'Nex Academy') !== false ||
        stripos($showcaseTitle, 'Practice, Interview & Learn') !== false ||
        stripos($showcaseTitle, 'Master DSA') !== false) {
        $showcaseTitle = get_string('showcase_title_default', 'local_nexlogin');
    }
    $showcaseSub = trim((string) (get_config('local_nexlogin', 'showcase_sub') ?: ''));
    if ($showcaseSub === '' ||
        stripos($showcaseSub, 'Nex Academy') !== false ||
        stripos($showcaseSub, 'modern learners') !== false ||
        stripos($showcaseSub, 'serious learners') !== false ||
        stripos($showcaseSub, 'NexResume') === false ||
        stripos($showcaseSub, 'NexBattleground') === false ||
        stripos($showcaseSub, 'NexPortfolio') === false) {
        $showcaseSub = get_string('showcase_sub_default', 'local_nexlogin');
    }

    return [
        'mode' => local_nexlogin_page_mode(),
        'signupEnabled' => local_nexlogin_signup_enabled(),
        'brand' => $brand,
        'tagline' => $tagline,
        'showcaseTitle' => $showcaseTitle,
        'showcaseSub' => $showcaseSub,
        'showcaseCards' => [
            ['text' => get_string('card_working', 'local_nexlogin'), 'status' => 'working'],
            ['text' => get_string('card_done_1', 'local_nexlogin'), 'status' => 'done'],
            ['text' => get_string('card_done_2', 'local_nexlogin'), 'status' => 'done'],
            ['text' => get_string('card_done_3', 'local_nexlogin'), 'status' => 'done'],
            ['text' => get_string('card_done_4', 'local_nexlogin'), 'status' => 'done'],
            ['text' => get_string('card_done_5', 'local_nexlogin'), 'status' => 'done'],
        ],
        'logoUrl' => local_nexlogin_resolve_logo_light_url(),
        'logoUrlDark' => local_nexlogin_resolve_logo_dark_url(),
        'wwwroot' => rtrim($CFG->wwwroot, '/'),
        'cssUrl' => local_nexlogin_file_url('/local/nexlogin/styles.css')->out(false),
        'homeUrl' => (new moodle_url('/'))->out(false),
        'loginUrl' => (new moodle_url('/login/index.php'))->out(false),
        'signupUrl' => (new moodle_url('/login/signup.php'))->out(false),
        'forgotUrl' => (new moodle_url('/login/forgot_password.php'))->out(false),
        'strings' => [
            'headingLogin' => get_string('heading_login', 'local_nexlogin'),
            'headingSignup' => get_string('heading_signup', 'local_nexlogin'),
            'headingForgot' => get_string('heading_forgot', 'local_nexlogin'),
            'headingSetPassword' => get_string('heading_setpassword', 'local_nexlogin'),
            'headingConfirm' => get_string('heading_confirm', 'local_nexlogin'),
            'headingMessage' => get_string('heading_message', 'local_nexlogin'),
            'subLogin' => get_string('sub_login', 'local_nexlogin'),
            'subSignup' => get_string('sub_signup', 'local_nexlogin'),
            'subForgot' => get_string('sub_forgot', 'local_nexlogin'),
            'subSetPassword' => get_string('sub_setpassword', 'local_nexlogin'),
            'subConfirm' => get_string('sub_confirm', 'local_nexlogin'),
            'subMessage' => get_string('sub_message', 'local_nexlogin'),
            'notMember' => get_string('not_member', 'local_nexlogin'),
            'alreadyMember' => get_string('already_member', 'local_nexlogin'),
            'signupLink' => get_string('signup_link', 'local_nexlogin'),
            'loginLink' => get_string('login_link', 'local_nexlogin'),
            'backToLogin' => get_string('back_to_login', 'local_nexlogin'),
            'createAccount' => get_string('create_account', 'local_nexlogin'),
            'orContinue' => get_string('or_continue', 'local_nexlogin'),
            'legal' => get_string('legal', 'local_nexlogin'),
            'privacy' => get_string('privacy', 'local_nexlogin'),
        ],
    ];
}

/**
 * Attach CSS/JS via Moodle requires API.
 */
function local_nexlogin_bootstrap(): void {
    global $PAGE;

    static $done = false;
    if ($done || !local_nexlogin_should_apply()) {
        return;
    }
    if (empty($PAGE) || !method_exists($PAGE, 'requires')) {
        return;
    }

    local_nexlogin_normalise_custommenu();
    $done = true;
    $PAGE->add_body_class('nxl-active');

    try {
        $PAGE->requires->css(local_nexlogin_file_url('/local/nexlogin/fonts.css'));
        $PAGE->requires->css(local_nexlogin_file_url('/local/nexlogin/styles.css'));
    } catch (\Throwable $e) {
        // Fall through — head HTML still loads CSS.
    }

    try {
        $PAGE->requires->js_call_amd('local_nexlogin/login', 'init', [local_nexlogin_js_config()]);
    } catch (\Throwable $e) {
        // Footer inline script is the fallback.
    }
}

/**
 * Critical head HTML (anti-FOUC + config + early script).
 */
function local_nexlogin_head_html(): string {
    if (!local_nexlogin_should_apply()) {
        return '';
    }

    $cfg = local_nexlogin_js_config();
    $css = htmlspecialchars($cfg['cssUrl'], ENT_QUOTES);
    $fonts = htmlspecialchars(
        local_nexlogin_file_url('/local/nexlogin/fonts.css')->out(false),
        ENT_QUOTES
    );
    $json = json_encode($cfg, JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE);
    if ($json === false) {
        $json = '{}';
    }
    $inlinejs = htmlspecialchars(
        local_nexlogin_file_url('/local/nexlogin/amd/src/login-inline.js')->out(false),
        ENT_QUOTES
    );

    $critical = <<<'CSS'
html.nxl-pending,html.nxl-pending body{background:#eef1f6!important}
html.nxl-pending body.pagelayout-login #page,
html.nxl-pending body.pagelayout-login #page-wrapper,
html.nxl-pending body.pagelayout-login #region-main,
html.nxl-pending body.path-login #page,
html.nxl-pending body.path-login #page-wrapper,
html.nxl-pending body.path-login #region-main,
html.nxl-pending body#page-login-index #page,
html.nxl-pending body#page-login-signup #page,
html.nxl-pending body#page-login-forgot_password #page,
html.nxl-pending body#page-login-confirm #page{opacity:0!important;visibility:hidden!important;pointer-events:none!important}
#nxl-splash{position:fixed;inset:0;z-index:4500;background:#eef1f6}
body.nxl-shell-ready #nxl-splash{display:none!important}
CSS;

    return '<script>document.documentElement.classList.add("nxl-pending");</script>' .
        '<style id="nxl-critical">' . $critical . '</style>' .
        '<link rel="stylesheet" href="' . $fonts . '">' .
        '<link rel="stylesheet" href="' . $css . '">' .
        '<script>window.NEXLOGIN_CFG = ' . $json . ';</script>' .
        '<script src="' . $inlinejs . '" defer></script>';
}

/**
 * Splash overlay at top of body.
 */
function local_nexlogin_top_html(): string {
    if (!local_nexlogin_should_apply()) {
        return '';
    }
    return '<div id="nxl-splash" aria-hidden="true"></div>';
}

/**
 * Footer bootstrap fallback.
 */
function local_nexlogin_footer_html(): string {
    if (!local_nexlogin_should_apply()) {
        return '';
    }

    $cfg = local_nexlogin_js_config();
    $json = json_encode($cfg, JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE);
    if ($json === false) {
        $json = '{}';
    }

    $inline = <<<'JS'
(function () {
  if (window.__nexloginBooted) { return; }
  window.__nexloginBooted = true;
  var cfg = window.NEXLOGIN_CFG || __CFG__;
  function boot() {
    try {
      if (window.NexLoginInline) { window.NexLoginInline(cfg); return; }
      if (window.require) {
        window.require(['local_nexlogin/login'], function (m) {
          if (m && m.init) { m.init(cfg); }
          else if (window.NexLoginInline) { window.NexLoginInline(cfg); }
        }, function () {
          if (window.NexLoginInline) { window.NexLoginInline(cfg); }
        });
        return;
      }
    } catch (e) {}
    if (window.NexLoginInline) { window.NexLoginInline(cfg); }
  }
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else { boot(); }
})();
JS;
    $inline = str_replace('__CFG__', $json, $inline);
    return '<script>' . $inline . '</script>';
}

/**
 * Legacy callbacks.
 */
function local_nexlogin_before_http_headers(): void {
    if (local_nexlogin_enabled() && local_nexlogin_is_auth_page()) {
        local_nexlogin_normalise_custommenu();
    }
    local_nexlogin_bootstrap();
}

/**
 * Legacy footer callback.
 */
function local_nexlogin_before_footer(): void {
    local_nexlogin_bootstrap();
}
