<?php
// This file is part of Moodle - http://moodle.org/
/**
 * Best-effort CPU/RSS measurement via a Jobe python3 /usr/bin/time probe.
 *
 * Stock Jobe does not return resource metrics. Public jobe2 ships gcc + /usr/bin/time
 * in the python3 environment, so we can wrap a compile/run and parse stderr.
 *
 * @package    local_learnlogic
 * @copyright  2026 Nex Academy
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

namespace local_learnlogic\local;

defined('MOODLE_INTERNAL') || die();

/**
 * Measure runtime/memory of student source on Jobe.
 */
class jobe_metrics {

    /** Marker line emitted by the probe on stderr. */
    public const METRICS_PREFIX = '__LL_METRICS__';

    /** When true, patched jobesandbox wraps runs with /usr/bin/time. */
    private static bool $wrapenabled = false;

    /**
     * Enable jobesandbox resource wrapping for the current request (NexPractice only).
     */
    public static function enable_wrap(): void {
        self::$wrapenabled = true;
    }

    /**
     * Disable jobesandbox resource wrapping.
     */
    public static function disable_wrap(): void {
        self::$wrapenabled = false;
    }

    /**
     * @return bool
     */
    public static function is_wrap_enabled(): bool {
        return self::$wrapenabled;
    }

    /**
     * Run a resource probe for the given source.
     *
     * @param string $language UI / sandbox language key (python3, c, cpp, java, …)
     * @param string $code Student source
     * @param string $stdin Sample stdin (may be empty)
     * @return array{runtimeMs:int,runtime:string,memory:string,cpuSec:float,wallSec:float,memKb:int}|null
     */
    public static function measure(string $language, string $code, string $stdin = ''): ?array {
        $language = strtolower(trim($language));
        if ($code === '' || !self::supports_language($language)) {
            return null;
        }

        $host = trim((string) get_config('qtype_coderunner', 'jobe_host'));
        if ($host === '') {
            $host = 'http://jobe2.cosc.canterbury.ac.nz';
        }
        $host = rtrim($host, '/');
        if (strpos($host, 'http') !== 0) {
            $host = 'http://' . $host;
        }
        $apikey = (string) get_config('qtype_coderunner', 'jobe_apikey');

        $probe = self::build_probe_source($language, $code);
        if ($probe === null) {
            return null;
        }

        if ($stdin !== '' && substr($stdin, -1) !== "\n") {
            $stdin .= "\n";
        }

        $runspec = [
            'language_id' => 'python3',
            'sourcecode' => $probe,
            'sourcefilename' => 'll_metrics_probe.py',
            'input' => $stdin,
            'file_list' => [],
            'parameters' => [
                'cputime' => 12,
                'memorylimit' => 1024,
            ],
        ];

        $url = $host . '/jobe/index.php/restapi/runs';
        $headers = [
            'Content-Type: application/json; charset=utf-8',
            'Accept: application/json',
        ];
        if ($apikey !== '') {
            $headers[] = 'X-API-KEY: ' . $apikey;
        }

        $payload = json_encode(['run_spec' => $runspec]);
        if ($payload === false) {
            return null;
        }

        $ch = curl_init($url);
        if ($ch === false) {
            return null;
        }
        curl_setopt_array($ch, [
            CURLOPT_POST => true,
            CURLOPT_POSTFIELDS => $payload,
            CURLOPT_HTTPHEADER => $headers,
            CURLOPT_RETURNTRANSFER => true,
            CURLOPT_TIMEOUT => 45,
            CURLOPT_CONNECTTIMEOUT => 10,
        ]);
        $raw = curl_exec($ch);
        $http = (int) curl_getinfo($ch, CURLINFO_HTTP_CODE);
        curl_close($ch);

        if ($raw === false || ($http !== 200 && $http !== 203)) {
            return null;
        }

        $resp = json_decode($raw);
        if (!is_object($resp)) {
            return null;
        }

        $stderr = (string) ($resp->stderr ?? '');
        $parsed = self::parse_metrics_line($stderr);
        if ($parsed === null) {
            return null;
        }

        $runtimeMs = max(1, (int) round($parsed['cpuSec'] * 1000));
        $memKb = (int) $parsed['memKb'];
        $memory = $memKb > 0
            ? number_format($memKb / 1024, 1, '.', '') . ' MB'
            : '';

        return [
            'runtimeMs' => $runtimeMs,
            'runtime' => $runtimeMs . ' ms',
            'memory' => $memory,
            'cpuSec' => $parsed['cpuSec'],
            'wallSec' => $parsed['wallSec'],
            'memKb' => $memKb,
        ];
    }

