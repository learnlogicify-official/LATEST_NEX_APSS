<?php
// This file is part of Moodle - http://moodle.org/
/**
 * Nex app catalog for sidebar navigation.
 *
 * @package    local_nexnav
 * @copyright  2026 Nex Academy
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

namespace local_nexnav\local;

defined('MOODLE_INTERNAL') || die();

/**
 * Known Nex local plugins shown in the left nav.
 */
class catalog {

    /**
     * Path prefixes scrubbed from the top custom menu when NexNav is active.
     *
     * @return string[]
     */
    public static function scrub_prefixes(): array {
        return [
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
            '/local/nexpass/',
        ];
    }

    /**
     * Sidebar items. Only installed plugins the user can view are shown.
     *
     * Each row: component, relative url, label callback, optional capability.
     *
     * @return array<int,array{component:string,url:string,label:string,capability:?string,key:string}>
     */
    public static function items(): array {
        return [
            [
                'key' => 'leaderboard',
                'component' => 'local_nexdashboard',
                'url' => '/local/nexdashboard/leaderboard.php',
                'label' => static function () {
                    return get_string_manager()->string_exists('navleaderboard', 'local_nexdashboard')
                        ? get_string('navleaderboard', 'local_nexdashboard')
                        : 'Leaderboard';
                },
                'capability' => 'local/nexdashboard:view',
            ],
            [
                'key' => 'practice',
                'component' => 'local_learnlogic',
                'url' => '/local/learnlogic/index.php',
                'label' => static function () {
                    return get_string('pluginname', 'local_learnlogic');
                },
                'capability' => 'local/learnlogic:view',
            ],
            [
                'key' => 'codelab',
                'component' => 'local_nexcodelab',
                'url' => '/local/nexcodelab/index.php',
                'label' => static function () {
                    return get_string_manager()->string_exists('menuname', 'local_nexcodelab')
                        ? get_string('menuname', 'local_nexcodelab')
                        : get_string('pluginname', 'local_nexcodelab');
                },
                'capability' => 'local/nexcodelab:view',
            ],
            [
                'key' => 'stack',
                'component' => 'local_nexstack',
                'url' => '/local/nexstack/index.php',
                'label' => static function () {
                    return get_string_manager()->string_exists('menuname', 'local_nexstack')
                        ? get_string('menuname', 'local_nexstack')
                        : get_string('pluginname', 'local_nexstack');
                },
                'capability' => 'local/nexstack:view',
            ],
            [
                'key' => 'interview',
                'component' => 'local_nexinterview',
                'url' => '/local/nexinterview/index.php',
                'label' => static function () {
                    return get_string_manager()->string_exists('menuname', 'local_nexinterview')
                        ? get_string('menuname', 'local_nexinterview')
                        : get_string('pluginname', 'local_nexinterview');
                },
                'capability' => 'local/nexinterview:view',
            ],
            [
                'key' => 'contest',
                'component' => 'local_nexcontest',
                'url' => '/local/nexcontest/index.php',
                'label' => static function () {
                    return get_string('pluginname', 'local_nexcontest');
                },
                'capability' => 'local/nexcontest:view',
            ],
            [
                'key' => 'battleground',
                'component' => 'local_nexbattleground',
                'url' => '/local/nexbattleground/index.php',
                'label' => static function () {
                    return get_string('pluginname', 'local_nexbattleground');
                },
                'capability' => 'local/nexbattleground:view',
            ],
            [
                'key' => 'portfolio',
                'component' => 'local_nexportfolio',
                'url' => '/local/nexportfolio/index.php',
                'label' => static function () {
                    return get_string('pluginname', 'local_nexportfolio');
                },
                'capability' => 'local/nexportfolio:view',
            ],
            [
                'key' => 'resume',
                'component' => 'local_nexresume',
                'url' => '/local/nexresume/index.php',
                'label' => static function () {
                    return get_string('pluginname', 'local_nexresume');
                },
                'capability' => 'local/nexresume:view',
            ],
            [
                'key' => 'course',
                'component' => 'local_nexcourse',
                'url' => '/local/nexcourse/index.php',
                'label' => static function () {
                    return get_string('pluginname', 'local_nexcourse');
                },
                'capability' => 'local/nexcourse:view',
            ],
            [
                'key' => 'ailab',
                'component' => 'local_nexailab',
                'url' => '/local/nexailab/index.php',
                'label' => static function () {
                    return get_string_manager()->string_exists('menuname', 'local_nexailab')
                        ? get_string('menuname', 'local_nexailab')
                        : get_string('pluginname', 'local_nexailab');
                },
                'capability' => 'local/nexailab:view',
            ],
            [
                'key' => 'reports',
                'component' => 'local_nexreports',
                'url' => '/local/nexreports/index.php',
                'label' => static function () {
                    return get_string('pluginname', 'local_nexreports');
                },
                'capability' => null,
                'callback' => 'local_nexreports_can_access',
            ],
            [
                'key' => 'qbank',
                'component' => 'local_nexqbank',
                'url' => '/local/nexqbank/index.php',
                'label' => static function () {
                    return get_string_manager()->string_exists('navlabel', 'local_nexqbank')
                        ? get_string('navlabel', 'local_nexqbank')
                        : get_string('pluginname', 'local_nexqbank');
                },
                'capability' => null,
                'siteadmin' => true,
            ],
        ];
    }

    /**
     * Items visible to the current user.
     *
     * @return array
     */
    public static function visible_items(): array {
        $out = [];
        $context = \context_system::instance();
        foreach (self::items() as $item) {
            if (!self::plugin_available($item['component'])) {
                continue;
            }
            if (!empty($item['siteadmin']) && !is_siteadmin()) {
                continue;
            }
            $cb = $item['callback'] ?? null;
            if (is_string($cb) && function_exists($cb) && !$cb()) {
                continue;
            }
            $cap = $item['capability'] ?? null;
            if ($cap && !has_capability($cap, $context)) {
                continue;
            }
            $label = is_callable($item['label']) ? ($item['label'])() : (string) $item['label'];
            $out[] = [
                'key' => $item['key'],
                'component' => $item['component'],
                'url' => $item['url'],
                'label' => $label,
                'icon' => icons::for($item['key']),
            ];
        }
        return $out;
    }

    /**
     * @param string $component
     */
    public static function plugin_available(string $component): bool {
        global $CFG;
        if (!preg_match('/^local_([a-z0-9]+)$/', $component, $m)) {
            return false;
        }
        return file_exists($CFG->dirroot . '/local/' . $m[1] . '/version.php');
    }
}
