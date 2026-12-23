define(['core/ajax', 'core/notification'], function(Ajax, Notification) {
    'use strict';

    const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;

    const esc = (s) => String(s == null ? '' : s)
        .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

    const fmtTime = (sec) => {
        sec = Math.max(0, Math.floor(Number(sec) || 0));
        const m = Math.floor(sec / 60);
        const s = sec % 60;
        return m + ':' + String(s).padStart(2, '0');
    };

    const storeGet = (key) => {
        try {
            return window.sessionStorage.getItem(key) || window.localStorage.getItem(key) || '';
        } catch (e) {
            return '';
        }
    };

    const storeSet = (key, value) => {
        try {
            window.sessionStorage.setItem(key, value);
            window.localStorage.setItem(key, value);
        } catch (e) { /* ignore */ }
    };

    const storeClear = (key) => {
        try {
            window.sessionStorage.removeItem(key);
            window.localStorage.removeItem(key);
        } catch (e) { /* ignore */ }
    };

    const persistSessionId = (sid) => {
        if (sid) {
            storeSet('nxi_sessionid', String(sid));
        }
    };

    const clearPersistedSessionId = () => {
        storeClear('nxi_sessionid');
    };

    const LANG_KW = {
        python: 'and|as|assert|async|await|break|class|continue|def|del|elif|else|except|False|finally|for|from|global|if|import|in|is|lambda|None|nonlocal|not|or|pass|raise|return|True|try|while|with|yield|print',
        javascript: 'async|await|break|case|catch|class|const|continue|default|delete|do|else|export|extends|false|finally|for|function|if|import|in|instanceof|let|new|null|return|static|super|switch|this|throw|true|try|typeof|var|void|while|yield',
        java: 'abstract|boolean|break|byte|case|catch|char|class|const|continue|default|do|double|else|enum|extends|final|finally|float|for|if|implements|import|instanceof|int|interface|long|new|package|private|protected|public|return|short|static|super|switch|this|throw|throws|try|void|while|true|false|null',
        cpp: 'auto|bool|break|case|catch|char|class|const|continue|default|delete|do|double|else|enum|float|for|if|int|long|namespace|new|private|protected|public|return|short|sizeof|static|struct|switch|template|this|throw|try|typedef|typename|using|virtual|void|while|true|false',
        sql: 'select|from|where|insert|update|delete|join|left|right|inner|outer|group|by|order|limit|and|or|not|null|as|on|into|values|create|table'
    };

    const detectLang = (hint, code) => {
        const h = String(hint || '').toLowerCase();
        if (/py|python/.test(h)) {
            return 'python';
        }
        if (/js|javascript|node|ts|typescript/.test(h)) {
            return 'javascript';
        }
        if (/java/.test(h)) {
            return 'java';
        }
        if (/c\+\+|cpp|c$|cxx/.test(h)) {
            return 'cpp';
        }
        if (/sql/.test(h)) {
            return 'sql';
        }
        const c = String(code || '');
        if (/^\s*def\s+|^\s*class\s+\w+\s*:/m.test(c)) {
            return 'python';
        }
        if (/\bfunction\s+\w+\s*\(|\bconst\s+\w+\s*=|=>/.test(c)) {
            return 'javascript';
        }
        if (/\bpublic\s+(static\s+)?(class|void|int)/.test(c)) {
            return 'java';
        }
        if (/#include|std::/.test(c)) {
            return 'cpp';
        }
        return 'python';
    };

    const highlightCode = (code, lang) => {
        let s = esc(code);
        if (lang === 'python' || lang === 'sql') {
            s = s.replace(/(^|[^:])(#.*)$/gm, '$1<span class="nxi-tok-cmt">$2</span>');
        } else {
            s = s.replace(/(\/\/[^\n]*)/g, '<span class="nxi-tok-cmt">$1</span>');
        }
        s = s.replace(/("(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*')/g, '<span class="nxi-tok-str">$1</span>');
        s = s.replace(/\b(\d+\.?\d*)\b/g, '<span class="nxi-tok-num">$1</span>');
        const kw = LANG_KW[lang] || LANG_KW.python;
        s = s.replace(new RegExp('\\b(' + kw + ')\\b', 'g'), '<span class="nxi-tok-kw">$1</span>');
        s = s.replace(/\b([A-Za-z_]\w*)(?=\s*\()/g, '<span class="nxi-tok-fn">$1</span>');
        return s;
    };

    const dedent = (code) => {
        const lines = String(code || '').replace(/\t/g, '    ').replace(/\r\n/g, '\n').split('\n');
        while (lines.length && !lines[0].trim()) {
            lines.shift();
        }
        while (lines.length && !lines[lines.length - 1].trim()) {
            lines.pop();
        }
        let min = Infinity;
        lines.forEach(function(l) {
            if (!l.trim()) {
                return;
            }
            min = Math.min(min, (l.match(/^ +/) || [''])[0].length);
        });
        if (!isFinite(min)) {
            min = 0;
        }
        return lines.map(function(l) {
            return l.slice(min);
        }).join('\n');
    };

    const looksCodeLine = (line) => {
        const t = String(line || '');
        if (!t.trim()) {
            return false;
        }
        return /^\s*(def |async def |class \w+|function |#include|public |private |protected )/.test(t)
            || (/[{};]\s*$/.test(t) && /[()=]/.test(t) && /^\s{2,}/.test(t));
    };

    const extractSnippets = (raw) => {
        const snippets = [];
        let rest = String(raw || '');
        rest = rest.replace(/```([A-Za-z0-9_+-]*)[ \t]*\r?\n?([\s\S]*?)```/g, function(_, lang, body) {
            const code = dedent(body);
            if (code.trim()) {
                snippets.push({lang: detectLang(lang, code), code: code});
            }
            return '\n';
        });
        rest = rest.replace(/```([A-Za-z0-9_+-]*)[ \t]*\r?\n?([\s\S]*)$/g, function(_, lang, body) {
            const code = dedent(body);
            if (code.trim()) {
                snippets.push({lang: detectLang(lang, code), code: code});
            }
            return '\n';
        });
        if (!snippets.length) {
            const lines = rest.split('\n');
            const kept = [];
            let i = 0;
            while (i < lines.length) {
                if (looksCodeLine(lines[i])) {
                    const start = i;
                    i += 1;
                    while (i < lines.length && (looksCodeLine(lines[i]) || !String(lines[i]).trim())) {
                        i += 1;
                    }
                    let end = i;
                    while (end > start && !String(lines[end - 1]).trim()) {
                        end -= 1;
                    }
                    const block = lines.slice(start, end).join('\n');
                    const nonempty = block.split('\n').filter(function(l) {
                        return l.trim();
                    });
                    if (nonempty.length >= 2 || /def |class |function |#include/.test(block)) {
                        snippets.push({lang: detectLang('', block), code: dedent(block)});
                    } else {
                        kept.push.apply(kept, lines.slice(start, i));
                    }
                    continue;
                }
                kept.push(lines[i]);
                i += 1;
            }
            if (snippets.length) {
                rest = kept.join('\n');
            }
        }
        return {
            prose: rest.replace(/\n{3,}/g, '\n\n').trim(),
            snippets: snippets
        };
    };

    const stripForSpeech = (text) => {
        const parsed = extractSnippets(text);
        let spoken = parsed.prose;
        if (parsed.snippets.length) {
            spoken = (spoken ? spoken + ' ' : '') + 'Look at the code snippet on your screen.';
        }
        return spoken
            .replace(/`([^`]+)`/g, '$1')
            .replace(/\*\*([^*]+)\*\*/g, '$1')
            .replace(/\*([^*]+)\*/g, '$1')
            .replace(/#{1,6}\s*/g, '')
            .replace(/\n+/g, '. ')
            .replace(/\s+/g, ' ')
            .trim();
    };

        const isPhantomTranscript = (text) => {
            const clean = String(text || '').trim().toLowerCase();
            if (!clean) {
                return true;
            }
            // Whisper / Realtime often invents YouTube outros and promo lines on silence
            // or speaker echo — never treat those as candidate answers.
            return /thank you( very much)? for watching|thanks( a lot)? for watching|like,?\s*comment\s*(and|&)?\s*subscribe|don'?t forget to like|smash that like|leave a (like|comment)|see you in the next|in this video|this video (was |is )?(made|brought|created)|personal purchase|shenzhen|bangkok|as an ai language model|transcribed by|\[(music|applause|laughter)\]|please subscribe|thanks for listening|copyright|all rights reserved|for more (videos|content)|hit the (bell|notification)/i
                .test(clean);
        };

        const isWeakUtterance = (text) => {
        const clean = String(text || '').trim().replace(/\s+/g, ' ');
        if (clean.length < 12) {
            return true;
        }
        if (isPhantomTranscript(clean)) {
            return true;
        }
        // Common TTS-echo / hallucination phrases when the student is silent.
        if (/^(um+|uh+|ah+|ok|okay|hmm+|mhm+|huh|yes|yeah|yep|no|nope|thanks|thank you|sure|right|alright|hello|hi|hey)[.!,?\s]*$/i.test(clean)) {
            return true;
        }
        if (/^(thank you|thanks|okay sure|ok sure|all right|you'?re welcome|nice to meet you)[.!,?\s]*$/i.test(clean)) {
            return true;
        }
        // Mic/TTS bleed that becomes "you you you you…"
        if (/^(you[\s,]+)+you[.!,?\s]*$/i.test(clean) || /^(you\s+){3,}you[.!,?\s]*$/i.test(clean)) {
            return true;
        }
        const words = clean.match(/[A-Za-z0-9_]+/g) || [];
        if (words.length < 4) {
            return true;
        }
        // Auto language-detect often dumps Tamil / CJK on noise — drop it.
        if (/[\u0900-\u0D7F\u0E00-\u0E7F\u3040-\u30FF\u3400-\u9FFF\uAC00-\uD7AF]/.test(clean)) {
            return true;
        }
        // Reject filler-heavy noise ("okay okay um yes").
        const fillers = /^(um+|uh+|ah+|hm+|hmm+|er+|oh+|ok|okay|yes|yeah|no|mhm+|huh|what|thanks|thank|you)$/i;
        const content = words.filter(function(w) { return !fillers.test(w); });
        return content.length < 3;
    };

    const errText = (err) => {
        if (!err) {
            return 'Unknown error';
        }
        if (typeof err === 'string') {
            return err;
        }
        return err.message || err.error || err.debuginfo || JSON.stringify(err).slice(0, 200);
    };

    const call = (cfg, action, extra) => {
        extra = extra || {};
        const safe = function(v, max) {
            let s = String(v == null ? '' : v);
            // Strip unpaired surrogates / control chars that break Moodle PARAM_RAW UTF-8 checks.
            s = s.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
                .replace(/[\uD800-\uDFFF]/g, '');
            if (max && s.length > max) {
                s = s.slice(0, max);
            }
            return s;
        };
        const toB64Resume = function(v) {
            const s = safe(v, 16000);
            if (!s) {
                return '';
            }
            try {
                // ASCII base64 avoids Moodle rejecting non-UTF8 resume scrapes.
                return 'b64:' + btoa(unescape(encodeURIComponent(s)));
            } catch (e) {
                return safe(s, 16000);
            }
        };
        const args = {
            action: safe(action || '', 40),
            sessionid: safe(extra.sessionid || cfg.sessionid || '', 80),
            message: safe(extra.message || '', 8000),
            code: safe(extra.code || '', 200000),
            mode: safe(extra.mode || 'sample', 40),
            roletrack: safe(extra.roletrack || cfg.roletrack || 'sde_intern', 40),
            topics: safe(extra.topics || cfg.topics || '', 500),
            resume: toB64Resume(extra.resume || cfg.resume || ''),
            problemid: parseInt(extra.problemid || cfg.problemid || 0, 10) || 0,
            audio: extra.audio || '',
            durationsec: Number(extra.durationsec || 0) || 0,
            interviewerid: parseInt(extra.interviewerid || cfg.interviewerid || 0, 10) || 0
        };
        // Course activity sessions go through mod_nexinterview_proxy with cmid + duration.
        if (cfg.cmid) {
            args.cmid = parseInt(cfg.cmid, 10) || 0;
        }
        if (cfg.durationminutes) {
            args.durationminutes = parseInt(cfg.durationminutes, 10) || 0;
        }
        return Ajax.call([{
            methodname: cfg.methodname || 'local_nexinterview_proxy',
            args: args
        }])[0].then(function(resp) {
            return JSON.parse(resp.payload || '{}');
        });
    };

    const createEngine = (root, cfg) => {
        const lang = 'en-US';
        const statusEl = root.querySelector('[data-region="status"]');
        const captionEl = root.querySelector('[data-region="caption"]');
        const youSaidEl = root.querySelector('[data-region="yousaid"]');
        const chatEl = root.querySelector('[data-region="chat"]');
        const snippetStage = root.querySelector('[data-region="snippet-stage"]');
        const historyEl = root.querySelector('[data-region="history"]');
        const turnEl = root.querySelector('[data-region="turn"]');
        const signalEl = root.querySelector('[data-region="signal"]');
        const eqCanvas = root.querySelector('[data-region="eq"]');
        const voiceViz = root.querySelector('[data-region="voice-viz"]');
        let lastChatAiText = '';
        let lastChatAiAt = 0;
        let streamCaptionActive = false;
        let thinkingEl = null;
        let mutedMic = false;
        let camOn = true;
        let mediaStream = null;
        let recognition = null;
        let listening = false;
        let aiSpeaking = false;
        let lastSpokenSeq = 0;
        const spokenNorms = [];
        let silenceTimer = null;
        let pendingFinal = '';
        let currentAudio = null;
        let audioObjectUrl = null;
        let audioCtx = null;
        let analyser = null;
        let mediaSource = null;
        let eqRaf = null;
        let eqData = null;
        let ampSmooth = 0.05;
        let vizHot = false;
        let eqTapGain = null;
        let ideReady = false;
        let ideBooting = false;
        let mountedProblemId = 0;
        let lastTurns = [];
        let mediaRecorder = null;
        let recordedChunks = [];
        let useWhisper = true;
        let preferRealtimeSpeak = true; // Prefer Realtime voice; fall back to HD TTS
        let useRealtime = !!cfg.realtime; // enabled from Moodle unless admin disables
        let pc = null;
        let dc = null;
        let remoteAudio = null;
        let realtimeReady = false;
        let realtimeConnecting = false;
        // ChatGPT-like duplex: Realtime VAD replies; engine scores in the background.
        let duplexRealtime = false;
        // Cost controls: skip Realtime input transcription (use Whisper clips); truncate history.
        let realtimeTranscribe = false;
        let realtimeTruncation = null;
        let realtimeItemIds = [];
        let realtimeCompactAt = 0;
        let duplexScoreRec = null;
        let duplexScoreChunks = [];
        let duplexScoreStream = null;
        let duplexScoreStartedAt = 0;
        let openingSpoken = false;
        let openingInFlight = false;
        let openingLive = false;
        let scriptedRealtimeSpeak = false;
        // Temporarily mute the uplink while NexAI speaks a scripted/opening line so
        // speaker echo cannot be transcribed as the candidate and interrupt the greeting.
        let micHoldForAi = false;
        let liveAiTranscript = '';
        let steerTopic = '';
        let closingSoon = false;
        let qaAgenda = [];
        let qaAgendaIndex = 0;
        let realtimeVoiceOk = false;
        let realtimeResponseActive = false;
        let codingPhase = '';
        let codingVoiceSwitched = false;
        let codingHandoffSpoken = false;
        let codingHandoffInFlight = false;
        let codingUnlockSpoken = false;
        let codingUnlockInFlight = false;
        let codingPassSpoken = false;
        let codingPassInFlight = false;
        // Hold the IDE until the live Q&A question finishes and handoff owns the mouth.
        let ideRevealAllowed = false;
        let pendingIdeMount = null;
        // True once NexAI has started/finished a reply since the last student submit.
        // Stops ensureDuplexReply from stacking a second question on top of VAD.
        let duplexReplySinceSubmit = false;
        // Keep editor locked until the unlock line is actually spoken.
        let holdEditorLockUntilUnlockVoice = false;
        let duplexPokeTimer = null;
        let duplexThawTimer = 0;
        let duplexReplyWatch = 0;
        let realtimeIceLostTimer = 0;
        let heldStudentText = '';
        let voiceToastTimer = 0;
        let realtimeWatchBound = false;
        let realtimeAutoRetryUsed = false;
        let realtimeReconnectInFlight = false;
        let realtimeLostAt = 0;
        let codingHandoffMuteUntil = 0;
        let clarifyWrapActive = false;
        let roundInstructions = '';
        let lastCodeFeedAt = 0;
        let lastCodeFeedText = '';
        let codeFeedCount = 0;
        let awaitingEngineReply = false;
        let speechStartedAt = 0;
        let lastStudentSpeechAt = 0;
        let editorLocked = false;
        let gladiaWs = null;
        let gladiaReady = false;
        let gladiaConnecting = false;
        let gladiaFailed = false;
        let gladiaSending = false;
        let gladiaSampleRate = 16000;
        let gladiaProcessor = null;
        let gladiaMicSource = null;
        let gladiaGain = null;
        let gladiaPartial = '';
        let gladiaLastFinalId = '';
        let gladiaSpeechStartedAt = 0;
        let pendingSubmitTimer = null;
        let pendingSubmitText = '';
        let speakDone = null; // resolve early on barge-in
        let speakGen = 0;
        let captionTimer = null;
        let bargeHoldTimer = null;
        let bargeHoldStartedAt = 0;
        let bargeHoldStartText = '';
        let aiSpeakStartedAt = 0;
        let lastAiSpokenText = '';
        let lastAiSpeakEndedAt = 0;
        let postSpeakTimer = null;
        let pendingSubmitStartedAt = 0;
        let messageRequestGen = 0;
        let lastSubmittedUtterance = '';
        let lastSubmittedAt = 0;
        let duplexScoreTimer = null;
        let duplexScorePending = null;
        // One spoken answer arrives from Realtime as several transcript segments; they are
        // merged into a single chat bubble and a single engine turn.
        let duplexTurnText = '';
        let duplexTurnBubble = null;
        let duplexTurnAt = 0;
        let duplexTurnStartedAt = 0;
        let lastDuplexSegment = '';
        let baseInstructions = '';
        let lastSteerSig = '';
        let endConfirmActive = false;
        let endConfirmSpoken = false;
        // Listening window generation: STT captured while AI speaks / thinks must never
        // become the answer to the *next* question after the interviewer finishes.
        let sttListenGen = 0;
        let sttOpenGen = -1;
        let bargeInActive = false;
        let supervisorTimer = null;
        let lastSttActivityAt = 0;
        let lastListenStartedAt = 0;
        let listenVoiceMs = 0;
        let pendingHoldStartedAt = 0;
        let missedHintTimer = null;
        const GRACE_MS = 3200;
        const GRACE_HARD_MS = 6500;
        // Short settle only — long windows used to swallow answers that started
        // immediately after the interviewer stopped talking.
        const POST_SPEAK_SETTLE_MS = 900;
        // Discard delayed STT finals that arrive after AI TTS (speaker bleed).
        const ECHO_BLACKOUT_MS = 2000;
        const OPENING_ECHO_MS = 2200;
        // Held utterances wait for the blackout / thinking window instead of being dropped.
        const HOLD_RETRY_MS = 220;
        const HOLD_MAX_MS = 20000;
        // How long a "listening" state may produce zero transcript before we rebuild it.
        const STT_STALL_MS = 20000;
        // Barge-in kept for Web Speech only; Gladia PCM is hard-muted during AI speech.
        const BARGE_MIN_CHARS = 42;
        const BARGE_MIN_WORDS = 7;
        const BARGE_FINAL_WORDS = 8;
        const BARGE_HOLD_MS = 1400;
        const BARGE_GUARD_MS = 2200;
        const BARGE_GROW_CHARS = 12;
        const SILENCE_END_MS = 3000;
        const MIN_VOICE_MS_BEFORE_SUBMIT = 400;
        // Realtime transcript segments closer than this belong to the same answer.
        const DUPLEX_MERGE_MS = 3200;
        // Never hold a merged answer back from the engine longer than this.
        const DUPLEX_MERGE_MAX_MS = 9000;

        // Status under the mic was removed — turn badge + captions carry state.
        const setStatus = (msg) => {
            if (statusEl) {
                statusEl.textContent = msg || '';
                statusEl.hidden = true;
            }
        };

        const setTurnState = (turn) => {
            const next = turn || 'idle';
            root.dataset.turn = next;
            root.classList.toggle('is-ai-speaking', next === 'agent');
            root.classList.toggle('is-user-turn', next === 'user');
            root.classList.toggle('is-thinking', next === 'thinking');
            if (voiceViz) {
                voiceViz.classList.toggle('is-speaking', next === 'agent');
            }
            if (signalEl) {
                signalEl.classList.toggle('is-active', next === 'agent');
            }
            if (turnEl) {
                turnEl.dataset.turn = next;
                const labels = {
                    agent: 'NexAI speaking',
                    user: 'Your turn — listening',
                    thinking: 'Thinking…',
                    idle: 'Ready',
                };
                turnEl.textContent = labels[next] || 'Ready';
            }
        };

        const setSpeakingUi = (on) => {
            if (on) {
                vizHot = true;
                setTurnState('agent');
                startDome();
                return;
            }
            if (!aiSpeaking) {
                vizHot = false;
            }
            if (awaitingEngineReply) {
                setTurnState('thinking');
            } else if (!mutedMic) {
                setTurnState('user');
            } else {
                setTurnState('idle');
            }
        };

        const b64ToBlob = (b64, contentType) => {
            const bin = atob(b64);
            const len = bin.length;
            const bytes = new Uint8Array(len);
            for (let i = 0; i < len; i++) {
                bytes[i] = bin.charCodeAt(i);
            }
            return new Blob([bytes], {type: contentType || 'audio/mpeg'});
        };

        const unlockSpeech = () => {
            try {
                const silent = new Audio(
                    'data:audio/wav;base64,UklGRigAAABXQVZFZm10IBIAAAABAAEARKwAAIhYAQACABAAAABkYXRhAgAAAAEA'
                );
                silent.volume = 0.01;
                silent.play().catch(function() { /* ignore */ });
            } catch (e) {
                // ignore
            }
            try {
                if (!audioCtx) {
                    audioCtx = new (window.AudioContext || window.webkitAudioContext)();
                }
                if (audioCtx.state === 'suspended') {
                    audioCtx.resume();
                }
            } catch (e2) {
                // ignore
            }
            if (window.speechSynthesis) {
                try {
                    window.speechSynthesis.cancel();
                    const warm = new SpeechSynthesisUtterance(' ');
                    warm.volume = 0;
                    window.speechSynthesis.speak(warm);
                    window.speechSynthesis.cancel();
                } catch (e3) {
                    // ignore
                }
            }
        };

        const stopEq = () => {
            startDome();
        };

        /**
         * Live amplitude 0..1. vizHot stays true for the whole spoken turn —
         * realtime used to flip aiSpeaking off on response.done while audio
         * was still playing, which is why the texture died after the intro.
         */
        const readAmp = () => {
            const hot = vizHot || aiSpeaking || (root.dataset.turn === 'agent');
            let target = 0.06;
            if (hot) {
                let level = 0;
                if (analyser) {
                    if (!eqData || eqData.length !== analyser.frequencyBinCount) {
                        eqData = new Uint8Array(analyser.frequencyBinCount);
                    }
                    analyser.getByteFrequencyData(eqData);
                    let sum = 0;
                    const n = eqData.length;
                    for (let i = 0; i < n; i++) {
                        sum += eqData[i];
                    }
                    level = sum / Math.max(1, n) / 90;
                }
                if (level < 0.08) {
                    const tt = Date.now() / 1000;
                    level = 0.48 + 0.26 * Math.sin(tt * 5.4) + 0.14 * Math.sin(tt * 12.2);
                }
                target = Math.max(0.32, Math.min(1, level));
            }
            ampSmooth += (target - ampSmooth) * (target > ampSmooth ? 0.32 : 0.14);
            return ampSmooth;
        };

        const drawEqFrame = () => {
            if (!eqCanvas) {
                eqRaf = null;
                return;
            }
            eqRaf = requestAnimationFrame(drawEqFrame);
            const ctx = eqCanvas.getContext('2d');
            if (!ctx) {
                return;
            }
            const w = eqCanvas.width;
            const h = eqCanvas.height;
            ctx.clearRect(0, 0, w, h);

            const amp = readAmp();
            const t = Date.now() / 1000;
            const hot = vizHot || aiSpeaking || (root.dataset.turn === 'agent');

            const glow = ctx.createRadialGradient(w / 2, h, 0, w / 2, h, h * 1.2);
            if (hot) {
                glow.addColorStop(0, 'rgba(45, 212, 191,' + (0.18 + amp * 0.22) + ')');
                glow.addColorStop(0.5, 'rgba(20, 130, 130,' + (0.06 + amp * 0.08) + ')');
            } else {
                glow.addColorStop(0, 'rgba(148, 163, 184, .08)');
                glow.addColorStop(0.5, 'rgba(100, 116, 139, .03)');
            }
            glow.addColorStop(1, 'rgba(0,0,0,0)');
            ctx.fillStyle = glow;
            ctx.fillRect(0, 0, w, h);

            const cols = 88;
            const grains = 8;
            for (let c = 0; c < cols; c++) {
                const cx = (c + 0.5) / cols;
                const dome = Math.pow(Math.max(0, Math.cos((cx - 0.5) * Math.PI)), 1.45);
                if (dome <= 0.004) {
                    continue;
                }
                const wave =
                    Math.sin(cx * 8 + t * 1.7) * 0.5 +
                    Math.sin(cx * 17 - t * 1.2) * 0.3 +
                    Math.sin(cx * 31 + t * 2.3) * 0.2;
                const colH = h * dome * (0.2 + amp * 0.78) * (0.78 + 0.28 * wave);
                const x0 = cx * w;
                for (let g = 0; g < grains; g++) {
                    const gt = (g + 0.35) / grains;
                    const jx = Math.sin(c * 11.1 + g * 7.3 + t * 1.4) * (w / cols) * 1.4;
                    const y = h - gt * colH - Math.abs(Math.cos(c * 3.2 + g + t * 1.8)) * 2;
                    if (y < 0 || y > h) {
                        continue;
                    }
                    const fade = Math.pow(1 - gt, 1.55);
                    const alpha = (hot ? 0.12 + amp * 0.64 : 0.14) * fade;
                    if (alpha <= 0.014) {
                        continue;
                    }
                    const size = 0.85 + fade * (hot ? 1.7 + amp * 1.5 : 1.05);
                    ctx.beginPath();
                    if (hot && gt < 0.24 && amp > 0.5) {
                        ctx.fillStyle = 'rgba(209, 250, 229,' + Math.min(0.88, alpha + 0.14) + ')';
                    } else if (hot) {
                        ctx.fillStyle = 'rgba(45, 212, 191,' + alpha + ')';
                    } else {
                        ctx.fillStyle = 'rgba(148, 163, 184,' + alpha + ')';
                    }
                    ctx.arc(x0 + jx, y, size, 0, Math.PI * 2);
                    ctx.fill();
                }
            }
        };

        const startDome = () => {
            if (!eqRaf && eqCanvas) {
                drawEqFrame();
            }
        };

        const attachAnalyser = (node) => {
            if (!node) {
                return;
            }
            if (!analyser) {
                analyser = audioCtx.createAnalyser();
                analyser.fftSize = 256;
                analyser.smoothingTimeConstant = 0.8;
                eqTapGain = audioCtx.createGain();
                eqTapGain.gain.value = 0;
                analyser.connect(eqTapGain);
                eqTapGain.connect(audioCtx.destination);
            }
            try { node.connect(analyser); } catch (eC) { /* already connected */ }
        };

        const ensureAudioCtx = () => {
            if (!audioCtx) {
                audioCtx = new (window.AudioContext || window.webkitAudioContext)();
            }
            if (audioCtx.state === 'suspended') {
                audioCtx.resume();
            }
            return audioCtx;
        };

        const hookAnalyser = (audioEl) => {
            try {
                ensureAudioCtx();
                if (!audioEl._nxiSource) {
                    audioEl._nxiSource = audioCtx.createMediaElementSource(audioEl);
                    audioEl._nxiSource.connect(audioCtx.destination);
                }
                mediaSource = audioEl._nxiSource;
                attachAnalyser(mediaSource);
                startDome();
            } catch (e) {
                // Visuals fall back to the synthetic amplitude.
            }
            setSpeakingUi(true);
        };

        /**
         * Realtime voice arrives as a MediaStream — tap the stream so the grain
         * field tracks speech. Analyser is wired to a silent gain so the graph runs.
         */
        const hookAnalyserStream = (stream) => {
            try {
                if (!stream) {
                    return;
                }
                ensureAudioCtx();
                if (!stream._nxiTap) {
                    stream._nxiTap = audioCtx.createMediaStreamSource(stream);
                }
                attachAnalyser(stream._nxiTap);
                startDome();
            } catch (e) {
                // ignore — synthetic amplitude keeps the texture alive
            }
        };

        const stopCaptionReveal = () => {
            if (captionTimer) {
                clearInterval(captionTimer);
                captionTimer = null;
            }
        };

        const stopTTS = () => {
            stopCaptionReveal();
            stopEq();
            if (currentAudio) {
                try {
                    currentAudio.pause();
                    currentAudio.ontimeupdate = null;
                    currentAudio.onended = null;
                    currentAudio.onerror = null;
                    currentAudio.src = '';
                } catch (e) {
                    // ignore
                }
                currentAudio = null;
                mediaSource = null;
            }
            if (audioObjectUrl) {
                try {
                    URL.revokeObjectURL(audioObjectUrl);
                } catch (e2) {
                    // ignore
                }
                audioObjectUrl = null;
            }
            if (window.speechSynthesis) {
                window.speechSynthesis.cancel();
            }
            aiSpeaking = false;
        };

        const captionUnits = (text) => {
            return extractSnippets(text).prose.split(/\s+/).filter(Boolean).map(function(w) {
                return {type: 'word', value: w};
            });
        };

        const mountSnippet = (snippets) => {
            if (!snippetStage) {
                return;
            }
            if (!snippets || !snippets.length) {
                snippetStage.hidden = true;
                snippetStage.innerHTML = '';
                return;
            }
            snippetStage.hidden = false;
            snippetStage.innerHTML = snippets.map(function(sn) {
                const lang = sn.lang || 'code';
                return '<div class="nxi-snippet-wrap">' +
                    '<p class="nxi-snippet__label">' + esc(lang) + '</p>' +
                    '<pre class="nxi-snippet" data-lang="' + esc(lang) + '"><code>' +
                    highlightCode(sn.code, lang) + '</code></pre></div>';
            }).join('');
        };

        const scrollChat = () => {
            if (chatEl) {
                chatEl.scrollTop = chatEl.scrollHeight;
            }
        };

        const appendChatBubble = (role, text) => {
            const clean = String(text || '').trim();
            if (!clean || /^(hidden\s+coach)\b/i.test(clean)) {
                return null;
            }
            if (!chatEl) {
                return null;
            }
            // Avoid duplicate consecutive AI bubbles (e.g. replay / double Realtime mouths).
            if (role === 'assistant') {
                if (clean === lastChatAiText) {
                    return null;
                }
                // Near-duplicate within 6s (reframe of the same question).
                if (lastChatAiText && lastChatAiAt && (Date.now() - lastChatAiAt) < 6000) {
                    const a = clean.toLowerCase().slice(0, 60);
                    const b = String(lastChatAiText).toLowerCase().slice(0, 60);
                    if (a === b || (a.length > 24 && b.indexOf(a.slice(0, 28)) >= 0) ||
                            (b.length > 24 && a.indexOf(b.slice(0, 28)) >= 0)) {
                        return null;
                    }
                }
                lastChatAiText = clean;
                lastChatAiAt = Date.now();
            }
            const el = document.createElement('div');
            el.className = 'nxi-bubble nxi-bubble--' + (role === 'assistant' ? 'ai' : 'you');
            const who = document.createElement('span');
            who.className = 'nxi-bubble__who';
            who.textContent = role === 'assistant' ? 'NexAI' : 'You';
            const body = document.createElement('div');
            body.className = 'nxi-bubble__text';
            body.textContent = clean;
            el.appendChild(who);
            el.appendChild(body);
            chatEl.appendChild(el);
            scrollChat();
            return el;
        };

        const setChatBubbleText = (el, text) => {
            const clean = String(text || '').trim();
            if (!el || !clean) {
                return;
            }
            const body = el.querySelector('.nxi-bubble__text');
            if (body) {
                body.textContent = clean;
                scrollChat();
            }
        };

        const resetDuplexTurn = () => {
            duplexTurnText = '';
            duplexTurnBubble = null;
            duplexTurnAt = 0;
            duplexTurnStartedAt = 0;
            lastDuplexSegment = '';
            duplexScorePending = null;
            if (duplexScoreTimer) {
                window.clearTimeout(duplexScoreTimer);
                duplexScoreTimer = null;
            }
        };

        const cancelDuplexReplyWatch = () => {
            if (duplexReplyWatch) {
                window.clearTimeout(duplexReplyWatch);
                duplexReplyWatch = 0;
            }
        };

        /**
         * After a student answer, native VAD sometimes never fires create_response
         * (especially right after opening echo freeze). If NexAI stays silent, poke once.
         */
        const ensureDuplexReply = () => {
            if (!duplexRealtime || !realtimeReady || !openingSpoken) {
                return;
            }
            if (endConfirmActive || root._wrapPlaying || scriptedRealtimeSpeak || isOpeningGuard()) {
                return;
            }
            // While implementing, native VAD owns replies — silent pokes stacked a second mouth.
            if (codingPhase === 'open' || codingUnlockInFlight || codingPassInFlight) {
                return;
            }
            // Coding cutover owns the mouth until the handoff line is heard.
            if (codingHandoffInFlight || (codingVoiceSwitched && !codingHandoffSpoken)) {
                return;
            }
            if (codingHandoffMuteUntil && Date.now() < codingHandoffMuteUntil) {
                return;
            }
            cancelDuplexReplyWatch();
            duplexReplyWatch = window.setTimeout(function() {
                duplexReplyWatch = 0;
                // VAD already answered — never stack a second interviewer mouth.
                if (duplexReplySinceSubmit || aiSpeaking || realtimeResponseActive || scriptedRealtimeSpeak) {
                    return;
                }
                if (endConfirmActive || root._wrapPlaying || isOpeningGuard()) {
                    return;
                }
                if (codingPhase === 'open' || codingUnlockInFlight || codingPassInFlight) {
                    return;
                }
                if (codingHandoffInFlight || (codingVoiceSwitched && !codingHandoffSpoken)) {
                    return;
                }
                if (codingHandoffMuteUntil && Date.now() < codingHandoffMuteUntil) {
                    return;
                }
                setDuplexAutoReply(true);
                const codingAsk = codingVoiceSwitched
                    ? (
                        'The candidate finished answering. Speak English only. Ask EXACTLY ONE short ' +
                        'question about their approach to the on-screen coding problem only. ' +
                        'Do NOT ask Java, DBMS, OS, SQL, or resume questions. Do not repeat yourself.'
                    )
                    : (closingSoon
                        ? (
                            'The candidate finished answering. Speak English only. We are out of time: ' +
                            'give one short, specific acknowledgement of what they just said. ' +
                            'Do NOT ask any new question. Then stop.'
                        )
                        : (
                            'The candidate finished answering. Speak English only. ' +
                            'One short acknowledgement, then EXACTLY ONE question on the AGENDA item in your ' +
                            'current instructions. If they changed the subject, say only that you are staying ' +
                            'on the question you asked, then stop. Do not wrap up the interview.'
                        ));
                duplexReplySinceSubmit = true;
                safeResponseCreate({
                    output_modalities: ['audio'],
                    instructions: codingAsk
                });
            }, 2200);
        };

        /**
         * One scripted Realtime mouth for coding milestones (handoff / unlock / green submit).
         * Optionally waits for the current question to finish so the changeover is not a hard cut.
         */
        const waitForRealtimeQuiet = (maxMs) => new Promise(function(resolve) {
            const limit = maxMs != null ? maxMs : 12000;
            const started = Date.now();
            const tick = function() {
                const busy = !!(aiSpeaking || realtimeResponseActive || scriptedRealtimeSpeak);
                if (!busy || (Date.now() - started) >= limit) {
                    resolve(!busy);
                    return;
                }
                window.setTimeout(tick, 350);
            };
            tick();
        });

        const speakCodingBeat = (line, opts) => {
            opts = opts || {};
            const text = String(line || '').trim();
            if (!text || !duplexRealtime || !realtimeReady) {
                return Promise.resolve(false);
            }
            cancelDuplexPoke();
            codingHandoffMuteUntil = Date.now() + 22000;
            // Stop new freeform replies, but do not cancel the current question yet.
            setDuplexAutoReply(false);
            const afterQuiet = function() {
                // Only interrupt if still speaking past the quiet wait (timeout path).
                if (aiSpeaking || realtimeResponseActive) {
                    interruptRealtime();
                }
                if (opts.systemNote) {
                    try {
                        sendRealtimeEvent({
                            type: 'conversation.item.create',
                            item: {
                                type: 'message',
                                role: 'system',
                                content: [{type: 'input_text', text: String(opts.systemNote).slice(0, 500)}]
                            }
                        });
                    } catch (eSys) { /* ignore */ }
                }
                if (roundInstructions) {
                    sendRealtimeEvent({
                        type: 'session.update',
                        session: buildRealtimeSessionUpdate({
                            instructions: realtimeInstructions(),
                            audio: {
                                input: realtimeAudioInput(
                                    turnDetectionPayload(false, {interrupt: false})
                                )
                            }
                        })
                    });
                }
                return new Promise(function(resolve) {
                    window.setTimeout(function() {
                        speakViaRealtime(stripForSpeech(text), text).then(function(ok) {
                            if (!ok) {
                                return speak(text).then(function() {
                                    return 'tts';
                                });
                            }
                            return 'realtime';
                        }).then(function(via) {
                            codingHandoffMuteUntil = 0;
                            if (via === 'realtime') {
                                finalizeAiChat(text, {skipLog: true, engineAuthored: true});
                            }
                            if (!endConfirmActive && !root._wrapPlaying && opts.reopen !== false) {
                                setDuplexAutoReply(true);
                            }
                            return waitUntilQuiet().then(function() {
                                resolve(via === 'realtime' || via === 'tts');
                            });
                        }).catch(function() {
                            codingHandoffMuteUntil = 0;
                            try {
                                finalizeAiChat(text, {skipLog: true, engineAuthored: true});
                            } catch (eF) { /* ignore */ }
                            if (!endConfirmActive && opts.reopen !== false) {
                                setDuplexAutoReply(true);
                            }
                            resolve(false);
                        });
                    }, opts.delayMs != null ? opts.delayMs : 450);
                });
            };
            if (opts.waitQuiet === false) {
                return afterQuiet();
            }
            return waitForRealtimeQuiet(opts.quietMs != null ? opts.quietMs : 14000).then(afterQuiet);
        };

        /**
         * Feed a sparse editor snapshot into Realtime so it can ask about typed code.
         * Not every keystroke — only meaningful changes on a cool-down.
         */
        const feedEditorCodeToRealtime = (code) => {
            if (clarifyWrapActive || codingPhase !== 'open' || !duplexRealtime || !realtimeReady) {
                return;
            }
            if (codingUnlockInFlight || codingHandoffInFlight || codingPassInFlight ||
                    scriptedRealtimeSpeak || endConfirmActive || root._wrapPlaying) {
                return;
            }
            const raw = String(code || '');
            if (raw.length < 40) {
                return;
            }
            const lines = raw.split('\n').filter(function(ln) {
                const t = ln.trim();
                return t && !/^(\/\/|#|\/\*|\*|pass\b)/i.test(t);
            });
            if (lines.length < 3) {
                return;
            }
            // Prefer recent work (tail of the nontrivial buffer).
            let excerpt = lines.slice(-36).join('\n');
            if (excerpt.length > 900) {
                excerpt = excerpt.slice(-900);
            }
            const now = Date.now();
            if (now - lastCodeFeedAt < 30000) {
                return;
            }
            if (excerpt === lastCodeFeedText) {
                return;
            }
            // Require a real edit vs last feed (avoid boilerplate churn).
            if (lastCodeFeedText) {
                const a = lastCodeFeedText.slice(-120);
                const b = excerpt.slice(-120);
                if (a && b && a === b && Math.abs(excerpt.length - lastCodeFeedText.length) < 30) {
                    return;
                }
            }
            lastCodeFeedAt = now;
            lastCodeFeedText = excerpt;
            try {
                sendRealtimeEvent({
                    type: 'conversation.item.create',
                    item: {
                        type: 'message',
                        role: 'system',
                        content: [{
                            type: 'input_text',
                            text:
                                'EDITOR CODE SNAPSHOT (for understanding only — never read this aloud, ' +
                                'never recite the full code, and do not ask a question because of this note):\n```\n' +
                                excerpt + '\n```'
                        }]
                    }
                });
            } catch (eFeed) { /* ignore */ }
        };

        const hideThinking = () => {
            if (thinkingEl && thinkingEl.parentNode) {
                thinkingEl.parentNode.removeChild(thinkingEl);
            }
            thinkingEl = null;
        };

        const showThinking = () => {
            if (!chatEl || thinkingEl) {
                return;
            }
            const el = document.createElement('div');
            el.className = 'nxi-bubble nxi-bubble--ai nxi-bubble--thinking';
            el.innerHTML = '<span class="nxi-bubble__who">NexAI</span>' +
                '<span class="nxi-dots"><i></i><i></i><i></i></span>';
            chatEl.appendChild(el);
            thinkingEl = el;
            scrollChat();
        };

        const setStreamCaptionVisible = (on) => {
            if (on) {
                hideThinking();
            }
            if (!captionEl) {
                return;
            }
            captionEl.hidden = !on;
            streamCaptionActive = !!on;
            if (!on) {
                captionEl.innerHTML = '';
            }
        };

        const revealCaption = (fullText, progress, gen) => {
            if (gen != null && gen !== speakGen) {
                return;
            }
            if (!captionEl) {
                return;
            }
            const parsed = extractSnippets(fullText);
            const prose = parsed.prose || String(fullText || '').trim();
            const p = Math.min(1, Math.max(0, progress == null ? 1 : Number(progress)));
            // Code cards appear only once speech has meaningfully started.
            if (p >= 0.08) {
                mountSnippet(parsed.snippets);
            }
            const words = prose.split(/\s+/).filter(Boolean);
            if (!words.length && !parsed.snippets.length) {
                captionEl.innerHTML = '<span class="nxi-caption__placeholder">NexAI is speaking…</span>';
                setStreamCaptionVisible(true);
                return;
            }
            if (!words.length) {
                captionEl.innerHTML = '';
                return;
            }
            setStreamCaptionVisible(true);
            const n = Math.max(p > 0 ? 1 : 0, Math.ceil(words.length * p));
            const shown = words.slice(0, Math.min(words.length, n)).join(' ');
            const typing = p < 0.995;
            captionEl.innerHTML = shown
                ? ('<div class="nxi-caption__live' + (typing ? '' : ' nxi-caption__live--done') +
                    '"><span class="nxi-caption__text">' + esc(shown) + '</span></div>')
                : '<span class="nxi-caption__placeholder">NexAI is speaking…</span>';
        };

        const finalizeAiChat = (fullText, opts) => {
            opts = opts || {};
            stopCaptionReveal();
            hideThinking();
            setStreamCaptionVisible(false);
            const parsed = extractSnippets(fullText);
            const prose = (parsed.prose || String(fullText || '')).trim();
            if (prose) {
                appendChatBubble('assistant', prose);
                // Persist Realtime-invented lines only (engine turns are already in the DB).
                // Never log during opening / end-confirm — those race the voice session.
                const skipLog = opts.skipLog || !openingSpoken || endConfirmActive ||
                    opts.engineAuthored || clarifyWrapActive ||
                    (codingHandoffMuteUntil && Date.now() < codingHandoffMuteUntil);
                if (duplexRealtime && cfg.sessionid && prose.length >= 12 && !skipLog) {
                    let logMode = 'qa';
                    if (clarifyWrapActive) {
                        logMode = 'wrap';
                    } else if (codingPhase === 'locked' || codingPhase === 'open') {
                        logMode = 'code';
                    }
                    call(cfg, 'log_turn', {
                        message: prose.slice(0, 1200),
                        mode: logMode
                    }).catch(function() { /* ignore — never block voice */ });
                }
            }
            // An AI line closes the student's turn — the next transcript starts a new bubble.
            resetDuplexTurn();
            mountSnippet(parsed.snippets);
        };

        const startCaptionReveal = (fullText, durationMs, gen) => {
            stopCaptionReveal();
            const words = captionUnits(fullText);
            if (!words.length) {
                revealCaption(fullText, 1, gen);
                return;
            }
            const start = Date.now();
            const dur = Math.max(900, durationMs || Math.min(32000, 450 + words.length * 330));
            revealCaption(fullText, 0.02, gen);
            captionTimer = setInterval(function() {
                if (gen != null && gen !== speakGen) {
                    stopCaptionReveal();
                    return;
                }
                const p = Math.min(1, (Date.now() - start) / dur);
                revealCaption(fullText, p, gen);
                if (p >= 1) {
                    stopCaptionReveal();
                }
            }, 40);
        };

        const pushHistory = (turns) => {
            // Hydrate chat from prior turns (resume / mid-session). Skip the last
            // assistant line — that one is spoken first, then finalized into chat.
            if (!chatEl) {
                return;
            }
            const items = (turns || []).filter(function(t) {
                return t.role === 'assistant' || t.role === 'student';
            });
            if (!items.length) {
                return;
            }
            let list = items;
            const last = items[items.length - 1];
            if (last && last.role === 'assistant') {
                list = items.slice(0, -1);
            }
            // Duplex: still show prior student answers + older AI lines so the panel
            // is not empty when live transcripts are slow or missing.
            if (!list.length || chatEl.childElementCount > 0) {
                return;
            }
            list.forEach(function(t) {
                appendChatBubble(t.role === 'assistant' ? 'assistant' : 'you', t.content);
            });
        };


        const sendRealtimeEvent = (ev) => {
            if (!dc || dc.readyState !== 'open') {
                return false;
            }
            try {
                dc.send(JSON.stringify(ev));
                return true;
            } catch (e) {
                return false;
            }
        };

        const interruptRealtime = () => {
            if (realtimeResponseActive) {
                sendRealtimeEvent({type: 'response.cancel'});
            }
            realtimeResponseActive = false;
            aiSpeaking = false;
            vizHot = false;
            setSpeakingUi(false);
        };

        const isBenignRealtimeError = (data) => {
            const err = (data && data.error) || data || {};
            const code = String(err.code || '');
            const msg = String(err.message || '');
            return code === 'response_cancel_not_active' ||
                code === 'invalid_value' ||
                code === 'conversation_already_has_active_response' ||
                /conversation\.item|session\.update|unknown item|already has an active response/i.test(msg);
        };

        // Serialize response.create — parallel creates throw conversation_already_has_active_response
        // and leave the room silent while Q&A keeps inventing over coding.
        let responseCreateChain = Promise.resolve();
        const safeResponseCreate = (responseBody) => {
            const run = function() {
                return new Promise(function(resolve) {
                    if (!dc || dc.readyState !== 'open') {
                        resolve(false);
                        return;
                    }
                    const wasActive = realtimeResponseActive;
                    if (wasActive) {
                        sendRealtimeEvent({type: 'response.cancel'});
                        realtimeResponseActive = false;
                    }
                    window.setTimeout(function() {
                        const ok = sendRealtimeEvent({
                            type: 'response.create',
                            response: responseBody || {output_modalities: ['audio']}
                        });
                        if (ok) {
                            realtimeResponseActive = true;
                        }
                        resolve(!!ok);
                    }, wasActive ? 400 : 60);
                });
            };
            const next = responseCreateChain.then(run, run);
            responseCreateChain = next.then(function() {
                return null;
            }, function() {
                return null;
            });
            return next;
        };

        const studentFirstName = () => {
            const raw = String(cfg.studentfirst || cfg.studentname || '').trim();
            const first = raw.split(/\s+/)[0] || '';
            const ascii = first.replace(/[^A-Za-z.'-]/g, '');
            if (ascii.length >= 2) {
                return ascii.slice(0, 24);
            }
            if (first.length >= 2) {
                return first.slice(0, 24);
            }
            return 'there';
        };

        const turnDetectionPayload = (on, opts) => {
            opts = opts || {};
            const interrupt = opts.interrupt == null ? !!on : !!opts.interrupt;
            return {
                type: 'server_vad',
                threshold: 0.62,
                prefix_padding_ms: 300,
                silence_duration_ms: 800,
                create_response: !!on,
                interrupt_response: interrupt
            };
        };

        const realtimeTruncationPayload = () => {
            if (realtimeTruncation && typeof realtimeTruncation === 'object') {
                return realtimeTruncation;
            }
            return {
                type: 'retention_ratio',
                retention_ratio: 0.8,
                token_limits: {post_instructions: 4000}
            };
        };

        const realtimeAudioInput = (td) => {
            const input = {turn_detection: td || turnDetectionPayload(false)};
            if (realtimeTranscribe) {
                input.transcription = {model: 'gpt-4o-mini-transcribe', language: 'en'};
            }
            return input;
        };

        const REALTIME_INSTR_MAX = 12000;
        const TOPIC_LOCK =
            ' TOPIC CONTROL: You do not choose the next topic. Follow the AGENDA item and any coach note ' +
            'that says MOVE ON or KEEP GOING. If the candidate changes the subject, jokes, small-talks, or ' +
            'asks to skip, do not discuss that and do not ask a new question. Say only: ' +
            '"Let\'s stay on the question I asked." Then stop and wait for that same question. ' +
            'This does not apply to an explicit wrap-up or a yes/no end confirmation.';
        const LAST_MINUTE =
            ' LAST MINUTE: The interview is about to close. Do NOT start any new question. ' +
            'If the candidate is answering, let them finish, then give one short, specific acknowledgement. ' +
            'The system will say the closing line.';
        const realtimeInstructions = (extra) => {
            const base = (roundInstructions || baseInstructions || '').trim();
            const more = String(extra || '').trim();
            let text = base + (more ? (' ' + more) : '');
            const closing = /interview is finished|end the interview now|WRAP-UP after all coding/i.test(base);
            if (closing || text.indexOf('TOPIC CONTROL:') >= 0) {
                return text.slice(0, REALTIME_INSTR_MAX);
            }
            const tail = TOPIC_LOCK + (closingSoon && !codingVoiceSwitched ? LAST_MINUTE : '');
            const room = REALTIME_INSTR_MAX - tail.length;
            if (text.length > room) {
                text = text.slice(0, Math.max(0, room));
            }
            return text + tail;
        };

        const buildRealtimeSessionUpdate = (patch) => {
            const session = Object.assign({
                type: 'realtime',
                truncation: realtimeTruncationPayload()
            }, patch || {});
            return session;
        };

        const trackRealtimeItem = (data) => {
            const item = data && data.item;
            const id = item && item.id;
            if (!id) {
                return;
            }
            if (realtimeItemIds.indexOf(id) < 0) {
                realtimeItemIds.push(id);
            }
            if (realtimeItemIds.length > 40) {
                realtimeItemIds = realtimeItemIds.slice(-40);
            }
        };

        const maybeCompactRealtimeHistory = () => {
            if (!duplexRealtime || !realtimeReady || !dc || dc.readyState !== 'open') {
                return;
            }
            // Soft compaction only — aggressive deletes mid-interview broke continuity.
            if (realtimeItemIds.length < 24) {
                return;
            }
            const now = Date.now();
            if (now - realtimeCompactAt < 120000) {
                return;
            }
            realtimeCompactAt = now;
            const keep = realtimeItemIds.slice(-10);
            const drop = realtimeItemIds.slice(0, -10);
            drop.forEach(function(id) {
                sendRealtimeEvent({type: 'conversation.item.delete', item_id: id});
            });
            realtimeItemIds = keep.slice();
            sendRealtimeEvent({
                type: 'conversation.item.create',
                item: {
                    type: 'message',
                    role: 'system',
                    content: [{
                        type: 'input_text',
                        text: 'Earlier turns compacted. Stay on the current competency. If the candidate was off-topic or asked to change the subject, re-ask that same question. Do not start a topic they picked.'
                    }]
                }
            });
        };

        const stopDuplexScoreClip = (submit) => {
            if (!duplexScoreRec) {
                return;
            }
            const rec = duplexScoreRec;
            duplexScoreRec = null;
            try {
                if (rec.state === 'recording') {
                    rec.onstop = function() {
                        if (duplexScoreStream) {
                            duplexScoreStream.getTracks().forEach(function(t) {
                                try { t.stop(); } catch (eS) { /* ignore */ }
                            });
                            duplexScoreStream = null;
                        }
                        if (!submit) {
                            duplexScoreChunks = [];
                            return;
                        }
                        if (!duplexScoreChunks.length) {
                            return;
                        }
                        const blob = new Blob(duplexScoreChunks, {
                            type: duplexScoreChunks[0].type || 'audio/webm'
                        });
                        duplexScoreChunks = [];
                        if (blob.size < 400) {
                            return;
                        }
                        const dur = duplexScoreStartedAt
                            ? (Date.now() - duplexScoreStartedAt) / 1000
                            : 0;
                        blobToB64(blob).then(function(b64) {
                            if (!cfg.sessionid) {
                                return null;
                            }
                            return call(cfg, 'stt', {
                                sessionid: cfg.sessionid,
                                audio: b64,
                                message: 'audio.webm'
                            });
                        }).then(function(parsed) {
                            const stt = (parsed && parsed.stt) || {};
                            const text = String(stt.text || '').trim();
                            if (text) {
                                ingestStudentTranscript(text, dur);
                            }
                        }).catch(function(err) {
                            try { console.warn('Duplex Whisper score failed', err); } catch (eW) {}
                        });
                    };
                    rec.stop();
                    return;
                }
            } catch (eStop) { /* ignore */ }
            if (duplexScoreStream) {
                duplexScoreStream.getTracks().forEach(function(t) {
                    try { t.stop(); } catch (e2) { /* ignore */ }
                });
                duplexScoreStream = null;
            }
            duplexScoreChunks = [];
        };

        const startDuplexScoreClip = () => {
            if (realtimeTranscribe || !duplexRealtime || mutedMic || !mediaStream ||
                    !window.MediaRecorder) {
                return;
            }
            stopDuplexScoreClip(false);
            duplexScoreChunks = [];
            duplexScoreStartedAt = Date.now();
            try {
                const mime = MediaRecorder.isTypeSupported('audio/webm;codecs=opus')
                    ? 'audio/webm;codecs=opus'
                    : (MediaRecorder.isTypeSupported('audio/webm') ? 'audio/webm' : '');
                duplexScoreStream = new MediaStream(mediaStream.getAudioTracks().map(function(t) {
                    return t.clone();
                }));
                duplexScoreRec = mime
                    ? new MediaRecorder(duplexScoreStream, {mimeType: mime})
                    : new MediaRecorder(duplexScoreStream);
                duplexScoreRec.ondataavailable = function(ev) {
                    if (ev.data && ev.data.size > 0) {
                        duplexScoreChunks.push(ev.data);
                    }
                };
                duplexScoreRec.start(200);
            } catch (eRec) {
                duplexScoreRec = null;
                if (duplexScoreStream) {
                    duplexScoreStream.getTracks().forEach(function(t) {
                        try { t.stop(); } catch (e3) { /* ignore */ }
                    });
                    duplexScoreStream = null;
                }
            }
        };

        const setDuplexAutoReply = (on) => {
            if (!realtimeReady) {
                return;
            }
            const td = turnDetectionPayload(!!on, {interrupt: !!on});
            const session = buildRealtimeSessionUpdate({
                audio: {
                    input: realtimeAudioInput(td)
                }
            });
            // Prefer round-specific instructions, else the minted persona/resume prompt.
            const instr = realtimeInstructions();
            if (instr) {
                session.instructions = instr;
            }
            sendRealtimeEvent({
                type: 'session.update',
                session: session
            });
        };

        const freezeDuplexForEcho = () => {
            if (!duplexRealtime || endConfirmActive || root._wrapPlaying || isOpeningGuard()) {
                return;
            }
            setDuplexAutoReply(false);
            if (duplexThawTimer) {
                window.clearTimeout(duplexThawTimer);
            }
                duplexThawTimer = window.setTimeout(function() {
                duplexThawTimer = 0;
                if (!endConfirmActive && !root._wrapPlaying && !isOpeningGuard()) {
                    setDuplexAutoReply(true);
                }
                if (heldStudentText) {
                    const delayed = heldStudentText;
                    heldStudentText = '';
                    ingestStudentTranscript(delayed);
                } else if (lastSttActivityAt && lastSttActivityAt >= (lastAiSpeakEndedAt - 500)) {
                    // Student finished during the echo freeze — VAD may have missed
                    // create_response. Nudge once if still silent.
                    ensureDuplexReply();
                }
            }, ECHO_BLACKOUT_MS);
        };

        /**
         * While NexAI is delivering a scripted line, freeze barge-in so speaker echo
         * cannot cancel the greeting halfway.
         */
        const lockRealtimeListen = (locked) => {
            if (!realtimeReady) {
                return;
            }
            // Always resend instructions — a session.update with only audio wipes
            // the minted name/persona, and wrap then says the words "first name".
            const session = buildRealtimeSessionUpdate({
                audio: {
                    input: realtimeAudioInput(
                        turnDetectionPayload(false, {interrupt: false})
                    )
                }
            });
            const instr = realtimeInstructions();
            if (instr) {
                session.instructions = instr;
            }
            sendRealtimeEvent({
                type: 'session.update',
                session: session
            });
        };

        const isOpeningGuard = () => {
            return !!(openingLive || openingInFlight);
        };

        const applyOutboundMic = () => {
            if (!mediaStream) {
                return;
            }
            // Only the student mute button may disable tracks. Toggling enabled
            // for AI-hold often permanently stops WebRTC uplink (speech "not catching").
            const want = !mutedMic;
            mediaStream.getAudioTracks().forEach(function(t) {
                t.enabled = want;
            });
        };

        const holdMicForAi = (hold) => {
            micHoldForAi = !!hold;
            applyOutboundMic();
            if (hold) {
                try {
                    sendRealtimeEvent({type: 'input_audio_buffer.clear'});
                } catch (e) { /* ignore */ }
                clearSttBuffers();
            }
        };

        const releaseOpeningGuard = (spokenText) => {
            if (spokenText) {
                lastAiSpokenText = String(spokenText).trim();
            }
            lastAiSpeakEndedAt = Date.now();
            openingSpoken = true;
            openingInFlight = false;
            // Keep openingLive true through the settle so echo transcripts are dropped.
            openingLive = true;
            holdMicForAi(true);
            try {
                sendRealtimeEvent({type: 'input_audio_buffer.clear'});
            } catch (e2) { /* ignore */ }
            clearSttBuffers();
            lockRealtimeListen(true);
            window.setTimeout(function() {
                try {
                    sendRealtimeEvent({type: 'input_audio_buffer.clear'});
                } catch (e3) { /* ignore */ }
                clearSttBuffers();
                openingLive = false;
                holdMicForAi(false);
                if (!endConfirmActive) {
                    setDuplexAutoReply(true);
                }
                if (!listening && !mutedMic && !aiSpeaking) {
                    startListen();
                }
                // If the candidate already answered during the greeting settle,
                // VAD often missed create_response — poke once.
                if (lastStudentSpeechAt && lastStudentSpeechAt >= lastAiSpeakEndedAt) {
                    ensureDuplexReply();
                }
            }, OPENING_ECHO_MS);
        };

        const ensureRemoteAudioPlaying = () => {
            if (!remoteAudio) {
                return Promise.resolve(false);
            }
            try {
                remoteAudio.muted = false;
                remoteAudio.volume = 1;
                const playP = remoteAudio.play();
                if (playP && typeof playP.then === 'function') {
                    return playP.then(function() {
                        return true;
                    }).catch(function() {
                        return false;
                    });
                }
                return Promise.resolve(true);
            } catch (e) {
                return Promise.resolve(false);
            }
        };

        const speakViaRealtime = (clean, displayText, gen) => new Promise(function(resolve) {
            if (!realtimeReady || !clean) {
                resolve(false);
                return;
            }
            // One mouth: drop any in-flight Realtime reply before this line.
            if (realtimeResponseActive) {
                sendRealtimeEvent({type: 'response.cancel'});
                realtimeResponseActive = false;
            }
            scriptedRealtimeSpeak = true;
            // Freeze VAD barge-in for the whole scripted line (echo was cutting intros).
            lockRealtimeListen(true);
            holdMicForAi(true);
            const captionSrc = displayText || clean;
            const myGen = gen != null ? gen : speakGen;
            aiSpeaking = true;
            vizHot = true;
            setSpeakingUi(true);
            startDome();
            // Autoplay policies often leave the WebRTC <audio> paused — without this the
            // model "speaks" (events fire) but the student hears silence.
            ensureRemoteAudioPlaying();
            try {
                if (remoteAudio && remoteAudio.srcObject) {
                    hookAnalyserStream(remoteAudio.srcObject);
                }
            } catch (eTap) { /* synthetic amp still runs */ }
            setStreamCaptionVisible(false);
            let captionStarted = false;
            let settled = false;
            let heardAudio = false;
            const finish = function(ok) {
                if (settled) {
                    return;
                }
                settled = true;
                scriptedRealtimeSpeak = false;
                stopCaptionReveal();
                lastAiSpeakEndedAt = Date.now();
                if (captionSrc) {
                    lastAiSpokenText = String(captionSrc).trim();
                }
                if (myGen !== speakGen) {
                    // Barge-in replaced this line — restore mic unless opening still owns it.
                    if (!isOpeningGuard()) {
                        holdMicForAi(false);
                    }
                    resolve(false);
                    return;
                }
                if (!ok) {
                    // HD TTS fallback still has to speak this turn.
                    if (!openingInFlight && !openingLive) {
                        holdMicForAi(false);
                    }
                    resolve(false);
                    return;
                }
                // Only treat paused as a miss when we never actually received audio.
                // After a successful play, output_audio_buffer.stopped leaves the element
                // paused — that must NOT count as a failure (it killed the intro).
                if (remoteAudio && remoteAudio.paused && !heardAudio) {
                    try { console.warn('Realtime audio element paused with no audio — treating as miss'); } catch (eP) {}
                    if (!openingInFlight && !openingLive) {
                        holdMicForAi(false);
                    }
                    resolve(false);
                    return;
                }
                aiSpeaking = false;
                setSpeakingUi(false);
                try {
                    sendRealtimeEvent({type: 'input_audio_buffer.clear'});
                } catch (eClr) { /* ignore */ }
                // Non-opening scripted lines: brief hold then reopen mic.
                if (!openingInFlight && !openingLive) {
                    window.setTimeout(function() {
                        if (!openingInFlight && !openingLive) {
                            holdMicForAi(false);
                        }
                    }, 700);
                }
                resolve(true);
            };
            const beginCaption = function() {
                if (captionStarted || myGen !== speakGen) {
                    return;
                }
                captionStarted = true;
                const words = captionUnits(captionSrc);
                startCaptionReveal(captionSrc, Math.min(32000, 900 + words.length * 340), myGen);
            };
            const onMsg = function(ev) {
                let data = null;
                try { data = JSON.parse(ev.data); } catch (e) { return; }
                const typ = data && data.type;
                if (typ === 'output_audio_buffer.started' || typ === 'response.output_audio.delta' ||
                        typ === 'response.audio.delta') {
                    heardAudio = true;
                    realtimeResponseActive = true;
                    setSpeakingUi(true);
                    ensureRemoteAudioPlaying();
                    beginCaption();
                }
                // Finish only when playback stops — response.output_audio.done fires
                // while audio is still coming out of the speaker.
                if (typ === 'output_audio_buffer.stopped') {
                    dc.removeEventListener('message', onMsg);
                    finish(true);
                }
                if (typ === 'error') {
                    if (isBenignRealtimeError(data)) {
                        return;
                    }
                    dc.removeEventListener('message', onMsg);
                    finish(false);
                }
            };
            dc.addEventListener('message', onMsg);
            // Cancel any in-flight response first — do not fire a bare response.create.
            if (realtimeResponseActive) {
                sendRealtimeEvent({type: 'response.cancel'});
                realtimeResponseActive = false;
            }
            safeResponseCreate({
                output_modalities: ['audio'],
                instructions:
                    'You are NexAI on a live call. Speak English only — never Tamil, Hindi, Chinese, or ' +
                    'any other language. Paraphrase this turn in your own conversational words — do not ' +
                    'read it like a script. Keep the same ask. One question only:\n\n' + clean
            }).then(function(ok) {
                if (!ok) {
                    finish(false);
                    return;
                }
                // If audio events are delayed, start caption after a short delay — never at t=0 with full text.
                setTimeout(function() {
                    if (!settled && myGen === speakGen) {
                        beginCaption();
                    }
                }, 450);
                setTimeout(function() {
                    if (!settled && !heardAudio) {
                        try { dc.removeEventListener('message', onMsg); } catch (e2) {}
                        finish(false);
                    }
                }, 4000);
                setTimeout(function() {
                    if (!settled) {
                        try { dc.removeEventListener('message', onMsg); } catch (e2) {}
                        finish(heardAudio);
                    }
                }, 90000);
            });
        });

        const nudgeRealtime = (instructions) => new Promise(function(resolve) {
            if (!duplexRealtime || !realtimeReady || !dc || dc.readyState !== 'open') {
                resolve(false);
                return;
            }
            aiSpeaking = true;
            vizHot = true;
            setSpeakingUi(true);
            let heard = false;
            let done = false;
            const finish = function(ok) {
                if (done) {
                    return;
                }
                done = true;
                try { dc.removeEventListener('message', onNudge); } catch (e2) {}
                resolve(!!ok);
            };
            const onNudge = function(ev) {
                let data = null;
                try { data = JSON.parse(ev.data); } catch (e) { return; }
                const typ = data && data.type;
                if (typ === 'output_audio_buffer.started' || typ === 'response.output_audio.delta' ||
                        typ === 'response.audio.delta') {
                    heard = true;
                    realtimeResponseActive = true;
                }
                if (typ === 'output_audio_buffer.stopped') {
                    finish(heard);
                }
                if (typ === 'error') {
                    if (isBenignRealtimeError(data)) {
                        return;
                    }
                    finish(false);
                }
            };
            dc.addEventListener('message', onNudge);
            safeResponseCreate({
                output_modalities: ['audio'],
                instructions: String(instructions || '')
            }).then(function(ok) {
                if (!ok) {
                    finish(false);
                    return;
                }
                window.setTimeout(function() {
                    finish(heard);
                }, 20000);
            });
        });

        const codingRoundInstructions = (phase, extra) => {
            extra = extra || {};
            const title = String(extra.title || extra.problem_title || '').trim();
            const brief = String(extra.problem_statement || extra.statement || '')
                .replace(/\s+/g, ' ').trim().slice(0, 2400);
            const briefBlock = brief
                ? (' INTERNAL PROBLEM BRIEF (for your understanding only — never read aloud, ' +
                    'never quote verbatim): ' + brief +
                    ' Use this to judge their approach and ask relevant probes only.')
                : '';
            const named = title
                ? (' The on-screen problem is "' + title.slice(0, 80) + '".')
                : ' A NexPractice problem is on their screen.';
            const stay = title
                ? (' Every question MUST be about solving "' + title.slice(0, 80) +
                    '" only. Never invent a different DSA problem (no generic duplicates, ' +
                    'hash maps, or indexing unless that is exactly this problem).')
                : (' Every question MUST be about the on-screen NexPractice problem only. ' +
                    'Never invent a different DSA problem.');
            const lockBit = phase === 'open'
                ? (' The editor is unlocked — they are implementing. Prefer silence while they type. ' +
                    'You may receive EDITOR CODE SNAPSHOTs — use them to understand their code. ' +
                    'Occasionally (not every snapshot) ask ONE short question about a specific line ' +
                    'or choice in THEIR typed code after a pause. Never give the solution. ' +
                    'Never invent a new textbook question. Never repeat the same speech. ' +
                    'Never thank them or wrap up until the session is explicitly finished.')
                : (' The editor is still locked. Ask them to walk through THEIR approach for ' +
                    'this problem: data structure, main steps, time complexity, one edge case.');
            return (
                'You are NexAI. Speak English only. The conceptual / technical Q&A round is OVER. ' +
                'You are now in PROBLEM SOLVING.' + named + stay + briefBlock + ' ' +
                'Do NOT ask Java, DBMS, OS, SQL, or textbook CS questions. ' +
                'Do NOT read or recite the full problem statement. Never give solutions or write their code. ' +
                lockBit +
                (phase === 'open'
                    ? ' Keep each spoken turn under 22 words.'
                    : ' One short acknowledgement, then EXACTLY ONE question of 12–28 spoken words.') +
                ' If they interrupt, stop and listen.'
            );
        };

        const cancelDuplexPoke = () => {
            if (duplexPokeTimer) {
                window.clearTimeout(duplexPokeTimer);
                duplexPokeTimer = null;
            }
            cancelDuplexReplyWatch();
        };

        const clarifyWrapInstructions = () => (
            'You are NexAI in WRAP-UP after all coding tests passed. Speak English only. ' +
            'Answer brief clarifying questions about the problem or interview. ' +
            'Do NOT ask new coding questions, probe their code, or discuss output formatting. ' +
            'If they have no questions, stay silent and let the session close. ' +
            'Never invent extra thank-yous or follow-up technical drills.'
        );

        const enterClarifyWrap = () => {
            if (clarifyWrapActive) {
                return;
            }
            clarifyWrapActive = true;
            codingPhase = '';
            cancelDuplexPoke();
            setDuplexAutoReply(false);
            roundInstructions = clarifyWrapInstructions();
            lastSteerSig = '';
            if (duplexRealtime && realtimeReady) {
                try {
                    sendRealtimeEvent({
                        type: 'session.update',
                        session: buildRealtimeSessionUpdate({
                            instructions: realtimeInstructions(),
                            audio: {
                                input: realtimeAudioInput(
                                    turnDetectionPayload(false, {interrupt: false})
                                )
                            }
                        })
                    });
                } catch (eWrap) { /* ignore */ }
            }
        };

        const speakCodingPass = (line) => {
            const text = String(line || '').trim();
            if (!text || codingPassSpoken || codingPassInFlight) {
                return Promise.resolve(false);
            }
            if (!duplexRealtime || !realtimeReady) {
                return Promise.resolve(false);
            }
            codingPassInFlight = true;
            cancelDuplexPoke();
            return speakCodingBeat(text, {
                delayMs: 400,
                systemNote:
                    'SYSTEM: All coding tests passed. Congratulate once, invite clarifying questions, ' +
                    'then wait. Do not invent a second thank-you or wrap until the session ends.'
            }).then(function() {
                codingPassSpoken = true;
                codingPassInFlight = false;
                enterClarifyWrap();
                return true;
            }).catch(function() {
                codingPassSpoken = true;
                codingPassInFlight = false;
                enterClarifyWrap();
                return false;
            });
        };

        const onCodingPhase = (phase, extra) => {
            extra = extra || {};
            if (phase !== 'locked' && phase !== 'open') {
                return;
            }
            const same = codingPhase === phase;
            const firstHandoff = !codingVoiceSwitched;
            codingPhase = phase;
            roundInstructions = codingRoundInstructions(phase, extra);
            lastSteerSig = '';
            steerTopic = 'coding';
            // Later polls: keep coding instructions sticky without cancelling speech.
            if (!firstHandoff && same) {
                if (duplexRealtime && realtimeReady) {
                    sendRealtimeEvent({
                        type: 'session.update',
                        session: buildRealtimeSessionUpdate({
                            instructions: realtimeInstructions()
                        })
                    });
                }
                // Retry unlock announce if the first speak attempt failed.
                if (phase === 'open' && duplexRealtime && realtimeReady &&
                        !codingUnlockSpoken && !codingUnlockInFlight) {
                    const retryUnlock = String(extra.unlockLine || '').trim() || (
                        'Alright — that plan is solid enough. I\'m unlocking the editor now. ' +
                        'Go ahead and implement in NexPractice, run the tests when you\'re ready. ' +
                        'I can see your code and may ask about a line or two as you go — I won\'t give the solution.'
                    );
                    holdEditorLockUntilUnlockVoice = true;
                    setEditorLocked(true);
                    codingUnlockInFlight = true;
                    cancelDuplexPoke();
                    speakCodingBeat(retryUnlock, {
                        quietMs: 10000,
                        delayMs: 400,
                        systemNote:
                            'SYSTEM: Editor unlocked. Announce unlock briefly, then prefer silence while they type.'
                    }).then(function(ok) {
                        codingUnlockInFlight = false;
                        if (ok) {
                            codingUnlockSpoken = true;
                            holdEditorLockUntilUnlockVoice = false;
                            setEditorLocked(false);
                            lastCodeFeedAt = 0;
                            lastCodeFeedText = '';
                            codeFeedCount = 0;
                        }
                    }).catch(function() {
                        codingUnlockInFlight = false;
                    });
                }
                return;
            }
            // locked → open: Realtime must say the unlock line (timeline alone is not enough).
            if (!firstHandoff && !same && phase === 'open') {
                if (duplexRealtime && realtimeReady) {
                    sendRealtimeEvent({
                        type: 'session.update',
                        session: buildRealtimeSessionUpdate({
                            instructions: realtimeInstructions()
                        })
                    });
                }
                if (codingUnlockInFlight) {
                    return;
                }
                if (codingUnlockSpoken) {
                    return;
                }
                const unlockLine = String(extra.unlockLine || '').trim() || (
                    'Alright — that plan is solid enough. I\'m unlocking the editor now. ' +
                    'Go ahead and implement in NexPractice, run the tests when you\'re ready. ' +
                    'I can see your code and may ask about a line or two as you go — I won\'t give the solution.'
                );
                if (!duplexRealtime || !realtimeReady) {
                    holdEditorLockUntilUnlockVoice = false;
                    setEditorLocked(false);
                    return;
                }
                holdEditorLockUntilUnlockVoice = true;
                setEditorLocked(true);
                codingUnlockInFlight = true;
                cancelDuplexPoke();
                // Let the last approach question finish, then announce unlock smoothly.
                speakCodingBeat(unlockLine, {
                    quietMs: 12000,
                    delayMs: 500,
                    systemNote:
                        'SYSTEM: Smooth transition — editor is unlocking. Finish any current sentence, ' +
                        'then announce unlock and invite them to implement. Prefer silence while they type. ' +
                        'Ask only about THEIR typed code after pauses. Do not invent wrap-ups.'
                }).then(function(ok) {
                    codingUnlockInFlight = false;
                    // Only lock the flag on success so a failed speak can retry next poll.
                    if (ok) {
                        codingUnlockSpoken = true;
                        holdEditorLockUntilUnlockVoice = false;
                        setEditorLocked(false);
                        lastCodeFeedAt = 0;
                        lastCodeFeedText = '';
                        codeFeedCount = 0;
                    }
                }).catch(function() {
                    codingUnlockInFlight = false;
                });
                return;
            }
            if (!firstHandoff && !same && duplexRealtime && realtimeReady) {
                // open → locked (rare): refresh instructions only.
                sendRealtimeEvent({
                    type: 'session.update',
                    session: buildRealtimeSessionUpdate({
                        instructions: realtimeInstructions()
                    })
                });
                return;
            }

            // ——— First coding cutover: wait for the current Q&A question to finish. ———
            cancelDuplexPoke();
            resetDuplexTurn();
            codingVoiceSwitched = true;
            codingHandoffInFlight = true;
            codingHandoffSpoken = false;
            codingHandoffMuteUntil = Date.now() + 28000;
            // Stop follow-up Q&A, but do not hard-cancel the live question mid-sentence.
            setDuplexAutoReply(false);

            const title = String(extra.title || extra.problem_title || '').trim() ||
                'the problem on your screen';
            const brief = String(extra.problem_statement || extra.statement || '')
                .replace(/\s+/g, ' ').trim().slice(0, 1200);
            const first = studentFirstName();
            const handoffLine = String(extra.handoffLine || '').trim() || (
                'Alright ' + first + ' — let\'s park the spoken technical questions and switch to coding. ' +
                'Open ' + title + ' on your screen — the editor stays locked for now. ' +
                'Walk me through your approach: data structure, main steps, time complexity, and one edge case. ' +
                'I\'ll unlock the editor when that plan is solid. I will not solve it for you.'
            );

            if (!duplexRealtime || !realtimeReady) {
                // HD TTS path — speakLatest / speak() will voice the engine handoff.
                flushPendingIdeMount();
                codingHandoffInFlight = false;
                return;
            }

            waitForRealtimeQuiet(14000).then(function() {
                // Q&A audio finished — only now reveal the editor so the shift is not forced mid-question.
                flushPendingIdeMount();
                if (aiSpeaking || realtimeResponseActive) {
                    interruptRealtime();
                }
                try {
                    sendRealtimeEvent({
                        type: 'conversation.item.create',
                        item: {
                            type: 'message',
                            role: 'system',
                            content: [{
                                type: 'input_text',
                                text:
                                    'SYSTEM CUTOVER (smooth): Technical Q&A is now OVER. Do not ask Java, DBMS, OS, SQL, ' +
                                    'indexing, or resume questions again. Coding round started. On-screen problem: "' +
                                    title.slice(0, 80) + '".' +
                                    (brief
                                        ? (' Internal brief (never read aloud): ' + brief.slice(0, 900) + '.')
                                        : '') +
                                    ' Editor is locked. Transition warmly into coding, then ask ' +
                                    'only about their approach for THIS problem.'
                            }]
                        }
                    });
                } catch (eSys) { /* ignore */ }
                sendRealtimeEvent({
                    type: 'session.update',
                    session: buildRealtimeSessionUpdate({
                        instructions: realtimeInstructions(),
                        audio: {
                            input: realtimeAudioInput(
                                turnDetectionPayload(false, {interrupt: false})
                            )
                        }
                    })
                });
                return new Promise(function(resolve) {
                    window.setTimeout(function() {
                        speakViaRealtime(stripForSpeech(handoffLine), handoffLine).then(function(ok) {
                            if (!ok) {
                                return speak(handoffLine).then(function() {
                                    return 'tts';
                                });
                            }
                            return 'realtime';
                        }).then(function(via) {
                            codingHandoffSpoken = true;
                            codingHandoffInFlight = false;
                            codingHandoffMuteUntil = 0;
                            if (via === 'realtime') {
                                finalizeAiChat(handoffLine, {skipLog: true, engineAuthored: true});
                            }
                            if (!endConfirmActive && !root._wrapPlaying) {
                                setDuplexAutoReply(true);
                            }
                            return waitUntilQuiet().then(function() {
                                resolve(true);
                            });
                        }).catch(function() {
                            codingHandoffSpoken = true;
                            codingHandoffInFlight = false;
                            codingHandoffMuteUntil = 0;
                            try {
                                finalizeAiChat(handoffLine, {skipLog: true, engineAuthored: true});
                            } catch (eF) { /* ignore */ }
                            if (!endConfirmActive) {
                                setDuplexAutoReply(true);
                            }
                            resolve(false);
                        });
                    }, 500);
                });
            });
        };

        const nudgeWrap = () => {
            if (!duplexRealtime || !realtimeReady) {
                return Promise.resolve(false);
            }
            cancelDuplexPoke();
            cancelDuplexReplyWatch();
            // Cut any in-flight last-question reply immediately — wrap is closing thanks only.
            interruptRealtime();
            setDuplexAutoReply(false);
            const first = studentFirstName();
            const wrapLine = 'Thanks for your time today, ' + first + '. Your report is ready.';
            roundInstructions =
                'You are NexAI. Speak English only. The interview is finished. ' +
                'Say ONLY this closing (paraphrase allowed, same meaning): "' + wrapLine + '" ' +
                'Do not answer or continue any prior question. Do not ask anything. ' +
                'Never say the words "first name" or "firstname". Do not read scores or HTTP errors.';
            sendRealtimeEvent({
                type: 'session.update',
                session: buildRealtimeSessionUpdate({
                    instructions: realtimeInstructions(),
                    audio: {
                        input: realtimeAudioInput(
                            turnDetectionPayload(false, {interrupt: false})
                        )
                    }
                })
            });
            return speakViaRealtime(stripForSpeech(wrapLine), wrapLine).then(function(ok) {
                if (!ok) {
                    return speak(wrapLine).then(function() {
                        return true;
                    });
                }
                return true;
            }).then(function() {
                return waitUntilQuiet().then(function() {
                    return true;
                });
            }).catch(function() {
                return false;
            });
        };

        /**
         * The engine asked for permission to end. In duplex the engine never speaks, so
         * voice the confirm question here and hold Realtime on a yes / no.
         */
        const askEndConfirm = (turns) => {
            endConfirmActive = true;
            if (endConfirmSpoken) {
                return Promise.resolve(false);
            }
            endConfirmSpoken = true;
            const assistants = (turns || []).filter(function(t) {
                return t.role === 'assistant';
            });
            const fromEngine = assistants.length
                ? String(assistants[assistants.length - 1].content || '').trim()
                : '';
            const ask = /\?/.test(fromEngine)
                ? fromEngine
                : 'Do you want to end the interview now? Say yes to wrap up, or no to keep going.';
            if (!duplexRealtime || !realtimeReady) {
                finalizeAiChat(ask);
                return speak(ask).then(function() {
                    startListen();
                    return true;
                });
            }
            interruptRealtime();
            setDuplexAutoReply(false);
            roundInstructions =
                'You are NexAI. Speak English only. The candidate asked to finish. Ask ONLY: ' +
                '"Do you want to end the interview now? Say yes to wrap up, or no to continue." ' +
                'Then STOP and wait. Do not ask any other question. Do not start a new topic. ' +
                'Do not give feedback or scores. If they say yes/yeah/yep/sure, stay silent.';
            sendRealtimeEvent({
                type: 'session.update',
                session: buildRealtimeSessionUpdate({
                    instructions: realtimeInstructions(),
                    audio: {
                        input: realtimeAudioInput(
                            turnDetectionPayload(true, {interrupt: true})
                        )
                    }
                })
            });
            lastSteerSig = '';
            // Avoid log_turn for the confirm (finalizeAiChat would POST while endConfirmActive).
            appendChatBubble('assistant', ask);
            return speakViaRealtime(stripForSpeech(ask), ask).then(function(ok) {
                // Keep auto-reply OFF until yes/no is scored — otherwise Realtime invents
                // another coding question over the confirm.
                if (!listening && !mutedMic) {
                    startListen();
                }
                if (!ok && !realtimeVoiceOk) {
                    return speak(ask);
                }
                return ok;
            });
        };

        const clearEndConfirm = () => {
            if (!endConfirmActive && !endConfirmSpoken) {
                return;
            }
            endConfirmActive = false;
            endConfirmSpoken = false;
            roundInstructions = codingPhase ? codingRoundInstructions(codingPhase, {}) : '';
            lastSteerSig = '';
            if (duplexRealtime && realtimeReady) {
                sendRealtimeEvent({
                    type: 'session.update',
                    session: buildRealtimeSessionUpdate({
                        instructions: realtimeInstructions()
                    })
                });
                setDuplexAutoReply(true);
            }
        };

        const injectTopicCue = (text, topic) => {
            // Do not create fake "user" conversation items — Realtime treats them as
            // the candidate speaking and invents the next question with no answer.
            return false;
        };

        const steerRealtimeTopic = (topic, cue) => {
            if (!duplexRealtime || !realtimeReady || openingLive) {
                return;
            }
            // Coding owns the persona — never re-inject Java/DBMS Q&A coach cues.
            if (codingPhase === 'locked' || codingPhase === 'open' || codingVoiceSwitched) {
                return;
            }
            const topicBit = String(topic || steerTopic || '').trim().slice(0, 80);
            const cueBit = String(cue || '').replace(/^\s*hidden\s+coach:?\s*/gi, '').trim().slice(0, 260);
            let agendaBit = '';
            if (qaAgenda.length) {
                const n = Math.min(Math.max(0, qaAgendaIndex), qaAgenda.length - 1);
                const numbered = qaAgenda.map(function(t, i) {
                    return (i + 1) + '. ' + t;
                }).join(' → ');
                agendaBit = ' AGENDA (strict order): ' + numbered +
                    '. You are on item ' + (n + 1) + ' of ' + qaAgenda.length +
                    ' (' + qaAgenda[n] + '). Do not skip ahead to later items.';
            }
            if (!topicBit && !cueBit && !agendaBit) {
                return;
            }
            const steer = agendaBit +
                (topicBit ? (' Stay on competency: ' + topicBit + '.') : '') +
                (cueBit ? (' Coach note (do not read aloud): ' + cueBit + '.') : '') +
                ' If they change the subject, do not follow them and do not ask a new question. ' +
                'Otherwise follow the AGENDA item above, including a coach note that says MOVE ON.';
            // Resending identical instructions burns Realtime tokens and drops the prompt cache.
            if (steer === lastSteerSig) {
                return;
            }
            lastSteerSig = steer;
            sendRealtimeEvent({
                type: 'session.update',
                session: buildRealtimeSessionUpdate({
                    instructions: realtimeInstructions(steer)
                })
            });
        };

        const kickRealtimeOpening = (openText) => new Promise(function(resolve) {
            if (!realtimeReady || !dc || dc.readyState !== 'open') {
                resolve(false);
                return;
            }
            setStatus('Voice: Realtime');
            openingLive = true;
            aiSpeaking = true;
            vizHot = true;
            setSpeakingUi(true);
            // Must resend instructions — audio-only session.update wipes the minted briefing.
            sendRealtimeEvent({
                type: 'session.update',
                session: buildRealtimeSessionUpdate({
                    instructions: realtimeInstructions(),
                    audio: {
                        input: realtimeAudioInput(
                            turnDetectionPayload(false, {interrupt: false})
                        )
                    }
                })
            });
            let heard = false;
            let done = false;
            const finish = function(ok) {
                if (done) {
                    return;
                }
                done = true;
                try { dc.removeEventListener('message', onKick); } catch (e2) {}
                lastAiSpeakEndedAt = Date.now();
                aiSpeaking = false;
                vizHot = false;
                setSpeakingUi(false);
                // Caller owns openingLive / VAD via releaseOpeningGuard.
                openingLive = true;
                holdMicForAi(true);
                try {
                    sendRealtimeEvent({type: 'input_audio_buffer.clear'});
                } catch (eClr) { /* ignore */ }
                resolve(!!ok);
            };
            const onKick = function(ev) {
                let data = null;
                try { data = JSON.parse(ev.data); } catch (e) { return; }
                const typ = data && data.type;
                if (typ === 'output_audio_buffer.started' || typ === 'response.output_audio.delta' ||
                        typ === 'response.audio.delta') {
                    heard = true;
                    realtimeResponseActive = true;
                    realtimeVoiceOk = true;
                }
                if (typ === 'output_audio_buffer.stopped') {
                    finish(heard);
                }
                if (typ === 'error') {
                    if (isBenignRealtimeError(data)) {
                        return;
                    }
                    try { console.warn('Realtime opening error', data); } catch (e3) {}
                }
            };
            dc.addEventListener('message', onKick);
            const first = studentFirstName();
            // The service already chose (and logged) the opening question; speak that one.
            const openQuestion = String(openText || '')
                .replace(/^\s*(hi|hey|hello|welcome|good to meet you)[^.!?]*[.!?]\s*/i, '')
                .replace(/^\s*(i'?m|i am|this is)\s+[^.!?]*[.!?]\s*/i, '')
                .replace(/^\s*i read your resume\.\s*/i, '')
                .trim();
            let ask;
            if (openQuestion.length >= 20) {
                ask = 'then ask this exact question in natural spoken English, keeping every college, ' +
                    'company, and project name in full: "' + openQuestion.slice(0, 420) + '" ' +
                    'Do not add a second question.';
            } else {
                let agendaAsk = 'on AGENDA item 1 (the first focus topic in your instructions)';
                if (qaAgenda.length) {
                    agendaAsk = 'on AGENDA item 1: ' + qaAgenda[0] +
                        ' — not a later item, not a random resume question unless item 1 is resume';
                }
                ask = 'then ask EXACTLY ONE concrete interview question ' + agendaAsk + '.';
            }
            safeResponseCreate({
                output_modalities: ['audio'],
                instructions:
                    'You are NexAI, the interviewer. ' + first + ' is the CANDIDATE, not you — never say ' +
                    '"I\'m ' + first + '". Speak English only. Say "Hi ' + first + ', I\'m NexAI." in one short ' +
                    'sentence, ' + ask + ' Then stop and wait. Never use any name other than ' + first +
                    ' for the candidate. Never use Tamil, Hindi, Chinese, or any language other than English. ' +
                    'Do not mention scores or the coding editor. If they later try to change the subject, stay on this question.'
            }).then(function(ok) {
                if (!ok) {
                    finish(false);
                    return;
                }
                window.setTimeout(function() {
                    finish(heard);
                }, 25000);
            });
        });

        const toastHost = () => root.querySelector('[data-region="toasts"]');

        const hideVoiceToast = () => {
            const host = toastHost();
            if (!host) {
                return;
            }
            host.innerHTML = '';
            host.hidden = true;
            if (voiceToastTimer) {
                window.clearTimeout(voiceToastTimer);
                voiceToastTimer = 0;
            }
        };

        const showVoiceToast = (kind) => {
            const host = toastHost();
            if (!host) {
                return;
            }
            const msg = host.getAttribute('data-msg-' + kind) || '';
            const reconnectLabel = host.getAttribute('data-reconnect') || 'Reconnect';
            const reconnecting = kind === 'reconnecting';
            const canReconnect = kind === 'lost' || kind === 'failed';
            host.hidden = false;
            host.innerHTML =
                '<div class="nxi-toast nxi-toast--' + kind + '" role="status">' +
                    '<p class="nxi-toast__msg">' + esc(msg) + '</p>' +
                    (canReconnect
                        ? ('<button type="button" class="nxi-toast__btn" data-action="reconnect-voice">' +
                            esc(reconnectLabel) + '</button>')
                        : '') +
                    (reconnecting ? '<span class="nxi-toast__spin" aria-hidden="true"></span>' : '') +
                '</div>';
            const btn = host.querySelector('[data-action="reconnect-voice"]');
            if (btn) {
                btn.addEventListener('click', function() {
                    reconnectRealtime();
                });
            }
            if (kind === 'reconnected') {
                if (voiceToastTimer) {
                    window.clearTimeout(voiceToastTimer);
                }
                voiceToastTimer = window.setTimeout(hideVoiceToast, 2800);
            }
        };

        const teardownRealtime = () => {
            realtimeReady = false;
            realtimeConnecting = false;
            if (realtimeIceLostTimer) {
                window.clearTimeout(realtimeIceLostTimer);
                realtimeIceLostTimer = 0;
            }
            stopDuplexScoreClip(false);
            try {
                if (dc) {
                    dc.close();
                }
            } catch (e1) { /* ignore */ }
            dc = null;
            try {
                if (pc) {
                    pc.oniceconnectionstatechange = null;
                    pc.onconnectionstatechange = null;
                    pc.close();
                }
            } catch (e2) { /* ignore */ }
            pc = null;
            if (remoteAudio) {
                try {
                    remoteAudio.srcObject = null;
                    if (remoteAudio.parentNode) {
                        remoteAudio.parentNode.removeChild(remoteAudio);
                    }
                } catch (e3) { /* ignore */ }
                remoteAudio = null;
            }
        };

        const noteRealtimeLost = (reason) => {
            if (root._redirecting || root._wrapPlaying || root.dataset.phase !== 'live') {
                return;
            }
            if (realtimeConnecting || realtimeReconnectInFlight) {
                return;
            }
            realtimeReady = false;
            if (realtimeLostAt && (Date.now() - realtimeLostAt) < 1600) {
                return;
            }
            realtimeLostAt = Date.now();
            try { console.warn('Realtime lost', reason); } catch (e) {}
            if (openingSpoken && !realtimeAutoRetryUsed) {
                realtimeAutoRetryUsed = true;
                reconnectRealtime();
                return;
            }
            showVoiceToast('lost');
        };

        const reconnectRealtime = () => {
            if (realtimeConnecting || realtimeReconnectInFlight) {
                return Promise.resolve(false);
            }
            realtimeReconnectInFlight = true;
            showVoiceToast('reconnecting');
            teardownRealtime();
            useRealtime = true;
            return connectRealtime().then(function(ok) {
                realtimeReconnectInFlight = false;
                if (ok) {
                    if (openingSpoken && !endConfirmActive) {
                        setDuplexAutoReply(true);
                    }
                    showVoiceToast('reconnected');
                    return true;
                }
                showVoiceToast('failed');
                return false;
            }).catch(function() {
                realtimeReconnectInFlight = false;
                showVoiceToast('failed');
                return false;
            });
        };

        const bindRealtimeWatch = () => {
            if (realtimeWatchBound) {
                return;
            }
            realtimeWatchBound = true;
            window.addEventListener('offline', function() {
                if (root.dataset.phase === 'live') {
                    showVoiceToast('offline');
                }
            });
            window.addEventListener('online', function() {
                if (root.dataset.phase !== 'live') {
                    return;
                }
                if (!realtimeReady) {
                    showVoiceToast('lost');
                } else {
                    hideVoiceToast();
                }
            });
        };

        const userTranscriptFromEvent = (data) => {
            const item = data && data.item;
            if (!item || item.role !== 'user') {
                return '';
            }
            const content = item.content;
            if (!Array.isArray(content)) {
                return String(item.transcript || '').trim();
            }
            let out = '';
            content.forEach(function(part) {
                const t = part && (part.transcript || part.text);
                if (t) {
                    out += ' ' + String(t);
                }
            });
            return out.trim();
        };

        const connectRealtime = () => {
            // Duplex Realtime: native VAD + coral voice. Gladia/Whisper only if WebRTC fails.
            // Default on when cfg.realtime is true; falls back to HD TTS if token/WebRTC fails.
            if (cfg.realtime === false || cfg.realtime === 0 || cfg.realtime === '0') {
                useRealtime = false;
                return Promise.resolve(false);
            }
            useRealtime = true;
            if (realtimeConnecting) {
                return Promise.resolve(false);
            }
            if (realtimeReady && dc && dc.readyState === 'open') {
                return Promise.resolve(true);
            }
            if (pc || dc) {
                teardownRealtime();
            }
            if (!cfg.sessionid || !window.RTCPeerConnection) {
                useRealtime = false;
                return Promise.resolve(false);
            }
            realtimeConnecting = true;
            return call(cfg, 'realtime_token', {sessionid: cfg.sessionid}).then(function(parsed) {
                const token = (parsed && parsed.realtime) || {};
                if (!token.ok || !token.value) {
                    throw new Error(token.error || 'realtime_token_failed');
                }
                pc = new RTCPeerConnection();
                remoteAudio = document.createElement('audio');
                remoteAudio.autoplay = true;
                remoteAudio.setAttribute('playsinline', 'true');
                document.body.appendChild(remoteAudio);
                pc.ontrack = function(e) {
                    remoteAudio.srcObject = e.streams[0];
                    remoteAudio.muted = false;
                    remoteAudio.volume = 1;
                    ensureRemoteAudioPlaying();
                    try { hookAnalyserStream(e.streams[0]); } catch (errA) { /* ignore */ }
                };
                if (mediaStream) {
                    mediaStream.getAudioTracks().forEach(function(track) {
                        pc.addTrack(track, mediaStream);
                    });
                }
                dc = pc.createDataChannel('oai-events');
                pc.oniceconnectionstatechange = function() {
                    const st = pc && pc.iceConnectionState;
                    if (st === 'failed' || st === 'disconnected') {
                        if (st === 'disconnected' && openingSpoken && root.dataset.phase === 'live') {
                            showVoiceToast('weak');
                        }
                        if (realtimeIceLostTimer) {
                            window.clearTimeout(realtimeIceLostTimer);
                        }
                        realtimeIceLostTimer = window.setTimeout(function() {
                            realtimeIceLostTimer = 0;
                            const now = pc && pc.iceConnectionState;
                            if (now === 'failed' || now === 'disconnected' || now === 'closed') {
                                noteRealtimeLost('ice');
                            }
                        }, st === 'failed' ? 400 : 2500);
                    } else if (st === 'connected' || st === 'completed') {
                        if (realtimeIceLostTimer) {
                            window.clearTimeout(realtimeIceLostTimer);
                            realtimeIceLostTimer = 0;
                        }
                        if (realtimeReady && openingSpoken) {
                            hideVoiceToast();
                        }
                    }
                };
                pc.onconnectionstatechange = function() {
                    if (pc && pc.connectionState === 'failed') {
                        noteRealtimeLost('pc');
                    }
                };
                return new Promise(function(resolve, reject) {
                    let finished = false;
                    const finishConnect = function(ok, err) {
                        if (finished) {
                            return;
                        }
                        finished = true;
                        realtimeConnecting = false;
                        if (err) {
                            reject(err);
                            return;
                        }
                        resolve(!!ok);
                    };
                    const openTimer = window.setTimeout(function() {
                        finishConnect(false);
                    }, 20000);
                    dc.addEventListener('open', function() {
                        window.clearTimeout(openTimer);
                        const voice = token.voice || 'coral';
                        duplexRealtime = token.duplex !== false;
                        realtimeTranscribe = !!token.transcribe;
                        // Persona, topics, faculty briefing and resume facts live here. Any
                        // later session.update must resend them or Realtime forgets the resume.
                        baseInstructions = String(token.instructions || '');
                        realtimeTruncation = token.truncation || null;
                        realtimeItemIds = [];
                        realtimeCompactAt = 0;
                        const td = turnDetectionPayload(false, {interrupt: false});
                        sendRealtimeEvent({
                            type: 'session.update',
                            session: buildRealtimeSessionUpdate({
                                instructions: realtimeInstructions(),
                                audio: {
                                    input: realtimeAudioInput(td),
                                    output: {voice: voice}
                                }
                            })
                        });
                        realtimeReady = true;
                        useWhisper = false;
                        stopRecorder();
                        preferRealtimeSpeak = cfg.realtimeSpeak !== false && cfg.realtimeSpeak !== 0 &&
                            cfg.realtimeSpeak !== '0';
                        setStatus('Voice: Realtime');
                        bindRealtimeWatch();
                        if (!finished) {
                            finishConnect(true);
                        } else {
                            setDuplexAutoReply(!!openingSpoken);
                        }
                    });
                    dc.addEventListener('close', function() {
                        if (root._redirecting || root._wrapPlaying) {
                            return;
                        }
                        if (realtimeReady) {
                            noteRealtimeLost('close');
                        }
                    });
                    dc.addEventListener('message', function(ev) {
                    let data = null;
                    try { data = JSON.parse(ev.data); } catch (e) { return; }
                    const typ = data && data.type;
                    if (typ === 'output_audio_buffer.started' || typ === 'response.output_audio.delta' ||
                            typ === 'response.audio.delta') {
                        aiSpeaking = true;
                        vizHot = true;
                        realtimeVoiceOk = true;
                        realtimeResponseActive = true;
                        duplexReplySinceSubmit = true;
                        cancelDuplexReplyWatch();
                        stopTTS();
                        aiSpeaking = true;
                        vizHot = true;
                        setSpeakingUi(true);
                        aiSpeakStartedAt = Date.now();
                        if (remoteAudio) {
                            ensureRemoteAudioPlaying();
                        }
                    }
                    if (typ === 'response.output_audio_transcript.delta' ||
                            typ === 'response.audio_transcript.delta') {
                        if (duplexRealtime && !scriptedRealtimeSpeak) {
                            if (codingHandoffMuteUntil && Date.now() < codingHandoffMuteUntil) {
                                return;
                            }
                            liveAiTranscript += String(data.delta || '');
                            if (liveAiTranscript) {
                                revealCaption(liveAiTranscript, 0.88);
                            }
                        }
                    }
                    if (typ === 'response.output_audio_transcript.done' ||
                            typ === 'response.audio_transcript.done') {
                        if (duplexRealtime && !scriptedRealtimeSpeak) {
                            if (codingHandoffMuteUntil && Date.now() < codingHandoffMuteUntil) {
                                liveAiTranscript = '';
                                return;
                            }
                            const full = String(data.transcript || liveAiTranscript || '').trim();
                            liveAiTranscript = '';
                            if (full) {
                                lastAiSpokenText = full;
                                finalizeAiChat(full);
                            }
                        }
                    }
                    if (typ === 'output_audio_buffer.stopped') {
                        realtimeResponseActive = false;
                        if (duplexRealtime) {
                            lastAiSpeakEndedAt = Date.now();
                            // Scripted / opening paths own settle + mic restore. Letting
                            // this branch open listen mid-greeting was how speaker echo
                            // became a "student" turn and interrupted NexAI.
                            if (scriptedRealtimeSpeak || isOpeningGuard()) {
                                maybeCompactRealtimeHistory();
                                return;
                            }
                            aiSpeaking = false;
                            vizHot = false;
                            setSpeakingUi(false);
                            // Close the prior student merge window so the next answer
                            // cannot inherit "I don't know" / unclear chips.
                            resetDuplexTurn();
                            freezeDuplexForEcho();
                            scheduleListenAfterSpeak();
                        }
                        maybeCompactRealtimeHistory();
                    }
                    if (typ === 'response.done') {
                        maybeCompactRealtimeHistory();
                    }
                    if (typ === 'input_audio_buffer.speech_started') {
                        speechStartedAt = Date.now();
                        lastStudentSpeechAt = Date.now();
                        if (scriptedRealtimeSpeak || isOpeningGuard() || mutedMic) {
                            return;
                        }
                        // Native interrupt_response handles duplex barge-in.
                        // Only cancel scripted speakViaRealtime when not duplex.
                        if (!duplexRealtime && aiSpeaking && preferRealtimeSpeak &&
                                (Date.now() - aiSpeakStartedAt) > BARGE_GUARD_MS) {
                            interruptRealtime();
                        }
                        if (duplexRealtime && !realtimeTranscribe && !mutedMic) {
                            startDuplexScoreClip();
                        }
                    }
                    if (typ === 'input_audio_buffer.speech_stopped') {
                        if (duplexRealtime && !realtimeTranscribe) {
                            stopDuplexScoreClip(true);
                        }
                    }
                    if (typ === 'conversation.item.input_audio_transcription.completed') {
                        const transcript = String(
                            data.transcript || (data.item && data.item.content && data.item.content[0]
                                && data.item.content[0].transcript) || ''
                        ).trim();
                        speechStartedAt = 0;
                        lastSttActivityAt = Date.now();
                        if (!realtimeTranscribe) {
                            return;
                        }
                        ingestStudentTranscript(transcript);
                    }
                    if (typ === 'conversation.item.created' || typ === 'conversation.item.added' ||
                            typ === 'conversation.item.done') {
                        trackRealtimeItem(data);
                        const fromItem = userTranscriptFromEvent(data);
                        if (fromItem) {
                            lastSttActivityAt = Date.now();
                            ingestStudentTranscript(fromItem);
                        }
                    }
                    if (typ === 'error') {
                        if (!isBenignRealtimeError(data)) {
                            try { console.warn('Realtime error', data); } catch (e2) {}
                        }
                    }
                    });
                    pc.createOffer().then(function(offer) {
                        return pc.setLocalDescription(offer).then(function() {
                            return fetch('https://api.openai.com/v1/realtime/calls', {
                                method: 'POST',
                                body: offer.sdp,
                                headers: {
                                    Authorization: 'Bearer ' + token.value,
                                    'Content-Type': 'application/sdp'
                                }
                            });
                        });
                    }).then(function(resp) {
                        if (!resp.ok) {
                            return resp.text().then(function(body) {
                                throw new Error('WebRTC SDP failed: ' + resp.status + ' ' + body.slice(0, 180));
                            });
                        }
                        return resp.text();
                    }).then(function(answerSdp) {
                        return pc.setRemoteDescription({type: 'answer', sdp: answerSdp});
                    }).catch(function(err) {
                        window.clearTimeout(openTimer);
                        finishConnect(false, err);
                    });
                });
            }).catch(function(err) {
                realtimeConnecting = false;
                realtimeReady = false;
                stopDuplexScoreClip(false);
                try { console.warn('NexInterview realtime failed', err); } catch (e) {}
                if (!openingSpoken) {
                    useRealtime = false;
                    duplexRealtime = false;
                    realtimeTranscribe = false;
                    preferRealtimeSpeak = false;
                } else {
                    noteRealtimeLost('connect');
                }
                return false;
            });
        };

        const speakCloudSynced = (clean, gen, displayText) => call(cfg, 'tts', {
            sessionid: cfg.sessionid || '',
            message: clean
        }).then(function(parsed) {
            if (gen != null && gen !== speakGen) {
                return;
            }
            const tts = (parsed && parsed.tts) || {};
            if (!tts.ok || !tts.audio_base64) {
                throw new Error(tts.error || 'Cloud voice unavailable');
            }
            const captionSrc = displayText || clean;
            return new Promise(function(resolve, reject) {
                if (gen != null && gen !== speakGen) {
                    resolve();
                    return;
                }
                const blob = b64ToBlob(tts.audio_base64, tts.content_type || 'audio/mpeg');
                if (audioObjectUrl) {
                    URL.revokeObjectURL(audioObjectUrl);
                }
                audioObjectUrl = URL.createObjectURL(blob);
                const audio = new Audio(audioObjectUrl);
                audio.crossOrigin = 'anonymous';
                audio.volume = 1;
                currentAudio = audio;
                aiSpeaking = true;
                setSpeakingUi(true);
                startDome();
                stopCaptionReveal();
                const startedAt = Date.now();
                const words = captionUnits(captionSrc);
                const estimatedMs = Math.max(1200, Math.min(45000, 500 + words.length * 340));
                const sync = function() {
                    if (gen != null && gen !== speakGen) {
                        stopCaptionReveal();
                        try { audio.ontimeupdate = null; } catch (eSync) { /* ignore */ }
                        return;
                    }
                    let p = 0;
                    if (audio.duration && isFinite(audio.duration) && audio.duration > 0.25) {
                        p = audio.currentTime / audio.duration;
                    } else {
                        p = (Date.now() - startedAt) / estimatedMs;
                    }
                    revealCaption(captionSrc, Math.min(0.98, Math.max(0, p)), gen);
                };
                revealCaption(captionSrc, 0.02, gen);
                captionTimer = setInterval(sync, 40);
                audio.ontimeupdate = sync;
                audio.onended = function() {
                    if (gen != null && gen !== speakGen) {
                        resolve();
                        return;
                    }
                    stopCaptionReveal();
                    try { audio.ontimeupdate = null; } catch (eEnd) { /* ignore */ }
                    resolve();
                };
                audio.onerror = function() {
                    stopCaptionReveal();
                    reject(new Error('Audio playback failed'));
                };
                audio.onplaying = function() {
                    hookAnalyser(audio);
                };
                try {
                    if (audioCtx && audioCtx.state === 'suspended') {
                        audioCtx.resume();
                    }
                } catch (eResume) { /* ignore */ }
                const p = audio.play();
                if (p && typeof p.then === 'function') {
                    p.catch(reject);
                }
            });
        });

        const speakBrowserFallback = (clean, displayText, gen) => new Promise(function(resolve) {
            const captionSrc = displayText || clean;
            const myGen = gen != null ? gen : speakGen;
            aiSpeaking = true;
            setSpeakingUi(true);
            startDome();
            const words = captionUnits(captionSrc);
            startCaptionReveal(captionSrc, Math.min(32000, 700 + words.length * 320), myGen);
            if (!window.speechSynthesis) {
                setSpeakingUi(false);
                resolve();
                return;
            }
            const utter = new SpeechSynthesisUtterance(clean);
            utter.lang = lang;
            utter.rate = 1.02;
            utter.onend = function() {
                if (myGen !== speakGen) {
                    resolve();
                    return;
                }
                stopCaptionReveal();
                setSpeakingUi(false);
                resolve();
            };
            utter.onerror = function() {
                if (myGen !== speakGen) {
                    resolve();
                    return;
                }
                stopCaptionReveal();
                setSpeakingUi(false);
                resolve();
            };
            window.speechSynthesis.speak(utter);
        });

        const showYouSaid = (text, isPartial) => {
            // HackerRank-style: never show live mic transcript. Final user text goes to chat.
            if (isPartial) {
                return;
            }
            if (youSaidEl) {
                youSaidEl.hidden = true;
                youSaidEl.textContent = '';
            }
        };

        const inPostSpeakSettle = () => {
            return lastAiSpeakEndedAt > 0 && (Date.now() - lastAiSpeakEndedAt) < POST_SPEAK_SETTLE_MS;
        };

        const inEchoBlackout = () => {
            return lastAiSpeakEndedAt > 0 && (Date.now() - lastAiSpeakEndedAt) < ECHO_BLACKOUT_MS;
        };

        const clearSttBuffers = () => {
            if (pendingSubmitTimer) {
                clearTimeout(pendingSubmitTimer);
                pendingSubmitTimer = null;
            }
            pendingSubmitText = '';
            pendingSubmitStartedAt = 0;
            pendingHoldStartedAt = 0;
            gladiaPartial = '';
            gladiaLastFinalId = '';
            pendingFinal = '';
            listenVoiceMs = 0;
            showYouSaid('', false);
        };

        const closeSttWindow = () => {
            sttListenGen += 1;
            sttOpenGen = -1;
            clearSttBuffers();
        };

        const openSttWindow = () => {
            sttOpenGen = sttListenGen;
            clearSttBuffers();
        };

        const sttWindowOpen = () => {
            return sttOpenGen >= 0 && sttOpenGen === sttListenGen;
        };

        /**
         * Tell the candidate when a transcript was discarded, so a swallowed answer
         * never looks like a dead interviewer.
         */
        const noteMissedUtterance = (text) => {
            if (!String(text || '').trim() || aiSpeaking || awaitingEngineReply) {
                return;
            }
            setTurnState('user');
            if (turnEl) {
                turnEl.textContent = "Didn't catch that — say it again";
            }
            if (missedHintTimer) {
                clearTimeout(missedHintTimer);
            }
            missedHintTimer = setTimeout(function() {
                missedHintTimer = null;
                if (!aiSpeaking && !awaitingEngineReply && turnEl) {
                    setTurnState(mutedMic ? 'idle' : 'user');
                }
            }, 4000);
        };

        const scheduleListenAfterSpeak = () => {
            if (postSpeakTimer) {
                clearTimeout(postSpeakTimer);
                postSpeakTimer = null;
            }
            const run = function() {
                postSpeakTimer = null;
                if (root._redirecting || root._wrapPlaying) {
                    return;
                }
                if (aiSpeaking || awaitingEngineReply || mutedMic) {
                    return;
                }
                // Keep leftover speech only after a real barge-in. Otherwise delayed STT
                // from the previous turn / AI playback becomes the *next* answer.
                const leftover = String(pendingSubmitText || '').trim();
                if (bargeInActive && leftover && sttWindowOpen()) {
                    bargeInActive = false;
                    if (looksLikeAiEcho(leftover, true) || isWeakUtterance(leftover)) {
                        clearSttBuffers();
                    } else {
                        cancelPendingSubmit();
                        pendingSubmitTimer = setTimeout(flushPendingSubmit, 60);
                        return;
                    }
                } else {
                    bargeInActive = false;
                    clearSttBuffers();
                }
                if (inEchoBlackout()) {
                    postSpeakTimer = setTimeout(run, Math.max(80, ECHO_BLACKOUT_MS - (Date.now() - lastAiSpeakEndedAt)));
                    return;
                }
                openSttWindow();
                startListen();
            };
            waitUntilQuiet().then(function() {
                if (postSpeakTimer) {
                    clearTimeout(postSpeakTimer);
                }
                postSpeakTimer = setTimeout(run, POST_SPEAK_SETTLE_MS);
            });
        };

        const blobToB64 = (blob) => new Promise(function(resolve, reject) {
            const reader = new FileReader();
            reader.onloadend = function() {
                const res = String(reader.result || '');
                const b64 = res.indexOf(',') >= 0 ? res.split(',')[1] : res;
                resolve(b64 || '');
            };
            reader.onerror = reject;
            reader.readAsDataURL(blob);
        });

        const floatTo16BitPCM = (float32) => {
            const out = new Int16Array(float32.length);
            for (let i = 0; i < float32.length; i++) {
                const s = Math.max(-1, Math.min(1, float32[i]));
                out[i] = s < 0 ? s * 0x8000 : s * 0x7fff;
            }
            return out;
        };

        const downsampleTo16k = (float32, inputRate) => {
            if (!inputRate || inputRate === 16000) {
                return float32;
            }
            const ratio = inputRate / 16000;
            const newLen = Math.max(1, Math.floor(float32.length / ratio));
            const result = new Float32Array(newLen);
            let offsetResult = 0;
            let offsetBuffer = 0;
            while (offsetResult < result.length) {
                const nextOffsetBuffer = Math.floor((offsetResult + 1) * ratio);
                let accum = 0;
                let count = 0;
                for (let i = offsetBuffer; i < nextOffsetBuffer && i < float32.length; i++) {
                    accum += float32[i];
                    count++;
                }
                result[offsetResult] = count ? (accum / count) : 0;
                offsetResult++;
                offsetBuffer = nextOffsetBuffer;
            }
            return result;
        };

        const stopGladiaAudio = () => {
            gladiaSending = false;
            if (gladiaProcessor) {
                try {
                    if (gladiaProcessor._nxiTracks) {
                        gladiaProcessor._nxiTracks.getTracks().forEach(function(t) {
                            try { t.stop(); } catch (eT) { /* ignore */ }
                        });
                        gladiaProcessor._nxiTracks = null;
                    }
                } catch (eTracks) { /* ignore */ }
                try { gladiaProcessor.disconnect(); } catch (e) { /* ignore */ }
                gladiaProcessor.onaudioprocess = null;
                gladiaProcessor = null;
            }
            if (gladiaMicSource) {
                try { gladiaMicSource.disconnect(); } catch (e2) { /* ignore */ }
                gladiaMicSource = null;
            }
            if (gladiaGain) {
                try { gladiaGain.disconnect(); } catch (e3) { /* ignore */ }
                gladiaGain = null;
            }
        };

        const closeGladia = () => {
            cancelPendingSubmit();
            pendingSubmitText = '';
            stopGladiaAudio();
            if (gladiaWs) {
                try {
                    if (gladiaWs.readyState === 1) {
                        gladiaWs.send(JSON.stringify({type: 'stop_recording'}));
                    }
                } catch (e) { /* ignore */ }
                try { gladiaWs.close(); } catch (e2) { /* ignore */ }
            }
            gladiaWs = null;
            gladiaReady = false;
        };

        const isSubstantialSpeech = (text) => {
            const clean = String(text || '').trim();
            if (clean.length < BARGE_MIN_CHARS) {
                return false;
            }
            const words = clean.split(/\s+/).filter(Boolean);
            if (words.length < BARGE_MIN_WORDS) {
                return false;
            }
            // Ignore filler-heavy noise bursts.
            const fillers = /^(um+|uh+|ah+|hm+|hmm+|er+|oh+|ok|okay|yes|yeah|no|mhm+|huh|what)[.!,?\s]*$/i;
            const contentWords = words.filter(function(w) { return !fillers.test(w); });
            if (contentWords.length < 5) {
                return false;
            }
            return true;
        };

        const looksLikeAiEcho = (text, hot) => {
            const clean = String(text || '').trim().toLowerCase().replace(/[^a-z0-9\s]/g, ' ').replace(/\s+/g, ' ');
            // Include the line still being spoken — bleed usually echoes the current
            // sentence, which has not landed in lastAiSpokenText yet.
            const ai = String((liveAiTranscript || '') + ' ' + (lastAiSpokenText || ''))
                .trim().toLowerCase().replace(/[^a-z0-9\s]/g, ' ').replace(/\s+/g, ' ');
            if (!clean || !ai || clean.length < 8) {
                return false;
            }
            const words = clean.split(/\s+/).filter(Boolean);
            if (!words.length) {
                return false;
            }
            let hits = 0;
            for (let i = 0; i < words.length; i++) {
                if (words[i].length < 3) {
                    continue;
                }
                if (ai.indexOf(words[i]) >= 0) {
                    hits++;
                }
            }
            const meaningful = words.filter(function(w) { return w.length >= 3; });
            if (!meaningful.length) {
                return false;
            }
            // "hot" = AI audio is still playing / just stopped, so bleed is likely.
            // Otherwise be strict: candidates legitimately reuse the question's words,
            // and a loose threshold silently swallowed real answers.
            const limit = hot ? 0.55 : 0.82;
            if ((hits / meaningful.length) >= limit) {
                return true;
            }
            // Short phrase fully contained in the AI line.
            if (clean.length >= 12 && clean.length <= 80 && ai.indexOf(clean) >= 0) {
                return true;
            }
            return false;
        };

        /**
         * Gate STT before it becomes a student turn (typed answers bypass this).
         */
        const shouldAcceptSttUtterance = (text) => {
            const clean = String(text || '').trim();
            if (!clean) {
                return false;
            }
            if (isOpeningGuard() || scriptedRealtimeSpeak) {
                return false;
            }
            if (!sttWindowOpen()) {
                return false;
            }
            if (aiSpeaking || awaitingEngineReply || mutedMic) {
                return false;
            }
            if (isPhantomTranscript(clean) || isWeakUtterance(clean)) {
                return false;
            }
            if (looksLikeAiEcho(clean, inEchoBlackout())) {
                return false;
            }
            if (/[\u0900-\u0D7F\u0E00-\u0E7F\u3040-\u30FF\u3400-\u9FFF\uAC00-\uD7AF]/.test(clean)) {
                return false;
            }
            // Require some real mic energy unless the transcript is clearly long.
            const words = clean.match(/[A-Za-z0-9_]+/g) || [];
            if (listenVoiceMs < MIN_VOICE_MS_BEFORE_SUBMIT && words.length < 6 && clean.length < 32) {
                return false;
            }
            return true;
        };

        /**
         * Duplex gate: Realtime only emits a transcript after its own VAD closed the turn,
         * so the strict one-shot STT rules (window state, AI speaking, 4-word floor) throw
         * away real answers. Keep only the anti-echo / anti-noise checks here.
         * Do not drop on aiSpeaking — students often start while NexAI is finishing,
         * and that was how whole answers vanished from chat and the recruiter timeline.
         */
        const acceptDuplexTranscript = (text) => {
            const clean = String(text || '').trim();
            if (!clean || mutedMic || scriptedRealtimeSpeak) {
                return false;
            }
            // Block only the pre-greeting window. After the opening has spoken, allow
            // real answers during the short echo settle (echo filter still applies).
            if (openingInFlight) {
                return false;
            }
            if (openingLive && looksLikeAiEcho(clean, true)) {
                return false;
            }
            // Short confirmations / unclear / IDK must survive as visible turns.
            if (endConfirmActive && /\b(yes|yeah|yep|yup|sure|no|nope|not yet|continue|keep going)\b/i.test(clean)) {
                return true;
            }
            if (/^(i\s*(couldn'?t|cannot|can'?t)\s+get(\s+you)?|i\s+don'?t\s+(get|know|understand)(\s+you)?|come\s+again|pardon|say\s+that\s+again|repeat(\s+that)?|i\s+have\s+no\s+idea|no\s+idea)[.!,?\s]*$/i.test(clean)) {
                return true;
            }
            // Duplex: do not use the strict one-shot STT weak filter (4+ words / 12 chars) —
            // short real answers like "I don't know." were vanishing from the screen.
            if (isPhantomTranscript(clean)) {
                return false;
            }
            const words = clean.match(/[A-Za-z0-9_]+/g) || [];
            if (clean.length < 6 || words.length < 2) {
                return false;
            }
            if (/^(um+|uh+|ah+|hmm+|mhm+|huh|hi|hello|hey|ok|okay|yes|yeah|yep|no|nope)[.!,?\s]*$/i.test(clean)) {
                return false;
            }
            if (/[\u0900-\u0D7F\u0E00-\u0E7F\u3040-\u30FF\u3400-\u9FFF\uAC00-\uD7AF]/.test(clean)) {
                return false;
            }
            if (looksLikeAiEcho(clean, inEchoBlackout() || inPostSpeakSettle() || aiSpeaking || openingLive)) {
                return false;
            }
            if (/^(you[\s,]+)+you[.!,?\s]*$/i.test(clean) || /^(you\s+){3,}you[.!,?\s]*$/i.test(clean)) {
                return false;
            }
            // Greeting bleed: "Hi Sachin," alone is never a real answer.
            if (/^(hi|hello|hey)\b[\s,]*[A-Za-z.'-]{0,24}[.!,?\s]*$/i.test(clean)) {
                return false;
            }
            return true;
        };


        const ingestStudentTranscript = (raw, durationSec) => {
            const transcript = String(raw || '').trim();
            if (!transcript) {
                return false;
            }
            if (!acceptDuplexTranscript(transcript)) {
                return false;
            }
            const echoHold = aiSpeaking || realtimeResponseActive || inEchoBlackout();
            if (echoHold && looksLikeAiEcho(transcript, true)) {
                return false;
            }
            if (echoHold && lastAiSpokenText) {
                const aiHead = String(lastAiSpokenText).toLowerCase().replace(/\s+/g, ' ').slice(0, 48);
                const student = transcript.toLowerCase().replace(/\s+/g, ' ');
                if (aiHead.length >= 20 && student.indexOf(aiHead) >= 0) {
                    heldStudentText = transcript;
                    return false;
                }
            }
            lastSttActivityAt = Date.now();
            heldStudentText = '';
            // Always score. The interview service decides whether to keep or change the topic.
            submitUtterance(transcript, durationSec || 0);
            ensureDuplexReply();
            return true;
        };

        const clearBargeHold = () => {
            if (bargeHoldTimer) {
                clearTimeout(bargeHoldTimer);
                bargeHoldTimer = null;
            }
            bargeHoldStartedAt = 0;
            bargeHoldStartText = '';
        };

        const cancelPendingSubmit = () => {
            if (pendingSubmitTimer) {
                clearTimeout(pendingSubmitTimer);
                pendingSubmitTimer = null;
            }
        };

        const liveCaptionFrom = (committed, partial) => {
            const a = String(committed || '').trim();
            const b = String(partial || '').trim();
            if (!a) {
                return b;
            }
            if (!b) {
                return a;
            }
            if (b.indexOf(a) === 0) {
                return b;
            }
            if (a.indexOf(b) === 0) {
                return a;
            }
            const aTail = a.slice(-Math.min(28, a.length)).toLowerCase();
            const bLow = b.toLowerCase();
            const idx = aTail ? bLow.indexOf(aTail) : -1;
            if (idx >= 0) {
                return (a + b.slice(idx + aTail.length)).replace(/\s+/g, ' ').trim();
            }
            return (a + ' ' + b).replace(/\s+/g, ' ').trim();
        };

        const schedulePendingFlush = () => {
            cancelPendingSubmit();
            if (!pendingSubmitText) {
                pendingSubmitStartedAt = 0;
                return;
            }
            if (!pendingSubmitStartedAt) {
                pendingSubmitStartedAt = Date.now();
            }
            const elapsed = Date.now() - pendingSubmitStartedAt;
            const wait = Math.max(0, Math.min(GRACE_MS, GRACE_HARD_MS - elapsed));
            pendingSubmitTimer = setTimeout(flushPendingSubmit, wait);
        };

        const bargeInInterrupt = () => {
            if (!aiSpeaking) {
                return;
            }
            bargeInActive = true;
            // Keep the current listen window so barge-in speech can become the answer.
            if (!sttWindowOpen()) {
                openSttWindow();
            }
            clearBargeHold();
            speakGen += 1;
            try { interruptRealtime(); } catch (e) { /* ignore */ }
            stopTTS();
            setSpeakingUi(false);
            setStatus('Interrupted — listening…');
            if (typeof speakDone === 'function') {
                const done = speakDone;
                speakDone = null;
                done();
            }
        };

        /**
         * Interrupt only on clear, sustained student speech — not coughs / mic bleed.
         */
        const maybeBargeIn = (text, isFinal) => {
            if (!aiSpeaking || mutedMic || root._redirecting || root._wrapPlaying) {
                clearBargeHold();
                return;
            }
            if (isOpeningGuard() || scriptedRealtimeSpeak) {
                clearBargeHold();
                return;
            }
            if ((Date.now() - aiSpeakStartedAt) < BARGE_GUARD_MS) {
                return;
            }
            if (looksLikeAiEcho(text)) {
                clearBargeHold();
                return;
            }
            if (!isSubstantialSpeech(text)) {
                clearBargeHold();
                return;
            }

            const words = String(text || '').trim().split(/\s+/).filter(Boolean);

            // Prefer finals: only cut if the utterance is clearly a full student turn.
            if (isFinal) {
                if (words.length >= BARGE_FINAL_WORDS && String(text).trim().length >= BARGE_MIN_CHARS) {
                    clearBargeHold();
                    bargeInInterrupt();
                } else {
                    clearBargeHold();
                }
                return;
            }

            // Partials: must stay substantial AND grow for BARGE_HOLD_MS.
            if (!bargeHoldTimer) {
                bargeHoldStartText = String(text || '').trim();
                bargeHoldStartedAt = Date.now();
                bargeHoldTimer = setTimeout(function() {
                    bargeHoldTimer = null;
                    const nowText = String(gladiaPartial || '').trim();
                    const grew = nowText.length >= (bargeHoldStartText.length + BARGE_GROW_CHARS);
                    if (
                        aiSpeaking &&
                        !root._redirecting &&
                        isSubstantialSpeech(nowText) &&
                        !looksLikeAiEcho(nowText) &&
                        grew
                    ) {
                        bargeInInterrupt();
                    }
                    bargeHoldStartText = '';
                    bargeHoldStartedAt = 0;
                }, BARGE_HOLD_MS);
                return;
            }
            // Reset hold if speech stalled (no growth) — likely noise loop.
            const cur = String(text || '').trim();
            if (cur.length < bargeHoldStartText.length + 3 && (Date.now() - bargeHoldStartedAt) > 900) {
                clearBargeHold();
            }
        };

        const flushPendingSubmit = () => {
            pendingSubmitTimer = null;
            const final = String(pendingSubmitText || '').trim();
            if (!final) {
                pendingSubmitText = '';
                pendingSubmitStartedAt = 0;
                pendingHoldStartedAt = 0;
                gladiaPartial = '';
                if (!awaitingEngineReply && !mutedMic && !aiSpeaking && !inEchoBlackout()) {
                    startListen();
                }
                return;
            }
            if (mutedMic) {
                return;
            }
            // Never apply speech captured while the engine is thinking / AI is talking
            // to the *next* question. Hold only during the short echo blackout.
            if ((!duplexRealtime && (aiSpeaking || awaitingEngineReply)) || !sttWindowOpen()) {
                if (duplexRealtime && sttWindowOpen() && !mutedMic) {
                    // fall through
                } else {
                    clearSttBuffers();
                    return;
                }
            }
            if (inEchoBlackout()) {
                if (!pendingHoldStartedAt) {
                    pendingHoldStartedAt = Date.now();
                }
                if (Date.now() - pendingHoldStartedAt < HOLD_MAX_MS) {
                    pendingSubmitTimer = setTimeout(flushPendingSubmit, HOLD_RETRY_MS);
                    return;
                }
                clearSttBuffers();
                if (!aiSpeaking && !awaitingEngineReply) {
                    startListen();
                }
                return;
            }
            pendingHoldStartedAt = 0;
            if (!shouldAcceptSttUtterance(final)) {
                clearSttBuffers();
                noteMissedUtterance(final);
                if (!mutedMic) {
                    startListen();
                }
                return;
            }
            pendingSubmitText = '';
            pendingSubmitStartedAt = 0;
            gladiaPartial = '';
            stopGladiaAudio();
            listening = false;
            submitUtterance(final, gladiaSpeechStartedAt
                ? (Date.now() - gladiaSpeechStartedAt) / 1000
                : 0);
        };

        const queueFinalSubmit = (text) => {
            const piece = String(text || '').trim();
            if (!piece) {
                return;
            }
            // Drop delayed finals that belong to a closed listen window.
            if (!sttWindowOpen()) {
                return;
            }
            if (aiSpeaking && !duplexRealtime) {
                return;
            }
            if (awaitingEngineReply) {
                const combined = liveCaptionFrom(lastSubmittedUtterance || '', piece);
                if (lastSubmittedAt && (Date.now() - lastSubmittedAt) < 15000
                        && combined.length > piece.length + 4) {
                    submitUtterance(piece, 0);
                }
                return;
            }
            if (pendingSubmitText) {
                if (piece.indexOf(pendingSubmitText) === 0) {
                    pendingSubmitText = piece;
                } else if (pendingSubmitText.indexOf(piece) === 0) {
                    // shorter duplicate — keep longer
                } else {
                    pendingSubmitText = liveCaptionFrom(pendingSubmitText, piece);
                }
            } else {
                pendingSubmitText = piece;
                pendingSubmitStartedAt = Date.now();
            }
            showYouSaid(pendingSubmitText, false);
            schedulePendingFlush();
        };

        const handleGladiaMessage = (raw) => {
            let msg;
            try {
                msg = JSON.parse(raw);
            } catch (e) {
                return;
            }
            if (!msg || !msg.type) {
                return;
            }
            // Speech activity while AI talks → barge-in (partials handle the text path).
            if (msg.type === 'lifecycle' || msg.type === 'speech_start' ||
                    (msg.type === 'audio_chunk' && false)) {
                return;
            }
            if (msg.type !== 'transcript' || !msg.data) {
                return;
            }
            const utterance = msg.data.utterance || {};
            const text = String(utterance.text || '').trim();
            if (!text) {
                return;
            }
            lastSttActivityAt = Date.now();
            if (mutedMic || inEchoBlackout() || !sttWindowOpen()) {
                gladiaPartial = '';
                return;
            }
            if (awaitingEngineReply) {
                if (!msg.data.is_final) {
                    return;
                }
                if (looksLikeAiEcho(text, inPostSpeakSettle())) {
                    return;
                }
                queueFinalSubmit(text);
                return;
            }
            if (aiSpeaking) {
                gladiaPartial = '';
                return;
            }
            if (!msg.data.is_final) {
                gladiaPartial = text;
                showYouSaid(liveCaptionFrom(pendingSubmitText, text), true);
                // Never cancel a pending flush without rescheduling — that left us
                // "listening forever" after the user finished speaking.
                if (pendingSubmitText) {
                    const merged = liveCaptionFrom(pendingSubmitText, text);
                    if (merged.length > pendingSubmitText.length + 1) {
                        // Still talking — soft-extend grace (hard cap still applies).
                        schedulePendingFlush();
                    }
                }
                return;
            }
            const tid = String(msg.data.id || text);
            if (tid && tid === gladiaLastFinalId && pendingSubmitTimer) {
                // Duplicate final while waiting — keep current grace.
                return;
            }
            gladiaLastFinalId = tid;
            gladiaPartial = '';
            if (looksLikeAiEcho(text, inPostSpeakSettle())) {
                return;
            }
            if (isWeakUtterance(text)) {
                // Short fragments still count when they extend an answer in progress.
                if (pendingSubmitText) {
                    queueFinalSubmit(text);
                }
                return;
            }
            queueFinalSubmit(text);
        };

        const startGladiaAudio = () => {
            if (!gladiaReady || !gladiaWs || gladiaWs.readyState !== 1 || !mediaStream) {
                return false;
            }
            if (gladiaSending) {
                return true;
            }
            try {
                if (!audioCtx) {
                    audioCtx = new (window.AudioContext || window.webkitAudioContext)();
                }
                if (audioCtx.state === 'suspended') {
                    audioCtx.resume();
                }
                const trackStream = new MediaStream(mediaStream.getAudioTracks().map(function(t) {
                    return t.clone();
                }));
                gladiaMicSource = audioCtx.createMediaStreamSource(trackStream);
                gladiaProcessor = audioCtx.createScriptProcessor(4096, 1, 1);
                gladiaGain = audioCtx.createGain();
                gladiaGain.gain.value = 0;
                gladiaMicSource.connect(gladiaProcessor);
                gladiaProcessor.connect(gladiaGain);
                gladiaGain.connect(audioCtx.destination);
                gladiaSending = true;
                gladiaSpeechStartedAt = Date.now();
                gladiaProcessor.onaudioprocess = function(ev) {
                    if (!gladiaSending || !gladiaWs || gladiaWs.readyState !== 1) {
                        return;
                    }
                    // Hard-mute PCM while the interviewer speaks and for the short audio
                    // tail after it. The settle window stays open so an answer that
                    // starts immediately is still captured.
                    if (mutedMic || awaitingEngineReply || aiSpeaking || inEchoBlackout()) {
                        return;
                    }
                    const input = ev.inputBuffer.getChannelData(0);
                    // Track mic energy so silence cannot become a student turn.
                    let peak = 0;
                    for (let i = 0; i < input.length; i += 8) {
                        const a = Math.abs(input[i]);
                        if (a > peak) {
                            peak = a;
                        }
                    }
                    if (peak > 0.02) {
                        listenVoiceMs += (ev.inputBuffer.duration || 0.02) * 1000;
                    }
                    const down = downsampleTo16k(input, audioCtx.sampleRate);
                    const pcm = floatTo16BitPCM(down);
                    try {
                        gladiaWs.send(pcm.buffer);
                    } catch (eSend) {
                        // ignore transient send errors
                    }
                };
                // Keep a reference so GC doesn't stop the cloned tracks mid-session.
                gladiaProcessor._nxiTracks = trackStream;
                return true;
            } catch (e) {
                try { console.warn('Gladia audio capture failed', e); } catch (e2) {}
                stopGladiaAudio();
                return false;
            }
        };

        const ensureGladia = () => {
            if (gladiaFailed) {
                return Promise.resolve(false);
            }
            if (gladiaReady && gladiaWs && gladiaWs.readyState === 1) {
                return Promise.resolve(true);
            }
            if (gladiaConnecting) {
                return Promise.resolve(false);
            }
            if (!cfg.sessionid) {
                return Promise.resolve(false);
            }
            gladiaConnecting = true;
            return call(cfg, 'gladia_live', {sessionid: cfg.sessionid}).then(function(parsed) {
                const live = (parsed && parsed.gladia) || {};
                if (!live.ok || !live.url) {
                    throw new Error(live.error || 'gladia_live_failed');
                }
                gladiaSampleRate = Number(live.sample_rate) || 16000;
                return new Promise(function(resolve) {
                    let settled = false;
                    const ws = new WebSocket(live.url);
                    ws.binaryType = 'arraybuffer';
                    gladiaWs = ws;
                    ws.onopen = function() {
                        gladiaReady = true;
                        gladiaConnecting = false;
                        settled = true;
                        resolve(true);
                    };
                    ws.onmessage = function(ev) {
                        handleGladiaMessage(ev.data);
                    };
                    ws.onerror = function() {
                        gladiaConnecting = false;
                        if (!settled) {
                            settled = true;
                            resolve(false);
                        }
                    };
                    ws.onclose = function() {
                        gladiaReady = false;
                        gladiaWs = null;
                        stopGladiaAudio();
                        if (!settled) {
                            settled = true;
                            resolve(false);
                        }
                    };
                    window.setTimeout(function() {
                        if (!settled) {
                            settled = true;
                            gladiaConnecting = false;
                            resolve(!!gladiaReady);
                        }
                    }, 8000);
                });
            }).catch(function(err) {
                gladiaConnecting = false;
                gladiaFailed = true;
                gladiaReady = false;
                try { console.warn('Gladia live unavailable — falling back to Whisper', err); } catch (e) {}
                return false;
            });
        };

        const flushWhisper = () => {
            if (!recordedChunks.length) {
                return Promise.resolve('');
            }
            const blob = new Blob(recordedChunks, {type: recordedChunks[0].type || 'audio/webm'});
            recordedChunks = [];
            if (blob.size < 400) {
                return Promise.resolve('');
            }
            if (!cfg.sessionid) {
                return Promise.resolve('');
            }
            setStatus('Transcribing…');
            return blobToB64(blob).then(function(b64) {
                return call(cfg, 'stt', {
                    sessionid: cfg.sessionid,
                    audio: b64,
                    message: 'audio.webm'
                }).then(function(parsed) {
                    const stt = (parsed && parsed.stt) || {};
                    const text = String(stt.text || '').trim();
                    if (text) {
                        return text;
                    }
                    // Empty / nopermissions — not a crash. Caller will re-listen.
                    return '';
                });
            });
        };

        const stopRecorder = () => {
            if (mediaRecorder && mediaRecorder.state === 'recording') {
                try { mediaRecorder.stop(); } catch (e) { /* ignore */ }
            }
        };

        const startWhisperListen = () => {
            if (mutedMic || aiSpeaking || listening || awaitingEngineReply) {
                return;
            }
            if (!mediaStream || !window.MediaRecorder) {
                startBrowserListen();
                return;
            }
            listening = true;
            setStatus("I'm listening… speak now");
            recordedChunks = [];
            speechStartedAt = Date.now();

            try {
                const mime = MediaRecorder.isTypeSupported('audio/webm;codecs=opus')
                    ? 'audio/webm;codecs=opus'
                    : (MediaRecorder.isTypeSupported('audio/webm') ? 'audio/webm' : '');
                const recStream = new MediaStream(mediaStream.getAudioTracks().map(function(t) {
                    return t.clone();
                }));
                mediaRecorder = mime
                    ? new MediaRecorder(recStream, {mimeType: mime})
                    : new MediaRecorder(recStream);
                mediaRecorder.ondataavailable = function(ev) {
                    if (ev.data && ev.data.size > 0) {
                        recordedChunks.push(ev.data);
                    }
                };
                mediaRecorder.onstop = function() {
                    recStream.getTracks().forEach(function(t) {
                        try { t.stop(); } catch (eS) { /* ignore */ }
                    });
                    const dur = speechStartedAt ? (Date.now() - speechStartedAt) / 1000 : 0;
                    listening = false;
                    flushWhisper().then(function(text) {
                        if (text && shouldAcceptSttUtterance(text)) {
                            submitUtterance(text, dur);
                        } else if (!aiSpeaking && !mutedMic && !awaitingEngineReply) {
                            setStatus("Didn't catch that — speak again, or type below");
                            setTimeout(startListen, 700);
                        }
                    }).catch(function(err) {
                        try { console.warn('Whisper STT failed', err); } catch (eW) {}
                        setStatus('Transcription failed — type your answer below');
                        setTimeout(function() {
                            if (!aiSpeaking && !mutedMic && !awaitingEngineReply) {
                                startListen();
                            }
                        }, 1200);
                    });
                };
                mediaRecorder.start(200);

                if (!audioCtx) {
                    audioCtx = new (window.AudioContext || window.webkitAudioContext)();
                }
                if (audioCtx.state === 'suspended') {
                    audioCtx.resume();
                }
                const vadStream = new MediaStream(mediaStream.getAudioTracks().map(function(t) {
                    return t.clone();
                }));
                const micSource = audioCtx.createMediaStreamSource(vadStream);
                const micAnalyser = audioCtx.createAnalyser();
                micAnalyser.fftSize = 512;
                micSource.connect(micAnalyser);
                let silentFor = 0;
                let startedVoice = false;
                const cleanupVad = function() {
                    try { micSource.disconnect(); } catch (eD) { /* ignore */ }
                    vadStream.getTracks().forEach(function(t) {
                        try { t.stop(); } catch (eT) { /* ignore */ }
                    });
                };
                const vad = function() {
                    if (!listening || !mediaRecorder || mediaRecorder.state !== 'recording') {
                        cleanupVad();
                        return;
                    }
                    const data = new Uint8Array(micAnalyser.frequencyBinCount);
                    micAnalyser.getByteFrequencyData(data);
                    let sum = 0;
                    for (let i = 0; i < data.length; i++) {
                        sum += data[i];
                    }
                    const level = sum / Math.max(1, data.length);
                    if (level > 12) {
                        startedVoice = true;
                        silentFor = 0;
                        listenVoiceMs += 80;
                    } else if (startedVoice) {
                        silentFor += 80;
                    }
                    if (startedVoice && silentFor >= SILENCE_END_MS) {
                        cleanupVad();
                        stopRecorder();
                        return;
                    }
                    silenceTimer = setTimeout(vad, 80);
                };
                setTimeout(function() {
                    if (mediaRecorder && mediaRecorder.state === 'recording') {
                        cleanupVad();
                        stopRecorder();
                    }
                }, 18000);
                silenceTimer = setTimeout(vad, 80);
            } catch (e) {
                listening = false;
                useWhisper = false;
                startBrowserListen();
            }
        };

        const startListen = () => {
            if (mutedMic || (!duplexRealtime && awaitingEngineReply) ||
                    (!duplexRealtime && aiSpeaking) ||
                    inPostSpeakSettle() || inEchoBlackout()) {
                if ((inPostSpeakSettle() || inEchoBlackout()) && !postSpeakTimer && !mutedMic) {
                    scheduleListenAfterSpeak();
                }
                return;
            }
            if (!sttWindowOpen()) {
                openSttWindow();
            }
            lastListenStartedAt = Date.now();
            listenVoiceMs = 0;
            if (duplexRealtime && realtimeReady) {
                listening = true;
                useWhisper = false;
                setTurnState('user');
                setStatus("I'm listening…");
                return;
            }
            // Wait for Realtime instead of posting Whisper with no session (nopermissions).
            if (useRealtime && !realtimeReady) {
                return;
            }
            if (!cfg.sessionid) {
                return;
            }
            if (!gladiaFailed) {
                ensureGladia().then(function(ok) {
                    if (mutedMic || awaitingEngineReply || aiSpeaking ||
                            inPostSpeakSettle() || inEchoBlackout()) {
                        return;
                    }
                    if (ok && startGladiaAudio()) {
                        listening = true;
                        useWhisper = false;
                        setTurnState('user');
                        setStatus("I'm listening…");
                        return;
                    }
                    if (listening) {
                        return;
                    }
                    if (useWhisper) {
                        startWhisperListen();
                    } else {
                        startBrowserListen();
                    }
                });
                return;
            }
            if (listening) {
                return;
            }
            if (useWhisper) {
                startWhisperListen();
            } else {
                startBrowserListen();
            }
        };

        const startBrowserListen = () => {
            if (mutedMic || aiSpeaking || !SpeechRecognition) {
                return;
            }
            const rec = ensureRecognition();
            if (!rec) {
                return;
            }
            try {
                pendingFinal = '';
                rec.start();
                listening = true;
                setStatus("I'm listening…");
            } catch (e) {
                // already started
            }
        };

        const stopListen = () => {
            clearTimeout(silenceTimer);
            silenceTimer = null;
            cancelPendingSubmit();
            // Always pause Gladia PCM when leaving listen — never stream AI TTS into STT.
            stopGladiaAudio();
            if (mediaRecorder && mediaRecorder.state === 'recording') {
                try { mediaRecorder.stop(); } catch (e) {}
            }
            if (recognition && listening) {
                try { recognition.stop(); } catch (e2) {}
            }
            listening = false;
        };

        const looksLikeEndIntent = (text) => {
            const t = String(text || '').toLowerCase().replace(/\s+/g, ' ').trim();
            if (!t) {
                return false;
            }
            return /\b((i (want to|wanna|would like to|think we (can|should)) (end|stop|finish|wrap))|(can|could|shall|should|may) we (please )?(end|stop|finish|wrap)|(let'?s|lets) (just )?(end|stop|finish|wrap)|(end|stop|finish) (the )?(interview|session|round)|wrap (up|it up|this up)|that'?s (it|all) (for|from) me|i'?m done( here| with this| for today)?)\b/i
                .test(t) || /^(done|finish|end|stop|quit|wrap up)$/i.test(t);
        };

        const submitUtterance = (text, durationSec) => {
            const msg = (text || '').trim();
            if (!msg) {
                startListen();
                return;
            }
            // Arm confirm mode immediately so a short "yes" is never filtered as filler.
            if (looksLikeEndIntent(msg)) {
                endConfirmActive = true;
            }
            if (duplexRealtime && lastDuplexSegment === msg &&
                    lastSubmittedAt && (Date.now() - lastSubmittedAt) < 4000) {
                return;
            }
            if (duplexRealtime) {
                lastDuplexSegment = msg;
            }
            if (aiSpeaking && !duplexRealtime) {
                bargeInInterrupt();
            }
            // Continuation: candidate kept talking after a short pause — merge and resend.
            // Duplex: never drop a transcript here — Realtime already heard it; we must show it.
            let outbound = msg;
            if (awaitingEngineReply && !duplexRealtime) {
                const windowMs = 15000;
                const combined = liveCaptionFrom(lastSubmittedUtterance || '', msg);
                const isContinuation = combined.length > msg.length + 4
                    && lastSubmittedAt
                    && (Date.now() - lastSubmittedAt) < windowMs;
                if (!isContinuation) {
                    return;
                }
                outbound = combined;
                messageRequestGen += 1;
                awaitingEngineReply = false;
                hideThinking();
                setSpeakingUi(false);
                stopTTS();
                openSttWindow();
                cancelPendingSubmit();
                pendingSubmitText = '';
                pendingHoldStartedAt = 0;
            }
            cancelPendingSubmit();
            pendingSubmitText = '';
            pendingHoldStartedAt = 0;
            if (!duplexRealtime) {
                closeSttWindow();
            }
            showYouSaid('', false);
            lastSubmittedAt = Date.now();
            const myGen = ++messageRequestGen;
            if (duplexRealtime) {
                // Realtime splits one spoken answer into several transcript segments.
                // Grow a single bubble and send the merged text once, so the chat panel and
                // the report timeline both hold the whole answer.
                const gapOk = duplexTurnAt && (Date.now() - duplexTurnAt) <= DUPLEX_MERGE_MS;
                // Only merge when the new segment is clearly a continuation of the same answer.
                // Short unrelated replies (e.g. "No idea.") must get their own bubble.
                const sameAnswer = gapOk && duplexTurnText && (
                    outbound.toLowerCase().indexOf(String(duplexTurnText).toLowerCase().slice(0, 24)) >= 0 ||
                    String(duplexTurnText).toLowerCase().indexOf(outbound.toLowerCase().slice(0, 24)) >= 0
                );
                const fresh = !duplexTurnBubble || !sameAnswer;
                const merged = fresh ? outbound : liveCaptionFrom(duplexTurnText, outbound);
                duplexTurnText = merged;
                duplexTurnAt = Date.now();
                if (fresh) {
                    duplexTurnStartedAt = Date.now();
                    duplexTurnBubble = appendChatBubble('you', merged);
                    duplexReplySinceSubmit = false;
                } else {
                    setChatBubbleText(duplexTurnBubble, merged);
                }
                lastSubmittedUtterance = merged;
                duplexScorePending = {
                    message: merged,
                    durationsec: durationSec || 0,
                    gen: myGen
                };
                if (duplexScoreTimer) {
                    window.clearTimeout(duplexScoreTimer);
                }
                const held = Date.now() - (duplexTurnStartedAt || Date.now());
                const wait = held >= DUPLEX_MERGE_MAX_MS ? 0 : 1300;
                duplexScoreTimer = window.setTimeout(function() {
                    duplexScoreTimer = null;
                    const pending = duplexScorePending;
                    duplexScorePending = null;
                    if (!pending) {
                        return;
                    }
                    call(cfg, 'message', {
                        message: pending.message,
                        durationsec: pending.durationsec
                    }).then(function(parsed) {
                        if (pending.gen !== messageRequestGen) {
                            return;
                        }
                        const sess = parsed.session || parsed;
                        // Duplex: engine scores silently. During coding, speakLatest /
                        // mustSpeak owns the mouth — a poke here fights the handoff.
                        const inCoding = !!(codingPhase === 'locked' || codingPhase === 'open' ||
                            codingVoiceSwitched ||
                            /^(idea|code|explain)$/.test(String((sess && sess.stage) || '')));
                        if (!endConfirmActive && !sess.awaiting_end_confirm && !inCoding &&
                                !root._wrapPlaying) {
                            setDuplexAutoReply(true);
                            // Native VAD owns the next question. A 2.8s poke here stacked
                            // a second interviewer on top of the live reply.
                            cancelDuplexPoke();
                        }
                        if (typeof cfg.onSession === 'function') {
                            cfg.onSession(sess);
                        }
                    }).catch(function(err) {
                        if (pending.gen !== messageRequestGen) {
                            return;
                        }
                        try { console.warn('Engine score failed', err); } catch (e) {}
                        if (!endConfirmActive) {
                            setDuplexAutoReply(true);
                        }
                    });
                }, wait);
                return;
            }
            appendChatBubble('you', outbound);
            lastSubmittedUtterance = outbound;
            awaitingEngineReply = true;
            stopGladiaAudio();
            listening = false;
            setTurnState('thinking');
            showThinking();
            setStatus('Thinking…');
            const watchdog = setTimeout(function() {
                if (!awaitingEngineReply || myGen !== messageRequestGen) {
                    return;
                }
                awaitingEngineReply = false;
                hideThinking();
                setStatus('No response — try speaking or type below');
                setSpeakingUi(false);
                openSttWindow();
                startListen();
            }, 25000);
            call(cfg, 'message', {
                message: outbound,
                durationsec: durationSec || 0
            }).then(function(parsed) {
                if (myGen !== messageRequestGen) {
                    return;
                }
                awaitingEngineReply = false;
                clearTimeout(watchdog);
                if (typeof cfg.onSession === 'function') {
                    cfg.onSession(parsed.session || parsed);
                }
            }).catch(function(err) {
                if (myGen !== messageRequestGen) {
                    return;
                }
                awaitingEngineReply = false;
                clearTimeout(watchdog);
                hideThinking();
                setStatus(errText(err));
                setSpeakingUi(false);
                openSttWindow();
                startListen();
            });
        };

        const ensureRecognition = () => {
            if (!SpeechRecognition) {
                return null;
            }
            if (recognition) {
                return recognition;
            }
            recognition = new SpeechRecognition();
            recognition.lang = lang;
            recognition.continuous = true;
            recognition.interimResults = true;
            recognition.onresult = function(ev) {
                let interim = '';
                for (let i = ev.resultIndex; i < ev.results.length; i++) {
                    const piece = ev.results[i][0].transcript || '';
                    if (ev.results[i].isFinal) {
                        pendingFinal += piece + ' ';
                    } else {
                        interim += piece;
                    }
                }
                const live = (pendingFinal + ' ' + interim).trim();
                if (live) {
                    lastSttActivityAt = Date.now();
                }
                if (live && aiSpeaking && !mutedMic) {
                    maybeBargeIn(live, !interim);
                }
                if (live && !aiSpeaking && !mutedMic) {
                    showYouSaid(live, !!interim);
                }
                clearTimeout(silenceTimer);
                silenceTimer = setTimeout(function() {
                    const text = pendingFinal.trim();
                    pendingFinal = '';
                    if (text && shouldAcceptSttUtterance(text)) {
                        submitUtterance(text);
                    } else if (text) {
                        showYouSaid('', false);
                    }
                }, SILENCE_END_MS);
            };
            recognition.onerror = function() {
                listening = false;
            };
            recognition.onend = function() {
                listening = false;
                if (!aiSpeaking && !mutedMic) {
                    setTimeout(startListen, 280);
                }
            };
            return recognition;
        };

        const speak = (text) => new Promise(function(resolve) {
            const original = String(text || '');
            const clean = stripForSpeech(original);
            if (!clean) {
                resolve();
                return;
            }
            stopTTS();
            let settled = false;
            const afterSpeak = function() {
                if (settled) {
                    return;
                }
                settled = true;
                speakDone = null;
                aiSpeaking = false;
                vizHot = false;
                lastAiSpeakEndedAt = Date.now();
                awaitingEngineReply = false;
                finalizeAiChat(original);
                clearSttBuffers();
                stopGladiaAudio();
                stopEq();
                setSpeakingUi(false);
                setStatus("I'm listening…");
                scheduleListenAfterSpeak();
                resolve();
            };
            speakDone = afterSpeak;
            speakGen += 1;
            const myGen = speakGen;
            showYouSaid('', false);
            setStreamCaptionVisible(false);
            setSpeakingUi(true);
            // Do not stream the mic into STT while the interviewer is talking.
            stopListen();
            clearBargeHold();
            bargeInActive = false;
            closeSttWindow();
            stopGladiaAudio();
            aiSpeakStartedAt = Date.now();
            lastAiSpokenText = clean;
            aiSpeaking = true;
            vizHot = true;
            startDome();
            // Prefer Realtime; fall back to HD TTS if Realtime never produced audible audio
            // in this session (otherwise a failed response.create leaves total silence).
            if (duplexRealtime && realtimeReady && realtimeVoiceOk) {
                return speakViaRealtime(clean, original, myGen).then(function(ok) {
                    if (!settled && myGen === speakGen) {
                        afterSpeak();
                    }
                    if (!ok) {
                        try { console.warn('Realtime speak missed — duplex already proven, skip TTS'); } catch (e) {}
                    }
                });
            }
            // Prefer Realtime voice when connected; HD TTS is the reliable fallback.
            const tryRealtime = (preferRealtimeSpeak && realtimeReady)
                ? speakViaRealtime(clean, original, myGen)
                : Promise.resolve(false);
            tryRealtime.then(function(ok) {
                if (settled || myGen !== speakGen) {
                    return null;
                }
                if (ok) {
                    afterSpeak();
                    return null;
                }
                return speakCloudSynced(clean, myGen, original).then(function() {
                    if (!settled && myGen === speakGen) {
                        afterSpeak();
                    }
                }).catch(function(err) {
                    if (settled || myGen !== speakGen) {
                        return;
                    }
                    try { console.warn('TTS failed', err); } catch (e) {}
                    return speakBrowserFallback(clean, original, myGen).then(function() {
                        if (!settled && myGen === speakGen) {
                            afterSpeak();
                        }
                    });
                });
            });
        });

        const turnNorm = (text) => extractSnippets(text).prose
            .toLowerCase()
            .replace(/[^a-z0-9\s]/g, ' ')
            .replace(/\s+/g, ' ')
            .trim();

        const isRepeatTurn = (text) => {
            const n = turnNorm(text);
            if (!n || n.length < 28) {
                return false;
            }
            const head = n.slice(0, 140);
            return spokenNorms.some(function(prev) {
                if (!prev) {
                    return false;
                }
                if (prev === n || prev.slice(0, 140) === head) {
                    return true;
                }
                if (prev.length > 48 && n.indexOf(prev.slice(0, 72)) !== -1) {
                    return true;
                }
                if (n.length > 48 && prev.indexOf(n.slice(0, 72)) !== -1) {
                    return true;
                }
                return false;
            });
        };

        const waitUntilQuiet = () => new Promise(function(resolve) {
            const started = Date.now();
            const tick = window.setInterval(function() {
                const playing = !!(currentAudio && !currentAudio.ended && currentAudio.paused === false);
                const synth = !!(window.speechSynthesis && window.speechSynthesis.speaking);
                if ((!aiSpeaking && !playing && !synth) || Date.now() - started > 180000) {
                    window.clearInterval(tick);
                    resolve();
                }
            }, 120);
        });

        const speakLatest = (turns, opts) => {
            lastTurns = turns || [];
            pushHistory(lastTurns);
            const assistants = lastTurns.filter(function(t) {
                return t.role === 'assistant';
            });
            if (!assistants.length) {
                if (!(opts && opts.force)) {
                    startListen();
                }
                return Promise.resolve();
            }
            const last = assistants[assistants.length - 1];
            const already = (last.seq || 0) <= lastSpokenSeq;
            const stillPlaying = aiSpeaking ||
                !!(currentAudio && !currentAudio.ended && currentAudio.paused === false);
            const replay = !!(opts && opts.force);
            if (replay && duplexRealtime) {
                setDuplexAutoReply(false);
            }
            if (duplexRealtime && !replay) {
                if (already) {
                    if (!stillPlaying && !listening && !mutedMic) {
                        startListen();
                    }
                    return waitUntilQuiet();
                }
                const norm = turnNorm(last.content);
                if (norm && spokenNorms.indexOf(norm) === -1) {
                    spokenNorms.push(norm);
                    if (spokenNorms.length > 24) {
                        spokenNorms.shift();
                    }
                }
                if (!openingSpoken) {
                    if (openingInFlight) {
                        return waitUntilQuiet();
                    }
                    // Native Realtime greeting — never paraphrase the engine script, never HD TTS
                    // while WebRTC is up. Chat comes from the live transcript, not the DB opener.
                    openingInFlight = true;
                    openingLive = true;
                    holdMicForAi(true);
                    setDuplexAutoReply(false);
                    lockRealtimeListen(true);
                    let openingFailsafe = window.setTimeout(function() {
                        if (openingInFlight || openingLive) {
                            openingSpoken = true;
                            openingInFlight = false;
                            openingLive = false;
                            holdMicForAi(false);
                            if (!endConfirmActive) {
                                setDuplexAutoReply(true);
                            }
                        }
                    }, 22000);
                    const openText = String(last.content || '').trim();
                    const markOpened = function() {
                        if (openingFailsafe) {
                            window.clearTimeout(openingFailsafe);
                            openingFailsafe = 0;
                        }
                        lastSpokenSeq = last.seq || lastSpokenSeq + 1;
                        releaseOpeningGuard('');
                    };
                    const ttsFallback = function() {
                        if (openText) {
                            appendChatBubble('assistant', openText);
                            lastChatAiText = openText;
                        }
                        const prevPrefer = preferRealtimeSpeak;
                        preferRealtimeSpeak = false;
                        const prevDuplex = duplexRealtime;
                        duplexRealtime = false;
                        return speak(openText || 'Hi, I am NexAI. Let us begin.').then(function() {
                            preferRealtimeSpeak = prevPrefer;
                            duplexRealtime = prevDuplex;
                            markOpened();
                        }).catch(function() {
                            preferRealtimeSpeak = prevPrefer;
                            duplexRealtime = prevDuplex;
                            markOpened();
                        });
                    };
                    return ensureRemoteAudioPlaying().then(function() {
                        if (realtimeReady && dc && dc.readyState === 'open') {
                            return kickRealtimeOpening(openText);
                        }
                        return Promise.resolve(false);
                    }).then(function(ok) {
                        if (ok) {
                            markOpened();
                            return waitUntilQuiet();
                        }
                        if (realtimeReady && dc && dc.readyState === 'open') {
                            return kickRealtimeOpening(openText).then(function(ok2) {
                                markOpened();
                                return waitUntilQuiet();
                            });
                        }
                        try { console.warn('Opening Realtime unavailable — falling back to TTS'); } catch (eO) {}
                        return ttsFallback();
                    }).catch(function(err) {
                        try { console.warn('Opening speak failed', err); } catch (e2) {}
                        if (realtimeReady && dc && dc.readyState === 'open') {
                            markOpened();
                            return waitUntilQuiet();
                        }
                        return ttsFallback();
                    });
                }
                const fromSeq = lastSpokenSeq;
                const isMustSpeakMeta = function(meta) {
                    meta = meta || {};
                    return !!(meta.interrupt || meta.end_confirm || meta.coding_handoff ||
                        meta.editor_unlock || meta.coding_passed || meta.explain_nudge ||
                        meta.next_problem || meta.repeat_question);
                };
                let mustSpeakTurn = null;
                for (let i = 0; i < assistants.length; i++) {
                    const t = assistants[i];
                    if ((t.seq || 0) <= fromSeq) {
                        continue;
                    }
                    if (isMustSpeakMeta(t.meta)) {
                        mustSpeakTurn = t;
                        break;
                    }
                }
                if (mustSpeakTurn) {
                    const line = String(mustSpeakTurn.content || '').trim();
                    const meta = mustSpeakTurn.meta || {};
                    const targetSeq = mustSpeakTurn.seq || (fromSeq + 1);
                    const markSpoken = function() {
                        lastSpokenSeq = Math.max(lastSpokenSeq, targetSeq);
                    };
                    // Duplex coding cutover is spoken by onCodingPhase (Realtime itself).
                    // Speaking it again here races interrupt and leaves Q&A running over the IDE.
                    if (meta.coding_handoff && duplexRealtime && realtimeReady) {
                        markSpoken();
                        if (codingHandoffSpoken) {
                            if (!endConfirmActive) {
                                setDuplexAutoReply(true);
                            }
                            return Promise.resolve();
                        }
                        // Handoff still in flight from onCodingPhase — do not start a second mouth.
                        if (codingHandoffInFlight || codingVoiceSwitched) {
                            return Promise.resolve();
                        }
                    }
                    // Unlock / green-pass / code-interrupt: owned by speakCodingBeat / cue-only.
                    if (duplexRealtime && realtimeReady && codingVoiceSwitched) {
                        if (meta.editor_unlock) {
                            markSpoken();
                            if (!codingUnlockSpoken && !codingUnlockInFlight && line) {
                                holdEditorLockUntilUnlockVoice = true;
                                setEditorLocked(true);
                                codingUnlockInFlight = true;
                                return speakCodingBeat(line, {
                                    quietMs: 12000,
                                    delayMs: 500,
                                    systemNote:
                                        'SYSTEM: Smooth transition — editor unlocked. Prefer silence while they type. ' +
                                        'Ask only about THEIR typed code after pauses.'
                                }).then(function(ok) {
                                    codingUnlockInFlight = false;
                                    if (ok) {
                                        codingUnlockSpoken = true;
                                        holdEditorLockUntilUnlockVoice = false;
                                        setEditorLocked(false);
                                        lastCodeFeedAt = 0;
                                        lastCodeFeedText = '';
                                        codeFeedCount = 0;
                                    }
                                }).catch(function() {
                                    codingUnlockInFlight = false;
                                });
                            }
                            return Promise.resolve();
                        }
                        if (meta.coding_passed) {
                            markSpoken();
                            if (!codingPassSpoken && !codingPassInFlight && line) {
                                return speakCodingPass(line);
                            }
                            return Promise.resolve();
                        }
                        if (meta.interrupt || meta.explain_nudge) {
                            // Duplex: engine sets realtime_cue; do not speak a second long interrupt.
                            markSpoken();
                            return Promise.resolve();
                        }
                    }
                    if (line) {
                        cancelDuplexPoke();
                        setDuplexAutoReply(false);
                        const nativePhase = !!(meta.next_problem);
                        if (nativePhase && duplexRealtime && realtimeReady) {
                            codingHandoffMuteUntil = Date.now() + 10000;
                            return new Promise(function(resolve) {
                                window.setTimeout(function() {
                                    speakViaRealtime(stripForSpeech(line), line).then(function(ok) {
                                        if (!ok) {
                                            return speak(line).then(function() {
                                                return true;
                                            });
                                        }
                                        return true;
                                    }).then(function() {
                                        markSpoken();
                                        if (!meta.end_confirm) {
                                            setDuplexAutoReply(true);
                                        }
                                        codingHandoffMuteUntil = 0;
                                        return waitUntilQuiet();
                                    }).then(resolve, function() {
                                        markSpoken();
                                        setDuplexAutoReply(true);
                                        codingHandoffMuteUntil = 0;
                                        resolve();
                                    });
                                }, 200);
                            });
                        }
                        return speakViaRealtime(stripForSpeech(line), line).then(function(ok) {
                            if (!ok) {
                                return speak(line);
                            }
                            return true;
                        }).then(function() {
                            markSpoken();
                            if (!meta.end_confirm) {
                                setDuplexAutoReply(true);
                            }
                            return waitUntilQuiet();
                        });
                    }
                    markSpoken();
                } else if (assistants.length) {
                    // Advance past non-must-speak turns so we do not re-scan forever.
                    const lastSeq = assistants[assistants.length - 1].seq || 0;
                    if (lastSeq > lastSpokenSeq && !(duplexRealtime && realtimeReady)) {
                        lastSpokenSeq = lastSeq;
                    }
                }
                if (codingHandoffInFlight) {
                    return Promise.resolve();
                }
                if (codingPhase === 'locked' || codingPhase === 'open' ||
                        (last.meta && last.meta.coding_handoff)) {
                    if (codingHandoffSpoken && !endConfirmActive) {
                        setDuplexAutoReply(true);
                    }
                    if (!stillPlaying && !listening && !mutedMic && codingHandoffSpoken) {
                        startListen();
                    }
                    return Promise.resolve();
                }
                // Do not inject a fake user coach note — Realtime treats it as the
                // candidate speaking and asks the next question with no answer.
                setDuplexAutoReply(true);
                if (!stillPlaying && !listening && !mutedMic) {
                    startListen();
                }
                return Promise.resolve();
            }
            if (already && !(replay && !stillPlaying)) {
                if (!stillPlaying && !listening && !mutedMic && !replay) {
                    startListen();
                }
                return waitUntilQuiet();
            }
            if (!replay && isRepeatTurn(last.content)) {
                lastSpokenSeq = Math.max(lastSpokenSeq, last.seq || lastSpokenSeq);
                if (!stillPlaying && !listening && !mutedMic) {
                    startListen();
                }
                return waitUntilQuiet();
            }
            lastSpokenSeq = last.seq || lastSpokenSeq + 1;
            const norm = turnNorm(last.content);
            if (norm && spokenNorms.indexOf(norm) === -1) {
                spokenNorms.push(norm);
                if (spokenNorms.length > 24) {
                    spokenNorms.shift();
                }
            }
            return speak(last.content).then(function() {
                openingSpoken = true;
                return waitUntilQuiet();
            });
        };

        const forceReplay = () => {
            unlockSpeech();
            const assistants = (lastTurns || []).filter(function(t) {
                return t.role === 'assistant';
            });
            if (!assistants.length) {
                return;
            }
            lastSpokenSeq = Math.max(0, (assistants[assistants.length - 1].seq || 1) - 1);
            speakLatest(assistants);
        };

        const requestMedia = () => {
            if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
                return Promise.resolve(null);
            }
            return navigator.mediaDevices.getUserMedia({
                audio: {
                    echoCancellation: true,
                    noiseSuppression: true,
                    autoGainControl: true
                },
                video: true
            })
                .then(function(stream) {
                    mediaStream = stream;
                    const vid = root.querySelector('[data-region="live-video"]');
                    if (vid) {
                        vid.srcObject = stream;
                    }
                    return stream;
                }).catch(function() {
                    return null;
                });
        };

        const toggleMic = () => {
            mutedMic = !mutedMic;
            const btn = root.querySelector('[data-action="toggle-mic"]');
            if (btn) {
                btn.classList.toggle('is-on', !mutedMic);
                btn.classList.toggle('is-off', mutedMic);
            }
            if (mediaStream) {
                mediaStream.getAudioTracks().forEach(function(t) {
                    t.enabled = !mutedMic;
                });
            }
            if (mutedMic) {
                cancelPendingSubmit();
                pendingSubmitText = '';
                stopGladiaAudio();
                stopListen();
                setStatus('Mic muted');
            } else if (!aiSpeaking || duplexRealtime || (gladiaReady && !gladiaFailed)) {
                startListen();
            }
        };

        const toggleCam = () => {
            camOn = !camOn;
            const btn = root.querySelector('[data-action="toggle-cam"]');
            if (btn) {
                btn.classList.toggle('is-on', camOn);
                btn.classList.toggle('is-off', !camOn);
            }
            if (mediaStream) {
                mediaStream.getVideoTracks().forEach(function(t) {
                    t.enabled = camOn;
                });
            }
        };

        /**
         * Queue the IDE until the first coding handoff finishes the live Q&A question.
         * Later remounts (next problem) go through immediately.
         */
        const flushPendingIdeMount = () => {
            ideRevealAllowed = true;
            if (!pendingIdeMount) {
                return;
            }
            const pending = pendingIdeMount;
            pendingIdeMount = null;
            mountIde(pending.problemId, pending.force);
        };

        const requestIdeMount = (problemId, force) => {
            problemId = parseInt(problemId, 10) || 0;
            if (!problemId) {
                return;
            }
            if (ideRevealAllowed || codingHandoffSpoken || (codingVoiceSwitched && !codingHandoffInFlight)) {
                ideRevealAllowed = true;
                mountIde(problemId, force);
                return;
            }
            pendingIdeMount = {problemId: problemId, force: !!force};
            // Safety: never leave the IDE forever-hidden if handoff audio wait stalls.
            window.setTimeout(function() {
                if (pendingIdeMount && pendingIdeMount.problemId === problemId) {
                    flushPendingIdeMount();
                }
            }, 16000);
        };

        const mountIde = (problemId, force) => {
            const host = root.querySelector('[data-region="ide-host"]');
            problemId = parseInt(problemId, 10) || 0;
            if (!host || !problemId) {
                return;
            }
            if (ideBooting) {
                return;
            }
            if (ideReady && mountedProblemId === problemId && !force) {
                return;
            }
            if (!cfg.hasLearnlogic) {
                setStatus('NexPractice missing — coding UI unavailable');
                return;
            }
            host.hidden = false;
            root.classList.add('is-coding');
            const body = root.querySelector('[data-region="live-body"]');
            if (body) {
                body.classList.add('is-coding');
            }
            const videoWrap = root.querySelector('[data-region="video-wrap"]');
            if (videoWrap) {
                videoWrap.classList.add('is-pip');
            }
            document.body.classList.add('ll-ide-attempt', 'll-np-battle', 'll-np-interview', 'nxi-coding');

            const bootIde = function() {
                ideBooting = true;
                require(['local_learnlogic/problem'], function(Problem) {
                    const ide = host.querySelector('[data-region="ll-ide"]');
                    if (ide) {
                        ide.classList.add('ll-np--battle', 'll-np--interview');
                        ide.dataset.problemid = String(problemId);
                        const brand = ide.querySelector('.ll-np__brand');
                        if (brand) {
                            brand.textContent = 'NexInterview';
                            brand.setAttribute('href', cfg.huburl || '#');
                        }
                    }
                    const onIdeReady = function() {
                        ideReady = true;
                        mountedProblemId = problemId;
                        ideBooting = false;
                        if (ide) {
                            ide.style.position = 'absolute';
                            ide.style.top = '0';
                            ide.style.right = '0';
                            ide.style.bottom = '0';
                            ide.style.left = '0';
                            ide.style.width = '100%';
                            ide.style.height = '100%';
                            ide.style.zIndex = '5';
                            ide.style.pointerEvents = 'auto';
                        }
                        setTimeout(function() {
                            try { window.dispatchEvent(new Event('resize')); } catch (eR) { /* ignore */ }
                            try {
                                if (window.ace) {
                                    document.querySelectorAll('.ace_editor').forEach(function(node) {
                                        window.ace.edit(node).resize();
                                    });
                                }
                            } catch (eAce) { /* ignore */ }
                            setEditorLocked(editorLocked);
                        }, 250);
                    };
                    Problem.init({
                        problemId: problemId,
                        listUrl: cfg.huburl,
                        canAttempt: !!cfg.canAttempt,
                        aceBaseUrl: cfg.aceBaseUrl || '',
                        onReady: onIdeReady,
                        interview: {
                            sessionId: cfg.sessionid || '',
                            onResult: function(judge) {
                                const passed = parseInt(judge && (judge.passed != null ? judge.passed : 0), 10) || 0;
                                const total = parseInt(judge && (judge.total != null ? judge.total : 0), 10) || 0;
                                const allPassed = !!(judge && (judge.allPassed || (total > 0 && passed >= total)));
                                call(cfg, 'coding_result', {
                                    sessionid: cfg.sessionid || '',
                                    problemid: problemId,
                                    mode: allPassed ? 'allpassed' : 'failed',
                                    message: String(passed) + '/' + String(total)
                                }).then(function(parsed) {
                                    if (parsed.extra && parsed.extra.moodle_problem_id) {
                                        cfg.problemid = parsed.extra.moodle_problem_id;
                                    }
                                    if (typeof cfg.onSession === 'function') {
                                        cfg.onSession(parsed.session || parsed);
                                    }
                                }).catch(function(err) {
                                    try { console.warn('coding_result failed', err); } catch (e) { /* ignore */ }
                                });
                            }
                        }
                    });
                }, function() {
                    ideBooting = false;
                    setStatus('Could not load NexPractice IDE module');
                });
            };

            if (ideReady && mountedProblemId !== problemId) {
                mountedProblemId = problemId;
                cfg.problemid = problemId;
                require(['local_learnlogic/problem'], function(Problem) {
                    if (typeof Problem.reloadProblem === 'function') {
                        Problem.reloadProblem(problemId, {
                            onReady: function() {
                                ideReady = true;
                                ideBooting = false;
                            },
                            interview: {
                                sessionId: cfg.sessionid || '',
                                onResult: function(judge) {
                                    const passed = parseInt(judge && (judge.passed != null ? judge.passed : 0), 10) || 0;
                                    const total = parseInt(judge && (judge.total != null ? judge.total : 0), 10) || 0;
                                    const allPassed = !!(judge && (judge.allPassed || (total > 0 && passed >= total)));
                                    call(cfg, 'coding_result', {
                                        sessionid: cfg.sessionid || '',
                                        problemid: problemId,
                                        mode: allPassed ? 'allpassed' : 'failed',
                                        message: String(passed) + '/' + String(total)
                                    }).then(function(parsed) {
                                        if (parsed.extra && parsed.extra.moodle_problem_id) {
                                            cfg.problemid = parsed.extra.moodle_problem_id;
                                        }
                                        if (typeof cfg.onSession === 'function') {
                                            cfg.onSession(parsed.session || parsed);
                                        }
                                    }).catch(function(err) {
                                        try { console.warn('coding_result failed', err); } catch (e) {}
                                    });
                                }
                            }
                        });
                        setEditorLocked(true);
                        setStatus('New problem loaded — explain your approach first');
                    } else {
                        ideReady = false;
                        mountedProblemId = 0;
                        bootIde();
                    }
                });
                return;
            }
            bootIde();

            if (!host._nxiSnapTimer) {
                host._nxiSnapTimer = window.setInterval(function() {
                    if (!cfg.sessionid || !ideReady || editorLocked) {
                        return;
                    }
                    let code = '';
                    try {
                        if (window.ace) {
                            const editors = document.querySelectorAll('.ace_editor');
                            if (editors.length) {
                                const ed = window.ace.edit(editors[0]);
                                code = ed.getValue();
                            }
                        }
                    } catch (e) {
                        // ignore
                    }
                    if (!code) {
                        const ta = host.querySelector('[data-region="editor"]');
                        code = ta ? ta.value : '';
                    }
                    if (code && code.length > 20) {
                        feedEditorCodeToRealtime(code);
                        call(cfg, 'snapshot', {code: code}).then(function(parsed) {
                            if (typeof cfg.onSession === 'function') {
                                cfg.onSession(parsed.session || parsed);
                            }
                        }).catch(function() { /* ignore */ });
                    }
                }, 12000);
            }
        };

        const setEditorLocked = (locked) => {
            editorLocked = !!locked;
            document.body.classList.toggle('nxi-ide-locked', editorLocked);
            const host = root.querySelector('[data-region="ide-host"]');
            const stack = document.querySelector('.ll-np__editor-stack');
            if (stack && !stack.querySelector('[data-region="nxi-lock"]')) {
                stack.style.position = 'relative';
                const ov = document.createElement('div');
                ov.className = 'nxi-ide-lock';
                ov.dataset.region = 'nxi-lock';
                ov.innerHTML = '<div class="nxi-ide-lock__card">' +
                    '<p>Explain your approach first</p>' +
                    '<p class="nxi-ide-lock__sub">NexAI unlocks the editor when your plan is solid.</p>' +
                    '</div>';
                stack.appendChild(ov);
            }
            try {
                if (window.ace) {
                    document.querySelectorAll('.ace_editor').forEach(function(node) {
                        window.ace.edit(node).setReadOnly(editorLocked);
                    });
                }
            } catch (eAce) { /* ignore */ }
            const ta = host ? host.querySelector('[data-region="editor"]') : null;
            if (ta) {
                ta.readOnly = editorLocked;
            }
        };

        /**
         * Voice liveness supervisor.
         *
         * Every leg of the loop (Gladia socket, MediaRecorder, SpeechRecognition,
         * engine reply) can stall without throwing, which leaves the room in a
         * dead state where nothing listens and nothing speaks. This detects that
         * and recovers instead of waiting for the student to reload.
         */
        const startSupervisor = () => {
            if (supervisorTimer) {
                return;
            }
            supervisorTimer = window.setInterval(function() {
                if (root._redirecting || root._wrapPlaying || root.dataset.phase !== 'live') {
                    return;
                }
                if (root.classList.contains('is-booting') || !cfg.sessionid) {
                    return;
                }
                if (aiSpeaking && aiSpeakStartedAt && Date.now() - aiSpeakStartedAt > 20000) {
                    aiSpeaking = false;
                    scriptedRealtimeSpeak = false;
                    openingInFlight = false;
                    openingLive = false;
                    holdMicForAi(false);
                    if (!endConfirmActive) {
                        setDuplexAutoReply(true);
                    }
                }
                if (mutedMic || aiSpeaking || (!duplexRealtime && awaitingEngineReply)) {
                    return;
                }

                const idleFor = Date.now() - Math.max(lastSttActivityAt, lastListenStartedAt);

                // A finished answer must never sit unsent.
                if (pendingSubmitText && !pendingSubmitTimer) {
                    flushPendingSubmit();
                    return;
                }

                if (duplexRealtime && realtimeReady) {
                    if (!listening && idleFor > 3000) {
                        startListen();
                    }
                    return;
                }

                // Gladia said it was streaming but the socket died underneath us.
                if (gladiaSending && (!gladiaWs || gladiaWs.readyState !== 1)) {
                    stopGladiaAudio();
                    listening = false;
                    startListen();
                    return;
                }

                // Nothing is capturing: no recogniser, no recorder, no PCM pump.
                if (!listening) {
                    if (idleFor > 3000) {
                        startListen();
                    }
                    return;
                }

                // Listening, but the transcriber has gone quiet for too long.
                if (idleFor > STT_STALL_MS) {
                    if (gladiaSending || gladiaReady) {
                        stopGladiaAudio();
                        gladiaReady = false;
                        try {
                            if (gladiaWs) {
                                gladiaWs.close();
                            }
                        } catch (eClose) { /* ignore */ }
                        gladiaWs = null;
                    }
                    listening = false;
                    lastListenStartedAt = Date.now();
                    startListen();
                }
            }, 2500);
        };

        const stopSupervisor = () => {
            if (supervisorTimer) {
                window.clearInterval(supervisorTimer);
                supervisorTimer = null;
            }
        };

        bindRealtimeWatch();

        return {
            unlockSpeech: unlockSpeech,
            requestMedia: requestMedia,
            connectRealtime: connectRealtime,
            ensureGladia: ensureGladia,
            closeGladia: closeGladia,
            speakLatest: speakLatest,
            openingDone: function() {
                return !!openingSpoken;
            },
            onCodingPhase: onCodingPhase,
            speakCodingPass: speakCodingPass,
            enterClarifyWrap: enterClarifyWrap,
            nudgeWrap: nudgeWrap,
            nudgeRealtime: nudgeRealtime,
            askEndConfirm: askEndConfirm,
            clearEndConfirm: clearEndConfirm,
            steerRealtimeTopic: steerRealtimeTopic,
            setSteerTopic: function(topic) {
                steerTopic = String(topic || '').trim().slice(0, 80);
            },
            setClosingSoon: function(on) {
                if (!on || closingSoon) {
                    return;
                }
                closingSoon = true;
                if (realtimeReady && dc && dc.readyState === 'open' && !codingVoiceSwitched) {
                    sendRealtimeEvent({
                        type: 'session.update',
                        session: buildRealtimeSessionUpdate({
                            instructions: realtimeInstructions()
                        })
                    });
                }
            },
            setQaAgenda: function(items, index) {
                qaAgenda = Array.isArray(items)
                    ? items.map(function(t) { return String(t || '').trim(); }).filter(Boolean).slice(0, 12)
                    : [];
                qaAgendaIndex = Math.max(0, parseInt(index, 10) || 0);
            },
            waitUntilQuiet: waitUntilQuiet,
            forceReplay: forceReplay,
            startListen: startListen,
            stopListen: stopListen,
            submitUtterance: submitUtterance,
            stopTTS: stopTTS,
            toggleMic: toggleMic,
            toggleCam: toggleCam,
            mountIde: mountIde,
            requestIdeMount: requestIdeMount,
            markPendingUnlock: function() {
                if (!codingUnlockSpoken) {
                    holdEditorLockUntilUnlockVoice = true;
                }
            },
            isHoldingEditorLock: function() {
                return !!(holdEditorLockUntilUnlockVoice && !codingUnlockSpoken);
            },
            startDome: startDome,
            startSupervisor: startSupervisor,
            stopSupervisor: stopSupervisor,
            setStatus: setStatus,
            setEditorLocked: setEditorLocked
        };
    };

    const setWrapOverlay = (root, on, title, sub) => {
        const el = root.querySelector('[data-region="wrapup"]');
        if (!el) {
            return;
        }
        el.hidden = !on;
        if (!on) {
            return;
        }
        const titleEl = el.querySelector('[data-region="wrapup-title"]');
        const subEl = el.querySelector('[data-region="wrapup-sub"]');
        if (titleEl && title) {
            titleEl.textContent = title;
        }
        if (subEl && sub) {
            subEl.textContent = sub;
        }
    };

    const applySession = (root, state, cfg, engine) => {
        root._session = state;
        cfg._stage = state.stage;
        const stageEl = root.querySelector('[data-region="stage"]');
        const timerEl = root.querySelector('[data-region="timer"]');
        if (stageEl) {
            stageEl.textContent = (state.stage || '').toUpperCase();
        }
        if (timerEl) {
            timerEl.textContent = fmtTime(state.seconds_remaining);
            root._seconds = state.seconds_remaining;
            const wrap = root.querySelector('[data-region="timer-wrap"]');
            if (wrap) {
                const left = Number(state.seconds_remaining || 0);
                wrap.classList.toggle('is-warn', left > 60 && left <= 300);
                wrap.classList.toggle('is-low', left > 0 && left <= 60);
            }
        }

        if (root._redirecting || root._wrapPlaying) {
            return;
        }

        const showCode = !!(state.ui && state.ui.show_editor);
        if (state.student_name) {
            cfg.studentname = state.student_name;
        }
        const pid = (state.moodle_problem_id || (state.ui && state.ui.moodle_problem_id) || cfg.problemid || 0) | 0;
        if (showCode && pid) {
            if (typeof engine.requestIdeMount === 'function') {
                engine.requestIdeMount(pid, !!(state.ui && state.ui.remount_ide));
            } else {
                engine.mountIde(pid, !!(state.ui && state.ui.remount_ide));
            }
        }
        // Engine may report unlocked before the unlock line is heard — hold the lock until voice.
        const codingStageEarly = /^(idea|code|explain)$/.test(String(state.stage || ''));
        if (showCode && codingStageEarly && state.ui && !state.ui.editor_locked &&
                typeof engine.markPendingUnlock === 'function') {
            engine.markPendingUnlock();
        }
        engine.setEditorLocked(
            !!(state.ui && state.ui.editor_locked) ||
            !!(typeof engine.isHoldingEditorLock === 'function' && engine.isHoldingEditorLock())
        );
        if (typeof engine.setSteerTopic === 'function') {
            engine.setSteerTopic(showCode ? 'coding' : (state.qa_topic || ''));
        }
        if (typeof engine.setQaAgenda === 'function') {
            engine.setQaAgenda(state.qa_agenda || [], state.qa_agenda_index || 0);
        }
        const codingStage = /^(idea|code|explain)$/.test(String(state.stage || ''));
        if (state.closing_soon && !codingStage && typeof engine.setClosingSoon === 'function') {
            engine.setClosingSoon(true);
        }
        // Hard handoff: once coding is ready, wait for the live Q&A question to finish,
        // then reveal the IDE and let Realtime announce the takeover.
        if (showCode && codingStage && typeof engine.onCodingPhase === 'function') {
            let handoffLine = '';
            let unlockLine = '';
            const turns = state.turns || [];
            for (let i = turns.length - 1; i >= 0; i--) {
                const t = turns[i];
                if (!t || t.role !== 'assistant' || !t.meta) {
                    continue;
                }
                if (!handoffLine && t.meta.coding_handoff) {
                    handoffLine = String(t.content || '').trim();
                }
                if (!unlockLine && t.meta.editor_unlock) {
                    unlockLine = String(t.content || '').trim();
                }
            }
            engine.onCodingPhase(
                (state.ui && state.ui.editor_locked) ? 'locked' : 'open',
                {
                    title: (state.ui && state.ui.problem_title) || '',
                    problem_statement: (state.ui && state.ui.problem_statement) || '',
                    handoffLine: handoffLine,
                    unlockLine: unlockLine
                }
            );
        } else if (typeof engine.steerRealtimeTopic === 'function' && engine.openingDone &&
                engine.openingDone() &&
                (state.qa_topic || state.realtime_cue)) {
            engine.steerRealtimeTopic(state.qa_topic || '', state.realtime_cue || '');
        } else if (codingStage && state.realtime_cue && typeof engine.steerRealtimeTopic === 'function') {
            engine.steerRealtimeTopic('coding', state.realtime_cue || '');
        } else if (state.awaiting_coding_clarify && state.realtime_cue &&
                typeof engine.steerRealtimeTopic === 'function') {
            engine.steerRealtimeTopic('coding', state.realtime_cue || '');
        }

        // Green submit / clarify: Realtime speaks the engine line once (not a second freeform mouth).
        if (state.awaiting_coding_clarify || (state.ui && state.ui.coding_wrap_silence)) {
            if (typeof engine.enterClarifyWrap === 'function') {
                engine.enterClarifyWrap();
            }
        }
        if (state.coding_just_passed || state.awaiting_coding_clarify) {
            if (!root._codingPassNudged && typeof engine.speakCodingPass === 'function') {
                let passLine = '';
                const turnsP = state.turns || [];
                for (let j = turnsP.length - 1; j >= 0; j--) {
                    const tp = turnsP[j];
                    if (tp && tp.role === 'assistant' && tp.meta && tp.meta.coding_passed) {
                        passLine = String(tp.content || '').trim();
                        break;
                    }
                }
                if (passLine) {
                    root._codingPassNudged = true;
                    engine.speakCodingPass(passLine);
                }
            }
        } else if (!state.coding_just_passed) {
            root._codingPassNudged = false;
        }

        if (state.status !== 'completed') {
            if (state.awaiting_end_confirm && typeof engine.askEndConfirm === 'function') {
                engine.askEndConfirm(state.turns || []);
                if ((state.turns || []).length > 1) {
                    return;
                }
            } else if (typeof engine.clearEndConfirm === 'function') {
                engine.clearEndConfirm();
            }
        }

        if (state.status === 'completed') {
            if (root._wrapPlaying) {
                return;
            }
            root._wrapPlaying = true;
            clearPersistedSessionId();
            engine.stopListen();
            if (typeof engine.stopSupervisor === 'function') {
                try { engine.stopSupervisor(); } catch (eS) { /* ignore */ }
            }
            if (typeof engine.closeGladia === 'function') {
                try { engine.closeGladia(); } catch (eG) { /* ignore */ }
            }
            // Kill any last-question reply immediately — only the closing thanks should play.
            try {
                if (typeof engine.stopTTS === 'function') {
                    engine.stopTTS();
                }
            } catch (eT) { /* ignore */ }
            const url = cfg.feedbackurl + (cfg.feedbackurl.indexOf('?') >= 0 ? '&' : '?') +
                'sessionid=' + encodeURIComponent(state.session_id);
            const go = function() {
                root._redirecting = true;
                window.location.href = url;
            };
            // Soft overlay while NexAI closes — do not interrupt mid-feedback if possible.
            setWrapOverlay(
                root,
                true,
                'Wrapping up…',
                'NexAI is giving a short closing, then your report opens.'
            );
            const speakP = (typeof engine.nudgeWrap === 'function')
                ? engine.nudgeWrap()
                : engine.speakLatest(state.turns || [], {force: true});
            const fallback = window.setTimeout(go, 55000);
            Promise.resolve(speakP).then(function() {
                return engine.waitUntilQuiet ? engine.waitUntilQuiet() : null;
            }).then(function() {
                window.clearTimeout(fallback);
                window.setTimeout(go, 1600);
            }).catch(function() {
                window.clearTimeout(fallback);
                window.setTimeout(go, 1600);
            });
            return;
        }

        engine.speakLatest(state.turns || []);
    };

    const showGateError = (root, msg) => {
        const el = root.querySelector('[data-region="gate-error"]');
        if (el) {
            el.hidden = false;
            el.textContent = msg;
        }
    };

    const BOOT_SUB = {
        media: 'Checking camera and microphone…',
        session: 'Creating your interview session…',
        voice: 'Connecting to the interviewer…',
        ready: 'Almost ready — opening the room…'
    };
    const BOOT_PCT = {media: 22, session: 48, voice: 74, ready: 100};

    const setBoot = (root, opts) => {
        opts = opts || {};
        const boot = root.querySelector('[data-region="boot"]');
        if (!boot) {
            return;
        }
        if (opts.visible === false) {
            boot.hidden = true;
            root.classList.remove('is-booting');
            return;
        }
        boot.hidden = false;
        root.classList.add('is-booting');
        const step = String(opts.step || 'media');
        const title = root.querySelector('[data-region="boot-title"]');
        const sub = root.querySelector('[data-region="boot-sub"]');
        const bar = root.querySelector('[data-region="boot-bar"]');
        if (title && opts.title) {
            title.textContent = opts.title;
        }
        if (sub) {
            sub.textContent = opts.sub || BOOT_SUB[step] || BOOT_SUB.media;
        }
        if (bar) {
            bar.style.width = (BOOT_PCT[step] || 18) + '%';
        }
        const order = ['media', 'session', 'voice', 'ready'];
        const idx = order.indexOf(step);
        boot.querySelectorAll('[data-boot-step]').forEach(function(li) {
            const key = li.getAttribute('data-boot-step');
            const i = order.indexOf(key);
            li.classList.toggle('is-active', i === idx);
            li.classList.toggle('is-done', i >= 0 && i < idx);
        });
    };

    const requestInterviewFullscreen = (root) => {
        const target = root || document.documentElement;
        const req = target.requestFullscreen ||
            target.webkitRequestFullscreen ||
            target.msRequestFullscreen;
        if (!req) {
            return Promise.resolve(false);
        }
        try {
            const out = req.call(target);
            return Promise.resolve(out).then(function() {
                return true;
            }).catch(function() {
                return false;
            });
        } catch (e) {
            return Promise.resolve(false);
        }
    };

    const enterLive = (root) => {
        const gate = root.querySelector('[data-region="gate"]');
        const live = root.querySelector('[data-region="live"]');
        if (gate) {
            gate.hidden = true;
        }
        if (live) {
            live.hidden = false;
        }
        root.dataset.phase = 'live';
    };

    const init = (cfg) => {
        const root = document.querySelector('[data-region="nxi-room"]');
        if (!root) {
            return;
        }
        cfg = cfg || {};
        try {
            if (!cfg.resume) {
                cfg.resume = storeGet('nxi_resume');
            }
            if (!cfg.roletrack) {
                cfg.roletrack = storeGet('nxi_track') || 'sde_intern';
            }
            if (!cfg.topics) {
                cfg.topics = storeGet('nxi_topics') ||
                    'arrays,strings,hashmap,stacks,complexity';
            }
            if (!cfg.problemid) {
                cfg.problemid = parseInt(storeGet('nxi_problemid') || '0', 10) || 0;
            }
            if (!cfg.interviewerid) {
                cfg.interviewerid = parseInt(storeGet('nxi_interviewerid') || '0', 10) || 0;
            }
            if (!cfg.sessionid) {
                const savedSid = storeGet('nxi_sessionid');
                if (savedSid && !cfg.start) {
                    cfg.sessionid = savedSid;
                    cfg.resuming = true;
                }
            }
        } catch (e) {
            // ignore
        }

        document.body.classList.add('nxi-fs-active');
        const engine = createEngine(root, cfg);
        cfg.onSession = function(state) {
            applySession(root, state, cfg, engine);
        };
        try { engine.startDome(); } catch (e0) {}

        const typeForm = root.querySelector('[data-region="type-form"]');
        const typeInput = root.querySelector('[data-region="type-input"]');
        if (typeForm && typeInput) {
            typeForm.addEventListener('submit', function(ev) {
                ev.preventDefault();
                const msg = String(typeInput.value || '').trim();
                if (!msg) {
                    return;
                }
                typeInput.value = '';
                engine.submitUtterance(msg, 0);
            });
        }

        const bindLiveControls = () => {
            const mic = root.querySelector('[data-action="toggle-mic"]');
            const cam = root.querySelector('[data-action="toggle-cam"]');
            const replay = root.querySelector('[data-action="replay"]');
            const end = root.querySelector('[data-action="end"]');
            if (mic) {
                mic.addEventListener('click', engine.toggleMic);
            }
            if (cam) {
                cam.addEventListener('click', engine.toggleCam);
            }
            if (replay) {
                replay.addEventListener('click', function() {
                    engine.forceReplay();
                });
            }
            if (end) {
                end.addEventListener('click', function() {
                    if (!cfg.sessionid) {
                        window.location.href = cfg.huburl;
                        return;
                    }
                    if (!window.confirm('End the interview now? NexAI will wrap up if you confirm.')) {
                        return;
                    }
                    end.disabled = true;
                    root._wrapPlaying = true;
                    setWrapOverlay(
                        root,
                        true,
                        'Wrapping up the interview…',
                        'NexAI is giving a short verbal wrap-up, then your report opens.'
                    );
                    engine.stopListen();
                    const urlBase = cfg.feedbackurl + (cfg.feedbackurl.indexOf('?') >= 0 ? '&' : '?');
                    const goFeedback = function(sid) {
                        root._redirecting = true;
                        window.location.href = urlBase + 'sessionid=' + encodeURIComponent(sid || cfg.sessionid);
                    };
                    const speakFirst = (typeof engine.nudgeWrap === 'function')
                        ? engine.nudgeWrap()
                        : Promise.resolve(false);
                    Promise.resolve(speakFirst).then(function() {
                        return engine.waitUntilQuiet ? engine.waitUntilQuiet() : null;
                    }).then(function() {
                        return call(cfg, 'end', {});
                    }).then(function(parsed) {
                        const state = parsed.session || parsed;
                        clearPersistedSessionId();
                        window.setTimeout(function() {
                            goFeedback(state && state.session_id);
                        }, 800);
                    }).catch(function(err) {
                        root._wrapPlaying = false;
                        end.disabled = false;
                        setWrapOverlay(root, false);
                        Notification.exception(err);
                    });
                });
            }
        };
        bindLiveControls();

        const beginBtn = root.querySelector('[data-action="begin"]');
        const beginIdle = beginBtn
            ? (beginBtn.getAttribute('data-label-idle') || beginBtn.textContent || 'Start interview')
            : 'Start interview';
        const beginBusy = beginBtn
            ? (beginBtn.getAttribute('data-label-busy') || (cfg.resuming ? 'Continuing…' : 'Starting…'))
            : 'Starting…';
        const startSession = () => {
            if (cfg.serviceConfigured === false) {
                showGateError(root, 'Interview service is not configured. Ask an admin to set Service URL and shared secret.');
                return;
            }
            beginBtn.disabled = true;
            beginBtn.textContent = beginBusy;
            // Critical: unlock audio inside this click.
            engine.unlockSpeech();
            requestInterviewFullscreen(root);
            enterLive(root);
            setBoot(root, {
                visible: true,
                step: 'media',
                title: cfg.resuming || cfg.sessionid ? 'Rejoining your interview' : 'Starting your interview'
            });
            engine.setStatus(cfg.resuming || cfg.sessionid ? 'Rejoining…' : 'Starting…');

            engine.requestMedia().then(function() {
                setBoot(root, {step: 'session'});
                const boot = cfg.start || !cfg.sessionid;
                if (boot) {
                    return call(cfg, 'start', {
                        roletrack: cfg.roletrack,
                        topics: cfg.topics,
                        resume: cfg.resume,
                        problemid: cfg.problemid,
                        interviewerid: cfg.interviewerid || 0
                    }).then(function(parsed) {
                        const state = parsed.session || parsed;
                        if (!state || !state.session_id) {
                            throw new Error('Start returned empty session');
                        }
                        cfg.sessionid = state.session_id;
                        persistSessionId(cfg.sessionid);
                        if (parsed.extra && parsed.extra.moodle_problem_id) {
                            cfg.problemid = parsed.extra.moodle_problem_id;
                        }
                        setBoot(root, {step: 'voice'});
                        return engine.connectRealtime().then(function(ok) {
                            if (ok) {
                                return;
                            }
                            return engine.ensureGladia();
                        }).then(function() {
                            setBoot(root, {step: 'ready'});
                            applySession(root, state, cfg, engine);
                            window.setTimeout(function() {
                                setBoot(root, {visible: false});
                            }, 700);
                            try { engine.startSupervisor(); } catch (eSup) { /* ignore */ }
                        });
                    });
                }
                persistSessionId(cfg.sessionid);
                return call(cfg, 'get', {sessionid: cfg.sessionid}).then(function(parsed) {
                    setBoot(root, {step: 'voice'});
                    return engine.connectRealtime().then(function(ok) {
                        if (ok) {
                            return;
                        }
                        return engine.ensureGladia();
                    }).then(function() {
                        setBoot(root, {step: 'ready'});
                        applySession(root, parsed.session || parsed, cfg, engine);
                        window.setTimeout(function() {
                            setBoot(root, {visible: false});
                        }, 700);
                        try { engine.startSupervisor(); } catch (eSup) { /* ignore */ }
                    });
                });
            }).catch(function(err) {
                const msg = errText(err);
                engine.setStatus(msg);
                setBoot(root, {visible: false});
                showGateError(root, msg);
                const gate = root.querySelector('[data-region="gate"]');
                const live = root.querySelector('[data-region="live"]');
                if (gate) {
                    gate.hidden = false;
                }
                if (live) {
                    live.hidden = true;
                }
                root.dataset.phase = 'gate';
                beginBtn.disabled = false;
                beginBtn.textContent = beginIdle;
                Notification.exception(err);
            });
        };

        if (beginBtn) {
            beginBtn.addEventListener('click', startSession);
        } else {
            // Fallback if template is stale.
            startSession();
        }

        window.setInterval(function() {
            if (root._seconds == null) {
                return;
            }
            root._seconds = Math.max(0, (root._seconds | 0) - 1);
            const timerEl = root.querySelector('[data-region="timer"]');
            if (timerEl) {
                timerEl.textContent = fmtTime(root._seconds);
            }
            const wrap = root.querySelector('[data-region="timer-wrap"]');
            if (wrap) {
                const left = root._seconds | 0;
                wrap.classList.toggle('is-warn', left > 60 && left <= 300);
                wrap.classList.toggle('is-low', left > 0 && left <= 60);
            }
        }, 1000);

        window.setInterval(function() {
            if (!cfg.sessionid || root._redirecting || root._wrapPlaying) {
                return;
            }
            call(cfg, 'get', {}).then(function(parsed) {
                applySession(root, parsed.session || parsed, cfg, engine);
            }).catch(function() { /* ignore */ });
        }, 14000);

        document.addEventListener('click', function(ev) {
            if (!document.body.classList.contains('nxi-ide-locked')) {
                return;
            }
            const hit = ev.target && ev.target.closest &&
                ev.target.closest('[data-action="run"], [data-action="submit"], [data-action="run-custom"]');
            if (hit) {
                ev.preventDefault();
                ev.stopPropagation();
            }
        }, true);
    };

    return {init: init};
});