    /**
     * @param string $language
     * @return bool
     */
    public static function supports_language(string $language): bool {
        $language = strtolower(trim($language));
        return in_array($language, [
            'python', 'python3', 'py',
            'c',
            'cpp', 'c++', 'cplusplus',
            'java',
            'javascript', 'js', 'nodejs', 'node',
            'php',
        ], true);
    }

    /**
     * Parse __LL_METRICS__ cpu_sec=… wall_sec=… mem_kb=… from stderr.
     *
     * @param string $stderr
     * @return array{cpuSec:float,wallSec:float,memKb:int}|null
     */
    public static function parse_metrics_line(string $stderr): ?array {
        if (!preg_match(
            '/' . preg_quote(self::METRICS_PREFIX, '/') .
            '\s+cpu_sec=([\d.]+)\s+wall_sec=([\d.]+)\s+mem_kb=(\d+)/',
            $stderr,
            $m
        )) {
            return null;
        }
        return [
            'cpuSec' => (float) $m[1],
            'wallSec' => (float) $m[2],
            'memKb' => (int) $m[3],
        ];
    }

    /**
     * Build a python3 probe that writes, optionally compiles, and times the student program.
     *
     * @param string $language
     * @param string $code
     * @param array $sandboxparams Optional compileargs/linkargs/interpreterargs from CodeRunner
     * @return string|null Python source for the probe
     */
    public static function build_probe_source(string $language, string $code, array $sandboxparams = []): ?string {
        $spec = self::language_spec($language, $code);
        if ($spec === null) {
            return null;
        }

        // Honour CodeRunner/Jobe compile/link flags inside the probe compile step.
        if ($spec['compile'] !== null) {
            $compileargs = [];
            if (!empty($sandboxparams['compileargs']) && is_array($sandboxparams['compileargs'])) {
                $compileargs = array_values($sandboxparams['compileargs']);
            }
            $linkargs = [];
            if (!empty($sandboxparams['linkargs']) && is_array($sandboxparams['linkargs'])) {
                $linkargs = array_values($sandboxparams['linkargs']);
            }
            if ($compileargs || $linkargs) {
                // Typical Jobe C: [compiler, ...compileargs, -o, out, src, ...linkargs]
                $compiler = $spec['compile'][0];
                $outfile = null;
                $srcfile = $spec['write'];
                $n = count($spec['compile']);
                for ($i = 1; $i < $n - 1; $i++) {
                    if ($spec['compile'][$i] === '-o' && isset($spec['compile'][$i + 1])) {
                        $outfile = $spec['compile'][$i + 1];
                        break;
                    }
                }
                if ($outfile === null) {
                    $outfile = 'sol';
                }
                $spec['compile'] = array_merge(
                    [$compiler],
                    $compileargs,
                    ['-o', $outfile, $srcfile],
                    $linkargs
                );
            }
        }

        $srcLiteral = json_encode($code, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
        $writeAs = json_encode($spec['write'], JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
        $compile = $spec['compile'] === null
            ? 'None'
            : json_encode($spec['compile'], JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
        $run = json_encode($spec['run'], JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);

        // JSON string/array literals are valid Python literals.
        return <<<PY
# __LL_PROBE_V1__
import subprocess, sys
SRC = {$srcLiteral}
WRITE_AS = {$writeAs}
COMPILE = {$compile}
RUN = {$run}

with open(WRITE_AS, "w", encoding="utf-8") as f:
    f.write(SRC)

if COMPILE is not None:
    c = subprocess.run(COMPILE, capture_output=True)
    if c.returncode != 0:
        sys.stderr.buffer.write(b"__LL_CMPFAIL__\\n")
        if c.stderr:
            sys.stderr.buffer.write(c.stderr)
        if c.stdout:
            sys.stderr.buffer.write(c.stdout)
        sys.exit(0)

cmd = ["/usr/bin/time", "-f", "__LL_METRICS__ cpu_sec=%U wall_sec=%e mem_kb=%M", "--"] + RUN
p = subprocess.run(cmd, stdin=sys.stdin)
sys.exit(p.returncode)
PY;
    }

    /**
     * Spec used by CodeRunner jobesandbox wrap (same layout).
     *
     * @param string $language
     * @param string $code
     * @param string $progname Preferred write name from sandbox (may be empty)
     * @return array{write:string,compile:?array,run:array}|null
     */
    public static function language_spec_public(string $language, string $code, string $progname = ''): ?array {
        return self::language_spec($language, $code, $progname);
    }

    /**
     * @param string $language
     * @param string $code
     * @param string $progname
     * @return array{write:string,compile:?array,run:array}|null
     */
    private static function language_spec(string $language, string $code, string $progname = ''): ?array {
        $language = strtolower(trim($language));
        switch ($language) {
            case 'python':
            case 'python3':
            case 'py':
                $write = ($progname !== '' && str_ends_with($progname, '.py')) ? $progname : 'sol.py';
                return [
                    'write' => $write,
                    'compile' => null,
                    'run' => ['python3', $write],
                ];
            case 'c':
                return [
                    'write' => 'sol.c',
                    'compile' => ['gcc', '-O2', '-std=c11', '-o', 'sol', 'sol.c'],
                    'run' => ['./sol'],
                ];
            case 'cpp':
            case 'c++':
            case 'cplusplus':
                return [
                    'write' => 'sol.cpp',
                    'compile' => ['g++', '-O2', '-std=c++17', '-o', 'sol', 'sol.cpp'],
                    'run' => ['./sol'],
                ];
            case 'java':
                $main = self::guess_java_main($code);
                if ($progname !== '' && preg_match('/^([A-Za-z_][A-Za-z0-9_]*)\.java$/', $progname, $m)) {
                    $main = $m[1];
                }
                $file = $main . '.java';
                // Match CodeRunner/Jobe Java practice: default 1GB CompressedClassSpace
                // fails under typical Jobe cgroup memory limits.
                return [
                    'write' => $file,
                    'compile' => [
                        'javac',
                        '-J-Xms8m',
                        '-J-Xmx128m',
                        '-J-XX:CompressedClassSpaceSize=64m',
                        $file,
                    ],
                    'run' => [
                        'java',
                        '-Xms8m',
                        '-Xmx256m',
                        '-Xss512k',
                        '-XX:CompressedClassSpaceSize=64m',
                        '-XX:MaxMetaspaceSize=128m',
                        '-XX:ActiveProcessorCount=1',
                        $main,
                    ],
                ];
            case 'javascript':
            case 'js':
            case 'nodejs':
            case 'node':
                return [
                    'write' => 'sol.js',
                    'compile' => null,
                    'run' => ['nodejs', 'sol.js'],
                ];
            case 'php':
                return [
                    'write' => 'sol.php',
                    'compile' => null,
                    'run' => ['php', 'sol.php'],
                ];
            default:
                return null;
        }
    }

    /**
     * @param string $code
     * @return string
     */
    public static function guess_java_main(string $code): string {
        if (preg_match('/public\s+class\s+([A-Za-z_][A-Za-z0-9_]*)/', $code, $m)) {
            return $m[1];
        }
        if (preg_match('/\bclass\s+([A-Za-z_][A-Za-z0-9_]*)/', $code, $m)) {
            return $m[1];
        }
        return 'Main';
    }
}
