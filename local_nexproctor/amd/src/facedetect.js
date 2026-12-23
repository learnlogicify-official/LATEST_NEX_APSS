/**
 * NexProctor face engine — MediaPipe Face Detector (BlazeFace short-range).
 *
 * Loads locally shipped @mediapipe/tasks-vision wasm + model (no third-party API).
 * Same public API as before: init / detect / countFaces.
 *
 * @module local_nexproctor/facedetect
 */
define(['core/config'], function(Config) {

    const HISTORY_LEN = 5;
    // MediaPipe scores are 0..1 — tuned for typical laptop webcams.
    const PRESENCE_SCORE = 0.42;
    // Second face must be clearly confident (ghosts / reflections / double-box are lower).
    const MULTI_SCORE = 0.72;
    // Second face must be a real share of the frame (not a tiny mirror / poster).
    const MULTI_AREA = 0.045;
    // Centres must be well separated (same-face double detections are usually closer).
    const MULTI_SEP = 0.42;

    const state = {
        ready: false,
        failed: false,
        loading: null,
        detector: null,
        lastCount: 0,
        lastFaces: [],
        history: [],
        lastTs: 0,
        lastVideoTime: -1
    };

    const assetBase = function() {
        return Config.wwwroot + '/local/nexproctor/js/mediapipe';
    };

    const resetHistory = function() {
        state.history = [];
        state.lastCount = 0;
        state.lastFaces = [];
        state.lastVideoTime = -1;
    };

    const mergeNearby = function(faces) {
        if (faces.length < 2) {
            return faces;
        }
        const sorted = faces.slice().sort(function(a, b) {
            return b.score - a.score;
        });
        const kept = [];
        sorted.forEach(function(f) {
            const cx = f.x + f.width / 2;
            const cy = f.y + f.height / 2;
            const dup = kept.some(function(k) {
                const kx = k.x + k.width / 2;
                const ky = k.y + k.height / 2;
                const dist = Math.hypot(cx - kx, cy - ky);
                // Aggressive merge — BlazeFace often emits two boxes on one person.
                const lim = 0.75 * Math.max(f.width, k.width, f.height, k.height);
                return dist < lim;
            });
            if (!dup) {
                kept.push(f);
            }
        });
        return kept;
    };

    /**
     * Temporal smoothing. Prefers single face; multi needs strong consensus.
     * Never lets a couple of ghost "2" frames beat clear 0/1 evidence.
     *
     * @param {number} raw
     * @return {number}
     */
    const stabilize = function(raw) {
        state.history.push(raw);
        if (state.history.length > HISTORY_LEN) {
            state.history.shift();
        }
        const counts = {0: 0, 1: 0, 2: 0};
        state.history.forEach(function(n) {
            const k = n >= 2 ? 2 : n;
            counts[k]++;
        });
        // Clear majority single face.
        if (counts[1] >= Math.ceil(state.history.length / 2)) {
            return 1;
        }
        // Mostly empty → no face (before multi, so mixed 0/2 doesn't become multi).
        if (counts[0] >= 3) {
            return 0;
        }
        // Multi only with strong agreement (3 of last 5).
        if (counts[2] >= 3) {
            return 2;
        }
        // Inconclusive: never stick on multi; prefer last non-multi or 0.
        if (state.lastCount === 2) {
            return counts[1] > 0 ? 1 : 0;
        }
        return state.lastCount;
    };

    const nextTimestamp = function() {
        let ts = performance.now();
        if (ts <= state.lastTs) {
            ts = state.lastTs + 1;
        }
        state.lastTs = ts;
        return ts;
    };

    /**
     * Load MediaPipe ESM in environments where .mjs MIME / tunnels break import().
     * Tries .js then .mjs, then fetch→blob URL (forces text/javascript).
     *
     * @param {string} base
     * @return {Promise<object>}
     */
    const loadVisionModule = async function(base) {
        const bust = (Config.jsrev != null && Config.jsrev !== '')
            ? ('?v=' + encodeURIComponent(String(Config.jsrev)))
            : '';
        const candidates = [
            base + '/vision_bundle.js' + bust,
            base + '/vision_bundle.mjs' + bust
        ];
        let lastErr = null;

        for (let i = 0; i < candidates.length; i++) {
            try {
                return await import(candidates[i]);
            } catch (e) {
                lastErr = e;
            }
        }

        for (let i = 0; i < candidates.length; i++) {
            const url = candidates[i];
            try {
                const res = await fetch(url, {
                    credentials: 'same-origin',
                    cache: 'force-cache'
                });
                if (!res.ok) {
                    throw new Error('HTTP ' + res.status + ' loading ' + url);
                }
                const ct = (res.headers.get('content-type') || '').toLowerCase();
                const text = await res.text();
                if (ct.indexOf('html') !== -1 || /^\s*</.test(text)) {
                    throw new Error('Got HTML instead of MediaPipe JS from ' + url);
                }
                const blobUrl = URL.createObjectURL(new Blob([text], {type: 'text/javascript'}));
                try {
                    return await import(blobUrl);
                } finally {
                    window.setTimeout(function() {
                        URL.revokeObjectURL(blobUrl);
                    }, 120000);
                }
            } catch (e) {
                lastErr = e;
            }
        }

        throw lastErr || new Error('MediaPipe vision bundle failed to load');
    };

    /**
     * @param {object} visionMod
     * @param {string} base
     * @param {string} delegate GPU|CPU
     * @return {Promise<object>}
     */
    const createDetector = function(visionMod, base, delegate) {
        const FilesetResolver = visionMod.FilesetResolver;
        const FaceDetector = visionMod.FaceDetector;
        if (!FilesetResolver || !FaceDetector) {
            return Promise.reject(new Error('MediaPipe FaceDetector export missing'));
        }
        return FilesetResolver.forVisionTasks(base + '/wasm').then(function(fileset) {
            return FaceDetector.createFromOptions(fileset, {
                baseOptions: {
                    modelAssetPath: base + '/blaze_face_short_range.tflite',
                    delegate: delegate
                },
                runningMode: 'VIDEO',
                minDetectionConfidence: PRESENCE_SCORE,
                minSuppressionThreshold: 0.45
            });
        });
    };

    /**
     * Load MediaPipe FaceDetector from plugin assets.
     * @return {Promise<boolean>}
     */
    const init = function() {
        if (state.ready && state.detector) {
            return Promise.resolve(true);
        }
        if (state.loading) {
            return state.loading;
        }

        const base = assetBase();
        state.loading = loadVisionModule(base)
            .then(function(visionMod) {
                return createDetector(visionMod, base, 'GPU').catch(function(gpuErr) {
                    // eslint-disable-next-line no-console
                    console.warn('NexProctor MediaPipe GPU init failed, retrying CPU', gpuErr);
                    return createDetector(visionMod, base, 'CPU');
                });
            })
            .then(function(detector) {
                state.detector = detector;
                state.ready = true;
                state.failed = false;
                state.loading = null;
                resetHistory();
                return true;
            })
            .catch(function(err) {
                state.loading = null;
                state.ready = false;
                state.failed = true;
                // eslint-disable-next-line no-console
                console.warn('NexProctor MediaPipe face init failed', err);
                return false;
            });

        return state.loading;
    };

    /**
     * Raw face count for one frame (no temporal smoothing).
     *
     * @param {HTMLVideoElement|HTMLCanvasElement} video
     * @return {Promise<{count: number, faces: Array}>}
     */
    const detectRaw = async function(video) {
        await init();
        if (!state.ready || !state.detector || !video || !video.videoWidth) {
            return {count: -2, faces: []};
        }

        // Skip duplicate video frames.
        if (typeof video.currentTime === 'number' && video.currentTime === state.lastVideoTime) {
            return {count: state.lastCount, faces: state.lastFaces.slice()};
        }
        if (typeof video.currentTime === 'number') {
            state.lastVideoTime = video.currentTime;
        }

        let result;
        try {
            result = state.detector.detectForVideo(video, nextTimestamp());
        } catch (e) {
            // eslint-disable-next-line no-console
            console.warn('NexProctor MediaPipe detect failed', e);
            return {count: -1, faces: []};
        }

        const vw = video.videoWidth || 1;
        const vh = video.videoHeight || 1;
        const frameArea = vw * vh;
        const dets = (result && result.detections) ? result.detections : [];

        let faces = [];
        dets.forEach(function(d) {
            const box = d.boundingBox || {};
            const score = (d.categories && d.categories[0] && d.categories[0].score != null)
                ? d.categories[0].score
                : (d.categories && d.categories[0] && d.categories[0].confidence) || 0;
            const x = box.originX != null ? box.originX : (box.x || 0);
            const y = box.originY != null ? box.originY : (box.y || 0);
            const w = box.width || 0;
            const h = box.height || 0;
            if (score < PRESENCE_SCORE || w <= 0 || h <= 0) {
                return;
            }
            const areaFrac = (w * h) / frameArea;
            // Drop tiny background faces (e.g. on a second monitor).
            if (areaFrac < 0.015 || Math.min(w, h) < 0.06 * Math.min(vw, vh)) {
                return;
            }
            faces.push({
                x: x,
                y: y,
                width: w,
                height: h,
                score: score
            });
        });

        faces = mergeNearby(faces);

        let count = faces.length;
        if (count >= 2) {
            faces.sort(function(a, b) {
                return b.score - a.score;
            });
            const primary = faces[0];
            const strong = faces.filter(function(f) {
                const areaFrac = (f.width * f.height) / frameArea;
                // Second person: high confidence, large enough, not much weaker than primary.
                return f.score >= MULTI_SCORE
                    && areaFrac >= MULTI_AREA
                    && f.score >= primary.score * 0.85;
            });
            strong.sort(function(a, b) {
                return b.score - a.score;
            });
            if (strong.length < 2) {
                count = 1;
                faces = [primary];
            } else {
                const a = strong[0];
                const b = strong[1];
                const ax = a.x + a.width / 2;
                const ay = a.y + a.height / 2;
                const bx = b.x + b.width / 2;
                const by = b.y + b.height / 2;
                const sep = Math.hypot(ax - bx, ay - by);
                if (sep < MULTI_SEP * Math.min(vw, vh)) {
                    count = 1;
                    faces = [a];
                } else {
                    count = 2;
                    faces = strong.slice(0, 2);
                }
            }
        } else if (count === 1) {
            faces = faces.slice(0, 1);
        }

        return {count: count, faces: faces};
    };

    /**
     * @param {HTMLVideoElement|HTMLCanvasElement} video
     * @return {Promise<{count: number, faces: Array}>}
     */
    const detect = async function(video) {
        if (state.failed) {
            return {count: -1, faces: []};
        }
        const raw = await detectRaw(video);
        if (raw.count < 0) {
            return raw;
        }
        const count = stabilize(raw.count);
        state.lastFaces = raw.faces;
        state.lastCount = count;
        return {count: count, faces: raw.faces};
    };

    /**
     * @param {HTMLVideoElement} video
     * @return {Promise<number>}
     */
    const countFaces = async function(video) {
        const res = await detect(video);
        return res.count;
    };

    /**
     * Multi-frame face verification for preflight (reduces false negatives / false multi).
     * Uses raw per-frame counts (no sticky stabilize) and majority vote.
     *
     * @param {HTMLVideoElement} video
     * @param {number} samples
     * @return {Promise<number>} 1 = ok, 0 = no face, 2 = multi, -1 = engine failed
     */
    const verifySingleFace = async function(video, samples) {
        samples = samples || 6;
        if (!video) {
            return 0;
        }
        const ok = await init();
        if (!ok || state.failed) {
            return -1;
        }
        resetHistory();
        await new Promise(function(r) {
            window.setTimeout(r, 700);
        });
        const counts = {0: 0, 1: 0, 2: 0};
        let fails = 0;
        for (let i = 0; i < samples; i++) {
            // Nudge currentTime skip so we get fresh frames.
            state.lastVideoTime = -1;
            const raw = await detectRaw(video);
            if (raw.count < 0) {
                fails++;
            } else {
                counts[raw.count >= 2 ? 2 : raw.count]++;
            }
            await new Promise(function(r) {
                window.setTimeout(r, 280);
            });
        }
        if (fails >= samples) {
            return -1;
        }
        // Prefer single face whenever it shows up clearly.
        if (counts[1] >= 2) {
            return 1;
        }
        if (counts[0] >= Math.ceil(samples * 0.5)) {
            return 0;
        }
        // Multi only if it dominates and we barely saw a single face.
        if (counts[2] >= 3 && counts[1] === 0) {
            return 2;
        }
        // Ambiguous ghost multi → treat as single if any single vote, else no face.
        if (counts[1] > 0) {
            return 1;
        }
        return 0;
    };

    return {
        init: init,
        detect: detect,
        countFaces: countFaces,
        verifySingleFace: verifySingleFace,
        resetHistory: resetHistory,
        isReady: function() {
            return !!state.ready && !!state.detector && !state.failed;
        },
        isFailed: function() {
            return !!state.failed;
        }
    };
});
