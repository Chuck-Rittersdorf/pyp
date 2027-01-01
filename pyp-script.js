// pyp-script.js
// PYP — Prepare Your Part
// MuseScore-inspired MusicXML/MXL rehearsal player built on OpenSheetMusicDisplay + Tone.js

(() => {
    'use strict';

    // ===========================================
    // CONFIGURATION & CONSTANTS
    // ===========================================

    const CONFIG = {
        OSMD_DRAWING_PARAMETERS: 'compacttight',
        SALAMANDER_BASE_URL: 'https://tonejs.github.io/audio/salamander/',
        VCSL_HARPSICHORD_BASE_URL: 'https://smpldsnds.github.io/sgossner-vcsl/Chordophones/Zithers/Harpsichord,%20French/Sustains/',
        DEFAULT_BPM: 100,
        DEFAULT_TEMPO_PERCENT: 100,
        DEFAULT_PART_VOLUME: 80,
        HIGHLIGHT_MAIN_VOLUME: 100,
        HIGHLIGHT_OTHER_VOLUME: 60,
        HIGHLIGHT_KEYBOARD_VOLUME: 60,
        MIN_TEMPO_PERCENT: 25,
        MAX_TEMPO_PERCENT: 200,
        BASE_OSMD_ZOOM: 0.70, // 100% UI zoom corresponds to what was previously 70% OSMD zoom
        MIN_ZOOM: 0.5,
        MAX_ZOOM: 2.0,
        ZOOM_STEP: 0.1,
        CONTINUOUS_CURSOR_ANCHOR_X: 0.50, // Keep cursor centered in middle (50%) for MuseScore 4 smooth right-to-left panning
        PAGE_SCROLL_TOP_ANCHOR: 0.22,
        CURSOR_COLOR: '#3B49DF',
        CURSOR_ALPHA: 0.45,
        MAX_CURSOR_STEPS: 60000,
        DEFAULT_PITCH_HZ: 440,
        BAROQUE_PITCH_HZ: 415,
        BT_KEEPALIVE_GAIN: 0.0004,
    };

    // Helper to build full URL map for an instrument folder
    function buildUrlMap(baseUrl, noteToFile) {
        const result = {};
        for (const [note, file] of Object.entries(noteToFile)) {
            result[note] = file.startsWith('http') ? file : `${baseUrl}${file}`;
        }
        return result;
    }

    function isMobileAudioPlatform() {
        const ua = navigator.userAgent || '';
        const isTouchMac = navigator.maxTouchPoints > 1 && /Macintosh|MacIntel/i.test(ua || navigator.platform || '');
        return /Android|iPhone|iPad|iPod|Mobile/i.test(ua) || isTouchMac;
    }

    function isIosAudioPlatform() {
        const ua = navigator.userAgent || '';
        const isTouchMac = navigator.maxTouchPoints > 1 && /Macintosh|MacIntel/i.test(ua || navigator.platform || '');
        return /iPhone|iPad|iPod/i.test(ua) || isTouchMac;
    }

    /**
     * Always resolve the active Tone.js v15 Context, Transport, and Draw instances dynamically.
     * After Tone.setContext(playbackCtx) on mobile, the legacy Tone.Transport / Tone.context / Tone.Draw
     * aliases remain bound to the orphaned initial default context instead of the active mobile context!
     */
    function getToneContext() {
        if (typeof Tone === 'undefined') return null;
        return typeof Tone.getContext === 'function' ? Tone.getContext() : Tone.context;
    }

    function getToneTransport() {
        if (typeof Tone === 'undefined') return null;
        return typeof Tone.getTransport === 'function' ? Tone.getTransport() : Tone.Transport;
    }

    function getToneDraw() {
        if (typeof Tone === 'undefined') return null;
        return typeof Tone.getDraw === 'function' ? Tone.getDraw() : Tone.Draw;
    }

    const SALAMANDER_PIANO_URLS = buildUrlMap(CONFIG.SALAMANDER_BASE_URL, {
        'A0': 'A0.mp3', 'C1': 'C1.mp3', 'D#1': 'Ds1.mp3', 'F#1': 'Fs1.mp3',
        'A1': 'A1.mp3', 'C2': 'C2.mp3', 'D#2': 'Ds2.mp3', 'F#2': 'Fs2.mp3',
        'A2': 'A2.mp3', 'C3': 'C3.mp3', 'D#3': 'Ds3.mp3', 'F#3': 'Fs3.mp3',
        'A3': 'A3.mp3', 'C4': 'C4.mp3', 'D#4': 'Ds4.mp3', 'F#4': 'Fs4.mp3',
        'A4': 'A4.mp3', 'C5': 'C5.mp3', 'D#5': 'Ds5.mp3', 'F#5': 'Fs5.mp3',
        'A5': 'A5.mp3', 'C6': 'C6.mp3', 'D#6': 'Ds6.mp3', 'F#6': 'Fs6.mp3',
        'A6': 'A6.mp3', 'C7': 'C7.mp3', 'D#7': 'Ds7.mp3', 'F#7': 'Fs7.mp3',
        'A7': 'A7.mp3', 'C8': 'C8.mp3',
    });

    // Leaner L3-cache-friendly mobile vocal/continuo piano map (16 samples across A1-D#6; 50% lower RAM & decode load on phones)
    const SALAMANDER_PIANO_URLS_MOBILE = buildUrlMap(CONFIG.SALAMANDER_BASE_URL, {
        'A1': 'A1.mp3', 'D#2': 'Ds2.mp3', 'A2': 'A2.mp3',
        'C3': 'C3.mp3', 'D#3': 'Ds3.mp3', 'F#3': 'Fs3.mp3', 'A3': 'A3.mp3',
        'C4': 'C4.mp3', 'D#4': 'Ds4.mp3', 'F#4': 'Fs4.mp3', 'A4': 'A4.mp3',
        'C5': 'C5.mp3', 'D#5': 'Ds5.mp3', 'F#5': 'Fs5.mp3', 'A5': 'A5.mp3',
        'D#6': 'Ds6.mp3',
    });

    // CC0 1.0 Public Domain — Versilian Community Sample Library (VCSL) French Baroque Harpsichord
    // Note: VCSL filenames use Yamaha octave numbering (C3 = Middle C / MIDI 60 = C4 in scientific pitch notation).
    const VCSL_HARPSICHORD_URLS = buildUrlMap(CONFIG.VCSL_HARPSICHORD_BASE_URL, {
        'D1':  'Harpsi2_Normal_D0_rr1_Main.m4a',
        'G#1': 'Harpsi2_Normal_G%230_rr1_Main.m4a',
        'C2':  'Harpsi2_Normal_C1_rr1_Main.m4a',
        'E2':  'Harpsi2_Normal_E1_rr1_Main.m4a',
        'G#2': 'Harpsi2_Normal_G%231_rr1_Main.m4a',
        'C3':  'Harpsi2_Normal_C2_rr1_Main.m4a',
        'E3':  'Harpsi2_Normal_E2_rr1_Main.m4a',
        'G#3': 'Harpsi2_Normal_G%232_rr1_Main.m4a',
        'C4':  'Harpsi2_Normal_C3_rr1_Main.m4a',
        'D4':  'Harpsi2_Normal_D3_rr1_Main.m4a',
        'F#4': 'Harpsi2_Normal_F%233_rr1_Main.m4a',
        'A#4': 'Harpsi2_Normal_A%233_rr1_Main.m4a',
        'C5':  'Harpsi2_Normal_C4_rr1_Main.m4a',
        'E5':  'Harpsi2_Normal_E4_rr1_Main.m4a',
        'G#5': 'Harpsi2_Normal_G%234_rr1_Main.m4a',
        'A#5': 'Harpsi2_Normal_A%234_rr1_Main.m4a',
        'C6':  'Harpsi2_Normal_C5_rr1_Main.m4a',
    });

    const VCSL_HARPSICHORD_URLS_MOBILE = buildUrlMap(CONFIG.VCSL_HARPSICHORD_BASE_URL, {
        'G#1': 'Harpsi2_Normal_G%230_rr1_Main.m4a',
        'C2':  'Harpsi2_Normal_C1_rr1_Main.m4a',
        'G#2': 'Harpsi2_Normal_G%231_rr1_Main.m4a',
        'C3':  'Harpsi2_Normal_C2_rr1_Main.m4a',
        'G#3': 'Harpsi2_Normal_G%232_rr1_Main.m4a',
        'C4':  'Harpsi2_Normal_C3_rr1_Main.m4a',
        'F#4': 'Harpsi2_Normal_F%233_rr1_Main.m4a',
        'C5':  'Harpsi2_Normal_C4_rr1_Main.m4a',
        'E5':  'Harpsi2_Normal_E4_rr1_Main.m4a',
        'G#5': 'Harpsi2_Normal_G%234_rr1_Main.m4a',
        'C6':  'Harpsi2_Normal_C5_rr1_Main.m4a',
    });

    /**
     * Instrument Catalog
     * Contains the core rehearsal instruments:
     * 1. Grand Piano (Salamander multi-sample acoustic grand, CC-BY)
     * 2. Harpsichord (VCSL French Baroque Harpsichord multi-sample, CC0 Public Domain)
     * 3. Smooth Wave (Warm, pitch-accurate harmonic wave tailored for vocal rehearsal)
     */
    const INSTRUMENT_CATALOG = {
        'piano': {
            id: 'piano',
            label: 'Grand Piano',
            urls: SALAMANDER_PIANO_URLS,
            mobileUrls: SALAMANDER_PIANO_URLS_MOBILE,
            release: 0.13,
            mobileRelease: 0.13,
            attack: 0.005,
            mobileAttack: 0.005,
            volumeDb: -1,
            durationFactor: 0.94,
            synthFamily: 'piano',
        },
        'harpsichord': {
            id: 'harpsichord',
            label: 'Harpsichord',
            urls: VCSL_HARPSICHORD_URLS,
            mobileUrls: VCSL_HARPSICHORD_URLS_MOBILE,
            release: 0.10,
            mobileRelease: 0.10,
            attack: 0.004,
            mobileAttack: 0.004,
            volumeDb: -3,
            durationFactor: 0.92,
            synthFamily: 'harpsichord',
        },
        'wave': {
            id: 'wave',
            label: 'Smooth Wave',
            urls: null, // Pure, warm harmonic wave with clear pitch center & clean headroom on mobile speakers
            release: 0.09,
            attack: 0.020,
            volumeDb: -12,
            durationFactor: 0.95,
            filter: { type: 'lowpass', frequency: 1900, Q: 0.5 },
            synthFamily: 'wave',
        },
    };

    // ===========================================
    // DOM REFERENCES
    // ===========================================

    const dom = {
        brandHomeBtn: document.getElementById('brandHomeBtn'),
        loadScoreButton: document.getElementById('loadScoreButton'),
        loadFolderButton: document.getElementById('loadFolderButton'),
        batchMp3ExportBtn: document.getElementById('batchMp3ExportBtn'),
        scoresFolderSelect: document.getElementById('scoresFolderSelect'),
        welcomeOpenBtn: document.getElementById('welcomeOpenBtn'),
        loadDemoScoreBtn: document.getElementById('loadDemoScoreBtn'),
        loadDemoEnsembleBtn: document.getElementById('loadDemoEnsembleBtn'),
        fileInput: document.getElementById('fileInput'),
        folderInput: document.getElementById('folderInput'),
        mobileMultiFileInput: document.getElementById('mobileMultiFileInput'),
        scoreWorkspace: document.getElementById('scoreWorkspace'),
        scoreDisplayArea: document.getElementById('scoreDisplayArea'),
        pinnedPlayheadClip: document.getElementById('pinnedPlayheadClip'),
        pinnedPlayheadLine: document.getElementById('pinnedPlayheadLine'),
        scoreTitleChip: document.getElementById('scoreTitleChip'),
        scoreTitleText: document.getElementById('scoreTitleText'),

        // Transport
        startButton: document.getElementById('startButton'),
        prevBarButton: document.getElementById('prevBarButton'),
        playPauseButton: document.getElementById('playPauseButton'),
        stopButton: document.getElementById('stopButton'),
        nextBarButton: document.getElementById('nextBarButton'),
        audioLoadingSpinner: document.getElementById('audioLoadingSpinner'),

        // Loop, Repeats & Metronome
        loopToggleButton: document.getElementById('loopToggleButton'),
        loopRangeInputs: document.getElementById('loopRangeInputs'),
        loopStartInput: document.getElementById('loopStartInput'),
        loopEndInput: document.getElementById('loopEndInput'),
        loopPickScoreBtn: document.getElementById('loopPickScoreBtn'),
        melismaTrainerBtn: document.getElementById('melismaTrainerBtn'),
        saveSectionMarkBtn: document.getElementById('saveSectionMarkBtn'),
        savedSectionsRow: document.getElementById('savedSectionsRow'),
        savedSectionsList: document.getElementById('savedSectionsList'),
        shareSavedSectionsBtn: document.getElementById('shareSavedSectionsBtn'),
        clearAllSectionsBtn: document.getElementById('clearAllSectionsBtn'),
        scoreBookmarksBar: document.getElementById('scoreBookmarksBar'),
        scoreBookmarksLabelText: document.getElementById('scoreBookmarksLabelText'),
        scoreBookmarksList: document.getElementById('scoreBookmarksList'),
        loopPickBanner: document.getElementById('loopPickBanner'),
        loopPickBannerText: document.getElementById('loopPickBannerText'),
        loopPickCancelBtn: document.getElementById('loopPickCancelBtn'),
        activeLoopBanner: document.getElementById('activeLoopBanner'),
        activeLoopBannerText: document.getElementById('activeLoopBannerText'),
        activeLoopSaveBtn: document.getElementById('activeLoopSaveBtn'),
        activeLoopExitBtn: document.getElementById('activeLoopExitBtn'),
        loopTrackHighlight: document.getElementById('loopTrackHighlight'),
        repeatControlGroup: document.getElementById('repeatControlGroup'),
        repeatToggleButton: document.getElementById('repeatToggleButton'),
        repeatCountSelect: document.getElementById('repeatCountSelect'),
        metronomeToggleButton: document.getElementById('metronomeToggleButton'),
        autoSkipRestsToggleButton: document.getElementById('autoSkipRestsToggleButton'),

        // View, Zoom, Pitch, Fullscreen
        viewContinuousBtn: document.getElementById('viewContinuousBtn'),
        viewPageBtn: document.getElementById('viewPageBtn'),
        zoomOutBtn: document.getElementById('zoomOutBtn'),
        zoomResetBtn: document.getElementById('zoomResetBtn'),
        zoomInBtn: document.getElementById('zoomInBtn'),
        a440Button: document.getElementById('a440'),
        a415Button: document.getElementById('a415'),
        viewportFullscreenBtn: document.getElementById('viewportFullscreenBtn'),
        appFullscreenBtn: document.getElementById('appFullscreenBtn'),
        viewportFloatingHud: document.getElementById('viewportFloatingHud'),
        viewportFloatingPlayBtn: document.getElementById('viewportFloatingPlayBtn'),
        viewportFloatingFsBtn: document.getElementById('viewportFloatingFsBtn'),
        viewportFloatingFsLabel: document.getElementById('viewportFloatingFsLabel'),

        // Timeline / Bar Scrubber
        sliderWithTicks: document.getElementById('sliderWithTicks'),
        navigationSlider: document.getElementById('navigationSlider'),
        barTicksContainer: document.getElementById('barTicksContainer'),
        sliderHoverTooltip: document.getElementById('sliderHoverTooltip'),
        currentTimeDisplay: document.getElementById('currentTimeDisplay'),
        totalTimeDisplay: document.getElementById('totalTimeDisplay'),

        // Audio controls
        masterMuteBtn: document.getElementById('masterMuteBtn'),
        masterVolumeSlider: document.getElementById('masterVolume'),
        volumeValueOutput: document.getElementById('volumeValueOutput'),
        tempoDownBtn: document.getElementById('tempoDownBtn'),
        tempoSlider: document.getElementById('tempoSlider'),
        tempoUpBtn: document.getElementById('tempoUpBtn'),
        tempoRandomBtn: document.getElementById('tempoRandomBtn'),
        tempoResetBtn: document.getElementById('tempoResetBtn'),
        tempoValueOutput: document.getElementById('tempoValueOutput'),
        tempoBpmOutput: document.getElementById('tempoBpmOutput'),
        soundSelect: document.getElementById('soundSelect'),
        cursorTypeSelect: document.getElementById('cursorTypeSelect'),

        // Part Mixer
        partControlsContentWrapper: document.getElementById('partControlsContentWrapper'),
        partCountBadge: document.getElementById('partCountBadge'),
        resetMixerBtn: document.getElementById('resetMixerBtn'),
    };

    // Preserve initial welcome screen markup so clicking the PYP logo can reset cleanly to Home
    const initialWelcomeMarkup = dom.scoreDisplayArea ? dom.scoreDisplayArea.innerHTML : '';

    // ===========================================
    // APPLICATION STATE
    // ===========================================

    const state = {
        // Score & OSMD
        osmd: null,
        scoreLoaded: false,
        scoreTitle: '',
        scoreFileBaseName: '',
        userPlaylistEntries: [], // Locally uploaded folder/files persisted in IndexedDB
        isImportingFolder: false,
        folderImportCancelled: false,
        isBatchExportingMp3: false,
        batchMp3Cancelled: false,
        batchMp3PitchHz: CONFIG.DEFAULT_PITCH_HZ,
        continuousScrollMode: true,
        zoom: 1.0,
        rawXmlPartMeta: {}, // { [partId]: { partName, partAbbrev, instrumentName, instrumentSound, midiProgram } }

        // Musical timeline (in Tone.Transport ticks: 1 whole note = 4 * PPQ)
        ticksPerWhole: 768,
        totalMusicalTicks: 0,
        currentTicks: 0,
        smoothTicks: 0,
        playbackStartTicks: 0,
        scoreEndX: 0,
        continuousPadX: 0,
        cameraScrollX: 0,
        isCameraGliding: false,
        highlightedStaffBands: [],
        centeredStaffBands: [],
        highlightedRestRuns: [],
        audioReadyPromise: null,
        mobileStereoRefs: {},
        mobileActiveVoices: [],
        auditionRestoreTimer: null,
        auditionReleaseTimers: [],
        activeAuditionSources: [],
        auditionSequenceId: 0,
        activeAuditionPartId: null,
        baseScoreBpm: CONFIG.DEFAULT_BPM,
        activeBarBaseBpm: CONFIG.DEFAULT_BPM,
        tempoPercent: CONFIG.DEFAULT_TEMPO_PERCENT,

        // Extracted score structures
        notes: [],          // { ticks, durationWhole, midi, partId, velocity, stepIdx }
        allScoreNotes: [],  // Full note list preserved even when individual staves are visually hidden
        cursorSteps: [],    // { stepIdx, ticks, realValue, sourceRealValue, measureIndex, playBarIndex, x, y, height, svgNotes }
        sourceBarData: [],  // Linear written measures (1-to-1 with SourceMeasures): { barNumber, measureIndex, startTicks, endTicks, durationRealValue, numerator, denominator, bpm }
        barData: [],        // Playback timeline bars (equals sourceBarData when repeats OFF; unrolled passes when repeats ON)
        tempoEvents: [],    // Authoritative chronological tempo map [{ ticks, bpm }] across playback timeline (incl. mid-bar changes)
        rawXmlTempoEvents: [], // Raw XML <sound tempo> events [{ measureIndex, offsetWhole, bpm }]
        metronomeBeats: [], // { ticks, isDownbeat }
        currentStepIndex: 0,

        // Score Repeats (only shown in UI when scoreHasRepeats is true; OFF by default)
        scoreHasRepeats: false,
        repeatsEnabled: false,
        repeatPlayCount: 2,

        // Playback state
        isPlaying: false,
        isLoadingAudio: false,
        wakeLockSentinel: null,
        rafId: null,
        lastFrameTime: 0,
        pageScrollTargetY: null,
        lastContinuousSystemY: null,
        isSliderDragging: false,
        wasPlayingBeforeDrag: false,
        isUserPanningScore: false,

        // Mobile UI state (slide-up panels, Full Screen banner, auto-fade HUD, focused My Part view)
        mobileFsBannerDismissed: false,
        mobileShowAllParts: false,
        mobileActiveSheet: null,
        mobileQuickNavOpen: false,
        mobileQuickNavTab: 'files',
        mobileHudDimTimer: null,
        mobileOtherPartsVolume: CONFIG.HIGHLIGHT_OTHER_VOLUME,

        // Loop & Metronome
        loopEnabled: false,
        loopStartBar: 1,
        loopEndBar: 4,
        loopCustomStartTicks: null, // Exact note-A onset tick when selected on the score
        loopCustomEndTicks: null,   // Exact note-B end tick (onset + duration) when selected on the score
        loopPickMode: null,         // null | 'awaiting-start' | 'awaiting-end'
        loopPickSource: null,       // null | 'shift' | 'touch' | 'button'
        loopPickAnchor: null,       // { barNumber, startTicks, endTicks, svgEl }
        loopPickAnchorBar: null,    // 1-based bar number for point A while awaiting point B
        loopAnchorSvgA: null,
        loopAnchorSvgB: null,
        melismaTrainerEnabled: false,
        melismaMainTempoPercent: CONFIG.DEFAULT_TEMPO_PERCENT,
        savedSections: [], // Array of { id, startBar, endBar, startTicks, endTicks, isNotePrecise, label } for current score
        scoreBookmarks: [], // Array of { name, measureIndex, measureNumber, kind } parsed from MusicXML <bookmark> or <rehearsal>
        activeBookmarkIndex: -1,
        metronomeEnabled: false,
        autoSkipRestsEnabled: false,
        lastAutoSkipTime: 0,

        // Audio Engine & Multi-Instrument Sample Cache
        audioInitialized: false,
        instrumentBuffers: {},      // { [patchId]: Tone.ToneAudioBuffers }
        instrumentLoadPromises: {}, // { [patchId]: Promise<Tone.ToneAudioBuffers | null> }
        instrumentFailed: {},       // { [patchId]: boolean }
        soundPreset: 'auto',        // 'auto', 'piano', 'harpsichord', 'wave', or 'custom'
        concertPitchHz: CONFIG.DEFAULT_PITCH_HZ,
        masterVolume: 80,
        masterMuted: false,
        masterGain: null,
        masterLimiter: null,
        metronomeSynth: null,
        metronomeGain: null,
        playbackPart: null,
        tempoPart: null,
        metronomePart: null,
        btKeepAliveSource: null,
        btKeepAliveGain: null,
        btKeepAliveBuffer: null,
        btKeepAliveStopTimer: null,

        // Per-part mixer:
        // { [partId]: { id, name, volume, muted, soloed, patchId, detectedPatchId, isVocal, roleTag, isLoadingPatch, gainNode, filterNode, instrument } }
        parts: {},

        // Active SVG highlights so we can clear cleanly on pause/seek/stop
        highlightedElements: new Set(),
    };

    // ===========================================
    // SCORE INSTRUMENT & VOCAL AUTO-DETECTION
    // ===========================================

    /**
     * Parses <score-part> metadata from uncompressed MusicXML string if available.
     */
    async function resolveRawXmlTextFromContent(content) {
        if (typeof content !== 'string') return '';
        if (content.trim().startsWith('<')) return content;
        if (content.startsWith('PK') && window.opensheetmusicdisplay?.MXLHelper?.MXLtoXMLstring) {
            try {
                const xml = await window.opensheetmusicdisplay.MXLHelper.MXLtoXMLstring(content);
                return (typeof xml === 'string' && xml.trim().startsWith('<')) ? xml : '';
            } catch (_) {
                return '';
            }
        }
        return '';
    }

    /**
     * Extracts ALL <sound tempo="..."/> events from MusicXML (both bar-start and mid-measure,
     * including tempo changes placed right after rests or final bars without a <metronome> tag
     * that OSMD's m.TempoInBPM can miss).
     */
    function parseRawXmlTempoEvents(xmlContent) {
        if (typeof xmlContent !== 'string' || !xmlContent.trim().startsWith('<')) return [];
        try {
            const parser = new DOMParser();
            const doc = parser.parseFromString(xmlContent, 'application/xml');
            if (doc.querySelector('parsererror')) return [];

            const events = [];
            const seenKeys = new Set();
            const recordTempo = (measureIndex, offsetWhole, rawVal) => {
                const bpm = parseFloat(rawVal);
                if (!Number.isFinite(bpm) || bpm < 10 || bpm > 480) return;
                const cleanOffset = Math.max(0, Math.round(offsetWhole * 1920) / 1920);
                const key = `${measureIndex}|${cleanOffset}`;
                if (seenKeys.has(key)) return;
                seenKeys.add(key);
                events.push({ measureIndex, offsetWhole: cleanOffset, bpm });
            };

            const parts = Array.from(doc.querySelectorAll('score-partwise > part'));
            for (const part of parts) {
                let divisions = 1;
                const measures = Array.from(part.children).filter((el) => (el.localName || el.tagName || '').toLowerCase() === 'measure');
                for (let mIdx = 0; mIdx < measures.length; mIdx++) {
                    const measureEl = measures[mIdx];
                    let cursorDiv = 0;
                    for (const child of Array.from(measureEl.children)) {
                        const tag = (child.localName || child.tagName || '').toLowerCase();
                        if (tag === 'attributes') {
                            const divText = child.querySelector('divisions')?.textContent?.trim();
                            const parsedDiv = divText ? parseFloat(divText) : NaN;
                            if (Number.isFinite(parsedDiv) && parsedDiv > 0) divisions = parsedDiv;
                        } else if (tag === 'sound') {
                            const tAttr = child.getAttribute('tempo');
                            if (tAttr) recordTempo(mIdx, cursorDiv / (4 * divisions), tAttr);
                        } else if (tag === 'direction') {
                            const soundEl = child.querySelector('sound[tempo]');
                            if (soundEl) {
                                const tAttr = soundEl.getAttribute('tempo');
                                const offsetText = child.querySelector('offset')?.textContent?.trim();
                                const offsetDiv = offsetText ? (parseFloat(offsetText) || 0) : 0;
                                recordTempo(mIdx, Math.max(0, cursorDiv + offsetDiv) / (4 * divisions), tAttr);
                            }
                        } else if (tag === 'note') {
                            if (child.querySelector('grace') || child.querySelector('chord')) continue;
                            const durText = child.querySelector('duration')?.textContent?.trim();
                            const dur = durText ? parseFloat(durText) : 0;
                            if (Number.isFinite(dur) && dur > 0) cursorDiv += dur;
                        } else if (tag === 'forward') {
                            const durText = child.querySelector('duration')?.textContent?.trim();
                            const dur = durText ? parseFloat(durText) : 0;
                            if (Number.isFinite(dur) && dur > 0) cursorDiv += dur;
                        } else if (tag === 'backup') {
                            const durText = child.querySelector('duration')?.textContent?.trim();
                            const dur = durText ? parseFloat(durText) : 0;
                            if (Number.isFinite(dur) && dur > 0) cursorDiv = Math.max(0, cursorDiv - dur);
                        }
                    }
                }
            }

            events.sort((a, b) => (a.measureIndex - b.measureIndex) || (a.offsetWhole - b.offsetWhole));
            return events;
        } catch (e) {
            console.warn('[PYP] Could not parse XML tempo events:', e);
            return [];
        }
    }

    /**
     * Extracts structural navigation bookmarks from a MusicXML document.
     * Supports:
     *  1. Standard MusicXML <bookmark name="..." id="..."/> elements (inside <measure>, before <measure>, or at score level).
     *  2. Fallback to <direction><direction-type><rehearsal>...</rehearsal></direction-type></direction> section marks when no <bookmark> tags are present.
     * Also transparently unzips compressed .mxl content when MXLHelper is available.
     */
    async function extractScoreBookmarksFromContent(content) {
        const xmlText = await resolveRawXmlTextFromContent(content);
        if (!xmlText) return [];

        try {
            const parser = new DOMParser();
            const doc = parser.parseFromString(xmlText, 'application/xml');
            if (doc.querySelector('parsererror')) return [];

            const bookmarkResults = [];
            const rehearsalResults = [];
            const seenBookmarkKeys = new Set();
            const seenRehearsalKeys = new Set();

            const addEntry = (list, seenSet, rawName, measureIndex, measureNumber, kind) => {
                const name = String(rawName || '').replace(/\s+/g, ' ').trim();
                if (!name || measureIndex < 0) return;
                const dedupKey = `${measureIndex}|${name.toLowerCase()}`;
                if (seenSet.has(dedupKey)) return;
                seenSet.add(dedupKey);
                list.push({
                    name,
                    measureIndex,
                    measureNumber: measureNumber || String(measureIndex + 1),
                    kind,
                });
            };

            const getBookmarkLabel = (el) => {
                const byName = el.getAttribute('name')?.trim();
                if (byName) return byName;
                const byText = el.textContent?.trim();
                if (byText) return byText;
                const byId = el.getAttribute('id')?.trim();
                return byId || '';
            };

            const parts = Array.from(doc.querySelectorAll('score-partwise > part'));
            if (parts.length > 0) {
                for (const part of parts) {
                    const measures = [];
                    const pendingBeforeMeasure = [];
                    for (const child of Array.from(part.children)) {
                        const tag = (child.localName || child.tagName || '').toLowerCase();
                        if (tag === 'bookmark') {
                            pendingBeforeMeasure.push(child);
                        } else if (tag === 'measure') {
                            const mIdx = measures.length;
                            const mNum = child.getAttribute('number')?.trim() || String(mIdx + 1);
                            measures.push(child);

                            // Any <bookmark> directly preceding this <measure> belongs to it
                            while (pendingBeforeMeasure.length > 0) {
                                const bm = pendingBeforeMeasure.shift();
                                addEntry(bookmarkResults, seenBookmarkKeys, getBookmarkLabel(bm), mIdx, mNum, 'bookmark');
                            }

                            // <bookmark> elements inside this <measure>
                            const innerBookmarks = child.querySelectorAll('bookmark');
                            innerBookmarks.forEach((bm) => {
                                addEntry(bookmarkResults, seenBookmarkKeys, getBookmarkLabel(bm), mIdx, mNum, 'bookmark');
                            });

                            // <rehearsal> marks inside this <measure> (fallback if score has no <bookmark> tags)
                            const rehearsals = child.querySelectorAll('direction > direction-type > rehearsal');
                            rehearsals.forEach((reh) => {
                                addEntry(rehearsalResults, seenRehearsalKeys, reh.textContent, mIdx, mNum, 'rehearsal');
                            });
                        }
                    }
                    // If any trailing <bookmark> appeared after the last measure, attach to last measure
                    if (pendingBeforeMeasure.length > 0 && measures.length > 0) {
                        const lastIdx = measures.length - 1;
                        const lastNum = measures[lastIdx].getAttribute('number')?.trim() || String(lastIdx + 1);
                        while (pendingBeforeMeasure.length > 0) {
                            const bm = pendingBeforeMeasure.shift();
                            addEntry(bookmarkResults, seenBookmarkKeys, getBookmarkLabel(bm), lastIdx, lastNum, 'bookmark');
                        }
                    }
                }
            } else {
                // Rare <score-timewise> format: <measure> elements are top-level
                const measures = Array.from(doc.querySelectorAll('score-timewise > measure'));
                measures.forEach((measureEl, mIdx) => {
                    const mNum = measureEl.getAttribute('number')?.trim() || String(mIdx + 1);
                    measureEl.querySelectorAll('bookmark').forEach((bm) => {
                        addEntry(bookmarkResults, seenBookmarkKeys, getBookmarkLabel(bm), mIdx, mNum, 'bookmark');
                    });
                    measureEl.querySelectorAll('direction > direction-type > rehearsal').forEach((reh) => {
                        addEntry(rehearsalResults, seenRehearsalKeys, reh.textContent, mIdx, mNum, 'rehearsal');
                    });
                });
            }

            // Also check top-level <score-partwise > bookmark> with element/position attributes
            const topBookmarks = Array.from(doc.querySelectorAll('score-partwise > bookmark, score-timewise > bookmark'));
            topBookmarks.forEach((bm) => {
                const posAttr = bm.getAttribute('position');
                const posNum = posAttr ? parseInt(posAttr, 10) : 1;
                const mIdx = Number.isFinite(posNum) && posNum > 0 ? posNum - 1 : 0;
                addEntry(bookmarkResults, seenBookmarkKeys, getBookmarkLabel(bm), mIdx, String(mIdx + 1), 'bookmark');
            });

            const chosen = bookmarkResults.length > 0 ? bookmarkResults : rehearsalResults;
            chosen.sort((a, b) => a.measureIndex - b.measureIndex);
            return chosen;
        } catch (e) {
            console.warn('[PYP] Could not parse score bookmarks:', e);
            return [];
        }
    }

    function jumpToScoreBookmark(bookmark) {
        if (!bookmark || !state.scoreLoaded || !state.barData.length) return;
        let targetPlayIdx = state.barData.findIndex((b) => b.measureIndex === bookmark.measureIndex);
        if (targetPlayIdx < 0) {
            targetPlayIdx = Math.max(0, Math.min(state.barData.length - 1, bookmark.measureIndex));
        }

        // If an A-B loop is active and the target bookmark lies outside it, exit the loop cleanly
        if (state.loopEnabled) {
            const targetBar = state.barData[targetPlayIdx];
            const { startTicks, endTicks } = getActiveLoopTickBounds();
            if (targetBar && (targetBar.startTicks < startTicks - 1 || targetBar.startTicks >= endTicks)) {
                setLoopEnabled(false, { silent: true });
            }
        }

        jumpToBar(targetPlayIdx);
        updateActiveScoreBookmarkHighlight(state.currentTicks);
    }

    function renderScoreBookmarksUI() {
        const bar = dom.scoreBookmarksBar;
        const list = dom.scoreBookmarksList;
        const labelText = dom.scoreBookmarksLabelText;
        if (!bar || !list) return;

        const bookmarks = Array.isArray(state.scoreBookmarks) ? state.scoreBookmarks : [];
        if (!state.scoreLoaded || bookmarks.length === 0) {
            bar.hidden = true;
            list.innerHTML = '';
            state.activeBookmarkIndex = -1;
            return;
        }

        const isRehearsalOnly = bookmarks.every((b) => b.kind === 'rehearsal');
        if (labelText) {
            labelText.textContent = isRehearsalOnly ? 'Sections' : 'Bookmarks';
        }

        list.innerHTML = '';
        const frag = document.createDocumentFragment();
        bookmarks.forEach((bm, idx) => {
            const btn = document.createElement('button');
            btn.type = 'button';
            btn.className = 'score-bookmark-btn';
            btn.dataset.bookmarkIdx = String(idx);
            btn.setAttribute('role', 'listitem');
            const barMatch = state.barData.find((b) => b.measureIndex === bm.measureIndex);
            const displayBarNum = barMatch ? barMatch.barNumber : bm.measureNumber;
            btn.title = `Jump to "${bm.name}" (Bar ${displayBarNum})`;

            const nameSpan = document.createElement('span');
            nameSpan.textContent = bm.name;
            btn.appendChild(nameSpan);

            const numSpan = document.createElement('span');
            numSpan.className = 'score-bookmark-bar-num';
            numSpan.textContent = `m.${displayBarNum}`;
            btn.appendChild(numSpan);

            btn.addEventListener('click', () => {
                jumpToScoreBookmark(bm);
            });
            frag.appendChild(btn);
        });
        list.appendChild(frag);
        bar.hidden = false;
        state.activeBookmarkIndex = -1;
        updateActiveScoreBookmarkHighlight(state.currentTicks);
        syncMobileUI();
    }

    function updateActiveScoreBookmarkHighlight(ticks) {
        if (!state.scoreBookmarks || state.scoreBookmarks.length === 0 || !dom.scoreBookmarksList) return;
        const barObj = getBarObjAtTicks(ticks);
        const currMeasureIdx = barObj ? barObj.measureIndex : 0;

        let activeIdx = -1;
        for (let i = 0; i < state.scoreBookmarks.length; i++) {
            if (state.scoreBookmarks[i].measureIndex <= currMeasureIdx) {
                activeIdx = i;
            } else {
                break;
            }
        }
        if (activeIdx === state.activeBookmarkIndex) return;
        state.activeBookmarkIndex = activeIdx;

        const buttons = dom.scoreBookmarksList.querySelectorAll('.score-bookmark-btn');
        buttons.forEach((btn, idx) => {
            const isAct = idx === activeIdx;
            btn.classList.toggle('active', isAct);
            if (isAct) btn.setAttribute('aria-current', 'true');
            else btn.removeAttribute('aria-current');
        });
        const mobBmChips = document.querySelectorAll('#mobBookmarksGrid .mob-bookmark-chip');
        mobBmChips.forEach((chip, idx) => {
            chip.classList.toggle('active', idx === activeIdx);
        });
        syncMobileQuickNavPills();
        if (state.mobileQuickNavOpen && state.mobileQuickNavTab === 'sections') {
            renderMobileQuickNavPopover();
        }
    }

    function parseRawXmlPartMetadata(xmlContent) {
        const metaMap = {};
        if (typeof xmlContent !== 'string' || !xmlContent.trim().startsWith('<')) {
            return metaMap;
        }
        try {
            const parser = new DOMParser();
            const doc = parser.parseFromString(xmlContent, 'application/xml');
            const scoreParts = doc.querySelectorAll('score-part');
            scoreParts.forEach((sp) => {
                const id = sp.getAttribute('id');
                if (!id) return;
                const partName = sp.querySelector('part-name')?.textContent?.trim() || '';
                const partAbbrev = sp.querySelector('part-abbreviation')?.textContent?.trim() || '';
                const instrumentName = sp.querySelector('score-instrument > instrument-name')?.textContent?.trim() || '';
                const instrumentSound = sp.querySelector('score-instrument > instrument-sound')?.textContent?.trim()?.toLowerCase() || '';
                const midiProgText = sp.querySelector('midi-instrument > midi-program')?.textContent?.trim();
                const midiProgram = midiProgText ? parseInt(midiProgText, 10) : null;

                metaMap[id] = {
                    partName,
                    partAbbrev,
                    instrumentName,
                    instrumentSound,
                    midiProgram,
                };
            });
        } catch (e) {
            console.warn('[PYP] Could not parse raw XML score-part headers:', e);
        }
        return metaMap;
    }

    /**
     * Determines whether a part is a vocal part and sets its default instrument patch ('piano' or 'harpsichord').
     */
    function detectPartInstrument(partInfo, allPartInfos = []) {
        const rawText = [
            partInfo.name || '',
            partInfo.xmlMeta?.partName || '',
            partInfo.xmlMeta?.instrumentName || '',
            partInfo.subInstrumentName || '',
        ].join(' ').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();

        const abbrev = (partInfo.xmlMeta?.partAbbrev || partInfo.name || '').toLowerCase().trim();
        const soundId = (partInfo.xmlMeta?.instrumentSound || '').toLowerCase().trim();
        const hasLyrics = Boolean(partInfo.hasLyrics);

        let gmProg1 = null;
        if (typeof partInfo.xmlMeta?.midiProgram === 'number' && !Number.isNaN(partInfo.xmlMeta.midiProgram)) {
            gmProg1 = partInfo.xmlMeta.midiProgram;
        } else if (typeof partInfo.midiInstrumentId === 'number' && !Number.isNaN(partInfo.midiInstrumentId)) {
            gmProg1 = partInfo.midiInstrumentId <= 127 ? partInfo.midiInstrumentId + 1 : partInfo.midiInstrumentId;
        }

        const scoreHasExplicitVocalSibling = allPartInfos.some((p) => {
            const t = `${p.name || ''} ${p.xmlMeta?.partName || ''} ${p.xmlMeta?.instrumentSound || ''}`.toLowerCase();
            return /\b(sopran|soprano|sopraan|mezzo|contralto|countertenor|tenor|tenore|bariton|baritone|choir|chorus|koor|coro|chor|voce|vocal|voice|singstimme|zang|canto|cantus)\b/.test(t) ||
                Boolean(p.hasLyrics);
        });

        const hasInstrumentalNoun = /\b(sax|saxophone|saxofoon|trombone|posaune|flute|flauto|flöte|fluit|recorder|blockflöte|blokfluit|oboe|hobo|hautbois|clarinet|clarinetto|klarinette|klarinet|bassoon|fagotto|fagott|fagot|horn|corno|hoorn|trumpet|tromba|trompete|trompet|tuba|violin|violino|violine|viool|viola|bratsche|altviool|cello|violoncello|contrabass|kontrabass|contrebasse|contrabas|double\s*bass|string\s*bass|violone|continuo|cembalo|harpsichord|klavecimbel|clavecin|organ|organo|orgel|orgue|harmonium|piano|pianoforte|klavier|harp|arpa|harfe|guitar|chitarra|gitarre|gitaar|timpani|pauken|xylophone|marimba|glockenspiel|drum|percussion)\b/.test(rawText);

        // 1. Vocal detection
        if (soundId.startsWith('voice.') || soundId.includes('vocal') || soundId.includes('choir')) {
            return { patchId: 'piano', isVocal: true, roleTag: 'Vocal' };
        }

        const hasExplicitVocalWord = /\b(soprano|sopraan|sopran|mezzo[-\s]*soprano|mezzo|contralto|countertenor|contratenor|tenor|tenore|baritone|bariton|baritono|baryton|basse|dessus|discantus|diskant|treble|voice|voices|vocal|voce|voci|stimme|singstimme|zang|canto|cantus|altus|bassus|quintus|sextus|choir|chorus|koor|chor|coro|choeur|soli|soloist|singer|satb|ssa|ssaa|ttbb|sab)\b/.test(rawText);
        if (hasExplicitVocalWord && !hasInstrumentalNoun) {
            return { patchId: 'piano', isVocal: true, roleTag: 'Vocal' };
        }

        if (/^(s|a|t|b|sop|alt|ten|bas|sopr)\.?(\s*[1234i]+)?$/i.test(partInfo.name.trim()) && !hasInstrumentalNoun) {
            return { patchId: 'piano', isVocal: true, roleTag: 'Vocal' };
        }

        const isBareAltoOrBass = /\b(alto|alt|bass|bas|basso)\b/.test(rawText) && !hasInstrumentalNoun;
        if (isBareAltoOrBass) {
            const isGmViola = gmProg1 === 42 && !hasLyrics && !scoreHasExplicitVocalSibling;
            const isGmContrabass = (gmProg1 === 43 || gmProg1 === 44) && !hasLyrics && !scoreHasExplicitVocalSibling;
            if (!isGmViola && !isGmContrabass) {
                return { patchId: 'piano', isVocal: true, roleTag: 'Vocal' };
            }
        }

        if (hasLyrics && !hasInstrumentalNoun) {
            return { patchId: 'piano', isVocal: true, roleTag: 'Vocal' };
        }

        // 2. Harpsichord / Cembalo / Continuo detection
        const isExplicitHarpsichord =
            soundId.includes('harpsichord') ||
            soundId.includes('clavichord') ||
            gmProg1 === 7 ||
            /\b(harpsichord|cembalo|clavicembalo|clavecin|klavecimbel|clavichord|virginal|spinet)\b/i.test(rawText) ||
            /^(hch|cemb)\.?$/i.test(abbrev);

        const isBareContinuo =
            (/\b(continuo|basso\s*continuo|generalbass)\b/i.test(rawText) || /^b\.?c\.?$/i.test(abbrev)) &&
            !/\b(organ|organo|orgel|orgue|piano|pianoforte|klavier)\b/i.test(rawText);

        if (isExplicitHarpsichord || isBareContinuo) {
            return { patchId: 'harpsichord', isVocal: false, roleTag: 'Harpsichord' };
        }

        // Default to Grand Piano
        return { patchId: 'piano', isVocal: false, roleTag: 'Piano' };
    }

    /**
     * Checks whether a score part is a Harpsichord, Piano, or Continuo keyboard accompaniment part
     * that should have its staff hidden by default when a multi-part score is loaded.
     */
    function isHarpsichordOrPianoPart(partInfo, allPartInfos = []) {
        const detected = detectPartInstrument(partInfo, allPartInfos);
        if (detected.isVocal) return false;

        const rawText = [
            partInfo.name || '',
            partInfo.xmlMeta?.partName || '',
            partInfo.xmlMeta?.instrumentName || '',
            partInfo.subInstrumentName || '',
        ].join(' ').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();

        const abbrev = (partInfo.xmlMeta?.partAbbrev || partInfo.name || '').toLowerCase().trim();
        const soundId = (partInfo.xmlMeta?.instrumentSound || '').toLowerCase().trim();

        if (
            soundId.includes('harpsichord') ||
            soundId.includes('clavichord') ||
            soundId.includes('piano') ||
            soundId.startsWith('keyboard.')
        ) {
            return true;
        }

        if (/\b(harpsichord|cembalo|clavicembalo|clavecin|klavecimbel|clavichord|virginal|spinet|continuo|basso\s*continuo|generalbass|piano|pianoforte|klavier|fortepiano)\b/i.test(rawText)) {
            return true;
        }

        if (/^(hch|cemb|b\.?c\.?|pno|pf)\.?$/i.test(abbrev)) {
            return true;
        }

        return false;
    }

    /**
     * Auto-hides Harpsichord / Piano / Continuo staves on initial score load
     * (as long as at least one non-keyboard part remains visible in the score).
     */
    function applyAutoHideKeyboardPartsOnLoad(osmd) {
        if (!osmd || !osmd.sheet || !Array.isArray(osmd.sheet.Instruments)) return;
        const instruments = osmd.sheet.Instruments;

        const infos = instruments.map((inst, idx) => {
            const partId = inst.IdString || `part_${inst.Id ?? idx}`;
            const xmlMeta = state.rawXmlPartMeta[partId] || null;
            const partName = (inst.Name || inst.NameLabel?.text || xmlMeta?.partName || `Part ${idx + 1}`).trim();
            const subInst = inst.SubInstruments && inst.SubInstruments[0];
            let hasLyrics = false;
            try {
                if (Array.isArray(inst.Voices)) {
                    for (const v of inst.Voices) {
                        if (Array.isArray(v.VoiceEntries)) {
                            for (const ve of v.VoiceEntries) {
                                if (ve.LyricsEntries && (ve.LyricsEntries.length > 0 || ve.LyricsEntries.size > 0)) {
                                    hasLyrics = true;
                                    break;
                                }
                            }
                        }
                        if (hasLyrics) break;
                    }
                }
            } catch (_) { /* ignore */ }

            return {
                inst,
                partId,
                name: partName,
                xmlMeta,
                subInstrumentName: subInst?.name || '',
                midiInstrumentId: inst.MidiInstrumentId ?? subInst?.midiInstrumentID,
                hasLyrics,
            };
        });

        const flags = infos.map((info) => isHarpsichordOrPianoPart(info, infos));
        const hasVisibleNonKeyboardPart = flags.some((isKb) => !isKb);

        infos.forEach((info, idx) => {
            const shouldHide = hasVisibleNonKeyboardPart && flags[idx];
            info.inst._autoHiddenOnLoad = shouldHide;
            info.inst.Visible = !shouldHide;
        });
    }

    function getEffectiveOsmdZoom() {
        const isMobile = window.innerWidth <= 768;
        const isFirefoxMobile = isMobile && /Firefox/i.test(navigator.userAgent || '');
        const baseZoom = isFirefoxMobile ? 0.60 : CONFIG.BASE_OSMD_ZOOM;
        return state.zoom * baseZoom;
    }

    // ===========================================
    // UTILITY HELPERS
    // ===========================================

    function toast(message, type = 'info') {
        if (window.PYP_UX && typeof window.PYP_UX.showToast === 'function') {
            window.PYP_UX.showToast(message, type);
        }
    }

    function getTicksPerWhole() {
        const ppq = (typeof Tone !== 'undefined' && getToneTransport() && getToneTransport().PPQ) ? getToneTransport().PPQ : 192;
        return 4 * ppq;
    }

    function realValueToTicks(rv) {
        return Math.max(0, Math.round(rv * state.ticksPerWhole));
    }

    function getEffectiveBpm() {
        return Math.max(10, state.activeBarBaseBpm * (state.tempoPercent / 100));
    }

    function getBaseBpmAtTicks(ticks) {
        const events = state.tempoEvents;
        if (Array.isArray(events) && events.length > 0) {
            let lo = 0;
            let hi = events.length - 1;
            let res = events[0].bpm;
            while (lo <= hi) {
                const mid = (lo + hi) >> 1;
                if (events[mid].ticks <= ticks + 1) {
                    res = events[mid].bpm;
                    lo = mid + 1;
                } else {
                    hi = mid - 1;
                }
            }
            return res || state.baseScoreBpm || CONFIG.DEFAULT_BPM;
        }
        const bar = getBarObjAtTicks(ticks);
        return (bar && bar.bpm > 0) ? bar.bpm : (state.baseScoreBpm || CONFIG.DEFAULT_BPM);
    }

    /**
     * Computes a note's exact real-time duration in seconds by integrating across
     * state.tempoEvents from startTicks to startTicks + durationTicks.
     * Eliminates cut-off notes at section/rest tempo transitions caused by Tone.Transport's
     * lookAhead reading the previous bar's BPM before requestAnimationFrame updates it,
     * and handles notes tied across tempo changes accurately.
     */
    function computeNoteDurationSeconds(startTicks, durationWhole, tempoScale = (state.tempoPercent / 100)) {
        const scale = Math.max(0.1, tempoScale || 1);
        const tpWhole = Math.max(1, state.ticksPerWhole || 768);
        const totalDurTicks = Math.max(0, durationWhole * tpWhole);
        if (totalDurTicks <= 0) return 0.05;

        const events = state.tempoEvents;
        if (!Array.isArray(events) || events.length === 0) {
            const bpm = Math.max(10, getBaseBpmAtTicks(startTicks) * scale);
            return (durationWhole * (60 / bpm) * 4);
        }

        const endTicks = startTicks + totalDurTicks;
        let lo = 0;
        let hi = events.length - 1;
        let segIdx = 0;
        while (lo <= hi) {
            const mid = (lo + hi) >> 1;
            if (events[mid].ticks <= startTicks + 1) {
                segIdx = mid;
                lo = mid + 1;
            } else {
                hi = mid - 1;
            }
        }

        let sec = 0;
        let cursor = startTicks;
        while (cursor < endTicks) {
            const segBpm = Math.max(10, (events[segIdx]?.bpm || state.baseScoreBpm || CONFIG.DEFAULT_BPM) * scale);
            const nextEvTicks = (segIdx + 1 < events.length) ? events[segIdx + 1].ticks : Infinity;
            const segEnd = Math.min(endTicks, nextEvTicks);
            const spanTicks = Math.max(0, segEnd - cursor);
            sec += (spanTicks / tpWhole) * ((60 / segBpm) * 4);
            cursor = segEnd;
            if (segIdx + 1 < events.length && cursor >= nextEvTicks) {
                segIdx++;
            } else {
                break;
            }
        }
        return sec;
    }

    function getBarObjAtTicks(ticks) {
        const bars = state.barData;
        if (!bars.length) return null;
        // Binary search for bar containing ticks
        let lo = 0;
        let hi = bars.length - 1;
        let result = bars[0];
        while (lo <= hi) {
            const mid = (lo + hi) >> 1;
            if (bars[mid].startTicks <= ticks) {
                result = bars[mid];
                lo = mid + 1;
            } else {
                hi = mid - 1;
            }
        }
        return result;
    }

    function getBarNumberAtTicks(ticks) {
        const bar = getBarObjAtTicks(ticks);
        return bar ? bar.barNumber : 1;
    }

    function getWrittenBarCount() {
        if (Array.isArray(state.sourceBarData) && state.sourceBarData.length > 0) {
            return state.sourceBarData.length;
        }
        return state.barData.length;
    }

    function formatBarReadout(ticks) {
        const bar = getBarObjAtTicks(ticks);
        if (!bar) return 'Bar 1';
        if (state.repeatsEnabled && bar.totalPasses > 1 && bar.passNumber >= 1) {
            return `Bar ${bar.barNumber} (${bar.passNumber}/${bar.totalPasses})`;
        }
        return `Bar ${bar.barNumber}`;
    }

    function findPlayBarIndexByNumber(barNumber, minIndex = 0) {
        const bars = state.barData;
        if (!bars.length) return -1;
        const start = Math.max(0, minIndex);
        for (let i = start; i < bars.length; i++) {
            if (bars[i].barNumber === barNumber) return i;
        }
        // Fallback: search from 0 if not found after minIndex
        for (let i = 0; i < bars.length; i++) {
            if (bars[i].barNumber === barNumber) return i;
        }
        return Math.max(0, Math.min(bars.length - 1, barNumber - 1));
    }

    function getStepIndexAtTicks(ticks) {
        const steps = state.cursorSteps;
        if (!steps.length) return 0;
        let lo = 0;
        let hi = steps.length - 1;
        let ans = 0;
        while (lo <= hi) {
            const mid = (lo + hi) >> 1;
            if (steps[mid].ticks <= ticks + 2) {
                ans = mid;
                lo = mid + 1;
            } else {
                hi = mid - 1;
            }
        }
        return ans;
    }

    // Exact (zero-tolerance) step lookup for continuous panning interpolation.
    // Using the +2 tick discrete tolerance here caused a forward snap + 1-frame stall right before every note!
    function getExactStepIndexAtTicks(ticks) {
        const steps = state.cursorSteps;
        if (!steps.length) return 0;
        let lo = 0;
        let hi = steps.length - 1;
        let ans = 0;
        while (lo <= hi) {
            const mid = (lo + hi) >> 1;
            if (steps[mid].ticks <= ticks + 1e-6) {
                ans = mid;
                lo = mid + 1;
            } else {
                hi = mid - 1;
            }
        }
        return ans;
    }

    function getLoopBoundsTicks() {
        if (
            typeof state.loopCustomStartTicks === 'number' &&
            typeof state.loopCustomEndTicks === 'number' &&
            state.loopCustomEndTicks > state.loopCustomStartTicks
        ) {
            return {
                startTicks: Math.max(0, state.loopCustomStartTicks),
                endTicks: Math.min(state.totalMusicalTicks, state.loopCustomEndTicks),
            };
        }
        if (!state.barData.length) return { startTicks: 0, endTicks: state.totalMusicalTicks };
        const startIdx = findPlayBarIndexByNumber(state.loopStartBar, 0);
        const rawEndIdx = findPlayBarIndexByNumber(state.loopEndBar, Math.max(0, startIdx));
        const safeStart = Math.max(0, Math.min(state.barData.length - 1, startIdx));
        const safeEnd = Math.max(safeStart, Math.min(state.barData.length - 1, rawEndIdx));
        return {
            startTicks: state.barData[safeStart].startTicks,
            endTicks: state.barData[safeEnd].endTicks,
        };
    }

    /**
     * Extract accurate concert-pitch MIDI number from an OSMD Note.
     */
    function extractMidiNote(note) {
        if (!note || note.isRest() || !note.Pitch) return null;

        const pitchHalfTone = typeof note.Pitch.getHalfTone === 'function'
            ? note.Pitch.getHalfTone()
            : note.Pitch.halfTone;

        let midi;
        if (typeof note.halfTone === 'number' && !Number.isNaN(note.halfTone)) {
            const transpose = note.ParentVoiceEntry?.ParentVoice?.Parent?.MidiInstrumentId !== undefined
                ? (note.ParentVoiceEntry?.ParentVoice?.Parent?.SubInstruments?.[0]?.Transpose || 0)
                : 0;
            if (Math.abs((note.halfTone - pitchHalfTone) - (12 + transpose)) <= 1) {
                midi = note.halfTone;
            } else if (Math.abs((note.halfTone - pitchHalfTone) - transpose) <= 1) {
                midi = note.halfTone + 12;
            } else {
                midi = note.halfTone;
            }
        } else if (typeof pitchHalfTone === 'number' && !Number.isNaN(pitchHalfTone)) {
            midi = pitchHalfTone + 12;
        } else {
            return null;
        }

        return Math.max(21, Math.min(108, Math.round(midi)));
    }

    // ===========================================
    // AUDIO ENGINE & MULTI-SAMPLE LOADER
    // ===========================================

    /**
     * Converts a 0–100% UI slider value to a perceptual (logarithmic/power) audio gain multiplier.
     * Human hearing is logarithmic (dB): a linear 0.5 vs 1.0 is only -6 dB, which sounds barely softer
     * when multiple accompaniment parts sum together. Using an exponent of 2.4 with a +2.6 dB presence
     * headroom at 100% yields:
     *   - 100% -> gain 1.35 (+2.6 dB foreground presence boost)
     *   -  80% -> gain 0.79 (-2.0 dB standard balanced ensemble level)
     *   -  50% -> gain 0.255 (-11.9 dB, i.e. ~14.5 dB below 100% so the highlighted part stands out clearly!)
     */
    function volumePercentToGain(pct) {
        const clamped = Math.max(0, Math.min(100, Number(pct) || 0));
        if (clamped <= 0) return 0;
        return 1.35 * Math.pow(clamped / 100, 2.4);
    }

    function masterVolumeToGain(pct) {
        const clamped = Math.max(0, Math.min(100, Number(pct) || 0));
        if (clamped <= 0) return 0;
        return Math.pow(clamped / 100, 1.8);
    }

    /**
     * Configures Tone.js on mobile (Android / iOS) to use a deep, glitch-free 'playback' hardware
     * AudioContext buffer with responsive 25ms transport clock ticks (keeping panning silky smooth)
     * and a 200ms scheduling lookAhead cushion. Must run BEFORE any Tone nodes or buffers are created.
     */
    function initMobilePlaybackAudioContextOnce() {
        if (state._mobileToneCtxConfigured || state.audioInitialized) return;
        state._mobileToneCtxConfigured = true;
        if (!isMobileAudioPlatform()) return;
        if (typeof Tone === 'undefined' || typeof Tone.Context !== 'function' || typeof Tone.setContext !== 'function') return;
        try {
            const playbackCtx = new Tone.Context({
                latencyHint: 'balanced',
                lookAhead: 0.14,
            });
            playbackCtx.updateInterval = 0.025;
            Tone.setContext(playbackCtx);
        } catch (err) {
            console.warn('[PYP] Mobile playback AudioContext setup fallback:', err);
        }
    }

    const MOBILE_MAX_STEREO_VOICES = 20;

    function getLiveSampleUrlsForPatch(def) {
        if (!def || !def.urls) return null;
        return def.urls;
    }

    /**
     * Zero-copy reference table pointing directly at Tone's untouched full-stereo decoded AudioBuffers.
     * Allocates 0 bytes of extra audio RAM and preserves 100% desktop stereo sample quality.
     */
    function getMobileStereoSampleRefs(patchId, toneBuffers, liveUrls) {
        if (state.mobileStereoRefs[patchId] && state.mobileStereoRefs[patchId].length > 0) {
            return state.mobileStereoRefs[patchId];
        }
        if (!toneBuffers || !liveUrls) return null;
        const refs = [];
        for (const noteName of Object.keys(liveUrls)) {
            if (!toneBuffers.has(noteName)) continue;
            const tb = toneBuffers.get(noteName);
            const nativeBuf = tb && typeof tb.get === 'function' ? tb.get() : tb;
            if (!nativeBuf) continue;
            // Detect leading MP3/codec priming silence (~13-25ms on Salamander MP3s) once at load
            // so AudioBufferSourceNode.start(t, trimOffsetSec) strikes right on the exact beat at zero CPU/RAM cost!
            let trimOffsetSec = 0;
            try {
                const sr = nativeBuf.sampleRate || 44100;
                const ch0 = nativeBuf.getChannelData(0);
                const scanLen = Math.min(ch0.length, Math.floor(sr * 0.08));
                let peak = 0;
                for (let i = 0; i < scanLen; i++) {
                    const a = Math.abs(ch0[i]);
                    if (a > peak) peak = a;
                }
                const thresh = Math.max(0.003, peak * 0.02);
                let firstIdx = 0;
                for (; firstIdx < scanLen; firstIdx++) {
                    if (Math.abs(ch0[firstIdx]) >= thresh) break;
                }
                const preRollSamples = Math.floor(sr * 0.0015);
                if (firstIdx > preRollSamples) {
                    trimOffsetSec = Math.min(0.045, (firstIdx - preRollSamples) / sr);
                }
            } catch (_) { /* ignore */ }
            refs.push({
                midi: noteNameToMidiNumber(noteName),
                buffer: nativeBuf,
                trimOffsetSec,
            });
        }
        if (refs.length === 0) return null;
        refs.sort((a, b) => a.midi - b.midi);
        state.mobileStereoRefs[patchId] = refs;
        return refs;
    }

    function pruneMobileActiveVoices(now) {
        const pool = state.mobileActiveVoices;
        if (!pool || pool.length === 0) return;
        let writeIdx = 0;
        for (let i = 0; i < pool.length; i++) {
            const v = pool[i];
            if (!v || v.stopped) continue;
            if (v.releaseEnd > 0 && v.releaseEnd < now - 0.03) {
                v.stopped = true;
                continue;
            }
            pool[writeIdx++] = v;
        }
        pool.length = writeIdx;
    }

    /**
     * Smoothly trims only runaway overlapping release tails when dense fast chords exceed 20 voices.
     * Priority: (1) oldest already-releasing non-highlighted tail, (2) oldest already-releasing tail,
     * (3) oldest non-highlighted voice, (4) oldest voice overall.
     */
    function enforceMobileStereoVoiceCap(rawCtx, now) {
        pruneMobileActiveVoices(now);
        const pool = state.mobileActiveVoices;
        while (pool.length >= MOBILE_MAX_STEREO_VOICES) {
            let victimIdx = -1;
            for (let i = 0; i < pool.length; i++) {
                const v = pool[i];
                if (!v.isHighlighted && v.holdEnd > 0 && now >= v.holdEnd) {
                    victimIdx = i;
                    break;
                }
            }
            if (victimIdx < 0) {
                for (let i = 0; i < pool.length; i++) {
                    const v = pool[i];
                    if (v.holdEnd > 0 && now >= v.holdEnd) {
                        victimIdx = i;
                        break;
                    }
                }
            }
            if (victimIdx < 0) {
                for (let i = 0; i < pool.length; i++) {
                    if (!pool[i].isHighlighted) {
                        victimIdx = i;
                        break;
                    }
                }
            }
            if (victimIdx < 0) victimIdx = 0;

            const victim = pool.splice(victimIdx, 1)[0];
            if (victim && !victim.stopped) {
                victim.stopped = true;
                try {
                    const t = Math.max(rawCtx.currentTime, now);
                    victim.env.gain.cancelScheduledValues(t);
                    victim.env.gain.setTargetAtTime(0.0001, t, 0.0065);
                    victim.src.stop(t + 0.030);
                } catch (_) { /* ignore */ }
            }
        }
    }

    /**
     * Step 1 Zero-Compromise Mobile Fast Sampler:
     * - Plays the EXACT untouched full-stereo desktop AudioBuffers with identical desktop attack & release
     *   across ALL parts (so every voice sits naturally in the same studio acoustic space).
     * - Eliminates Tone.Sampler's heavy per-note JS/GC wrapper churn by using bare-metal
     *   AudioBufferSourceNode + GainNode connected once to each part's gain bus.
     * - Caps runaway release-tail pile-up at 20 stereo voices smoothly on fast/dense passages.
     */
    function createMobileFastStereoSampler(part, sampleRefs, { attack = 0.005, release = 0.85, volumeDb = -1, destination }) {
        const ctx = getToneContext();
        const rawCtx = ctx && (ctx.rawContext || ctx._context);
        if (!rawCtx || !sampleRefs || sampleRefs.length === 0 || !destination) return null;

        const bus = rawCtx.createGain();
        bus.gain.value = 1;
        Tone.connect(bus, destination);

        const baseLinearGain = Math.pow(10, (volumeDb || 0) / 20);
        const attackSec = Math.max(0.004, attack);
        const releaseSec = Math.max(0.05, release);
        const ownVoices = new Set();

        const pickNearest = (targetMidi) => {
            let best = sampleRefs[0];
            let bestDiff = Math.abs(targetMidi - best.midi);
            for (let i = 1; i < sampleRefs.length; i++) {
                const diff = Math.abs(targetMidi - sampleRefs[i].midi);
                if (diff < bestDiff) {
                    bestDiff = diff;
                    best = sampleRefs[i];
                } else if (sampleRefs[i].midi > targetMidi) {
                    break;
                }
            }
            return best;
        };

        const spawnVoice = (freqHz, durationSec, audioTime, velocity = 0.85, autoRelease = true) => {
            const now = rawCtx.currentTime;
            enforceMobileStereoVoiceCap(rawCtx, now);

            const targetMidi = 69 + 12 * Math.log2(Math.max(20, freqHz) / 440);
            const sample = pickNearest(targetMidi);
            const playbackRate = Math.pow(2, (targetMidi - sample.midi) / 12);

            const startTime = Math.max(
                now + 0.002,
                (typeof audioTime === 'number' && Number.isFinite(audioTime)) ? audioTime : now + 0.002
            );
            const peakGain = Math.max(0.0005, Math.min(1.5, (typeof velocity === 'number' ? velocity : 0.85) * baseLinearGain));

            const src = rawCtx.createBufferSource();
            const env = rawCtx.createGain();
            src.buffer = sample.buffer;
            src.playbackRate.value = playbackRate;
            src.connect(env);
            env.connect(bus);

            env.gain.setValueAtTime(0.0001, startTime);
            env.gain.linearRampToValueAtTime(peakGain, startTime + attackSec);

            const trimOff = sample.trimOffsetSec || 0;
            const remainingBufSec = Math.max(0.1, (sample.buffer.duration || 8.0) - trimOff);
            const maxSampleSec = remainingBufSec / Math.max(0.25, playbackRate);
            let holdEnd = 0;
            let releaseEnd = startTime + maxSampleSec;

            if (autoRelease) {
                holdEnd = Math.max(startTime + attackSec + 0.008, startTime + Math.max(0.035, durationSec || 0.25));
                releaseEnd = Math.min(startTime + maxSampleSec, holdEnd + releaseSec);
                const actualHoldEnd = Math.max(startTime + attackSec + 0.008, Math.min(holdEnd, releaseEnd - 0.015));
                const actualRelDur = Math.max(0.015, releaseEnd - actualHoldEnd);
                // Crisp felt-damper decay: silences cleanly right at note end / rests without smearing into next notes
                env.gain.setValueAtTime(peakGain, actualHoldEnd);
                env.gain.setTargetAtTime(0.0001, actualHoldEnd, actualRelDur / 5.0);
                src.start(startTime, trimOff);
                src.stop(releaseEnd + 0.02);
            } else {
                src.start(startTime, trimOff);
                src.stop(startTime + maxSampleSec + 0.02);
            }

            const voice = {
                src,
                env,
                freqHz,
                partId: part ? part.id : null,
                isHighlighted: Boolean(part && part.highlighted),
                startTime,
                holdEnd,
                releaseEnd,
                released: autoRelease,
                stopped: false,
            };

            ownVoices.add(voice);
            state.mobileActiveVoices.push(voice);

            src.onended = () => {
                voice.stopped = true;
                ownVoices.delete(voice);
                try { src.disconnect(); } catch (_) { /* ignore */ }
                try { env.disconnect(); } catch (_) { /* ignore */ }
            };
            return voice;
        };

        const fadeOutVoice = (voice, time, fadeSec, immediate = false) => {
            if (!voice || voice.stopped) return;
            voice.stopped = true;
            voice.released = true;
            ownVoices.delete(voice);
            try {
                const now = rawCtx.currentTime;
                if (immediate && voice.startTime > now + 0.002) {
                    // Cancel future lookAhead-scheduled note before it ever sounds
                    voice.env.gain.cancelScheduledValues(0);
                    voice.env.gain.setValueAtTime(0.0001, now);
                    voice.src.stop(now);
                    return;
                }
                const t = immediate
                    ? now
                    : Math.max(now, (typeof time === 'number' && Number.isFinite(time)) ? time : now);
                const dur = Math.max(0.008, fadeSec || 0.020);
                voice.env.gain.cancelScheduledValues(t);
                voice.env.gain.setTargetAtTime(0.0001, t, dur / 4.0);
                voice.src.stop(t + dur + 0.015);
            } catch (_) { /* ignore */ }
        };

        return {
            isMobileFastStereoSampler: true,
            attack: attackSec,
            release: releaseSec,
            triggerAttackRelease(freqHz, durationSec, audioTime, velocity = 0.85) {
                spawnVoice(freqHz, durationSec, audioTime, velocity, true);
            },
            triggerAttack(freqHz, audioTime, velocity = 0.85) {
                spawnVoice(freqHz, 0, audioTime, velocity, false);
            },
            triggerRelease(freqHz, audioTime) {
                const targetFreq = Number(freqHz) || 0;
                for (const v of Array.from(ownVoices)) {
                    if (!v.stopped && !v.released && Math.abs(v.freqHz - targetFreq) < 0.75) {
                        fadeOutVoice(v, audioTime, releaseSec);
                    }
                }
            },
            releaseAll(time, fadeOverrideSec) {
                const fade = typeof fadeOverrideSec === 'number' ? fadeOverrideSec : 0.020;
                for (const v of Array.from(ownVoices)) {
                    fadeOutVoice(v, time, fade, true);
                }
                ownVoices.clear();
            },
            dispose() {
                this.releaseAll(rawCtx.currentTime, 0.010);
                try { bus.disconnect(); } catch (_) { /* ignore */ }
            },
        };
    }

    function ensureMasterAudioChain() {
        initMobilePlaybackAudioContextOnce();
        if (state.masterGain) return;

        // Unified desktop-grade master bus on both desktop and mobile:
        // Zero-latency C1-continuous soft-saturation ceiling + smooth dynamics compressor.
        state.masterSoftClipper = new Tone.WaveShaper((x) => {
            const knee = 0.78;
            const ceiling = 0.96;
            const ax = Math.abs(x);
            if (ax <= knee) return x;
            const span = ceiling - knee;
            const shaped = knee + span * Math.tanh((ax - knee) / span);
            return x < 0 ? -shaped : shaped;
        }, 4096).toDestination();

        state.masterCompressor = new Tone.Compressor({
            threshold: -16,
            ratio: 5.0,
            attack: 0.0025,
            release: 0.22,
            knee: 12,
        }).connect(state.masterSoftClipper);

        const headroomScale = isMobileAudioPlatform() ? 0.82 : 0.85;
        state.masterGain = new Tone.Gain(state.masterMuted ? 0 : masterVolumeToGain(state.masterVolume) * headroomScale).connect(state.masterCompressor);

        state.metronomeGain = new Tone.Gain(0.62).connect(state.masterGain);
        state.metronomeSynth = createWoodblockMetronome(state.metronomeGain);
    }

    /**
     * Synthesizes a realistic acoustic rosewood/maple woodblock metronome (zero external downloads,
     * zero copyright, ultra-low CPU on mobile):
     * Uses Euler-Bernoulli inharmonic struck-wood bar modes (1 : 2.756 : 5.404), a subtle hollow
     * chamber resonance, a 4.5% mallet-impact pitch drop, and a 2.6ms resonant mallet tap transient.
     */
    function buildWoodblockBuffer(rawCtx, isDownbeat) {
        const sr = rawCtx.sampleRate || 44100;
        const durSec = 0.090;
        const len = Math.max(256, Math.floor(sr * durSec));
        const buf = rawCtx.createBuffer(1, len, sr);
        const out = buf.getChannelData(0);

        const f1 = isDownbeat ? 1040 : 765;
        const f2 = f1 * 2.756; // 2nd free-bar wooden mode (hollow "knock" character)
        const f3 = f1 * 5.404; // 3rd crisp attack mode
        const fBody = f1 * 0.502; // warm hollow cavity thump

        // Simple 2-pole resonant bandpass for the wooden mallet-strike transient
        const fTap = isDownbeat ? 3100 : 2400;
        const qTap = 2.4;
        const w0 = 2 * Math.PI * (fTap / sr);
        const alpha = Math.sin(w0) / (2 * qTap);
        const b0 = alpha;
        const b2 = -alpha;
        const a0 = 1 + alpha;
        const a1 = -2 * Math.cos(w0);
        const a2 = 1 - alpha;
        let x1 = 0, x2 = 0, y1 = 0, y2 = 0;

        // Deterministic PRNG for consistent acoustic tap across reloads
        let seed = isDownbeat ? 0x51a7f3 : 0x9c2e41;
        const nextNoise = () => {
            seed = (seed * 1664525 + 1013904223) >>> 0;
            return (seed / 0x80000000) - 1;
        };

        let p1 = 0, p2 = 0, p3 = 0, pBody = 0;
        const tau1 = isDownbeat ? 0.0165 : 0.0195;
        const fadeLen = Math.min(len, Math.floor(sr * 0.006));
        const fadeStart = len - fadeLen;
        let peak = 0;

        for (let i = 0; i < len; i++) {
            const t = i / sr;
            const pitchDrop = 1 + 0.045 * Math.exp(-t / 0.0038);
            p1 += (2 * Math.PI * f1 * pitchDrop) / sr;
            p2 += (2 * Math.PI * f2 * pitchDrop) / sr;
            p3 += (2 * Math.PI * f3) / sr;
            pBody += (2 * Math.PI * fBody) / sr;

            const atk = 1 - Math.exp(-t / 0.00055);
            const m1 = Math.sin(p1) * Math.exp(-t / tau1);
            const m2 = 0.42 * Math.sin(p2) * Math.exp(-t / 0.0056);
            const m3 = 0.16 * Math.sin(p3) * Math.exp(-t / 0.0022);
            const body = 0.18 * Math.sin(pBody) * Math.exp(-t / 0.0085);

            const n = nextNoise();
            const tapFiltered = (b0 * n + b2 * x2 - a1 * y1 - a2 * y2) / a0;
            x2 = x1; x1 = n; y2 = y1; y1 = tapFiltered;
            const tap = 0.45 * tapFiltered * Math.exp(-t / 0.0026);

            let sample = atk * (m1 + m2 + m3 + body + tap);
            if (i >= fadeStart) {
                const ph = (i - fadeStart) / fadeLen;
                sample *= 0.5 * (1 + Math.cos(Math.PI * ph));
            }
            out[i] = sample;
            const absS = Math.abs(sample);
            if (absS > peak) peak = absS;
        }

        // Normalize cleanly with musical accent on Beat 1
        const targetPeak = isDownbeat ? 0.90 : 0.64;
        if (peak > 1e-6) {
            const scale = targetPeak / peak;
            for (let i = 0; i < len; i++) {
                out[i] *= scale;
            }
        }
        return buf;
    }

    function createWoodblockMetronome(destinationNode) {
        const ctx = getToneContext();
        const rawCtx = ctx && (ctx.rawContext || ctx._context);
        if (!rawCtx || !destinationNode) {
            return new Tone.Synth({
                oscillator: { type: 'triangle' },
                envelope: { attack: 0.003, decay: 0.045, sustain: 0, release: 0.02 },
            }).connect(destinationNode);
        }

        const bus = rawCtx.createGain();
        bus.gain.value = 1;
        Tone.connect(bus, destinationNode);

        const downbeatBuf = buildWoodblockBuffer(rawCtx, true);
        const beatBuf = buildWoodblockBuffer(rawCtx, false);

        return {
            isWoodblockMetronome: true,
            downbeatBuf,
            beatBuf,
            triggerWoodblock(isDownbeat, audioTime, velocity = 1.0) {
                const now = rawCtx.currentTime;
                const startTime = Math.max(
                    now + 0.001,
                    (typeof audioTime === 'number' && Number.isFinite(audioTime)) ? audioTime : now + 0.001
                );
                const src = rawCtx.createBufferSource();
                const gain = rawCtx.createGain();
                src.buffer = isDownbeat ? downbeatBuf : beatBuf;
                gain.gain.setValueAtTime(Math.max(0.05, Math.min(1.2, velocity)), startTime);
                src.connect(gain);
                gain.connect(bus);
                src.start(startTime);
                src.onended = () => {
                    try { src.disconnect(); } catch (_) { /* ignore */ }
                    try { gain.disconnect(); } catch (_) { /* ignore */ }
                };
            },
            triggerAttackRelease(freq, dur, audioTime, velocity = 0.8) {
                const isDown = (typeof freq === 'number' && freq >= 950);
                this.triggerWoodblock(isDown, audioTime, velocity);
            },
        };
    }

    /**
     * Loads and caches the ToneAudioBuffers for an instrument patch on demand.
     * Multiple parts sharing the same patch reuse the single cached buffer set.
     */
    async function loadInstrumentBuffersOnce(patchId) {
        initMobilePlaybackAudioContextOnce();
        const def = INSTRUMENT_CATALOG[patchId] || INSTRUMENT_CATALOG.piano;
        const liveUrls = getLiveSampleUrlsForPatch(def);
        if (!liveUrls) return null; // Synth-only instrument (e.g. wave)
        if (state.instrumentBuffers[patchId]) return state.instrumentBuffers[patchId];
        if (state.instrumentFailed[patchId]) return null;
        if (state.instrumentLoadPromises[patchId]) return state.instrumentLoadPromises[patchId];

        const promise = new Promise((resolve) => {
            let settled = false;
            const timeoutId = window.setTimeout(() => {
                if (!settled) {
                    settled = true;
                    console.warn(`[PYP] Sample load timed out for ${patchId}; using synth fallback.`);
                    if (state.audioInitialized) {
                        state.instrumentFailed[patchId] = true;
                    }
                    resolve(null);
                }
            }, 24000);

            const buffers = new Tone.ToneAudioBuffers({
                urls: liveUrls,
                baseUrl: '',
                onload: () => {
                    if (!settled) {
                        settled = true;
                        window.clearTimeout(timeoutId);
                        state.instrumentFailed[patchId] = false;
                        state.instrumentBuffers[patchId] = buffers;
                        resolve(buffers);
                    }
                },
                onerror: (err) => {
                    if (!settled) {
                        settled = true;
                        window.clearTimeout(timeoutId);
                        console.warn(`[PYP] Failed to load samples for ${patchId}; using synth fallback.`, err);
                        if (state.audioInitialized) {
                            state.instrumentFailed[patchId] = true;
                        }
                        resolve(null);
                    }
                },
            });
        });

        state.instrumentLoadPromises[patchId] = promise;
        const result = await promise;
        delete state.instrumentLoadPromises[patchId];
        return result;
    }

    function createFallbackSynth(synthFamily, destinationNode) {
        switch (synthFamily) {
            case 'wave':
                // Smooth, pitch-pure vocal rehearsal wave:
                // Tuned with -12 dB per-voice headroom and Q=0.5 lowpass smoothing so polyphonic sustained
                // voices never clip or overdrive mobile phone/tablet speakers or the master bus.
                return new Tone.PolySynth(Tone.Synth, {
                    maxPolyphony: 24,
                    oscillator: {
                        type: 'custom',
                        partials: [1, 0.32, 0.10, 0.03],
                    },
                    envelope: {
                        attack: 0.020,
                        decay: 0.08,
                        sustain: 0.82,
                        release: 0.09,
                    },
                    volume: -12,
                }).connect(destinationNode);

            case 'harpsichord':
                // Bright plucked baroque harpsichord fallback synth (used only if CDN samples fail/offline)
                return new Tone.PolySynth(Tone.Synth, {
                    maxPolyphony: 16,
                    oscillator: {
                        type: 'custom',
                        partials: [1, 0.85, 0.72, 0.55, 0.42, 0.30, 0.22, 0.16, 0.10, 0.06],
                    },
                    envelope: {
                        attack: 0.003,
                        decay: 0.38,
                        sustain: 0.12,
                        release: 0.18,
                    },
                    volume: -8,
                }).connect(destinationNode);

            case 'piano':
            default:
                return new Tone.PolySynth(Tone.Synth, {
                    maxPolyphony: 16,
                    oscillator: { type: 'triangle4' },
                    envelope: { attack: 0.006, decay: 0.35, sustain: 0.45, release: 0.13 },
                    volume: -6,
                }).connect(destinationNode);
        }
    }

    function disposeSinglePartInstrument(part) {
        if (part.instrument) {
            try {
                part.instrument.releaseAll?.();
                part.instrument.dispose();
            } catch (_) { /* ignore */ }
            part.instrument = null;
        }
        if (part.filterNode) {
            try {
                part.filterNode.dispose();
            } catch (_) { /* ignore */ }
            part.filterNode = null;
        }
    }

    function disposePartAudioNodes() {
        for (const part of Object.values(state.parts)) {
            disposeSinglePartInstrument(part);
            if (part.gainNode) {
                try {
                    part.gainNode.dispose();
                } catch (_) { /* ignore */ }
                part.gainNode = null;
            }
        }
    }

    function createInstrumentNodeForPart(part) {
        if (!state.audioInitialized) return;
        ensureMasterAudioChain();

        if (!part.gainNode) {
            part.gainNode = new Tone.Gain(volumePercentToGain(part.volume ?? CONFIG.DEFAULT_PART_VOLUME)).connect(state.masterGain);
        }

        disposeSinglePartInstrument(part);

        const patchId = part.patchId || 'piano';
        const def = INSTRUMENT_CATALOG[patchId] || INSTRUMENT_CATALOG.piano;
        const cachedBuffers = state.instrumentBuffers[patchId];

        let targetDest = part.gainNode;
        if (def.filter) {
            part.filterNode = new Tone.Filter({
                type: def.filter.type || 'lowpass',
                frequency: def.filter.frequency || 2000,
                Q: def.filter.Q ?? 1,
                gain: def.filter.gain ?? 0,
            }).connect(part.gainNode);
            targetDest = part.filterNode;
        }

        const liveUrls = getLiveSampleUrlsForPatch(def);
        const isMob = isMobileAudioPlatform();
        if (liveUrls && cachedBuffers && !state.instrumentFailed[patchId]) {
            let builtFastStereo = null;
            if (isMob) {
                const refs = getMobileStereoSampleRefs(patchId, cachedBuffers, liveUrls);
                if (refs && refs.length > 0) {
                    builtFastStereo = createMobileFastStereoSampler(part, refs, {
                        attack: def.attack ?? 0.005,
                        release: def.release ?? 0.5,
                        volumeDb: def.volumeDb ?? -2,
                        destination: targetDest,
                    });
                }
            }
            if (builtFastStereo) {
                part.instrument = builtFastStereo;
            } else {
                const bufferMap = {};
                for (const noteName of Object.keys(liveUrls)) {
                    if (cachedBuffers.has(noteName)) {
                        bufferMap[noteName] = cachedBuffers.get(noteName);
                    }
                }
                part.instrument = new Tone.Sampler({
                    urls: bufferMap,
                    attack: def.attack ?? 0.005,
                    release: def.release ?? 0.5,
                    volume: def.volumeDb ?? -2,
                }).connect(targetDest);
            }
            part._usingTemporaryFallback = false;
        } else {
            part.instrument = createFallbackSynth(def.synthFamily, targetDest);
            part._usingTemporaryFallback = Boolean(liveUrls && !state.instrumentFailed[patchId]);
        }
    }

    /**
     * Builds audio nodes immediately for all parts without waiting on network downloads:
     * uses decoded Tone.Sampler buffers when already cached, or a zero-latency fallback synth
     * that upgrades cleanly when paused/restarted once background sample loading finishes.
     */
    function buildAllPartInstrumentsImmediate({ forceRebuild = false } = {}) {
        if (!state.audioInitialized) return;
        ensureMasterAudioChain();
        for (const part of Object.values(state.parts)) {
            const patchId = part.patchId || 'piano';
            const hasCachedSampler = Boolean(
                INSTRUMENT_CATALOG[patchId]?.urls &&
                state.instrumentBuffers[patchId] &&
                !state.instrumentFailed[patchId]
            );
            if (forceRebuild || !part.instrument || !part.gainNode || (part._usingTemporaryFallback && hasCachedSampler)) {
                createInstrumentNodeForPart(part);
            }
        }
        state.pendingSamplerUpgrade = false;
        applyAllPartGains(true);
    }

    /**
     * Preloads and decodes instrument multi-samples in the background (can run right on score load
     * before any Play gesture!). Never tears down/disposes active instruments mid-playback so ongoing
     * phrases never pop or hitch on mobile.
     */
    function preloadSampledPatches(patchIds) {
        initMobilePlaybackAudioContextOnce();
        const uniquePatches = [...new Set(patchIds.filter((pid) => Boolean(INSTRUMENT_CATALOG[pid]?.urls)))];
        if (!uniquePatches.length) return Promise.resolve([]);

        const tasks = uniquePatches.map((pid) =>
            loadInstrumentBuffersOnce(pid).then((bufs) => {
                if (bufs && state.audioInitialized) {
                    if (state.isPlaying) {
                        // Defer node swap until pause/seek/stop so live ringing voices are never disposed mid-note
                        state.pendingSamplerUpgrade = true;
                        return bufs;
                    }
                    let swapped = false;
                    for (const p of Object.values(state.parts)) {
                        if ((p.patchId || 'piano') === pid && (!p.instrument || p._usingTemporaryFallback)) {
                            createInstrumentNodeForPart(p);
                            swapped = true;
                        }
                    }
                    if (swapped) {
                        applyAllPartGains(true);
                    }
                }
                return bufs;
            })
        );
        return Promise.all(tasks);
    }

    /**
     * Preloads ALL multi-sampled instruments (Grand Piano & Harpsichord) right when the website loads
     * so scores start playing with zero sample-download waiting time.
     */
    function preloadAllSampledInstruments() {
        const sampledIds = Object.values(INSTRUMENT_CATALOG)
            .filter((def) => Boolean(def && def.urls))
            .map((def) => def.id);
        // On Firefox Android, .m4a (Harpsichord) decodes slower via MediaCodec than .mp3 (Piano);
        // queue Harpsichord first so it isn't stuck behind 30 Piano MP3s in Firefox's decode queue.
        if (/Firefox|FxiOS/i.test(navigator.userAgent || '')) {
            sampledIds.sort((a, b) => (a === 'harpsichord' ? -1 : (b === 'harpsichord' ? 1 : 0)));
        }
        return preloadSampledPatches(sampledIds);
    }

    function preloadRequiredInstrumentBuffers() {
        const partList = Object.values(state.parts);
        const uniquePatches = partList.length > 0
            ? [...new Set(partList.map((p) => p.patchId || 'piano'))]
            : ['piano', 'harpsichord'];
        return preloadSampledPatches(uniquePatches);
    }

    async function loadAndBuildAllPartInstruments() {
        if (!state.audioInitialized) return;
        ensureMasterAudioChain();
        await preloadRequiredInstrumentBuffers();
        buildAllPartInstrumentsImmediate({ forceRebuild: true });
    }

    /**
     * Hot-swaps a single part's instrument (called when user changes a part's dropdown in the Mixer).
     */
    async function setPartInstrument(partId, newPatchId, announce = true) {
        const part = state.parts[partId];
        if (!part || !INSTRUMENT_CATALOG[newPatchId]) return;

        part.patchId = newPatchId;
        const def = INSTRUMENT_CATALOG[newPatchId];

        if (state.audioInitialized) {
            const needsDownload = Boolean(def.urls && !state.instrumentBuffers[newPatchId] && !state.instrumentFailed[newPatchId]);
            if (needsDownload) {
                part.isLoadingPatch = true;
                renderPartMixerUI();
                await loadInstrumentBuffersOnce(newPatchId);
                part.isLoadingPatch = false;
            }
            createInstrumentNodeForPart(part);
            applyAllPartGains(false);
        }

        renderPartMixerUI();
    }

    function releaseAllInstruments() {
        for (const part of Object.values(state.parts)) {
            if (part.instrument && typeof part.instrument.releaseAll === 'function') {
                try {
                    part.instrument.releaseAll(Tone.now());
                } catch (_) {
                    try { part.instrument.releaseAll(); } catch (__) { /* ignore */ }
                }
            }
        }
    }

    /**
     * Immediately silences all ringing voices across both Tone.Sampler (Grand Piano / Harpsichord)
     * and Tone.PolySynth (Smooth Wave / fallback synths) using a click-free 12ms fade-out so
     * previous audition notes never bleed into or interfere with the next note.
     */
    function cutOffAllInstruments(time = Tone.now()) {
        const fadeSec = 0.012;

        // Silence any tracked Sampler audition sources (including ones currently in their natural release tail)
        if (Array.isArray(state.activeAuditionSources) && state.activeAuditionSources.length > 0) {
            const tracked = state.activeAuditionSources;
            state.activeAuditionSources = [];
            for (const src of tracked) {
                if (!src) continue;
                try { src.fadeOut = fadeSec; } catch (_) { /* ignore */ }
                try { if (typeof src.cancelStop === 'function') src.cancelStop(); } catch (_) { /* ignore */ }
                try { src.stop(time); } catch (_) { /* ignore */ }
            }
        }

        for (const part of Object.values(state.parts)) {
            const inst = part.instrument;
            if (!inst) continue;

            // Tone.Sampler: shorten fadeOut on every currently active ToneBufferSource before stopping
            if (inst._activeSources && typeof inst._activeSources.forEach === 'function') {
                try {
                    inst._activeSources.forEach((sourceList) => {
                        if (Array.isArray(sourceList)) {
                            for (const src of sourceList) {
                                if (!src) continue;
                                try { src.fadeOut = fadeSec; } catch (_) { /* ignore */ }
                                try { if (typeof src.cancelStop === 'function') src.cancelStop(); } catch (_) { /* ignore */ }
                            }
                        }
                    });
                } catch (_) { /* ignore */ }
            }

            // Tone.PolySynth: temporarily shorten envelope.release on active voices before releasing
            const restoredEnvelopes = [];
            if (Array.isArray(inst._activeVoices)) {
                for (const av of inst._activeVoices) {
                    const env = av?.voice?.envelope;
                    if (env && typeof env.release === 'number') {
                        restoredEnvelopes.push({ env, prevRelease: env.release });
                        try { env.release = fadeSec; } catch (_) { /* ignore */ }
                    }
                }
            }

            if (typeof inst.releaseAll === 'function') {
                try {
                    if (inst.isMobileFastStereoSampler) {
                        inst.releaseAll(time, fadeSec);
                    } else {
                        inst.releaseAll(time);
                    }
                } catch (_) {
                    try { inst.releaseAll(); } catch (__) { /* ignore */ }
                }
            }

            if (restoredEnvelopes.length > 0) {
                window.setTimeout(() => {
                    for (const item of restoredEnvelopes) {
                        try { item.env.release = item.prevRelease; } catch (_) { /* ignore */ }
                    }
                }, 32);
            }
        }
    }

    function clearPendingAuditionTimers() {
        if (state.auditionRestoreTimer) {
            window.clearTimeout(state.auditionRestoreTimer);
            state.auditionRestoreTimer = null;
        }
        if (Array.isArray(state.auditionReleaseTimers) && state.auditionReleaseTimers.length > 0) {
            for (const tid of state.auditionReleaseTimers) {
                window.clearTimeout(tid);
            }
            state.auditionReleaseTimers = [];
        }
    }

    function applyMasterVolume() {
        const headroomScale = isMobileAudioPlatform() ? 0.82 : 0.85;
        const gainVal = state.masterMuted ? 0 : masterVolumeToGain(state.masterVolume) * headroomScale;
        if (state.masterGain) {
            state.masterGain.gain.rampTo(gainVal, 0.02);
        }
        if (dom.volumeValueOutput) {
            dom.volumeValueOutput.textContent = state.masterMuted ? '0%' : `${state.masterVolume}%`;
        }
        if (dom.masterMuteBtn) {
            const onIcon = dom.masterMuteBtn.querySelector('.icon-vol-on');
            const mutedIcon = dom.masterMuteBtn.querySelector('.icon-vol-muted');
            const isSilent = state.masterMuted || state.masterVolume === 0;
            if (onIcon) onIcon.hidden = isSilent;
            if (mutedIcon) mutedIcon.hidden = !isSilent;
            dom.masterMuteBtn.classList.toggle('active', state.masterMuted);
        }
        syncMobileUI();
    }

    function applyAllPartGains(immediate = false) {
        const partList = Object.values(state.parts);
        const anySoloed = partList.some((p) => p.soloed);
        const activeCount = partList.filter((p) => !p.muted && (!anySoloed || p.soloed) && p.volume > 0).length;
        // Smooth polyphonic bus headroom starting at 3+ active parts (prevents 4-5 part choir + continuo tutti chords from clipping DACs)
        const refParts = isMobileAudioPlatform() ? 2.4 : 4.0;
        const ensembleHeadroom = activeCount > refParts ? Math.sqrt(refParts / activeCount) : 1.0;

        for (const part of partList) {
            let effective = volumePercentToGain(part.volume) * ensembleHeadroom;
            if (part.muted || (anySoloed && !part.soloed)) {
                effective = 0;
            }
            if (part.gainNode) {
                if (immediate) {
                    part.gainNode.gain.value = effective;
                } else {
                    part.gainNode.gain.rampTo(effective, 0.02);
                }
            }
        }
        updateResetMixerVisibility();
    }

    // ===========================================
    // SCREEN WAKE LOCK (KEEP MOBILE SCREEN AWAKE DURING PLAYBACK)
    // ===========================================

    async function requestScreenWakeLock() {
        if (!navigator.wakeLock || typeof navigator.wakeLock.request !== 'function') return;
        if (state.wakeLockSentinel && !state.wakeLockSentinel.released) return;
        try {
            const sentinel = await navigator.wakeLock.request('screen');
            state.wakeLockSentinel = sentinel;
            sentinel.addEventListener('release', () => {
                if (state.wakeLockSentinel === sentinel) {
                    state.wakeLockSentinel = null;
                }
            });
        } catch (_) { /* ignore when disallowed or unsupported */ }
    }

    async function releaseScreenWakeLock() {
        const sentinel = state.wakeLockSentinel;
        state.wakeLockSentinel = null;
        if (!sentinel) return;
        try {
            await sentinel.release();
        } catch (_) { /* ignore */ }
    }

    // ===========================================
    // OS AUDIO FOCUS, MEDIA SESSION & USB/BLUETOOTH RECOVERY
    // ===========================================

    function getRawAudioContext() {
        try {
            const ctx = (typeof Tone.getContext === 'function' ? Tone.getContext() : Tone.context) || {};
            return ctx.rawContext || ctx._context || ctx || null;
        } catch (_) {
            return null;
        }
    }

    /**
     * Generates an in-memory 1-second 44.1kHz 16-bit PCM WAV data URL with an inaudible ±1 LSB (-90 dBFS) signal.
     * Playing this in a hidden <audio loop> element during playback forces Android, iOS, Windows, and macOS
     * to grant exclusive OS Media Audio Focus (automatically pausing background Podcasts, YouTube tabs, or Spotify)
     * and prevents the OS from suspending Web Audio or dropping USB/Bluetooth audio routing.
     */
    function getOrCreateAudioFocusElement() {
        if (state.focusAudioEl) return state.focusAudioEl;
        try {
            const sampleRate = 8000;
            const numSamples = sampleRate; // 1 second loop
            const dataBytes = numSamples * 2;
            const buffer = new ArrayBuffer(44 + dataBytes);
            const view = new DataView(buffer);

            const writeStr = (offset, str) => {
                for (let i = 0; i < str.length; i++) {
                    view.setUint8(offset + i, str.charCodeAt(i));
                }
            };

            writeStr(0, 'RIFF');
            view.setUint32(4, 36 + dataBytes, true);
            writeStr(8, 'WAVE');
            writeStr(12, 'fmt ');
            view.setUint32(16, 16, true); // PCM chunk size
            view.setUint16(20, 1, true);  // AudioFormat = 1 (PCM)
            view.setUint16(22, 1, true);  // NumChannels = 1
            view.setUint32(24, sampleRate, true);
            view.setUint32(28, sampleRate * 2, true);
            view.setUint16(32, 2, true);  // BlockAlign
            view.setUint16(34, 16, true); // BitsPerSample
            writeStr(36, 'data');
            view.setUint32(40, dataBytes, true);

            // Pure zero PCM silence (eliminates the 4kHz Nyquist hiss and 1-second loop tick on Android mobile speakers)
            for (let i = 0; i < numSamples; i++) {
                view.setInt16(44 + i * 2, 0, true);
            }

            const blob = new Blob([buffer], { type: 'audio/wav' });
            const url = URL.createObjectURL(blob);
            const audio = new Audio(url);
            audio.loop = true;
            audio.playsInline = true;
            audio.preload = 'auto';
            audio.volume = 0.0001;
            audio.setAttribute('playsinline', '');
            audio.setAttribute('webkit-playsinline', '');
            state.focusAudioEl = audio;
            return audio;
        } catch (_) {
            return null;
        }
    }

    function configureMediaSessionHandlers() {
        if (state.mediaSessionConfigured || !('mediaSession' in navigator)) return;
        state.mediaSessionConfigured = true;

        const safeSetHandler = (action, fn) => {
            try {
                navigator.mediaSession.setActionHandler(action, fn);
            } catch (_) { /* unsupported action */ }
        };

        safeSetHandler('play', () => {
            if (!state.isPlaying && state.scoreLoaded) startPlayback();
        });
        safeSetHandler('pause', () => {
            if (state.isPlaying) pausePlayback(true);
        });
        safeSetHandler('stop', () => {
            if (state.scoreLoaded) stopPlayback();
        });
        safeSetHandler('previoustrack', () => {
            if (state.scoreLoaded) stepBar(-1);
        });
        safeSetHandler('nexttrack', () => {
            if (state.scoreLoaded) stepBar(1);
        });
    }


    /**
         * Builds a seamless 2-second low-passed (~800 Hz) noise buffer normalized to peak 1.0.
         * Midrange energy survives Bluetooth SBC/AAC codecs without introducing high-frequency speaker hiss.
         */
    function getOrCreateBluetoothKeepAliveBuffer(rawCtx) {
        if (state.btKeepAliveBuffer && state.btKeepAliveBuffer.sampleRate === rawCtx.sampleRate) {
            return state.btKeepAliveBuffer;
        }
        const sampleRate = rawCtx.sampleRate || 44100;
        const length = sampleRate * 2;
        const fadeSamples = Math.min(Math.floor(sampleRate * 0.015), Math.floor(length / 4));
        const buffer = rawCtx.createBuffer(1, length, sampleRate);
        const data = buffer.getChannelData(0);

        // One-pole lowpass (~800 Hz)
        const dt = 1 / sampleRate;
        const rc = 1 / (2 * Math.PI * 800);
        const alpha = dt / (rc + dt);

        // Warmup so the filter starts in steady state
        let prev = 0;
        for (let i = 0; i < 256; i++) {
            prev += alpha * ((Math.random() * 2 - 1) - prev);
        }

        for (let i = 0; i < length; i++) {
            prev += alpha * ((Math.random() * 2 - 1) - prev);
            data[i] = prev;
        }

        // Overlap-crossfade a short continuation tail into the start for a click-free loop seam
        for (let i = 0; i < fadeSamples; i++) {
            prev += alpha * ((Math.random() * 2 - 1) - prev);
            const t = i / fadeSamples;
            data[i] = prev * (1 - t) + data[i] * t;
        }

        // Normalize to peak 1.0 so CONFIG.BT_KEEPALIVE_GAIN sets an exact, sample-rate-independent level
        let maxAbs = 0;
        for (let i = 0; i < length; i++) {
            const abs = Math.abs(data[i]);
            if (abs > maxAbs) maxAbs = abs;
        }
        if (maxAbs > 0) {
            const inv = 1 / maxAbs;
            for (let i = 0; i < length; i++) {
                data[i] *= inv;
            }
        }

        state.btKeepAliveBuffer = buffer;
        return buffer;
    }

    function startBluetoothKeepAlive() {
        if (!state.audioInitialized) return;
        const rawCtx = getRawAudioContext();
        if (!rawCtx) return;

        if (state.btKeepAliveStopTimer) {
            window.clearTimeout(state.btKeepAliveStopTimer);
            state.btKeepAliveStopTimer = null;
        }

        const targetGain = CONFIG.BT_KEEPALIVE_GAIN ?? 0.0004;

        // If already active (or mid fade-out on rapid Pause -> Play), smoothly ramp back up
        if (state.btKeepAliveSource && state.btKeepAliveGain) {
            try {
                const now = rawCtx.currentTime;
                state.btKeepAliveGain.gain.cancelScheduledValues(now);
                state.btKeepAliveGain.gain.setValueAtTime(state.btKeepAliveGain.gain.value, now);
                state.btKeepAliveGain.gain.linearRampToValueAtTime(targetGain, now + 0.025);
            } catch (_) { /* ignore */ }
            return;
        }

        try {
            const buffer = getOrCreateBluetoothKeepAliveBuffer(rawCtx);
            const src = rawCtx.createBufferSource();
            src.buffer = buffer;
            src.loop = true;

            const gain = rawCtx.createGain();
            const now = rawCtx.currentTime;
            gain.gain.setValueAtTime(0, now);
            gain.gain.linearRampToValueAtTime(targetGain, now + 0.025);

            src.connect(gain);
            gain.connect(rawCtx.destination);
            src.start(now);

            state.btKeepAliveSource = src;
            state.btKeepAliveGain = gain;
        } catch (err) {
            console.warn('[PYP] Could not start Bluetooth keep-alive:', err);
        }
    }

    function stopBluetoothKeepAlive() {
        if (state.btKeepAliveStopTimer) {
            window.clearTimeout(state.btKeepAliveStopTimer);
            state.btKeepAliveStopTimer = null;
        }

        const src = state.btKeepAliveSource;
        const gain = state.btKeepAliveGain;
        if (!src || !gain) return;

        const rawCtx = getRawAudioContext();
        const cleanup = () => {
            try { src.stop(); } catch (_) { /* ignore */ }
            try { src.disconnect(); } catch (_) { /* ignore */ }
            try { gain.disconnect(); } catch (_) { /* ignore */ }
            if (state.btKeepAliveSource === src) state.btKeepAliveSource = null;
            if (state.btKeepAliveGain === gain) state.btKeepAliveGain = null;
        };

        if (!rawCtx || rawCtx.state !== 'running') {
            cleanup();
            return;
        }

        try {
            const now = rawCtx.currentTime;
            gain.gain.cancelScheduledValues(now);
            gain.gain.setValueAtTime(gain.gain.value, now);
            gain.gain.linearRampToValueAtTime(0, now + 0.025);
            state.btKeepAliveStopTimer = window.setTimeout(() => {
                state.btKeepAliveStopTimer = null;
                cleanup();
            }, 40);
        } catch (_) {
            cleanup();
        }
    }

    /**
     * Claims OS Media Audio Focus so background apps (Podcasts, YouTube, Spotify) automatically pause
     * and Bluetooth/USB audio interfaces lock onto PYP's playback stream.
     */
    function claimOsAudioFocus() {
        try {
            if (navigator.audioSession && navigator.audioSession.type !== 'playback') {
                navigator.audioSession.type = 'playback';
            }
        } catch (_) { /* ignore */ }

        // Only run the silent <audio loop> element on iOS (to play Web Audio when the iPhone hardware mute switch is on);
        // on Android (e.g. Pixel), latencyHint:'playback' already uses the media stream and avoiding an 8kHz 1s loop eliminates resampler/seek ticks!
        if (isIosAudioPlatform()) {
            const focusAudio = getOrCreateAudioFocusElement();
            if (focusAudio && focusAudio.paused) {
                const p = focusAudio.play();
                if (p && typeof p.catch === 'function') {
                    p.catch(() => { /* ignore autoplay policy if outside gesture */ });
                }
            }
        }
        startBluetoothKeepAlive();
        try {
            if ('mediaSession' in navigator) {
                configureMediaSessionHandlers();
                if (typeof MediaMetadata === 'function') {
                    navigator.mediaSession.metadata = new MediaMetadata({
                        title: state.scoreTitle || 'PYP Rehearsal Score',
                        artist: 'PYP — Prepare Your Part',
                        album: 'Score Rehearsal',
                    });
                }
                navigator.mediaSession.playbackState = 'playing';
            }
        } catch (_) { /* ignore */ }
    }

    function releaseOsAudioFocus() {
        stopBluetoothKeepAlive();
        try {
            if (state.focusAudioEl && !state.focusAudioEl.paused) {
                state.focusAudioEl.pause();
            }
        } catch (_) { /* ignore */ }

        try {
            if ('mediaSession' in navigator) {
                navigator.mediaSession.playbackState = 'paused';
            }
        } catch (_) { /* ignore */ }
    }

    /**
     * Automatically wakes up the Web Audio context if it was suspended or interrupted by another app,
     * OS notification, or a USB / Bluetooth audio output route change.
     */
    async function keepAudioContextAlive(rebindDefaultSink = false) {
        if (!state.audioInitialized) return;
        const rawCtx = getRawAudioContext();
        if (!rawCtx) return;

        if (!rebindDefaultSink && rawCtx.state === 'running' && getToneContext()?.state === 'running') {
            return;
        }

        try {
            if (rebindDefaultSink && typeof rawCtx.setSinkId === 'function') {
                await rawCtx.setSinkId('');
            }
        } catch (_) { /* ignore sink rebind error */ }

        try {
            if (rawCtx.state === 'suspended' || rawCtx.state === 'interrupted') {
                await rawCtx.resume();
            }
            if (typeof Tone.start === 'function' && getToneContext()?.state !== 'running') {
                await Tone.start();
            }
        } catch (_) { /* ignore */ }

        if (state.isPlaying) {
            claimOsAudioFocus();
            if (getToneTransport().state !== 'started') {
                try {
                    getToneTransport().start(Tone.now());
                } catch (_) { /* ignore */ }
            }
        }
    }

    function bindAudioDeviceAndContextRecovery() {
        if (state.audioRecoveryBound) return;
        state.audioRecoveryBound = true;

        const rawCtx = getRawAudioContext();
        if (rawCtx && typeof rawCtx.addEventListener === 'function') {
            rawCtx.addEventListener('statechange', () => {
                if (state.isPlaying && (rawCtx.state === 'suspended' || rawCtx.state === 'interrupted')) {
                    keepAudioContextAlive(false);
                }
            });
        }

        // Handle USB DAC / headset & Bluetooth headphone hot-plugging without audio dropouts
        if (navigator.mediaDevices && typeof navigator.mediaDevices.addEventListener === 'function') {
            navigator.mediaDevices.addEventListener('devicechange', () => {
                if (state.audioInitialized) {
                    keepAudioContextAlive(true);
                }
            });
        }

        document.addEventListener('visibilitychange', () => {
            if (!document.hidden && state.isPlaying) {
                keepAudioContextAlive(false);
                requestScreenWakeLock();
                // Re-anchor frame timer and snap visual cursor/camera to live transport position upon returning to tab
                state.lastFrameTime = performance.now();
                const audibleTicks = getAudibleTransportTicks();
                state.currentTicks = audibleTicks;
                state.smoothTicks = audibleTicks;
                state.smoothedTickDrift = 0;
                const targetStep = getStepIndexAtTicks(audibleTicks);
                moveCursorToStep(targetStep);
                updateCameraForTicks(audibleTicks, 0, true);
                updateTimelineReadout(audibleTicks);
            }
        });

        // Background-tab transport watchdog: ensures A-B loops, Melisma Trainer, mid-score tempo changes,
        // and end-of-piece stopping continue working even when requestAnimationFrame is paused in a background tab or locked screen
        if (!state.bgLoopWatchdogId) {
            state.bgLoopWatchdogId = window.setInterval(() => {
                if (!state.isPlaying || !document.hidden) return;
                const audibleTicks = getAudibleTransportTicks();

                if (state.loopEnabled && state.barData.length > 0) {
                    const { startTicks, endTicks } = getLoopBoundsTicks();
                    if (audibleTicks >= endTicks - 2) {
                        if (state.melismaTrainerEnabled) {
                            advanceMelismaTrainerOnLoopWrap();
                        }
                        jumpTransportWhilePlaying(startTicks);
                        return;
                    }
                }

                if (audibleTicks >= state.totalMusicalTicks) {
                    stopAtEndOfPiece();
                    return;
                }

                const currentBaseBpm = getBaseBpmAtTicks(audibleTicks);
                if (currentBaseBpm !== state.activeBarBaseBpm) {
                    state.activeBarBaseBpm = currentBaseBpm;
                    updateTempoReadoutUI();
                }
            }, 75);
        }

        window.addEventListener('focus', () => {
            if (state.isPlaying) {
                keepAudioContextAlive(false);
            }
        });
    }

    async function ensureAudioReady() {
        // Ultra-fast synchronous path when audio is already unlocked and part nodes exist!
        const rawCtxNow = getRawAudioContext();
        const partsNow = Object.values(state.parts);
        if (
            state.audioInitialized &&
            rawCtxNow &&
            rawCtxNow.state === 'running' &&
            partsNow.length > 0 &&
            partsNow.every((p) => p.instrument && p.gainNode)
        ) {
            // Upgrade any temporary fallback synths if background sample decoding finished since last check
            buildAllPartInstrumentsImmediate({ forceRebuild: false });
            return true;
        }

        if (state.audioReadyPromise) return state.audioReadyPromise;
        state.isLoadingAudio = true;
        updatePlayPauseButtonUI();

        state.audioReadyPromise = (async () => {
            try {
                try {
                    if (navigator.audioSession) {
                        navigator.audioSession.type = 'playback';
                    }
                } catch (_) { /* ignore */ }

                initMobilePlaybackAudioContextOnce();
                const isMob = isMobileAudioPlatform();
                if (!state.audioInitialized) {
                    await Tone.start();
                    try {
                        const ctx = typeof Tone.getContext === 'function' ? Tone.getContext() : Tone.context;
                        if (ctx && typeof ctx.lookAhead === 'number') {
                            ctx.lookAhead = isMob ? 0.14 : 0.08;
                            if (isMob) ctx.updateInterval = 0.025;
                        }
                    } catch (_) { /* ignore */ }
                    ensureMasterAudioChain();
                    state.audioInitialized = true;
                    bindAudioDeviceAndContextRecovery();
                } else {
                    await keepAudioContextAlive(false);
                }

                // Wait briefly for in-flight background sample preloads so decoding doesn't compete with active playback on mobile CPUs
                const partsList = Object.values(state.parts);
                const anyMissingBuffer = partsList.some((p) => {
                    const pid = p.patchId || 'piano';
                    const def = INSTRUMENT_CATALOG[pid];
                    return def?.urls && !state.instrumentBuffers[pid] && !state.instrumentFailed[pid];
                });

                if (anyMissingBuffer) {
                    const isFirefox = /Firefox|FxiOS/i.test(navigator.userAgent || '');
                    const waitMs = isFirefox ? (isMob ? 2600 : 1200) : (isMob ? 450 : 180);
                    const bgPreload = preloadRequiredInstrumentBuffers();
                    await Promise.race([
                        bgPreload,
                        new Promise((resolve) => window.setTimeout(resolve, waitMs)),
                    ]);
                }

                buildAllPartInstrumentsImmediate({ forceRebuild: false });
                applyMasterVolume();
                return true;
            } catch (err) {
                console.error('[PYP] Failed to initialize audio:', err);
                toast('Audio initialization failed. Try clicking Play again.', 'error');
                return false;
            } finally {
                state.isLoadingAudio = false;
                state.audioReadyPromise = null;
                updatePlayPauseButtonUI();
            }
        })();

        return state.audioReadyPromise;
    }

    // ===========================================
    // NOTE HIGHLIGHTING & CLICK AUDITIONING
    // ===========================================

    function clearAllNoteHighlights() {
        for (const el of state.highlightedElements) {
            if (el && el.classList) {
                el.classList.remove('note-highlighted', 'note-highlighted-part');
            }
        }
        state.highlightedElements.clear();
    }

    function applyNoteHighlightClass(svgEl) {
        if (!svgEl || !svgEl.classList) return;
        const partId = svgEl.dataset?.partId;
        const isPartHighlighted = Boolean(partId && state.parts[partId]?.highlighted);
        svgEl.classList.remove('note-highlighted', 'note-highlighted-part');
        svgEl.classList.add(isPartHighlighted ? 'note-highlighted-part' : 'note-highlighted');
        state.highlightedElements.add(svgEl);
    }

    function refreshActiveNoteHighlightColors() {
        for (const svgEl of state.highlightedElements) {
            applyNoteHighlightClass(svgEl);
        }
    }

    function highlightStepNotes(stepIdx, specificSvgEl = null) {
        clearAllNoteHighlights();
        if (specificSvgEl && specificSvgEl.classList) {
            applyNoteHighlightClass(specificSvgEl);
            return;
        }
        const step = state.cursorSteps[stepIdx];
        if (!step || !step.svgNotes) return;
        for (const svgEl of step.svgNotes) {
            applyNoteHighlightClass(svgEl);
        }
    }

    async function auditionNotesList(noteItems, { maxDurationWhole = null } = {}) {
        const items = Array.isArray(noteItems) ? noteItems.filter(Boolean) : (noteItems ? [noteItems] : []);
        if (!items.length || state.isPlaying) return;

        const seq = ++state.auditionSequenceId;
        clearPendingAuditionTimers();
        if (state.audioInitialized) {
            cutOffAllInstruments(Tone.now());
        }

        const ready = await ensureAudioReady();
        if (!ready || state.isPlaying || seq !== state.auditionSequenceId) return;

        clearPendingAuditionTimers();
        const now = Tone.now();
        cutOffAllInstruments(now);

        const isSinglePart = new Set(items.map((n) => n.partId)).size === 1;
        const baseBpm = getBaseBpmAtTicks(items[0].ticks);
        const liveBpm = Math.max(10, baseBpm * (state.tempoPercent / 100));
        const secPerWhole = (60 / liveBpm) * 4;
        // Start slightly after the 12ms cutoff fade so previous and next voices never overlap
        const attackTime = now + 0.015;
        let maxDurationSec = 0.14;

        for (const noteItem of items) {
            const part = state.parts[noteItem.partId] || Object.values(state.parts)[0];
            if (!part || !part.instrument) continue;

            // Ensure a targeted single part is audible even if the user muted it in the mixer
            if (isSinglePart && part.gainNode && part.gainNode.gain.value < 0.15) {
                const auditionGain = Math.max(0.8, volumePercentToGain(part.volume || CONFIG.DEFAULT_PART_VOLUME));
                part.gainNode.gain.setValueAtTime(auditionGain, attackTime);
            }

            const freqHz = state.concertPitchHz * Math.pow(2, (noteItem.midi - 69) / 12);
            const def = INSTRUMENT_CATALOG[part.patchId] || INSTRUMENT_CATALOG.piano;
            const durFactor = def.durationFactor ?? 0.95;
            const rawDurWhole = noteItem.durationWhole || 0.25;
            const cappedDurWhole = (typeof maxDurationWhole === 'number' && maxDurationWhole > 0)
                ? Math.min(rawDurWhole, maxDurationWhole)
                : rawDurWhole;
            const durationSec = Math.max(0.14, Math.min(4.0, cappedDurWhole * secPerWhole * durFactor));
            if (durationSec > maxDurationSec) {
                maxDurationSec = durationSec;
            }

            try {
                // Use triggerAttack + cancellable release timer instead of triggerAttackRelease so
                // Tone.Sampler keeps active sources tracked in _activeSources and cutOffAllInstruments()
                // can cleanly silence them immediately when cycling notes with Shift+Left/Right.
                if (typeof part.instrument.triggerAttack === 'function' && typeof part.instrument.triggerRelease === 'function') {
                    part.instrument.triggerAttack(freqHz, attackTime, 0.85);
                    // Track newly created Tone.Sampler ToneBufferSource(s) so cutOffAllInstruments()
                    // can silence them in 12ms even if they already entered their natural release tail
                    if (part.instrument._activeSources && typeof part.instrument._activeSources.forEach === 'function') {
                        try {
                            part.instrument._activeSources.forEach((sourceList) => {
                                if (Array.isArray(sourceList)) {
                                    for (const src of sourceList) {
                                        if (src && !state.activeAuditionSources.includes(src)) {
                                            state.activeAuditionSources.push(src);
                                        }
                                    }
                                }
                            });
                        } catch (_) { /* ignore */ }
                    }
                    const releaseTid = window.setTimeout(() => {
                        if (seq !== state.auditionSequenceId || state.isPlaying) return;
                        try {
                            part.instrument.triggerRelease(freqHz, Tone.now());
                        } catch (_) { /* ignore */ }
                    }, Math.round((durationSec + 0.015) * 1000));
                    state.auditionReleaseTimers.push(releaseTid);
                } else {
                    part.instrument.triggerAttackRelease(freqHz, durationSec, attackTime, 0.85);
                }
            } catch (err) {
                console.warn('[PYP] Audition note trigger error:', err);
            }
        }

        state.auditionRestoreTimer = window.setTimeout(() => {
            state.auditionRestoreTimer = null;
            if (!state.isPlaying && seq === state.auditionSequenceId) {
                applyAllPartGains(false);
            }
        }, Math.round((maxDurationSec + 0.015) * 1000) + 60);
    }

    async function auditionClickedNote(noteItem) {
        if (!noteItem) return;
        // Mouse-clicked notes should never sound longer than a quarter note (0.25 whole notes)
        await auditionNotesList([noteItem], { maxDurationWhole: 0.25 });
    }

    // ===========================================
    // TONE.PART SCHEDULING (TICK-INVARIANT!)
    // ===========================================

    function disposeToneParts() {
        if (state.tempoPart) {
            try {
                state.tempoPart.stop(0);
                state.tempoPart.clear();
                state.tempoPart.dispose();
            } catch (_) { /* ignore */ }
            state.tempoPart = null;
        }
        if (state.playbackPart) {
            try {
                state.playbackPart.stop(0);
                state.playbackPart.clear();
                state.playbackPart.dispose();
            } catch (_) { /* ignore */ }
            state.playbackPart = null;
        }
        if (state.metronomePart) {
            try {
                state.metronomePart.stop(0);
                state.metronomePart.clear();
                state.metronomePart.dispose();
            } catch (_) { /* ignore */ }
            state.metronomePart = null;
        }
    }

    function scheduleToneParts() {
        disposeToneParts();

        if (!state.notes.length) return;

        // 1. Schedule sample-accurate Transport BPM transitions BEFORE note events so
        //    beat 1 of every new section / post-rest tempo change runs at the exact new BPM
        //    with zero lookAhead lag.
        if (Array.isArray(state.tempoEvents) && state.tempoEvents.length > 0) {
            const tempoPartEvents = state.tempoEvents.map((te) => ({
                time: `${te.ticks}i`,
                ticks: te.ticks,
                bpm: te.bpm,
            }));

            state.tempoPart = new Tone.Part((audioTime, ev) => {
                const effBpm = Math.max(10, ev.bpm * (state.tempoPercent / 100));
                try {
                    getToneTransport().bpm.setValueAtTime(effBpm, audioTime);
                } catch (_) {
                    getToneTransport().bpm.value = effBpm;
                }
                if (typeof getToneDraw()?.schedule === 'function') {
                    getToneDraw().schedule(() => {
                        if (state.isPlaying) {
                            state.activeBarBaseBpm = ev.bpm;
                            updateTempoReadoutUI();
                        }
                    }, audioTime);
                }
            }, tempoPartEvents);

            state.tempoPart.start(0);
            state.tempoPart.loop = false;
        }

        // 2. Schedule every note on exact musical ticks ("${ticks}i") — 100% invariant to live BPM changes!
        const partEvents = state.notes.map((n) => ({
            time: `${n.ticks}i`,
            ticks: n.ticks,
            midi: n.midi,
            durationWhole: n.durationWhole,
            partId: n.partId,
            velocity: n.velocity,
        }));

        const isMobAudio = isMobileAudioPlatform();

        state.playbackPart = new Tone.Part((audioTime, ev) => {
            if (state.masterMuted || state.masterVolume <= 0) return;
            const part = state.parts[ev.partId];
            if (!part || !part.instrument || part.muted || part.volume <= 0) return;

            let anySoloed = false;
            let anyHighlighted = false;
            for (const pid in state.parts) {
                const p = state.parts[pid];
                if (p) {
                    if (p.soloed) anySoloed = true;
                    if (p.highlighted) anyHighlighted = true;
                }
            }
            if (anySoloed && !part.soloed) return;

            // High runaway-only voice guard on mobile (never clips normal desktop-quality sustains)
            if (isMobAudio && part.instrument._activeSources && typeof part.instrument._activeSources.forEach === 'function') {
                const maxVoices = 12;
                let activeCount = 0;
                let oldestSrc = null;
                part.instrument._activeSources.forEach((arr) => {
                    if (Array.isArray(arr)) {
                        for (let k = 0; k < arr.length; k++) {
                            const s = arr[k];
                            if (s && s.state !== 'stopped') {
                                activeCount++;
                                if (!oldestSrc) oldestSrc = s;
                            }
                        }
                    }
                });
                if (activeCount >= maxVoices && oldestSrc) {
                    try { oldestSrc.fadeOut = 0.020; } catch (_) { /* ignore */ }
                    try { oldestSrc.stop(audioTime + 0.004); } catch (_) { /* ignore */ }
                }
            }

            const def = INSTRUMENT_CATALOG[part.patchId] || INSTRUMENT_CATALOG.piano;

            // Live concert pitch frequency (supports real-time 440Hz / 415Hz switching!)
            const freqHz = state.concertPitchHz * Math.pow(2, (ev.midi - 69) / 12);

            // Exact segment-integrated note duration at ev.ticks (immune to lookAhead BPM lag at tempo transitions
            // and accurate across notes tied over tempo changes!)
            const durFactor = def.durationFactor ?? 0.95;
            const rawDurSec = computeNoteDurationSeconds(ev.ticks, ev.durationWhole, state.tempoPercent / 100);
            const durationSec = Math.max(0.05, rawDurSec * durFactor);

            // Enhance articulation contrast when a part is highlighted ('H'),
            // and gently tame ultra-fast 32nd/64th-note written-out trills & timpani rolls so overlapping release tails don't clip
            const rapidOrnamentScale = ev.durationWhole <= 0.035 ? 0.68 : 1.0;
            const noteVel = (part.highlighted
                ? Math.min(0.95, ev.velocity * 1.10)
                : (anyHighlighted ? ev.velocity * 0.70 : ev.velocity * 0.88)) * rapidOrnamentScale;

            try {
                part.instrument.triggerAttackRelease(freqHz, durationSec, audioTime, noteVel);
            } catch (err) {
                console.warn('[PYP] Note trigger error:', err);
            }
        }, partEvents);

        state.playbackPart.start(0);
        state.playbackPart.loop = false;

        // Schedule Metronome clicks on exact musical beat ticks
        if (state.metronomeBeats.length > 0) {
            const metroEvents = state.metronomeBeats.map((b) => ({
                time: `${b.ticks}i`,
                isDownbeat: b.isDownbeat,
            }));

            state.metronomePart = new Tone.Part((audioTime, ev) => {
                if (!state.metronomeEnabled || !state.metronomeSynth) return;
                try {
                    if (typeof state.metronomeSynth.triggerWoodblock === 'function') {
                        state.metronomeSynth.triggerWoodblock(Boolean(ev.isDownbeat), audioTime, 1.0);
                    } else {
                        const clickFreq = ev.isDownbeat ? 1180 : 820;
                        const clickVel = ev.isDownbeat ? 0.9 : 0.5;
                        state.metronomeSynth.triggerAttackRelease(clickFreq, 0.03, audioTime, clickVel);
                    }
                } catch (_) { /* ignore */ }
            }, metroEvents);

            state.metronomePart.start(0);
            state.metronomePart.loop = false;
        }
    }

    /**
     * Reuses the already-built Tone.Part instances on seek/skip (<0.1ms) instead of disposing and
     * rebuilding 15,000+ timeline events. Uses cancel(0) + start(0) rather than stop(0) so Tone.Part's
     * TimelineState at time 0 never gets stuck in a 'stopped' state.
     */
    function ensureTonePartsScheduled() {
        if (!state.playbackPart) {
            scheduleToneParts();
            return;
        }
        try {
            if (state.tempoPart && state.tempoPart.state !== 'started') {
                state.tempoPart.cancel(0);
                state.tempoPart.start(0);
            }
            if (state.playbackPart.state !== 'started') {
                state.playbackPart.cancel(0);
                state.playbackPart.start(0);
            }
            if (state.metronomePart && state.metronomePart.state !== 'started') {
                state.metronomePart.cancel(0);
                state.metronomePart.start(0);
            }
        } catch (_) {
            scheduleToneParts();
        }
    }

    // ===========================================
    // OSMD SCORE EXTRACTION & CURSOR STEP MAP
    // ===========================================

    const CURSOR_MODES = [
        { id: 'thin-line', label: 'Thin Line', mobileLabel: 'Cursor: Thin Line' },
        { id: 'thick-line', label: 'Thick Line', mobileLabel: 'Cursor: Thick Line' },
        { id: 'highlight-bar', label: 'Highlight Bar', mobileLabel: 'Cursor: Highlight Bar' },
        { id: 'measure-fill', label: 'Measure Fill', mobileLabel: 'Cursor: Measure Fill' },
    ];
    const VALID_CURSOR_MODE_IDS = new Set(CURSOR_MODES.map((m) => m.id));

    function getCurrentCursorType() {
        const raw = dom.cursorTypeSelect ? String(dom.cursorTypeSelect.value || '') : '';
        if (VALID_CURSOR_MODE_IDS.has(raw)) return raw;
        return 'thin-line';
    }

    function isLineCursorMode(mode = getCurrentCursorType()) {
        return mode === 'thin-line' || mode === 'thick-line';
    }

    function getLineCursorMetrics(mode = getCurrentCursorType()) {
        if (mode === 'thick-line') {
            return { width: 8, xOffset: -2.5, className: 'cursor-thick-line' };
        }
        return { width: 3, xOffset: 0, className: 'cursor-thin-line' };
    }

    function hideNativeOsmdCursor() {
        const cursor = state.osmd?.cursor;
        if (!cursor) return;
        try { cursor.hide(); } catch (_) { /* ignore */ }
        if (cursor.cursorElement) {
            cursor.cursorElement.style.display = 'none';
            cursor.cursorElement.style.visibility = 'hidden';
        }
    }

    function getScoreCursorElement() {
        const box = dom.scoreDisplayArea;
        const inner = box ? (box.querySelector('.osmd-score-inner') || box) : null;
        if (!inner) return null;
        let el = inner.querySelector(':scope > .pyp-score-cursor');
        if (!el) {
            el = document.createElement('div');
            el.id = 'pypScoreCursor';
            el.className = 'pyp-score-cursor cursor-thin-line';
            el.setAttribute('aria-hidden', 'true');
            inner.appendChild(el);
        }
        return el;
    }

    /**
     * Measures exact visible-system vertical bounds (top visible staff line minus a slight margin
     * down to bottom visible staff line plus a slight margin) and exact VexFlow barline X bounds
     * for every measure in both Continuous View and Page View.
     */
    function syncCursorBoundsToRenderedSystems() {
        const osmd = state.osmd;
        const box = dom.scoreDisplayArea;
        const inner = box ? (box.querySelector('.osmd-score-inner') || box) : null;
        const pages = osmd?.GraphicSheet?.MusicPages;
        if (!osmd || !inner || !Array.isArray(pages) || !pages.length || !state.cursorSteps.length) {
            return;
        }

        const getMapper = buildPageCoordinateMappers(inner, getEffectiveOsmdZoom());
        const measureSystemMap = new Map();

        for (let pIdx = 0; pIdx < pages.length; pIdx++) {
            const page = pages[pIdx];
            const mapper = getMapper(pIdx);
            const systems = page?.MusicSystems || [];
            for (let sIdx = 0; sIdx < systems.length; sIdx++) {
                const sys = systems[sIdx];
                const staffLines = sys?.StaffLines || [];
                if (!staffLines.length) continue;

                let minTopPx = Infinity;
                let maxBotPx = -Infinity;
                let staffHSum = 0;
                let staffHCount = 0;
                const sysMeasureX = new Map();

                for (let lIdx = 0; lIdx < staffLines.length; lIdx++) {
                    const sl = staffLines[lIdx];
                    if (!sl) continue;
                    const inst = sl.ParentStaff?.ParentInstrument;
                    const partId = inst ? (inst.IdString || `part_${inst.Id ?? 0}`) : null;
                    if (partId && state.parts[partId]?.hidden) continue;
                    if (inst && inst.Visible === false) continue;

                    const rect = measureStaffLineRect(sl, mapper);
                    if (rect) {
                        if (rect.topLinePx < minTopPx) minTopPx = rect.topLinePx;
                        if (rect.bottomLinePx > maxBotPx) maxBotPx = rect.bottomLinePx;
                        staffHSum += rect.staffHeightPx;
                        staffHCount++;
                    }

                    const measures = sl.Measures || [];
                    for (let m = 0; m < measures.length; m++) {
                        const gm = measures[m];
                        if (!gm || gm.isReducedToMultiRest) continue;
                        const srcIdx = typeof gm.parentSourceMeasure?.measureListIndex === 'number'
                            ? gm.parentSourceMeasure.measureListIndex
                            : (typeof gm.MeasureNumber === 'number' ? gm.MeasureNumber - 1 : -1);
                        if (srcIdx < 0) continue;

                        let mStartX = null;
                        let mEndX = null;
                        const st = gm.stave;
                        if (st && typeof st.getX === 'function' && typeof st.getWidth === 'function') {
                            const sx = st.getX();
                            const sw = st.getWidth();
                            if (Number.isFinite(sx) && Number.isFinite(sw) && sw > 1) {
                                mStartX = mapper.vfToLocalX(sx);
                                mEndX = mapper.vfToLocalX(sx + sw);
                            }
                        }
                        if (mStartX === null || mEndX === null) {
                            const pos = gm.PositionAndShape?.AbsolutePosition;
                            const size = gm.PositionAndShape?.Size;
                            if (pos && size && size.width > 0.01) {
                                mStartX = mapper.osmdToLocalX(pos.x);
                                mEndX = mapper.osmdToLocalX(pos.x + size.width);
                            }
                        }
                        if (mStartX !== null && mEndX !== null && mEndX > mStartX) {
                            const cur = sysMeasureX.get(srcIdx);
                            if (!cur) {
                                sysMeasureX.set(srcIdx, { minX: mStartX, maxX: mEndX });
                            } else {
                                if (mStartX < cur.minX) cur.minX = mStartX;
                                if (mEndX > cur.maxX) cur.maxX = mEndX;
                            }
                        }
                    }
                }

                if (!Number.isFinite(minTopPx) || !Number.isFinite(maxBotPx) || maxBotPx <= minTopPx) {
                    continue;
                }

                const avgStaffH = staffHCount > 0 ? (staffHSum / staffHCount) : 32;
                const marginPx = Math.max(6, Math.min(18, avgStaffH * 0.35));
                const sysTopY = Math.max(0, minTopPx - marginPx);
                const sysHeight = Math.max(24, (maxBotPx - minTopPx) + marginPx * 2);

                sysMeasureX.forEach((mx, mIdx) => {
                    measureSystemMap.set(mIdx, {
                        y: sysTopY,
                        height: sysHeight,
                        startX: mx.minX,
                        endX: mx.maxX,
                    });
                });
            }
        }

        if (!measureSystemMap.size) return;

        // Propagate head-measure bounds to absorbed multi-measure rest bars
        const totalSourceMeasures = osmd.GraphicSheet?.MeasureList?.length || 0;
        let lastVisibleBounds = null;
        for (let mIdx = 0; mIdx < totalSourceMeasures; mIdx++) {
            const b = measureSystemMap.get(mIdx);
            if (b) {
                lastVisibleBounds = b;
            } else if (lastVisibleBounds) {
                measureSystemMap.set(mIdx, lastVisibleBounds);
            }
        }

        for (let i = 0; i < state.cursorSteps.length; i++) {
            const s = state.cursorSteps[i];
            const mb = measureSystemMap.get(s.measureIndex);
            if (!mb) continue;
            s.y = mb.y;
            s.height = mb.height;
            s.measureStartX = mb.startX;
            s.measureEndX = mb.endX;
        }

        state._camMetricsCache = null;
        state._pinnedLayoutDirty = true;
    }

    function computeScoreCursorGeometry(stepIdx, interpX, mode = getCurrentCursorType()) {
        const steps = state.cursorSteps;
        const curr = steps[stepIdx] || steps[state.currentStepIndex] || steps[0];
        if (!curr) return null;

        const top = Math.max(0, curr.y || 0);
        const height = Math.max(24, curr.height || 60);

        if (mode === 'thin-line' || mode === 'thick-line') {
            const metrics = getLineCursorMetrics(mode);
            const x = typeof interpX === 'number' ? interpX : curr.x;
            return {
                left: x + metrics.xOffset,
                top,
                width: metrics.width,
                height,
                className: metrics.className,
            };
        }

        const startX = typeof curr.measureStartX === 'number' ? curr.measureStartX : Math.max(0, curr.x - 4);
        const endX = typeof curr.measureEndX === 'number' && curr.measureEndX > startX + 4
            ? curr.measureEndX
            : (startX + 40);

        if (mode === 'highlight-bar') {
            return {
                left: startX,
                top,
                width: Math.max(12, endX - startX),
                height,
                className: 'cursor-highlight-bar',
            };
        }

        // 'measure-fill': fills from the left barline across the measure note by note
        const effZoom = getEffectiveOsmdZoom();
        const nextStep = steps[stepIdx + 1];
        const sameBarNext = Boolean(
            nextStep &&
            (
                (nextStep.measureIndex === curr.measureIndex && nextStep.playBarIndex === curr.playBarIndex) ||
                (curr.isMultiRest && Math.abs((nextStep.measureStartX ?? -1) - startX) < 1 && Math.abs((nextStep.measureEndX ?? -1) - endX) < 1)
            ) &&
            nextStep.x > curr.x + 0.5
        );

        let fillRightX;
        if (sameBarNext) {
            const padPastNote = Math.max(7, 12 * effZoom);
            const cappedBeforeNext = Math.max(curr.x + Math.max(4, 4.5 * effZoom), Math.min(curr.x + padPastNote, nextStep.x - 1));
            fillRightX = Math.min(endX, Math.max(startX + 8, cappedBeforeNext));
        } else {
            // Final note/step of the measure completes the full bar up to the right barline
            fillRightX = endX;
        }

        return {
            left: startX,
            top,
            width: Math.max(8, fillRightX - startX),
            height,
            className: 'cursor-measure-fill',
        };
    }

    function renderScoreCursorElement(stepIdx, interpX, mode = getCurrentCursorType()) {
        const el = getScoreCursorElement();
        if (!el || !state.scoreLoaded || !state.cursorSteps.length) return;
        const geom = computeScoreCursorGeometry(stepIdx, interpX, mode);
        if (!geom) return;

        const targetClass = `pyp-score-cursor ${geom.className}`;
        if (el.className !== targetClass) {
            el.className = targetClass;
        }
        el.hidden = false;
        el.style.left = `${geom.left.toFixed(2)}px`;
        el.style.top = `${geom.top.toFixed(2)}px`;
        el.style.width = `${geom.width.toFixed(2)}px`;
        el.style.height = `${geom.height.toFixed(2)}px`;
    }

    function applyCursorStyle() {
        hideNativeOsmdCursor();
        const mode = getCurrentCursorType();
        state._camMetricsCache = null;
        state._pinnedLayoutDirty = true;

        const mobCursorSel = document.getElementById('mobCursorSelect');
        if (mobCursorSel && mobCursorSel.value !== mode) {
            mobCursorSel.value = mode;
        }

        if (!isLineCursorMode(mode) && state._pinnedPlayheadActive) {
            hidePinnedPlayhead(false);
        }

        if (dom.pinnedPlayheadLine) {
            const metrics = getLineCursorMetrics(mode);
            dom.pinnedPlayheadLine.className = `pinned-playhead-line ${metrics.className}`;
            dom.pinnedPlayheadLine.style.width = `${metrics.width.toFixed(1)}px`;
        }

        if (state.scoreLoaded && state.cursorSteps.length > 0) {
            const liveTicks = state.isPlaying ? state.smoothTicks : state.currentTicks;
            const stepIdx = state.isPlaying ? getExactStepIndexAtTicks(liveTicks) : state.currentStepIndex;
            renderScoreCursorElement(stepIdx, getInterpolatedCursorX(liveTicks), mode);
        }
    }

    function ensureCursorZIndex() {
        const el = getScoreCursorElement();
        if (el) {
            el.style.zIndex = '5';
            el.style.pointerEvents = 'none';
        }
    }

    /**
     * Walks the rendered OSMD cursor once to build:
     * - 1-to-1 `cursorSteps` array with exact pixel coordinates (x, y, height)
     * - `notes` array (with tied notes properly merged)
     * - `barData` & `metronomeBeats`
     * - `parts` map (preserving existing mixer settings when re-rendering on zoom/view/hide toggle!)
     *
     * PERFORMANCE: Suppresses `osmd.cursor.update()` during traversal and computes coordinates directly
     * from OSMD's in-memory GraphicSheet (`MeasureList` + `GNotesUnderCursor`), eliminating ratusan/thousands
     * of synchronous `<canvas>.toDataURL()` calls and DOM layout reflows (>200x faster).
     */
    function extractScoreData(preserveMixerSettings = false, forceRebuildTimeline = false) {
        const osmd = state.osmd;
        if (!osmd || !osmd.sheet || !osmd.cursor) return;

        state.ticksPerWhole = getTicksPerWhole();
        const canFastRebuild = Boolean(
            preserveMixerSettings &&
            !forceRebuildTimeline &&
            state.barData.length > 0 &&
            state.sourceBarData.length > 0 &&
            state.allScoreNotes.length > 0 &&
            Object.keys(state.parts).length > 0
        );

        const prevParts = preserveMixerSettings ? { ...state.parts } : {};
        if (!preserveMixerSettings) {
            disposePartAudioNodes();
        }

        const nextParts = canFastRebuild ? state.parts : {};
        const notes = [];
        const cursorSteps = [];

        if (!canFastRebuild) {
            // Extract title / composer for header chip (ignore OSMD's default "Untitled Score" placeholder,
            // and prefer the file-based title when loaded from a named file/catalog entry)
            const rawTitle = (osmd.sheet.TitleString || osmd.sheet.Title?.text || '').trim();
            const isUntitledPlaceholder = !rawTitle || /^untitled(\s+score)?$/i.test(rawTitle);
            const title = isUntitledPlaceholder ? '' : rawTitle;
            const composer = (osmd.sheet.ComposerString || osmd.sheet.Composer?.text || '').trim();
            const hasCustomFileTitle = Boolean(
                state.scoreTitle &&
                state.scoreTitle !== 'Loaded Score' &&
                !/^untitled(\s+score)?$/i.test(state.scoreTitle)
            );
            if (hasCustomFileTitle) {
                state.scoreTitle = state.scoreTitle;
            } else if (title) {
                state.scoreTitle = composer ? `${title} — ${composer}` : title;
            } else {
                state.scoreTitle = 'Untitled Score';
            }
            updateScoreTitleUI();

            // Extract base tempo
            state.baseScoreBpm = osmd.sheet.DefaultStartTempoInBpm || CONFIG.DEFAULT_BPM;
            state.activeBarBaseBpm = state.baseScoreBpm;
        }

        // Extract linear written measures (sourceBarData) — always 1-to-1 with SourceMeasures
        let sourceBarData = state.sourceBarData;
        let barData = state.barData;
        let metronomeBeats = state.metronomeBeats;
        const sourceMeasures = osmd.sheet.SourceMeasures || [];

        if (!canFastRebuild) {
            sourceBarData = [];
            barData = [];
            metronomeBeats = [];
            let runningBpm = state.baseScoreBpm;
            let prevOsmdBpm = 0;
            const xmlTempoByMeasure = new Map();
            if (Array.isArray(state.rawXmlTempoEvents)) {
                for (const te of state.rawXmlTempoEvents) {
                    if (!xmlTempoByMeasure.has(te.measureIndex)) xmlTempoByMeasure.set(te.measureIndex, []);
                    xmlTempoByMeasure.get(te.measureIndex).push(te);
                }
            }

            for (let i = 0; i < sourceMeasures.length; i++) {
                const m = sourceMeasures[i];
                const osmdBpm = (m.TempoInBPM && m.TempoInBPM > 0) ? m.TempoInBPM : 0;
                const osmdChanged = osmdBpm > 0 && (i === 0 || osmdBpm !== prevOsmdBpm);
                if (osmdBpm > 0) prevOsmdBpm = osmdBpm;

                const xmlEvents = (xmlTempoByMeasure.get(i) || []).slice().sort((a, b) => a.offsetWhole - b.offsetWhole);
                const xmlStartEvent = xmlEvents.find((e) => e.offsetWhole <= 0.001);
                const barTempoChanges = [];

                if (xmlStartEvent) {
                    runningBpm = xmlStartEvent.bpm;
                    barTempoChanges.push({ offsetWhole: 0, bpm: runningBpm });
                } else if (osmdChanged && (i === 0 || osmdBpm !== runningBpm)) {
                    runningBpm = osmdBpm;
                    barTempoChanges.push({ offsetWhole: 0, bpm: runningBpm });
                }

                const barStartBpm = runningBpm;
                for (const te of xmlEvents) {
                    if (te.offsetWhole > 0.001) {
                        runningBpm = te.bpm;
                        barTempoChanges.push({ offsetWhole: te.offsetWhole, bpm: te.bpm });
                    }
                }

                const startWhole = m.AbsoluteTimestamp?.RealValue ?? 0;
                const durWhole = m.Duration?.RealValue ?? 1;
                const startTicks = realValueToTicks(startWhole);
                const endTicks = realValueToTicks(startWhole + durWhole);

                const ts = m.ActiveTimeSignature;
                const numerator = ts?.Numerator || 4;
                const denominator = ts?.Denominator || 4;

                sourceBarData.push({
                    barNumber: m.MeasureNumber || (i + 1),
                    measureIndex: i,
                    playBarIndex: i,
                    startTicks,
                    endTicks,
                    sourceStartTicks: startTicks,
                    sourceEndTicks: endTicks,
                    durationRealValue: durWhole,
                    numerator,
                    denominator,
                    bpm: barStartBpm,
                    tempoChanges: barTempoChanges,
                    passNumber: 1,
                    totalPasses: 1,
                });
            }

            // Pre-register instruments from sheet so part order matches score order top-to-bottom
            if (osmd.sheet.Instruments) {
                const rawPartInfos = osmd.sheet.Instruments.map((inst, idx) => {
                    const partId = inst.IdString || `part_${inst.Id ?? idx}`;
                    const xmlMeta = state.rawXmlPartMeta[partId] || null;
                    const partName = (inst.Name || inst.NameLabel?.text || xmlMeta?.partName || `Part ${idx + 1}`).trim();
                    const subInst = inst.SubInstruments && inst.SubInstruments[0];

                    let hasLyrics = false;
                    try {
                        if (Array.isArray(inst.Voices)) {
                            for (const v of inst.Voices) {
                                if (Array.isArray(v.VoiceEntries)) {
                                    for (const ve of v.VoiceEntries) {
                                        if (ve.LyricsEntries && (ve.LyricsEntries.length > 0 || ve.LyricsEntries.size > 0)) {
                                            hasLyrics = true;
                                            break;
                                        }
                                    }
                                }
                                if (hasLyrics) break;
                            }
                        }
                    } catch (_) { /* ignore */ }

                    return {
                        partId,
                        name: partName,
                        xmlMeta,
                        subInstrumentName: subInst?.name || '',
                        midiInstrumentId: inst.MidiInstrumentId ?? subInst?.midiInstrumentID,
                        hasLyrics,
                        autoHiddenOnLoad: Boolean(inst._autoHiddenOnLoad),
                    };
                });

                // Disambiguate duplicate part names by appending 1, 2, 3... (e.g. "Tromba 1", "Tromba 2", "Tromba 3")
                const partNameCounts = new Map();
                for (const pInfo of rawPartInfos) {
                    const key = (pInfo.name || 'Part').trim().toLowerCase();
                    partNameCounts.set(key, (partNameCounts.get(key) || 0) + 1);
                }
                const partNameIndex = new Map();
                for (const pInfo of rawPartInfos) {
                    const baseName = (pInfo.name || 'Part').trim();
                    const key = baseName.toLowerCase();
                    if ((partNameCounts.get(key) || 0) > 1) {
                        const num = (partNameIndex.get(key) || 0) + 1;
                        partNameIndex.set(key, num);
                        pInfo.name = `${baseName} ${num}`;
                    } else {
                        pInfo.name = baseName;
                    }
                }

                rawPartInfos.forEach((pInfo) => {
                    const { partId, name: partName } = pInfo;
                    if (!nextParts[partId]) {
                        const prev = prevParts[partId];
                        const detected = detectPartInstrument(pInfo, rawPartInfos);
                        const isKeyboardPart = isHarpsichordOrPianoPart(pInfo, rawPartInfos);
                        const defaultPatch = (state.soundPreset !== 'auto' && INSTRUMENT_CATALOG[state.soundPreset])
                            ? state.soundPreset
                            : detected.patchId;

                        nextParts[partId] = {
                            id: partId,
                            name: partName,
                            volume: prev ? prev.volume : CONFIG.DEFAULT_PART_VOLUME,
                            muted: prev ? prev.muted : false,
                            soloed: prev ? prev.soloed : false,
                            highlighted: prev ? Boolean(prev.highlighted) : false,
                            centered: prev ? Boolean(prev.centered) : false,
                            hidden: prev ? Boolean(prev.hidden) : Boolean(pInfo.autoHiddenOnLoad),
                            defaultHidden: prev ? Boolean(prev.defaultHidden) : Boolean(pInfo.autoHiddenOnLoad),
                            isKeyboard: prev ? Boolean(prev.isKeyboard) : Boolean(isKeyboardPart),
                            patchId: prev ? prev.patchId : defaultPatch,
                            detectedPatchId: prev ? prev.detectedPatchId : detected.patchId,
                            isVocal: prev ? prev.isVocal : detected.isVocal,
                            roleTag: prev ? prev.roleTag : detected.roleTag,
                            isLoadingPatch: false,
                            gainNode: prev ? prev.gainNode : null,
                            filterNode: prev ? prev.filterNode : null,
                            instrument: prev ? prev.instrument : null,
                        };
                    }
                });
            }
        }

        // Precompute in-memory pixel bounds for each measure column from GraphicSheet.MeasureList,
        // grouping compactified multi-measure rests so absorbed bars interpolate smoothly across the visible multi-rest bar.
        const effZoom = getEffectiveOsmdZoom();
        const unitToPx = 10 * effZoom;
        const mList = osmd.GraphicSheet?.MeasureList || [];
        const measureBounds = new Array(mList.length);

        for (let mIdx = 0; mIdx < mList.length; mIdx++) {
            const col = mList[mIdx];
            let minY = Infinity;
            let maxY = -Infinity;
            let minX = 0;
            let width = 0;
            let hasRenderedMeasure = false;
            let multiRestCount = osmd.sheet?.SourceMeasures?.[mIdx]?.multipleRestMeasures || 0;

            if (Array.isArray(col)) {
                for (let sIdx = 0; sIdx < col.length; sIdx++) {
                    const gm = col[sIdx];
                    if (!gm || gm.isReducedToMultiRest) continue;
                    const pos = gm.PositionAndShape?.AbsolutePosition;
                    const size = gm.PositionAndShape?.Size;
                    if (!pos || !size || !(size.width > 0.01)) continue;
                    if (mIdx > 0 && pos.x <= 0.01) continue;

                    if (!hasRenderedMeasure) {
                        minX = pos.x;
                        width = size.width;
                        hasRenderedMeasure = true;
                    } else {
                        minX = Math.min(minX, pos.x);
                        width = Math.max(width, size.width);
                    }
                    if (gm.multipleRestMeasures > multiRestCount) {
                        multiRestCount = gm.multipleRestMeasures;
                    }
                    if (pos.y < minY) minY = pos.y;
                    const bot = pos.y + (size.height > 0 ? size.height : 4.0);
                    if (bot > maxY) maxY = bot;
                }
            }

            const bar = sourceBarData[mIdx];
            const barStart = bar ? bar.startTicks : 0;
            const barEnd = bar ? bar.endTicks : (barStart + state.ticksPerWhole);

            if (!hasRenderedMeasure) {
                measureBounds[mIdx] = {
                    isReduced: true,
                    isMultiRest: true,
                    xPx: 0,
                    widthPx: 0,
                    yPx: 0,
                    heightPx: 60,
                    spanStartTicks: barStart,
                    spanEndTicks: barEnd,
                };
            } else {
                measureBounds[mIdx] = {
                    isReduced: false,
                    isMultiRest: multiRestCount > 1,
                    xPx: minX * unitToPx,
                    widthPx: width * unitToPx,
                    yPx: Math.max(0, (minY - 1.0) * unitToPx),
                    heightPx: Math.max(40, (maxY - minY + 2.0) * unitToPx),
                    spanStartTicks: barStart,
                    spanEndTicks: barEnd,
                };
            }
        }

        // Link absorbed multi-measure rest bars to their visible multi-measure rest head bar
        for (let mIdx = 0; mIdx < measureBounds.length; mIdx++) {
            const head = measureBounds[mIdx];
            if (!head || head.isReduced) continue;

            let endIdx = mIdx;
            while (endIdx + 1 < measureBounds.length && measureBounds[endIdx + 1]?.isReduced) {
                endIdx++;
            }

            if (endIdx > mIdx) {
                const spanStart = sourceBarData[mIdx]?.startTicks ?? head.spanStartTicks;
                const spanEnd = sourceBarData[endIdx]?.endTicks ?? head.spanEndTicks;
                head.isMultiRest = true;
                head.spanStartTicks = spanStart;
                head.spanEndTicks = spanEnd;

                for (let k = mIdx + 1; k <= endIdx; k++) {
                    measureBounds[k] = {
                        isReduced: true,
                        isMultiRest: true,
                        xPx: head.xPx,
                        widthPx: head.widthPx,
                        yPx: head.yPx,
                        heightPx: head.heightPx,
                        spanStartTicks: spanStart,
                        spanEndTicks: spanEnd,
                    };
                }
                mIdx = endIdx;
            }
        }

        // Walk OSMD cursor once with cursor.update() suppressed (zero DOM reflows / canvas.toDataURL calls during walk!)
        osmd.cursor.show();
        const origCursorUpdate = osmd.cursor.update;
        osmd.cursor.update = () => { };

        const useRepeats = Boolean(state.repeatsEnabled && state.scoreHasRepeats);
        const playedBars = [];
        const measureVisitCounts = new Map();
        let stepIdx = 0;
        let iterGuard = 0;
        let lastExtractedRealValue = -1;
        let maxNoteEndTicks = 0;

        try {
            // Configure OSMD repetition mode (linear when OFF; unrolled with repeatPlayCount when ON)
            configureRepetitionMode(osmd);

            // On initial load or repeat rebuild (!canFastRebuild), temporarily enable all instruments during the silent walk
            // so that auto-hidden keyboard parts (Harpsichord / Piano) still have their audio notes extracted into allScoreNotes.
            if (!canFastRebuild && Array.isArray(osmd.sheet?.Instruments)) {
                osmd.sheet.Instruments.forEach((inst) => { inst.Visible = true; });
            }
            osmd.cursor.reset();

            while (!osmd.cursor.Iterator.EndReached && iterGuard < CONFIG.MAX_CURSOR_STEPS) {
                iterGuard++;
                const iter = osmd.cursor.Iterator;
                const sourceRealValue = iter.currentTimeStamp?.RealValue ?? 0;
                const realValue = useRepeats
                    ? (iter.CurrentEnrolledTimestamp?.RealValue ?? sourceRealValue)
                    : sourceRealValue;

                // Defensive guard: ensure playback timestamps are strictly monotonically increasing
                // (when repeats are ON, CurrentEnrolledTimestamp increases across back-jumps; when OFF, ignore back-jumps)
                if (
                    cursorSteps.length > 0 &&
                    ((!useRepeats && iter.backJumpOccurred) || realValue <= lastExtractedRealValue + 1e-9)
                ) {
                    osmd.cursor.next();
                    continue;
                }
                lastExtractedRealValue = realValue;

                const ticks = realValueToTicks(realValue);
                const sourceTicks = realValueToTicks(sourceRealValue);
                const measureIndex = iter.CurrentMeasureIndex ?? 0;

                // Track chronological played measure visits (unrolled when repeats ON)
                const relInMeasureRv = iter.CurrentRelativeInMeasureTimestamp?.RealValue ?? 0;
                const srcBar = sourceBarData[measureIndex] || {
                    barNumber: measureIndex + 1,
                    measureIndex,
                    startTicks: sourceTicks,
                    endTicks: sourceTicks + state.ticksPerWhole,
                    durationRealValue: 1,
                    numerator: 4,
                    denominator: 4,
                    bpm: state.baseScoreBpm,
                };
                const enrolledMeasureStartRv = useRepeats
                    ? Math.max(0, realValue - relInMeasureRv)
                    : (srcBar.startTicks / state.ticksPerWhole);
                const measureStartTicks = realValueToTicks(enrolledMeasureStartRv);
                const measureEndTicks = realValueToTicks(enrolledMeasureStartRv + (srcBar.durationRealValue || 1));

                let curPlayBar = playedBars[playedBars.length - 1];
                if (!curPlayBar || curPlayBar.measureIndex !== measureIndex || Math.abs(measureStartTicks - curPlayBar.startTicks) > 2) {
                    const existingMatch = canFastRebuild
                        ? barData.find((b) => b.measureIndex === measureIndex && Math.abs(b.startTicks - measureStartTicks) <= 4)
                        : null;
                    if (existingMatch) {
                        curPlayBar = existingMatch;
                        playedBars.push(curPlayBar);
                    } else {
                        const visitNum = (measureVisitCounts.get(measureIndex) || 0) + 1;
                        measureVisitCounts.set(measureIndex, visitNum);
                        curPlayBar = {
                            barNumber: srcBar.barNumber,
                            measureIndex,
                            playBarIndex: playedBars.length,
                            startTicks: measureStartTicks,
                            endTicks: measureEndTicks,
                            sourceStartTicks: srcBar.startTicks,
                            sourceEndTicks: srcBar.endTicks,
                            durationRealValue: srcBar.durationRealValue || 1,
                            numerator: srcBar.numerator,
                            denominator: srcBar.denominator,
                            bpm: srcBar.bpm,
                            tempoChanges: srcBar.tempoChanges || [],
                            passNumber: visitNum,
                            totalPasses: 1,
                        };
                        playedBars.push(curPlayBar);
                    }
                }

                const prevCursorStep = cursorSteps[cursorSteps.length - 1];
                const isRepeatJump = Boolean(
                    useRepeats &&
                    prevCursorStep &&
                    (
                        iter.backJumpOccurred ||
                        iter.forwardJumpOccurred ||
                        measureIndex < prevCursorStep.measureIndex ||
                        (measureIndex > prevCursorStep.measureIndex + 1 && !measureBounds[prevCursorStep.measureIndex]?.isMultiRest) ||
                        (measureIndex === prevCursorStep.measureIndex && curPlayBar.playBarIndex !== prevCursorStep.playBarIndex)
                    )
                );
                const mBounds = measureBounds[measureIndex] || {
                    isReduced: false,
                    isMultiRest: false,
                    xPx: 0,
                    widthPx: 100,
                    yPx: 0,
                    heightPx: 60,
                    spanStartTicks: 0,
                    spanEndTicks: state.ticksPerWhole,
                };

                const svgNotes = [];
                const gNoteBySource = new Map();
                const clickableNotes = [];
                let minVisibleGNoteXUnits = null;
                let minVisibleGraceXUnits = null;

                try {
                    if (typeof osmd.cursor.GNotesUnderCursor === 'function') {
                        const gNotes = osmd.cursor.GNotesUnderCursor();
                        if (gNotes) {
                            for (const gn of gNotes) {
                                const gnInst = gn?.sourceNote?.ParentVoiceEntry?.ParentVoice?.Parent;
                                const gnPartId = gnInst ? (gnInst.IdString || `part_${gnInst.Id ?? 0}`) : 'part_0';
                                const isInstVisible = !nextParts[gnPartId]?.hidden && (!gnInst || !gnInst._autoHiddenOnLoad || Boolean(nextParts[gnPartId] && !nextParts[gnPartId].hidden));
                                const svgEl = typeof gn.getSVGGElement === 'function' ? gn.getSVGGElement() : null;
                                const gnPos = gn?.PositionAndShape?.AbsolutePosition;
                                const isGraceNote = Boolean(gn?.sourceNote?.isGrace);

                                // Use the leftmost (primary stem-aligned) graphical note X among visible parts in this measure,
                                // ignoring grace notes and right-displaced chord seconds so trills/chords never jitter horizontally
                                if (
                                    !mBounds.isMultiRest &&
                                    isInstVisible &&
                                    svgEl &&
                                    gnPos &&
                                    typeof gnPos.x === 'number' &&
                                    gnPos.x > 0.01 &&
                                    (gnPos.x * unitToPx) >= (mBounds.xPx - 6)
                                ) {
                                    if (isGraceNote) {
                                        if (minVisibleGraceXUnits === null || gnPos.x < minVisibleGraceXUnits) {
                                            minVisibleGraceXUnits = gnPos.x;
                                        }
                                    } else if (minVisibleGNoteXUnits === null || gnPos.x < minVisibleGNoteXUnits) {
                                        minVisibleGNoteXUnits = gnPos.x;
                                    }
                                }

                                if (svgEl && isInstVisible) {
                                    svgEl.dataset.partId = gnPartId;
                                    svgNotes.push(svgEl);
                                }
                                if (gn && gn.sourceNote && isInstVisible) {
                                    gNoteBySource.set(gn.sourceNote, { gn, svgEl });
                                }
                            }
                        }
                    }
                } catch (_) { /* optional highlight */ }

                const chosenGNoteXUnits = minVisibleGNoteXUnits !== null ? minVisibleGNoteXUnits : minVisibleGraceXUnits;
                const rawVisibleX = chosenGNoteXUnits !== null ? ((chosenGNoteXUnits - 0.45) * unitToPx) : null;

                // Initial fallback X before per-measure anchor interpolation & sub-beat trill stabilization
                let stepX = mBounds.xPx;
                if (rawVisibleX !== null) {
                    stepX = rawVisibleX;
                } else {
                    const spanStart = mBounds.spanStartTicks;
                    const spanEnd = mBounds.spanEndTicks;
                    if (spanEnd > spanStart) {
                        const frac = Math.max(0, Math.min(1, (sourceTicks - spanStart) / (spanEnd - spanStart)));
                        const insetLeft = Math.min(mBounds.widthPx * 0.12, 14 * effZoom);
                        const usableW = Math.max(4, mBounds.widthPx - insetLeft - 4 * effZoom);
                        stepX = mBounds.xPx + insetLeft + usableW * frac;
                    }
                }

                const voiceEntries = iter.CurrentVoiceEntries;
                if (voiceEntries) {
                    for (const ve of voiceEntries) {
                        const inst = ve.ParentVoice?.Parent;
                        const partId = inst ? (inst.IdString || `part_${inst.Id ?? 0}`) : 'part_0';
                        const partName = inst ? (inst.Name || inst.NameLabel?.text || `Part ${(inst.Id ?? 0) + 1}`).trim() : 'Part 1';

                        if (!canFastRebuild && !nextParts[partId]) {
                            const prev = prevParts[partId];
                            const detected = detectPartInstrument({
                                partId,
                                name: partName,
                                xmlMeta: state.rawXmlPartMeta[partId] || null,
                                subInstrumentName: inst?.SubInstruments?.[0]?.name || '',
                                midiInstrumentId: inst?.MidiInstrumentId,
                                hasLyrics: Boolean(ve.LyricsEntries && (ve.LyricsEntries.length > 0 || ve.LyricsEntries.size > 0)),
                            });
                            const defaultPatch = (state.soundPreset !== 'auto' && INSTRUMENT_CATALOG[state.soundPreset])
                                ? state.soundPreset
                                : detected.patchId;

                            nextParts[partId] = {
                                id: partId,
                                name: partName,
                                volume: prev ? prev.volume : CONFIG.DEFAULT_PART_VOLUME,
                                muted: prev ? prev.muted : false,
                                soloed: prev ? prev.soloed : false,
                                highlighted: prev ? Boolean(prev.highlighted) : false,
                                centered: prev ? Boolean(prev.centered) : false,
                                hidden: prev ? Boolean(prev.hidden) : Boolean(inst?._autoHiddenOnLoad),
                                defaultHidden: prev ? Boolean(prev.defaultHidden) : Boolean(inst?._autoHiddenOnLoad),
                                patchId: prev ? prev.patchId : defaultPatch,
                                detectedPatchId: prev ? prev.detectedPatchId : detected.patchId,
                                isVocal: prev ? prev.isVocal : detected.isVocal,
                                roleTag: prev ? prev.roleTag : detected.roleTag,
                                isLoadingPatch: false,
                                gainNode: prev ? prev.gainNode : null,
                                filterNode: prev ? prev.filterNode : null,
                                instrument: prev ? prev.instrument : null,
                            };
                        }

                        const isPartVisible = !nextParts[partId]?.hidden;

                        for (const note of ve.Notes) {
                            if (note.isRest() || !note.Pitch || note.isGrace) continue;

                            const writtenDurationWhole = note.Length?.RealValue ?? 0;
                            if (writtenDurationWhole <= 0.0005) continue;

                            const midi = extractMidiNote(note);
                            if (midi === null) continue;

                            const isTieContinuation = Boolean(note.NoteTie && note.NoteTie.StartNote !== note);
                            let tiedDurationWhole = writtenDurationWhole;
                            if (note.NoteTie && !isTieContinuation && Array.isArray(note.NoteTie.Notes) && note.NoteTie.Notes.length > 0) {
                                tiedDurationWhole = note.NoteTie.Notes.reduce(
                                    (sum, tn) => sum + (tn.Length?.RealValue ?? 0),
                                    0
                                );
                            }

                            if (isPartVisible) {
                                const gEntry = gNoteBySource.get(note);
                                const pos = gEntry?.gn?.PositionAndShape?.AbsolutePosition;
                                const noteX = (pos && typeof pos.x === 'number') ? (pos.x * unitToPx) : (stepX + 6 * effZoom);
                                const noteY = (pos && typeof pos.y === 'number') ? (pos.y * unitToPx) : null;
                                if (gEntry?.svgEl && gEntry.svgEl.classList) {
                                    gEntry.svgEl.classList.add('pyp-clickable-note');
                                }

                                clickableNotes.push({
                                    stepIdx,
                                    ticks,
                                    midi,
                                    durationWhole: tiedDurationWhole,
                                    isTieContinuation,
                                    partId,
                                    svgEl: gEntry?.svgEl || null,
                                    noteX,
                                    noteY,
                                });
                            }

                            if (!canFastRebuild) {
                                if (isTieContinuation) {
                                    continue;
                                }
                                const durationWhole = tiedDurationWhole;

                                const noteEndTicks = ticks + realValueToTicks(durationWhole);
                                if (noteEndTicks > maxNoteEndTicks) {
                                    maxNoteEndTicks = noteEndTicks;
                                }

                                notes.push({
                                    ticks,
                                    durationWhole,
                                    midi,
                                    partId,
                                    velocity: 0.85,
                                    stepIdx,
                                });
                            }
                        }
                    }
                }

                const hitX = clickableNotes.length > 0
                    ? (clickableNotes.reduce((sum, cn) => sum + cn.noteX, 0) / clickableNotes.length)
                    : (stepX + 6 * effZoom);
                const measureStartX = mBounds.xPx;
                const measureEndX = mBounds.xPx + Math.max(4, mBounds.widthPx);

                cursorSteps.push({
                    stepIdx,
                    ticks,
                    realValue,
                    sourceRealValue,
                    measureIndex,
                    playBarIndex: curPlayBar.playBarIndex,
                    barNumber: curPlayBar.barNumber,
                    measureStartTicks: curPlayBar.startTicks,
                    measureEndTicks: curPlayBar.endTicks,
                    sourceMeasureStartTicks: curPlayBar.sourceStartTicks,
                    isMultiRest: Boolean(mBounds.isMultiRest),
                    isRepeatJump,
                    measureStartX,
                    measureEndX,
                    x: stepX,
                    rawVisibleX,
                    hitX,
                    y: mBounds.yPx,
                    height: mBounds.heightPx,
                    svgNotes,
                    clickableNotes,
                });

                osmd.cursor.next();
                stepIdx++;
            }

            stabilizeCursorStepCoordinates(cursorSteps, measureBounds, effZoom);

            osmd.cursor.reset();
        } finally {
            if (!canFastRebuild && Array.isArray(osmd.sheet?.Instruments)) {
                osmd.sheet.Instruments.forEach((inst, idx) => {
                    const pid = inst.IdString || `part_${inst.Id ?? idx}`;
                    const pObj = nextParts[pid];
                    if (pObj) inst.Visible = !pObj.hidden;
                });
            }
            osmd.cursor.update = origCursorUpdate;
        }

        // Hide OSMD's native <img> cursor permanently; our pure-DOM cursor owns rendering with exact system bounds
        hideNativeOsmdCursor();
        state.currentStepIndex = 0;

        if (!canFastRebuild) {
            // Finalize pass totals on unrolled playback bars and rebuild metronome beats to match exact playback timeline
            if (useRepeats && playedBars.length > 0) {
                for (let i = 0; i < playedBars.length; i++) {
                    const pb = playedBars[i];
                    pb.totalPasses = measureVisitCounts.get(pb.measureIndex) || 1;
                }
                barData = playedBars;
            } else {
                barData = sourceBarData;
            }

            metronomeBeats = [];
            for (let i = 0; i < barData.length; i++) {
                const b = barData[i];
                const numerator = b.numerator || 4;
                const denominator = b.denominator || 4;
                const beatWhole = (numerator === 6 || numerator === 9 || numerator === 12) && denominator === 8
                    ? 3 / 8
                    : 1 / denominator;
                const beatTicks = Math.max(1, Math.round(beatWhole * state.ticksPerWhole));
                let beatPos = b.startTicks;
                let beatIdx = 0;
                while (beatPos < b.endTicks - 2) {
                    metronomeBeats.push({
                        ticks: beatPos,
                        isDownbeat: beatIdx === 0,
                    });
                    beatPos += beatTicks;
                    beatIdx++;
                    if (beatIdx > 32) break;
                }
            }

            // Ensure any fallback-discovered parts with duplicate names are also numbered (1, 2, 3...)
            const allPartsList = Object.values(nextParts);
            const fallbackCounts = new Map();
            for (const p of allPartsList) {
                const key = (p.name || 'Part').trim().toLowerCase();
                fallbackCounts.set(key, (fallbackCounts.get(key) || 0) + 1);
            }
            const fallbackSeen = new Map();
            for (const p of allPartsList) {
                const base = (p.name || 'Part').trim();
                const key = base.toLowerCase();
                if ((fallbackCounts.get(key) || 0) > 1) {
                    const num = (fallbackSeen.get(key) || 0) + 1;
                    fallbackSeen.set(key, num);
                    p.name = `${base} ${num}`;
                }
            }

            const lastBarEnd = barData.length ? barData[barData.length - 1].endTicks : 0;
            const lastStepTick = cursorSteps.length ? cursorSteps[cursorSteps.length - 1].ticks : 0;
            state.totalMusicalTicks = Math.max(lastBarEnd, maxNoteEndTicks, lastStepTick, 1);
            state.parts = nextParts;
            state.allScoreNotes = notes;
            state.notes = state.allScoreNotes;
            state.sourceBarData = sourceBarData;
            state.barData = barData;
            state.metronomeBeats = metronomeBeats;

            // Build authoritative chronological tempo map across barData (including mid-bar XML tempo changes and unrolled repeats)
            const rawTempoTimeline = [];
            for (let i = 0; i < barData.length; i++) {
                const b = barData[i];
                const barChanges = Array.isArray(b.tempoChanges) ? b.tempoChanges : [];
                const hasStartChange = barChanges.some((c) => c.offsetWhole <= 0.001);
                if (!hasStartChange && b.bpm > 0) {
                    rawTempoTimeline.push({ ticks: b.startTicks, bpm: b.bpm });
                }
                for (const c of barChanges) {
                    const evTicks = Math.min(b.endTicks, b.startTicks + realValueToTicks(c.offsetWhole));
                    rawTempoTimeline.push({ ticks: evTicks, bpm: c.bpm });
                }
            }
            rawTempoTimeline.sort((a, b) => a.ticks - b.ticks);
            const mergedTempoEvents = [];
            for (const te of rawTempoTimeline) {
                const last = mergedTempoEvents[mergedTempoEvents.length - 1];
                if (last && Math.abs(last.ticks - te.ticks) <= 1) {
                    last.bpm = te.bpm;
                } else if (!last || Math.abs(last.bpm - te.bpm) > 0.01) {
                    mergedTempoEvents.push({ ticks: te.ticks, bpm: te.bpm });
                }
            }
            if (mergedTempoEvents.length === 0) {
                mergedTempoEvents.push({ ticks: 0, bpm: state.baseScoreBpm || CONFIG.DEFAULT_BPM });
            } else if (mergedTempoEvents[0].ticks > 0) {
                mergedTempoEvents.unshift({ ticks: 0, bpm: state.baseScoreBpm || mergedTempoEvents[0].bpm });
            }
            state.tempoEvents = mergedTempoEvents;
            state.baseScoreBpm = mergedTempoEvents[0].bpm;
            state.activeBarBaseBpm = mergedTempoEvents[0].bpm;
        }

        // Compute horizontal end X of the final played measure's barline for smooth panning through the last measure
        // (Handles D.C. al Fine ending in the middle of the sheet as well as normal final measures!)
        const lastStep = cursorSteps.length ? cursorSteps[cursorSteps.length - 1] : null;
        const lastStepX = lastStep ? lastStep.x : 0;
        let scoreEndX = lastStepX + 60;
        if (measureBounds.length > 0) {
            const finalMB = (lastStep && measureBounds[lastStep.measureIndex])
                ? measureBounds[lastStep.measureIndex]
                : measureBounds[measureBounds.length - 1];
            const rightPx = finalMB.xPx + finalMB.widthPx;
            if (rightPx > lastStepX) {
                scoreEndX = rightPx;
            }
        }
        state.scoreEndX = scoreEndX;
        state.cursorSteps = cursorSteps;
        syncCursorBoundsToRenderedSystems();
        applyCursorStyle();

        if (!preserveMixerSettings) {
            state.currentTicks = 0;
            state.smoothTicks = 0;
            const writtenBars = getWrittenBarCount();
            if (writtenBars > 0) {
                state.loopStartBar = 1;
                state.loopEndBar = Math.min(writtenBars, Math.max(2, Math.min(4, writtenBars)));
                syncLoopInputsUI();
            }
        }

        // Apply 50% horizontal padding in Continuous View
        updateContinuousHorizontalPadding(false);
        if (!preserveMixerSettings) {
            updateCameraForTicks(0, 0, true);
        }

        // Rebuild UI elements (skip full timeline bar tick DOM rebuild on visual-only re-renders)
        if (!canFastRebuild) {
            updateTempoReadoutUI();
            setupTimelineUI();
        }
        renderPartMixerUI();
        syncGlobalSoundSelectUI();
        renderStaffHighlights();
        renderStaffBarNumbers();
        renderStaffStartPartPointers();
        renderMultiRestSkipPointers();

        // Preload instrument samples in the background immediately on score load (even before first Play tap!)
        // and pre-schedule Tone.Part when audio is already unlocked so tapping Play starts in <20ms.
        if (!canFastRebuild) {
            if (state.audioInitialized) {
                if (!preserveMixerSettings) {
                    buildAllPartInstrumentsImmediate({ forceRebuild: true });
                }
                scheduleToneParts();
            }
            window.setTimeout(() => {
                preloadRequiredInstrumentBuffers();
            }, 60);
        }
    }

    function syncOsmdInstrumentVisibility() {
        if (!state.osmd || !state.osmd.sheet || !Array.isArray(state.osmd.sheet.Instruments)) return;
        state.osmd.sheet.Instruments.forEach((inst, idx) => {
            const pid = inst.IdString || `part_${inst.Id ?? idx}`;
            const partObj = state.parts[pid];
            if (partObj) {
                inst.Visible = !partObj.hidden;
            }
        });
    }

    /**
     * Stabilizes cursor X coordinates across every measure:
     * 1. When a hidden part plays 32nd/64th notes or trills while visible parts hold longer notes,
     *    interpolates missing sub-beat X coordinates between the surrounding visible notehead anchors
     *    in that measure instead of jumping back and forth to an uncalibrated measure formula.
     * 2. Across rapid sub-beat passages (16th/32nd/64th notes and written-out trills), regularizes
     *    uneven VexFlow notehead/accidental spacing into a constant-velocity trajectory anchored at beat landmarks.
     * 3. Enforces strict left-to-right monotonicity within each horizontal system row.
     */
    function stabilizeCursorStepCoordinates(cursorSteps, measureBounds, effZoom) {
        if (!Array.isArray(cursorSteps) || cursorSteps.length === 0) return;

        const fastStepTicks = Math.round(state.ticksPerWhole / 12);      // <= 16th notes / 16th triplets
        const ultraFastStepTicks = Math.round(state.ticksPerWhole / 20); // <= 32nd & 64th notes / written-out trills
        const beatWindowTicks = Math.round(state.ticksPerWhole / 4);     // 1 quarter-note beat window

        // Process contiguous measure visits (grouped by playBarIndex so 1-bar repeats don't merge passes)
        let segStart = 0;
        while (segStart < cursorSteps.length) {
            const mIdx = cursorSteps[segStart].measureIndex;
            const pbIdx = cursorSteps[segStart].playBarIndex;
            let segEnd = segStart;
            while (
                segEnd + 1 < cursorSteps.length &&
                cursorSteps[segEnd + 1].measureIndex === mIdx &&
                cursorSteps[segEnd + 1].playBarIndex === pbIdx
            ) {
                segEnd++;
            }

            const mSteps = cursorSteps.slice(segStart, segEnd + 1);
            const mBounds = measureBounds[mIdx] || {
                xPx: mSteps[0].x,
                yPx: mSteps[0].y,
                widthPx: 140,
                heightPx: mSteps[0].height,
                spanStartTicks: mSteps[0].ticks,
                spanEndTicks: mSteps[mSteps.length - 1].ticks + beatWindowTicks,
            };

            const insetLeft = Math.min(mBounds.widthPx * 0.12, 14 * effZoom);
            const defaultStartX = mBounds.xPx + insetLeft;
            const defaultEndX = mBounds.xPx + Math.max(insetLeft + 4, mBounds.widthPx - 4 * effZoom);
            // Offset sheet span ticks by this repeat pass's enrolled offset so every pass maps cleanly to [0..1]
            const enrolledOffsetTicks = (typeof mSteps[0].measureStartTicks === 'number' && typeof mSteps[0].sourceMeasureStartTicks === 'number')
                ? (mSteps[0].measureStartTicks - mSteps[0].sourceMeasureStartTicks)
                : 0;
            const spanStart = mBounds.spanStartTicks + enrolledOffsetTicks;
            const spanEnd = Math.max(spanStart + 1, mBounds.spanEndTicks + enrolledOffsetTicks);

            // 1. Collect visible notehead anchors and make them monotonically non-decreasing
            const visIndices = [];
            let runningVisX = -Infinity;
            for (let i = 0; i < mSteps.length; i++) {
                const s = mSteps[i];
                if (typeof s.rawVisibleX === 'number' && !Number.isNaN(s.rawVisibleX)) {
                    if (s.rawVisibleX < runningVisX) {
                        s.rawVisibleX = runningVisX;
                    } else {
                        runningVisX = s.rawVisibleX;
                    }
                    visIndices.push(i);
                }
            }

            if (visIndices.length === 0) {
                // Multi-measure rest or full-bar rest in visible parts: linear glide across measure
                for (let i = 0; i < mSteps.length; i++) {
                    const s = mSteps[i];
                    const frac = Math.max(0, Math.min(1, (s.ticks - spanStart) / (spanEnd - spanStart)));
                    s.x = defaultStartX + (defaultEndX - defaultStartX) * frac;
                }
            } else {
                // Anchor-based interpolation for any step where only hidden parts have notes
                const firstVisIdx = visIndices[0];
                const firstVis = mSteps[firstVisIdx];
                const leadStartX = Math.min(defaultStartX, firstVis.rawVisibleX);
                for (let i = 0; i < firstVisIdx; i++) {
                    const s = mSteps[i];
                    const denom = Math.max(1, firstVis.ticks - spanStart);
                    const frac = Math.max(0, Math.min(1, (s.ticks - spanStart) / denom));
                    s.x = leadStartX + (firstVis.rawVisibleX - leadStartX) * frac;
                }

                for (let v = 0; v < visIndices.length; v++) {
                    const curIdx = visIndices[v];
                    const curStep = mSteps[curIdx];
                    curStep.x = curStep.rawVisibleX;

                    if (v + 1 < visIndices.length) {
                        const nextIdx = visIndices[v + 1];
                        const nextStep = mSteps[nextIdx];
                        const denom = Math.max(1, nextStep.ticks - curStep.ticks);
                        for (let i = curIdx + 1; i < nextIdx; i++) {
                            const s = mSteps[i];
                            const frac = Math.max(0, Math.min(1, (s.ticks - curStep.ticks) / denom));
                            s.x = curStep.rawVisibleX + (nextStep.rawVisibleX - curStep.rawVisibleX) * frac;
                        }
                    }
                }

                const lastVisIdx = visIndices[visIndices.length - 1];
                const lastVis = mSteps[lastVisIdx];
                const tailEndX = Math.max(lastVis.rawVisibleX + 4 * effZoom, defaultEndX);
                const tailDenom = Math.max(1, spanEnd - lastVis.ticks);
                for (let i = lastVisIdx + 1; i < mSteps.length; i++) {
                    const s = mSteps[i];
                    const frac = Math.max(0, Math.min(1, (s.ticks - lastVis.ticks) / tailDenom));
                    s.x = lastVis.rawVisibleX + (tailEndX - lastVis.rawVisibleX) * frac;
                }
            }

            // 2. Sub-beat velocity regularization for rapid runs (16th/32nd/64th notes & written-out trills)
            if (mSteps.length >= 3) {
                let rStart = 0;
                while (rStart < mSteps.length - 1) {
                    if ((mSteps[rStart + 1].ticks - mSteps[rStart].ticks) > fastStepTicks) {
                        rStart++;
                        continue;
                    }
                    let rEnd = rStart + 1;
                    while (
                        rEnd + 1 < mSteps.length &&
                        (mSteps[rEnd + 1].ticks - mSteps[rEnd].ticks) <= fastStepTicks
                    ) {
                        rEnd++;
                    }

                    if (rEnd - rStart >= 2) {
                        // Select beat landmarks along the rapid run (every ~quarter note, plus endpoints)
                        const anchors = [rStart];
                        let lastAnchorTicks = mSteps[rStart].ticks;
                        for (let i = rStart + 1; i < rEnd; i++) {
                            const sinceLast = mSteps[i].ticks - lastAnchorTicks;
                            const toEnd = mSteps[rEnd].ticks - mSteps[i].ticks;
                            if (sinceLast >= beatWindowTicks && toEnd >= Math.round(beatWindowTicks * 0.5)) {
                                anchors.push(i);
                                lastAnchorTicks = mSteps[i].ticks;
                            }
                        }
                        anchors.push(rEnd);

                        // Lightly smooth interior beat landmarks so velocity doesn't kink at beat boundaries
                        if (anchors.length >= 3) {
                            const smoothedAnchorX = anchors.map((idx) => mSteps[idx].x);
                            for (let a = 1; a < anchors.length - 1; a++) {
                                const prevA = mSteps[anchors[a - 1]];
                                const currA = mSteps[anchors[a]];
                                const nextA = mSteps[anchors[a + 1]];
                                const denom = Math.max(1, nextA.ticks - prevA.ticks);
                                const frac = (currA.ticks - prevA.ticks) / denom;
                                const interpAnchorX = prevA.x + (nextA.x - prevA.x) * frac;
                                smoothedAnchorX[a] = currA.x * 0.65 + interpAnchorX * 0.35;
                            }
                            for (let a = 1; a < anchors.length - 1; a++) {
                                mSteps[anchors[a]].x = smoothedAnchorX[a];
                            }
                        }

                        // Piece-wise time-linear regularization between landmarks
                        for (let a = 0; a < anchors.length - 1; a++) {
                            const i0 = anchors[a];
                            const i1 = anchors[a + 1];
                            const s0 = mSteps[i0];
                            const s1 = mSteps[i1];
                            const segTicks = Math.max(1, s1.ticks - s0.ticks);
                            const avgDt = segTicks / Math.max(1, i1 - i0);
                            // 32nd/64th notes & trills get 94% constant-velocity regularization
                            const linearWeight = avgDt <= ultraFastStepTicks ? 0.94 : 0.80;

                            for (let i = i0 + 1; i < i1; i++) {
                                const s = mSteps[i];
                                const frac = Math.max(0, Math.min(1, (s.ticks - s0.ticks) / segTicks));
                                const linearX = s0.x + (s1.x - s0.x) * frac;
                                s.x = linearX * linearWeight + s.x * (1 - linearWeight);
                            }
                        }

                        // Final local time-weighted smoothing pass across ultra-fast (32nd/64th/trill) interior steps
                        const passX = mSteps.map((s) => s.x);
                        for (let i = rStart + 1; i < rEnd; i++) {
                            const dtPrev = mSteps[i].ticks - mSteps[i - 1].ticks;
                            const dtNext = mSteps[i + 1].ticks - mSteps[i].ticks;
                            if (dtPrev <= ultraFastStepTicks && dtNext <= ultraFastStepTicks && (dtPrev + dtNext) > 0) {
                                const expectedX = mSteps[i - 1].x + (mSteps[i + 1].x - mSteps[i - 1].x) * (dtPrev / (dtPrev + dtNext));
                                passX[i] = expectedX * 0.85 + mSteps[i].x * 0.15;
                            }
                        }
                        for (let i = rStart + 1; i < rEnd; i++) {
                            mSteps[i].x = passX[i];
                        }
                    }

                    rStart = rEnd + 1;
                }
            }

            // 3. Enforce strict monotonicity within the measure
            for (let i = 1; i < mSteps.length; i++) {
                if (mSteps[i].x < mSteps[i - 1].x) {
                    mSteps[i].x = mSteps[i - 1].x;
                }
            }

            segStart = segEnd + 1;
        }

        // 4. Enforce strict monotonicity across forward measure boundaries on the same horizontal system row
        //    (NEVER clamp across a repeat back-jump where the cursor intentionally jumps back to an earlier measure!)
        for (let i = 1; i < cursorSteps.length; i++) {
            const prev = cursorSteps[i - 1];
            const curr = cursorSteps[i];
            if (!curr.isRepeatJump && curr.measureIndex >= prev.measureIndex && Math.abs(curr.y - prev.y) < 10 && curr.x < prev.x) {
                curr.x = prev.x;
            }
        }
    }

    /**
     * Checks whether a SourceMeasure contains any non-rest notes in currently visible staves.
     */
    function sourceMeasureHasVisibleNotes(sm) {
        if (!sm || !Array.isArray(sm.VerticalSourceStaffEntryContainers)) return false;
        for (const container of sm.VerticalSourceStaffEntryContainers) {
            if (!container || !Array.isArray(container.StaffEntries)) continue;
            for (const se of container.StaffEntries) {
                if (!se || !se.ParentStaff) continue;
                const isStaffVisible = typeof se.ParentStaff.isVisible === 'function'
                    ? se.ParentStaff.isVisible()
                    : (se.ParentStaff.ParentInstrument?.Visible !== false);
                if (!isStaffVisible || !Array.isArray(se.VoiceEntries)) continue;
                for (const ve of se.VoiceEntries) {
                    if (!ve || !Array.isArray(ve.Notes)) continue;
                    for (const note of ve.Notes) {
                        if (note && typeof note.isRest === 'function' && !note.isRest()) {
                            return true;
                        }
                    }
                }
            }
        }
        return false;
    }

    /**
     * Checks whether a SourceMeasure contains any non-rest notes belonging to any instrument in `targetInstruments`.
     */
    function sourceMeasureHasNotesForPart(sm, targetInstruments) {
        if (!sm || !targetInstruments || targetInstruments.size === 0 || !Array.isArray(sm.VerticalSourceStaffEntryContainers)) {
            return false;
        }
        for (const container of sm.VerticalSourceStaffEntryContainers) {
            if (!container || !Array.isArray(container.StaffEntries)) continue;
            for (const se of container.StaffEntries) {
                if (!se || !se.ParentStaff) continue;
                const inst = se.ParentStaff.ParentInstrument;
                if (!inst || !targetInstruments.has(inst)) continue;
                if (!Array.isArray(se.VoiceEntries)) continue;
                for (const ve of se.VoiceEntries) {
                    if (!ve || !Array.isArray(ve.Notes)) continue;
                    for (const note of ve.Notes) {
                        if (note && typeof note.isRest === 'function' && !note.isRest()) {
                            return true;
                        }
                    }
                }
            }
        }
        return false;
    }

    /**
     * Configures OSMD's multi-measure rest generator so that whenever a multi-bar rest precedes a measure
     * where visible parts have notes again, the final bar of the rest is left expanded as a standalone 1-bar rest
     * ("multi-bar rest minus one at the end"). This gives singers a full count-in bar before their entry.
     */
    function configureMultiRestMinusOneRule(osmd) {
        const measures = osmd?.sheet?.SourceMeasures;
        if (!Array.isArray(measures) || measures.length === 0) return;

        for (let i = 0; i < measures.length; i++) {
            const sm = measures[i];
            if (!sm) continue;
            if (typeof sm._origCanBeReducedToMultiRest !== 'function' && typeof sm.canBeReducedToMultiRest === 'function') {
                sm._origCanBeReducedToMultiRest = sm.canBeReducedToMultiRest.bind(sm);
            }
            // Clear any static XML multi-rest flags so OSMD recalculates dynamically from visible parts
            sm.multipleRestMeasures = 0;
            sm.multipleRestMeasureNumber = 0;
            sm.isReducedToMultiRest = false;
        }

        for (let i = 0; i < measures.length; i++) {
            const sm = measures[i];
            if (!sm || typeof sm._origCanBeReducedToMultiRest !== 'function') continue;

            sm.canBeReducedToMultiRest = () => {
                if (!sm._origCanBeReducedToMultiRest()) return false;
                const nextSm = measures[i + 1];
                if (nextSm) {
                    const nextCannotReduce = typeof nextSm._origCanBeReducedToMultiRest === 'function'
                        ? !nextSm._origCanBeReducedToMultiRest()
                        : sourceMeasureHasVisibleNotes(nextSm);
                    if (nextCannotReduce || sourceMeasureHasVisibleNotes(nextSm)) {
                        return false;
                    }
                }
                return true;
            };
        }
    }

    /**
     * Returns all real musical repetitions in the loaded OSMD sheet, excluding OSMD's synthetic
     * virtualOverallRepetition wrapper that exists on every score even without repeat signs.
     */
    function getRealRepetitions(osmd) {
        const reps = osmd?.sheet?.Repetitions;
        if (!Array.isArray(reps) || reps.length === 0) return [];
        return reps.filter((rep) => {
            if (!rep || rep.virtualOverallRepetition) return false;
            const hasBackJump = Array.isArray(rep.BackwardJumpInstructions) && rep.BackwardJumpInstructions.length > 0;
            const hasEndings = Array.isArray(rep.EndingParts) && rep.EndingParts.length > 0;
            const hasForwardJump = Boolean(rep.forwardJumpInstruction);
            return hasBackJump || hasEndings || hasForwardJump;
        });
    }

    /**
     * Configures OSMD's repetition handling according to `state.repeatsEnabled` & `state.repeatPlayCount`:
     * - When OFF (default): cursor & iterator walk linearly through every measure once without jumping.
     * - When ON: real repeat structures (|: :|, 1./2. endings, D.C., D.S., Fine, Coda) play `repeatPlayCount` times,
     *   while OSMD's dummy virtualOverallRepetition stays skipped so non-repeated sections don't loop.
     * Visual repeat signs and volta brackets remain rendered in both modes.
     */
    function configureRepetitionMode(osmd) {
        if (!osmd) return;
        const enableRepeats = Boolean(state.repeatsEnabled && state.scoreHasRepeats);
        const playCount = Math.max(2, Math.min(8, parseInt(state.repeatPlayCount, 10) || 2));

        if (osmd.EngravingRules) {
            osmd.EngravingRules.CursorIgnoreRepetitions = !enableRepeats;
        }
        if (osmd.sheet?.Rules) {
            osmd.sheet.Rules.CursorIgnoreRepetitions = !enableRepeats;
        }
        if (Array.isArray(osmd.sheet?.Repetitions)) {
            for (const rep of osmd.sheet.Repetitions) {
                if (!rep) continue;
                if (typeof rep._origGetForwardJumpTargetForIteration !== 'function' && typeof rep.getForwardJumpTargetForIteration === 'function') {
                    rep._origGetForwardJumpTargetForIteration = rep.getForwardJumpTargetForIteration.bind(rep);
                }
                const isVirtual = Boolean(rep.virtualOverallRepetition);
                if (!enableRepeats || isVirtual) {
                    rep.SkipRepetition = true;
                    if (typeof rep.getForwardJumpTargetForIteration === 'function') {
                        rep.getForwardJumpTargetForIteration = () => -1;
                    }
                } else {
                    rep.SkipRepetition = false;
                    if (typeof rep._origGetForwardJumpTargetForIteration === 'function') {
                        rep.getForwardJumpTargetForIteration = rep._origGetForwardJumpTargetForIteration;
                    }
                    rep.UserNumberOfRepetitions = playCount;
                }
            }
        }
    }

    function syncRepeatControlsUI() {
        const showGroup = Boolean(state.scoreLoaded && state.scoreHasRepeats);
        const isOn = Boolean(showGroup && state.repeatsEnabled);

        if (dom.repeatControlGroup) {
            dom.repeatControlGroup.hidden = !showGroup;
            dom.repeatControlGroup.classList.toggle('is-active', isOn);
        }
        if (dom.repeatToggleButton) {
            dom.repeatToggleButton.disabled = !showGroup;
            dom.repeatToggleButton.classList.toggle('active', isOn);
            dom.repeatToggleButton.setAttribute('aria-pressed', String(isOn));
            dom.repeatToggleButton.title = isOn
                ? `Score Repeats ON (${state.repeatPlayCount}×) — click to disable (R)`
                : 'Play Score Repeats (OFF — click to enable) (R)';
        }
        if (dom.repeatCountSelect) {
            dom.repeatCountSelect.hidden = !isOn;
            dom.repeatCountSelect.disabled = !isOn;
            dom.repeatCountSelect.value = String(Math.max(2, Math.min(8, state.repeatPlayCount || 2)));
        }
        syncMobileUI();
    }

    /**
     * Rebuilds the playback timeline (notes, cursorSteps, unrolled barData, metronome, Tone.Part)
     * cleanly whenever the user toggles Score Repeats ON/OFF or changes the repeat count,
     * preserving all part mixer settings, zoom, tempo, and current bar position.
     */
    function applyRepeatPlaybackSettings({ announce = true } = {}) {
        if (!state.scoreLoaded || !state.osmd || !state.scoreHasRepeats) return;
        if (state.isExportingMp3) {
            toast('Wait for MP3 export to finish (or cancel it) before changing repeat settings', 'info', 2600);
            syncRepeatControlsUI();
            return;
        }

        const wasPlaying = state.isPlaying;
        const currBarObj = getBarObjAtTicks(state.isPlaying ? state.smoothTicks : state.currentTicks);
        const targetMeasureIdx = currBarObj ? currBarObj.measureIndex : 0;
        const offsetInBar = currBarObj ? Math.max(0, state.currentTicks - currBarObj.startTicks) : 0;

        if (wasPlaying) {
            pausePlayback(false);
        }

        // Rebuild timeline with repeats applied while preserving every mixer/instrument/visibility/zoom setting
        extractScoreData(true, true);

        // Re-anchor saved sections and custom loop bounds cleanly onto the updated timeline
        if (Array.isArray(state.savedSections) && state.savedSections.length > 0) {
            state.savedSections = state.savedSections
                .map((s) => sanitizeSavedSectionForLiveScore(s))
                .filter(Boolean);
            renderSavedSectionsUI();
        }
        if (state.loopEnabled) {
            state.loopCustomStartTicks = null;
            state.loopCustomEndTicks = null;
            clearLoopNoteAnchorHighlights();
            syncLoopInputsUI();
        }

        // Reposition cleanly onto the same written bar the user was viewing/playing
        const matchedBar = state.barData.find((b) => b.measureIndex === targetMeasureIdx) || state.barData[0];
        const nextTicks = matchedBar
            ? Math.min(matchedBar.endTicks - 1, matchedBar.startTicks + offsetInBar)
            : 0;
        seekToTicks(Math.max(0, nextTicks), { snapScroll: true, keepPlaying: false });

        syncRepeatControlsUI();

        if (wasPlaying) {
            startPlayback();
        }


    }

    /**
     * Rebuilds only the visual score & cursor coordinates after zoom, view mode, or part visibility re-render,
     * keeping Tone.Transport running 100% uninterrupted during active playback!
     */
    function getPageViewPadding() {
        const boxW = dom.scoreDisplayArea ? dom.scoreDisplayArea.clientWidth : window.innerWidth;
        if (boxW <= 540) {
            // Narrow portrait mobile: symmetric compact margins, full width on every system
            return { left: 10, right: 10, firstSystemIndentPx: 0, isNarrowMobile: true };
        }
        const isLandscapeMob = window.innerWidth <= 960 && window.innerHeight <= 500;
        if (isLandscapeMob || boxW <= 768) {
            // Landscape mobile: symmetric margins; ONLY System 1 indents inside OSMD for part buttons!
            return { left: 12, right: 12, firstSystemIndentPx: 168, isNarrowMobile: false };
        }
        // Desktop: symmetric margins; ONLY System 1 indents inside OSMD so Systems 2+ use 100% page width!
        return { left: 18, right: 18, firstSystemIndentPx: 174, isNarrowMobile: false };
    }

    function configureOsmdLayoutOptions(osmd) {
        if (!osmd) return;
        const isContinuous = Boolean(state.continuousScrollMode);
        const pagePad = getPageViewPadding();
        const useFirstSystemIndent = !isContinuous && pagePad.firstSystemIndentPx > 0;
        const effZoom = getEffectiveOsmdZoom();

        osmd.setOptions({
            renderSingleHorizontalStaffline: isContinuous,
            newSystemFromXML: false,
            newPageFromXML: false,
            pageFormat: 'Endless',
            drawPartNames: useFirstSystemIndent,
            drawPartAbbreviations: false,
        });
        if (osmd.EngravingRules) {
            osmd.EngravingRules.RenderMeasureNumbers = false;
            osmd.EngravingRules.NewSystemAtXMLNewSystemAttribute = false;
            osmd.EngravingRules.NewPageAtXMLNewPageAttribute = false;
            // Allow long scores (>300 measures) on a single horizontal strip in Continuous View;
            // in Page View wrap strictly to the visible container width with comfortable symmetric margins.
            osmd.EngravingRules.SheetMaximumWidth = isContinuous ? 500000 : 32767;
            if (!isContinuous) {
                osmd.EngravingRules.PageLeftMargin = pagePad.isNarrowMobile ? 0.5 : 1.0;
                osmd.EngravingRules.PageRightMargin = pagePad.isNarrowMobile ? 0.8 : 1.0;
                osmd.EngravingRules.PageTopMargin = pagePad.isNarrowMobile ? 2.2 : 1.8;
                osmd.EngravingRules.PageBottomMargin = 2.0;
                if (useFirstSystemIndent) {
                    // Indent ONLY System 1 for our interactive "Part + This is my part ->" pills;
                    // Systems 2, 3, ... automatically start flush at the symmetric left page margin!
                    osmd.EngravingRules.RenderPartNames = true;
                    osmd.EngravingRules.RenderPartAbbreviations = false;
                    osmd.EngravingRules.InstrumentLabelTextHeight = 0.001;
                    osmd.EngravingRules.SystemLabelsRightMargin = pagePad.firstSystemIndentPx / (10 * Math.max(0.25, effZoom));
                } else {
                    osmd.EngravingRules.RenderPartNames = false;
                    osmd.EngravingRules.RenderPartAbbreviations = false;
                    osmd.EngravingRules.InstrumentLabelTextHeight = 2;
                    osmd.EngravingRules.SystemLabelsRightMargin = 2;
                }
            } else {
                osmd.EngravingRules.RenderPartNames = false;
                osmd.EngravingRules.RenderPartAbbreviations = false;
                osmd.EngravingRules.InstrumentLabelTextHeight = 2;
                osmd.EngravingRules.SystemLabelsRightMargin = 2;
                osmd.EngravingRules.PageLeftMargin = 5;
                osmd.EngravingRules.PageRightMargin = 5;
                osmd.EngravingRules.PageTopMargin = 5;
                osmd.EngravingRules.PageBottomMargin = 5;
            }
        }
    }

    function reRenderScorePreservingState() {
        if (!state.osmd || !state.scoreLoaded) return;

        hidePinnedPlayhead(false);
        clearAllNoteHighlights();
        // In Continuous View reset horizontal padding to 0 before render;
        // in Page View apply exact page margins BEFORE osmd.render() so OSMD wraps strictly inside the visible width!
        updateContinuousHorizontalPadding(state.continuousScrollMode);
        syncOsmdInstrumentVisibility();
        configureRepetitionMode(state.osmd);
        configureMultiRestMinusOneRule(state.osmd);
        configureOsmdLayoutOptions(state.osmd);

        state.osmd.zoom = getEffectiveOsmdZoom();
        state.osmd.render();
        captureBaseSvgDimensions();
        if (!state.continuousScrollMode && dom.scoreDisplayArea) {
            state._lastPageRenderWidth = dom.scoreDisplayArea.clientWidth;
            dom.scoreDisplayArea.scrollLeft = 0;
        }

        extractScoreData(true);

        // Sync cursor & camera to the live musical position without pausing or restarting Tone.Transport
        const liveTicks = state.isPlaying
            ? Math.max(0, Math.min(state.totalMusicalTicks, getAudibleTransportTicks()))
            : state.currentTicks;
        state.currentTicks = liveTicks;
        state.smoothTicks = liveTicks;

        const targetStep = getStepIndexAtTicks(liveTicks);
        moveCursorToStep(targetStep);
        if (state.isPlaying) {
            highlightStepNotes(targetStep);
            state.lastFrameTime = performance.now();
        }
        updateCameraForTicks(liveTicks, 0, true, false);
        updateTimelineReadout(liveTicks);
        scheduleOverlayAlignmentRefresh();
    }

    /**
     * Returns only the rendered OSMD score page <svg> elements inside `#osmdScoreInner`,
     * excluding UI overlay icons such as `.my-part-arrow` SVGs.
     */
    function getScorePageSvgs(inner) {
        if (!inner) return [];
        const pageContainers = inner.querySelectorAll(':scope > div[id^="osmdCanvasPage"], :scope > div[id^="osmdSvgPage"]');
        const svgs = [];
        if (pageContainers.length > 0) {
            pageContainers.forEach((div) => {
                const svg = div.querySelector(':scope > svg') || div.querySelector('svg');
                if (svg) svgs.push(svg);
            });
        } else {
            inner.querySelectorAll(':scope > svg').forEach((svg) => svgs.push(svg));
        }
        return svgs;
    }

    /**
     * Builds per-page coordinate mappers that convert VexFlow SVG viewBox coordinates
     * and OSMD unit coordinates into exact local CSS pixels relative to `#osmdScoreInner`.
     * Measuring the live rendered <svg> box guarantees pixel-accurate alignment across
     * initial load, multi-page Page View, fast vector zoom, and resize/reflow.
     */
    function buildPageCoordinateMappers(inner, fallbackEffZoom) {
        const effZ = fallbackEffZoom > 0 ? fallbackEffZoom : getEffectiveOsmdZoom();
        const makeFallbackMapper = () => ({
            svg: null,
            svgLocalLeft: 0,
            svgLocalTop: 0,
            vfScaleX: effZ,
            vfScaleY: effZ,
            unitToPxX: 10 * effZ,
            unitToPxY: 10 * effZ,
            vfToLocalX: (vx) => vx * effZ,
            vfToLocalY: (vy) => vy * effZ,
            osmdToLocalX: (ux) => ux * 10 * effZ,
            osmdToLocalY: (uy) => uy * 10 * effZ,
        });

        if (!inner) {
            return () => makeFallbackMapper();
        }

        const pageSvgs = getScorePageSvgs(inner);
        const innerRect = inner.getBoundingClientRect();
        const rawScaleX = (inner.offsetWidth > 0 && innerRect.width > 0) ? (innerRect.width / inner.offsetWidth) : 1;
        const rawScaleY = (inner.offsetHeight > 0 && innerRect.height > 0) ? (innerRect.height / inner.offsetHeight) : 1;
        const localScaleX = (Number.isFinite(rawScaleX) && rawScaleX > 0.05) ? rawScaleX : 1;
        const localScaleY = (Number.isFinite(rawScaleY) && rawScaleY > 0.05) ? rawScaleY : 1;

        const mappers = pageSvgs.map((svg) => {
            const svgRect = svg.getBoundingClientRect();
            const vb = svg.viewBox && svg.viewBox.baseVal;
            const vbW = (vb && vb.width > 0) ? vb.width : 0;
            const vbH = (vb && vb.height > 0) ? vb.height : 0;
            const vbX = vb ? (vb.x || 0) : 0;
            const vbY = vb ? (vb.y || 0) : 0;

            const parentDiv = svg.parentElement && svg.parentElement !== inner ? svg.parentElement : null;
            const svgLocalLeft = svgRect.width > 0
                ? ((svgRect.left - innerRect.left) / localScaleX)
                : (parentDiv ? (parentDiv.offsetLeft || 0) : 0);
            const svgLocalTop = svgRect.height > 0
                ? ((svgRect.top - innerRect.top) / localScaleY)
                : (parentDiv ? (parentDiv.offsetTop || 0) : 0);

            const attrW = svg.getAttribute('width');
            const attrH = svg.getAttribute('height');
            const svgLocalW = svgRect.width > 0
                ? (svgRect.width / localScaleX)
                : ((attrW && !attrW.includes('%')) ? (parseFloat(attrW) || 0) : 0);
            const svgLocalH = svgRect.height > 0
                ? (svgRect.height / localScaleY)
                : ((attrH && !attrH.includes('%')) ? (parseFloat(attrH) || 0) : 0);

            const vfScaleX = (vbW > 0 && svgLocalW > 0) ? (svgLocalW / vbW) : effZ;
            const vfScaleY = (vbH > 0 && svgLocalH > 0) ? (svgLocalH / vbH) : effZ;

            return {
                svg,
                svgLocalLeft,
                svgLocalTop,
                vfScaleX,
                vfScaleY,
                unitToPxX: 10 * vfScaleX,
                unitToPxY: 10 * vfScaleY,
                vfToLocalX: (vx) => svgLocalLeft + (vx - vbX) * vfScaleX,
                vfToLocalY: (vy) => svgLocalTop + (vy - vbY) * vfScaleY,
                osmdToLocalX: (ux) => svgLocalLeft + (ux * 10 - vbX) * vfScaleX,
                osmdToLocalY: (uy) => svgLocalTop + (uy * 10 - vbY) * vfScaleY,
            };
        });

        return (pageIdx = 0) => mappers[pageIdx] || mappers[0] || makeFallbackMapper();
    }

    /**
     * Measures the exact rendered 5-line staff geometry (top line, bottom line, vertical midpoint,
     * and horizontal span) for an OSMD `StaffLine` in `#osmdScoreInner` CSS pixels.
     * Prefers VexFlow's actual drawn `stave.getYForLine(0)` / `getYForLine(4)` coordinates so labels
     * and highlight bands never drift from the drawn staff lines due to lyrics, dynamics, or margins.
     */
    function measureStaffLineRect(sl, mapper, fiveLineStaffUnits = 4.0) {
        if (!sl || !mapper) return null;

        let firstStave = null;
        let lastStave = null;
        if (Array.isArray(sl.Measures)) {
            for (let i = 0; i < sl.Measures.length; i++) {
                const st = sl.Measures[i]?.stave;
                if (st && typeof st.getYForLine === 'function') {
                    if (!firstStave) firstStave = st;
                    lastStave = st;
                }
            }
        }

        const absPos = sl.PositionAndShape?.AbsolutePosition;
        const size = sl.PositionAndShape?.Size;

        let topLinePx = null;
        let bottomLinePx = null;
        let startXPx = null;
        let endXPx = null;

        if (firstStave) {
            const numLines = (typeof firstStave.getNumLines === 'function' && firstStave.getNumLines() > 0)
                ? firstStave.getNumLines()
                : 5;
            if (numLines >= 2) {
                const yTop = firstStave.getYForLine(0);
                const yBot = firstStave.getYForLine(numLines - 1);
                if (Number.isFinite(yTop) && Number.isFinite(yBot) && yBot > yTop) {
                    topLinePx = mapper.vfToLocalY(yTop);
                    bottomLinePx = mapper.vfToLocalY(yBot);
                }
            } else {
                const ySingle = firstStave.getYForLine(2);
                const spacing = typeof firstStave.getSpacingBetweenLines === 'function'
                    ? firstStave.getSpacingBetweenLines()
                    : 10;
                if (Number.isFinite(ySingle)) {
                    const halfSpan = Math.max(4, spacing);
                    topLinePx = mapper.vfToLocalY(ySingle - halfSpan);
                    bottomLinePx = mapper.vfToLocalY(ySingle + halfSpan);
                }
            }
            if (typeof firstStave.getX === 'function') {
                const x0 = firstStave.getX();
                if (Number.isFinite(x0)) {
                    startXPx = mapper.vfToLocalX(x0);
                }
            }
            if (lastStave && typeof lastStave.getX === 'function' && typeof lastStave.getWidth === 'function') {
                const xEnd = lastStave.getX() + lastStave.getWidth();
                if (Number.isFinite(xEnd)) {
                    endXPx = mapper.vfToLocalX(xEnd);
                }
            }
        }

        // Fallback to OSMD graphical StaffLine line positions (`start.y`) + AbsolutePosition
        if (topLinePx === null || bottomLinePx === null) {
            if (!absPos || typeof absPos.y !== 'number') return null;
            const linesArr = sl.StaffLines;
            let topOffsetUnits = 0;
            let spanUnits = (typeof sl.staffHeight === 'number' && sl.staffHeight > 0)
                ? sl.staffHeight
                : fiveLineStaffUnits;
            if (Array.isArray(linesArr) && linesArr.length >= 2) {
                const firstY = typeof linesArr[0]?.start?.y === 'number' ? linesArr[0].start.y : 0;
                const lastY = typeof linesArr[linesArr.length - 1]?.start?.y === 'number'
                    ? linesArr[linesArr.length - 1].start.y
                    : null;
                if (lastY !== null && lastY > firstY) {
                    topOffsetUnits = firstY;
                    spanUnits = lastY - firstY;
                }
            }
            topLinePx = mapper.osmdToLocalY(absPos.y + topOffsetUnits);
            bottomLinePx = mapper.osmdToLocalY(absPos.y + topOffsetUnits + spanUnits);
        }

        if (startXPx === null) {
            if (!absPos || typeof absPos.x !== 'number') return null;
            startXPx = mapper.osmdToLocalX(absPos.x);
        }
        if (endXPx === null || endXPx <= startXPx) {
            if (absPos && size && size.width > 0) {
                endXPx = mapper.osmdToLocalX(absPos.x + size.width);
            } else {
                endXPx = startXPx + 100;
            }
        }

        const staffHeightPx = Math.max(1, bottomLinePx - topLinePx);
        return {
            startXPx,
            endXPx,
            widthPx: Math.max(1, endXPx - startXPx),
            topLinePx,
            bottomLinePx,
            staffHeightPx,
            centerY: (topLinePx + bottomLinePx) * 0.5,
            unitToPxX: mapper.unitToPxX,
            unitToPxY: mapper.unitToPxY,
        };
    }

    /**
     * Re-aligns part pointers and yellow highlight bands on the next animation frame
     * after the browser finishes laying out the rendered score SVG and mixer drawer.
     */
    function scheduleOverlayAlignmentRefresh() {
        if (state.overlayAlignmentRafId) {
            cancelAnimationFrame(state.overlayAlignmentRafId);
            state.overlayAlignmentRafId = null;
        }
        const gen = state.loadGenerationId || 0;
        state.overlayAlignmentRafId = requestAnimationFrame(() => {
            state.overlayAlignmentRafId = null;
            if (!state.scoreLoaded || !state.osmd || (state.loadGenerationId || 0) !== gen) return;
            renderStaffHighlights();
            renderStaffStartPartPointers();
            syncCursorBoundsToRenderedSystems();
            updateCameraForTicks(state.isPlaying ? state.smoothTicks : state.currentTicks, 0, !state.isPlaying);
        });
    }

    /**
     * Captures the rendered <svg> base dimensions and locks their viewBox after osmd.render()
     * so subsequent zoom changes can scale the vector SVG and precomputed coordinates in <1ms
     * without ever calling osmd.render() or blocking Tone.js audio playback.
     */
    function captureBaseSvgDimensions() {
        const box = dom.scoreDisplayArea;
        const inner = box ? (box.querySelector('.osmd-score-inner') || box) : null;
        if (!inner) return;

        state.renderedEffZoom = getEffectiveOsmdZoom();
        const svgs = getScorePageSvgs(inner);
        svgs.forEach((svg) => {
            const attrW = svg.getAttribute('width');
            const attrH = svg.getAttribute('height');
            const rect = svg.getBoundingClientRect();
            const w = ((attrW && !attrW.includes('%')) ? parseFloat(attrW) : 0) || rect.width || svg.clientWidth || 0;
            const h = ((attrH && !attrH.includes('%')) ? parseFloat(attrH) : 0) || rect.height || svg.clientHeight || 0;
            if (w > 0 && h > 0) {
                svg.dataset.baseWidth = String(w);
                svg.dataset.baseHeight = String(h);
                if (!svg.getAttribute('viewBox')) {
                    svg.setAttribute('viewBox', `0 0 ${w} ${h}`);
                }
            }
        });
    }

    /**
     * Scales the vector <svg> score and all precomputed cursor/note/overlay coordinates in <1ms
     * without invoking osmd.render() or extractScoreData(), ensuring 100% uninterrupted audio playback.
     */
    function applyFastVectorZoom(prevEffZoom, newEffZoom) {
        if (!state.osmd || !state.scoreLoaded || !(prevEffZoom > 0) || !(newEffZoom > 0)) return;

        const box = dom.scoreDisplayArea;
        const inner = box ? (box.querySelector('.osmd-score-inner') || box) : null;
        if (!inner) return;

        const stepRatio = newEffZoom / prevEffZoom;
        const baseEffZoom = state.renderedEffZoom || prevEffZoom;
        const baseRatio = newEffZoom / baseEffZoom;

        // 1. Resize vector <svg> elements via viewBox scaling (100% crisp vectors, zero VexFlow re-engraving)
        const svgs = getScorePageSvgs(inner);
        svgs.forEach((svg) => {
            const baseW = parseFloat(svg.dataset.baseWidth) || 0;
            const baseH = parseFloat(svg.dataset.baseHeight) || 0;
            if (baseW > 0 && baseH > 0) {
                const newW = baseW * baseRatio;
                const newH = baseH * baseRatio;
                svg.setAttribute('width', newW.toFixed(2));
                svg.setAttribute('height', newH.toFixed(2));
                const pageDiv = svg.parentElement;
                if (pageDiv && pageDiv !== inner) {
                    pageDiv.style.width = `${newW.toFixed(2)}px`;
                    pageDiv.style.height = `${newH.toFixed(2)}px`;
                }
            }
        });

        // 2. Scale precomputed cursor & note hit coordinates in-place in O(N) microseconds
        for (let i = 0; i < state.cursorSteps.length; i++) {
            const s = state.cursorSteps[i];
            s.x *= stepRatio;
            if (typeof s.rawVisibleX === 'number') s.rawVisibleX *= stepRatio;
            if (typeof s.measureStartX === 'number') s.measureStartX *= stepRatio;
            if (typeof s.measureEndX === 'number') s.measureEndX *= stepRatio;
            s.hitX *= stepRatio;
            s.y *= stepRatio;
            s.height *= stepRatio;
            if (Array.isArray(s.clickableNotes)) {
                for (let j = 0; j < s.clickableNotes.length; j++) {
                    const cn = s.clickableNotes[j];
                    if (typeof cn.noteX === 'number') cn.noteX *= stepRatio;
                    if (typeof cn.noteY === 'number') cn.noteY *= stepRatio;
                }
            }
        }
        state.scoreEndX *= stepRatio;
        state.osmd.zoom = newEffZoom;

        // 3. Re-measure exact visible-system vertical bounds & barlines directly from the scaled SVG DOM
        updateContinuousHorizontalPadding(false);
        syncCursorBoundsToRenderedSystems();

        // 4. Refresh lightweight overlay layers & camera alignment
        renderStaffHighlights();
        renderStaffBarNumbers();
        renderStaffStartPartPointers();
        renderMultiRestSkipPointers();

        const liveTicks = state.isPlaying ? state.smoothTicks : state.currentTicks;
        updateCameraForTicks(liveTicks, 0, true, false);
    }

    // ===========================================
    // FAST OSMD CURSOR MOVEMENT & 60FPS CAMERA
    // ===========================================

    function updateContinuousHorizontalPadding(resetForRender = false) {
        state._camMetricsCache = null;
        const box = dom.scoreDisplayArea;
        const track = box ? box.querySelector('.osmd-score-track') : null;
        const inner = box ? box.querySelector('.osmd-score-inner') : null;
        if (!box || !track) {
            state.continuousPadX = 0;
            return;
        }

        track.classList.toggle('page-mode', !state.continuousScrollMode);

        if (!state.continuousScrollMode) {
            const { left: pageLeftPad, right: pageRightPad, isNarrowMobile } = getPageViewPadding();
            track.classList.toggle('page-narrow-mobile', isNarrowMobile);
            state.continuousPadX = pageLeftPad;
            track.style.paddingLeft = `${pageLeftPad}px`;
            track.style.paddingRight = `${pageRightPad}px`;
            if (inner) inner.style.transform = '';
            return;
        }

        track.classList.remove('page-narrow-mobile');

        if (resetForRender) {
            state.continuousPadX = 0;
            track.style.paddingLeft = '0px';
            track.style.paddingRight = '0px';
            if (inner) inner.style.transform = '';
            return;
        }

        const padX = Math.max(188, Math.round(box.clientWidth * CONFIG.CONTINUOUS_CURSOR_ANCHOR_X));
        state.continuousPadX = padX;
        track.style.paddingLeft = `${padX}px`;
        track.style.paddingRight = `${padX}px`;
    }

    function isContinuousStepTransition(a, b) {
        if (!a || !b || b.ticks <= a.ticks || b.x < a.x) return false;
        return !(
            b.isRepeatJump ||
            b.measureIndex < a.measureIndex ||
            (b.measureIndex > a.measureIndex + 1 && !a.isMultiRest) ||
            Math.abs(b.y - a.y) > 10
        );
    }

    /**
     * Fritsch-Carlson Monotonic Cubic Hermite (PCHIP) interpolation for Continuous View panning:
     * - Passes through the EXACT engraved notehead X at every note onset (zero timing drift)
     * - Guarantees C1-continuous panning velocity across every note, accidental, and barline
     *   (eliminating abrupt speed-snap micro-jitters when crossing notes of different visual widths)
     * - Strictly monotonic (never overshoots or moves backward)
     */
    function getInterpolatedCursorX(nowTicks) {
        const steps = state.cursorSteps;
        if (!steps.length) return 0;

        const idx = getExactStepIndexAtTicks(nowTicks);
        const curr = steps[idx];
        if (!curr) return 0;

        const next = steps[idx + 1];
        if (next && next.ticks > curr.ticks) {
            const isCont = isContinuousStepTransition(curr, next);
            const h = next.ticks - curr.ticks;
            const u = Math.max(0, Math.min(1, (nowTicks - curr.ticks) / h));
            if (isCont) {
                if (!state.continuousScrollMode || u <= 0 || u >= 1) {
                    return curr.x + (next.x - curr.x) * u;
                }
                const d = (next.x - curr.x) / h;
                if (d <= 0) return curr.x;

                // Left tangent m0 at curr (weighted harmonic mean with previous segment)
                let m0 = d;
                const prev = steps[idx - 1];
                if (isContinuousStepTransition(prev, curr)) {
                    const hPrev = curr.ticks - prev.ticks;
                    const dPrev = (curr.x - prev.x) / hPrev;
                    if (dPrev > 0) {
                        const w1 = 2 * h + hPrev;
                        const w2 = h + 2 * hPrev;
                        m0 = (w1 + w2) / (w1 / dPrev + w2 / d);
                    }
                }

                // Right tangent m1 at next (weighted harmonic mean with following segment)
                let m1 = d;
                const next2 = steps[idx + 2];
                if (isContinuousStepTransition(next, next2)) {
                    const hNext = next2.ticks - next.ticks;
                    const dNext = (next2.x - next.x) / hNext;
                    if (dNext > 0) {
                        const w1 = 2 * hNext + h;
                        const w2 = hNext + 2 * h;
                        m1 = (w1 + w2) / (w1 / d + w2 / dNext);
                    }
                }

                // Evaluate monotonic cubic Hermite basis
                const u2 = u * u;
                const u3 = u2 * u;
                const h00 = 2 * u3 - 3 * u2 + 1;
                const h10 = u3 - 2 * u2 + u;
                const h01 = -2 * u3 + 3 * u2;
                const h11 = u3 - u2;
                const x = h00 * curr.x + h10 * (h * m0) + h01 * next.x + h11 * (h * m1);
                return Math.max(curr.x, Math.min(next.x, x));
            }
            if (!isCont && typeof curr.measureEndX === 'number' && curr.measureEndX > curr.x) {
                return curr.x + (curr.measureEndX - curr.x) * u;
            }
        }

        // Smoothly pan through the final note/bar to the end barline
        if (idx === steps.length - 1 && state.totalMusicalTicks > curr.ticks && state.scoreEndX > curr.x) {
            const frac = Math.max(0, Math.min(1, (nowTicks - curr.ticks) / (state.totalMusicalTicks - curr.ticks)));
            return curr.x + (state.scoreEndX - curr.x) * frac;
        }

        return curr.x;
    }

    function moveCursorToStep(targetIndex) {
        if (!state.cursorSteps.length) return;

        targetIndex = Math.max(0, Math.min(state.cursorSteps.length - 1, targetIndex));
        if (targetIndex === state.currentStepIndex) return;

        state.currentStepIndex = targetIndex;
        const step = state.cursorSteps[targetIndex];
        const cursorMode = getCurrentCursorType();

        // Update pure-DOM score cursor immediately when not hidden behind the viewport-pinned line
        if (!state._pinnedPlayheadActive && step) {
            renderScoreCursorElement(targetIndex, step.x, cursorMode);
        }

        if (state.isPlaying) {
            highlightStepNotes(targetIndex);
        }
        updateActiveMultiRestSkipVisibility(false);
    }

    function hidePinnedPlayhead(syncScoreCursor = true) {
        if (dom.pinnedPlayheadClip && !dom.pinnedPlayheadClip.hidden) {
            dom.pinnedPlayheadClip.hidden = true;
        }
        state._pinnedPlayheadActive = false;
        state._lastPinnedTransform = null;
        state._pinnedLayoutDirty = true;
        const cursorEl = getScoreCursorElement();
        if (cursorEl) {
            if (cursorEl.style.visibility === 'hidden') {
                cursorEl.style.visibility = '';
            }
            if (syncScoreCursor && state.scoreLoaded && state.cursorSteps.length > 0) {
                const t = state.isPlaying ? state.smoothTicks : state.currentTicks;
                const idx = state.isPlaying ? getExactStepIndexAtTicks(t) : state.currentStepIndex;
                renderScoreCursorElement(idx, getInterpolatedCursorX(t), getCurrentCursorType());
            }
        }
    }

    function updateCameraForTicks(nowTicks, dt, snap = false, keepViewport = false) {
        const box = dom.scoreDisplayArea;
        const steps = state.cursorSteps;
        if (!box || !steps.length) return;

        const stepIdx = state.isPlaying ? getExactStepIndexAtTicks(nowTicks) : state.currentStepIndex;
        const curr = steps[stepIdx] || steps[state.currentStepIndex];
        if (!curr) return;

        // Smoothly interpolate playhead X across the score (including across multi-measure rests!) at 60fps+
        const interpX = getInterpolatedCursorX(nowTicks);
        const cursorMode = getCurrentCursorType();
        const isLineMode = isLineCursorMode(cursorMode);
        const cursorEl = getScoreCursorElement();
        const canPinPlayhead = Boolean(
            state.continuousScrollMode &&
            state.isPlaying &&
            !keepViewport &&
            !state.isUserPanningScore &&
            isLineMode &&
            dom.pinnedPlayheadClip &&
            dom.pinnedPlayheadLine &&
            dom.scoreWorkspace
        );

        if (!canPinPlayhead) {
            if (state._pinnedPlayheadActive) {
                hidePinnedPlayhead(false);
            }
            if (cursorEl) {
                if (cursorEl.style.visibility === 'hidden') {
                    cursorEl.style.visibility = '';
                }
                renderScoreCursorElement(stepIdx, interpX, cursorMode);
            }
            syncCursorAttachedSkipBadgesX(interpX);
        }

        if (state.continuousScrollMode) {

            if (keepViewport || state.isUserPanningScore) {
                // When clicking a note while paused, or while the user is actively grabbing/panning the score,
                // keep the score paper under the user's hand and glide smoothly to center when released/playing.
                state.cameraScrollX = box.scrollLeft;
                state.isCameraGliding = true;
                const inner = box.querySelector('.osmd-score-inner');
                if (inner) inner.style.transform = '';
                return;
            }

            // Cache scroll & playhead clip dimensions during active playback so 120Hz frames never force reflows!
            let camMetrics = (!snap && state.isPlaying) ? state._camMetricsCache : null;
            if (!camMetrics || camMetrics.boxEl !== box) {
                const vw = box.clientWidth;
                const vh = box.clientHeight;
                const innerEl = box.querySelector('.osmd-score-inner');
                const trackEl = box.querySelector('.osmd-score-track');
                const wsRect = dom.scoreWorkspace ? dom.scoreWorkspace.getBoundingClientRect() : null;
                const boxRect = box.getBoundingClientRect();
                const innerRect = innerEl ? innerEl.getBoundingClientRect() : null;
                const padTop = trackEl ? (parseFloat(trackEl.style.paddingTop) || 0) : 0;
                const innerTopInBox = innerRect
                    ? ((innerRect.top - boxRect.top - box.clientTop) + box.scrollTop)
                    : padTop;
                const lineMetrics = getLineCursorMetrics(cursorMode);
                camMetrics = {
                    boxEl: box,
                    innerEl,
                    trackEl,
                    padTop,
                    innerTopInBox,
                    viewportW: vw,
                    viewportH: vh,
                    maxScrollX: Math.max(0, box.scrollWidth - vw),
                    innerScrollW: innerEl ? innerEl.scrollWidth : 0,
                    isMob: isMobileAudioPlatform(),
                    clipLeft: wsRect ? (boxRect.left - wsRect.left + box.clientLeft) : 0,
                    clipTop: wsRect ? (boxRect.top - wsRect.top + box.clientTop) : 0,
                    cursorW: lineMetrics.width,
                    cursorXOffset: lineMetrics.xOffset,
                    cursorClass: lineMetrics.className,
                };
                state._cachedBoxScrollTop = box.scrollTop;
                state._pinnedLayoutDirty = true;
                if (state.isPlaying) {
                    state._camMetricsCache = camMetrics;
                }
            }

            const viewportW = camMetrics.viewportW;
            const maxScrollX = camMetrics.maxScrollX;
            const anchorOffset = viewportW * CONFIG.CONTINUOUS_CURSOR_ANCHOR_X;
            let desiredX = Math.max(0, Math.min(maxScrollX, (state.continuousPadX + interpX) - anchorOffset));

            // When paused at the very start of the score (ticks === 0), keep the front of the staves,
            // part names, and "This is my part" arrow buttons in view
            if (!state.isPlaying && nowTicks <= 0) {
                const maxStartScroll = Math.max(0, (state.continuousPadX || 0) - 188);
                desiredX = Math.min(desiredX, maxStartScroll);
            }

            if (snap) {
                state.cameraScrollX = desiredX;
                state.isCameraGliding = false;
            } else if (state.isCameraGliding) {
                const diff = desiredX - state.cameraScrollX;
                if (Math.abs(diff) < 0.75) {
                    state.cameraScrollX = desiredX;
                    state.isCameraGliding = false;
                } else {
                    const alpha = 1 - Math.exp(-12 * Math.min(dt, 0.05));
                    state.cameraScrollX += diff * alpha;
                }
            } else {
                state.cameraScrollX = desiredX;
            }

            // Use physical device-pixel precision (1/DPR CSS px) on scrollLeft so HiDPI laptops and
            // 2x-3x phones pan smoothly 1 physical pixel at a time even on 40,000px+ wide scores!
            const dpr = Math.max(1, window.devicePixelRatio || 1);
            const targetScroll = dpr > 1.05
                ? (Math.round(state.cameraScrollX * dpr) / dpr)
                : Math.round(state.cameraScrollX);
            if (state._lastAppliedScrollLeft !== targetScroll) {
                box.scrollLeft = targetScroll;
                state._lastAppliedScrollLeft = targetScroll;
            }

            // On 1x desktop monitors with normal-width scores, keep sub-pixel translate3d residual compensation
            const inner = camMetrics.innerEl;
            if (inner) {
                if (state.isPlaying && !camMetrics.isMob && dpr <= 1.05 && camMetrics.innerScrollW <= 12000) {
                    const residual = state.cameraScrollX - targetScroll;
                    inner.style.transform = `translate3d(${-residual.toFixed(3)}px, 0, 0)`;
                } else if (inner.style.transform) {
                    inner.style.transform = '';
                }
            }

            // Vertical scroll in Continuous View:
            // Skip redundant per-frame layout reads during playback when single-system vertical centering is already locked!
            if (state.centeredStaffBands && state.centeredStaffBands.length > 0) {
                if (snap || state.centeredStaffBands.length > 1) {
                    updateVerticalCenteringForHighlight(snap, dt);
                    state._cachedBoxScrollTop = box.scrollTop;
                }
            } else {
                const systemChanged = state.lastContinuousSystemY !== null && Math.abs(curr.y - state.lastContinuousSystemY) > 20;
                if (snap || systemChanged) {
                    const padTop = camMetrics.padTop;
                    const sysTop = padTop + curr.y;
                    const sysBottom = sysTop + curr.height;
                    const viewportH = camMetrics.viewportH || box.clientHeight;
                    const isOutsideViewport = sysBottom < box.scrollTop + 12 || sysTop > (box.scrollTop + viewportH - 12);
                    if (systemChanged || isOutsideViewport) {
                        const maxScrollY = Math.max(0, box.scrollHeight - viewportH);
                        const desiredY = curr.height <= viewportH
                            ? Math.max(0, Math.min(maxScrollY, Math.round((sysTop + curr.height * 0.5) - viewportH * 0.5)))
                            : Math.max(0, Math.min(maxScrollY, Math.round(sysTop - 16)));
                        box.scrollTop = desiredY;
                        state._cachedBoxScrollTop = desiredY;
                    }
                }
            }
            state.lastContinuousSystemY = curr.y;

            // Update rock-still viewport-pinned playhead overlay (100% immune to scrollLeft/compositor jitter!)
            if (canPinPlayhead) {
                const clip = dom.pinnedPlayheadClip;
                const line = dom.pinnedPlayheadLine;
                const lineMetrics = getLineCursorMetrics(cursorMode);
                if (!state._pinnedPlayheadActive || state._pinnedLayoutDirty) {
                    clip.style.left = `${camMetrics.clipLeft.toFixed(1)}px`;
                    clip.style.top = `${camMetrics.clipTop.toFixed(1)}px`;
                    clip.style.width = `${camMetrics.viewportW}px`;
                    clip.style.height = `${camMetrics.viewportH}px`;
                    const targetLineClass = `pinned-playhead-line ${lineMetrics.className}`;
                    if (line.className !== targetLineClass) line.className = targetLineClass;
                    line.style.width = `${lineMetrics.width.toFixed(1)}px`;
                    line.style.height = `${curr.height.toFixed(1)}px`;
                    clip.hidden = false;
                    if (cursorEl) cursorEl.style.visibility = 'hidden';
                    state._pinnedPlayheadActive = true;
                    state._pinnedLayoutDirty = false;
                    state._lastPinnedHeight = curr.height;
                } else if (state._lastPinnedHeight !== curr.height) {
                    line.style.height = `${curr.height.toFixed(1)}px`;
                    state._lastPinnedHeight = curr.height;
                }

                const isAnchoredCenter = !state.isCameraGliding && desiredX > 0.5 && desiredX < maxScrollX - 0.5;
                const beatScreenX = isAnchoredCenter
                    ? Math.round(anchorOffset)
                    : ((state.continuousPadX + interpX) - state.cameraScrollX);
                const drawScreenX = beatScreenX + lineMetrics.xOffset;
                const scrollTopY = typeof state._cachedBoxScrollTop === 'number' ? state._cachedBoxScrollTop : 0;
                const baseInnerTop = typeof camMetrics.innerTopInBox === 'number' ? camMetrics.innerTopInBox : camMetrics.padTop;
                const screenY = Math.round(baseInnerTop + curr.y - scrollTopY);
                const tfm = `translate3d(${drawScreenX.toFixed(1)}px, ${screenY}px, 0)`;
                if (state._lastPinnedTransform !== tfm) {
                    line.style.transform = tfm;
                    state._lastPinnedTransform = tfm;
                }

                // Keep cursor-attached skip badges locked cleanly to the rock-still playhead too!
                syncCursorAttachedSkipBadgesX(targetScroll + beatScreenX - state.continuousPadX);
            }
        } else {
            // Page View: if a part has Center ('C') selected, keep the active system's centered staff vertically centered
            if (state.centeredStaffBands && state.centeredStaffBands.length > 0) {
                updateVerticalCenteringForHighlight(snap, dt);
                return;
            }

            // Page View without highlight: only scroll vertically when cursor moves out of visible viewport band
            if (keepViewport) return;
            const viewportH = box.clientHeight;
            const maxScrollY = Math.max(0, box.scrollHeight - viewportH);
            const desiredY = Math.max(0, Math.min(maxScrollY, curr.y - viewportH * CONFIG.PAGE_SCROLL_TOP_ANCHOR));

            if (snap) {
                const isCurrVisible = curr.y >= box.scrollTop + 16 && (curr.y + curr.height) <= (box.scrollTop + viewportH - 16);
                if (!isCurrVisible || state.currentTicks === 0) {
                    box.scrollTop = desiredY;
                }
                state.pageScrollTargetY = null;
            } else if (state.isPlaying) {
                const topLimit = box.scrollTop + viewportH * 0.10;
                const bottomLimit = box.scrollTop + viewportH * 0.78 - curr.height;
                if (curr.y < topLimit || curr.y > bottomLimit) {
                    state.pageScrollTargetY = desiredY;
                }

                if (state.pageScrollTargetY !== null) {
                    const diff = state.pageScrollTargetY - box.scrollTop;
                    if (Math.abs(diff) < 1) {
                        box.scrollTop = state.pageScrollTargetY;
                        state.pageScrollTargetY = null;
                    } else {
                        const alpha = 1 - Math.exp(-12 * Math.min(dt, 0.05));
                        box.scrollTop += diff * alpha;
                    }
                }
            }
        }
    }

    /**
     * Computes the exact musical tick of the audio currently leaving the device speaker.
     * Compensates for Tone.js scheduling lookAhead + Web Audio hardware baseLatency/outputLatency
     * so the visual cursor never leads ahead of the sound on mobile or desktop devices.
     */
    function getAudibleTransportTicks() {
        const rawTicks = Math.max(0, getToneTransport().ticks);
        if (!state.audioInitialized) return rawTicks;

        const ctx = (typeof Tone.getContext === 'function' ? Tone.getContext() : Tone.context) || {};
        const rawCtx = ctx.rawContext || ctx._context || ctx;
        const lookAheadSec = typeof ctx.lookAhead === 'number' ? ctx.lookAhead : 0.03;
        const baseLat = typeof rawCtx?.baseLatency === 'number' ? rawCtx.baseLatency : 0.012;
        const outLat = typeof rawCtx?.outputLatency === 'number' ? rawCtx.outputLatency : 0;
        const ua = navigator.userAgent || '';
        const isAndroid = /Android/i.test(ua);
        const isMobile = isAndroid || /iPhone|iPad|iPod/i.test(ua);
        // On Android Chrome, AudioContext.outputLatency is usually 0/unreported even though AudioFlinger + DAC
        // add ~95-115ms on 'balanced' streams (plus ~6ms DynamicsCompressorNode lookahead).
        // Compensate accurately so the visual cursor aligns dead-on with the audible note strike!
        let hardwareLatSec;
        if (outLat > 0) {
            hardwareLatSec = baseLat + outLat + (isMobile ? 0.012 : 0);
        } else if (isAndroid) {
            hardwareLatSec = Math.max(0.115, baseLat + 0.095);
        } else if (isMobile) {
            hardwareLatSec = baseLat + 0.068;
        } else {
            hardwareLatSec = baseLat + 0.018;
        }

        const totalLatencySec = lookAheadSec + hardwareLatSec;
        const liveBpm = getEffectiveBpm();
        const ppq = state.ticksPerWhole / 4;
        const latencyTicks = totalLatencySec * (liveBpm / 60) * ppq;

        const floorTick = state.playbackStartTicks ?? 0;
        return Math.max(floorTick, rawTicks - latencyTicks);
    }

    // ===========================================
    // 60 FPS PLAYBACK LOOP (AUDIO = SOURCE OF TRUTH)
    // ===========================================

    function playbackFrameLoop(timestamp) {
        if (!state.isPlaying) return;

        const dt = state.lastFrameTime
            ? Math.min(0.1, Math.max(0.001, (timestamp - state.lastFrameTime) / 1000))
            : (1 / 60);
        state.lastFrameTime = timestamp;

        // Periodic watchdog (every ~400ms): automatically recover if the OS, another tab,
        // or a USB/Bluetooth audio route transition suspended the AudioContext mid-playback
        if (!state.lastAudioWatchdogTime || (timestamp - state.lastAudioWatchdogTime) > 400) {
            state.lastAudioWatchdogTime = timestamp;
            const rawCtx = getRawAudioContext();
            if (rawCtx && (rawCtx.state === 'suspended' || rawCtx.state === 'interrupted')) {
                keepAudioContextAlive(false);
            } else if (state.audioInitialized && getToneTransport().state !== 'started') {
                try {
                    getToneTransport().start(Tone.now());
                } catch (_) { /* ignore */ }
            }
        }

        const rawTicks = Math.max(0, getToneTransport().ticks);
        const audibleTicks = getAudibleTransportTicks();

        // 1. Handle A-B Bar Loop seamlessly (with optional Melisma Trainer 50% -> 110% auto +5% speed-up)
        if (state.loopEnabled && state.barData.length > 0) {
            const { startTicks, endTicks } = getLoopBoundsTicks();
            if (audibleTicks >= endTicks - 2) {
                if (state.melismaTrainerEnabled) {
                    advanceMelismaTrainerOnLoopWrap();
                }
                jumpTransportWhilePlaying(startTicks);
                state.rafId = requestAnimationFrame(playbackFrameLoop);
                return;
            }
        }

        // 1b. Auto-skip empty bars (3+ consecutive rests) for the highlighted part when enabled
        if (state.autoSkipRestsEnabled && Array.isArray(state.highlightedRestRuns) && state.highlightedRestRuns.length > 0) {
            const currentBarForSkip = getBarObjAtTicks(audibleTicks);
            const currMIdx = currentBarForSkip ? currentBarForSkip.measureIndex : -1;
            const autoRun = currMIdx >= 0
                ? state.highlightedRestRuns.find((r) => currMIdx >= r.startM && currMIdx <= r.visibleEndM)
                : null;
            if (autoRun) {
                const nowMs = performance.now();
                if (!state.lastAutoSkipTime || (nowMs - state.lastAutoSkipTime) > 180) {
                    const matchingTargetBar =
                        state.barData.find((b) => b.measureIndex === autoRun.targetM && b.startTicks >= audibleTicks - 8) ||
                        state.barData.find((b) => b.measureIndex === autoRun.targetM) ||
                        autoRun.targetBar;
                    if (matchingTargetBar) {
                        const jumpStepIdx = getStepIndexAtTicks(matchingTargetBar.startTicks);
                        const jumpStep = state.cursorSteps[jumpStepIdx];
                        const jumpTicks = (jumpStep && jumpStep.measureIndex === autoRun.targetM)
                            ? jumpStep.ticks
                            : matchingTargetBar.startTicks;
                        let allowSkip = true;
                        if (state.loopEnabled && state.barData.length > 0) {
                            const { startTicks: loopStart, endTicks: loopEnd } = getLoopBoundsTicks();
                            if (jumpTicks < loopStart || jumpTicks >= loopEnd) {
                                allowSkip = false;
                            }
                        }
                        if (allowSkip && jumpTicks > audibleTicks + 8) {
                            state.lastAutoSkipTime = nowMs;
                            seekToTicks(jumpTicks, { snapScroll: false, keepPlaying: true, glideCamera: true });
                            state.rafId = requestAnimationFrame(playbackFrameLoop);
                            return;
                        }
                    }
                }
            }
        }

        // 2. Handle End of Piece cleanly: stop and reset cursor back to the beginning
        if (audibleTicks >= state.totalMusicalTicks) {
            stopAtEndOfPiece();
            return;
        }

        state.currentTicks = audibleTicks;

        // 3. Keep UI tempo readout synced to the audible musical position
        //    (Transport BPM itself is driven sample-accurately by state.tempoPart — never stomp it behind lookAhead!)
        const audibleBaseBpm = getBaseBpmAtTicks(audibleTicks);
        if (audibleBaseBpm !== state.activeBarBaseBpm) {
            state.activeBarBaseBpm = audibleBaseBpm;
            updateTempoReadoutUI();
        }

        // 4. Advance high-res floating-point ticks phase-locked to latency-compensated audibleTicks.
        // Hold smoothTicks rock-steady at playbackStartTicks while the first audio buffer clears
        // mobile lookAhead + hardware output latency, preventing any premature creep & snap-back!
        const floorTick = state.playbackStartTicks ?? 0;
        if (audibleTicks <= floorTick + 0.001) {
            state.smoothTicks = floorTick;
            state.smoothedTickDrift = 0;
        } else {
            // Uses a rate-clamped low-pass PLL so AudioContext buffer-quantum steps never cause micro-stutter
            // on wide 32nd/64th-note or written-out trill bars
            const liveBpm = getEffectiveBpm();
            const ppq = state.ticksPerWhole / 4;
            const ticksPerSec = (liveBpm / 60) * ppq;
            const nominalDelta = dt * ticksPerSec;
            const nextNominalTicks = state.smoothTicks + nominalDelta;

            const drift = audibleTicks - nextNominalTicks;
            if (Math.abs(drift) > ppq * 0.55) {
                state.smoothTicks = audibleTicks;
                state.smoothedTickDrift = 0;
            } else {
                state.smoothedTickDrift = (state.smoothedTickDrift || 0) * 0.90 + drift * 0.10;
                const maxRateAdjust = nominalDelta * 0.08;
                const rateCorrection = Math.max(-maxRateAdjust, Math.min(maxRateAdjust, state.smoothedTickDrift * dt * 3.8));
                state.smoothTicks = nextNominalTicks + rateCorrection;
            }
            state.smoothTicks = Math.max(floorTick, Math.min(state.totalMusicalTicks, state.smoothTicks));
        }

        // 5. Advance OSMD step & note highlight on exact audible beat boundaries
        const targetStep = getStepIndexAtTicks(audibleTicks);
        moveCursorToStep(targetStep);

        // 6. Smooth 60fps+ MuseScore-style panning with cursor centered
        updateCameraForTicks(state.smoothTicks, dt, false);

        // 7. Update timeline slider & bar display
        if (!state.isSliderDragging) {
            updateTimelineReadout(audibleTicks);
        }

        state.rafId = requestAnimationFrame(playbackFrameLoop);
    }

    function stopAtEndOfPiece() {
        state.isPlaying = false;
        if (state.rafId) {
            cancelAnimationFrame(state.rafId);
            state.rafId = null;
        }
        if (state.audioInitialized) {
            getToneTransport().stop();
        }
        releaseOsAudioFocus();
        releaseScreenWakeLock();
        const inner = dom.scoreDisplayArea ? dom.scoreDisplayArea.querySelector('.osmd-score-inner') : null;
        if (inner) inner.style.transform = '';
        hidePinnedPlayhead(true);
        releaseAllInstruments();
        clearAllNoteHighlights();

        // Reset cursor and viewport back to the beginning of the score
        seekToTicks(0, { snapScroll: true, keepPlaying: false });
        updatePlayPauseButtonUI();
    }

    function jumpTransportWhilePlaying(targetTicks, { glideCamera = false } = {}) {
        state.auditionSequenceId++;
        clearPendingAuditionTimers();

        // 1. Pause transport & silence ringing notes immediately
        getToneTransport().pause();
        cutOffAllInstruments(Tone.now());
        clearAllNoteHighlights();

        const targetBaseBpm = getBaseBpmAtTicks(targetTicks);
        state.activeBarBaseBpm = targetBaseBpm;
        try { getToneTransport().bpm.cancelScheduledValues(Tone.now()); } catch (_) { /* ignore */ }
        getToneTransport().bpm.value = getEffectiveBpm();
        updateTempoReadoutUI();

        // 2. Reuse existing Tone.Part in <0.1ms and complete all cursor/DOM updates BEFORE restarting the audio clock
        ensureTonePartsScheduled();

        state.currentTicks = targetTicks;
        state.smoothTicks = targetTicks;
        state.playbackStartTicks = targetTicks;
        state.smoothedTickDrift = 0;

        const targetStep = getStepIndexAtTicks(targetTicks);
        moveCursorToStep(targetStep);
        highlightStepNotes(targetStep);

        if (glideCamera && state.continuousScrollMode && dom.scoreDisplayArea) {
            state.cameraScrollX = dom.scoreDisplayArea.scrollLeft;
            state.isCameraGliding = true;
            updateCameraForTicks(targetTicks, 1 / 60, false, false);
        } else {
            updateCameraForTicks(targetTicks, 0, true, false);
        }
        updateTimelineReadout(targetTicks);

        // 3. Lock exact tick and restart transport at Tone.now() so zero musical time is lost during the jump
        state.lastFrameTime = performance.now();
        getToneTransport().ticks = targetTicks;
        getToneTransport().start(Tone.now());
    }

    // ===========================================
    // PLAY / PAUSE / STOP / SEEK CONTROLS
    // ===========================================

    async function startPlayback() {
        if (!state.scoreLoaded || !state.notes.length) return;
        if (state.isExportingMp3 || state.isBatchExportingMp3) {
            toast('MP3 rendering in progress — cancel the MP3 export first to resume playback', 'info', 2600);
            return;
        }
        if (state.isPlaying) return;

        const ready = await ensureAudioReady();
        if (!ready) return;

        // Claim OS Media Audio Focus & keep mobile screen awake during playback
        claimOsAudioFocus();
        requestScreenWakeLock();
        if (getRawAudioContext()?.state !== 'running') {
            await keepAudioContextAlive(false);
        }

        state.auditionSequenceId++;
        clearPendingAuditionTimers();
        cutOffAllInstruments(Tone.now());
        applyAllPartGains(true);

        // Determine starting tick
        let startTicks = state.currentTicks;
        if (state.loopEnabled && state.barData.length > 0) {
            const { startTicks: loopStart, endTicks: loopEnd } = getLoopBoundsTicks();
            if (startTicks < loopStart || startTicks >= loopEnd - 4) {
                startTicks = loopStart;
            }
        } else if (startTicks >= state.totalMusicalTicks - 4) {
            startTicks = 0;
        }

        // Ensure base tempo is accurate for startTicks and clear any stale scheduled BPM ramps
        state.activeBarBaseBpm = getBaseBpmAtTicks(startTicks);
        try { getToneTransport().bpm.cancelScheduledValues(Tone.now()); } catch (_) { /* ignore */ }
        getToneTransport().bpm.value = getEffectiveBpm();
        updateTempoReadoutUI();

        // Sync cursor & transport to startTicks
        state.currentTicks = startTicks;
        state.smoothTicks = startTicks;
        state.playbackStartTicks = startTicks;
        const startStep = getStepIndexAtTicks(startTicks);
        moveCursorToStep(startStep);

        // If user clicked a note while paused, glide smoothly to center on playback start
        if (state.isCameraGliding && state.continuousScrollMode && dom.scoreDisplayArea) {
            state.cameraScrollX = dom.scoreDisplayArea.scrollLeft;
            updateCameraForTicks(startTicks, 1 / 60, false, false);
        } else {
            updateCameraForTicks(startTicks, 0, true, false);
        }
        updateTimelineReadout(startTicks);

        state._camMetricsCache = null;
        state._lastAppliedScrollLeft = null;
        if (state.pendingSamplerUpgrade) {
            buildAllPartInstrumentsImmediate({ forceRebuild: false });
        }

        getToneTransport().pause();
        ensureTonePartsScheduled();
        highlightStepNotes(state.currentStepIndex);

        state.isPlaying = true;
        state.smoothedTickDrift = 0;
        state.lastFrameTime = performance.now();
        updatePlayPauseButtonUI();

        getToneTransport().ticks = startTicks;
        getToneTransport().start(Tone.now());

        if (state.rafId) cancelAnimationFrame(state.rafId);
        state.rafId = requestAnimationFrame(playbackFrameLoop);
    }

    function pausePlayback(updateUI = true) {
        if (!state.isPlaying) return;

        // Preserve exact latency-compensated audible cursor position so Pause -> Play resumes seamlessly with zero jump
        const pausedAudibleTicks = Math.max(0, Math.min(state.totalMusicalTicks, getAudibleTransportTicks()));
        state.currentTicks = pausedAudibleTicks;
        state.smoothTicks = pausedAudibleTicks;
        state.isPlaying = false;

        if (state.rafId) {
            cancelAnimationFrame(state.rafId);
            state.rafId = null;
        }

        if (state.audioInitialized && getToneTransport().state === 'started') {
            getToneTransport().pause();
        }
        releaseOsAudioFocus();
        releaseScreenWakeLock();

        const inner = dom.scoreDisplayArea ? dom.scoreDisplayArea.querySelector('.osmd-score-inner') : null;
        if (inner) inner.style.transform = '';

        state._camMetricsCache = null;
        hidePinnedPlayhead(true);
        releaseAllInstruments();
        clearAllNoteHighlights();
        if (state.pendingSamplerUpgrade) {
            buildAllPartInstrumentsImmediate({ forceRebuild: false });
        }

        if (updateUI) {
            updatePlayPauseButtonUI();
        }
    }

    function stopPlayback() {
        if (state.isPlaying) {
            pausePlayback(false);
        }
        if (state.audioInitialized) {
            getToneTransport().stop();
        }
        releaseAllInstruments();
        clearAllNoteHighlights();

        const targetTicks = state.loopEnabled ? getLoopBoundsTicks().startTicks : 0;
        seekToTicks(targetTicks, { snapScroll: true });
        updatePlayPauseButtonUI();
    }

    function rewindToStart() {
        const wasPlaying = state.isPlaying;
        let targetTicks = 0;
        if (state.loopEnabled) {
            const loopStart = getLoopBoundsTicks().startTicks;
            // First press rewinds to loop start; pressing again at loop start goes to bar 1
            if (state.currentTicks > loopStart + 10) {
                targetTicks = loopStart;
            }
        }
        seekToTicks(targetTicks, { snapScroll: true, keepPlaying: wasPlaying });
    }

    function seekToTicks(targetTicks, { snapScroll = true, keepPlaying = state.isPlaying, keepViewport = false, glideCamera = false } = {}) {
        if (!state.scoreLoaded || !state.cursorSteps.length) return;

        const clamped = Math.max(0, Math.min(state.totalMusicalTicks, Math.round(targetTicks)));
        const targetStep = getStepIndexAtTicks(clamped);
        const snappedTicks = state.cursorSteps[targetStep]?.ticks ?? clamped;

        if (keepPlaying && state.isPlaying) {
            jumpTransportWhilePlaying(snappedTicks, { glideCamera });
            return;
        }

        state.currentTicks = snappedTicks;
        state.smoothTicks = snappedTicks;
        if (state.audioInitialized) {
            getToneTransport().ticks = snappedTicks;
        }

        const seekBaseBpm = getBaseBpmAtTicks(snappedTicks);
        state.activeBarBaseBpm = seekBaseBpm;
        if (state.audioInitialized) {
            try { getToneTransport().bpm.cancelScheduledValues(Tone.now()); } catch (_) { /* ignore */ }
            getToneTransport().bpm.value = getEffectiveBpm();
        }
        updateTempoReadoutUI();

        moveCursorToStep(targetStep);
        updateCameraForTicks(snappedTicks, 0, snapScroll, keepViewport);
        updateTimelineReadout(snappedTicks);
    }

    function jumpToBar(barIndexZeroBased) {
        if (!state.barData.length) return;
        const clamped = Math.max(0, Math.min(state.barData.length - 1, barIndexZeroBased));
        seekToTicks(state.barData[clamped].startTicks, { snapScroll: true, keepPlaying: state.isPlaying });
    }

    function stepBar(delta) {
        if (!state.barData.length) return;
        const currBarObj = getBarObjAtTicks(state.currentTicks);
        const currIdx = currBarObj ? (typeof currBarObj.playBarIndex === 'number' ? currBarObj.playBarIndex : currBarObj.measureIndex) : 0;

        // MuseScore feel: pressing Left mid-bar snaps to start of current bar; near start goes to previous bar
        if (delta < 0 && currBarObj && (state.currentTicks - currBarObj.startTicks) > state.ticksPerWhole * 0.25) {
            jumpToBar(currIdx);
        } else {
            jumpToBar(currIdx + delta);
        }
    }

    function getTargetSteppingPartId() {
        if (
            state.activeAuditionPartId &&
            state.parts[state.activeAuditionPartId] &&
            !state.parts[state.activeAuditionPartId].hidden
        ) {
            return state.activeAuditionPartId;
        }
        const visibleParts = Object.values(state.parts).filter((p) => !p.hidden);
        const highlightedPart = visibleParts.find((p) => p.highlighted);
        if (highlightedPart) return highlightedPart.id;
        const soloedPart = visibleParts.find((p) => p.soloed);
        if (soloedPart) return soloedPart.id;
        if (visibleParts.length === 1) return visibleParts[0].id;
        return null;
    }

    function getStepNotesForStepping(step, targetPartId) {
        if (!step || !Array.isArray(step.clickableNotes) || step.clickableNotes.length === 0) return [];
        const attacks = step.clickableNotes.filter((cn) => !cn.isTieContinuation && !state.parts[cn.partId]?.hidden);
        if (!attacks.length) return [];

        if (targetPartId) {
            return attacks.filter((cn) => cn.partId === targetPartId);
        }

        const unmuted = attacks.filter((cn) => !state.parts[cn.partId]?.muted);
        return unmuted.length > 0 ? unmuted : attacks;
    }

    /**
     * Navigates note-by-note forward (delta > 0) or backward (delta < 0) via Shift + ArrowRight / ArrowLeft,
     * moving the cursor to the next/previous note onset, highlighting it, and auditioning what it sounds like.
     */
    function stepNote(delta) {
        if (!state.scoreLoaded || !state.cursorSteps.length) return;
        if (state.isPlaying) {
            pausePlayback(true);
        }

        const dir = delta >= 0 ? 1 : -1;
        const targetPartId = getTargetSteppingPartId();
        const currIdx = Math.max(0, Math.min(state.cursorSteps.length - 1, state.currentStepIndex));

        let chosenStep = null;
        let chosenNotes = [];

        for (let idx = currIdx + dir; idx >= 0 && idx < state.cursorSteps.length; idx += dir) {
            const candStep = state.cursorSteps[idx];
            const notesAtStep = getStepNotesForStepping(candStep, targetPartId);
            if (notesAtStep.length > 0) {
                chosenStep = candStep;
                chosenNotes = notesAtStep;
                break;
            }
        }

        // If at the very first or last note of the part/score, stay on the current note and replay it
        if (!chosenStep) {
            const currStep = state.cursorSteps[currIdx];
            const currNotes = getStepNotesForStepping(currStep, targetPartId);
            if (currNotes.length > 0) {
                chosenStep = currStep;
                chosenNotes = currNotes;
            }
        }

        if (!chosenStep || !chosenNotes.length) return;

        seekToTicks(chosenStep.ticks, { snapScroll: true, keepPlaying: false });

        clearAllNoteHighlights();
        for (const cn of chosenNotes) {
            if (cn.svgEl) {
                applyNoteHighlightClass(cn.svgEl);
            }
        }
        auditionNotesList(chosenNotes);
    }

    // ===========================================
    // UI RENDERERS & UPDATES
    // ===========================================

    function setElHidden(el, isHidden) {
        if (!el) return;
        const hide = Boolean(isHidden);
        el.hidden = hide;
        el.style.display = hide ? 'none' : '';
        if (hide) {
            el.setAttribute('hidden', '');
        } else {
            el.removeAttribute('hidden');
        }
    }

    function updatePlayPauseButtonUI() {
        const btn = dom.playPauseButton;
        if (!btn) return;

        const playIcon = btn.querySelector('.icon-play');
        const pauseIcon = btn.querySelector('.icon-pause');
        const spinner = dom.audioLoadingSpinner;
        const isAnyMp3Busy = Boolean(state.isExportingMp3 || state.isBatchExportingMp3);
        const isBusyLoading = Boolean(state.isLoadingAudio || isAnyMp3Busy);

        btn.disabled = !state.scoreLoaded || !state.notes.length || isBusyLoading;
        btn.classList.toggle('playing', Boolean(state.isPlaying && !isBusyLoading));
        btn.classList.toggle('loading', isBusyLoading);

        if (isBusyLoading) {
            setElHidden(playIcon, true);
            setElHidden(pauseIcon, true);
            setElHidden(spinner, false);
            btn.title = isAnyMp3Busy
                ? 'Rendering MP3 track (playback paused during export)…'
                : 'Loading instrument samples…';
            btn.setAttribute('aria-label', isAnyMp3Busy ? 'Rendering MP3' : 'Loading audio');
            btn.setAttribute('aria-pressed', 'false');
        } else if (state.isPlaying) {
            setElHidden(playIcon, true);
            setElHidden(pauseIcon, false);
            setElHidden(spinner, true);
            btn.title = 'Pause (Space)';
            btn.setAttribute('aria-label', 'Pause');
            btn.setAttribute('aria-pressed', 'true');
        } else {
            setElHidden(playIcon, false);
            setElHidden(pauseIcon, true);
            setElHidden(spinner, true);
            btn.title = 'Play (Space)';
            btn.setAttribute('aria-label', 'Play');
            btn.setAttribute('aria-pressed', 'false');
        }

        // Sync floating score-viewport Play/Pause button
        if (dom.viewportFloatingPlayBtn) {
            dom.viewportFloatingPlayBtn.disabled = btn.disabled;
            dom.viewportFloatingPlayBtn.classList.toggle('playing', Boolean(state.isPlaying && !isBusyLoading));
            const fPlay = dom.viewportFloatingPlayBtn.querySelector('.icon-play');
            const fPause = dom.viewportFloatingPlayBtn.querySelector('.icon-pause');
            setElHidden(fPlay, state.isPlaying);
            setElHidden(fPause, !state.isPlaying);
        }

        // Sync mobile bottom thumb bar Play/Pause button & Full Screen HUD auto-fade
        const mobPlayBtn = document.getElementById('mobilePlayPauseBtn');
        if (mobPlayBtn) {
            mobPlayBtn.disabled = btn.disabled;
            mobPlayBtn.classList.toggle('playing', Boolean(state.isPlaying && !isBusyLoading));
            const mPlay = mobPlayBtn.querySelector('.icon-play');
            const mPause = mobPlayBtn.querySelector('.icon-pause');
            setElHidden(mPlay, state.isPlaying);
            setElHidden(mPause, !state.isPlaying);
        }
        syncMobileHudAutoFade();
    }

    function setScoreControlsEnabled(enabled) {
        const buttons = [
            dom.startButton,
            dom.prevBarButton,
            dom.stopButton,
            dom.nextBarButton,
            dom.loopToggleButton,
            dom.autoSkipRestsToggleButton,
            dom.zoomOutBtn,
            dom.zoomResetBtn,
            dom.zoomInBtn,
        ];
        buttons.forEach((b) => { if (b) b.disabled = !enabled; });
        if (dom.navigationSlider) dom.navigationSlider.disabled = !enabled;
        if (dom.viewportFloatingHud) {
            dom.viewportFloatingHud.hidden = !enabled && !state.viewportFullscreen;
        }
        document.body.classList.toggle('has-score-loaded', Boolean(enabled && state.scoreLoaded));
        syncRepeatControlsUI();
        updatePlayPauseButtonUI();
        syncMobileUI();
    }

    function updateScoreTitleUI() {
        if (dom.scoreTitleText && dom.scoreTitleChip) {
            if (state.scoreLoaded) {
                dom.scoreTitleText.textContent = state.scoreTitle;
                dom.scoreTitleChip.title = state.scoreTitle;
                dom.scoreTitleChip.classList.add('loaded');
            } else {
                dom.scoreTitleText.textContent = 'No score loaded';
                dom.scoreTitleChip.title = 'No score loaded';
                dom.scoreTitleChip.classList.remove('loaded');
            }
        }
        syncMobileUI();
    }

    function updateTempoReadoutUI() {
        const effectiveBpm = Math.round(getEffectiveBpm());
        if (dom.tempoSlider) dom.tempoSlider.value = String(state.tempoPercent);
        if (dom.tempoValueOutput) dom.tempoValueOutput.textContent = `${state.tempoPercent}%`;
        if (dom.tempoBpmOutput) dom.tempoBpmOutput.textContent = `(${effectiveBpm} BPM)`;
        if (dom.melismaTrainerBtn && state.melismaTrainerEnabled) {
            dom.melismaTrainerBtn.textContent = `Trainer ${state.tempoPercent}%`;
        }
        syncMobileUI();
    }

    function applyTempoPercent(pct) {
        state.tempoPercent = Math.max(CONFIG.MIN_TEMPO_PERCENT, Math.min(CONFIG.MAX_TEMPO_PERCENT, Math.round(pct)));
        if (state.audioInitialized) {
            const refTicks = state.isPlaying ? Math.max(0, getToneTransport().ticks) : state.currentTicks;
            const liveBase = getBaseBpmAtTicks(refTicks);
            state.activeBarBaseBpm = liveBase;
            try { getToneTransport().bpm.cancelScheduledValues(Tone.now()); } catch (_) { /* ignore */ }
            getToneTransport().bpm.value = Math.max(10, liveBase * (state.tempoPercent / 100));
        }
        updateTempoReadoutUI();
    }

    function randomizeTempoWithin10Percent({ showToast = false } = {}) {
        const minPct = 95;
        const maxPct = 105;
        const candidates = [];
        for (let p = minPct; p <= maxPct; p++) {
            if (p !== 100 && p !== state.tempoPercent) {
                candidates.push(p);
            }
        }
        const randomPct = candidates[Math.floor(Math.random() * candidates.length)] ?? 98;
        applyTempoPercent(randomPct);
        return randomPct;
    }

    function getSectionBookmarkNameAtTicks(ticks) {
        const bms = Array.isArray(state.scoreBookmarks) ? state.scoreBookmarks : [];
        if (!bms.length || !state.barData.length) return '';
        const barObj = getBarObjAtTicks(ticks);
        const mIdx = barObj ? barObj.measureIndex : 0;
        let matched = null;
        for (let i = 0; i < bms.length; i++) {
            if (bms[i].measureIndex <= mIdx) {
                matched = bms[i];
            } else {
                break;
            }
        }
        return matched ? (matched.name || '') : '';
    }

    function syncMobileBarScrubbers(ticks = state.currentTicks, { rawPctOverride = null } = {}) {
        const hasScore = Boolean(state.scoreLoaded && state.barData.length > 0 && state.totalMusicalTicks > 0);
        const totalBars = hasScore ? state.barData[state.barData.length - 1].barNumber : 1;
        const currBarObj = hasScore ? getBarObjAtTicks(ticks) : null;
        const currBarNum = currBarObj ? currBarObj.barNumber : 1;
        const pct = typeof rawPctOverride === 'number'
            ? Math.max(0, Math.min(100, rawPctOverride))
            : (hasScore ? Math.max(0, Math.min(100, (ticks / state.totalMusicalTicks) * 100)) : 0);

        const configs = [
            {
                rootId: 'mobileDockScrubber',
                zoneId: 'mobDockScrubZone',
                currId: 'mobDockScrubCurr',
                totalId: 'mobDockScrubTotal',
                calloutId: 'mobDockScrubCallout',
                calloutBarId: 'mobDockScrubCalloutBar',
                calloutSecId: 'mobDockScrubCalloutSec',
                isFsOnly: false,
            },
            {
                rootId: 'vpMobileScrubber',
                zoneId: 'vpMobScrubZone',
                currId: 'vpMobScrubCurr',
                totalId: 'vpMobScrubTotal',
                calloutId: 'vpMobScrubCallout',
                calloutBarId: 'vpMobScrubCalloutBar',
                calloutSecId: 'vpMobScrubCalloutSec',
                isFsOnly: true,
            },
        ];

        const barLabel = hasScore ? formatBarReadout(ticks) : 'Bar 1';
        const secName = (hasScore && state.isMobileScrubbing) ? getSectionBookmarkNameAtTicks(ticks) : '';

        const isMobVp = isMobileViewport();
        for (const cfg of configs) {
            const root = document.getElementById(cfg.rootId);
            if (!root) continue;
            if (cfg.isFsOnly) {
                const shouldHide = !state.viewportFullscreen || !state.scoreLoaded || !isMobVp;
                if (root.hidden !== shouldHide) root.hidden = shouldHide;
                if (shouldHide) continue;
            } else if (!isMobVp || state.viewportFullscreen) {
                // Skip redundant DOM/CSS mutations on the hidden dock scrubber during fullscreen or desktop playback
                if (state.isPlaying && !state.isMobileScrubbing) continue;
            }
            root.classList.toggle('is-disabled', !hasScore);
            root.style.setProperty('--scrub-pct', `${pct.toFixed(2)}%`);
            if (root.getAttribute('aria-valuenow') !== String(currBarNum)) {
                root.setAttribute('aria-valuemin', '1');
                root.setAttribute('aria-valuemax', String(totalBars));
                root.setAttribute('aria-valuenow', String(currBarNum));
                root.setAttribute('aria-valuetext', barLabel);
                const currEl = document.getElementById(cfg.currId);
                if (currEl) currEl.textContent = String(currBarNum);
            }
            const totalEl = document.getElementById(cfg.totalId);
            if (totalEl && totalEl.textContent !== String(totalBars)) {
                totalEl.textContent = String(totalBars);
            }

            if (root.classList.contains('is-scrubbing')) {
                const zoneEl = document.getElementById(cfg.zoneId);
                const calloutEl = document.getElementById(cfg.calloutId);
                const calloutBarEl = document.getElementById(cfg.calloutBarId);
                const calloutSecEl = document.getElementById(cfg.calloutSecId);
                if (calloutBarEl) calloutBarEl.textContent = barLabel;
                if (calloutSecEl) {
                    calloutSecEl.hidden = !secName;
                    calloutSecEl.textContent = secName;
                }
                if (calloutEl && zoneEl) {
                    calloutEl.hidden = false;
                    const zoneW = zoneEl.clientWidth || 240;
                    const bubbleW = calloutEl.offsetWidth || 96;
                    const thumbX = (pct / 100) * zoneW;
                    // Clamp bubble horizontally so it never clips off the left or right edge of the phone screen
                    const minCenter = Math.max(8, bubbleW * 0.5 - 24);
                    const maxCenter = Math.min(zoneW - 8, zoneW - bubbleW * 0.5 + 24);
                    const clampedCenter = minCenter <= maxCenter
                        ? Math.max(minCenter, Math.min(maxCenter, thumbX))
                        : zoneW * 0.5;
                    const arrowPx = Math.max(12, Math.min(bubbleW - 12, (bubbleW * 0.5) + (thumbX - clampedCenter)));
                    calloutEl.style.setProperty('--callout-left', `${clampedCenter.toFixed(1)}px`);
                    calloutEl.style.setProperty('--callout-arrow-left', `${arrowPx.toFixed(1)}px`);
                }
            }
        }
    }

    function updateTimelineReadout(ticks) {
        const barLabel = formatBarReadout(ticks);
        const barChanged = barLabel !== state._lastTimelineBarLabel;
        const nowMs = performance.now();
        // Throttle timeline DOM mutations during playback (~18Hz) unless the bar changed
        const throttleMs = 55;
        if (state.isPlaying && !state.isSliderDragging && !barChanged && state._lastTimelineDomMs && (nowMs - state._lastTimelineDomMs) < throttleMs) {
            return;
        }
        state._lastTimelineDomMs = nowMs;
        state._lastTimelineBarLabel = barLabel;

        if (!state.isPlaying || !isMobileViewport()) {
            if (dom.navigationSlider) {
                dom.navigationSlider.value = String(Math.round(ticks));
            }
            if (dom.currentTimeDisplay && dom.currentTimeDisplay.textContent !== barLabel) {
                dom.currentTimeDisplay.textContent = barLabel;
            }
        }
        if (!state.isMobileScrubbing) {
            syncMobileBarScrubbers(ticks);
        }
        if (barChanged || !state.isPlaying) {
            updateActiveScoreBookmarkHighlight(ticks);
        }
    }

    function setupTimelineUI() {
        const totalBars = state.barData.length;
        if (dom.navigationSlider) {
            dom.navigationSlider.min = '0';
            dom.navigationSlider.max = String(state.totalMusicalTicks);
            dom.navigationSlider.value = String(state.currentTicks);
            dom.navigationSlider.disabled = !state.scoreLoaded || state.totalMusicalTicks <= 0;
        }
        if (dom.currentTimeDisplay) {
            dom.currentTimeDisplay.textContent = formatBarReadout(state.currentTicks);
        }
        if (dom.totalTimeDisplay) {
            dom.totalTimeDisplay.textContent = totalBars > 0 ? `Bar ${state.barData[totalBars - 1].barNumber}` : 'Bar 1';
        }
        renderBarTickMarks();
        updateLoopTrackHighlight();
        syncMobileBarScrubbers(state.currentTicks);
    }

    function renderBarTickMarks() {
        const container = dom.barTicksContainer;
        if (!container) return;
        container.innerHTML = '';

        const bars = state.barData;
        const totalTicks = state.totalMusicalTicks;
        if (!bars.length || totalTicks <= 0) return;

        // Calculate clean label interval based on available pixel width so labels NEVER overlap!
        const containerWidth = container.clientWidth || 600;
        const maxLabels = Math.max(2, Math.floor(containerWidth / 34));
        const rawInterval = Math.ceil(bars.length / maxLabels);

        // Snap interval to musical-friendly numbers (1, 2, 4, 5, 8, 10, 16, 20, 25, 50)
        const niceSteps = [1, 2, 4, 5, 8, 10, 16, 20, 25, 50, 100];
        const labelInterval = niceSteps.find((s) => s >= rawInterval) || rawInterval;

        const lastBarPosPct = (bars[bars.length - 1].startTicks / totalTicks) * 100;
        const minGapPct = (26 / Math.max(containerWidth, 200)) * 100;
        let lastLabeledPct = -999;

        const frag = document.createDocumentFragment();
        for (let i = 0; i < bars.length; i++) {
            const bar = bars[i];
            const posPct = (bar.startTicks / totalTicks) * 100;
            const isFirst = i === 0;
            const isLast = i === bars.length - 1;
            const isInterval = (bar.barNumber % labelInterval === 0);

            const tick = document.createElement('div');
            tick.className = 'bar-tick';
            if (state.repeatsEnabled && i > 0 && bars[i - 1].measureIndex >= bar.measureIndex) {
                tick.classList.add('repeat-pass-tick');
            }
            tick.style.left = `${posPct.toFixed(3)}%`;

            let shouldLabel = false;
            if (isFirst || isLast) {
                shouldLabel = true;
            } else if (isInterval && (posPct - lastLabeledPct) >= minGapPct && (lastBarPosPct - posPct) >= minGapPct) {
                shouldLabel = true;
            }

            if (shouldLabel) {
                tick.classList.add('labeled');
                const lbl = document.createElement('span');
                lbl.className = 'bar-tick-label';
                lbl.textContent = String(bar.barNumber);
                tick.appendChild(lbl);
                lastLabeledPct = posPct;
            }

            frag.appendChild(tick);
        }

        container.appendChild(frag);
    }

    function syncLoopInputsUI() {
        const totalBars = Math.max(1, getWrittenBarCount());
        if (dom.loopStartInput) {
            dom.loopStartInput.min = '1';
            dom.loopStartInput.max = String(totalBars);
            dom.loopStartInput.value = String(state.loopStartBar);
        }
        if (dom.loopEndInput) {
            dom.loopEndInput.min = '1';
            dom.loopEndInput.max = String(totalBars);
            dom.loopEndInput.value = String(state.loopEndBar);
        }
        if (dom.loopToggleButton) {
            dom.loopToggleButton.classList.toggle('active', state.loopEnabled);
            dom.loopToggleButton.setAttribute('aria-pressed', String(state.loopEnabled));
        }
        if (dom.loopRangeInputs) {
            dom.loopRangeInputs.hidden = !state.loopEnabled;
        }
        if (dom.melismaTrainerBtn) {
            dom.melismaTrainerBtn.classList.toggle('active', Boolean(state.melismaTrainerEnabled));
            dom.melismaTrainerBtn.setAttribute('aria-pressed', String(Boolean(state.melismaTrainerEnabled)));
            dom.melismaTrainerBtn.textContent = state.melismaTrainerEnabled
                ? `Trainer ${state.tempoPercent}%`
                : '50→110%';
        }
        updateLoopTrackHighlight();
        updateStaffBarNumberLoopMarkers();
        renderSavedSectionsUI();
        syncActiveLoopBannerUI();
        syncMobileUI();
    }

    function syncActiveLoopBannerUI() {
        if (!dom.activeLoopBanner || !dom.activeLoopBannerText) return;
        if (!state.scoreLoaded || !state.loopEnabled || state.loopPickMode) {
            dom.activeLoopBanner.hidden = true;
            return;
        }
        const isNotePrecise = typeof state.loopCustomStartTicks === 'number' && typeof state.loopCustomEndTicks === 'number';
        const baseRange = state.loopStartBar === state.loopEndBar
            ? `Bar ${state.loopStartBar}`
            : `Bars ${state.loopStartBar}–${state.loopEndBar}`;
        dom.activeLoopBannerText.textContent = isNotePrecise
            ? `Looping ${baseRange} (Notes)`
            : `Looping ${baseRange}`;
        dom.activeLoopBanner.hidden = false;
    }

    function exitActiveLoop({ showToast = true } = {}) {
        if (!state.loopEnabled) return;
        if (state.melismaTrainerEnabled) {
            toggleMelismaTrainer(false);
        }
        state.loopEnabled = false;
        state.loopCustomStartTicks = null;
        state.loopCustomEndTicks = null;
        clearLoopNoteAnchorHighlights();
        cancelLoopPickMode();
        syncLoopInputsUI();
    }

    // ===========================================
    // SAVED DIFFICULT SECTIONS (PER-SCORE LOCALSTORAGE + SHARE LINK)
    // ===========================================

    const SAVED_SECTIONS_STORAGE_PREFIX = 'pyp_saved_sections_v1::';

    function getAllCandidateStorageKeysForCurrentScore() {
        if (!state.scoreLoaded) return [];
        const normTitle = String(state.scoreTitle || 'untitled')
            .trim()
            .toLowerCase()
            .replace(/\s+/g, '_');
        const folderFile = (dom.scoresFolderSelect?.value || '').trim().toLowerCase().replace(/\\/g, '/');
        const numBars = getWrittenBarCount();
        const numParts = Object.keys(state.parts).length || 0;

        const keys = [`${SAVED_SECTIONS_STORAGE_PREFIX}${normTitle}`];
        if (folderFile) {
            keys.push(`${SAVED_SECTIONS_STORAGE_PREFIX}${folderFile}`);
            keys.push(`${SAVED_SECTIONS_STORAGE_PREFIX}${folderFile.replace(/\s+/g, '_')}`);
        }
        keys.push(`${SAVED_SECTIONS_STORAGE_PREFIX}${normTitle}::${numBars}b_${numParts}p`);
        return [...new Set(keys)];
    }

    function getActiveScoreStorageKey() {
        const keys = getAllCandidateStorageKeysForCurrentScore();
        return keys[0] || null;
    }

    /**
     * Validates and re-anchors a saved section against the currently loaded score's live barData & cursorSteps.
     * Prevents any errors if a preloaded or uploaded score was edited (lyrics added, notes adjusted, parts added, or bars changed).
     */
    function sanitizeSavedSectionForLiveScore(item) {
        if (!item || typeof item.startBar !== 'number' || typeof item.endBar !== 'number') return null;
        const maxBars = getWrittenBarCount();
        if (maxBars <= 0 || !state.barData.length) return null;

        const startBar = Math.max(1, Math.min(maxBars, Math.round(item.startBar)));
        const endBar = Math.max(startBar, Math.min(maxBars, Math.round(item.endBar)));
        const sIdx = findPlayBarIndexByNumber(startBar, 0);
        const eIdx = findPlayBarIndexByNumber(endBar, Math.max(0, sIdx));
        const sBarObj = state.barData[sIdx];
        const eBarObj = state.barData[Math.max(sIdx, eIdx)];
        if (!sBarObj || !eBarObj) return null;

        const barStartTicks = sBarObj.startTicks;
        const barEndTicks = eBarObj.endTicks;
        const isNotePrecise = Boolean(item.isNotePrecise);

        let startTicks = barStartTicks;
        let endTicks = barEndTicks;

        if (isNotePrecise && typeof item.startTicks === 'number' && typeof item.endTicks === 'number') {
            // Clamp note-precise ticks safely inside [barStartTicks, barEndTicks] and snap startTicks to nearest live cursor step
            const rawStart = Math.max(barStartTicks, Math.min(barEndTicks - 12, item.startTicks));
            const snappedStepIdx = getStepIndexAtTicks(rawStart);
            const snappedStep = state.cursorSteps[snappedStepIdx];
            startTicks = (snappedStep && snappedStep.ticks >= barStartTicks && snappedStep.ticks < barEndTicks)
                ? snappedStep.ticks
                : rawStart;
            endTicks = Math.max(startTicks + 12, Math.min(barEndTicks, item.endTicks));
        }

        const baseLabel = startBar === endBar ? `Bar ${startBar}` : `Bars ${startBar}–${endBar}`;
        return {
            id: item.id || `sec_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
            startBar,
            endBar,
            startTicks,
            endTicks,
            isNotePrecise,
            label: isNotePrecise ? `${baseLabel} (Notes)` : baseLabel,
        };
    }

    function loadSavedSectionsForCurrentScore() {
        state.savedSections = [];
        const candidateKeys = getAllCandidateStorageKeysForCurrentScore();
        if (!candidateKeys.length) {
            renderSavedSectionsUI();
            return;
        }
        try {
            let raw = null;
            for (const k of candidateKeys) {
                raw = window.localStorage.getItem(k);
                if (raw) break;
            }
            if (raw) {
                const parsed = JSON.parse(raw);
                if (Array.isArray(parsed)) {
                    state.savedSections = parsed
                        .map((item) => sanitizeSavedSectionForLiveScore(item))
                        .filter(Boolean);
                }
            }
        } catch (err) {
            console.warn('[PYP] Could not load saved sections from localStorage:', err);
        }
        applyPendingUrlMarksIfMatchingScore();
        persistSavedSectionsForCurrentScore();
        renderSavedSectionsUI();
    }

    function persistSavedSectionsForCurrentScore() {
        const candidateKeys = getAllCandidateStorageKeysForCurrentScore();
        if (!candidateKeys.length) return;
        const primaryKey = candidateKeys[0];
        try {
            // Always remove any legacy/secondary keys so deleted sections can never resurrect on reload
            for (let i = 1; i < candidateKeys.length; i++) {
                window.localStorage.removeItem(candidateKeys[i]);
            }
            if (!state.savedSections.length) {
                window.localStorage.removeItem(primaryKey);
            } else {
                window.localStorage.setItem(primaryKey, JSON.stringify(state.savedSections));
            }
        } catch (err) {
            console.warn('[PYP] Could not save sections to localStorage:', err);
        }
    }

    function saveCurrentLoopAsDifficultSection() {
        if (!state.scoreLoaded || !state.barData.length) return;
        if (!state.loopEnabled) {
            toast('Enable an A–B loop first to save it as a difficult section', 'info');
            return;
        }

        const { startTicks, endTicks } = getLoopBoundsTicks();
        const startBar = state.loopStartBar;
        const endBar = state.loopEndBar;
        const isNotePrecise = typeof state.loopCustomStartTicks === 'number' && typeof state.loopCustomEndTicks === 'number';

        // Avoid exact duplicates
        const existing = state.savedSections.find(
            (s) => s.startBar === startBar && s.endBar === endBar && s.startTicks === startTicks && s.endTicks === endTicks
        );
        if (existing) {
            toast(`Section "${existing.label}" is already saved`, 'info', 2200);
            return;
        }

        const baseLabel = startBar === endBar ? `Bar ${startBar}` : `Bars ${startBar}–${endBar}`;
        const label = isNotePrecise ? `${baseLabel} (Notes)` : baseLabel;

        const newEntry = {
            id: `sec_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
            startBar,
            endBar,
            startTicks,
            endTicks,
            isNotePrecise,
            label,
        };

        state.savedSections.push(newEntry);
        state.savedSections.sort((a, b) => (a.startTicks - b.startTicks) || (a.endTicks - b.endTicks));
        persistSavedSectionsForCurrentScore();
        renderSavedSectionsUI();
        toast(`Saved section: ${label}`, 'success', 2600);
    }

    function activateSavedSection(sectionId) {
        if (!state.scoreLoaded || !state.barData.length) return;
        const entry = state.savedSections.find((s) => s.id === sectionId);
        if (!entry) return;

        // If this saved section is already actively looping, clicking it again toggles the loop OFF!
        if (state.loopEnabled) {
            const currBounds = getLoopBoundsTicks();
            const isAlreadyActive =
                Math.abs(currBounds.startTicks - entry.startTicks) <= 6 &&
                Math.abs(currBounds.endTicks - entry.endTicks) <= 6;
            if (isAlreadyActive) {
                exitActiveLoop({ showToast: true });
                return;
            }
        }

        const maxWrittenBars = Math.max(1, getWrittenBarCount());
        state.loopStartBar = Math.max(1, Math.min(maxWrittenBars, entry.startBar));
        state.loopEndBar = Math.max(state.loopStartBar, Math.min(maxWrittenBars, entry.endBar));
        if (entry.isNotePrecise && typeof entry.startTicks === 'number' && typeof entry.endTicks === 'number') {
            state.loopCustomStartTicks = Math.max(0, Math.min(state.totalMusicalTicks, entry.startTicks));
            state.loopCustomEndTicks = Math.max(state.loopCustomStartTicks + 12, Math.min(state.totalMusicalTicks, entry.endTicks));
        } else {
            state.loopCustomStartTicks = null;
            state.loopCustomEndTicks = null;
        }
        clearLoopNoteAnchorHighlights();
        state.loopEnabled = true;
        cancelLoopPickMode();
        syncLoopInputsUI();

        const targetTicks = getLoopBoundsTicks().startTicks;
        seekToTicks(targetTicks, { snapScroll: true, keepPlaying: state.isPlaying });
        toast(`Loaded section: ${entry.label}`, 'info', 2200);
    }

    function deleteSavedSection(sectionId) {
        const idx = state.savedSections.findIndex((s) => s.id === sectionId);
        if (idx === -1) return;
        const [removed] = state.savedSections.splice(idx, 1);
        state.pendingUrlMarks = null;
        clearSharedUrlHash();
        persistSavedSectionsForCurrentScore();
        renderSavedSectionsUI();
        toast(`Removed saved section: ${removed.label}`, 'info', 2200);
    }

    function clearAllSavedSectionsForCurrentScore() {
        if (!state.savedSections.length) return;
        const count = state.savedSections.length;
        state.savedSections = [];
        state.pendingUrlMarks = null;
        clearSharedUrlHash();
        persistSavedSectionsForCurrentScore();
        renderSavedSectionsUI();
        toast(`Cleared all ${count} saved section${count === 1 ? '' : 's'} for this score`, 'info', 2600);
    }

    function renderSavedSectionsUI() {
        const row = dom.savedSectionsRow;
        const list = dom.savedSectionsList;
        if (!row || !list) return;

        if (!state.scoreLoaded || !Array.isArray(state.savedSections) || state.savedSections.length === 0) {
            row.hidden = true;
            list.innerHTML = '';
            renderSavedSectionScoreShades();
            return;
        }

        row.hidden = false;
        list.innerHTML = '';
        const currBounds = state.loopEnabled ? getLoopBoundsTicks() : null;
        const frag = document.createDocumentFragment();

        for (let idx = 0; idx < state.savedSections.length; idx++) {
            const sec = state.savedSections[idx];
            const shadeClass = `sec-shade-${idx % 5}`;
            const isActive = Boolean(
                state.loopEnabled &&
                currBounds &&
                Math.abs(currBounds.startTicks - sec.startTicks) <= 6 &&
                Math.abs(currBounds.endTicks - sec.endTicks) <= 6
            );

            const chip = document.createElement('div');
            chip.className = `saved-section-chip ${shadeClass}${isActive ? ' active' : ''}`;
            chip.setAttribute('role', 'listitem');

            const jumpBtn = document.createElement('button');
            jumpBtn.type = 'button';
            jumpBtn.className = 'saved-section-jump-btn';
            jumpBtn.textContent = isActive ? `🔁 ${sec.label}` : sec.label;
            jumpBtn.title = isActive
                ? `Currently looping ${sec.label} — click to exit loop`
                : `Click to jump to and loop ${sec.label}`;
            jumpBtn.addEventListener('click', () => {
                activateSavedSection(sec.id);
            });

            const delBtn = document.createElement('button');
            delBtn.type = 'button';
            delBtn.className = 'saved-section-del-btn';
            delBtn.textContent = '×';
            delBtn.title = `Delete saved section ${sec.label}`;
            delBtn.setAttribute('aria-label', `Delete saved section ${sec.label}`);
            delBtn.addEventListener('click', (e) => {
                e.stopPropagation();
                deleteSavedSection(sec.id);
            });

            chip.appendChild(jumpBtn);
            chip.appendChild(delBtn);
            frag.appendChild(chip);
        }

        list.appendChild(frag);
        renderSavedSectionScoreShades();
    }

    /**
     * Renders distinct shaded background overlays directly on the sheet music (and on the timeline track)
     * for each saved difficult section so marked sections visually stand out on the score.
     */
    function renderSavedSectionScoreShades() {
        const box = dom.scoreDisplayArea;
        const inner = box ? (box.querySelector('.osmd-score-inner') || box) : null;

        // 1. Update timeline scrubber saved section marks
        if (dom.sliderWithTicks) {
            dom.sliderWithTicks.querySelectorAll('.timeline-saved-section-mark').forEach((el) => el.remove());
            if (state.scoreLoaded && state.totalMusicalTicks > 0 && Array.isArray(state.savedSections) && state.savedSections.length > 0) {
                for (let idx = 0; idx < state.savedSections.length; idx++) {
                    const sec = state.savedSections[idx];
                    const shadeClass = `sec-shade-${idx % 5}`;
                    const leftPct = Math.max(0, Math.min(100, (sec.startTicks / state.totalMusicalTicks) * 100));
                    const widthPct = Math.max(0.6, Math.min(100 - leftPct, ((sec.endTicks - sec.startTicks) / state.totalMusicalTicks) * 100));
                    const mark = document.createElement('div');
                    mark.className = `timeline-saved-section-mark ${shadeClass}`;
                    mark.style.left = `calc(8px + (100% - 16px) * ${(leftPct / 100).toFixed(4)})`;
                    mark.style.width = `calc((100% - 16px) * ${(widthPct / 100).toFixed(4)})`;
                    dom.sliderWithTicks.appendChild(mark);
                }
            }
        }

        if (!inner) return;
        let layer = inner.querySelector('.saved-sections-score-layer');
        if (!state.scoreLoaded || !state.osmd || !Array.isArray(state.savedSections) || state.savedSections.length === 0) {
            if (layer) layer.remove();
            return;
        }

        if (!layer) {
            layer = document.createElement('div');
            layer.className = 'saved-sections-score-layer';
            inner.insertBefore(layer, inner.firstChild);
        } else {
            layer.innerHTML = '';
        }

        const mList = state.osmd.GraphicSheet?.MeasureList;
        if (!Array.isArray(mList) || mList.length === 0) return;

        const effZoom = getEffectiveOsmdZoom();
        const unitToPx = 10 * effZoom;
        const frag = document.createDocumentFragment();

        for (let idx = 0; idx < state.savedSections.length; idx++) {
            const sec = state.savedSections[idx];
            const shadeClass = `sec-shade-${idx % 5}`;
            const startM = Math.max(0, (sec.startBar || 1) - 1);
            const endM = Math.min(mList.length - 1, (sec.endBar || sec.startBar || 1) - 1);

            const rowBoxes = [];
            for (let mIdx = startM; mIdx <= endM; mIdx++) {
                const col = mList[mIdx];
                if (!Array.isArray(col)) continue;

                let minX = Infinity;
                let maxX = -Infinity;
                let minY = Infinity;
                let maxY = -Infinity;

                for (let sIdx = 0; sIdx < col.length; sIdx++) {
                    const gm = col[sIdx];
                    if (!gm || gm.isReducedToMultiRest) continue;
                    const pos = gm.PositionAndShape?.AbsolutePosition;
                    const size = gm.PositionAndShape?.Size;
                    if (!pos || !size || !(size.width > 0.01)) continue;
                    if (mIdx > 0 && pos.x <= 0.01) continue;

                    minX = Math.min(minX, pos.x * unitToPx);
                    maxX = Math.max(maxX, (pos.x + size.width) * unitToPx);
                    minY = Math.min(minY, Math.max(0, (pos.y - 1.2) * unitToPx));
                    maxY = Math.max(maxY, (pos.y + (size.height > 0 ? size.height : 4.0) + 1.2) * unitToPx);
                }

                if (!Number.isFinite(minX) || !Number.isFinite(maxX) || maxX <= minX) continue;

                // Narrow horizontal span to exact note bounds on start/end measure if note-precise
                if (sec.isNotePrecise && state.cursorSteps.length > 0) {
                    if (mIdx === startM && typeof sec.startTicks === 'number') {
                        const sStep = state.cursorSteps[getStepIndexAtTicks(sec.startTicks)];
                        if (sStep && sStep.measureIndex === mIdx && sStep.x >= minX && sStep.x < maxX - 6) {
                            minX = Math.max(minX, sStep.x - 6 * effZoom);
                        }
                    }
                    if (mIdx === endM && typeof sec.endTicks === 'number') {
                        const eStep = state.cursorSteps[getStepIndexAtTicks(Math.max(sec.startTicks, sec.endTicks - 4))];
                        if (eStep && eStep.measureIndex === mIdx && eStep.x > minX) {
                            maxX = Math.min(maxX, eStep.x + 22 * effZoom);
                        }
                    }
                }

                const lastBox = rowBoxes[rowBoxes.length - 1];
                if (lastBox && Math.abs(lastBox.minY - minY) < 14 && minX >= lastBox.minX - 8) {
                    lastBox.maxX = Math.max(lastBox.maxX, maxX);
                    lastBox.minY = Math.min(lastBox.minY, minY);
                    lastBox.maxY = Math.max(lastBox.maxY, maxY);
                } else {
                    rowBoxes.push({ minX, maxX, minY, maxY });
                }
            }

            for (const rb of rowBoxes) {
                const shadeEl = document.createElement('div');
                shadeEl.className = `score-saved-section-shade ${shadeClass}`;
                shadeEl.style.left = `${rb.minX.toFixed(1)}px`;
                shadeEl.style.top = `${rb.minY.toFixed(1)}px`;
                shadeEl.style.width = `${Math.max(12, rb.maxX - rb.minX).toFixed(1)}px`;
                shadeEl.style.height = `${Math.max(30, rb.maxY - rb.minY).toFixed(1)}px`;
                frag.appendChild(shadeEl);
            }
        }

        layer.appendChild(frag);
    }

    function copyShareableSavedSectionsLink() {
        if (!state.scoreLoaded || !state.savedSections.length) {
            toast('Save at least one difficult section first to share a link', 'info');
            return;
        }

        const params = new URLSearchParams();
        const folderVal = dom.scoresFolderSelect?.value || '';
        if (folderVal && !folderVal.startsWith(USER_PLAYLIST_PREFIX)) {
            params.set('score', folderVal);
        } else if (state.scoreTitle) {
            params.set('title', state.scoreTitle);
        }

        const highlightedPart = Object.values(state.parts).find((p) => p.highlighted);
        if (highlightedPart) {
            params.set('part', highlightedPart.name);
        }

        // Encode each saved section as startBar-endBar:startTicks-endTicks:isNotePrecise
        const marksStr = state.savedSections
            .map((s) => `${s.startBar}-${s.endBar}.${s.startTicks}-${s.endTicks}.${s.isNotePrecise ? 1 : 0}`)
            .join(',');
        params.set('marks', marksStr);

        const baseUrl = `${window.location.origin}${window.location.pathname}${window.location.search}`;
        const shareUrl = `${baseUrl}#${params.toString()}`;

        if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
            navigator.clipboard.writeText(shareUrl).then(() => {
                toast('Copied practice link with saved sections to clipboard!', 'success', 3200);
            }).catch(() => {
                window.location.hash = params.toString();
                toast('Updated browser URL with saved sections — copy it from the address bar!', 'info', 3400);
            });
        } else {
            window.location.hash = params.toString();
            toast('Updated browser URL with saved sections — copy it from the address bar!', 'info', 3400);
        }
    }

    function clearSharedUrlHash() {
        if (!window.location.hash) return;
        try {
            window.history.replaceState(null, '', `${window.location.pathname}${window.location.search}`);
        } catch (_) { /* ignore */ }
    }

    function commitImportedUrlSections(incomingSanitized, mode = 'replace') {
        if (!Array.isArray(incomingSanitized) || !incomingSanitized.length) return;

        if (mode === 'replace') {
            state.savedSections = [...incomingSanitized];
            state.savedSections.sort((a, b) => (a.startTicks - b.startTicks) || (a.endTicks - b.endTicks));
            persistSavedSectionsForCurrentScore();
            renderSavedSectionsUI();
            toast(`Updated saved sections from link (${state.savedSections.length} section${state.savedSections.length === 1 ? '' : 's'})`, 'success', 3200);
        } else {
            let added = 0;
            for (const sanitized of incomingSanitized) {
                const exists = state.savedSections.some(
                    (s) =>
                        s.startBar === sanitized.startBar &&
                        s.endBar === sanitized.endBar &&
                        Math.abs(s.startTicks - sanitized.startTicks) <= 6 &&
                        Math.abs(s.endTicks - sanitized.endTicks) <= 6
                );
                if (!exists) {
                    state.savedSections.push(sanitized);
                    added++;
                }
            }
            state.savedSections.sort((a, b) => (a.startTicks - b.startTicks) || (a.endTicks - b.endTicks));
            persistSavedSectionsForCurrentScore();
            renderSavedSectionsUI();
            toast(`Combined shared sections (${added} new added, ${state.savedSections.length} total)`, 'success', 3200);
        }
    }

    function openImportMarksConflictModal(incomingSanitized) {
        const modal = document.getElementById('importMarksModal');
        const desc = document.getElementById('importMarksModalDesc');
        if (!modal) {
            commitImportedUrlSections(incomingSanitized, 'replace');
            return;
        }
        state.pendingConflictMarks = incomingSanitized;
        if (desc) {
            desc.textContent = `This device already has ${state.savedSections.length} saved section${state.savedSections.length === 1 ? '' : 's'} for "${state.scoreTitle}", and the shared link has ${incomingSanitized.length}. Would you like to replace this device's sections with the link, or combine both?`;
        }
        modal.hidden = false;
    }

    function closeImportMarksConflictModal() {
        const modal = document.getElementById('importMarksModal');
        if (modal) modal.hidden = true;
        state.pendingConflictMarks = null;
    }

    function applyPendingUrlMarksIfMatchingScore() {
        if (!state.pendingUrlMarks || !state.scoreLoaded || !state.barData.length) return;
        const pending = state.pendingUrlMarks;

        // If the share link was created for a specific user-uploaded score title, verify it matches the file they opened
        if (pending.title && !pending.scoreFile) {
            const normPending = pending.title.trim().toLowerCase();
            const normLoaded = (state.scoreTitle || '').trim().toLowerCase();
            if (normPending && normLoaded && normPending !== normLoaded && !normLoaded.includes(normPending) && !normPending.includes(normLoaded)) {
                toast(`Note: Shared sections are for "${pending.title}". Open that file to apply them.`, 'info', 4500);
                return;
            }
        }

        if (pending.partName) {
            const matchPart = Object.values(state.parts).find(
                (p) => p.name.toLowerCase() === pending.partName.toLowerCase()
            );
            if (matchPart && !matchPart.highlighted) {
                togglePartHighlight(matchPart.id);
            }
        }

        if (Array.isArray(pending.marks) && pending.marks.length > 0) {
            const incomingSanitized = pending.marks
                .map((m) => sanitizeSavedSectionForLiveScore(m))
                .filter(Boolean);

            if (incomingSanitized.length > 0) {
                if (state.savedSections.length === 0) {
                    // No existing sections on this device -> apply directly
                    commitImportedUrlSections(incomingSanitized, 'replace');
                } else {
                    // Check if incoming list is already identical to existing list
                    const isIdentical =
                        incomingSanitized.length === state.savedSections.length &&
                        incomingSanitized.every((inc) =>
                            state.savedSections.some(
                                (s) =>
                                    s.startBar === inc.startBar &&
                                    s.endBar === inc.endBar &&
                                    Math.abs(s.startTicks - inc.startTicks) <= 6 &&
                                    Math.abs(s.endTicks - inc.endTicks) <= 6
                            )
                        );
                    if (!isIdentical) {
                        openImportMarksConflictModal(incomingSanitized);
                    }
                }
            }
        }
        state.pendingUrlMarks = null;
        clearSharedUrlHash();
    }

    function checkUrlHashForSharedSectionsOnStartup() {
        const rawHash = (window.location.hash || '').replace(/^#/, '').trim();
        if (!rawHash) return;
        try {
            const params = new URLSearchParams(rawHash);
            const scoreFile = params.get('score') || '';
            const title = params.get('title') || '';
            const partName = params.get('part') || '';
            const marksRaw = params.get('marks') || '';

            const marks = [];
            if (marksRaw) {
                for (const token of marksRaw.split(',')) {
                    const parts = token.trim().split('.');
                    const [sBarStr, eBarStr] = (parts[0] || '').split('-');
                    const [sTickStr, eTickStr] = (parts[1] || '').split('-');
                    const sBar = parseInt(sBarStr, 10);
                    const eBar = parseInt(eBarStr || sBarStr, 10);
                    if (sBar > 0 && eBar >= sBar) {
                        marks.push({
                            startBar: sBar,
                            endBar: eBar,
                            startTicks: sTickStr ? parseInt(sTickStr, 10) : null,
                            endTicks: eTickStr ? parseInt(eTickStr, 10) : null,
                            isNotePrecise: parts[2] === '1',
                        });
                    }
                }
            }

            if (marks.length > 0 || partName) {
                state.pendingUrlMarks = { scoreFile, title, partName, marks };
            }
            if (scoreFile) {
                const alreadyLoadedSameFolderFile =
                    state.scoreLoaded &&
                    dom.scoresFolderSelect &&
                    dom.scoresFolderSelect.value === scoreFile;
                if (alreadyLoadedSameFolderFile) {
                    applyPendingUrlMarksIfMatchingScore();
                } else {
                    if (dom.scoresFolderSelect) dom.scoresFolderSelect.value = scoreFile;
                    loadScoreFromScoresFolder(scoreFile);
                }
            } else if (title && (marks.length > 0 || partName)) {
                if (state.scoreLoaded && (state.scoreTitle || '').trim().toLowerCase() === title.trim().toLowerCase()) {
                    applyPendingUrlMarksIfMatchingScore();
                } else {
                    // User opened a Share Link for a custom uploaded file (.mid / .xml / .mxl)
                    window.setTimeout(() => {
                        toast(`Shared sections ready for "${title}" — please open "${title}" from your device to load them.`, 'info', 6500);
                    }, 350);
                }
            }
        } catch (err) {
            console.warn('[PYP] Failed to parse URL hash parameters:', err);
        }
    }

    function toggleMelismaTrainer(forceState) {
        const nextState = typeof forceState === 'boolean' ? forceState : !state.melismaTrainerEnabled;
        if (nextState === state.melismaTrainerEnabled) return;

        if (nextState) {
            state.melismaMainTempoPercent = state.tempoPercent || CONFIG.DEFAULT_TEMPO_PERCENT;
            state.melismaTrainerEnabled = true;
            applyTempoPercent(50);
            syncLoopInputsUI();
            toast(`Melisma Trainer ON: Starting at 50%, +5% per loop up to 110% (main tempo: ${state.melismaMainTempoPercent}%)`, 'info', 3400);
        } else {
            state.melismaTrainerEnabled = false;
            const restorePct = state.melismaMainTempoPercent || CONFIG.DEFAULT_TEMPO_PERCENT;
            applyTempoPercent(restorePct);
            syncLoopInputsUI();
            toast(`Melisma Trainer OFF: Restored main tempo (${restorePct}%)`);
        }
    }

    function advanceMelismaTrainerOnLoopWrap() {
        if (!state.melismaTrainerEnabled) return;
        if (state.tempoPercent >= 110) {
            state.melismaTrainerEnabled = false;
            const restorePct = state.melismaMainTempoPercent || CONFIG.DEFAULT_TEMPO_PERCENT;
            applyTempoPercent(restorePct);
            syncLoopInputsUI();
            toast(`Melisma Trainer complete (50% → 110%)! Reset to main tempo (${restorePct}%)`, 'success', 3600);
        } else {
            const nextPct = Math.min(110, state.tempoPercent + 5);
            applyTempoPercent(nextPct);
            syncLoopInputsUI();
            toast(`Melisma Trainer: ${nextPct}% (${Math.round(getEffectiveBpm())} BPM)`, 'info', 1800);
        }
    }

    function syncLoopPickBannerUI() {
        const activeMode = state.loopPickMode;
        if (dom.loopPickScoreBtn) {
            dom.loopPickScoreBtn.classList.toggle('active', Boolean(activeMode));
        }
        if (dom.loopPickBanner && dom.loopPickBannerText) {
            if (!activeMode || !state.scoreLoaded) {
                dom.loopPickBanner.hidden = true;
            } else if (activeMode === 'awaiting-start') {
                dom.loopPickBannerText.textContent = 'Loop A–B: Click or tap start note (A) on the score…';
                dom.loopPickBanner.hidden = false;
            } else if (activeMode === 'awaiting-end') {
                const hint = state.loopPickSource === 'shift'
                    ? 'Shift+Click end note (B) to start loop…'
                    : 'Tap end note (B) to start loop…';
                dom.loopPickBannerText.textContent = `Loop Start (A): Bar ${state.loopPickAnchorBar} — ${hint}`;
                dom.loopPickBanner.hidden = false;
            }
        }
        updateStaffBarNumberLoopMarkers();
        refreshLoopNoteAnchorHighlights();
        syncActiveLoopBannerUI();
    }

    function clearLoopNoteAnchorHighlights() {
        const box = dom.scoreDisplayArea;
        if (box) {
            box.querySelectorAll('.note-loop-anchor').forEach((el) => {
                el.classList.remove('note-loop-anchor');
            });
        }
        state.loopAnchorSvgA = null;
        state.loopAnchorSvgB = null;
    }

    function refreshLoopNoteAnchorHighlights() {
        const box = dom.scoreDisplayArea;
        if (!box) return;
        box.querySelectorAll('.note-loop-anchor').forEach((el) => {
            el.classList.remove('note-loop-anchor');
        });
        if (state.loopPickMode === 'awaiting-end' && state.loopPickAnchor?.svgEl) {
            state.loopPickAnchor.svgEl.classList.add('note-loop-anchor');
            return;
        }
        if (state.loopEnabled) {
            if (state.loopAnchorSvgA) state.loopAnchorSvgA.classList.add('note-loop-anchor');
            if (state.loopAnchorSvgB) state.loopAnchorSvgB.classList.add('note-loop-anchor');
        }
    }

    function cancelLoopPickMode() {
        if (!state.loopEnabled) {
            state.loopCustomStartTicks = null;
            state.loopCustomEndTicks = null;
            clearLoopNoteAnchorHighlights();
        }
        if (!state.loopPickMode && state.loopPickAnchorBar === null && !state.loopPickAnchor) return;
        state.loopPickMode = null;
        state.loopPickSource = null;
        state.loopPickAnchor = null;
        state.loopPickAnchorBar = null;
        syncLoopPickBannerUI();
    }

    function updateStaffBarNumberLoopMarkers() {
        const box = dom.scoreDisplayArea;
        if (!box) return;
        const badges = box.querySelectorAll('.staff-bar-number');
        if (!badges.length) return;

        const isPendingA = state.loopPickMode === 'awaiting-end' && typeof state.loopPickAnchorBar === 'number';
        const pendingBar = state.loopPickAnchorBar;
        const loopActive = Boolean(state.loopEnabled);
        const sBar = state.loopStartBar;
        const eBar = state.loopEndBar;

        badges.forEach((badge) => {
            const barNum = parseInt(badge.dataset.barNumber, 10);
            if (!barNum) return;

            badge.classList.remove('loop-pending-a', 'loop-anchor-a', 'loop-anchor-b', 'loop-in-range');

            if (isPendingA && barNum === pendingBar) {
                badge.classList.add('loop-pending-a');
                badge.textContent = `A · ${barNum}`;
                return;
            }

            if (loopActive && barNum >= sBar && barNum <= eBar) {
                if (sBar === eBar && barNum === sBar) {
                    badge.classList.add('loop-anchor-a');
                    badge.textContent = `A–B · ${barNum}`;
                } else if (barNum === sBar) {
                    badge.classList.add('loop-anchor-a');
                    badge.textContent = `A · ${barNum}`;
                } else if (barNum === eBar) {
                    badge.classList.add('loop-anchor-b');
                    badge.textContent = `B · ${barNum}`;
                } else {
                    badge.classList.add('loop-in-range');
                    badge.textContent = String(barNum);
                }
            } else {
                badge.textContent = String(barNum);
            }
        });
    }

    /**
     * Handles selecting point A or point B of a note-precise (or bar-based) A–B Loop directly on the score
     * (via Shift+Click, Mobile Long-Press, Pick A–B mode, or tapping Bar Number badges).
     */
    function selectLoopPointOnScore({ barNumber, startTicks, endTicks, svgEl = null, source = 'shift' }) {
        if (!state.scoreLoaded || !state.barData.length) return;
        const writtenBars = state.sourceBarData.length ? state.sourceBarData : state.barData;
        const maxBar = writtenBars[writtenBars.length - 1]?.barNumber || writtenBars.length;
        const clampedBar = Math.max(1, Math.min(maxBar, barNumber));
        const barIdx = findPlayBarIndexByNumber(clampedBar, 0);
        const barObj = state.barData[barIdx] || state.barData[0];
        const ptStartTicks = typeof startTicks === 'number' ? startTicks : (barObj ? barObj.startTicks : 0);
        const ptEndTicks = typeof endTicks === 'number' ? endTicks : (barObj ? barObj.endTicks : state.totalMusicalTicks);

        if (state.loopPickMode !== 'awaiting-end' || !state.loopPickAnchor) {
            // Set Point A (Start Note / Bar Anchor)
            state.loopPickAnchor = {
                barNumber: clampedBar,
                startTicks: ptStartTicks,
                endTicks: ptEndTicks,
                svgEl,
            };
            state.loopPickAnchorBar = clampedBar;
            state.loopPickMode = 'awaiting-end';
            state.loopPickSource = source;
            syncLoopPickBannerUI();

            seekToTicks(ptStartTicks, { snapScroll: false, keepPlaying: state.isPlaying, keepViewport: !state.isPlaying });
            const nextActionHint = source === 'shift' ? 'Shift+Click second note or bar (B)' : 'tap second note or bar (B)';
            toast(`Loop Start (A) set in Bar ${clampedBar} — ${nextActionHint}`, 'info', 2800);
        } else {
            // Set Point B (Complete Note-Precise A-B Loop)
            const ptA = state.loopPickAnchor;
            const ptB = {
                barNumber: clampedBar,
                startTicks: ptStartTicks,
                endTicks: ptEndTicks,
                svgEl,
            };

            const firstPt = ptA.startTicks <= ptB.startTicks ? ptA : ptB;
            const secondPt = ptA.startTicks <= ptB.startTicks ? ptB : ptA;

            const minNoteSpan = Math.max(12, Math.round(state.ticksPerWhole * 0.0625));
            state.loopCustomStartTicks = Math.max(0, firstPt.startTicks);
            state.loopCustomEndTicks = Math.min(
                state.totalMusicalTicks,
                Math.max(firstPt.startTicks + minNoteSpan, secondPt.endTicks)
            );
            state.loopStartBar = firstPt.barNumber;
            state.loopEndBar = secondPt.barNumber;
            state.loopAnchorSvgA = firstPt.svgEl || null;
            state.loopAnchorSvgB = secondPt.svgEl || null;
            state.loopEnabled = true;

            state.loopPickMode = null;
            state.loopPickSource = null;
            state.loopPickAnchor = null;
            state.loopPickAnchorBar = null;

            syncLoopInputsUI();
            syncLoopPickBannerUI();

            seekToTicks(state.loopCustomStartTicks, {
                snapScroll: false,
                keepPlaying: state.isPlaying,
                keepViewport: !state.isPlaying,
                glideCamera: state.isPlaying,
            });
            const rangeLabel = firstPt.barNumber === secondPt.barNumber
                ? `Bar ${firstPt.barNumber}`
                : `Bars ${firstPt.barNumber}–${secondPt.barNumber}`;
            toast(`Note Loop enabled (${rangeLabel})`, 'success', 2800);
        }
    }

    function selectLoopBarPointOnScore(clickedBarNum, source = 'shift') {
        if (!state.scoreLoaded || !state.barData.length) return;
        const barIdx = findPlayBarIndexByNumber(clickedBarNum, 0);
        const barObj = state.barData[barIdx] || state.barData[0];
        selectLoopPointOnScore({
            barNumber: clickedBarNum,
            startTicks: barObj ? barObj.startTicks : 0,
            endTicks: barObj ? barObj.endTicks : state.totalMusicalTicks,
            svgEl: null,
            source,
        });
    }

    function updateLoopTrackHighlight() {
        const showLoop = Boolean(state.loopEnabled && state.barData.length > 0 && state.totalMusicalTicks > 0);
        const mobLoops = [
            document.getElementById('mobDockScrubLoop'),
            document.getElementById('vpMobScrubLoop'),
        ];

        if (!showLoop) {
            if (dom.loopTrackHighlight) dom.loopTrackHighlight.hidden = true;
            mobLoops.forEach((m) => { if (m) m.hidden = true; });
            return;
        }

        const { startTicks, endTicks } = getLoopBoundsTicks();
        const leftPct = Math.max(0, Math.min(100, (startTicks / state.totalMusicalTicks) * 100));
        const widthPct = Math.max(0.6, Math.min(100 - leftPct, ((endTicks - startTicks) / state.totalMusicalTicks) * 100));

        if (dom.loopTrackHighlight) {
            dom.loopTrackHighlight.style.left = `calc(8px + (100% - 16px) * ${(leftPct / 100).toFixed(4)})`;
            dom.loopTrackHighlight.style.width = `calc((100% - 16px) * ${(widthPct / 100).toFixed(4)})`;
            dom.loopTrackHighlight.hidden = false;
        }
        mobLoops.forEach((m) => {
            if (!m) return;
            m.style.left = `${leftPct.toFixed(3)}%`;
            m.style.width = `${widthPct.toFixed(3)}%`;
            m.hidden = false;
        });
    }

    function updateResetMixerVisibility() {
        if (!dom.resetMixerBtn) return;
        const partList = Object.values(state.parts);
        const isModified = partList.some(
            (p) =>
                p.muted ||
                p.soloed ||
                p.highlighted ||
                p.centered ||
                Boolean(p.hidden) !== Boolean(p.defaultHidden) ||
                p.volume !== CONFIG.DEFAULT_PART_VOLUME ||
                (p.detectedPatchId && p.patchId !== p.detectedPatchId)
        );
        dom.resetMixerBtn.hidden = !isModified;
    }

    /**
     * Collects the vertical staff bands `{ leftPx, topPx, widthPx, heightPx, centerY }`
     * for any visible parts matching `targetPartIds`, anchored tightly and symmetrically
     * around the actual rendered 5-line staff in `#osmdScoreInner` CSS pixels.
     */
    function collectStaffBandsForPartIds(targetPartIds) {
        const bands = [];
        if (!state.scoreLoaded || !state.osmd || !targetPartIds || targetPartIds.size === 0) {
            return bands;
        }

        const box = dom.scoreDisplayArea;
        const inner = box ? (box.querySelector('.osmd-score-inner') || box) : null;
        const osmd = state.osmd;
        const effZoom = getEffectiveOsmdZoom();
        const getMapper = buildPageCoordinateMappers(inner, effZoom);
        const fiveLineStaffUnits = (typeof osmd.EngravingRules?.StaffHeight === 'number' && osmd.EngravingRules.StaffHeight > 0)
            ? osmd.EngravingRules.StaffHeight
            : 4.0;

        const staffToPartId = new Map();
        const staffIndexToPartId = [];
        if (osmd.sheet?.Instruments) {
            osmd.sheet.Instruments.forEach((inst, instIdx) => {
                const pid = inst.IdString || `part_${inst.Id ?? instIdx}`;
                const partState = state.parts[pid];
                const isVisible = partState ? !partState.hidden : (inst.Visible !== false);
                if (Array.isArray(inst.Staves) && inst.Staves.length > 0) {
                    for (const st of inst.Staves) {
                        staffToPartId.set(st, pid);
                        if (isVisible) {
                            staffIndexToPartId.push(pid);
                        }
                    }
                } else if (isVisible) {
                    staffIndexToPartId.push(pid);
                }
            });
        }

        const pages = osmd.GraphicSheet?.MusicPages;
        if (Array.isArray(pages)) {
            for (let pIdx = 0; pIdx < pages.length; pIdx++) {
                const page = pages[pIdx];
                const systems = page?.MusicSystems;
                if (!Array.isArray(systems)) continue;
                const mapper = getMapper(pIdx);

                for (const system of systems) {
                    const staffLines = system?.StaffLines;
                    if (!Array.isArray(staffLines) || staffLines.length === 0) continue;

                    // Pre-measure every rendered staff in this system so highlight padding never bleeds into neighbors
                    const measured = staffLines.map((sl) => measureStaffLineRect(sl, mapper, fiveLineStaffUnits));

                    for (let sIdx = 0; sIdx < staffLines.length; sIdx++) {
                        const sl = staffLines[sIdx];
                        const rect = measured[sIdx];
                        if (!sl || !rect) continue;

                        const parentInst = sl.ParentStaff?.ParentInstrument;
                        const partId = staffToPartId.get(sl.ParentStaff) ||
                            (parentInst ? (parentInst.IdString || `part_${parentInst.Id ?? 0}`) : null) ||
                            staffIndexToPartId[sIdx];

                        if (!partId || !targetPartIds.has(partId)) continue;

                        const idealPadY = 1.35 * rect.unitToPxY;
                        let maxPadY = idealPadY;
                        for (let prevIdx = sIdx - 1; prevIdx >= 0; prevIdx--) {
                            if (measured[prevIdx]) {
                                const gapAbove = Math.max(0, rect.topLinePx - measured[prevIdx].bottomLinePx);
                                maxPadY = Math.min(maxPadY, gapAbove * 0.44);
                                break;
                            }
                        }
                        for (let nextIdx = sIdx + 1; nextIdx < measured.length; nextIdx++) {
                            if (measured[nextIdx]) {
                                const gapBelow = Math.max(0, measured[nextIdx].topLinePx - rect.bottomLinePx);
                                maxPadY = Math.min(maxPadY, gapBelow * 0.44);
                                break;
                            }
                        }
                        const padY = Math.max(Math.min(idealPadY, Math.max(2, 0.35 * rect.unitToPxY)), maxPadY);
                        const padX = 0.6 * rect.unitToPxX;

                        const leftPx = Math.max(0, rect.startXPx - padX);
                        const topPx = Math.max(0, rect.topLinePx - padY);
                        const bottomPx = rect.bottomLinePx + padY;
                        const widthPx = rect.widthPx + padX * 2;
                        const heightPx = Math.max(4, bottomPx - topPx);

                        bands.push({
                            leftPx,
                            topPx,
                            widthPx,
                            heightPx,
                            centerY: rect.centerY,
                        });
                    }
                }
            }
        }

        // Fallback via MeasureList if MusicSystems.StaffLines was unavailable
        if (bands.length === 0 && Array.isArray(osmd.GraphicSheet?.MeasureList)) {
            const mapper = getMapper(0);
            const mList = osmd.GraphicSheet.MeasureList;
            const rowBounds = new Map();
            for (let mIdx = 0; mIdx < mList.length; mIdx++) {
                const col = mList[mIdx];
                if (!Array.isArray(col)) continue;
                for (let sIdx = 0; sIdx < col.length; sIdx++) {
                    const partId = staffIndexToPartId[sIdx];
                    if (!partId || !targetPartIds.has(partId)) continue;
                    const gm = col[sIdx];
                    const st = gm?.stave;
                    const absPos = gm?.PositionAndShape?.AbsolutePosition;
                    const size = gm?.PositionAndShape?.Size;
                    if (!st && (!absPos || !size)) continue;

                    const topLinePx = (st && typeof st.getYForLine === 'function')
                        ? mapper.vfToLocalY(st.getYForLine(0))
                        : mapper.osmdToLocalY(absPos.y);
                    const bottomLinePx = (st && typeof st.getYForLine === 'function')
                        ? mapper.vfToLocalY(st.getYForLine(4))
                        : mapper.osmdToLocalY(absPos.y + fiveLineStaffUnits);
                    const left = (st && typeof st.getX === 'function')
                        ? mapper.vfToLocalX(st.getX())
                        : mapper.osmdToLocalX(absPos.x);
                    const right = (st && typeof st.getX === 'function' && typeof st.getWidth === 'function')
                        ? mapper.vfToLocalX(st.getX() + st.getWidth())
                        : mapper.osmdToLocalX(absPos.x + (size?.width || 0));

                    const key = `${sIdx}_${Math.round(topLinePx / 4)}`;
                    const existing = rowBounds.get(key);
                    if (!existing) {
                        rowBounds.set(key, { minX: left, maxX: right, topLinePx, bottomLinePx });
                    } else {
                        existing.minX = Math.min(existing.minX, left);
                        existing.maxX = Math.max(existing.maxX, right);
                    }
                }
            }
            const padX = 0.6 * mapper.unitToPxX;
            const padY = 1.35 * mapper.unitToPxY;
            for (const b of rowBounds.values()) {
                const leftPx = Math.max(0, b.minX - padX);
                const topPx = Math.max(0, b.topLinePx - padY);
                const bottomPx = b.bottomLinePx + padY;
                const widthPx = Math.max(4, (b.maxX - b.minX) + padX * 2);
                const heightPx = Math.max(4, bottomPx - topPx);
                bands.push({
                    leftPx,
                    topPx,
                    widthPx,
                    heightPx,
                    centerY: (b.topLinePx + b.bottomLinePx) * 0.5,
                });
            }
        }

        return bands;
    }

    /**
     * Updates vertical centering bands for any part that has the 'C' (Center) button active.
     */
    function updateCenteredStaffBands(snap = true) {
        const centeredPartIds = new Set(
            Object.values(state.parts)
                .filter((p) => p.centered && !p.hidden)
                .map((p) => p.id)
        );
        state.centeredStaffBands = collectStaffBandsForPartIds(centeredPartIds);
        updateVerticalCenteringForHighlight(snap);
    }

    /**
     * Renders a bright yellow marker highlight across the staff (or staves) of any highlighted ('H') part.
     * Note: Highlight ('H') does NOT vertically center the staff; the separate 'C' button controls vertical centering.
     */
    function renderStaffHighlights() {
        const box = dom.scoreDisplayArea;
        const inner = box ? (box.querySelector('.osmd-score-inner') || box) : null;
        if (!inner) return;

        let layer = inner.querySelector('.staff-highlight-layer');
        const highlightedPartIds = new Set(
            Object.values(state.parts)
                .filter((p) => p.highlighted && !p.hidden)
                .map((p) => p.id)
        );

        state.highlightedStaffBands = collectStaffBandsForPartIds(highlightedPartIds);
        renderSavedSectionScoreShades();

        if (!state.scoreLoaded || !state.osmd || state.highlightedStaffBands.length === 0) {
            if (layer) layer.remove();
            updateCenteredStaffBands(true);
            return;
        }

        if (!layer) {
            layer = document.createElement('div');
            layer.className = 'staff-highlight-layer';
            inner.insertBefore(layer, inner.firstChild);
        } else {
            layer.innerHTML = '';
        }

        const frag = document.createDocumentFragment();
        for (const b of state.highlightedStaffBands) {
            const band = document.createElement('div');
            band.className = 'staff-marker-band';
            band.style.left = `${b.leftPx.toFixed(1)}px`;
            band.style.top = `${b.topPx.toFixed(1)}px`;
            band.style.width = `${b.widthPx.toFixed(1)}px`;
            band.style.height = `${b.heightPx.toFixed(1)}px`;
            frag.appendChild(band);
        }

        layer.appendChild(frag);
        updateCenteredStaffBands(true);
    }

    /**
     * Renders clear bar numbers above EVERY visible staff on every measure
     * so the bar number is always visible on all staves.
     */
    function renderStaffBarNumbers() {
        const box = dom.scoreDisplayArea;
        const inner = box ? (box.querySelector('.osmd-score-inner') || box) : null;
        if (!inner) return;

        let layer = inner.querySelector('.staff-bar-numbers-layer');
        if (!state.scoreLoaded || !state.osmd) {
            if (layer) layer.remove();
            return;
        }

        if (!layer) {
            layer = document.createElement('div');
            layer.className = 'staff-bar-numbers-layer';
            inner.appendChild(layer);
        } else {
            layer.innerHTML = '';
        }

        const osmd = state.osmd;
        const mList = osmd.GraphicSheet?.MeasureList;
        if (!Array.isArray(mList) || mList.length === 0) return;

        const effZoom = getEffectiveOsmdZoom();
        const unitToPx = 10 * effZoom;
        const fontSizePx = Math.max(9, Math.round(11.5 * effZoom));
        const frag = document.createDocumentFragment();

        for (let mIdx = 0; mIdx < mList.length; mIdx++) {
            const col = mList[mIdx];
            if (!Array.isArray(col)) continue;

            const rawBarNum = state.sourceBarData[mIdx]?.barNumber ??
                state.barData[mIdx]?.barNumber ??
                osmd.sheet?.SourceMeasures?.[mIdx]?.MeasureNumber ??
                (mIdx + 1);

            for (let sIdx = 0; sIdx < col.length; sIdx++) {
                const gm = col[sIdx];
                if (!gm || gm.isReducedToMultiRest) continue;
                const absPos = gm.PositionAndShape?.AbsolutePosition;
                const size = gm.PositionAndShape?.Size;
                if (!absPos || !size || !(size.width > 0.01) || typeof absPos.x !== 'number' || typeof absPos.y !== 'number') continue;
                if (mIdx > 0 && absPos.x <= 0.01) continue;

                const leftPx = Math.max(2, (absPos.x + 0.15) * unitToPx);
                const topPx = Math.max(1, (absPos.y - 1.85) * unitToPx);

                const badge = document.createElement('span');
                badge.className = 'staff-bar-number';
                badge.dataset.barNumber = String(rawBarNum);
                badge.textContent = String(rawBarNum);
                badge.title = `Bar ${rawBarNum} — Shift+Click to set A–B Loop (Click to jump to bar)`;
                badge.style.left = `${leftPx.toFixed(1)}px`;
                badge.style.top = `${topPx.toFixed(1)}px`;
                badge.style.fontSize = `${fontSizePx}px`;
                badge.addEventListener('click', (e) => {
                    e.stopPropagation();
                    const isTouchOrButtonPickActive = Boolean(
                        state.loopPickMode &&
                        (state.loopPickSource === 'touch' || state.loopPickSource === 'button')
                    );
                    if (e.shiftKey || isTouchOrButtonPickActive) {
                        selectLoopBarPointOnScore(rawBarNum, e.shiftKey ? 'shift' : (state.loopPickSource || 'button'));
                        return;
                    }
                    // Plain click on a bar number: never start or modify an A–B loop; behave like clicking the bar
                    if (state.loopPickMode) {
                        cancelLoopPickMode();
                    }
                    if (state.loopEnabled) {
                        if (state.melismaTrainerEnabled) {
                            toggleMelismaTrainer(false);
                        }
                        state.loopEnabled = false;
                        state.loopCustomStartTicks = null;
                        state.loopCustomEndTicks = null;
                        clearLoopNoteAnchorHighlights();
                        syncLoopInputsUI();
                        toast('Loop OFF');
                    }
                    const barIdx = findPlayBarIndexByNumber(rawBarNum, 0);
                    const barObj = state.barData[barIdx] || state.sourceBarData[mIdx];
                    if (barObj) {
                        if (state.isPlaying) {
                            seekToTicks(barObj.startTicks, { snapScroll: false, keepPlaying: true, glideCamera: true });
                        } else {
                            seekToTicks(barObj.startTicks, { snapScroll: false, keepPlaying: false, keepViewport: true });
                        }
                    }
                });
                frag.appendChild(badge);
            }
        }

        layer.appendChild(frag);
        updateStaffBarNumberLoopMarkers();
    }

    /**
     * Jumps cleanly to Beat 1 of `targetMeasureIdx` (matching the next playback pass when repeats are ON),
     * shifting any active A–B loop window if needed, and refreshes rest-skip badges.
     */
    function skipToRestTargetBar(targetMeasureIdx, fallbackTargetBar, toastMessage) {
        const liveTicks = state.isPlaying ? state.smoothTicks : state.currentTicks;
        const matchingTargetBar =
            state.barData.find((b) => b.measureIndex === targetMeasureIdx && b.startTicks >= liveTicks - 8) ||
            state.barData.find((b) => b.measureIndex === targetMeasureIdx) ||
            fallbackTargetBar;
        if (!matchingTargetBar) return;

        const jumpStepIdx = getStepIndexAtTicks(matchingTargetBar.startTicks);
        const jumpStep = state.cursorSteps[jumpStepIdx];
        const jumpTicks = (jumpStep && jumpStep.measureIndex === targetMeasureIdx)
            ? jumpStep.ticks
            : matchingTargetBar.startTicks;

        // If A-B Loop is active and targetBar is outside loop range, shift loop range
        if (state.loopEnabled && state.barData.length > 0) {
            const { startTicks: loopStart, endTicks: loopEnd } = getLoopBoundsTicks();
            if (jumpTicks < loopStart || jumpTicks >= loopEnd) {
                const span = Math.max(0, state.loopEndBar - state.loopStartBar);
                const maxWritten = Math.max(1, getWrittenBarCount());
                state.loopStartBar = matchingTargetBar.barNumber;
                state.loopEndBar = Math.min(maxWritten, matchingTargetBar.barNumber + span);
                state.loopCustomStartTicks = null;
                state.loopCustomEndTicks = null;
                clearLoopNoteAnchorHighlights();
                syncLoopInputsUI();
            }
        }

        if (state.isPlaying) {
            seekToTicks(jumpTicks, { snapScroll: false, keepPlaying: true, glideCamera: true });
        } else {
            seekToTicks(jumpTicks, { snapScroll: false, keepPlaying: false, keepViewport: true });
        }
        updateActiveMultiRestSkipVisibility(true);
    }

    /**
     * Renders interactive skip badges for:
     * 1. Compactified full-score multi-measure rests ("Click to skip ahead ↓" above the count-in bar).
     * 2. A highlighted part with 3+ consecutive empty bars ("Skip to bar N →" above the highlighted staff
     *    while the cursor is inside that rest, jumping to Beat 1 of the bar before continuation).
     */
    function renderMultiRestSkipPointers() {
        const box = dom.scoreDisplayArea;
        const inner = box ? (box.querySelector('.osmd-score-inner') || box) : null;
        if (!inner) return;

        let layer = inner.querySelector('.multirest-skip-layer');
        if (!state.scoreLoaded || !state.osmd) {
            state.highlightedRestRuns = [];
            if (layer) layer.remove();
            return;
        }

        if (!layer) {
            layer = document.createElement('div');
            layer.className = 'multirest-skip-layer';
            inner.appendChild(layer);
        } else {
            layer.innerHTML = '';
        }

        const osmd = state.osmd;
        const mList = osmd.GraphicSheet?.MeasureList;
        if (!Array.isArray(mList) || mList.length === 0) {
            state.highlightedRestRuns = [];
            return;
        }

        const effZoom = getEffectiveOsmdZoom();
        const unitToPx = 10 * effZoom;

        // Map visible staff index -> partId and partId -> OSMD Instrument objects
        const staffIndexToPartId = [];
        const partIdToInstruments = new Map();
        const partIdToFirstStaffIdx = new Map();
        if (osmd.sheet?.Instruments) {
            osmd.sheet.Instruments.forEach((inst, instIdx) => {
                const pid = inst.IdString || `part_${inst.Id ?? instIdx}`;
                if (!partIdToInstruments.has(pid)) {
                    partIdToInstruments.set(pid, new Set());
                }
                partIdToInstruments.get(pid).add(inst);
                if (inst.Visible === false) return;
                if (!partIdToFirstStaffIdx.has(pid)) {
                    partIdToFirstStaffIdx.set(pid, staffIndexToPartId.length);
                }
                if (Array.isArray(inst.Staves) && inst.Staves.length > 0) {
                    for (let i = 0; i < inst.Staves.length; i++) {
                        staffIndexToPartId.push(pid);
                    }
                } else {
                    staffIndexToPartId.push(pid);
                }
            });
        }

        const highlightedOrCenteredStaffs = [];
        for (let sIdx = 0; sIdx < staffIndexToPartId.length; sIdx++) {
            const pid = staffIndexToPartId[sIdx];
            const p = state.parts[pid];
            if (p && !p.hidden && (p.highlighted || p.centered)) {
                highlightedOrCenteredStaffs.push(sIdx);
            }
        }
        const targetStaffIndices = new Set();
        if (highlightedOrCenteredStaffs.length > 0) {
            highlightedOrCenteredStaffs.forEach((sIdx) => targetStaffIndices.add(sIdx));
        } else {
            // When no part is highlighted, render the skip badge on EVERY visible part's staff
            // so it remains visible even when the user is zoomed in on lower voices (Alto, Tenor, Bass).
            partIdToFirstStaffIdx.forEach((sIdx) => targetStaffIndices.add(sIdx));
            if (targetStaffIndices.size === 0) targetStaffIndices.add(0);
        }

        // Precompute runs of 3+ consecutive empty bars for any highlighted visible part
        const highlightedRestRuns = [];
        const sourceMeasures = osmd.sheet?.SourceMeasures || [];
        const highlightedParts = Object.values(state.parts).filter((p) => p.highlighted && !p.hidden);
        for (const hPart of highlightedParts) {
            const instSet = partIdToInstruments.get(hPart.id);
            const firstStaffIdx = partIdToFirstStaffIdx.get(hPart.id);
            if (!instSet || firstStaffIdx === undefined) continue;

            const totalM = Math.min(mList.length, sourceMeasures.length);
            let runStart = -1;
            for (let mIdx = 0; mIdx <= totalM; mIdx++) {
                const isEmpty = mIdx < totalM && !sourceMeasureHasNotesForPart(sourceMeasures[mIdx], instSet);
                if (isEmpty && runStart === -1) {
                    runStart = mIdx;
                } else if (!isEmpty && runStart !== -1) {
                    const runEnd = mIdx - 1;
                    const count = runEnd - runStart + 1;
                    const hasContinuation = mIdx < totalM; // Entry occurs at mIdx = runEnd + 1
                    if (count >= 3 && hasContinuation) {
                        const targetM = runEnd; // 1 bar before continuation
                        const targetBar = state.barData.find((b) => b.measureIndex === targetM) || state.sourceBarData[targetM];
                        if (targetBar) {
                            highlightedRestRuns.push({
                                partId: hPart.id,
                                partName: hPart.name,
                                staffIdx: firstStaffIdx,
                                startM: runStart,
                                endM: runEnd,
                                visibleEndM: runEnd - 1,
                                targetM,
                                targetBarNumber: targetBar.barNumber,
                                targetBar,
                                count,
                            });
                        }
                    }
                    runStart = -1;
                }
            }
        }
        state.highlightedRestRuns = highlightedRestRuns;

        const frag = document.createDocumentFragment();

        for (let mIdx = 0; mIdx < mList.length; mIdx++) {
            const col = mList[mIdx];
            if (!Array.isArray(col)) continue;

            let multiRestCount = osmd.sheet?.SourceMeasures?.[mIdx]?.multipleRestMeasures || 0;
            let hasVisibleHead = false;
            for (let sIdx = 0; sIdx < col.length; sIdx++) {
                const gm = col[sIdx];
                if (!gm || gm.isReducedToMultiRest) continue;
                hasVisibleHead = true;
                if (gm.multipleRestMeasures > multiRestCount) {
                    multiRestCount = gm.multipleRestMeasures;
                }
            }

            if (!hasVisibleHead || multiRestCount <= 1) continue;

            // The -1 bar right at the end of the multi-measure rest (the 1-bar count-in rest before notes resume)
            const targetMeasureIdx = mIdx + multiRestCount;
            if (targetMeasureIdx >= mList.length) continue;

            const targetCol = mList[targetMeasureIdx];
            const targetBar = state.barData.find((b) => b.measureIndex === targetMeasureIdx) || state.sourceBarData[targetMeasureIdx];
            if (!Array.isArray(targetCol) || !targetBar) continue;

            // Find the exact cursor X of Beat 1 (the beginning) of the -1 bar
            const firstBeatStepIdx = getStepIndexAtTicks(targetBar.startTicks);
            const firstBeatStep = state.cursorSteps[firstBeatStepIdx];

            const getMapperForMulti = buildPageCoordinateMappers(inner, effZoom);
            const trackElForMulti = box ? box.querySelector('.osmd-score-track') : null;
            const trackPadTopMulti = trackElForMulti ? (parseFloat(trackElForMulti.style.paddingTop) || 0) : 0;
            const minTopMultiPx = Math.max(0, 22 - trackPadTopMulti);

            for (const sIdx of targetStaffIndices) {
                const targetGm = targetCol[sIdx];
                if (!targetGm || targetGm.isReducedToMultiRest) continue;

                let pageIdx = 0;
                const pages = osmd.GraphicSheet?.MusicPages;
                const parentSystem = targetGm.parentMusicSystem || targetGm.ParentMusicSystem;
                if (Array.isArray(pages) && parentSystem) {
                    for (let p = 0; p < pages.length; p++) {
                        if (Array.isArray(pages[p]?.MusicSystems) && pages[p].MusicSystems.includes(parentSystem)) {
                            pageIdx = p;
                            break;
                        }
                    }
                }
                const mapper = getMapperForMulti(pageIdx);
                const absPos = targetGm.PositionAndShape?.AbsolutePosition;
                const size = targetGm.PositionAndShape?.Size;
                if (!absPos || !size || !(size.width > 0.01) || typeof absPos.x !== 'number' || typeof absPos.y !== 'number') continue;

                const barLeftPx = mapper.osmdToLocalX(absPos.x);
                const insetLeft = Math.min((size.width * (mapper.unitToPxX || unitToPx)) * 0.12, 14 * effZoom);
                const firstBeatX = (firstBeatStep && firstBeatStep.measureIndex === targetMeasureIdx && firstBeatStep.x >= barLeftPx - 4)
                    ? firstBeatStep.x
                    : (barLeftPx + insetLeft);

                let staffTopPx = null;
                if (targetGm.stave && typeof targetGm.stave.getYForLine === 'function') {
                    const y0 = targetGm.stave.getYForLine(0);
                    if (Number.isFinite(y0)) staffTopPx = mapper.vfToLocalY(y0);
                }
                if (staffTopPx === null) {
                    staffTopPx = mapper.osmdToLocalY(absPos.y);
                }
                const anchorY = Math.max(minTopMultiPx, staffTopPx - 1.15 * (mapper.unitToPxY || unitToPx));

                const btn = document.createElement('button');
                btn.type = 'button';
                btn.className = 'multirest-skip-btn';
                btn.dataset.restStartMeasure = String(mIdx);
                btn.dataset.restEndMeasure = String(mIdx + multiRestCount - 1);
                btn.dataset.targetMeasure = String(targetMeasureIdx);
                btn.dataset.barLeftPx = firstBeatX.toFixed(1);
                btn.hidden = true;
                btn.title = `Skip ${multiRestCount}-bar rest directly to beat 1 of Bar ${targetBar.barNumber}`;
                btn.style.left = `${firstBeatX.toFixed(1)}px`;
                btn.style.top = `${anchorY.toFixed(1)}px`;

                btn.innerHTML = `
                    <span class="skip-rest-text">Click to skip ahead</span>
                    <svg class="skip-rest-arrow" viewBox="0 0 14 16" width="11" height="12" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                        <line x1="7" y1="1.5" x2="7" y2="13.5"></line>
                        <polyline points="2.5 9.5 7 14 11.5 9.5"></polyline>
                    </svg>
                `;

                btn.addEventListener('click', (e) => {
                    e.stopPropagation();
                    btn.hidden = true;
                    skipToRestTargetBar(
                        targetMeasureIdx,
                        targetBar,
                        `Skipped multi-bar rest to Bar ${targetBar.barNumber}`
                    );
                });

                frag.appendChild(btn);
            }
        }

        // Reusable dynamic skip pill for a highlighted part's 3+ bar rest
        if (highlightedRestRuns.length > 0) {
            const hlBtn = document.createElement('button');
            hlBtn.type = 'button';
            hlBtn.className = 'multirest-skip-btn highlighted-rest-skip-btn';
            hlBtn.hidden = true;
            hlBtn.innerHTML = `
                <span class="skip-rest-text">Skip ahead</span>
                <svg class="skip-rest-arrow skip-rest-arrow-right" viewBox="0 0 16 14" width="12" height="11" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                    <line x1="1.5" y1="7" x2="13.5" y2="7"></line>
                    <polyline points="9.5 2.5 14 7 9.5 11.5"></polyline>
                </svg>
            `;
            hlBtn.addEventListener('click', (e) => {
                e.stopPropagation();
                const run = hlBtn._activeRun;
                hlBtn.hidden = true;
                if (!run) return;
                skipToRestTargetBar(
                    run.targetM,
                    run.targetBar,
                    `Skipped ${run.count}-bar rest in ${run.partName} to Bar ${run.targetBarNumber}`
                );
            });
            frag.appendChild(hlBtn);
        }

        layer.appendChild(frag);
        updateActiveMultiRestSkipVisibility(true);
    }

    /**
     * Resolves the rendered anchor `{ leftPx, topPx }` above the highlighted part's staff
     * for the measure containing the cursor so the skip pill stays visible right by the cursor.
     */
    function getHighlightedRestBadgeAnchor(run, currMeasureIdx) {
        const box = dom.scoreDisplayArea;
        const inner = box ? (box.querySelector('.osmd-score-inner') || box) : null;
        const osmd = state.osmd;
        const mList = osmd?.GraphicSheet?.MeasureList;
        if (!inner || !osmd || !Array.isArray(mList) || !mList.length) return null;

        // If cursor is inside a reduced multi-measure rest bar, anchor on its visible head measure
        let anchorMeasureIdx = Math.max(0, Math.min(mList.length - 1, currMeasureIdx));
        while (anchorMeasureIdx > 0) {
            const col = mList[anchorMeasureIdx];
            const gm = Array.isArray(col) ? col[run.staffIdx] : null;
            if (gm && !gm.isReducedToMultiRest) break;
            anchorMeasureIdx--;
        }

        const gm = mList[anchorMeasureIdx]?.[run.staffIdx];
        if (!gm || gm.isReducedToMultiRest) return null;

        const effZoom = getEffectiveOsmdZoom();
        const getMapper = buildPageCoordinateMappers(inner, effZoom);

        // Find the page index containing this graphical measure's parent music system
        let pageIdx = 0;
        const pages = osmd.GraphicSheet?.MusicPages;
        const parentSystem = gm.parentMusicSystem || gm.ParentMusicSystem;
        if (Array.isArray(pages) && parentSystem) {
            for (let p = 0; p < pages.length; p++) {
                if (Array.isArray(pages[p]?.MusicSystems) && pages[p].MusicSystems.includes(parentSystem)) {
                    pageIdx = p;
                    break;
                }
            }
        }
        const mapper = getMapper(pageIdx);

        let staffTopPx = null;
        let barLeftPx = null;
        const st = gm.stave;
        if (st && typeof st.getYForLine === 'function') {
            const y0 = st.getYForLine(0);
            if (Number.isFinite(y0)) {
                staffTopPx = mapper.vfToLocalY(y0);
            }
            if (typeof st.getX === 'function' && Number.isFinite(st.getX())) {
                barLeftPx = mapper.vfToLocalX(st.getX());
            }
        }
        const absPos = gm.PositionAndShape?.AbsolutePosition;
        if (staffTopPx === null && absPos && typeof absPos.y === 'number') {
            staffTopPx = mapper.osmdToLocalY(absPos.y);
        }
        if (barLeftPx === null && absPos && typeof absPos.x === 'number') {
            barLeftPx = mapper.osmdToLocalX(absPos.x);
        }
        if (staffTopPx === null || barLeftPx === null) return null;

        // Position slightly right of the bar number / clef so nothing overlaps,
        // and float cleanly above the top staff line without clipping when the track has top padding
        const unitToPxY = mapper.unitToPxY || (10 * effZoom);
        const unitToPxX = mapper.unitToPxX || (10 * effZoom);
        const currBar = state.barData.find((b) => b.measureIndex === anchorMeasureIdx) || state.sourceBarData[anchorMeasureIdx];
        const firstBeatStep = currBar ? state.cursorSteps[getStepIndexAtTicks(currBar.startTicks)] : null;
        const minClearX = barLeftPx + (anchorMeasureIdx === 0 ? 4.8 : 2.2) * unitToPxX;
        const leftPx = (firstBeatStep && firstBeatStep.measureIndex === anchorMeasureIdx && firstBeatStep.x > minClearX)
            ? firstBeatStep.x
            : minClearX;
        const track = box ? box.querySelector('.osmd-score-track') : null;
        const trackPadTop = track ? (parseFloat(track.style.paddingTop) || 0) : 0;
        const desiredTopPx = staffTopPx - 1.15 * unitToPxY;
        const minTopPx = Math.max(0, 22 - trackPadTop);
        const topPx = Math.max(minTopPx, desiredTopPx);

        return { leftPx, topPx };
    }

    /**
     * Returns the active highlighted-part rest run (3+ empty bars) containing the cursor,
     * matching when the "Skip to bar N →" badge is displayed.
     */
    function getActiveHighlightedRestRun() {
        if (!state.scoreLoaded || !state.cursorSteps.length) return null;
        const currStep = state.cursorSteps[state.currentStepIndex] || state.cursorSteps[0];
        const currMeasureIdx = currStep ? currStep.measureIndex : -1;
        const runs = Array.isArray(state.highlightedRestRuns) ? state.highlightedRestRuns : [];
        return runs.find((r) => currMeasureIdx >= r.startM && currMeasureIdx <= r.visibleEndM) || null;
    }

    /**
     * Shows rest-skip badges ONLY while the cursor is inside a qualifying rest:
     * - For a highlighted part with 3+ empty bars, shows its "Skip to bar N →" badge above its staff
     *   and hides competing multi-rest skip badges that would stop earlier than its continuation.
     * - Otherwise shows the regular compactified multi-measure rest "Click to skip ahead ↓" badge.
     */
    function shouldAttachSkipBadgesToCursor() {
        if (!state.continuousScrollMode) return false;
        // Keep bar-anchored positioning in mobile landscape mode (and in Page View)
        const isMobileLandscape = window.innerWidth <= 960 && window.innerHeight <= 500;
        return !isMobileLandscape;
    }

    function syncCursorAttachedSkipBadgesX(interpX) {
        const btns = state._cursorAttachedSkipBtns;
        if (!btns || btns.length === 0) return;
        const xStr = `${(interpX + 8).toFixed(2)}px`;
        for (let i = 0; i < btns.length; i++) {
            const btn = btns[i];
            if (btn && !btn.hidden) {
                btn.style.left = xStr;
            }
        }
    }

    function updateActiveMultiRestSkipVisibility(force = false) {
        const box = dom.scoreDisplayArea;
        if (!box || !state.scoreLoaded || !state.cursorSteps.length) {
            state._cursorAttachedSkipBtns = [];
            return;
        }

        const currStep = state.cursorSteps[state.currentStepIndex] || state.cursorSteps[0];
        const currMeasureIdx = currStep ? currStep.measureIndex : -1;
        const attachToCursor = shouldAttachSkipBadgesToCursor();
        if (!force && state.lastSkipBadgeMeasureIdx === currMeasureIdx && state._lastSkipAttachMode === attachToCursor) return;
        state.lastSkipBadgeMeasureIdx = currMeasureIdx;
        state._lastSkipAttachMode = attachToCursor;

        const layer = box.querySelector('.multirest-skip-layer');
        if (!layer) {
            state._cursorAttachedSkipBtns = [];
            return;
        }

        const activeRun = getActiveHighlightedRestRun();
        const hasHighlightedPart = Object.values(state.parts).some((p) => p && p.highlighted && !p.hidden);
        const suppressLabelsForAutoSkip = Boolean(state.autoSkipRestsEnabled && hasHighlightedPart);
        const liveTicks = state.isPlaying ? state.smoothTicks : state.currentTicks;
        const liveCursorX = getInterpolatedCursorX(liveTicks);
        const cursorAttachedList = [];

        const buttons = layer.querySelectorAll('.multirest-skip-btn:not(.highlighted-rest-skip-btn)');
        buttons.forEach((btn) => {
            if (suppressLabelsForAutoSkip) {
                btn.hidden = true;
                btn.classList.remove('cursor-attached');
                return;
            }
            if (activeRun) {
                const targetM = parseInt(btn.dataset.targetMeasure, 10);
                // Avoid showing a duplicate/earlier tutti multi-rest button when the highlighted-part skip takes over
                if (!Number.isNaN(targetM) && targetM <= activeRun.targetM) {
                    btn.hidden = true;
                    btn.classList.remove('cursor-attached');
                    return;
                }
            }
            const startM = parseInt(btn.dataset.restStartMeasure, 10);
            const endM = parseInt(btn.dataset.restEndMeasure, 10);
            const isCursorInsideRest = currMeasureIdx >= startM && currMeasureIdx <= endM;
            btn.hidden = !isCursorInsideRest;
            if (isCursorInsideRest) {
                if (attachToCursor) {
                    btn.classList.add('cursor-attached');
                    btn.style.left = `${(liveCursorX + 8).toFixed(2)}px`;
                    cursorAttachedList.push(btn);
                } else {
                    btn.classList.remove('cursor-attached');
                    if (btn.dataset.barLeftPx) {
                        btn.style.left = `${btn.dataset.barLeftPx}px`;
                    }
                }
            } else {
                btn.classList.remove('cursor-attached');
            }
        });

        const hlBtn = layer.querySelector('.highlighted-rest-skip-btn');
        if (hlBtn) {
            if (!activeRun || suppressLabelsForAutoSkip) {
                hlBtn.hidden = true;
                hlBtn.classList.remove('cursor-attached');
                hlBtn._activeRun = null;
            } else {
                const anchor = getHighlightedRestBadgeAnchor(activeRun, currMeasureIdx);
                if (!anchor) {
                    hlBtn.hidden = true;
                    hlBtn.classList.remove('cursor-attached');
                    hlBtn._activeRun = null;
                } else {
                    hlBtn._activeRun = activeRun;
                    const textEl = hlBtn.querySelector('.skip-rest-text');
                    if (textEl) {
                        textEl.textContent = `Skip to bar ${activeRun.targetBarNumber}`;
                    }
                    hlBtn.title = `Skip ${activeRun.count}-bar rest in ${activeRun.partName} to Beat 1 of Bar ${activeRun.targetBarNumber} (1 bar before entry) — or press →`;
                    hlBtn.style.top = `${anchor.topPx.toFixed(1)}px`;
                    if (attachToCursor) {
                        hlBtn.classList.add('cursor-attached');
                        hlBtn.style.left = `${(liveCursorX + 8).toFixed(2)}px`;
                        cursorAttachedList.push(hlBtn);
                    } else {
                        hlBtn.classList.remove('cursor-attached');
                        hlBtn.style.left = `${anchor.leftPx.toFixed(1)}px`;
                    }
                    hlBtn.hidden = false;
                }
            }
        }

        state._cursorAttachedSkipBtns = cursorAttachedList;
    }

    /**
     * Toggles Highlight ('H') for a given partId:
     * - Marks the part's staff in yellow, sets its volume to 100%, other parts to 60%,
     *   and piano/harpsichord/continuo accompaniment parts to 50%.
     * - Shared by the Part Mixer 'H' button and the "This is my part" arrow button in front of each staff.
     */
    function togglePartHighlight(partId) {
        const part = state.parts[partId];
        if (!part) return;

        const willHighlight = !part.highlighted;
        state.activeAuditionPartId = willHighlight ? part.id : null;
        if (willHighlight) {
            state.mobileShowAllParts = false;
            state.mobileOtherPartsVolume = CONFIG.HIGHLIGHT_OTHER_VOLUME;
        }
        for (const p of Object.values(state.parts)) {
            if (willHighlight) {
                if (p.id === part.id) {
                    p.highlighted = true;
                    p.centered = true; // Always center the selected part on screen (mobile & desktop)
                    p.muted = false;
                    p.volume = CONFIG.HIGHLIGHT_MAIN_VOLUME;
                } else {
                    p.highlighted = false;
                    p.centered = false;
                    p.soloed = false;
                    const isKb = Boolean(
                        p.isKeyboard ||
                        p.defaultHidden ||
                        /\b(harpsichord|cembalo|clavicembalo|clavecin|klavecimbel|clavichord|virginal|spinet|continuo|basso\s*continuo|generalbass|piano|pianoforte|klavier|fortepiano)\b/i.test(p.name || '')
                    );
                    p.volume = isKb ? CONFIG.HIGHLIGHT_KEYBOARD_VOLUME : CONFIG.HIGHLIGHT_OTHER_VOLUME;
                }
            } else {
                p.highlighted = false;
                p.centered = false;
                p.volume = CONFIG.DEFAULT_PART_VOLUME;
            }
        }
        renderPartMixerUI();
        renderStaffHighlights();
        updateCenteredStaffBands(true);
        renderStaffStartPartPointers();
        renderMultiRestSkipPointers();
        refreshActiveNoteHighlightColors();
        applyAllPartGains(false);
        syncMobileUI();

    }

    // ===========================================
    // OFFLINE MP3 EXPORT FOR A HIGHLIGHTED PART (100% TEMPO)
    // ===========================================

    function noteNameToMidiNumber(noteName) {
        const m = /^([A-G])(#|b)?(\d+)$/i.exec(String(noteName || '').trim());
        if (!m) return 60;
        const stepMap = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
        const base = stepMap[m[1].toUpperCase()] ?? 0;
        const alt = m[2] === '#' ? 1 : (m[2] === 'b' ? -1 : 0);
        const oct = parseInt(m[3], 10);
        return (oct + 1) * 12 + base + alt;
    }

    function stripScoreExtension(fileName) {
        return String(fileName || '')
            .replace(/^.*[\\/]/, '')
            .replace(/\.(musicxml|xml|mxl|midi|mid)$/i, '')
            .trim();
    }

    function sanitizeDownloadFileName(name, fallback = 'Score') {
        const cleaned = String(name || '')
            .replace(/[\\/:*?"<>|]+/g, ' ')
            .replace(/\s+/g, ' ')
            .trim();
        return cleaned || fallback;
    }

    function isMobileBrowserDevice() {
        const ua = navigator.userAgent || '';
        const isTouchMac = navigator.maxTouchPoints > 1 && /Macintosh|MacIntel/i.test(ua || navigator.platform || '');
        const isCoarseMobileViewport = Boolean(
            typeof window.matchMedia === 'function' &&
            window.matchMedia('(pointer: coarse)').matches &&
            Math.min(window.innerWidth, window.innerHeight) <= 960
        );
        return /Android|iPhone|iPad|iPod|Mobile|Opera Mini|IEMobile|DuckDuckGo/i.test(ua) || isTouchMac || isCoarseMobileViewport;
    }

    function configureFileInputsForPlatform() {
        const mobile = isMobileBrowserDevice();
        if (dom.fileInput) {
            if (mobile) {
                // On mobile, omit accept so .xml/.musicxml/.mxl/.mid are never greyed out,
                // and allow selecting 1 or multiple score files via "Open Score File(s)".
                dom.fileInput.removeAttribute('accept');
                dom.fileInput.setAttribute('multiple', '');
            } else {
                dom.fileInput.setAttribute('accept', '.xml,.musicxml,.mxl,.mid,.midi');
                dom.fileInput.setAttribute('multiple', '');
            }
        }
        if (dom.mobileMultiFileInput) {
            dom.mobileMultiFileInput.removeAttribute('accept');
            dom.mobileMultiFileInput.setAttribute('multiple', '');
        }
    }

    function triggerSingleFilePicker(e) {
        if (e) e.stopPropagation();
        configureFileInputsForPlatform();
        if (!dom.fileInput) return;
        dom.fileInput.value = '';
        dom.fileInput.click();
    }

    function buildTickToSecondsConverterForScore(scoreData) {
        const tpWhole = scoreData.ticksPerWhole || 768;
        const baseBpm = scoreData.baseScoreBpm || CONFIG.DEFAULT_BPM;
        const bars = scoreData.barData && scoreData.barData.length > 0
            ? scoreData.barData
            : [{ startTicks: 0, endTicks: Math.max(tpWhole, scoreData.totalMusicalTicks || tpWhole), bpm: baseBpm }];

        const segments = [];
        let accSec = 0;

        for (let i = 0; i < bars.length; i++) {
            const b = bars[i];
            const bpm = Math.max(10, b.bpm || baseBpm);
            const secPerTick = ((60 / bpm) * 4) / tpWhole;
            const startTicks = b.startTicks;
            const endTicks = Math.max(startTicks + 1, b.endTicks);
            segments.push({
                startTicks,
                endTicks,
                startSec: accSec,
                secPerTick,
            });
            accSec += (endTicks - startTicks) * secPerTick;
        }

        const ticksToSec = (ticks) => {
            if (ticks <= 0 || !segments.length) return 0;
            let lo = 0;
            let hi = segments.length - 1;
            let seg = segments[hi];
            while (lo <= hi) {
                const mid = (lo + hi) >> 1;
                const cand = segments[mid];
                if (ticks < cand.startTicks) {
                    hi = mid - 1;
                } else if (ticks >= cand.endTicks && mid < segments.length - 1) {
                    lo = mid + 1;
                } else {
                    seg = cand;
                    break;
                }
            }
            return seg.startSec + Math.max(0, ticks - seg.startTicks) * seg.secPerTick;
        };

        return { ticksToSec };
    }

    /**
     * Builds the active timeline slices for an offline MP3 render in O(notes + bars):
     * - skipRestsMode === 'tutti': skips only bars where ALL non-keyboard parts are resting (default single-part MP3).
     * - skipRestsMode === 'highlighted': skips all multi-bar rests of `targetPartId` itself (keeping 1-bar count-in before every entry and trimming trailing empty bars).
     * - skipRestsMode === 'none': keeps every bar of the score (full mix / no skipping).
     */
    function buildMp3TimelineSlices(scoreData, targetPartId, rawTicksToSec, skipRestsMode = 'tutti') {
        const tpWhole = scoreData.ticksPerWhole || 768;
        const baseBpm = scoreData.baseScoreBpm || CONFIG.DEFAULT_BPM;
        const bars = (scoreData.barData && scoreData.barData.length > 0)
            ? scoreData.barData
            : [{ barNumber: 1, measureIndex: 0, startTicks: 0, endTicks: Math.max(tpWhole, scoreData.totalMusicalTicks || tpWhole), bpm: baseBpm }];
        const numBars = bars.length;
        const partsMap = scoreData.parts || {};
        const notes = Array.isArray(scoreData.allScoreNotes) ? scoreData.allScoreNotes : [];

        const isHiddenKeyboardPart = (partId) => {
            if (partId === targetPartId) return false;
            const p = partsMap[partId];
            if (!p) return false;
            return Boolean(
                p.defaultHidden ||
                p.isKeyboard ||
                /\b(harpsichord|cembalo|clavicembalo|clavecin|klavecimbel|clavichord|virginal|spinet|continuo|basso\s*continuo|generalbass|piano|pianoforte|klavier|fortepiano)\b/i.test(p.name || '')
            );
        };

        // 1. Mark active bars in O(notes * log(bars)) via binary search instead of O(notes * bars)
        const hasPartNote = new Array(numBars).fill(false);
        let anyTargetNotes = false;

        const findFirstBarOverlapping = (tick) => {
            let lo = 0;
            let hi = numBars - 1;
            let ans = numBars;
            while (lo <= hi) {
                const mid = (lo + hi) >> 1;
                if (bars[mid].endTicks > tick) {
                    ans = mid;
                    hi = mid - 1;
                } else {
                    lo = mid + 1;
                }
            }
            return ans;
        };

        for (let i = 0; i < notes.length; i++) {
            const n = notes[i];
            if (skipRestsMode === 'highlighted' && targetPartId) {
                if (n.partId !== targetPartId) continue;
            } else if (skipRestsMode === 'tutti') {
                if (isHiddenKeyboardPart(n.partId)) continue;
            } else {
                // 'none': track if any note exists at bar 0 for count-in decision
                if (targetPartId && n.partId !== targetPartId) continue;
            }

            const nStart = n.ticks;
            const nEnd = n.ticks + Math.max(12, Math.round((n.durationWhole || 0.25) * tpWhole));
            let m = findFirstBarOverlapping(nStart);
            while (m < numBars && bars[m].startTicks < nEnd) {
                hasPartNote[m] = true;
                anyTargetNotes = true;
                m++;
            }
        }

        const keepBar = new Array(numBars).fill(true);
        let skippedBarsCount = 0;

        if (skipRestsMode !== 'none' && anyTargetNotes) {
            let m = 0;
            while (m < numBars) {
                if (hasPartNote[m]) {
                    m++;
                    continue;
                }
                let rStart = m;
                let rEnd = m;
                while (rEnd + 1 < numBars && !hasPartNote[rEnd + 1]) {
                    rEnd++;
                }
                const runLen = rEnd - rStart + 1;

                if (rStart === 0 && rEnd < numBars - 1) {
                    // Opening rest (>= 2 bars): skip straight to the -1 count-in bar (rEnd)
                    if (runLen >= 2) {
                        for (let k = rStart; k < rEnd; k++) {
                            keepBar[k] = false;
                            skippedBarsCount++;
                        }
                    }
                } else if (rEnd === numBars - 1 && rStart > 0) {
                    // Trailing rest (>= 2 bars): trim to end
                    if (runLen >= 2) {
                        for (let k = rStart; k <= rEnd; k++) {
                            keepBar[k] = false;
                            skippedBarsCount++;
                        }
                    }
                } else if (rStart > 0 && rEnd < numBars - 1) {
                    // In-between rest (>= 3 bars, or >= 2 bars when explicitly skipping highlighted-part rests):
                    // skip straight to the -1 count-in bar (rEnd)
                    const minMidRun = skipRestsMode === 'highlighted' ? 2 : 3;
                    if (runLen >= minMidRun) {
                        for (let k = rStart; k < rEnd; k++) {
                            keepBar[k] = false;
                            skippedBarsCount++;
                        }
                    }
                }

                m = rEnd + 1;
            }
        }

        // 2. Prepend 1-bar metronome count-in when a highlighted/vocal part enters right in Bar 1
        const countInClickEvents = [];
        let outCursorSec = 0;

        if (anyTargetNotes && hasPartNote[0] && bars.length > 0) {
            const firstBar = bars[0];
            const numerator = firstBar.numerator || 4;
            const denominator = firstBar.denominator || 4;
            const beatWhole = (numerator === 6 || numerator === 9 || numerator === 12) && denominator === 8
                ? 3 / 8
                : 1 / denominator;
            const beatTicks = Math.max(1, Math.round(beatWhole * tpWhole));
            const barDurTicks = Math.max(beatTicks, (firstBar.endTicks - firstBar.startTicks) || tpWhole);
            const firstBarBpm = Math.max(10, firstBar.bpm || baseBpm);
            const secPerTick = ((60 / firstBarBpm) * 4) / tpWhole;

            let beatPos = 0;
            let beatIdx = 0;
            while (beatPos < barDurTicks - 2) {
                countInClickEvents.push({
                    timeSec: beatPos * secPerTick,
                    isDownbeat: beatIdx === 0,
                });
                beatPos += beatTicks;
                beatIdx++;
                if (beatIdx > 32) break;
            }
            outCursorSec = barDurTicks * secPerTick;
        }

        // 3. Group contiguous kept bars into timeline slices with seamless output timestamps
        const slices = [];
        let idx = 0;

        while (idx < numBars) {
            if (!keepBar[idx]) {
                idx++;
                continue;
            }
            const sStartIdx = idx;
            let sEndIdx = idx;
            while (sEndIdx + 1 < numBars && keepBar[sEndIdx + 1]) {
                sEndIdx++;
            }

            const startTicks = bars[sStartIdx].startTicks;
            const endTicks = bars[sEndIdx].endTicks;
            const rawStartSec = rawTicksToSec(startTicks);
            const rawEndSec = rawTicksToSec(endTicks);
            const durationSec = Math.max(0.01, rawEndSec - rawStartSec);

            slices.push({
                startMeasureIdx: sStartIdx,
                endMeasureIdx: sEndIdx,
                startBarNumber: bars[sStartIdx].barNumber,
                endBarNumber: bars[sEndIdx].barNumber,
                startTicks,
                endTicks,
                rawStartSec,
                rawEndSec,
                outputStartSec: outCursorSec,
                outputEndSec: outCursorSec + durationSec,
                durationSec,
            });

            outCursorSec += durationSec;
            idx = sEndIdx + 1;
        }

        return {
            slices,
            totalRenderedSec: outCursorSec,
            skippedBarsCount,
            countInClickEvents,
        };
    }

    function updateExportingMp3ButtonProgress(targetPart, progressLabel) {
        if (!targetPart) return;
        targetPart.mp3ProgressText = progressLabel;
        const wrapper = dom.partControlsContentWrapper;
        if (!wrapper) return;
        const activeBtn = wrapper.querySelector('.part-mp3-btn.is-exporting .mp3-btn-label');
        if (activeBtn) {
            activeBtn.textContent = progressLabel;
        }
    }

    function openCancelMp3ConfirmModal(targetPart) {
        const modal = document.getElementById('cancelMp3Modal');
        const desc = document.getElementById('cancelMp3ModalDesc');
        if (!modal) return;
        if (desc && targetPart) {
            desc.textContent = `An MP3 rehearsal track for "${targetPart.name}" is currently being generated. Do you want to cancel it?`;
        }
        modal.hidden = false;
    }

    function closeCancelMp3ConfirmModal() {
        const modal = document.getElementById('cancelMp3Modal');
        if (modal) modal.hidden = true;
    }

    function confirmCancelActiveMp3Export() {
        closeCancelMp3ConfirmModal();
        if (!state.isExportingMp3 && !state.isBatchExportingMp3) return;
        state.mp3ExportCancelled = true;
        state.batchMp3Cancelled = true;
        if (state.activeMp3Worker) {
            try {
                state.activeMp3Worker.terminate();
            } catch (_) { /* ignore */ }
            state.activeMp3Worker = null;
        }
        if (typeof state.activeMp3Reject === 'function') {
            state.activeMp3Reject(new Error('MP3_EXPORT_CANCELLED'));
            state.activeMp3Reject = null;
        }
    }

    function triggerBlobDownload(blob, fileName) {
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = fileName;
        document.body.appendChild(a);
        a.click();
        a.remove();
        window.setTimeout(() => URL.revokeObjectURL(url), 15000);
    }

    /**
     * Encodes a rendered AudioBuffer into an MP3 Blob efficiently without hangs:
     * - Waits up to 3.5s for the Web Worker to confirm lamejs loaded before transferring PCM buffers (zero-copy).
     * - Falls back seamlessly to time-sliced main-thread lamejs if Worker CDN importScripts stalls or fails.
     * - Uses 128 kbps stereo (fast encoding, compact rehearsal files, transparent audio) and eliminates redundant frame copies.
     */
    async function encodeAudioBufferToMp3Blob(audioBuffer, { onProgress = null, isCancelled = () => Boolean(state.mp3ExportCancelled) } = {}) {
        const numChannels = Math.min(2, audioBuffer.numberOfChannels || 2);
        const sampleRate = audioBuffer.sampleRate || 44100;
        const leftFloat = audioBuffer.getChannelData(0);
        const rightFloat = numChannels > 1 ? audioBuffer.getChannelData(1) : leftFloat;
        const len = leftFloat.length;

        const leftInt16 = new Int16Array(len);
        const rightInt16 = numChannels > 1 ? new Int16Array(len) : null;
        for (let i = 0; i < len; i++) {
            const l = leftFloat[i];
            leftInt16[i] = l <= -1 ? -32768 : (l >= 1 ? 32767 : (l < 0 ? (l * 32768) | 0 : (l * 32767) | 0));
            if (rightInt16) {
                const r = rightFloat[i];
                rightInt16[i] = r <= -1 ? -32768 : (r >= 1 ? 32767 : (r < 0 ? (r * 32768) | 0 : (r * 32767) | 0));
            }
        }

        if (isCancelled()) {
            throw new Error('MP3_EXPORT_CANCELLED');
        }

        const bitrateKbps = 128;

        // 1. Try fast background Web Worker encoding with a strict startup & stall watchdog
        if (typeof window.Worker === 'function') {
            let workerUrl = null;
            let worker = null;
            let readyTimer = null;
            let stallTimer = null;
            let buffersTransferred = false;

            try {
                const workerBlob = new Blob([`
                    try {
                        importScripts('https://cdn.jsdelivr.net/npm/lamejs@1.2.1/lame.min.js');
                        if (!self.lamejs || typeof self.lamejs.Mp3Encoder !== 'function') {
                            throw new Error('lamejs Mp3Encoder missing');
                        }
                        self.postMessage({ type: 'ready' });
                    } catch (initErr) {
                        self.postMessage({ type: 'error', message: initErr ? initErr.message : 'Worker init error' });
                    }
                    self.onmessage = function(e) {
                        try {
                            const { numChannels, sampleRate, bitrateKbps, leftBuffer, rightBuffer } = e.data;
                            const leftInt16 = new Int16Array(leftBuffer);
                            const rightInt16 = rightBuffer ? new Int16Array(rightBuffer) : null;
                            const len = leftInt16.length;
                            const encoder = new self.lamejs.Mp3Encoder(numChannels, sampleRate, bitrateKbps || 128);
                            const chunks = [];
                            const blockSize = 1152;
                            let lastPct = -1;

                            for (let i = 0; i < len; i += blockSize) {
                                const lChunk = leftInt16.subarray(i, i + blockSize);
                                const mp3buf = (numChannels > 1 && rightInt16)
                                    ? encoder.encodeBuffer(lChunk, rightInt16.subarray(i, i + blockSize))
                                    : encoder.encodeBuffer(lChunk);
                                if (mp3buf && mp3buf.length > 0) {
                                    chunks.push(mp3buf);
                                }
                                const pct = Math.min(99, ((i * 100) / len) | 0);
                                if (pct >= lastPct + 5) {
                                    lastPct = pct;
                                    self.postMessage({ type: 'progress', pct });
                                }
                            }
                            const flushBuf = encoder.flush();
                            if (flushBuf && flushBuf.length > 0) {
                                chunks.push(flushBuf);
                            }
                            const blob = new Blob(chunks, { type: 'audio/mpeg' });
                            self.postMessage({ type: 'done', blob });
                        } catch (err) {
                            self.postMessage({ type: 'error', message: err ? err.message : 'Worker encode error' });
                        }
                    };
                `], { type: 'application/javascript' });

                workerUrl = URL.createObjectURL(workerBlob);
                const mp3BlobFromWorker = await new Promise((resolve, reject) => {
                    worker = new Worker(workerUrl);
                    state.activeMp3Worker = worker;
                    state.activeMp3Reject = reject;

                    const cleanup = () => {
                        if (readyTimer) { window.clearTimeout(readyTimer); readyTimer = null; }
                        if (stallTimer) { window.clearTimeout(stallTimer); stallTimer = null; }
                        if (state.activeMp3Worker === worker) state.activeMp3Worker = null;
                        if (state.activeMp3Reject === reject) state.activeMp3Reject = null;
                        if (worker) {
                            try { worker.terminate(); } catch (_) { /* ignore */ }
                            worker = null;
                        }
                        if (workerUrl) {
                            URL.revokeObjectURL(workerUrl);
                            workerUrl = null;
                        }
                    };

                    const bumpStallWatchdog = () => {
                        if (stallTimer) window.clearTimeout(stallTimer);
                        stallTimer = window.setTimeout(() => {
                            cleanup();
                            reject(new Error('Worker encoding stalled'));
                        }, 25000);
                    };

                    readyTimer = window.setTimeout(() => {
                        cleanup();
                        reject(new Error('Worker lamejs init timeout'));
                    }, 3500);

                    worker.onmessage = (ev) => {
                        const msg = ev.data || {};
                        if (msg.type === 'ready') {
                            if (readyTimer) { window.clearTimeout(readyTimer); readyTimer = null; }
                            if (isCancelled()) {
                                cleanup();
                                reject(new Error('MP3_EXPORT_CANCELLED'));
                                return;
                            }
                            buffersTransferred = true;
                            bumpStallWatchdog();
                            const transfers = [leftInt16.buffer];
                            if (rightInt16) transfers.push(rightInt16.buffer);
                            worker.postMessage({
                                numChannels,
                                sampleRate,
                                bitrateKbps,
                                leftBuffer: leftInt16.buffer,
                                rightBuffer: rightInt16 ? rightInt16.buffer : null,
                            }, transfers);
                        } else if (msg.type === 'progress') {
                            bumpStallWatchdog();
                            if (typeof onProgress === 'function') onProgress(msg.pct);
                        } else if (msg.type === 'done') {
                            cleanup();
                            resolve(msg.blob);
                        } else if (msg.type === 'error') {
                            cleanup();
                            reject(new Error(msg.message || 'Worker MP3 encode failed'));
                        }
                    };

                    worker.onerror = (err) => {
                        cleanup();
                        reject(err || new Error('Worker unavailable'));
                    };
                });

                if (mp3BlobFromWorker) {
                    return mp3BlobFromWorker;
                }
            } catch (workerErr) {
                if (readyTimer) window.clearTimeout(readyTimer);
                if (stallTimer) window.clearTimeout(stallTimer);
                if (worker) { try { worker.terminate(); } catch (_) { /* ignore */ } }
                if (workerUrl) URL.revokeObjectURL(workerUrl);
                if (isCancelled() || workerErr?.message === 'MP3_EXPORT_CANCELLED') {
                    throw new Error('MP3_EXPORT_CANCELLED');
                }
                // If buffers were already transferred before an unexpected worker crash, rebuild Int16 views cleanly
                if (buffersTransferred) {
                    const freshL = new Int16Array(len);
                    const freshR = numChannels > 1 ? new Int16Array(len) : null;
                    for (let i = 0; i < len; i++) {
                        const l = leftFloat[i];
                        freshL[i] = l <= -1 ? -32768 : (l >= 1 ? 32767 : (l < 0 ? (l * 32768) | 0 : (l * 32767) | 0));
                        if (freshR) {
                            const r = rightFloat[i];
                            freshR[i] = r <= -1 ? -32768 : (r >= 1 ? 32767 : (r < 0 ? (r * 32768) | 0 : (r * 32767) | 0));
                        }
                    }
                    return await encodeInt16OnMainThread(freshL, freshR, numChannels, sampleRate, bitrateKbps, onProgress, isCancelled);
                }
                // Otherwise fall through with intact leftInt16/rightInt16 to main-thread chunked encoding
            }
        }

        return await encodeInt16OnMainThread(leftInt16, rightInt16, numChannels, sampleRate, bitrateKbps, onProgress, isCancelled);
    }

    async function encodeInt16OnMainThread(leftInt16, rightInt16, numChannels, sampleRate, bitrateKbps, onProgress, isCancelled) {
        if (!window.lamejs || typeof window.lamejs.Mp3Encoder !== 'function') {
            throw new Error('MP3 encoder library (lamejs) is not loaded.');
        }

        const encoder = new window.lamejs.Mp3Encoder(numChannels, sampleRate, bitrateKbps || 128);
        const mp3Chunks = [];
        const len = leftInt16.length;
        const blockSize = 1152;
        let lastYield = performance.now();
        let lastPct = -1;

        for (let i = 0; i < len; i += blockSize) {
            if (isCancelled()) {
                throw new Error('MP3_EXPORT_CANCELLED');
            }
            const lChunk = leftInt16.subarray(i, i + blockSize);
            const mp3buf = (numChannels > 1 && rightInt16)
                ? encoder.encodeBuffer(lChunk, rightInt16.subarray(i, i + blockSize))
                : encoder.encodeBuffer(lChunk);
            if (mp3buf && mp3buf.length > 0) {
                mp3Chunks.push(mp3buf);
            }
            const now = performance.now();
            if (now - lastYield >= 24) {
                lastYield = now;
                const pct = Math.min(99, ((i * 100) / len) | 0);
                if (pct !== lastPct && typeof onProgress === 'function') {
                    lastPct = pct;
                    onProgress(pct);
                }
                await new Promise((r) => window.setTimeout(r, 0));
            }
        }

        if (isCancelled()) {
            throw new Error('MP3_EXPORT_CANCELLED');
        }

        const flushBuf = encoder.flush();
        if (flushBuf && flushBuf.length > 0) {
            mp3Chunks.push(flushBuf);
        }

        return new Blob(mp3Chunks, { type: 'audio/mpeg' });
    }

    /**
     * Core offline MP3 rendering engine shared by both single-part export and batch export.
     */
    async function renderScoreDataToMp3Blob(scoreData, {
        targetPartId = null,
        concertPitchHz = state.concertPitchHz || CONFIG.DEFAULT_PITCH_HZ,
        skipRestsMode = 'tutti',
        onStage = null,
        onEncodeProgress = null,
        isCancelled = () => Boolean(state.mp3ExportCancelled),
    } = {}) {
        const partsMap = scoreData.parts || {};
        const notes = Array.isArray(scoreData.allScoreNotes) ? scoreData.allScoreNotes : [];
        if (!notes.length) {
            throw new Error('Score contains no playable notes');
        }

        if (typeof onStage === 'function') onStage('Loading samples…');
        const uniquePatches = [...new Set(Object.values(partsMap).map((p) => p.patchId || 'piano'))];
        await Promise.all(uniquePatches.map((pid) => loadInstrumentBuffersOnce(pid)));
        if (isCancelled()) throw new Error('MP3_EXPORT_CANCELLED');

        const { ticksToSec: rawTicksToSec } = buildTickToSecondsConverterForScore(scoreData);
        const { slices, totalRenderedSec, skippedBarsCount, countInClickEvents } = buildMp3TimelineSlices(
            scoreData,
            targetPartId,
            rawTicksToSec,
            skipRestsMode
        );
        const totalScoreSec = Math.max(1.0, totalRenderedSec) + 1.4;
        const OfflineCtx = window.OfflineAudioContext || window.webkitOfflineAudioContext;
        let sampleRate = 44100;
        let totalFrames = Math.max(sampleRate, Math.ceil(totalScoreSec * sampleRate));
        let offlineCtx;
        try {
            offlineCtx = new OfflineCtx(2, totalFrames, sampleRate);
        } catch (_) {
            sampleRate = 22050;
            totalFrames = Math.max(sampleRate, Math.ceil(totalScoreSec * sampleRate));
            offlineCtx = new OfflineCtx(2, totalFrames, sampleRate);
        }

        const masterCompressor = offlineCtx.createDynamicsCompressor();
        masterCompressor.threshold.setValueAtTime(-10, 0);
        masterCompressor.knee.setValueAtTime(12, 0);
        masterCompressor.ratio.setValueAtTime(4, 0);
        masterCompressor.attack.setValueAtTime(0.005, 0);
        masterCompressor.release.setValueAtTime(0.22, 0);
        masterCompressor.connect(offlineCtx.destination);

        const masterBus = offlineCtx.createGain();
        masterBus.gain.setValueAtTime(0.90, 0);
        masterBus.connect(masterCompressor);

        // Schedule 1-bar metronome count-in clicks at start when active part enters in Bar 1
        if (Array.isArray(countInClickEvents) && countInClickEvents.length > 0) {
            for (let cIdx = 0; cIdx < countInClickEvents.length; cIdx++) {
                const click = countInClickEvents[cIdx];
                const t = Math.max(0, click.timeSec);
                const osc = offlineCtx.createOscillator();
                osc.type = 'triangle';
                osc.frequency.setValueAtTime(click.isDownbeat ? 1180 : 820, t);

                const clickEnv = offlineCtx.createGain();
                const peak = click.isDownbeat ? 0.42 : 0.25;
                clickEnv.gain.setValueAtTime(0.0001, t);
                clickEnv.gain.linearRampToValueAtTime(peak, t + 0.002);
                clickEnv.gain.exponentialRampToValueAtTime(0.0001, t + 0.045);

                osc.connect(clickEnv);
                clickEnv.connect(masterBus);
                osc.start(t);
                osc.stop(t + 0.05);
            }
        }

        const waveReal = new Float32Array([0, 0, 0, 0, 0]);
        const waveImag = new Float32Array([0, 1, 0.32, 0.10, 0.03]);
        const smoothPeriodicWave = offlineCtx.createPeriodicWave(waveReal, waveImag);

        // Precompute O(1) 128-entry MIDI -> closest sample buffer LUT per sampled instrument
        const sampledPatchLut = new Map();
        for (const [pId, def] of Object.entries(INSTRUMENT_CATALOG)) {
            if (!def.urls) continue;
            const cachedBufs = state.instrumentBuffers[pId];
            if (!cachedBufs || state.instrumentFailed[pId]) continue;
            const list = [];
            for (const noteName of Object.keys(def.urls)) {
                if (cachedBufs.has(noteName)) {
                    const tBuf = cachedBufs.get(noteName);
                    const rawAudioBuffer = (tBuf && typeof tBuf.get === 'function') ? tBuf.get() : null;
                    if (rawAudioBuffer) {
                        list.push({
                            midi: noteNameToMidiNumber(noteName),
                            buffer: rawAudioBuffer,
                        });
                    }
                }
            }
            if (list.length > 0) {
                const lut = new Array(128);
                for (let midi = 0; midi < 128; midi++) {
                    let best = list[0];
                    let bestDist = Math.abs(midi - best.midi);
                    for (let s = 1; s < list.length; s++) {
                        const d = Math.abs(midi - list[s].midi);
                        if (d < bestDist) {
                            bestDist = d;
                            best = list[s];
                        }
                    }
                    lut[midi] = best;
                }
                sampledPatchLut.set(pId, lut);
            }
        }

        const hasHighlight = Boolean(targetPartId && partsMap[targetPartId]);
        const partChainMap = new Map();
        for (const p of Object.values(partsMap)) {
            const isKb = Boolean(
                p.isKeyboard ||
                p.defaultHidden ||
                /\b(harpsichord|cembalo|clavicembalo|clavecin|klavecimbel|clavichord|virginal|spinet|continuo|basso\s*continuo|generalbass|piano|pianoforte|klavier|fortepiano)\b/i.test(p.name || '')
            );
            let volPct;
            if (!hasHighlight) {
                // Balanced full mix (no highlighted part)
                volPct = isKb ? 65 : CONFIG.DEFAULT_PART_VOLUME;
            } else if (p.id === targetPartId) {
                volPct = CONFIG.HIGHLIGHT_MAIN_VOLUME; // 100%
            } else {
                volPct = isKb ? CONFIG.HIGHLIGHT_KEYBOARD_VOLUME : CONFIG.HIGHLIGHT_OTHER_VOLUME; // 60%
            }

            const partGain = offlineCtx.createGain();
            partGain.gain.setValueAtTime(volumePercentToGain(volPct), 0);
            partGain.connect(masterBus);

            const patchId = p.patchId || 'piano';
            const def = INSTRUMENT_CATALOG[patchId] || INSTRUMENT_CATALOG.piano;
            let destNode = partGain;

            if (def.filter) {
                const filterNode = offlineCtx.createBiquadFilter();
                filterNode.type = def.filter.type || 'lowpass';
                filterNode.frequency.setValueAtTime(def.filter.frequency || 1900, 0);
                filterNode.Q.setValueAtTime(def.filter.Q ?? 0.5, 0);
                filterNode.connect(partGain);
                destNode = filterNode;
            }

            partChainMap.set(p.id, {
                part: p,
                patchId,
                def,
                destNode,
                isTarget: hasHighlight && p.id === targetPartId,
            });
        }

        if (typeof onStage === 'function') onStage('Rendering audio…');

        const pitchScale = concertPitchHz / 440;
        const tpWhole = scoreData.ticksPerWhole || 768;
        let scheduledCount = 0;
        let lastYield = performance.now();

        for (let sIdx = 0; sIdx < slices.length; sIdx++) {
            const slice = slices[sIdx];
            const isLastSlice = sIdx === slices.length - 1;

            for (let i = 0; i < notes.length; i++) {
                if (isCancelled()) throw new Error('MP3_EXPORT_CANCELLED');
                const n = notes[i];
                if (n.ticks >= slice.endTicks) continue;
                const chain = partChainMap.get(n.partId);
                if (!chain) continue;

                const noteStartTicks = n.ticks;
                const noteEndTicks = n.ticks + Math.max(12, Math.round((n.durationWhole || 0.25) * tpWhole));
                if (noteEndTicks <= slice.startTicks + 6) continue;

                const clippedStartTicks = Math.max(slice.startTicks, noteStartTicks);
                const clippedEndTicks = Math.min(slice.endTicks, noteEndTicks);
                if (clippedEndTicks <= clippedStartTicks) continue;

                const startSec = Math.max(0, slice.outputStartSec + (rawTicksToSec(clippedStartTicks) - slice.rawStartSec));
                const endSecInSlice = slice.outputStartSec + (rawTicksToSec(clippedEndTicks) - slice.rawStartSec);
                const rawDurSec = Math.max(0.04, endSecInSlice - startSec);
                const wasCutAtSliceEnd = !isLastSlice && noteEndTicks >= slice.endTicks - 4;
                const durSec = wasCutAtSliceEnd
                    ? Math.max(0.035, rawDurSec - 0.01)
                    : Math.max(0.035, rawDurSec * (chain.def.durationFactor ?? 0.95));

                const noteVel = !hasHighlight
                    ? (n.velocity || 0.85) * 0.92
                    : (chain.isTarget
                        ? Math.min(1, (n.velocity || 0.85) * 1.15)
                        : ((n.velocity || 0.85) * 0.72));

                const clampedMidi = Math.max(0, Math.min(127, Math.round(n.midi)));
                const lut = sampledPatchLut.get(chain.patchId);
                if (lut) {
                    const bestSample = lut[clampedMidi];
                    const src = offlineCtx.createBufferSource();
                    src.buffer = bestSample.buffer;
                    src.playbackRate.setValueAtTime(pitchScale * Math.pow(2, (n.midi - bestSample.midi) / 12), startSec);

                    const env = offlineCtx.createGain();
                    const gainScale = chain.patchId === 'harpsichord' ? 0.72 : 0.88;
                    const peakGain = Math.max(0.001, noteVel * gainScale);
                    const attackTime = Math.min(chain.def.attack ?? 0.004, durSec * 0.35);
                    const releaseTime = wasCutAtSliceEnd ? 0.035 : (chain.def.release ?? (chain.patchId === 'harpsichord' ? 0.10 : 0.13));
                    const attackEnd = startSec + Math.max(0.001, attackTime);
                    const holdEnd = Math.max(attackEnd + 0.002, startSec + durSec);
                    const releaseEnd = Math.min(totalScoreSec - 0.005, holdEnd + releaseTime);

                    env.gain.setValueAtTime(0.0001, startSec);
                    env.gain.linearRampToValueAtTime(peakGain, attackEnd);
                    env.gain.setValueAtTime(peakGain, holdEnd);
                    env.gain.exponentialRampToValueAtTime(0.0001, Math.max(holdEnd + 0.005, releaseEnd));

                    src.connect(env);
                    env.connect(chain.destNode);
                    src.start(startSec);
                    src.stop(Math.max(holdEnd + 0.01, releaseEnd + 0.02));
                } else {
                    const osc = offlineCtx.createOscillator();
                    osc.setPeriodicWave(smoothPeriodicWave);
                    const freqHz = concertPitchHz * Math.pow(2, (n.midi - 69) / 12);
                    osc.frequency.setValueAtTime(freqHz, startSec);

                    const env = offlineCtx.createGain();
                    const peakGain = Math.max(0.001, noteVel * 0.25);
                    const attack = Math.min(0.024, durSec * 0.3);
                    const decay = Math.min(0.10, durSec * 0.4);
                    const sustainGain = Math.max(0.001, peakGain * 0.82);
                    const release = wasCutAtSliceEnd ? 0.04 : 0.16;
                    const attackEnd = startSec + Math.max(0.002, attack);
                    const decayEnd = Math.max(attackEnd + 0.002, attackEnd + decay);
                    const holdEnd = Math.max(decayEnd + 0.002, startSec + durSec);
                    const releaseEnd = Math.min(totalScoreSec - 0.005, holdEnd + release);

                    env.gain.setValueAtTime(0.0001, startSec);
                    env.gain.linearRampToValueAtTime(peakGain, attackEnd);
                    env.gain.linearRampToValueAtTime(sustainGain, decayEnd);
                    env.gain.setValueAtTime(sustainGain, holdEnd);
                    env.gain.exponentialRampToValueAtTime(0.0001, Math.max(holdEnd + 0.005, releaseEnd));

                    osc.connect(env);
                    env.connect(chain.destNode);
                    osc.start(startSec);
                    osc.stop(Math.max(holdEnd + 0.01, releaseEnd + 0.02));
                }

                scheduledCount++;
                if (scheduledCount % 800 === 0 && performance.now() - lastYield >= 24) {
                    lastYield = performance.now();
                    await new Promise((r) => window.setTimeout(r, 0));
                }
            }
        }

        if (isCancelled()) throw new Error('MP3_EXPORT_CANCELLED');

        const renderedBuffer = await offlineCtx.startRendering();
        if (isCancelled()) throw new Error('MP3_EXPORT_CANCELLED');

        if (typeof onStage === 'function') onStage('Encoding MP3…');
        const mp3Blob = await encodeAudioBufferToMp3Blob(renderedBuffer, {
            onProgress: onEncodeProgress,
            isCancelled,
        });
        if (isCancelled()) throw new Error('MP3_EXPORT_CANCELLED');

        return { mp3Blob, skippedBarsCount };
    }

    async function exportHighlightedPartMp3(targetPartId) {
        if (!state.scoreLoaded || !state.allScoreNotes.length) {
            toast('Load a score first to export an MP3', 'info');
            return;
        }
        const targetPart = state.parts[targetPartId];
        if (!targetPart) return;

        if (state.isBatchExportingMp3) {
            toast('A batch MP3 export is currently in progress.', 'info', 2600);
            return;
        }

        // If this part is already rendering an MP3, clicking its MP3 button again opens the Cancel confirmation splash
        if (state.isExportingMp3) {
            if (targetPart.isExportingMp3) {
                openCancelMp3ConfirmModal(targetPart);
            }
            return;
        }

        if (state.isPlaying) {
            pausePlayback(true);
        }

        state.isExportingMp3 = true;
        state.mp3ExportCancelled = false;
        targetPart.isExportingMp3 = true;
        targetPart.mp3ProgressText = '…';
        updatePlayPauseButtonUI();
        renderPartMixerUI();
        toast(`Rendering MP3 for ${targetPart.name} (click the spinning MP3 button again to cancel)…`, 'info', 4000);

        try {
            const { mp3Blob, skippedBarsCount } = await renderScoreDataToMp3Blob(
                {
                    parts: state.parts,
                    allScoreNotes: state.allScoreNotes,
                    barData: state.barData,
                    totalMusicalTicks: state.totalMusicalTicks,
                    baseScoreBpm: state.baseScoreBpm,
                    ticksPerWhole: state.ticksPerWhole,
                },
                {
                    targetPartId,
                    concertPitchHz: state.concertPitchHz,
                    skipRestsMode: 'tutti',
                    onStage: (stage) => {
                        if (stage.includes('Rendering')) updateExportingMp3ButtonProgress(targetPart, 'Mix…');
                        else if (stage.includes('Encoding')) updateExportingMp3ButtonProgress(targetPart, '0%');
                    },
                    onEncodeProgress: (pct) => updateExportingMp3ButtonProgress(targetPart, `${pct}%`),
                    isCancelled: () => Boolean(state.mp3ExportCancelled),
                }
            );

            const cleanScoreName = sanitizeDownloadFileName(state.scoreFileBaseName || state.scoreTitle || 'Score');
            const cleanPartName = sanitizeDownloadFileName(targetPart.name || 'Part', 'Part');
            const fileName = `${cleanScoreName} - ${cleanPartName}.mp3`;
            triggerBlobDownload(mp3Blob, fileName);

            const skipMsg = skippedBarsCount > 0 ? ` (skipped ${skippedBarsCount} multi-rest bars)` : '';
            toast(`Downloaded "${fileName}"${skipMsg}`, 'success', 3800);
        } catch (err) {
            if (state.mp3ExportCancelled || err?.message === 'MP3_EXPORT_CANCELLED') {
                toast(`Cancelled MP3 rendering for ${targetPart.name}`, 'info', 2800);
            } else {
                console.error('[PYP] Failed to export MP3:', err);
                toast(`Could not export MP3: ${err.message || 'Render error'}`, 'error');
            }
        } finally {
            closeCancelMp3ConfirmModal();
            state.isExportingMp3 = false;
            state.mp3ExportCancelled = false;
            state.activeMp3Worker = null;
            state.activeMp3Reject = null;
            targetPart.isExportingMp3 = false;
            targetPart.mp3ProgressText = '';
            updatePlayPauseButtonUI();
            renderPartMixerUI();
        }
    }

    // ===========================================
    // BATCH MP3 EXPORT FOR ALL LOADED SCORES
    // ===========================================

    function getAllLoadedBatchEntries() {
        const list = [];
        const userEntries = Array.isArray(state.userPlaylistEntries) ? state.userPlaylistEntries : [];
        for (const entry of userEntries) {
            if (!entry || !entry.buffer) continue;
            list.push({
                kind: 'user',
                id: entry.id,
                fileName: entry.fileName,
                baseName: stripScoreExtension(entry.fileName) || entry.label || 'Score',
                label: entry.label || stripScoreExtension(entry.fileName) || 'Score',
                format: (entry.format || entry.fileName.split('.').pop() || 'xml').toLowerCase(),
                buffer: entry.buffer,
                entry,
            });
        }
        const builtinEntries = getScoresFolderEntries();
        for (const entry of builtinEntries) {
            list.push({
                kind: 'builtin',
                id: entry.fileName,
                fileName: entry.fileName,
                baseName: stripScoreExtension(entry.fileName) || entry.label || 'Score',
                label: entry.label || stripScoreExtension(entry.fileName) || 'Score',
                format: (entry.format || entry.fileName.split('.').pop() || 'mxl').toLowerCase(),
                entry,
            });
        }
        if (list.length === 0 && state.scoreLoaded && state.allScoreNotes.length > 0) {
            list.push({
                kind: 'live',
                id: 'live',
                fileName: state.scoreFileBaseName || state.scoreTitle || 'Score',
                baseName: state.scoreFileBaseName || state.scoreTitle || 'Score',
                label: state.scoreTitle || state.scoreFileBaseName || 'Loaded Score',
                format: 'live',
            });
        }
        return list;
    }

    function syncBatchMp3ButtonState() {
        if (!dom.batchMp3ExportBtn) return;
        const count = getAllLoadedBatchEntries().length;
        dom.batchMp3ExportBtn.disabled = count === 0 || state.isImportingFolder;
        dom.batchMp3ExportBtn.title = count > 0
            ? `Generate and download MP3 files for all ${count} loaded ${count === 1 ? 'score' : 'scores'}`
            : 'Load a score or folder first to batch-export MP3 files';
        syncMobileUI();
    }

    async function loadContentForBatchEntry(item) {
        if (item.kind === 'live') return null;
        if (item.kind === 'user') {
            const isMxl = item.format === 'mxl' || item.fileName.toLowerCase().endsWith('.mxl');
            const isMidi = item.format === 'mid' || item.format === 'midi' || /\.(mid|midi)$/i.test(item.fileName);
            if (isMidi) return convertMidiBufferToMusicXML(item.buffer, item.baseName);
            if (isMxl) return arrayBufferToBinaryString(item.buffer);
            return new TextDecoder('utf-8').decode(item.buffer);
        }
        // Built-in Scores/ entry
        const entry = item.entry;
        const isMxl = item.format === 'mxl' || item.fileName.toLowerCase().endsWith('.mxl');
        const isMidi = item.format === 'mid' || item.format === 'midi' || /\.(mid|midi)$/i.test(item.fileName);
        if (entry.base64) {
            if (isMidi) {
                const bytes = Uint8Array.from(window.atob(entry.base64), (c) => c.charCodeAt(0));
                return convertMidiBufferToMusicXML(bytes.buffer, item.baseName);
            }
            if (isMxl) return window.atob(entry.base64);
            const bytes = Uint8Array.from(window.atob(entry.base64), (c) => c.charCodeAt(0));
            return new TextDecoder('utf-8').decode(bytes);
        }
        const encodedPath = `Scores/${encodeScoreRelativePath(entry.fileName)}`;
        const resp = await fetch(encodedPath);
        if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
        if (isMidi) return convertMidiBufferToMusicXML(await resp.arrayBuffer(), item.baseName);
        if (isMxl) return arrayBufferToBinaryString(await resp.arrayBuffer());
        return await resp.text();
    }

    /**
     * Parses a MusicXML / MXL string via OSMD without calling osmd.render() (zero SVG layout),
     * extracting the exact parts, barData, and sounding notes needed for offline MP3 rendering.
     */
    async function extractHeadlessScoreDataForMp3(content) {
        const dummy = document.createElement('div');
        dummy.style.cssText = 'position:fixed;left:-9999px;top:-9999px;width:800px;height:1px;overflow:hidden;pointer-events:none;visibility:hidden;';
        document.body.appendChild(dummy);
        try {
            const osmd = new opensheetmusicdisplay.OpenSheetMusicDisplay(dummy, {
                autoResize: false,
                backend: 'svg',
                drawTitle: false,
                followCursor: false,
            });
            await osmd.load(content);
            const sheet = osmd.sheet;
            if (!sheet) throw new Error('Invalid score sheet');

            const rawXmlPartMeta = parseRawXmlPartMetadata(content);
            const ticksPerWhole = state.ticksPerWhole || getTicksPerWhole();
            const toTicks = (rv) => Math.max(0, Math.round((rv || 0) * ticksPerWhole));
            const baseScoreBpm = sheet.DefaultStartTempoInBpm || CONFIG.DEFAULT_BPM;

            const sourceMeasures = sheet.SourceMeasures || [];
            const barData = [];
            let runningBpm = baseScoreBpm;
            for (let i = 0; i < sourceMeasures.length; i++) {
                const m = sourceMeasures[i];
                if (m.TempoInBPM && m.TempoInBPM > 0) runningBpm = m.TempoInBPM;
                const startWhole = m.AbsoluteTimestamp?.RealValue ?? 0;
                const durWhole = m.Duration?.RealValue ?? 1;
                const ts = m.ActiveTimeSignature;
                barData.push({
                    barNumber: m.MeasureNumber || (i + 1),
                    measureIndex: i,
                    startTicks: toTicks(startWhole),
                    endTicks: toTicks(startWhole + durWhole),
                    durationRealValue: durWhole,
                    numerator: ts?.Numerator || 4,
                    denominator: ts?.Denominator || 4,
                    bpm: runningBpm,
                });
            }

            const parts = {};
            const instToPartId = new Map();
            const instruments = Array.isArray(sheet.Instruments) ? sheet.Instruments : [];
            const rawPartInfos = instruments.map((inst, idx) => {
                const partId = inst.IdString || `part_${inst.Id ?? idx}`;
                instToPartId.set(inst, partId);
                const xmlMeta = rawXmlPartMeta[partId] || null;
                const partName = (inst.Name || inst.NameLabel?.text || xmlMeta?.partName || `Part ${idx + 1}`).trim();
                const subInst = inst.SubInstruments && inst.SubInstruments[0];
                let hasLyrics = false;
                try {
                    if (Array.isArray(inst.Voices)) {
                        for (const v of inst.Voices) {
                            if (Array.isArray(v.VoiceEntries)) {
                                for (const ve of v.VoiceEntries) {
                                    if (ve.LyricsEntries && (ve.LyricsEntries.length > 0 || ve.LyricsEntries.size > 0)) {
                                        hasLyrics = true;
                                        break;
                                    }
                                }
                            }
                            if (hasLyrics) break;
                        }
                    }
                } catch (_) { /* ignore */ }
                return {
                    partId,
                    name: partName,
                    xmlMeta,
                    subInstrumentName: subInst?.name || '',
                    midiInstrumentId: inst.MidiInstrumentId ?? subInst?.midiInstrumentID,
                    hasLyrics,
                };
            });

            const counts = new Map();
            for (const p of rawPartInfos) {
                const k = (p.name || 'Part').toLowerCase();
                counts.set(k, (counts.get(k) || 0) + 1);
            }
            const seen = new Map();
            for (const p of rawPartInfos) {
                const base = (p.name || 'Part').trim();
                const k = base.toLowerCase();
                if ((counts.get(k) || 0) > 1) {
                    const num = (seen.get(k) || 0) + 1;
                    seen.set(k, num);
                    p.name = `${base} ${num}`;
                } else {
                    p.name = base;
                }
            }

            const isKbFlags = rawPartInfos.map((info) => isHarpsichordOrPianoPart(info, rawPartInfos));
            const hasNonKb = isKbFlags.some((f) => !f);

            rawPartInfos.forEach((pInfo, idx) => {
                const detected = detectPartInstrument(pInfo, rawPartInfos);
                const isKeyboard = isKbFlags[idx];
                const defaultPatch = (state.soundPreset !== 'auto' && INSTRUMENT_CATALOG[state.soundPreset])
                    ? state.soundPreset
                    : detected.patchId;
                parts[pInfo.partId] = {
                    id: pInfo.partId,
                    name: pInfo.name,
                    patchId: defaultPatch,
                    detectedPatchId: detected.patchId,
                    isVocal: detected.isVocal,
                    isKeyboard,
                    defaultHidden: hasNonKb && isKeyboard,
                };
            });

            const allScoreNotes = [];
            let maxNoteEndTicks = 0;

            for (let mIdx = 0; mIdx < sourceMeasures.length; mIdx++) {
                const sm = sourceMeasures[mIdx];
                if (!sm || !Array.isArray(sm.VerticalSourceStaffEntryContainers)) continue;
                const mStartRv = sm.AbsoluteTimestamp?.RealValue ?? 0;

                for (const container of sm.VerticalSourceStaffEntryContainers) {
                    if (!container || !Array.isArray(container.StaffEntries)) continue;
                    const relRv = container.Timestamp?.RealValue ?? 0;
                    const onsetTicks = toTicks(mStartRv + relRv);

                    for (const se of container.StaffEntries) {
                        if (!se || !Array.isArray(se.VoiceEntries)) continue;
                        const inst = se.ParentStaff?.ParentInstrument;
                        const partId = inst ? (instToPartId.get(inst) || inst.IdString || `part_${inst.Id ?? 0}`) : 'part_0';

                        for (const ve of se.VoiceEntries) {
                            if (!ve || !Array.isArray(ve.Notes)) continue;
                            for (const note of ve.Notes) {
                                if (!note || (typeof note.isRest === 'function' && note.isRest()) || !note.Pitch || note.isGrace) continue;
                                const writtenDur = note.Length?.RealValue ?? 0;
                                if (writtenDur <= 0.0005) continue;
                                const isTieCont = Boolean(note.NoteTie && note.NoteTie.StartNote !== note);
                                if (isTieCont) continue;
                                const midi = extractMidiNote(note);
                                if (midi === null) continue;

                                let durWhole = writtenDur;
                                if (note.NoteTie && Array.isArray(note.NoteTie.Notes) && note.NoteTie.Notes.length > 0) {
                                    durWhole = note.NoteTie.Notes.reduce((sum, tn) => sum + (tn.Length?.RealValue ?? 0), 0);
                                }
                                const endTicks = onsetTicks + toTicks(durWhole);
                                if (endTicks > maxNoteEndTicks) maxNoteEndTicks = endTicks;
                                allScoreNotes.push({
                                    ticks: onsetTicks,
                                    durationWhole: durWhole,
                                    midi,
                                    partId,
                                    velocity: 0.85,
                                });
                            }
                        }
                    }
                }
            }

            allScoreNotes.sort((a, b) => a.ticks - b.ticks);
            const lastBarEnd = barData.length ? barData[barData.length - 1].endTicks : 0;
            const totalMusicalTicks = Math.max(lastBarEnd, maxNoteEndTicks, 1);

            return { parts, allScoreNotes, barData, totalMusicalTicks, baseScoreBpm, ticksPerWhole };
        } finally {
            dummy.remove();
        }
    }

    const VOCAL_FAMILY_ORDER = [
        'Soprano',
        'Mezzo-Soprano',
        'Alto',
        'Tenor',
        'Baritone',
        'Bass',
    ];

    function canonicalizeVocalPartName(rawName) {
        const cleanRaw = String(rawName || '').trim();
        if (!cleanRaw) {
            return { key: '', family: '', num: '', isSolo: false, label: '' };
        }

        // Normalize accents/diacritics and punctuation for language-agnostic matching
        let s = cleanRaw
            .normalize('NFD')
            .replace(/[\u0300-\u036f]/g, '')
            .replace(/[()[\]{}_]/g, ' ')
            .replace(/\s+/g, ' ')
            .trim();

        let isSolo = false;
        if (/\bsol[oi](?:st)?\b/i.test(s)) {
            isSolo = true;
            s = s.replace(/\bsol[oi](?:st)?\b/gi, ' ').replace(/\s+/g, ' ').trim();
        }

        // Extract trailing or attached voice division number (Roman I-IV or Arabic 1-4)
        let num = '';
        const romanMap = { i: '1', ii: '2', iii: '3', iv: '4' };
        const trailingRoman = s.match(/(?:^|[\s.-])(iv|iii|ii|i)\.?$/i);
        const trailingArabic = s.match(/(?:[\s.-]*|\b)([1-4])$/);
        if (trailingRoman) {
            num = romanMap[trailingRoman[1].toLowerCase()] || '';
            s = s.slice(0, trailingRoman.index).trim();
        } else if (trailingArabic && s.length > 1) {
            num = trailingArabic[1];
            s = s.slice(0, s.length - trailingArabic[0].length).trim();
        }

        // Strip generic choir/voice wrapper words when a specific voice name is present
        const stripped = s
            .replace(/\b(choir|chorus|koor|chor|coro|choeur|vocal|voices?|voce|voci|singstimme|stimme|zang)\b/gi, ' ')
            .replace(/[-.]+/g, ' ')
            .replace(/\s+/g, ' ')
            .trim();
        const probe = stripped || s.replace(/[-.]+/g, ' ').replace(/\s+/g, ' ').trim();

        let family = '';
        if (/\b(mezzo\s*sopran[oa]?|mezzosopraan|mezzo)\b/i.test(probe) || /^ms$/i.test(probe)) {
            family = 'Mezzo-Soprano';
        } else if (/\b(sopran[oa]?|sopraan|sopr|sop|cantus|canto|discantus|diskant|treble|dessus)\b/i.test(probe) || /^s$/i.test(probe)) {
            family = 'Soprano';
        } else if (/\b(contralto|counter\s*tenor|contratenor|altus|alto|alte|alt)\b/i.test(probe) || /^a$/i.test(probe)) {
            family = 'Alto';
        } else if (/\b(tenore|tenor|ten)\b/i.test(probe) || /^t$/i.test(probe)) {
            family = 'Tenor';
        } else if (/\b(baritono|baritone|bariton|baryton|bar)\b/i.test(probe)) {
            family = 'Baritone';
        } else if (/\b(bassus|basso|basse|bass|bas)\b/i.test(probe) || /^b$/i.test(probe)) {
            family = 'Bass';
        } else {
            // Preserve other vocal part names (e.g., Quintus, Choir) cleanly
            family = (probe || cleanRaw).replace(/\b\w/g, (ch) => ch.toUpperCase());
        }

        const label = `${family}${num ? ` ${num}` : ''}${isSolo ? ' Solo' : ''}`.trim();
        return {
            key: label.toLowerCase(),
            family,
            num,
            isSolo,
            label,
        };
    }

    function findMatchingPartIdForBatch(partsMap, chosenPartName) {
        if (!chosenPartName || !partsMap) return null;
        // Only match vocal parts — never highlight instrumental/continuo parts in batch export
        const partList = Object.values(partsMap).filter((p) => p && p.isVocal !== false);
        if (!partList.length) return null;

        const chosen = canonicalizeVocalPartName(chosenPartName);
        if (!chosen.key) return null;

        const withCanon = partList.map((p) => ({
            part: p,
            canon: canonicalizeVocalPartName(p.name),
        }));

        // 1. Exact canonical match (e.g. "Tenor" matches "Tenor" and "Tenore"; "Bass" matches "Bass" and "Basso"; "Tenor 2" matches "Tenore II")
        const exact = withCanon.find(({ canon }) => canon.key === chosen.key);
        if (exact) return exact.part.id;

        // 2. Unnumbered voice chosen (e.g. "Tenor") -> match first numbered division ("Tenor 1" / "Tenore I")
        if (!chosen.num) {
            const sameFamilyDivided = withCanon
                .filter(({ canon }) => canon.family === chosen.family && canon.isSolo === chosen.isSolo)
                .sort((a, b) => (parseInt(a.canon.num || '99', 10) - parseInt(b.canon.num || '99', 10)));
            if (sameFamilyDivided.length > 0) return sameFamilyDivided[0].part.id;
        }

        // 3. Numbered voice chosen (e.g. "Tenor 1" or "Tenor 2") -> fall back to undivided voice ("Tenor" / "Tenore")
        if (chosen.num) {
            const undivided = withCanon.find(({ canon }) => canon.family === chosen.family && !canon.num && canon.isSolo === chosen.isSolo);
            if (undivided) return undivided.part.id;
        }

        // 4. Last-resort same vocal family match (e.g. Solo vs Choir variant)
        const sameFamily = withCanon.find(({ canon }) => canon.family === chosen.family);
        if (sameFamily) return sameFamily.part.id;

        return null;
    }

    async function discoverPartNamesAcrossBatchEntries(entries) {
        const bucketsByKey = new Map();
        const addVocalName = (raw) => {
            const clean = String(raw || '').trim();
            if (!clean) return;
            const canon = canonicalizeVocalPartName(clean);
            if (!canon.key) return;
            let bucket = bucketsByKey.get(canon.key);
            if (!bucket) {
                bucket = {
                    value: canon.label,
                    canon,
                    variants: [],
                    variantKeys: new Set(),
                };
                bucketsByKey.set(canon.key, bucket);
            }
            const vKey = clean.toLowerCase();
            if (!bucket.variantKeys.has(vKey)) {
                bucket.variantKeys.add(vKey);
                bucket.variants.push(clean);
            }
        };

        // Include currently loaded score's vocal parts first
        if (state.scoreLoaded) {
            for (const p of Object.values(state.parts)) {
                if (p && p.isVocal) addVocalName(p.name);
            }
        }

        // Fast-scan XML headers of up to 40 loaded entries, keeping ONLY vocal parts
        const limit = Math.min(entries.length, 40);
        for (let i = 0; i < limit; i++) {
            const item = entries[i];
            if (item.kind === 'live') continue;
            if (Array.isArray(item.entry?._cachedVocalPartNames)) {
                item.entry._cachedVocalPartNames.forEach(addVocalName);
                continue;
            }
            try {
                const content = await loadContentForBatchEntry(item);
                const found = [];
                if (typeof content === 'string' && content.trim().startsWith('<')) {
                    const meta = parseRawXmlPartMetadata(content);
                    const metaEntries = Object.entries(meta);
                    const rawPartInfos = metaEntries.map(([id, m]) => ({
                        id,
                        name: m.partName || m.instrumentName || id,
                        xmlMeta: m,
                    }));
                    const vocalInfos = rawPartInfos.filter((pInfo) => detectPartInstrument(pInfo, rawPartInfos).isVocal);
                    const counts = new Map();
                    vocalInfos.forEach((pInfo) => {
                        const k = pInfo.name.toLowerCase();
                        counts.set(k, (counts.get(k) || 0) + 1);
                    });
                    const idxMap = new Map();
                    for (const pInfo of vocalInfos) {
                        const n = pInfo.name;
                        const k = n.toLowerCase();
                        if ((counts.get(k) || 0) > 1) {
                            const num = (idxMap.get(k) || 0) + 1;
                            idxMap.set(k, num);
                            found.push(`${n} ${num}`);
                        } else {
                            found.push(n);
                        }
                    }
                } else if (content) {
                    const parsed = await extractHeadlessScoreDataForMp3(content);
                    Object.values(parsed.parts).forEach((p) => {
                        if (p && p.isVocal) found.push(p.name);
                    });
                }
                if (item.entry) item.entry._cachedVocalPartNames = found;
                found.forEach(addVocalName);
            } catch (_) { /* skip unreadable file during preview scan */ }
        }

        // Sort in standard SATB vocal order, then part number, then choir before solo
        const sortedBuckets = Array.from(bucketsByKey.values()).sort((a, b) => {
            const fa = VOCAL_FAMILY_ORDER.indexOf(a.canon.family);
            const fb = VOCAL_FAMILY_ORDER.indexOf(b.canon.family);
            const rankA = fa === -1 ? 999 : fa;
            const rankB = fb === -1 ? 999 : fb;
            if (rankA !== rankB) return rankA - rankB;
            if (rankA === 999) {
                const cmp = a.canon.family.localeCompare(b.canon.family);
                if (cmp !== 0) return cmp;
            }
            const na = a.canon.num ? parseInt(a.canon.num, 10) : 0;
            const nb = b.canon.num ? parseInt(b.canon.num, 10) : 0;
            if (na !== nb) return na - nb;
            return (a.canon.isSolo ? 1 : 0) - (b.canon.isSolo ? 1 : 0);
        });

        return sortedBuckets.map((b) => {
            let label = b.value;
            if (b.variants.length > 1) {
                const shown = b.variants.slice(0, 3).join(', ');
                const suffix = b.variants.length > 3 ? ', …' : '';
                label = `${b.value} (${shown}${suffix})`;
            }
            return { value: b.value, label, key: b.canon.key };
        });
    }

    function syncBatchMp3ModalControls() {
        const partSel = document.getElementById('batchMp3PartSelect');
        const skipCb = document.getElementById('batchMp3SkipRestsCheckbox');
        const skipRow = document.getElementById('batchMp3SkipRestsRow');
        const p440 = document.getElementById('batchMp3Pitch440Btn');
        const p415 = document.getElementById('batchMp3Pitch415Btn');

        const hasPart = Boolean(partSel && partSel.value);
        if (skipCb) {
            skipCb.disabled = !hasPart || state.isBatchExportingMp3;
            if (!hasPart) skipCb.checked = false;
        }
        if (skipRow) {
            skipRow.classList.toggle('is-disabled', !hasPart);
        }
        if (p440) p440.classList.toggle('active', state.batchMp3PitchHz === CONFIG.DEFAULT_PITCH_HZ);
        if (p415) p415.classList.toggle('active', state.batchMp3PitchHz === CONFIG.BAROQUE_PITCH_HZ);
    }

    async function openBatchMp3Modal() {
        if (state.isExportingMp3) {
            toast('Wait for the current MP3 export to finish first.', 'info', 2600);
            return;
        }
        const entries = getAllLoadedBatchEntries();
        if (entries.length === 0) {
            toast('Load a score or folder first to export MP3 files.', 'info', 2600);
            return;
        }

        const modal = document.getElementById('batchMp3Modal');
        const countDesc = document.getElementById('batchMp3FileCountDesc');
        const partSel = document.getElementById('batchMp3PartSelect');
        const formEl = document.getElementById('batchMp3Form');
        const progBox = document.getElementById('batchMp3ProgressBox');
        const startBtn = document.getElementById('startBatchMp3Btn');
        const cancelBtn = document.getElementById('cancelBatchMp3Btn');

        state.batchMp3PitchHz = state.concertPitchHz || CONFIG.DEFAULT_PITCH_HZ;
        if (formEl) formEl.hidden = false;
        if (progBox) progBox.hidden = true;
        if (startBtn) {
            startBtn.hidden = false;
            startBtn.disabled = false;
            startBtn.textContent = entries.length === 1 ? 'Generate & Download MP3' : `Generate & Download ${entries.length} MP3s`;
        }
        if (cancelBtn) cancelBtn.textContent = 'Close';
        if (countDesc) {
            countDesc.textContent = `Ready to export ${entries.length} loaded ${entries.length === 1 ? 'file' : 'files'} to MP3 (100% tempo).`;
        }
        if (partSel) {
            partSel.innerHTML = '<option value="">None — Balanced full mix (no highlight)</option>';
            partSel.disabled = true;
        }
        syncBatchMp3ModalControls();
        if (modal) modal.hidden = false;

        // Discover vocal parts across all loaded files (bucketed across spelling variants) and pre-select currently highlighted vocal part if any
        const discoveredBuckets = await discoverPartNamesAcrossBatchEntries(entries);
        if (partSel) {
            partSel.innerHTML = '<option value="">None — Balanced full mix (no highlight)</option>';
            for (const bucket of discoveredBuckets) {
                const opt = document.createElement('option');
                opt.value = bucket.value;
                opt.textContent = bucket.label;
                partSel.appendChild(opt);
            }
            const activeHl = Object.values(state.parts).find((p) => p.highlighted && !p.hidden && p.isVocal);
            if (activeHl) {
                const hlKey = canonicalizeVocalPartName(activeHl.name).key;
                const matchedBucket = discoveredBuckets.find((b) => b.key === hlKey);
                if (matchedBucket) partSel.value = matchedBucket.value;
            }
            partSel.disabled = false;
        }
        syncBatchMp3ModalControls();
    }

    function closeBatchMp3Modal() {
        const modal = document.getElementById('batchMp3Modal');
        if (state.isBatchExportingMp3) {
            confirmCancelActiveMp3Export();
            return;
        }
        if (modal) modal.hidden = true;
    }

    function updateBatchMp3ProgressUI({ title, stats, fileName, percent }) {
        const titleEl = document.getElementById('batchMp3ProgressTitle');
        const statsEl = document.getElementById('batchMp3ProgressStats');
        const fileEl = document.getElementById('batchMp3ProgressFile');
        const pctEl = document.getElementById('batchMp3ProgressPercent');
        const fillEl = document.getElementById('batchMp3ProgressFill');
        const trackEl = document.getElementById('batchMp3ProgressTrack');

        if (titleEl && title !== undefined) titleEl.textContent = title;
        if (statsEl && stats !== undefined) statsEl.textContent = stats;
        if (fileEl && fileName !== undefined) fileEl.textContent = fileName;
        if (typeof percent === 'number' && !Number.isNaN(percent)) {
            const clamped = Math.max(0, Math.min(100, Math.round(percent)));
            if (pctEl) pctEl.textContent = `${clamped}%`;
            if (fillEl) {
                fillEl.classList.remove('indeterminate');
                fillEl.style.width = `${clamped}%`;
            }
            if (trackEl) trackEl.setAttribute('aria-valuenow', String(clamped));
        }
    }

    async function runBatchMp3Export() {
        if (state.isBatchExportingMp3 || state.isExportingMp3) return;
        const entries = getAllLoadedBatchEntries();
        if (entries.length === 0) return;

        const partSel = document.getElementById('batchMp3PartSelect');
        const skipCb = document.getElementById('batchMp3SkipRestsCheckbox');
        const formEl = document.getElementById('batchMp3Form');
        const progBox = document.getElementById('batchMp3ProgressBox');
        const startBtn = document.getElementById('startBatchMp3Btn');
        const cancelBtn = document.getElementById('cancelBatchMp3Btn');
        const modal = document.getElementById('batchMp3Modal');

        const chosenPartName = partSel ? partSel.value : '';
        const skipHighlightedRests = Boolean(chosenPartName && skipCb && skipCb.checked);
        const pitchHz = state.batchMp3PitchHz || CONFIG.DEFAULT_PITCH_HZ;

        if (state.isPlaying) {
            pausePlayback(true);
        }

        state.isBatchExportingMp3 = true;
        state.batchMp3Cancelled = false;
        state.mp3ExportCancelled = false;
        if (formEl) formEl.hidden = true;
        if (progBox) progBox.hidden = false;
        if (startBtn) startBtn.hidden = true;
        if (cancelBtn) cancelBtn.textContent = 'Cancel Export';
        updatePlayPauseButtonUI();

        let exportedCount = 0;
        let failedCount = 0;

        try {
            for (let i = 0; i < entries.length; i++) {
                if (state.batchMp3Cancelled) throw new Error('MP3_EXPORT_CANCELLED');
                const item = entries[i];
                const fileIndexLabel = `File ${i + 1} of ${entries.length}`;
                const basePct = (i / entries.length) * 100;
                const fileSpanPct = 100 / entries.length;

                updateBatchMp3ProgressUI({
                    title: `${fileIndexLabel} — Parsing score…`,
                    stats: `${exportedCount} downloaded${failedCount > 0 ? `, ${failedCount} skipped` : ''}`,
                    fileName: item.fileName,
                    percent: basePct + fileSpanPct * 0.05,
                });

                try {
                    let scoreData;
                    if (item.kind === 'live') {
                        scoreData = {
                            parts: state.parts,
                            allScoreNotes: state.allScoreNotes,
                            barData: state.barData,
                            totalMusicalTicks: state.totalMusicalTicks,
                            baseScoreBpm: state.baseScoreBpm,
                            ticksPerWhole: state.ticksPerWhole,
                        };
                    } else {
                        const content = await loadContentForBatchEntry(item);
                        if (state.batchMp3Cancelled) throw new Error('MP3_EXPORT_CANCELLED');
                        scoreData = await extractHeadlessScoreDataForMp3(content);
                    }
                    if (state.batchMp3Cancelled) throw new Error('MP3_EXPORT_CANCELLED');

                    const matchedPartId = chosenPartName
                        ? findMatchingPartIdForBatch(scoreData.parts, chosenPartName)
                        : null;
                    const matchedPartName = matchedPartId ? scoreData.parts[matchedPartId]?.name : null;
                    const skipMode = (matchedPartId && skipHighlightedRests) ? 'highlighted' : 'none';

                    const { mp3Blob } = await renderScoreDataToMp3Blob(scoreData, {
                        targetPartId: matchedPartId,
                        concertPitchHz: pitchHz,
                        skipRestsMode: skipMode,
                        onStage: (stage) => {
                            const frac = stage.includes('Loading') ? 0.15 : (stage.includes('Rendering') ? 0.30 : 0.45);
                            updateBatchMp3ProgressUI({
                                title: `${fileIndexLabel} — ${stage}`,
                                percent: basePct + fileSpanPct * frac,
                            });
                        },
                        onEncodeProgress: (pct) => {
                            updateBatchMp3ProgressUI({
                                title: `${fileIndexLabel} — Encoding MP3 (${pct}%)`,
                                percent: basePct + fileSpanPct * (0.45 + (pct / 100) * 0.55),
                            });
                        },
                        isCancelled: () => Boolean(state.batchMp3Cancelled),
                    });

                    if (state.batchMp3Cancelled) throw new Error('MP3_EXPORT_CANCELLED');

                    const cleanBase = sanitizeDownloadFileName(item.baseName || item.label || 'Score');
                    const outFileName = matchedPartName
                        ? `${cleanBase} - ${sanitizeDownloadFileName(matchedPartName, 'Part')}.mp3`
                        : `${cleanBase}.mp3`;

                    triggerBlobDownload(mp3Blob, outFileName);
                    exportedCount++;

                    updateBatchMp3ProgressUI({
                        title: `${fileIndexLabel} — Downloaded`,
                        stats: `${exportedCount} downloaded${failedCount > 0 ? `, ${failedCount} failed` : ''}`,
                        fileName: outFileName,
                        percent: ((i + 1) / entries.length) * 100,
                    });

                    // Brief pause between downloads so browsers don't throttle sequential multi-file downloads
                    if (i < entries.length - 1) {
                        await new Promise((r) => window.setTimeout(r, 280));
                    }
                } catch (fileErr) {
                    if (state.batchMp3Cancelled || fileErr?.message === 'MP3_EXPORT_CANCELLED') {
                        throw new Error('MP3_EXPORT_CANCELLED');
                    }
                    failedCount++;
                    console.warn(`[PYP] Batch MP3 export failed for "${item.fileName}":`, fileErr);
                }
            }

            const pitchNote = `A=${pitchHz}Hz`;
            const partNote = chosenPartName ? `${chosenPartName}` : 'Full mix';
            const skipNote = skipHighlightedRests ? ', rests skipped' : '';
            toast(
                `Exported ${exportedCount} of ${entries.length} MP3 ${exportedCount === 1 ? 'file' : 'files'} (${partNote}, ${pitchNote}${skipNote})`,
                failedCount > 0 ? 'info' : 'success',
                4500
            );
            if (modal) modal.hidden = true;
        } catch (err) {
            if (state.batchMp3Cancelled || err?.message === 'MP3_EXPORT_CANCELLED') {
                toast(`Batch MP3 export cancelled (${exportedCount} downloaded)`, 'info', 3000);
                if (modal) modal.hidden = true;
            } else {
                console.error('[PYP] Batch MP3 export error:', err);
                toast(`Batch MP3 export failed: ${err.message || 'Unknown error'}`, 'error');
            }
        } finally {
            state.isBatchExportingMp3 = false;
            state.batchMp3Cancelled = false;
            state.mp3ExportCancelled = false;
            state.activeMp3Worker = null;
            state.activeMp3Reject = null;
            if (formEl) formEl.hidden = false;
            if (progBox) progBox.hidden = true;
            if (startBtn) startBtn.hidden = false;
            if (cancelBtn) cancelBtn.textContent = 'Close';
            updatePlayPauseButtonUI();
        }
    }

    /**
     * Renders an interactive "This is my part" arrow button in front of each visible part's staff
     * at the beginning of the score so users can highlight their part directly on the sheet music.
     */
    function renderStaffStartPartPointers() {
        const box = dom.scoreDisplayArea;
        const inner = box ? (box.querySelector('.osmd-score-inner') || box) : null;
        if (!inner) return;

        let layer = inner.querySelector('.staff-part-pointers-layer');
        if (!state.scoreLoaded || !state.osmd) {
            if (layer) layer.remove();
            return;
        }

        if (!layer) {
            layer = document.createElement('div');
            layer.className = 'staff-part-pointers-layer';
            inner.appendChild(layer);
        } else {
            layer.innerHTML = '';
        }

        const osmd = state.osmd;
        const effZoom = getEffectiveOsmdZoom();
        const getMapper = buildPageCoordinateMappers(inner, effZoom);
        const page0Mapper = getMapper(0);

        const staffToPartId = new Map();
        const staffIndexToPartId = [];
        if (osmd.sheet?.Instruments) {
            osmd.sheet.Instruments.forEach((inst, instIdx) => {
                const pid = inst.IdString || `part_${inst.Id ?? instIdx}`;
                const partState = state.parts[pid];
                const isVisible = partState ? !partState.hidden : (inst.Visible !== false);
                if (Array.isArray(inst.Staves) && inst.Staves.length > 0) {
                    for (const st of inst.Staves) {
                        staffToPartId.set(st, pid);
                        if (isVisible) {
                            staffIndexToPartId.push(pid);
                        }
                    }
                } else if (isVisible) {
                    staffIndexToPartId.push(pid);
                }
            });
        }

        const entries = [];
        const seenPartIds = new Set();
        const firstSystem = osmd.GraphicSheet?.MusicPages?.[0]?.MusicSystems?.[0];

        const fiveLineStaffUnits = (typeof osmd.EngravingRules?.StaffHeight === 'number' && osmd.EngravingRules.StaffHeight > 0)
            ? osmd.EngravingRules.StaffHeight
            : 4.0;

        if (firstSystem && Array.isArray(firstSystem.StaffLines) && firstSystem.StaffLines.length > 0) {
            for (let sIdx = 0; sIdx < firstSystem.StaffLines.length; sIdx++) {
                const sl = firstSystem.StaffLines[sIdx];
                if (!sl) continue;

                const parentInst = sl.ParentStaff?.ParentInstrument;
                const partId = staffToPartId.get(sl.ParentStaff) ||
                    (parentInst ? (parentInst.IdString || `part_${parentInst.Id ?? 0}`) : null) ||
                    staffIndexToPartId[sIdx];

                if (!partId || seenPartIds.has(partId)) continue;
                const part = state.parts[partId];
                if (!part || part.hidden) continue;

                const rect = measureStaffLineRect(sl, page0Mapper, fiveLineStaffUnits);
                if (!rect) continue;

                seenPartIds.add(partId);
                entries.push({
                    part,
                    staffStartX: rect.startXPx,
                    topLinePx: rect.topLinePx,
                    centerAnchorY: rect.centerY,
                    effScaleX: page0Mapper.vfScaleX || effZoom,
                });
            }
        } else if (Array.isArray(osmd.GraphicSheet?.MeasureList?.[0])) {
            const firstCol = osmd.GraphicSheet.MeasureList[0];
            for (let sIdx = 0; sIdx < firstCol.length; sIdx++) {
                const gm = firstCol[sIdx];
                const partId = staffIndexToPartId[sIdx];
                if (!gm || !partId || seenPartIds.has(partId)) continue;
                const part = state.parts[partId];
                if (!part || part.hidden) continue;

                const st = gm.stave;
                const absPos = gm.PositionAndShape?.AbsolutePosition;
                let staffStartX = null;
                let centerAnchorY = null;
                if (st && typeof st.getYForLine === 'function') {
                    const yTop = st.getYForLine(0);
                    const yBot = st.getYForLine(4);
                    if (Number.isFinite(yTop) && Number.isFinite(yBot)) {
                        centerAnchorY = page0Mapper.vfToLocalY((yTop + yBot) * 0.5);
                    }
                    if (typeof st.getX === 'function' && Number.isFinite(st.getX())) {
                        staffStartX = page0Mapper.vfToLocalX(st.getX());
                    }
                }
                if (centerAnchorY === null || staffStartX === null) {
                    if (!absPos || typeof absPos.x !== 'number' || typeof absPos.y !== 'number') continue;
                    if (staffStartX === null) staffStartX = page0Mapper.osmdToLocalX(absPos.x);
                    if (centerAnchorY === null) centerAnchorY = page0Mapper.osmdToLocalY(absPos.y + fiveLineStaffUnits * 0.5);
                }

                seenPartIds.add(partId);
                entries.push({
                    part,
                    staffStartX,
                    centerAnchorY,
                    effScaleX: page0Mapper.vfScaleX || effZoom,
                });
            }
        }

        if (entries.length === 0) return;

        const frag = document.createDocumentFragment();
        const padLeft = state.continuousPadX || 0;
        const minRightAnchorX = state.continuousScrollMode ? Math.max(4, 180 - padLeft) : 4;

        for (const item of entries) {
            const { part, staffStartX, centerAnchorY, effScaleX } = item;
            const isHighlighted = Boolean(part.highlighted);

            // Position right in front of the beginning of the staff, vertically centered on the exact 5-line staff
            const rightAnchorX = Math.max(minRightAnchorX, staffStartX - 8 * effScaleX);

            const isNarrowPageMode = !state.continuousScrollMode && getPageViewPadding().isNarrowMobile;
            const group = document.createElement('div');
            group.className = `staff-start-part-group${isHighlighted ? ' active' : ''}`;
            if (isNarrowPageMode) {
                // Sit cleanly above the left start of each staff on System 1 so all music gets 100% phone width
                const topY = typeof item.topLinePx === 'number' ? item.topLinePx : (centerAnchorY - 14);
                group.style.left = `${Math.max(2, staffStartX).toFixed(1)}px`;
                group.style.top = `${Math.max(18, topY - 3).toFixed(1)}px`;
            } else {
                group.style.left = `${rightAnchorX.toFixed(1)}px`;
                group.style.top = `${centerAnchorY.toFixed(1)}px`;
            }

            const nameSpan = document.createElement('span');
            nameSpan.className = 'staff-start-part-name';
            nameSpan.textContent = part.name;
            nameSpan.title = part.name;

            const btn = document.createElement('button');
            btn.type = 'button';
            btn.className = `staff-my-part-btn${isHighlighted ? ' active' : ''}`;
            btn.title = isHighlighted
                ? `${part.name} is highlighted — click to remove highlight`
                : `Highlight ${part.name} ("This is my part")`;
            btn.setAttribute('aria-pressed', String(isHighlighted));

            btn.innerHTML = `
                <span class="my-part-text">${isHighlighted ? 'My part' : 'This is my part'}</span>
                <svg class="my-part-arrow" viewBox="0 0 18 14" width="13" height="11" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                    <line x1="1" y1="7" x2="15" y2="7"></line>
                    <polyline points="10 2 15.5 7 10 12"></polyline>
                </svg>
            `;

            const handleToggle = (e) => {
                e.stopPropagation();
                togglePartHighlight(part.id);
            };
            btn.addEventListener('click', handleToggle);
            nameSpan.addEventListener('click', handleToggle);

            group.appendChild(nameSpan);
            group.appendChild(btn);
            frag.appendChild(group);
        }

        layer.appendChild(frag);
    }

    /**
     * Vertically centers the score in the viewport:
     * - When a part has Center ('C') selected: centers that part's staff in the exact vertical middle.
     * - Standard (no part has 'C' selected, even if a part is highlighted with 'H'): centers the whole score
     *   vertically in the viewport (using top padding when the score fits inside the viewport, or initial centered
     *   scrollTop when taller than the viewport, without rubberbanding during playback or manual mobile scrolling).
     */
    function updateVerticalCenteringForHighlight(snap = true, dt = 1 / 60, allowStandardScrollReset = true) {
        const box = dom.scoreDisplayArea;
        const track = box ? box.querySelector('.osmd-score-track') : null;
        const inner = box ? box.querySelector('.osmd-score-inner') : null;
        if (!box || !track) return;

        const viewportH = box.clientHeight;
        if (viewportH <= 0) return;
        const halfH = viewportH * 0.5;
        const innerH = inner ? inner.offsetHeight : box.scrollHeight;

        const bands = state.centeredStaffBands;
        if (!bands || bands.length === 0) {
            track.style.paddingBottom = '0px';

            // Standard un-centered vertical layout
            if (!state.continuousScrollMode && innerH > viewportH) {
                track.style.paddingTop = '0px';
                return;
            }

            const firstStep = state.cursorSteps[0];
            const systemCenterY = (state.continuousScrollMode && firstStep && firstStep.height > 0)
                ? (firstStep.y + firstStep.height * 0.5)
                : (innerH * 0.5);

            if (innerH <= viewportH) {
                // Score fits vertically in viewport: center via top padding without causing vertical overflow
                const maxPadWithoutOverflow = Math.max(0, viewportH - innerH);
                const idealPadTop = Math.max(0, Math.round(halfH - systemCenterY));
                const padTop = Math.min(maxPadWithoutOverflow, idealPadTop);
                if (track.style.paddingTop !== `${padTop}px`) {
                    track.style.paddingTop = `${padTop}px`;
                }
            } else {
                // Score is taller than viewport (e.g. mobile or large ensemble): center initial scrollTop once,
                // then leave scrollTop untouched so the user can freely scroll without rubberbanding
                if (track.style.paddingTop !== '0px') {
                    track.style.paddingTop = '0px';
                }
                if (snap && allowStandardScrollReset) {
                    const maxScrollY = Math.max(0, innerH - viewportH);
                    box.scrollTop = Math.max(0, Math.min(maxScrollY, Math.round(systemCenterY - halfH)));
                }
            }
            return;
        }

        // Centered part ('C'): pick the centered staff band on the active system
        const currStep = state.cursorSteps[state.currentStepIndex];
        let targetBand = bands[0];
        if (currStep && bands.length > 1) {
            const currMidY = currStep.y + currStep.height * 0.5;
            let bestDist = Infinity;
            for (const b of bands) {
                const dist = Math.abs(b.centerY - currMidY);
                if (dist < bestDist) {
                    bestDist = dist;
                    targetBand = b;
                }
            }
        }

        const bandCenterY = targetBand.centerY;

        const padTop = Math.max(0, Math.round(halfH - bandCenterY));
        const padBottom = Math.max(0, Math.round(halfH - Math.max(0, innerH - bandCenterY)));

        if (track.style.paddingTop !== `${padTop}px`) {
            track.style.paddingTop = `${padTop}px`;
        }
        if (track.style.paddingBottom !== `${padBottom}px`) {
            track.style.paddingBottom = `${padBottom}px`;
        }

        const maxScrollY = Math.max(0, box.scrollHeight - viewportH);
        const desiredY = Math.max(0, Math.min(maxScrollY, Math.round((padTop + bandCenterY) - halfH)));

        if (snap) {
            box.scrollTop = desiredY;
        } else {
            const diffY = desiredY - box.scrollTop;
            if (Math.abs(diffY) <= 1) {
                box.scrollTop = desiredY;
            } else {
                const alphaY = 1 - Math.exp(-12 * Math.min(dt, 0.05));
                box.scrollTop = box.scrollTop + diffY * alphaY;
            }
        }
    }

    function syncGlobalSoundSelectUI() {
        if (!dom.soundSelect) return;
        const partList = Object.values(state.parts);
        if (!partList.length) {
            dom.soundSelect.value = (state.soundPreset === 'auto' || INSTRUMENT_CATALOG[state.soundPreset])
                ? state.soundPreset
                : 'auto';
            return;
        }
        const firstPatch = partList[0].patchId || 'piano';
        const allSame = partList.every((p) => (p.patchId || 'piano') === firstPatch);
        const allMatchDetected = partList.every((p) => (p.patchId || 'piano') === (p.detectedPatchId || 'piano'));

        if (allMatchDetected && (!allSame || state.soundPreset === 'auto')) {
            state.soundPreset = 'auto';
            dom.soundSelect.value = 'auto';
        } else if (allSame && INSTRUMENT_CATALOG[firstPatch]) {
            state.soundPreset = firstPatch;
            dom.soundSelect.value = firstPatch;
        } else {
            state.soundPreset = 'custom';
            dom.soundSelect.value = 'custom';
        }
        syncMobileUI();
    }

    function buildPartInstrumentSelect(part) {
        const select = document.createElement('select');
        select.className = 'part-instrument-select';
        select.title = `Select playback instrument for ${part.name}`;
        select.setAttribute('aria-label', `${part.name} Instrument`);

        for (const def of Object.values(INSTRUMENT_CATALOG)) {
            const opt = document.createElement('option');
            opt.value = def.id;
            opt.textContent = def.label;
            select.appendChild(opt);
        }

        select.value = INSTRUMENT_CATALOG[part.patchId] ? part.patchId : 'piano';

        select.addEventListener('change', () => {
            const chosenPatch = select.value;
            setPartInstrument(part.id, chosenPatch, true);
            syncGlobalSoundSelectUI();
        });

        return select;
    }

    function renderPartMixerUI() {
        const wrapper = dom.partControlsContentWrapper;
        if (!wrapper) return;
        wrapper.innerHTML = '';

        const partList = Object.values(state.parts);
        if (dom.partCountBadge) {
            dom.partCountBadge.textContent = String(partList.length);
            dom.partCountBadge.hidden = partList.length === 0;
        }

        if (!partList.length) {
            wrapper.innerHTML = '<span class="mixer-empty-hint">Load a score to mix individual parts &amp; select classical instruments.</span>';
            updateResetMixerVisibility();
            return;
        }

        const frag = document.createDocumentFragment();

        for (const part of partList) {
            const card = document.createElement('div');
            card.className = 'part-control-entry';
            if (part.muted) card.classList.add('is-muted');
            if (part.soloed) card.classList.add('is-soloed');
            if (part.highlighted) card.classList.add('is-highlighted');
            if (part.hidden) card.classList.add('is-hidden-part');

            // Row 1: Part Name + Vocal/Score Tag + Mute / Solo / Highlight / Visibility (Eye) Buttons
            const headerRow = document.createElement('div');
            headerRow.className = 'part-header-row';

            const titleWrap = document.createElement('div');
            titleWrap.className = 'part-title-wrap';

            const label = document.createElement('span');
            label.className = 'part-label';
            label.textContent = part.name;
            label.title = part.name;
            titleWrap.appendChild(label);

            if (part.isVocal) {
                const roleTag = document.createElement('span');
                roleTag.className = 'part-role-tag';
                roleTag.textContent = 'Vocal';
                roleTag.title = 'Singing voice automatically assigned to Grand Piano';
                titleWrap.appendChild(roleTag);
            }

            const btnGroup = document.createElement('div');
            btnGroup.className = 'part-btn-group';

            const muteBtn = document.createElement('button');
            muteBtn.className = `part-button mute-btn${part.muted ? ' active' : ''}`;
            muteBtn.textContent = 'M';
            muteBtn.title = `Mute ${part.name}`;
            muteBtn.setAttribute('aria-pressed', String(part.muted));
            muteBtn.addEventListener('click', () => {
                part.muted = !part.muted;
                if (part.muted) part.soloed = false;
                renderPartMixerUI();
                applyAllPartGains(false);
            });

            const soloBtn = document.createElement('button');
            soloBtn.className = `part-button solo-btn${part.soloed ? ' active' : ''}`;
            soloBtn.textContent = 'S';
            soloBtn.title = `Solo ${part.name}`;
            soloBtn.setAttribute('aria-pressed', String(part.soloed));
            soloBtn.addEventListener('click', () => {
                part.soloed = !part.soloed;
                if (part.soloed) {
                    part.muted = false;
                    state.activeAuditionPartId = part.id;
                } else if (state.activeAuditionPartId === part.id && !part.highlighted) {
                    state.activeAuditionPartId = null;
                }
                renderPartMixerUI();
                applyAllPartGains(false);
            });

            const highlightBtn = document.createElement('button');
            highlightBtn.className = `part-button highlight-btn${part.highlighted ? ' active' : ''}`;
            highlightBtn.textContent = 'H';
            highlightBtn.title = `Highlight ${part.name} (Yellow staff marker, ${CONFIG.HIGHLIGHT_MAIN_VOLUME}% volume, other parts ${CONFIG.HIGHLIGHT_OTHER_VOLUME}%)`;
            highlightBtn.setAttribute('aria-pressed', String(Boolean(part.highlighted)));
            highlightBtn.addEventListener('click', () => {
                togglePartHighlight(part.id);
            });

            const centerBtn = document.createElement('button');
            centerBtn.className = `part-button center-btn${part.centered ? ' active' : ''}`;
            centerBtn.textContent = 'C';
            centerBtn.title = `Center ${part.name} staff vertically in the viewport`;
            centerBtn.setAttribute('aria-pressed', String(Boolean(part.centered)));
            centerBtn.addEventListener('click', () => {
                const willCenter = !part.centered;
                for (const p of Object.values(state.parts)) {
                    p.centered = willCenter && p.id === part.id;
                }
                if (willCenter && part.hidden) {
                    part.hidden = false;
                    renderPartMixerUI();
                    if (state.pendingVisibilityRaf) {
                        cancelAnimationFrame(state.pendingVisibilityRaf);
                    }
                    state.pendingVisibilityRaf = requestAnimationFrame(() => {
                        state.pendingVisibilityRaf = null;
                        reRenderScorePreservingState();
                    });
                    return;
                }
                renderPartMixerUI();
                updateCenteredStaffBands(true);
                renderMultiRestSkipPointers();

            });

            const visibilityBtn = document.createElement('button');
            visibilityBtn.className = `part-button visibility-btn${part.hidden ? ' is-hidden' : ''}`;
            visibilityBtn.title = part.hidden ? `Show ${part.name} in score` : `Hide ${part.name} from score`;
            visibilityBtn.setAttribute('aria-label', part.hidden ? `Show ${part.name} in score` : `Hide ${part.name} from score`);
            visibilityBtn.setAttribute('aria-pressed', String(Boolean(part.hidden)));
            visibilityBtn.innerHTML = part.hidden
                ? `<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19m-6.72-1.07a3 3 0 1 1-4.24-4.24"></path><line x1="1" y1="1" x2="23" y2="23"></line></svg>`
                : `<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"></path><circle cx="12" cy="12" r="3"></circle></svg>`;
            visibilityBtn.addEventListener('click', () => {
                if (!part.hidden) {
                    const visibleCount = Object.values(state.parts).filter((p) => !p.hidden).length;
                    if (visibleCount <= 1) {
                        toast('At least one part must remain visible in the score', 'info');
                        return;
                    }
                }
                part.hidden = !part.hidden;
                if (part.hidden && part.centered) {
                    part.centered = false;
                }
                renderPartMixerUI();
                if (state.pendingVisibilityRaf) {
                    cancelAnimationFrame(state.pendingVisibilityRaf);
                }
                state.pendingVisibilityRaf = requestAnimationFrame(() => {
                    state.pendingVisibilityRaf = null;
                    reRenderScorePreservingState();
                });
            });

            btnGroup.appendChild(muteBtn);
            btnGroup.appendChild(soloBtn);
            btnGroup.appendChild(highlightBtn);
            btnGroup.appendChild(centerBtn);
            btnGroup.appendChild(visibilityBtn);
            headerRow.appendChild(titleWrap);
            headerRow.appendChild(btnGroup);
            card.appendChild(headerRow);

            // Row 2: Per-Part Classical Instrument Selector + MP3 Download Button
            const instRow = document.createElement('div');
            instRow.className = 'part-instrument-row';
            instRow.appendChild(buildPartInstrumentSelect(part));

            if (part.isLoadingPatch) {
                const dot = document.createElement('span');
                dot.className = 'part-loading-dot';
                dot.title = 'Loading instrument samples…';
                instRow.appendChild(dot);
            }

            const mp3Btn = document.createElement('button');
            mp3Btn.type = 'button';
            mp3Btn.className = `part-mp3-btn${part.isExportingMp3 ? ' is-exporting' : ''}`;
            mp3Btn.disabled = Boolean(state.isExportingMp3 && !part.isExportingMp3);
            mp3Btn.title = part.isExportingMp3
                ? `Click to cancel MP3 rendering for ${part.name}`
                : `Download MP3 with ${part.name} highlighted (${CONFIG.HIGHLIGHT_MAIN_VOLUME}% volume, other parts ${CONFIG.HIGHLIGHT_OTHER_VOLUME}%, keyboard ${CONFIG.HIGHLIGHT_KEYBOARD_VOLUME}%, at 100% tempo)`;
            mp3Btn.setAttribute('aria-label', part.isExportingMp3 ? `Cancel MP3 rendering for ${part.name}` : `Download MP3 for ${part.name}`);
            mp3Btn.innerHTML = part.isExportingMp3
                ? `<span class="part-loading-dot"></span><span class="mp3-btn-label">${part.mp3ProgressText || 'MP3'}</span>`
                : `<svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"></path><polyline points="7 10 12 15 17 10"></polyline><line x1="12" y1="15" x2="12" y2="3"></line></svg><span class="mp3-btn-label">MP3</span>`;
            mp3Btn.addEventListener('click', () => {
                exportHighlightedPartMp3(part.id);
            });
            instRow.appendChild(mp3Btn);

            card.appendChild(instRow);

            // Row 3: Part Volume Slider + Percentage Readout
            const volRow = document.createElement('div');
            volRow.className = 'part-volume-row';

            const slider = document.createElement('input');
            slider.type = 'range';
            slider.className = 'part-volume-slider';
            slider.min = '0';
            slider.max = '100';
            slider.value = String(part.volume);
            slider.title = `${part.name} Volume (Double-click to reset to ${CONFIG.DEFAULT_PART_VOLUME}%)`;
            slider.setAttribute('aria-label', `${part.name} Volume`);

            const volReadout = document.createElement('span');
            volReadout.className = 'part-vol-value';
            volReadout.textContent = `${part.volume}%`;
            volReadout.title = `Double-click to reset to ${CONFIG.DEFAULT_PART_VOLUME}%`;

            const resetPartVolumeToDefault = () => {
                part.volume = CONFIG.DEFAULT_PART_VOLUME;
                slider.value = String(CONFIG.DEFAULT_PART_VOLUME);
                volReadout.textContent = `${CONFIG.DEFAULT_PART_VOLUME}%`;
                applyAllPartGains(false);
            };

            slider.addEventListener('input', () => {
                part.volume = parseInt(slider.value, 10);
                volReadout.textContent = `${part.volume}%`;
                applyAllPartGains(false);
            });

            slider.addEventListener('dblclick', resetPartVolumeToDefault);
            volReadout.addEventListener('dblclick', resetPartVolumeToDefault);

            volRow.appendChild(slider);
            volRow.appendChild(volReadout);
            card.appendChild(volRow);

            frag.appendChild(card);
        }

        wrapper.appendChild(frag);
        updateResetMixerVisibility();
        renderMobilePartSheetUI();
        syncMobileUI();
    }

    // ===========================================
    // MOBILE UI PANELS, FOCUSED "MY PART" SHEET & AUTO-FADE HUD
    // ===========================================

    function isMobileViewport() {
        return window.innerWidth <= 768 || (window.innerWidth <= 960 && window.innerHeight <= 500);
    }

    function getMobileQuickNavScoreEntries() {
        const entries = [];
        const sel = dom.scoresFolderSelect;
        if (sel && sel.options.length > 1) {
            const selectedVal = sel.value || '';
            Array.from(sel.options).forEach((opt) => {
                if (!opt.value) return;
                const parentGroup = opt.parentElement && opt.parentElement.tagName === 'OPTGROUP'
                    ? (opt.parentElement.label || '')
                    : '';
                let isActive = selectedVal === opt.value;
                if (!selectedVal && !isActive && state.scoreLoaded && state.scoreFileBaseName) {
                    if (opt.value.startsWith(USER_PLAYLIST_PREFIX)) {
                        const uid = opt.value.slice(USER_PLAYLIST_PREFIX.length);
                        const uEntry = state.userPlaylistEntries.find((e) => e.id === uid);
                        if (uEntry && stripScoreExtension(uEntry.fileName) === state.scoreFileBaseName) {
                            isActive = true;
                        }
                    } else if (stripScoreExtension(opt.value) === state.scoreFileBaseName) {
                        isActive = true;
                    }
                }
                entries.push({
                    value: opt.value,
                    label: (opt.textContent || '').trim() || opt.value,
                    group: parentGroup,
                    isActive,
                });
            });
        }
        if (state.scoreLoaded && !entries.some((e) => e.isActive)) {
            entries.unshift({
                value: '__current__',
                label: state.scoreTitle || 'Current Score',
                group: '',
                isActive: true,
            });
        }
        return entries;
    }

    function syncMobileQuickNavPills() {
        const idleWrap = document.getElementById('mobileIdleTitleWrap');
        const topQuickNav = document.getElementById('mobileTopQuickNav');
        const fsUpperBar = document.getElementById('mobileFsUpperBar');

        const loaded = Boolean(state.scoreLoaded);
        if (idleWrap) idleWrap.hidden = loaded;
        if (topQuickNav) topQuickNav.hidden = !loaded;
        if (fsUpperBar) fsUpperBar.hidden = !loaded || !state.viewportFullscreen;

        if (!loaded) return;

        const scoreEntries = getMobileQuickNavScoreEntries();
        const realEntries = scoreEntries.filter((e) => e.value !== '__current__');
        const activeScoreIdx = realEntries.findIndex((e) => e.isActive);
        const showScoreCount = realEntries.length > 1;
        const countText = showScoreCount
            ? `${activeScoreIdx >= 0 ? activeScoreIdx + 1 : 1}/${realEntries.length}`
            : '';

        const fileTitle = state.scoreTitle || 'Score';
        const topFileBtn = document.getElementById('mobileQuickFileBtn');
        const topFileLbl = document.getElementById('mobileQuickFileLabel');
        const topFileCnt = document.getElementById('mobileQuickFileCount');
        const fsFileBtn = document.getElementById('mobileFsQuickFileBtn');
        const fsFileLbl = document.getElementById('mobileFsQuickFileLabel');
        const fsFileCnt = document.getElementById('mobileFsQuickFileCount');

        if (topFileLbl) topFileLbl.textContent = fileTitle;
        if (fsFileLbl) fsFileLbl.textContent = fileTitle;
        if (topFileCnt) {
            topFileCnt.hidden = !showScoreCount;
            topFileCnt.textContent = countText;
        }
        if (fsFileCnt) {
            fsFileCnt.hidden = !showScoreCount;
            fsFileCnt.textContent = countText;
        }

        const isFilesOpen = Boolean(state.mobileQuickNavOpen && state.mobileQuickNavTab === 'files');
        if (topFileBtn) {
            topFileBtn.classList.toggle('active', isFilesOpen);
            topFileBtn.setAttribute('aria-expanded', String(isFilesOpen));
        }
        if (fsFileBtn) {
            fsFileBtn.classList.toggle('active', isFilesOpen);
            fsFileBtn.setAttribute('aria-expanded', String(isFilesOpen));
        }

        const bms = Array.isArray(state.scoreBookmarks) ? state.scoreBookmarks : [];
        const hasBms = bms.length > 0;
        const activeBm = (hasBms && state.activeBookmarkIndex >= 0 && bms[state.activeBookmarkIndex])
            ? bms[state.activeBookmarkIndex]
            : null;
        const secLabelText = activeBm ? activeBm.name : (bms[0]?.name || 'Sections');
        const isSectionsOpen = Boolean(state.mobileQuickNavOpen && state.mobileQuickNavTab === 'sections');

        const topSecBtn = document.getElementById('mobileQuickSectionBtn');
        const topSecLbl = document.getElementById('mobileQuickSectionLabel');
        const fsSecBtn = document.getElementById('mobileFsQuickSectionBtn');
        const fsSecLbl = document.getElementById('mobileFsQuickSectionLabel');

        if (topSecBtn) {
            topSecBtn.hidden = !hasBms;
            topSecBtn.classList.toggle('active', isSectionsOpen);
            topSecBtn.setAttribute('aria-expanded', String(isSectionsOpen));
        }
        if (topSecLbl) topSecLbl.textContent = secLabelText;
        if (fsSecBtn) {
            fsSecBtn.hidden = !hasBms;
            fsSecBtn.classList.toggle('active', isSectionsOpen);
            fsSecBtn.setAttribute('aria-expanded', String(isSectionsOpen));
        }
        if (fsSecLbl) fsSecLbl.textContent = secLabelText;
    }

    function updateMobileQuickNavScrollIndicators() {
        const listEl = document.getElementById('mobQnavList');
        const fadeTop = document.getElementById('mobQnavFadeTop');
        const fadeBot = document.getElementById('mobQnavFadeBottom');
        const moreBtn = document.getElementById('mobQnavScrollMoreBtn');
        const moreTxt = document.getElementById('mobQnavScrollMoreText');
        if (!listEl || !state.mobileQuickNavOpen) {
            if (fadeTop) fadeTop.hidden = true;
            if (fadeBot) fadeBot.hidden = true;
            if (moreBtn) moreBtn.hidden = true;
            return;
        }

        const scrollTop = listEl.scrollTop;
        const clientH = listEl.clientHeight;
        const scrollH = listEl.scrollHeight;
        const canScrollUp = scrollTop > 6;
        const canScrollDown = (scrollH - (scrollTop + clientH)) > 8;

        if (fadeTop) fadeTop.hidden = !canScrollUp;
        if (fadeBot) fadeBot.hidden = !canScrollDown;
        if (moreBtn) {
            moreBtn.hidden = !canScrollDown;
            if (canScrollDown && moreTxt) {
                const visibleBottom = scrollTop + clientH;
                const items = listEl.querySelectorAll('.mob-qnav-item');
                let belowCount = 0;
                for (let i = 0; i < items.length; i++) {
                    const itemMid = items[i].offsetTop + items[i].offsetHeight * 0.55;
                    if (itemMid > visibleBottom) belowCount++;
                }
                moreTxt.textContent = belowCount > 0
                    ? `▾ Scroll for ${belowCount} more`
                    : '▾ Scroll for more';
            }
        }
    }

    function renderMobileQuickNavPopover() {
        const pop = document.getElementById('mobileQuickNavPopover');
        const tabFiles = document.getElementById('mobQnavTabFiles');
        const tabSecs = document.getElementById('mobQnavTabSections');
        const stepRow = document.getElementById('mobQnavStepRow');
        const prevBtn = document.getElementById('mobQnavPrevBtn');
        const nextBtn = document.getElementById('mobQnavNextBtn');
        const prevLbl = document.getElementById('mobQnavPrevLabel');
        const nextLbl = document.getElementById('mobQnavNextLabel');
        const listEl = document.getElementById('mobQnavList');
        const filesFooter = document.getElementById('mobQnavFilesFooter');
        if (!pop || !listEl) return;

        const bms = Array.isArray(state.scoreBookmarks) ? state.scoreBookmarks : [];
        const hasBms = bms.length > 0;
        if (state.mobileQuickNavTab === 'sections' && !hasBms) {
            state.mobileQuickNavTab = 'files';
        }
        const tab = state.mobileQuickNavTab;

        const scoreEntries = getMobileQuickNavScoreEntries();
        const realScores = scoreEntries.filter((e) => e.value !== '__current__');

        if (tabFiles) {
            tabFiles.textContent = realScores.length > 1 ? `Scores (${realScores.length})` : 'Scores';
            tabFiles.classList.toggle('active', tab === 'files');
        }
        if (tabSecs) {
            tabSecs.hidden = !hasBms;
            tabSecs.textContent = `Sections (${bms.length})`;
            tabSecs.classList.toggle('active', tab === 'sections');
        }

        listEl.innerHTML = '';

        if (tab === 'files') {
            if (filesFooter) filesFooter.hidden = false;
            if (stepRow) stepRow.hidden = realScores.length < 2;
            if (prevLbl) prevLbl.textContent = 'Prev';
            if (nextLbl) nextLbl.textContent = 'Next';
            if (prevBtn) { prevBtn.title = 'Previous score'; prevBtn.setAttribute('aria-label', 'Previous score'); }
            if (nextBtn) { nextBtn.title = 'Next score'; nextBtn.setAttribute('aria-label', 'Next score'); }

            let lastGroup = null;
            scoreEntries.forEach((entry) => {
                if (entry.group && entry.group !== lastGroup) {
                    lastGroup = entry.group;
                    const grp = document.createElement('div');
                    grp.className = 'mob-qnav-group-label';
                    grp.textContent = entry.group;
                    listEl.appendChild(grp);
                }
                const btn = document.createElement('button');
                btn.type = 'button';
                btn.className = `mob-qnav-item${entry.isActive ? ' active' : ''}`;
                btn.setAttribute('role', 'option');
                btn.setAttribute('aria-selected', String(Boolean(entry.isActive)));

                const lbl = document.createElement('span');
                lbl.className = 'mob-qnav-item-label';
                lbl.textContent = entry.label;
                btn.appendChild(lbl);

                if (entry.isActive) {
                    const meta = document.createElement('span');
                    meta.className = 'mob-qnav-item-meta';
                    meta.textContent = 'Playing';
                    btn.appendChild(meta);
                }

                btn.addEventListener('click', () => {
                    closeMobileQuickNav();
                    if (entry.value !== '__current__' && !entry.isActive && dom.scoresFolderSelect) {
                        dom.scoresFolderSelect.value = entry.value;
                        dom.scoresFolderSelect.dispatchEvent(new Event('change'));
                    }
                });
                listEl.appendChild(btn);
            });
        } else {
            if (filesFooter) filesFooter.hidden = true;
            if (stepRow) stepRow.hidden = bms.length < 2;
            if (prevLbl) prevLbl.textContent = 'Prev';
            if (nextLbl) nextLbl.textContent = 'Next';
            if (prevBtn) { prevBtn.title = 'Previous section'; prevBtn.setAttribute('aria-label', 'Previous section'); }
            if (nextBtn) { nextBtn.title = 'Next section'; nextBtn.setAttribute('aria-label', 'Next section'); }

            bms.forEach((bm, idx) => {
                const isAct = idx === state.activeBookmarkIndex;
                const btn = document.createElement('button');
                btn.type = 'button';
                btn.className = `mob-qnav-item${isAct ? ' active' : ''}`;
                btn.setAttribute('role', 'option');
                btn.setAttribute('aria-selected', String(isAct));

                const lbl = document.createElement('span');
                lbl.className = 'mob-qnav-item-label';
                lbl.textContent = bm.name;
                btn.appendChild(lbl);

                const barMatch = state.barData.find((b) => b.measureIndex === bm.measureIndex);
                const barNum = barMatch ? barMatch.barNumber : bm.measureNumber;
                const meta = document.createElement('span');
                meta.className = 'mob-qnav-item-meta';
                meta.textContent = `m.${barNum}`;
                btn.appendChild(meta);

                btn.addEventListener('click', () => {
                    jumpToScoreBookmark(bm);
                    closeMobileQuickNav();
                });
                listEl.appendChild(btn);
            });
        }

        requestAnimationFrame(() => {
            const activeItem = listEl.querySelector('.mob-qnav-item.active');
            if (activeItem && typeof activeItem.scrollIntoView === 'function') {
                activeItem.scrollIntoView({ block: 'nearest' });
            }
            updateMobileQuickNavScrollIndicators();
        });
    }

    function openMobileQuickNav(tab = 'files') {
        if (!state.scoreLoaded) return;
        if (state.mobileQuickNavOpen && state.mobileQuickNavTab === tab) {
            closeMobileQuickNav();
            return;
        }
        if (state.mobileActiveSheet) {
            const ctrlSheet = document.getElementById('mobileControlsSheet');
            const partSheet = document.getElementById('mobilePartSheet');
            state.mobileActiveSheet = null;
            if (ctrlSheet) ctrlSheet.hidden = true;
            if (partSheet) partSheet.hidden = true;
        }
        state.mobileQuickNavOpen = true;
        state.mobileQuickNavTab = tab;
        const pop = document.getElementById('mobileQuickNavPopover');
        if (pop) pop.hidden = false;
        wakeMobileHud();
        renderMobileQuickNavPopover();
        syncMobileUI();
    }

    function closeMobileQuickNav() {
        if (!state.mobileQuickNavOpen) return;
        state.mobileQuickNavOpen = false;
        const pop = document.getElementById('mobileQuickNavPopover');
        if (pop) pop.hidden = true;
        syncMobileQuickNavPills();
        syncMobileHudAutoFade();
    }

    function stepMobileQuickNav(delta) {
        const dir = delta >= 0 ? 1 : -1;
        if (state.mobileQuickNavTab === 'sections') {
            const bms = Array.isArray(state.scoreBookmarks) ? state.scoreBookmarks : [];
            if (bms.length === 0) return;
            const cur = state.activeBookmarkIndex >= 0 ? state.activeBookmarkIndex : 0;
            const nextIdx = (cur + dir + bms.length) % bms.length;
            jumpToScoreBookmark(bms[nextIdx]);
            closeMobileQuickNav();
            return;
        }
        const realScores = getMobileQuickNavScoreEntries().filter((e) => e.value !== '__current__');
        if (realScores.length < 2 || !dom.scoresFolderSelect) return;
        const cur = Math.max(0, realScores.findIndex((e) => e.isActive));
        const nextIdx = (cur + dir + realScores.length) % realScores.length;
        closeMobileQuickNav();
        dom.scoresFolderSelect.value = realScores[nextIdx].value;
        dom.scoresFolderSelect.dispatchEvent(new Event('change'));
    }

    function openMobileSheet(sheetKind) {
        closeMobileQuickNav();
        const ctrlSheet = document.getElementById('mobileControlsSheet');
        const partSheet = document.getElementById('mobilePartSheet');
        if (state.mobileActiveSheet === sheetKind) {
            closeMobileSheets();
            return;
        }
        state.mobileActiveSheet = sheetKind;
        if (ctrlSheet) ctrlSheet.hidden = sheetKind !== 'controls';
        if (partSheet) partSheet.hidden = sheetKind !== 'parts';
        if (sheetKind === 'parts') {
            renderMobilePartSheetUI();
        }
        syncMobileUI();
        syncMobileHudAutoFade();
    }

    function closeMobileSheets() {
        const ctrlSheet = document.getElementById('mobileControlsSheet');
        const partSheet = document.getElementById('mobilePartSheet');
        state.mobileActiveSheet = null;
        if (ctrlSheet) ctrlSheet.hidden = true;
        if (partSheet) partSheet.hidden = true;
        closeMobileQuickNav();
        syncMobileUI();
        syncMobileHudAutoFade();
    }

    function wakeMobileHud() {
        document.body.classList.remove('mobile-hud-dimmed');
        syncMobileHudAutoFade();
    }

    function syncMobileHudAutoFade() {
        if (state.mobileHudDimTimer) {
            window.clearTimeout(state.mobileHudDimTimer);
            state.mobileHudDimTimer = null;
        }
        const shouldDimSoon = Boolean(
            state.viewportFullscreen &&
            state.isPlaying &&
            !state.mobileActiveSheet &&
            !state.mobileQuickNavOpen &&
            !state.isMobileScrubbing &&
            isMobileViewport()
        );
        if (!shouldDimSoon) {
            document.body.classList.remove('mobile-hud-dimmed');
            return;
        }
        state.mobileHudDimTimer = window.setTimeout(() => {
            state.mobileHudDimTimer = null;
            if (state.viewportFullscreen && state.isPlaying && !state.mobileActiveSheet && !state.mobileQuickNavOpen) {
                document.body.classList.add('mobile-hud-dimmed');
            }
        }, 2200);
    }

    function syncMobileUI() {
        const mobTitle = document.getElementById('mobileScoreTitle');
        const mobFsBtn = document.getElementById('mobileHeaderFsBtn');
        const mobOpenBtn = document.getElementById('mobileHeaderOpenBtn');
        const mobFsBanner = document.getElementById('mobileFullscreenBanner');

        if (mobTitle) {
            mobTitle.textContent = state.scoreLoaded ? (state.scoreTitle || 'Score') : '';
        }
        if (mobFsBtn) mobFsBtn.hidden = !state.scoreLoaded;
        if (mobOpenBtn) mobOpenBtn.hidden = Boolean(state.scoreLoaded);
        if (mobFsBanner) {
            mobFsBanner.hidden = !state.scoreLoaded || Boolean(state.viewportFullscreen) || Boolean(state.mobileFsBannerDismissed);
        }
        syncMobileQuickNavPills();
        if (state.mobileQuickNavOpen) {
            renderMobileQuickNavPopover();
        }

        const hlPart = Object.values(state.parts).find((p) => p && p.highlighted && !p.hidden) || null;
        const partPrefixText = hlPart ? hlPart.name : '';
        const partSuffixText = hlPart ? 'Controls' : 'Part Controls';

        const mobPrevBtn = document.getElementById('mobilePrevBarBtn');
        const mobNextBtn = document.getElementById('mobileNextBarBtn');
        const mobPartBtn = document.getElementById('mobilePartPanelBtn');
        const mobPartPrefix = document.getElementById('mobilePartPanelPrefix');
        const mobPartLabel = document.getElementById('mobilePartPanelLabel');
        const mobCtrlBtn = document.getElementById('mobileControlsPanelBtn');
        const vpPartBtn = document.getElementById('viewportFloatingPartBtn');
        const vpPartPrefix = document.getElementById('viewportFloatingPartPrefix');
        const vpPartLabel = document.getElementById('viewportFloatingPartLabel');
        const vpCtrlBtn = document.getElementById('viewportFloatingControlsBtn');

        const isPartsSheetOpen = state.mobileActiveSheet === 'parts';
        const isControlsSheetOpen = state.mobileActiveSheet === 'controls';

        if (mobPrevBtn) mobPrevBtn.disabled = !state.scoreLoaded;
        if (mobNextBtn) mobNextBtn.disabled = !state.scoreLoaded;
        if (mobPartBtn) {
            mobPartBtn.disabled = !state.scoreLoaded || Object.keys(state.parts).length === 0;
            mobPartBtn.classList.toggle('has-my-part', Boolean(hlPart));
            mobPartBtn.classList.toggle('active', isPartsSheetOpen);
            mobPartBtn.setAttribute('aria-expanded', String(isPartsSheetOpen));
            mobPartBtn.setAttribute('aria-label', hlPart ? `Open ${hlPart.name} part controls` : 'Open part controls');
        }
        if (mobPartPrefix) {
            mobPartPrefix.hidden = !hlPart;
            mobPartPrefix.textContent = partPrefixText;
        }
        if (mobPartLabel) mobPartLabel.textContent = partSuffixText;
        if (mobCtrlBtn) {
            mobCtrlBtn.classList.toggle('active', isControlsSheetOpen);
            mobCtrlBtn.setAttribute('aria-expanded', String(isControlsSheetOpen));
        }
        if (vpPartBtn) {
            vpPartBtn.hidden = !state.viewportFullscreen || !state.scoreLoaded;
            vpPartBtn.classList.toggle('has-my-part', Boolean(hlPart));
            vpPartBtn.classList.toggle('active', isPartsSheetOpen);
            vpPartBtn.setAttribute('aria-expanded', String(isPartsSheetOpen));
            vpPartBtn.setAttribute('aria-label', hlPart ? `Open ${hlPart.name} part controls` : 'Open part controls');
        }
        if (vpPartPrefix) {
            vpPartPrefix.hidden = !hlPart;
            vpPartPrefix.textContent = partPrefixText;
        }
        if (vpPartLabel) vpPartLabel.textContent = partSuffixText;
        if (vpCtrlBtn) {
            vpCtrlBtn.hidden = !state.viewportFullscreen || !state.scoreLoaded;
            vpCtrlBtn.classList.toggle('active', isControlsSheetOpen);
            vpCtrlBtn.setAttribute('aria-expanded', String(isControlsSheetOpen));
        }
        if (dom.viewportFloatingFsLabel) {
            dom.viewportFloatingFsLabel.textContent = state.viewportFullscreen
                ? (isMobileViewport() ? 'Exit' : 'Exit Full')
                : 'Score Full';
        }
        if (!state.isMobileScrubbing) {
            syncMobileBarScrubbers(state.currentTicks);
        }

        const mobLoopBtn = document.getElementById('mobLoopBtn');
        const mobLoopBox = document.getElementById('mobLoopBox');
        const mobLoopStart = document.getElementById('mobLoopStartInput');
        const mobLoopEnd = document.getElementById('mobLoopEndInput');
        const mobMelismaBtn = document.getElementById('mobMelismaBtn');
        const mobAutoSkipBtn = document.getElementById('mobAutoSkipBtn');
        const mobMetroBtn = document.getElementById('mobMetroBtn');
        const mobRewindBtn = document.getElementById('mobRewindBtn');
        const mobRepeatWrap = document.getElementById('mobRepeatWrap');
        const mobRepeatBtn = document.getElementById('mobRepeatBtn');
        const mobRepeatCount = document.getElementById('mobRepeatCountSelect');

        if (mobLoopBtn) {
            mobLoopBtn.disabled = !state.scoreLoaded;
            mobLoopBtn.classList.toggle('active', Boolean(state.loopEnabled));
            mobLoopBtn.setAttribute('aria-pressed', String(Boolean(state.loopEnabled)));
        }
        if (mobLoopBox) mobLoopBox.hidden = !state.loopEnabled;
        const maxBars = Math.max(1, getWrittenBarCount());
        if (mobLoopStart) {
            mobLoopStart.max = String(maxBars);
            if (document.activeElement !== mobLoopStart) mobLoopStart.value = String(state.loopStartBar);
        }
        if (mobLoopEnd) {
            mobLoopEnd.max = String(maxBars);
            if (document.activeElement !== mobLoopEnd) mobLoopEnd.value = String(state.loopEndBar);
        }
        if (mobMelismaBtn) {
            mobMelismaBtn.classList.toggle('active', Boolean(state.melismaTrainerEnabled));
            mobMelismaBtn.setAttribute('aria-pressed', String(Boolean(state.melismaTrainerEnabled)));
            mobMelismaBtn.textContent = state.melismaTrainerEnabled ? `Trainer ${state.tempoPercent}%` : '50→110%';
        }
        if (mobAutoSkipBtn) {
            mobAutoSkipBtn.disabled = !state.scoreLoaded;
            mobAutoSkipBtn.classList.toggle('active', Boolean(state.autoSkipRestsEnabled));
            mobAutoSkipBtn.setAttribute('aria-pressed', String(Boolean(state.autoSkipRestsEnabled)));
        }
        if (mobMetroBtn) {
            mobMetroBtn.classList.toggle('active', Boolean(state.metronomeEnabled));
            mobMetroBtn.setAttribute('aria-pressed', String(Boolean(state.metronomeEnabled)));
        }
        if (mobRewindBtn) mobRewindBtn.disabled = !state.scoreLoaded;
        if (mobRepeatWrap) mobRepeatWrap.hidden = !state.scoreLoaded || !state.scoreHasRepeats;
        if (mobRepeatBtn) {
            mobRepeatBtn.classList.toggle('active', Boolean(state.repeatsEnabled));
            mobRepeatBtn.setAttribute('aria-pressed', String(Boolean(state.repeatsEnabled)));
            mobRepeatBtn.textContent = state.repeatsEnabled ? `Repeats ON (${state.repeatPlayCount}×)` : 'Repeats OFF';
        }
        if (mobRepeatCount) {
            mobRepeatCount.hidden = !state.repeatsEnabled;
            mobRepeatCount.value = String(state.repeatPlayCount || 2);
        }

        const mobTempoSlider = document.getElementById('mobTempoSlider');
        const mobTempoReadout = document.getElementById('mobTempoReadout');
        if (mobTempoSlider) mobTempoSlider.value = String(state.tempoPercent);
        if (mobTempoReadout) mobTempoReadout.textContent = `${state.tempoPercent}% (${Math.round(getEffectiveBpm())} BPM)`;

        const mobMasterVolSlider = document.getElementById('mobMasterVolSlider');
        const mobMasterVolReadout = document.getElementById('mobMasterVolReadout');
        const mobMasterMuteBtn = document.getElementById('mobMasterMuteBtn');
        if (mobMasterVolSlider) mobMasterVolSlider.value = String(state.masterVolume);
        if (mobMasterVolReadout) mobMasterVolReadout.textContent = state.masterMuted ? 'Muted' : `${state.masterVolume}%`;
        if (mobMasterMuteBtn) {
            mobMasterMuteBtn.classList.toggle('mob-danger-active', Boolean(state.masterMuted));
            mobMasterMuteBtn.setAttribute('aria-pressed', String(Boolean(state.masterMuted)));
            mobMasterMuteBtn.textContent = state.masterMuted ? 'Unmute' : 'Mute';
        }

        const mobViewCont = document.getElementById('mobViewContBtn');
        const mobViewPage = document.getElementById('mobViewPageBtn');
        if (mobViewCont) mobViewCont.classList.toggle('active', Boolean(state.continuousScrollMode));
        if (mobViewPage) mobViewPage.classList.toggle('active', !state.continuousScrollMode);

        const mobPitch440 = document.getElementById('mobPitch440Btn');
        const mobPitch415 = document.getElementById('mobPitch415Btn');
        if (mobPitch440) mobPitch440.classList.toggle('active', state.concertPitchHz === CONFIG.DEFAULT_PITCH_HZ);
        if (mobPitch415) mobPitch415.classList.toggle('active', state.concertPitchHz === CONFIG.BAROQUE_PITCH_HZ);

        const mobZoomReset = document.getElementById('mobZoomResetBtn');
        const mobZoomOut = document.getElementById('mobZoomOutBtn');
        const mobZoomIn = document.getElementById('mobZoomInBtn');
        if (mobZoomReset) {
            mobZoomReset.textContent = `${Math.round(state.zoom * 100)}%`;
            mobZoomReset.disabled = !state.scoreLoaded;
        }
        if (mobZoomOut) mobZoomOut.disabled = !state.scoreLoaded;
        if (mobZoomIn) mobZoomIn.disabled = !state.scoreLoaded;

        const mobSoundSel = document.getElementById('mobSoundSelect');
        if (mobSoundSel && dom.soundSelect) {
            mobSoundSel.value = dom.soundSelect.value;
        }
        const mobCursorSel = document.getElementById('mobCursorSelect');
        if (mobCursorSel) {
            mobCursorSel.value = getCurrentCursorType();
        }

        const mobToggleFsBtn = document.getElementById('mobToggleFsBtn');
        const mobToggleFsLabel = document.getElementById('mobToggleFsLabel');
        if (mobToggleFsBtn) {
            mobToggleFsBtn.disabled = !state.scoreLoaded;
            mobToggleFsBtn.classList.toggle('active', Boolean(state.viewportFullscreen));
        }
        if (mobToggleFsLabel) {
            mobToggleFsLabel.textContent = state.viewportFullscreen ? 'Exit Full Screen' : 'Full Screen';
        }
        const mobBatchBtn = document.getElementById('mobBatchMp3Btn');
        const desktopBatchBtn = document.getElementById('batchMp3ExportBtn');
        if (mobBatchBtn && desktopBatchBtn) {
            mobBatchBtn.disabled = desktopBatchBtn.disabled;
        }

        const mobScoresWrap = document.getElementById('mobScoresSelectWrap');
        const mobScoresSel = document.getElementById('mobScoresSelect');
        if (mobScoresWrap && mobScoresSel && dom.scoresFolderSelect) {
            const hasOpts = dom.scoresFolderSelect.options.length > 1;
            mobScoresWrap.hidden = !hasOpts;
            if (hasOpts) {
                mobScoresSel.innerHTML = dom.scoresFolderSelect.innerHTML;
                mobScoresSel.value = dom.scoresFolderSelect.value;
            }
        }

        const mobBmSection = document.getElementById('mobBookmarksSection');
        const mobBmTitle = document.getElementById('mobBookmarksSectionTitle');
        const mobBmGrid = document.getElementById('mobBookmarksGrid');
        if (mobBmSection && mobBmGrid) {
            const bms = Array.isArray(state.scoreBookmarks) ? state.scoreBookmarks : [];
            mobBmSection.hidden = !state.scoreLoaded || bms.length === 0;
            if (!mobBmSection.hidden) {
                if (mobBmTitle) {
                    mobBmTitle.textContent = bms.every((b) => b.kind === 'rehearsal') ? 'Sections' : 'Bookmarks';
                }
                mobBmGrid.innerHTML = '';
                bms.forEach((bm, idx) => {
                    const chip = document.createElement('button');
                    chip.type = 'button';
                    chip.className = `mob-bookmark-chip${idx === state.activeBookmarkIndex ? ' active' : ''}`;
                    const barMatch = state.barData.find((b) => b.measureIndex === bm.measureIndex);
                    const barNum = barMatch ? barMatch.barNumber : bm.measureNumber;
                    chip.textContent = `${bm.name} (m.${barNum})`;
                    chip.addEventListener('click', () => {
                        jumpToScoreBookmark(bm);
                        closeMobileSheets();
                    });
                    mobBmGrid.appendChild(chip);
                });
            }
        }
    }

    function renderMobilePartSheetUI() {
        const body = document.getElementById('mobilePartSheetBody');
        const titleEl = document.getElementById('mobilePartSheetTitle');
        if (!body) return;

        const partList = Object.values(state.parts);
        body.innerHTML = '';
        if (!state.scoreLoaded || partList.length === 0) {
            if (titleEl) titleEl.textContent = 'Part Controls';
            const p = document.createElement('p');
            p.className = 'mob-part-hint';
            p.textContent = 'Load a score to control individual parts.';
            body.appendChild(p);
            return;
        }

        const hlPart = partList.find((p) => p && p.highlighted && !p.hidden) || null;
        const showFocused = Boolean(hlPart && !state.mobileShowAllParts);

        const buildMobilePartInstrumentSelect = (part) => {
            const sel = document.createElement('select');
            sel.className = 'mob-big-select';
            sel.setAttribute('aria-label', `${part.name} instrument`);
            for (const def of Object.values(INSTRUMENT_CATALOG)) {
                const opt = document.createElement('option');
                opt.value = def.id;
                opt.textContent = `Sound: ${def.label}`;
                if ((part.patchId || 'piano') === def.id) opt.selected = true;
                sel.appendChild(opt);
            }
            sel.addEventListener('change', () => {
                state.soundPreset = 'custom';
                setPartInstrument(part.id, sel.value, true);
                syncGlobalSoundSelectUI();
            });
            return sel;
        };

        if (showFocused) {
            if (titleEl) titleEl.textContent = `${hlPart.name} — Part Controls`;

            const otherParts = partList.filter((p) => p.id !== hlPart.id);
            const card = document.createElement('div');
            card.className = 'mob-my-part-card';

            const head = document.createElement('div');
            head.className = 'mob-my-part-header';
            head.innerHTML = `<span class="mob-my-part-badge">★ ${hlPart.name}</span><span class="mob-my-part-tag">My Part</span>`;
            card.appendChild(head);

            // Quick Part Switcher: lets users immediately switch to another part if they picked the wrong one
            if (partList.length > 1) {
                const switchBlock = document.createElement('div');
                switchBlock.className = 'mob-part-switcher-block';

                const switchHead = document.createElement('div');
                switchHead.className = 'mob-part-switcher-header';
                const useDropdown = partList.length > 10;
                switchHead.innerHTML = `<span class="mob-part-switcher-title">Selected Part</span><span class="mob-part-switcher-hint">${useDropdown ? 'Choose part' : 'Tap to switch'}</span>`;
                switchBlock.appendChild(switchHead);

                const switchToPart = (targetPart) => {
                    if (!targetPart || targetPart.id === hlPart.id) return;
                    if (targetPart.hidden) {
                        targetPart.hidden = false;
                        reRenderScorePreservingState();
                    }
                    togglePartHighlight(targetPart.id);
                };

                if (!useDropdown) {
                    const pillsWrap = document.createElement('div');
                    pillsWrap.className = 'mob-part-switcher-pills';
                    pillsWrap.setAttribute('role', 'radiogroup');
                    pillsWrap.setAttribute('aria-label', 'Switch selected part');

                    for (const p of partList) {
                        const isCurrent = p.id === hlPart.id;
                        const pill = document.createElement('button');
                        pill.type = 'button';
                        pill.className = `mob-part-switch-pill${isCurrent ? ' active' : ''}`;
                        pill.setAttribute('role', 'radio');
                        pill.setAttribute('aria-checked', String(isCurrent));
                        pill.textContent = isCurrent
                            ? `★ ${p.name}`
                            : (p.hidden ? `${p.name} (Hidden)` : p.name);
                        pill.addEventListener('click', () => switchToPart(p));
                        pillsWrap.appendChild(pill);
                    }
                    switchBlock.appendChild(pillsWrap);
                } else {
                    const partSel = document.createElement('select');
                    partSel.className = 'mob-big-select';
                    partSel.setAttribute('aria-label', 'Switch selected part');
                    for (const p of partList) {
                        const opt = document.createElement('option');
                        opt.value = p.id;
                        opt.textContent = p.hidden ? `${p.name} (Hidden)` : p.name;
                        if (p.id === hlPart.id) opt.selected = true;
                        partSel.appendChild(opt);
                    }
                    partSel.addEventListener('change', () => {
                        const chosen = state.parts[partSel.value];
                        if (chosen) switchToPart(chosen);
                    });
                    switchBlock.appendChild(partSel);
                }

                card.appendChild(switchBlock);
            }

            // Slider 1: My Part Volume
            const myVolBlock = document.createElement('div');
            myVolBlock.className = 'mob-slider-block';
            const myVolRow = document.createElement('div');
            myVolRow.className = 'mob-slider-label-row';
            const myVolVal = document.createElement('span');
            myVolVal.textContent = `${hlPart.volume}%`;
            myVolRow.innerHTML = `<span>${hlPart.name} Volume</span>`;
            myVolRow.appendChild(myVolVal);
            const myVolSlider = document.createElement('input');
            myVolSlider.type = 'range';
            myVolSlider.min = '0';
            myVolSlider.max = '100';
            myVolSlider.value = String(hlPart.volume);
            myVolSlider.className = 'mob-fat-slider';
            myVolSlider.setAttribute('aria-label', `${hlPart.name} volume`);
            myVolSlider.addEventListener('input', () => {
                hlPart.volume = parseInt(myVolSlider.value, 10);
                myVolVal.textContent = `${hlPart.volume}%`;
                applyAllPartGains(false);
            });
            myVolBlock.appendChild(myVolRow);
            myVolBlock.appendChild(myVolSlider);
            card.appendChild(myVolBlock);

            // Slider 2: Other Parts Volume Balance
            if (otherParts.length > 0) {
                const avgOther = Math.round(otherParts.reduce((sum, p) => sum + (p.volume ?? 60), 0) / otherParts.length);
                state.mobileOtherPartsVolume = avgOther;

                const othBlock = document.createElement('div');
                othBlock.className = 'mob-slider-block';
                const othRow = document.createElement('div');
                othRow.className = 'mob-slider-label-row';
                const othVal = document.createElement('span');
                othVal.textContent = `${avgOther}%`;
                othRow.innerHTML = `<span>Other Parts Volume</span>`;
                othRow.appendChild(othVal);
                const othSlider = document.createElement('input');
                othSlider.type = 'range';
                othSlider.min = '0';
                othSlider.max = '100';
                othSlider.value = String(avgOther);
                othSlider.className = 'mob-fat-slider';
                othSlider.setAttribute('aria-label', 'Other parts volume');
                othSlider.addEventListener('input', () => {
                    const v = parseInt(othSlider.value, 10);
                    state.mobileOtherPartsVolume = v;
                    othVal.textContent = `${v}%`;
                    for (const op of otherParts) {
                        op.volume = v;
                    }
                    applyAllPartGains(false);
                });
                othBlock.appendChild(othRow);
                othBlock.appendChild(othSlider);
                card.appendChild(othBlock);
            }

            // Big 2x2 Action Grid: Solo, Mute, Centered, Download MP3
            const actGrid = document.createElement('div');
            actGrid.className = 'mob-toggle-grid';

            const soloBtn = document.createElement('button');
            soloBtn.type = 'button';
            soloBtn.className = `mob-action-pill${hlPart.soloed ? ' mob-amber-active' : ''}`;
            soloBtn.textContent = hlPart.soloed ? 'Solo: ON' : 'Solo Only Me';
            soloBtn.setAttribute('aria-pressed', String(Boolean(hlPart.soloed)));
            soloBtn.addEventListener('click', () => {
                hlPart.soloed = !hlPart.soloed;
                if (hlPart.soloed) hlPart.muted = false;
                renderPartMixerUI();
                applyAllPartGains(false);
            });

            const muteBtn = document.createElement('button');
            muteBtn.type = 'button';
            muteBtn.className = `mob-action-pill${hlPart.muted ? ' mob-danger-active' : ''}`;
            muteBtn.textContent = hlPart.muted ? 'Muted (Tap to Unmute)' : 'Mute My Part';
            muteBtn.setAttribute('aria-pressed', String(Boolean(hlPart.muted)));
            muteBtn.addEventListener('click', () => {
                hlPart.muted = !hlPart.muted;
                if (hlPart.muted) hlPart.soloed = false;
                renderPartMixerUI();
                applyAllPartGains(false);
            });

            const centerBtn = document.createElement('button');
            centerBtn.type = 'button';
            centerBtn.className = `mob-action-pill${hlPart.centered ? ' active' : ''}`;
            centerBtn.textContent = hlPart.centered ? 'Centered: ON' : 'Center Staff';
            centerBtn.setAttribute('aria-pressed', String(Boolean(hlPart.centered)));
            centerBtn.addEventListener('click', () => {
                const willCenter = !hlPart.centered;
                for (const p of Object.values(state.parts)) {
                    p.centered = willCenter && p.id === hlPart.id;
                }
                renderPartMixerUI();
                updateCenteredStaffBands(true);
                renderMultiRestSkipPointers();
            });

            const mp3Btn = document.createElement('button');
            mp3Btn.type = 'button';
            const isThisExporting = Boolean(hlPart.isExportingMp3 || (state.isExportingMp3 && state.mp3ExportPartId === hlPart.id));
            mp3Btn.className = `mob-action-pill${isThisExporting ? ' active' : ''}`;
            mp3Btn.disabled = Boolean((state.isExportingMp3 && !isThisExporting) || state.isBatchExportingMp3);
            mp3Btn.textContent = isThisExporting ? (hlPart.mp3ProgressText || 'Rendering…') : 'Download MP3';
            mp3Btn.addEventListener('click', () => {
                if (isThisExporting) {
                    openCancelMp3ConfirmModal(hlPart);
                } else {
                    exportHighlightedPartMp3(hlPart.id);
                }
            });

            actGrid.appendChild(soloBtn);
            actGrid.appendChild(muteBtn);
            actGrid.appendChild(centerBtn);
            actGrid.appendChild(mp3Btn);
            card.appendChild(actGrid);

            card.appendChild(buildMobilePartInstrumentSelect(hlPart));
            body.appendChild(card);

            const foot = document.createElement('div');
            foot.className = 'mob-part-footer-row';

            const unselectBtn = document.createElement('button');
            unselectBtn.type = 'button';
            unselectBtn.className = 'mob-action-pill';
            unselectBtn.textContent = 'Unselect Part';
            unselectBtn.addEventListener('click', () => {
                togglePartHighlight(hlPart.id);
            });

            const showAllBtn = document.createElement('button');
            showAllBtn.type = 'button';
            showAllBtn.className = 'mob-action-pill';
            showAllBtn.textContent = `Show All Parts (${partList.length})`;
            showAllBtn.addEventListener('click', () => {
                state.mobileShowAllParts = true;
                renderMobilePartSheetUI();
            });

            foot.appendChild(unselectBtn);
            foot.appendChild(showAllBtn);
            body.appendChild(foot);
            return;
        }

        // All Parts Mode
        if (titleEl) titleEl.textContent = hlPart ? `All Parts (${partList.length})` : `Part Controls (${partList.length})`;

        if (hlPart) {
            const backBtn = document.createElement('button');
            backBtn.type = 'button';
            backBtn.className = 'mob-big-toggle mob-big-primary';
            backBtn.textContent = `← Focus on ${hlPart.name} Only`;
            backBtn.addEventListener('click', () => {
                state.mobileShowAllParts = false;
                renderMobilePartSheetUI();
            });
            body.appendChild(backBtn);
        } else {
            const hint = document.createElement('p');
            hint.className = 'mob-part-hint';
            hint.textContent = 'Choose your part below (or tap "This is my part" next to your staff) to center it and focus its controls.';
            body.appendChild(hint);
        }

        const listEl = document.createElement('div');
        listEl.className = 'mob-all-parts-list';

        for (const part of partList) {
            const card = document.createElement('div');
            card.className = `mob-part-card${part.highlighted ? ' is-highlighted' : ''}${part.hidden ? ' is-hidden-staff' : ''}`;

            const top = document.createElement('div');
            top.className = 'mob-part-card-top';
            const nameEl = document.createElement('span');
            nameEl.className = 'mob-part-card-name';
            nameEl.textContent = part.name + (part.hidden ? ' (Hidden)' : '');

            const selectBtn = document.createElement('button');
            selectBtn.type = 'button';
            selectBtn.className = `mob-part-select-btn${part.highlighted ? ' active' : ''}`;
            selectBtn.textContent = part.highlighted ? '★ My Part' : 'This is my part';
            selectBtn.addEventListener('click', () => {
                if (part.hidden) {
                    part.hidden = false;
                    reRenderScorePreservingState();
                }
                togglePartHighlight(part.id);
            });
            top.appendChild(nameEl);
            top.appendChild(selectBtn);
            card.appendChild(top);

            const volBlock = document.createElement('div');
            volBlock.className = 'mob-slider-block';
            const volRow = document.createElement('div');
            volRow.className = 'mob-slider-label-row';
            const volVal = document.createElement('span');
            volVal.textContent = `${part.volume}%`;
            volRow.innerHTML = '<span>Volume</span>';
            volRow.appendChild(volVal);
            const slider = document.createElement('input');
            slider.type = 'range';
            slider.min = '0';
            slider.max = '100';
            slider.value = String(part.volume);
            slider.className = 'mob-fat-slider';
            slider.addEventListener('input', () => {
                part.volume = parseInt(slider.value, 10);
                volVal.textContent = `${part.volume}%`;
                applyAllPartGains(false);
            });
            volBlock.appendChild(volRow);
            volBlock.appendChild(slider);
            card.appendChild(volBlock);

            const btnRow = document.createElement('div');
            btnRow.className = 'mob-btn-row-4';

            const mBtn = document.createElement('button');
            mBtn.type = 'button';
            mBtn.className = `mob-action-pill${part.muted ? ' mob-danger-active' : ''}`;
            mBtn.textContent = 'Mute';
            mBtn.addEventListener('click', () => {
                part.muted = !part.muted;
                if (part.muted) part.soloed = false;
                renderPartMixerUI();
                applyAllPartGains(false);
            });

            const sBtn = document.createElement('button');
            sBtn.type = 'button';
            sBtn.className = `mob-action-pill${part.soloed ? ' mob-amber-active' : ''}`;
            sBtn.textContent = 'Solo';
            sBtn.addEventListener('click', () => {
                part.soloed = !part.soloed;
                if (part.soloed) part.muted = false;
                renderPartMixerUI();
                applyAllPartGains(false);
            });

            const visBtn = document.createElement('button');
            visBtn.type = 'button';
            visBtn.className = `mob-action-pill${part.hidden ? ' active' : ''}`;
            visBtn.textContent = part.hidden ? 'Show' : 'Hide';
            visBtn.addEventListener('click', () => {
                if (!part.hidden) {
                    const visibleCount = Object.values(state.parts).filter((p) => !p.hidden).length;
                    if (visibleCount <= 1) {
                        toast('At least one part must remain visible in the score', 'info');
                        return;
                    }
                }
                part.hidden = !part.hidden;
                if (part.hidden && part.centered) part.centered = false;
                renderPartMixerUI();
                if (state.pendingVisibilityRaf) cancelAnimationFrame(state.pendingVisibilityRaf);
                state.pendingVisibilityRaf = requestAnimationFrame(() => {
                    state.pendingVisibilityRaf = null;
                    reRenderScorePreservingState();
                });
            });

            const mp3Btn = document.createElement('button');
            mp3Btn.type = 'button';
            mp3Btn.className = 'mob-action-pill';
            mp3Btn.textContent = 'MP3';
            mp3Btn.disabled = Boolean(state.isExportingMp3 || state.isBatchExportingMp3);
            mp3Btn.addEventListener('click', () => exportHighlightedPartMp3(part.id));

            btnRow.appendChild(mBtn);
            btnRow.appendChild(sBtn);
            btnRow.appendChild(visBtn);
            btnRow.appendChild(mp3Btn);
            card.appendChild(btnRow);

            card.appendChild(buildMobilePartInstrumentSelect(part));
            listEl.appendChild(card);
        }
        body.appendChild(listEl);

        if (dom.resetMixerBtn && !dom.resetMixerBtn.hidden) {
            const resetBtn = document.createElement('button');
            resetBtn.type = 'button';
            resetBtn.className = 'mob-big-toggle';
            resetBtn.textContent = 'Reset Mixer';
            resetBtn.addEventListener('click', () => {
                dom.resetMixerBtn.click();
            });
            body.appendChild(resetBtn);
        }
    }

    // ===========================================
    // SCORE LOADING (XML, MUSICXML, MXL, DEMO)
    // ===========================================

    async function loadMusicXMLContent(content, fallbackTitle = 'Loaded Score', fileBaseName = '') {
        const loadGen = (state.loadGenerationId = (state.loadGenerationId || 0) + 1);

        // Cancel any active background MP3 export cleanly before switching scores
        if (state.isExportingMp3) {
            confirmCancelActiveMp3Export();
        }

        // Stop any existing playback cleanly
        if (state.isPlaying) {
            pausePlayback(false);
        }
        if (state.audioInitialized) {
            getToneTransport().stop();
            getToneTransport().ticks = 0;
        }
        hidePinnedPlayhead(false);
        disposeToneParts();
        disposePartAudioNodes();
        clearAllNoteHighlights();

        state.scoreLoaded = false;
        state.scoreTitle = fallbackTitle;
        state.scoreFileBaseName = stripScoreExtension(fileBaseName) || fallbackTitle;
        const resolvedXmlText = await resolveRawXmlTextFromContent(content);
        if (loadGen !== state.loadGenerationId) return;
        state.rawXmlPartMeta = parseRawXmlPartMetadata(resolvedXmlText || content);
        state.rawXmlTempoEvents = parseRawXmlTempoEvents(resolvedXmlText || content);
        state.tempoEvents = [];
        state.scoreBookmarks = [];
        state.activeBookmarkIndex = -1;
        state.mobileShowAllParts = false;
        state.mobileFsBannerDismissed = false;
        closeMobileSheets();
        renderScoreBookmarksUI();
        state.parts = {};
        state.activeAuditionPartId = null;
        state.currentTicks = 0;
        state.smoothTicks = 0;
        state.currentStepIndex = 0;
        state.notes = [];
        state.allScoreNotes = [];
        state.cursorSteps = [];
        state.sourceBarData = [];
        state.barData = [];
        state.metronomeBeats = [];
        state.scoreHasRepeats = false;
        state.repeatsEnabled = false;
        state.repeatPlayCount = 2;
        state.highlightedStaffBands = [];
        state.centeredStaffBands = [];
        state.lastContinuousSystemY = null;
        state.loopEnabled = false;
        state.melismaTrainerEnabled = false;
        cancelLoopPickMode();
        setScoreControlsEnabled(false);

        dom.scoreDisplayArea.classList.remove('score-loaded');
        dom.scoreDisplayArea.innerHTML = `
            <div class="score-loading-state">
                <div class="loading-spinner-lg"></div>
                <span>Rendering score…</span>
            </div>
        `;
        dom.scoreDisplayArea.scrollLeft = 0;
        dom.scoreDisplayArea.scrollTop = 0;

        try {
            // Prepare dedicated track + inner container so OSMD SVG & cursor share (0,0) origin
            // and Continuous View can add 50% horizontal padding on both sides for centered panning
            dom.scoreDisplayArea.innerHTML = `
                <div class="osmd-score-track${state.continuousScrollMode ? '' : ' page-mode'}" id="osmdScoreTrack">
                    <div class="osmd-score-inner" id="osmdScoreInner"></div>
                </div>
            `;
            const scoreInner = document.getElementById('osmdScoreInner') || dom.scoreDisplayArea;

            // Create fresh OSMD instance with autoResize: false & followCursor: false
            // (We handle resize and smooth 60fps camera scrolling ourselves with zero conflicts!)
            // Apply Page View container padding BEFORE OSMD initializes & renders so wrapped systems fit strictly inside viewport
            updateContinuousHorizontalPadding(state.continuousScrollMode);

            const osmd = new opensheetmusicdisplay.OpenSheetMusicDisplay(scoreInner, {
                autoResize: false,
                backend: 'svg',
                drawTitle: false,
                drawingParameters: CONFIG.OSMD_DRAWING_PARAMETERS,
                followCursor: false,
                renderSingleHorizontalStaffline: state.continuousScrollMode,
                newSystemFromXML: false,
                newPageFromXML: false,
                pageFormat: 'Endless',
                cursorsOptions: [
                    {
                        type: 1,
                        color: CONFIG.CURSOR_COLOR,
                        alpha: CONFIG.CURSOR_ALPHA,
                        follow: false,
                    },
                ],
            });

            await osmd.load(content);
            if (loadGen !== state.loadGenerationId) {
                return; // A newer score load or Home reset was triggered while parsing
            }
            configureOsmdLayoutOptions(osmd);
            const realReps = getRealRepetitions(osmd);
            state.scoreHasRepeats = realReps.length > 0;
            state.repeatsEnabled = false;
            state.repeatPlayCount = realReps.length > 0
                ? Math.min(8, Math.max(2, ...realReps.map((r) => r.NumberOfEndings || 2)))
                : 2;
            configureRepetitionMode(osmd);
            applyAutoHideKeyboardPartsOnLoad(osmd);
            configureMultiRestMinusOneRule(osmd);
            osmd.zoom = getEffectiveOsmdZoom();
            osmd.render();
            captureBaseSvgDimensions();
            if (!state.continuousScrollMode && dom.scoreDisplayArea) {
                state._lastPageRenderWidth = dom.scoreDisplayArea.clientWidth;
                dom.scoreDisplayArea.scrollLeft = 0;
            }

            state.osmd = osmd;
            state.scoreLoaded = true;
            dom.scoreDisplayArea.classList.add('score-loaded');

            // Automatically expand part mixer before extracting/centering so viewport height is final
            extractScoreData(false);
            state.scoreBookmarks = await extractScoreBookmarksFromContent(content);
            if (loadGen !== state.loadGenerationId) return;
            renderScoreBookmarksUI();
            randomizeTempoWithin10Percent({ showToast: false });
            setScoreControlsEnabled(true);
            syncBatchMp3ButtonState();
            loadSavedSectionsForCurrentScore();
            syncLoopInputsUI();

            if (window.PYP_UX && Object.keys(state.parts).length > 1) {
                window.PYP_UX.setMixerExpanded(true);
            }

            // Ensure cursor, overlays, and centered camera are locked using final post-mixer layout
            updateContinuousHorizontalPadding(false);
            renderStaffHighlights();
            renderStaffStartPartPointers();
            updateVerticalCenteringForHighlight(true, 1 / 60, true);
            seekToTicks(0, { snapScroll: true, keepPlaying: false });
            scheduleOverlayAlignmentRefresh();
            if (document.fonts && document.fonts.ready && typeof document.fonts.ready.then === 'function') {
                document.fonts.ready.then(() => {
                    if (loadGen === state.loadGenerationId && state.scoreLoaded && state.osmd) {
                        scheduleOverlayAlignmentRefresh();
                    }
                });
            }


        } catch (err) {
            console.error('[PYP] Error loading score:', err);
            state.osmd = null;
            state.scoreLoaded = false;
            dom.scoreDisplayArea.innerHTML = `
                <div class="score-error-state">
                    <strong>Could not load score</strong>
                    <span>Please verify that this is a valid MusicXML (.xml, .musicxml) or compressed .mxl file.</span>
                </div>
            `;
            setScoreControlsEnabled(false);
            toast('Failed to parse MusicXML / MXL file', 'error');
        }
    }

    // ===========================================
    // STANDARD MIDI (.MID / .MIDI) -> MUSICXML CONVERTER
    // ===========================================

    const MIDI_GM_PROGRAM_NAMES = [
        'Acoustic Grand Piano', 'Bright Acoustic Piano', 'Electric Grand Piano', 'Honky-tonk Piano',
        'Electric Piano 1', 'Electric Piano 2', 'Harpsichord', 'Clavinet',
        'Celesta', 'Glockenspiel', 'Music Box', 'Vibraphone', 'Marimba', 'Xylophone', 'Tubular Bells', 'Dulcimer',
        'Drawbar Organ', 'Percussive Organ', 'Rock Organ', 'Church Organ', 'Reed Organ', 'Accordion', 'Harmonica', 'Tango Accordion',
        'Acoustic Guitar (nylon)', 'Acoustic Guitar (steel)', 'Electric Guitar (jazz)', 'Electric Guitar (clean)',
        'Electric Guitar (muted)', 'Overdriven Guitar', 'Distortion Guitar', 'Guitar Harmonics',
        'Acoustic Bass', 'Electric Bass (finger)', 'Electric Bass (pick)', 'Fretless Bass', 'Slap Bass 1', 'Slap Bass 2', 'Synth Bass 1', 'Synth Bass 2',
        'Violin', 'Viola', 'Cello', 'Contrabass', 'Tremolo Strings', 'Pizzicato Strings', 'Orchestral Harp', 'Timpani',
        'String Ensemble 1', 'String Ensemble 2', 'SynthStrings 1', 'SynthStrings 2', 'Choir Aahs', 'Voice Oohs', 'Synth Voice', 'Orchestra Hit',
        'Trumpet', 'Trombone', 'Tuba', 'Muted Trumpet', 'French Horn', 'Brass Section', 'SynthBrass 1', 'SynthBrass 2',
        'Soprano Sax', 'Alto Sax', 'Tenor Sax', 'Baritone Sax', 'Oboe', 'English Horn', 'Bassoon', 'Clarinet',
        'Piccolo', 'Flute', 'Recorder', 'Pan Flute', 'Blown Bottle', 'Shakuhachi', 'Whistle', 'Ocarina',
    ];

    function escapeXmlText(str) {
        return String(str ?? '')
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&apos;');
    }

    function decodeMidiTextBytes(bytes) {
        if (!bytes || !bytes.length) return '';
        try {
            const utf8 = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
            return utf8.replace(/[\x00-\x08\x0B\x0C\x0E-\x1F]/g, '').trim();
        } catch (_) {
            let s = '';
            for (let i = 0; i < bytes.length; i++) {
                const c = bytes[i];
                if (c >= 32 && c !== 127) s += String.fromCharCode(c);
            }
            return s.trim();
        }
    }

    function parseStandardMidiFile(arrayBuffer) {
        const bytes = new Uint8Array(arrayBuffer);
        const view = new DataView(arrayBuffer);
        if (bytes.length < 14) {
            throw new Error('MIDI file is too short.');
        }

        const headerTag = String.fromCharCode(bytes[0], bytes[1], bytes[2], bytes[3]);
        if (headerTag !== 'MThd') {
            throw new Error('Invalid MIDI header (missing MThd).');
        }

        const headerLen = view.getUint32(4, false);
        const format = view.getUint16(8, false);
        const numTracks = view.getUint16(10, false);
        const rawDivision = view.getUint16(12, false);
        let ticksPerQuarter = 480;
        if ((rawDivision & 0x8000) === 0 && rawDivision > 0) {
            ticksPerQuarter = rawDivision;
        }

        let offset = 8 + headerLen;
        const rawTracks = [];
        const tempoEvents = [];
        const timeSigEvents = [];
        const keySigEvents = [];

        const readVarLen = (posObj, maxEnd) => {
            let val = 0;
            let count = 0;
            while (posObj.pos < maxEnd && count < 4) {
                const b = bytes[posObj.pos++];
                val = (val << 7) | (b & 0x7F);
                count++;
                if ((b & 0x80) === 0) break;
            }
            return val;
        };

        for (let tIdx = 0; tIdx < numTracks && offset + 8 <= bytes.length; tIdx++) {
            const chunkTag = String.fromCharCode(
                bytes[offset], bytes[offset + 1], bytes[offset + 2], bytes[offset + 3]
            );
            const chunkLen = view.getUint32(offset + 4, false);
            const trackStart = offset + 8;
            const trackEnd = Math.min(bytes.length, trackStart + chunkLen);
            offset = trackEnd;

            if (chunkTag !== 'MTrk') continue;

            const posObj = { pos: trackStart };
            let absTick = 0;
            let runningStatus = 0;

            let trackName = '';
            let instrumentName = '';
            const programsByChannel = new Map();
            const openNotes = new Map();
            const notes = [];
            const lyrics = [];

            while (posObj.pos < trackEnd) {
                const delta = readVarLen(posObj, trackEnd);
                absTick += delta;
                if (posObj.pos >= trackEnd) break;

                let status = bytes[posObj.pos];
                if (status < 0x80) {
                    if (!runningStatus) {
                        posObj.pos++;
                        continue;
                    }
                    status = runningStatus;
                } else {
                    posObj.pos++;
                    if (status < 0xF0) {
                        runningStatus = status;
                    } else if (status === 0xF0 || status === 0xF7) {
                        runningStatus = 0;
                    }
                }

                if (status === 0xFF) {
                    if (posObj.pos >= trackEnd) break;
                    const metaType = bytes[posObj.pos++];
                    const metaLen = readVarLen(posObj, trackEnd);
                    const metaEnd = Math.min(trackEnd, posObj.pos + metaLen);
                    const data = bytes.subarray(posObj.pos, metaEnd);
                    posObj.pos = metaEnd;

                    if (metaType === 0x03 && !trackName) {
                        trackName = decodeMidiTextBytes(data);
                    } else if (metaType === 0x04 && !instrumentName) {
                        instrumentName = decodeMidiTextBytes(data);
                    } else if (metaType === 0x05) {
                        const text = decodeMidiTextBytes(data);
                        if (text && !/^[@\\]/.test(text)) {
                            lyrics.push({ tick: absTick, text });
                        }
                    } else if (metaType === 0x51 && data.length === 3) {
                        const usPerQuarter = (data[0] << 16) | (data[1] << 8) | data[2];
                        if (usPerQuarter > 0) {
                            const bpm = Math.max(20, Math.min(320, Math.round(60000000 / usPerQuarter)));
                            tempoEvents.push({ tick: absTick, bpm });
                        }
                    } else if (metaType === 0x58 && data.length >= 2) {
                        const num = Math.max(1, data[0]);
                        const den = Math.max(1, Math.pow(2, data[1]));
                        timeSigEvents.push({ tick: absTick, num, den });
                    } else if (metaType === 0x59 && data.length >= 2) {
                        const rawFifths = data[0] & 0x80 ? data[0] - 256 : data[0];
                        const fifths = Math.max(-7, Math.min(7, rawFifths));
                        const mode = data[1] === 1 ? 'minor' : 'major';
                        keySigEvents.push({ tick: absTick, fifths, mode });
                    }
                    continue;
                }

                if (status === 0xF0 || status === 0xF7) {
                    const sysLen = readVarLen(posObj, trackEnd);
                    posObj.pos = Math.min(trackEnd, posObj.pos + sysLen);
                    continue;
                }

                const highNibble = status & 0xF0;
                const channel = status & 0x0F;

                if (highNibble === 0x80 || highNibble === 0x90) {
                    const pitch = bytes[posObj.pos++] ?? 60;
                    const vel = bytes[posObj.pos++] ?? 0;
                    const isNoteOn = highNibble === 0x90 && vel > 0;
                    const key = `${channel}_${pitch}`;

                    if (isNoteOn) {
                        const prevStack = openNotes.get(key);
                        if (prevStack && prevStack.length > 0) {
                            const prev = prevStack.shift();
                            if (absTick > prev.startTick) {
                                notes.push({
                                    startTick: prev.startTick,
                                    endTick: absTick,
                                    midi: pitch,
                                    velocity: prev.velocity,
                                    channel,
                                });
                            }
                        }
                        if (!openNotes.has(key)) openNotes.set(key, []);
                        openNotes.get(key).push({ startTick: absTick, velocity: vel });
                    } else {
                        const stack = openNotes.get(key);
                        if (stack && stack.length > 0) {
                            const started = stack.shift();
                            if (absTick > started.startTick) {
                                notes.push({
                                    startTick: started.startTick,
                                    endTick: absTick,
                                    midi: pitch,
                                    velocity: started.velocity,
                                    channel,
                                });
                            }
                        }
                    }
                } else if (highNibble === 0xA0 || highNibble === 0xB0 || highNibble === 0xE0) {
                    posObj.pos = Math.min(trackEnd, posObj.pos + 2);
                } else if (highNibble === 0xC0) {
                    const prog = bytes[posObj.pos++] ?? 0;
                    if (!programsByChannel.has(channel)) {
                        programsByChannel.set(channel, prog);
                    }
                } else if (highNibble === 0xD0) {
                    posObj.pos = Math.min(trackEnd, posObj.pos + 1);
                } else {
                    posObj.pos = Math.min(trackEnd, posObj.pos + 1);
                }
            }

            rawTracks.push({
                trackIndex: tIdx,
                name: trackName || instrumentName || '',
                instrumentName,
                programsByChannel,
                notes,
                lyrics,
            });
        }

        return {
            format,
            ticksPerQuarter,
            rawTracks,
            tempoEvents,
            timeSigEvents,
            keySigEvents,
        };
    }

    function spellMidiPitchForKey(midi, fifths = 0) {
        const clamped = Math.max(12, Math.min(108, Math.round(midi)));
        const pc = ((clamped % 12) + 12) % 12;
        const octave = Math.floor(clamped / 12) - 1;

        const sharpTable = [
            { step: 'C', alter: 0 },
            { step: 'C', alter: 1 },
            { step: 'D', alter: 0 },
            { step: 'D', alter: 1 },
            { step: 'E', alter: 0 },
            { step: 'F', alter: 0 },
            { step: 'F', alter: 1 },
            { step: 'G', alter: 0 },
            { step: 'G', alter: 1 },
            { step: 'A', alter: 0 },
            { step: 'A', alter: 1 },
            { step: 'B', alter: 0 },
        ];
        const flatTable = [
            { step: 'C', alter: 0 },
            { step: 'D', alter: -1 },
            { step: 'D', alter: 0 },
            { step: 'E', alter: -1 },
            { step: 'E', alter: 0 },
            { step: 'F', alter: 0 },
            { step: 'G', alter: -1 },
            { step: 'G', alter: 0 },
            { step: 'A', alter: -1 },
            { step: 'A', alter: 0 },
            { step: 'B', alter: -1 },
            { step: 'B', alter: 0 },
        ];

        const entry = fifths < 0 ? flatTable[pc] : sharpTable[pc];
        return {
            step: entry.step,
            alter: entry.alter,
            octave,
        };
    }

    function detectClefForMidiPart(partName, notes) {
        const lower = String(partName || '').toLowerCase();
        if (/\b(bass|basso|continuo|cello|violoncello|fagott|bassoon|contrabass|tuba|trombone|left\s*hand|lh)\b/i.test(lower)) {
            return { sign: 'F', line: 4, octaveChange: 0 };
        }
        if (/\b(tenor)\b/i.test(lower)) {
            return { sign: 'G', line: 2, octaveChange: -1 };
        }
        if (/\b(soprano|alto|flute|flauto|oboe|violin|violino|trumpet|tromba|clarinet|right\s*hand|rh)\b/i.test(lower)) {
            return { sign: 'G', line: 2, octaveChange: 0 };
        }

        if (notes && notes.length > 0) {
            const sortedMidis = notes.map((n) => n.midi).sort((a, b) => a - b);
            const median = sortedMidis[Math.floor(sortedMidis.length * 0.5)];
            if (median < 55) {
                return { sign: 'F', line: 4, octaveChange: 0 };
            }
        }
        return { sign: 'G', line: 2, octaveChange: 0 };
    }

    function convertMidiBufferToMusicXML(arrayBuffer, fallbackTitle = 'MIDI Score') {
        const parsed = parseStandardMidiFile(arrayBuffer);
        const tpq = parsed.ticksPerQuarter || 480;
        const XML_DIVISIONS = 24; // 24 divisions per quarter note (3 divisions = 32nd note)
        const GRID_STEP = 3;      // Quantize to 32nd-note grid so all durations decompose cleanly

        // Build logical parts from tracks (splitting multi-channel Format 0 tracks by channel)
        let candidateTracks = parsed.rawTracks.filter((t) => t.notes.length > 0);
        if (candidateTracks.length === 0) {
            throw new Error('No playable MIDI notes found in this file.');
        }

        // Filter out General MIDI percussion channel 9 unless every note in the file is on channel 9
        const hasNonDrumNotes = candidateTracks.some((t) => t.notes.some((n) => n.channel !== 9));
        const logicalParts = [];

        if (candidateTracks.length === 1) {
            const single = candidateTracks[0];
            const filteredNotes = hasNonDrumNotes ? single.notes.filter((n) => n.channel !== 9) : single.notes;
            const byChannel = new Map();
            for (const n of filteredNotes) {
                if (!byChannel.has(n.channel)) byChannel.set(n.channel, []);
                byChannel.get(n.channel).push(n);
            }
            if (byChannel.size > 1) {
                let idx = 1;
                for (const [ch, chNotes] of byChannel.entries()) {
                    const prog = single.programsByChannel.get(ch);
                    const gmName = (typeof prog === 'number' && MIDI_GM_PROGRAM_NAMES[prog])
                        ? MIDI_GM_PROGRAM_NAMES[prog]
                        : `Part ${idx}`;
                    logicalParts.push({
                        id: `P${idx}`,
                        name: gmName,
                        midiProgram: typeof prog === 'number' ? (prog + 1) : 1,
                        notes: chNotes,
                        lyrics: idx === 1 ? single.lyrics : [],
                    });
                    idx++;
                }
            } else {
                const ch = filteredNotes[0]?.channel ?? 0;
                const prog = single.programsByChannel.get(ch);
                const gmName = (typeof prog === 'number' && MIDI_GM_PROGRAM_NAMES[prog]) ? MIDI_GM_PROGRAM_NAMES[prog] : '';
                logicalParts.push({
                    id: 'P1',
                    name: single.name || gmName || 'Part 1',
                    midiProgram: typeof prog === 'number' ? (prog + 1) : 1,
                    notes: filteredNotes,
                    lyrics: single.lyrics,
                });
            }
        } else {
            let idx = 1;
            for (const tr of candidateTracks) {
                const filteredNotes = hasNonDrumNotes ? tr.notes.filter((n) => n.channel !== 9) : tr.notes;
                if (filteredNotes.length === 0) continue;
                const ch = filteredNotes[0].channel;
                const prog = tr.programsByChannel.get(ch);
                const gmName = (typeof prog === 'number' && MIDI_GM_PROGRAM_NAMES[prog]) ? MIDI_GM_PROGRAM_NAMES[prog] : '';
                logicalParts.push({
                    id: `P${idx}`,
                    name: tr.name || gmName || `Part ${idx}`,
                    midiProgram: typeof prog === 'number' ? (prog + 1) : 1,
                    notes: filteredNotes,
                    lyrics: tr.lyrics,
                });
                idx++;
            }
        }

        if (logicalParts.length === 0) {
            throw new Error('No playable pitched tracks found in MIDI file.');
        }

        // Determine initial & mid-score tempo, time signature, and key signature
        const initialTempo = parsed.tempoEvents.length > 0 ? parsed.tempoEvents[0].bpm : 120;
        const initialTimeSig = parsed.timeSigEvents.length > 0
            ? parsed.timeSigEvents[0]
            : { num: 4, den: 4 };
        const initialKeySig = parsed.keySigEvents.length > 0
            ? parsed.keySigEvents[0]
            : { fifths: 0, mode: 'major' };

        const measureDivisions = Math.max(
            GRID_STEP,
            Math.round((initialTimeSig.num * (4 / initialTimeSig.den)) * XML_DIVISIONS / GRID_STEP) * GRID_STEP
        );

        const tickToQuantizedDiv = (tick) => {
            const rawDiv = (tick / tpq) * XML_DIVISIONS;
            return Math.max(0, Math.round(rawDiv / GRID_STEP) * GRID_STEP);
        };

        // Quantize notes & group simultaneous notes into chords per part
        let maxScoreDiv = measureDivisions;
        for (const part of logicalParts) {
            const lyricMap = new Map();
            if (Array.isArray(part.lyrics)) {
                for (const lyr of part.lyrics) {
                    const qDiv = tickToQuantizedDiv(lyr.tick);
                    if (!lyricMap.has(qDiv)) {
                        lyricMap.set(qDiv, lyr.text);
                    }
                }
            }

            const qNotes = [];
            for (const n of part.notes) {
                const qStart = tickToQuantizedDiv(n.startTick);
                const qEnd = Math.max(qStart + GRID_STEP, tickToQuantizedDiv(n.endTick));
                qNotes.push({
                    qStart,
                    qEnd,
                    midi: n.midi,
                });
                if (qEnd > maxScoreDiv) maxScoreDiv = qEnd;
            }

            qNotes.sort((a, b) => (a.qStart - b.qStart) || (a.midi - b.midi));

            // Group simultaneous note onsets into clean non-overlapping chord events
            const chordEvents = [];
            for (const qn of qNotes) {
                const last = chordEvents[chordEvents.length - 1];
                if (last && last.qStart === qn.qStart) {
                    if (!last.midis.includes(qn.midi) && last.midis.length < 4) {
                        last.midis.push(qn.midi);
                        last.qEnd = Math.max(last.qEnd, qn.qEnd);
                    }
                } else {
                    if (last && last.qEnd > qn.qStart) {
                        last.qEnd = qn.qStart;
                    }
                    chordEvents.push({
                        qStart: qn.qStart,
                        qEnd: qn.qEnd,
                        midis: [qn.midi],
                        lyric: lyricMap.get(qn.qStart) || null,
                    });
                }
            }

            part.chordEvents = chordEvents.filter((ev) => ev.qEnd > ev.qStart);
            part.clef = detectClefForMidiPart(part.name, part.notes);
        }

        const totalMeasures = Math.max(1, Math.min(600, Math.ceil(maxScoreDiv / measureDivisions)));

        // Map tempo changes to measure numbers
        const tempoByMeasure = new Map();
        tempoByMeasure.set(0, initialTempo);
        for (const te of parsed.tempoEvents) {
            const mIdx = Math.floor(tickToQuantizedDiv(te.tick) / measureDivisions);
            if (mIdx >= 0 && mIdx < totalMeasures) {
                tempoByMeasure.set(mIdx, te.bpm);
            }
        }

        const VALID_CHUNKS = [
            { div: 96, type: 'whole', dot: false },
            { div: 72, type: 'half', dot: true },
            { div: 48, type: 'half', dot: false },
            { div: 36, type: 'quarter', dot: true },
            { div: 24, type: 'quarter', dot: false },
            { div: 18, type: 'eighth', dot: true },
            { div: 12, type: 'eighth', dot: false },
            { div: 9, type: '16th', dot: true },
            { div: 6, type: '16th', dot: false },
            { div: 3, type: '32nd', dot: false },
        ];

        const decomposeDuration = (durDiv) => {
            const chunks = [];
            let rem = Math.max(0, Math.round(durDiv / GRID_STEP) * GRID_STEP);
            while (rem > 0) {
                let matched = VALID_CHUNKS[VALID_CHUNKS.length - 1];
                for (const cand of VALID_CHUNKS) {
                    if (cand.div <= rem) {
                        matched = cand;
                        break;
                    }
                }
                chunks.push(matched);
                rem -= matched.div;
            }
            return chunks;
        };

        const emitRestXml = (durDiv, isFullMeasure = false) => {
            if (isFullMeasure) {
                return `<note><rest measure="yes"/><duration>${durDiv}</duration><voice>1</voice></note>`;
            }
            const chunks = decomposeDuration(durDiv);
            let out = '';
            for (const c of chunks) {
                out += `<note><rest/><duration>${c.div}</duration><voice>1</voice><type>${c.type}</type>${c.dot ? '<dot/>' : ''}</note>`;
            }
            return out;
        };

        const emitChordSpanXml = (midis, durDiv, tieStopFromPrev, tieStartToNext, lyricText, fifths) => {
            const chunks = decomposeDuration(durDiv);
            let out = '';
            for (let cIdx = 0; cIdx < chunks.length; cIdx++) {
                const chunk = chunks[cIdx];
                const hasTieStop = (cIdx === 0 && tieStopFromPrev) || cIdx > 0;
                const hasTieStart = (cIdx === chunks.length - 1 && tieStartToNext) || cIdx < chunks.length - 1;

                for (let mIdx = 0; mIdx < midis.length; mIdx++) {
                    const pitch = spellMidiPitchForKey(midis[mIdx], fifths);
                    const isChordNote = mIdx > 0;
                    out += '<note>';
                    if (isChordNote) out += '<chord/>';
                    out += `<pitch><step>${pitch.step}</step>${pitch.alter !== 0 ? `<alter>${pitch.alter}</alter>` : ''}<octave>${pitch.octave}</octave></pitch>`;
                    out += `<duration>${chunk.div}</duration>`;
                    if (hasTieStop) out += '<tie type="stop"/>';
                    if (hasTieStart) out += '<tie type="start"/>';
                    out += '<voice>1</voice>';
                    out += `<type>${chunk.type}</type>`;
                    if (chunk.dot) out += '<dot/>';
                    if (hasTieStop || hasTieStart) {
                        out += '<notations>';
                        if (hasTieStop) out += '<tied type="stop"/>';
                        if (hasTieStart) out += '<tied type="start"/>';
                        out += '</notations>';
                    }
                    if (cIdx === 0 && mIdx === 0 && lyricText) {
                        out += `<lyric number="1"><syllabic>single</syllabic><text>${escapeXmlText(lyricText)}</text></lyric>`;
                    }
                    out += '</note>';
                }
            }
            return out;
        };

        let xml = `<?xml version="1.0" encoding="UTF-8"?>\n`;
        xml += `<!DOCTYPE score-partwise PUBLIC "-//Recordare//DTD MusicXML 3.1 Partwise//EN" "http://www.musicxml.org/dtds/partwise.dtd">\n`;
        xml += `<score-partwise version="3.1">\n`;
        xml += `  <work><work-title>${escapeXmlText(fallbackTitle)}</work-title></work>\n`;
        xml += `  <part-list>\n`;

        for (const part of logicalParts) {
            const safeName = escapeXmlText(part.name);
            xml += `    <score-part id="${part.id}">\n`;
            xml += `      <part-name>${safeName}</part-name>\n`;
            xml += `      <score-instrument id="${part.id}-I1"><instrument-name>${safeName}</instrument-name></score-instrument>\n`;
            xml += `      <midi-instrument id="${part.id}-I1"><midi-program>${part.midiProgram}</midi-program></midi-instrument>\n`;
            xml += `    </score-part>\n`;
        }
        xml += `  </part-list>\n`;

        for (let pIdx = 0; pIdx < logicalParts.length; pIdx++) {
            const part = logicalParts[pIdx];
            xml += `  <part id="${part.id}">\n`;

            let evIdx = 0;
            const events = part.chordEvents;

            for (let mIdx = 0; mIdx < totalMeasures; mIdx++) {
                const mStart = mIdx * measureDivisions;
                const mEnd = mStart + measureDivisions;
                xml += `    <measure number="${mIdx + 1}">\n`;

                if (mIdx === 0) {
                    xml += `      <attributes>\n`;
                    xml += `        <divisions>${XML_DIVISIONS}</divisions>\n`;
                    xml += `        <key><fifths>${initialKeySig.fifths}</fifths><mode>${initialKeySig.mode}</mode></key>\n`;
                    xml += `        <time><beats>${initialTimeSig.num}</beats><beat-type>${initialTimeSig.den}</beat-type></time>\n`;
                    xml += `        <clef><sign>${part.clef.sign}</sign><line>${part.clef.line}</line>${part.clef.octaveChange ? `<clef-octave-change>${part.clef.octaveChange}</clef-octave-change>` : ''}</clef>\n`;
                    xml += `      </attributes>\n`;
                }

                if (pIdx === 0 && tempoByMeasure.has(mIdx)) {
                    const bpm = tempoByMeasure.get(mIdx);
                    xml += `      <direction placement="above"><direction-type><metronome><beat-unit>quarter</beat-unit><per-minute>${bpm}</per-minute></metronome></direction-type><sound tempo="${bpm}"/></direction>\n`;
                }

                // Advance evIdx to the first event overlapping [mStart, mEnd)
                while (evIdx < events.length && events[evIdx].qEnd <= mStart) {
                    evIdx++;
                }

                let cursor = mStart;
                let k = evIdx;
                let hasAnyNotesInMeasure = false;
                let measureNotesXml = '';

                while (k < events.length && events[k].qStart < mEnd) {
                    const ev = events[k];
                    const segStart = Math.max(mStart, ev.qStart);
                    const segEnd = Math.min(mEnd, ev.qEnd);

                    if (segStart > cursor) {
                        measureNotesXml += emitRestXml(segStart - cursor, false);
                        cursor = segStart;
                    }

                    if (segEnd > segStart) {
                        hasAnyNotesInMeasure = true;
                        const tieStopFromPrev = ev.qStart < mStart;
                        const tieStartToNext = ev.qEnd > mEnd;
                        const lyricText = (!tieStopFromPrev && ev.lyric) ? ev.lyric : null;
                        measureNotesXml += emitChordSpanXml(
                            ev.midis,
                            segEnd - segStart,
                            tieStopFromPrev,
                            tieStartToNext,
                            lyricText,
                            initialKeySig.fifths
                        );
                        cursor = segEnd;
                    }

                    if (ev.qEnd <= mEnd) {
                        k++;
                    } else {
                        break;
                    }
                }

                if (!hasAnyNotesInMeasure) {
                    xml += `      ${emitRestXml(measureDivisions, true)}\n`;
                } else {
                    if (cursor < mEnd) {
                        measureNotesXml += emitRestXml(mEnd - cursor, false);
                    }
                    xml += `      ${measureNotesXml}\n`;
                }

                xml += `    </measure>\n`;
            }

            xml += `  </part>\n`;
        }

        xml += `</score-partwise>\n`;
        return xml;
    }

    function loadScoreFromFile(file) {
        if (!file) return;
        const nameLower = file.name.toLowerCase();
        const isMxl = nameLower.endsWith('.mxl');
        const isXml = nameLower.endsWith('.xml') || nameLower.endsWith('.musicxml');
        const isMidi = nameLower.endsWith('.mid') || nameLower.endsWith('.midi');

        if (!isMxl && !isXml && !isMidi) {
            toast('Unsupported file type. Please choose .xml, .musicxml, .mxl, or .mid/.midi', 'error');
            return;
        }

            const cleanTitle = stripScoreExtension(file.name);
        const reader = new FileReader();

        reader.onload = (e) => {
            if (isMidi) {
                try {
                    const generatedXml = convertMidiBufferToMusicXML(e.target.result, cleanTitle);
                    loadMusicXMLContent(generatedXml, cleanTitle, cleanTitle);
                } catch (err) {
                    console.error('[PYP] Failed to convert MIDI file:', err);
                    toast(`Could not load MIDI file: ${err.message || 'Invalid MIDI format'}`, 'error');
                }
                return;
            }
            loadMusicXMLContent(e.target.result, cleanTitle, cleanTitle);
        };
        reader.onerror = () => {
            toast('Error reading file from disk.', 'error');
        };

        if (isMidi) {
            reader.readAsArrayBuffer(file);
        } else if (isMxl) {
            // IMPORTANT: Compressed .mxl files are binary ZIP archives and must NOT be read as UTF-8 text!
            reader.readAsBinaryString(file);
        } else {
            reader.readAsText(file);
        }
    }

    // ===========================================
    // USER UPLOADED FOLDER PLAYLIST (INDEXEDDB)
    // ===========================================

    const USER_PLAYLIST_DB_NAME = 'pyp_user_playlists_v1';
    const USER_PLAYLIST_STORE = 'scores';
    const USER_PLAYLIST_PREFIX = 'user::';

    function isSupportedScoreFileName(name) {
        if (!name) return false;
        const base = String(name).replace(/^.*[\\/]/, '');
        if (!base || base.startsWith('.') || base.startsWith('._')) return false;
        return /\.(xml|musicxml|mxl|mid|midi)$/i.test(base);
    }

    function sortUserPlaylistEntries(entries) {
        return entries.sort((a, b) => {
            const folderCmp = String(a.folderName || '').localeCompare(String(b.folderName || ''), undefined, {
                numeric: true,
                sensitivity: 'base',
            });
            if (folderCmp !== 0) return folderCmp;
            return String(a.relPath || a.fileName || '').localeCompare(String(b.relPath || b.fileName || ''), undefined, {
                numeric: true,
                sensitivity: 'base',
            });
        });
    }

    function openUserPlaylistDB() {
        return new Promise((resolve) => {
            if (typeof window === 'undefined' || !window.indexedDB) {
                resolve(null);
                return;
            }
            let settled = false;
            const finish = (val) => {
                if (settled) return;
                settled = true;
                window.clearTimeout(timer);
                resolve(val);
            };
            const timer = window.setTimeout(() => finish(null), 3000);
            try {
                const req = window.indexedDB.open(USER_PLAYLIST_DB_NAME, 1);
                req.onupgradeneeded = (e) => {
                    const db = e.target.result;
                    if (!db.objectStoreNames.contains(USER_PLAYLIST_STORE)) {
                        db.createObjectStore(USER_PLAYLIST_STORE, { keyPath: 'id' });
                    }
                };
                req.onsuccess = () => finish(req.result);
                req.onerror = () => {
                    console.warn('[PYP] Could not open IndexedDB for user playlist:', req.error);
                    finish(null);
                };
                req.onblocked = () => finish(null);
            } catch (err) {
                console.warn('[PYP] IndexedDB unavailable:', err);
                finish(null);
            }
        });
    }

    async function loadUserPlaylistFromDB() {
        const db = await openUserPlaylistDB();
        if (!db) return;
        return new Promise((resolve) => {
            try {
                const tx = db.transaction(USER_PLAYLIST_STORE, 'readonly');
                const store = tx.objectStore(USER_PLAYLIST_STORE);
                const req = store.getAll();
                req.onsuccess = () => {
                    const items = Array.isArray(req.result) ? req.result : [];
                    state.userPlaylistEntries = sortUserPlaylistEntries(items);
                    renderScoresFolderUI();
                    db.close();
                    resolve();
                };
                req.onerror = () => {
                    db.close();
                    resolve();
                };
            } catch (err) {
                console.warn('[PYP] Failed to read user playlist from IndexedDB:', err);
                try { db.close(); } catch (_) { /* ignore */ }
                resolve();
            }
        });
    }

    async function saveUserPlaylistEntriesToDB(entries) {
        const db = await openUserPlaylistDB();
        if (!db) return false;
        return new Promise((resolve) => {
            let settled = false;
            const finish = (ok) => {
                if (settled) return;
                settled = true;
                window.clearTimeout(timer);
                try { db.close(); } catch (_) { /* ignore */ }
                resolve(ok);
            };
            const timer = window.setTimeout(() => finish(false), 4000);
            try {
                const tx = db.transaction(USER_PLAYLIST_STORE, 'readwrite');
                const store = tx.objectStore(USER_PLAYLIST_STORE);
                for (const entry of entries) {
                    store.put(entry);
                }
                tx.oncomplete = () => finish(true);
                tx.onerror = () => {
                    console.warn('[PYP] IndexedDB save error:', tx.error);
                    finish(false);
                };
                tx.onabort = () => finish(false);
            } catch (err) {
                console.warn('[PYP] Failed to save user playlist to IndexedDB:', err);
                finish(false);
            }
        });
    }

    async function deleteUserPlaylistEntry(entryId) {
        const target = state.userPlaylistEntries.find((e) => e.id === entryId);
        state.userPlaylistEntries = state.userPlaylistEntries.filter((e) => e.id !== entryId);

        if (dom.scoresFolderSelect && dom.scoresFolderSelect.value === `${USER_PLAYLIST_PREFIX}${entryId}`) {
            dom.scoresFolderSelect.value = '';
        }

        const db = await openUserPlaylistDB();
        if (db) {
            await new Promise((resolve) => {
                try {
                    const tx = db.transaction(USER_PLAYLIST_STORE, 'readwrite');
                    tx.objectStore(USER_PLAYLIST_STORE).delete(entryId);
                    tx.oncomplete = () => { db.close(); resolve(); };
                    tx.onerror = () => { db.close(); resolve(); };
                } catch (_) {
                    try { db.close(); } catch (_e) { /* ignore */ }
                    resolve();
                }
            });
        }

        renderScoresFolderUI();
        if (target) {
            toast(`Removed "${target.label}" from your playlist`, 'info', 2200);
        }
    }

    async function deleteUserPlaylistFolder(folderName) {
        const toRemove = state.userPlaylistEntries.filter((e) => e.folderName === folderName);
        if (toRemove.length === 0) return;

        const removedIds = new Set(toRemove.map((e) => e.id));
        state.userPlaylistEntries = state.userPlaylistEntries.filter((e) => e.folderName !== folderName);

        if (dom.scoresFolderSelect && dom.scoresFolderSelect.value.startsWith(USER_PLAYLIST_PREFIX)) {
            const activeId = dom.scoresFolderSelect.value.slice(USER_PLAYLIST_PREFIX.length);
            if (removedIds.has(activeId)) {
                dom.scoresFolderSelect.value = '';
            }
        }

        const db = await openUserPlaylistDB();
        if (db) {
            await new Promise((resolve) => {
                try {
                    const tx = db.transaction(USER_PLAYLIST_STORE, 'readwrite');
                    const store = tx.objectStore(USER_PLAYLIST_STORE);
                    for (const id of removedIds) {
                        store.delete(id);
                    }
                    tx.oncomplete = () => { db.close(); resolve(); };
                    tx.onerror = () => { db.close(); resolve(); };
                } catch (_) {
                    try { db.close(); } catch (_e) { /* ignore */ }
                    resolve();
                }
            });
        }

        renderScoresFolderUI();
        toast(`Removed folder "${folderName}" (${toRemove.length} ${toRemove.length === 1 ? 'score' : 'scores'})`, 'info', 2500);
    }

    function readFileAsArrayBuffer(file) {
        if (file && typeof file.arrayBuffer === 'function') {
            return file.arrayBuffer();
        }
        return new Promise((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = (e) => resolve(e.target.result);
            reader.onerror = () => reject(new Error('Could not read file'));
            reader.readAsArrayBuffer(file);
        });
    }

    function arrayBufferToBinaryString(buffer) {
        const bytes = new Uint8Array(buffer);
        const chunkSize = 0x8000;
        const chunks = [];
        for (let i = 0; i < bytes.length; i += chunkSize) {
            chunks.push(String.fromCharCode.apply(null, bytes.subarray(i, i + chunkSize)));
        }
        return chunks.join('');
    }

    async function loadScoreFromUserPlaylist(entryId) {
        if (!entryId) return;
        const entry = state.userPlaylistEntries.find((e) => e.id === entryId);
        if (!entry || !entry.buffer) {
            toast('Could not find that score in your local playlist.', 'error');
            return;
        }

        const format = (entry.format || entry.fileName.split('.').pop() || 'xml').toLowerCase();
        const isMxl = format === 'mxl' || entry.fileName.toLowerCase().endsWith('.mxl');
        const isMidi = format === 'mid' || format === 'midi' || /\.(mid|midi)$/i.test(entry.fileName);
        const rawBaseName = stripScoreExtension(entry.fileName) || entry.label;

        try {
            if (isMidi) {
                const generatedXml = convertMidiBufferToMusicXML(entry.buffer, entry.label);
                await loadMusicXMLContent(generatedXml, entry.label, rawBaseName);
            } else if (isMxl) {
                const binaryStr = arrayBufferToBinaryString(entry.buffer);
                await loadMusicXMLContent(binaryStr, entry.label, rawBaseName);
            } else {
                const xmlText = new TextDecoder('utf-8').decode(entry.buffer);
                await loadMusicXMLContent(xmlText, entry.label, rawBaseName);
            }
            if (dom.scoresFolderSelect) {
                dom.scoresFolderSelect.value = `${USER_PLAYLIST_PREFIX}${entry.id}`;
            }
        } catch (err) {
            console.error('[PYP] Failed to load score from local playlist:', err);
            toast(`Could not load "${entry.label}"`, 'error');
        }
    }

    function showFolderImportProgress({ title = 'Importing Folder…', stats = 'Preparing files…', fileName = '', percent = null } = {}) {
        const modal = document.getElementById('folderImportProgressModal');
        const titleEl = document.getElementById('folderImportProgressTitle');
        const percentEl = document.getElementById('folderImportProgressPercent');
        const trackEl = document.getElementById('folderImportProgressTrack');
        const fillEl = document.getElementById('folderImportProgressFill');
        const statsEl = document.getElementById('folderImportProgressStats');
        const fileEl = document.getElementById('folderImportProgressFile');

        if (titleEl) titleEl.textContent = title;
        if (statsEl) statsEl.textContent = stats;
        if (fileEl) fileEl.textContent = fileName;

        if (percent === null || Number.isNaN(percent)) {
            if (percentEl) percentEl.textContent = '';
            if (fillEl) {
                fillEl.classList.add('indeterminate');
                fillEl.style.width = '';
            }
            if (trackEl) trackEl.removeAttribute('aria-valuenow');
        } else {
            const clamped = Math.max(0, Math.min(100, Math.round(percent)));
            if (percentEl) percentEl.textContent = `${clamped}%`;
            if (fillEl) {
                fillEl.classList.remove('indeterminate');
                fillEl.style.width = `${clamped}%`;
            }
            if (trackEl) trackEl.setAttribute('aria-valuenow', String(clamped));
        }

        if (modal) modal.hidden = false;
    }

    function hideFolderImportProgress() {
        const modal = document.getElementById('folderImportProgressModal');
        if (modal) modal.hidden = true;
    }

    function setFolderUploadButtonsDisabled(disabled) {
        if (dom.loadFolderButton) dom.loadFolderButton.disabled = disabled;
        const welcomeFolderBtn = document.getElementById('welcomeFolderBtn');
        if (welcomeFolderBtn) welcomeFolderBtn.disabled = disabled;
        syncBatchMp3ButtonState();
    }

    function yieldToUiFrame() {
        return new Promise((resolve) => {
            let settled = false;
            const finish = () => {
                if (settled) return;
                settled = true;
                resolve();
            };
            const fallbackTimer = window.setTimeout(finish, 50);
            if (typeof window.requestAnimationFrame === 'function') {
                window.requestAnimationFrame(() => {
                    window.clearTimeout(fallbackTimer);
                    finish();
                });
            }
        });
    }

    async function importUserScoreFiles(rawItems, options = {}) {
        if (state.isImportingFolder && !options.fromDropScan) {
            toast('A folder import is already in progress.', 'info', 2200);
            return;
        }

        const items = Array.isArray(rawItems) ? rawItems : [];
        const totalScanned = items.length;
        const normalizedItems = items
            .map((item) => {
                const file = item && item.file ? item.file : item;
                if (!file || !file.name) return null;
                const relPath = String(
                    (item && item.relPath) || file.webkitRelativePath || file.name
                ).replace(/\\/g, '/').replace(/^\/+/, '');
                const explicitFolder = item && item.folderName ? String(item.folderName) : '';
                return { file, relPath, explicitFolder };
            })
            .filter((item) => item && isSupportedScoreFileName(item.file.name));

        if (normalizedItems.length === 0) {
            state.isImportingFolder = false;
            state.folderImportCancelled = false;
            setFolderUploadButtonsDisabled(false);
            hideFolderImportProgress();
            toast('No MusicXML (.xml, .musicxml, .mxl) or MIDI files found in that folder.', 'info', 3400);
            return;
        }

        state.isImportingFolder = true;
        state.folderImportCancelled = false;
        setFolderUploadButtonsDisabled(true);

        const totalScores = normalizedItems.length;
        const skippedNonScoreCount = Math.max(0, totalScanned - totalScores);
        const skippedSuffix = skippedNonScoreCount > 0 ? ` (${skippedNonScoreCount} non-score skipped)` : '';

        showFolderImportProgress({
            title: 'Importing Scores…',
            stats: `Reading 0 / ${totalScores} ${totalScores === 1 ? 'score' : 'scores'}${skippedSuffix}`,
            fileName: normalizedItems[0].file.name,
            percent: 0,
        });
        await yieldToUiFrame();

        const newEntries = [];
        const touchedFolders = new Set();
        let lastUiYield = performance.now();

        try {
            for (let i = 0; i < totalScores; i++) {
                if (state.folderImportCancelled) {
                    toast('Folder import cancelled.', 'info', 2500);
                    return;
                }

                const item = normalizedItems[i];
                // Reserve 0–90% for reading files, 90–100% for IndexedDB persistence
                const readPct = Math.round(((i + 1) / totalScores) * 90);
                const now = performance.now();
                if (now - lastUiYield >= 32 || i === 0 || i === totalScores - 1) {
                    showFolderImportProgress({
                        title: 'Importing Scores…',
                        stats: `Reading ${i + 1} / ${totalScores} ${totalScores === 1 ? 'score' : 'scores'}${skippedSuffix}`,
                        fileName: item.file.name,
                        percent: readPct,
                    });
                    await yieldToUiFrame();
                    lastUiYield = performance.now();
                    if (state.folderImportCancelled) {
                        toast('Folder import cancelled.', 'info', 2500);
                        return;
                    }
                }

                try {
                    const buffer = await readFileAsArrayBuffer(item.file);
                    const pathParts = item.relPath.split('/').filter(Boolean);
                    let folderName = item.explicitFolder;
                    if (!folderName) {
                        if (pathParts.length > 1) {
                            folderName = pathParts.slice(0, -1).join(' / ');
                        } else {
                            folderName = 'Uploaded Scores';
                        }
                    } else if (pathParts.length > 2) {
                        folderName = pathParts.slice(0, -1).join(' / ');
                    }

                    const id = `${folderName}/${item.file.name}`;
                    const format = (item.file.name.split('.').pop() || 'xml').toLowerCase();
                    const entry = {
                        id,
                        folderName,
                        relPath: item.relPath,
                        fileName: item.file.name,
                        label: formatScoreFileLabel(item.file.name),
                        format,
                        buffer,
                        addedAt: Date.now(),
                    };
                    newEntries.push(entry);
                    touchedFolders.add(folderName);
                } catch (err) {
                    console.warn('[PYP] Skipping unreadable file:', item.file.name, err);
                }
            }

            if (state.folderImportCancelled) {
                toast('Folder import cancelled.', 'info', 2500);
                return;
            }

            if (newEntries.length === 0) {
                toast('Could not read any score files from that folder.', 'error');
                return;
            }

            showFolderImportProgress({
                title: 'Saving Playlist…',
                stats: `Saving ${newEntries.length} ${newEntries.length === 1 ? 'score' : 'scores'} to browser storage…`,
                fileName: '',
                percent: 95,
            });
            await yieldToUiFrame();

            // Merge into state (replacing any existing entry with the same folder + filename)
            const byId = new Map(state.userPlaylistEntries.map((e) => [e.id, e]));
            for (const entry of newEntries) {
                byId.set(entry.id, entry);
            }
            state.userPlaylistEntries = sortUserPlaylistEntries(Array.from(byId.values()));

            const savedToDb = await saveUserPlaylistEntriesToDB(newEntries);
            showFolderImportProgress({
                title: 'Import Complete',
                stats: `Ready — ${newEntries.length} ${newEntries.length === 1 ? 'score' : 'scores'} added`,
                fileName: '',
                percent: 100,
            });
            renderScoresFolderUI();

            // Scroll the Welcome Screen catalog to the top so the newly uploaded playlist is immediately visible
            const welcomeList = document.getElementById('welcomeScoresFolderList');
            if (welcomeList) {
                welcomeList.scrollTop = 0;
            }

            const folderLabel = touchedFolders.size === 1
                ? Array.from(touchedFolders)[0]
                : `${touchedFolders.size} folders`;
            const plural = newEntries.length === 1 ? 'score' : 'scores';
            const persistNote = savedToDb ? '' : ' (session only — browser storage blocked)';
            toast(`Added ${newEntries.length} ${plural} from "${folderLabel}" to your playlist${persistNote}`, 'success', 3400);

            if (options.autoLoadFirst && newEntries.length > 0) {
                await loadScoreFromUserPlaylist(newEntries[0].id);
            }
        } finally {
            state.isImportingFolder = false;
            state.folderImportCancelled = false;
            setFolderUploadButtonsDisabled(false);
            hideFolderImportProgress();
        }
    }

    // ===========================================
    // 'SCORES' FOLDER & SUBFOLDER CATALOG & LOADER
    // ===========================================

    const DEFAULT_SCORES_FOLDER_FILES = [];

    const KNOWN_SCORE_SUBFOLDERS = [];

    function extractFolderFromRelPath(relPath) {
        const normalized = String(relPath || '').replace(/\\/g, '/').replace(/^Scores\//i, '');
        const lastSlash = normalized.lastIndexOf('/');
        return lastSlash > 0 ? normalized.slice(0, lastSlash) : '';
    }

    function encodeScoreRelativePath(relPath) {
        const normalized = String(relPath || '').replace(/\\/g, '/').replace(/^Scores\//i, '');
        return normalized
            .split('/')
            .filter(Boolean)
            .map((seg) => encodeURIComponent(seg))
            .join('/');
    }

    function formatScoreFileLabel(fileName) {
        const base = String(fileName || '')
            .replace(/^.*[\\/]/, '')
            .replace(/\.(mxl|musicxml|xml|midi|mid)$/i, '')
            .trim();
        const words = (base.includes(' ') ? base.split(/[\s_]+/) : base.split(/[_\s-]+/)).filter(Boolean);
        return words
            .map((w) => {
                if (w === '-' || w === '–' || w === '—') return w;
                if (/^(bwv|zwv|hwv|rv|kv|twv|swv)\d+[a-z]?$/i.test(w)) return w.toUpperCase();
                if (/^\d+\.?$/.test(w)) return w;
                return w.charAt(0).toUpperCase() + w.slice(1);
            })
            .join(' ');
    }

    function getScoresFolderEntries() {
        const entriesByFile = new Map();

        const registerEntry = (rawFileName, item = {}) => {
            const relFileName = String(rawFileName || '').replace(/\\/g, '/').replace(/^Scores\//i, '');
            if (!relFileName) return;
            const folder = item.folder !== undefined ? item.folder : extractFolderFromRelPath(relFileName);
            const existing = entriesByFile.get(relFileName);
            entriesByFile.set(relFileName, {
                fileName: relFileName,
                folder,
                path: item.path || `Scores/${relFileName}`,
                format: (item.format || relFileName.split('.').pop() || 'mxl').toLowerCase(),
                base64: item.base64 || existing?.base64 || null,
                label: item.label || existing?.label || formatScoreFileLabel(relFileName),
            });
        };

        // Build lookup of pre-bundled manifest entries
        const manifestByFile = new Map();
        if (Array.isArray(window.PYP_SCORES_MANIFEST)) {
            for (const item of window.PYP_SCORES_MANIFEST) {
                if (!item || !item.fileName) continue;
                const norm = String(item.fileName).replace(/\\/g, '/').replace(/^Scores\//i, '');
                manifestByFile.set(norm, item);
            }
        } else if (window.PYP_SCORES_MANIFEST && typeof window.PYP_SCORES_MANIFEST === 'object') {
            for (const [fn, val] of Object.entries(window.PYP_SCORES_MANIFEST)) {
                if (!fn) continue;
                const norm = String(fn).replace(/\\/g, '/').replace(/^Scores\//i, '');
                if (typeof val === 'string') {
                    manifestByFile.set(norm, { fileName: norm, base64: val });
                } else if (val && typeof val === 'object') {
                    manifestByFile.set(norm, val);
                }
            }
        }

        // 1. If live HTTP directory scan succeeded, use the live disk filenames as authoritative
        //    (so renamed/deleted files update immediately on refresh even before running update-scores.bat)
        const hasDiscoveredEntries = Array.isArray(state.discoveredScoresFolderFiles) && state.discoveredScoresFolderFiles.length > 0;
        if (hasDiscoveredEntries) {
            for (const fn of state.discoveredScoresFolderFiles) {
                const norm = String(fn).replace(/\\/g, '/').replace(/^Scores\//i, '');
                const manifestItem = manifestByFile.get(norm) || {};
                registerEntry(norm, manifestItem);
            }
            return Array.from(entriesByFile.values());
        }

        // 2. Otherwise use pre-bundled manifest entries (works on file:// and static hosts).
        //    An explicit empty array in scores-manifest.js means the Scores folder was intentionally cleared.
        if (Array.isArray(window.PYP_SCORES_MANIFEST) || manifestByFile.size > 0) {
            for (const [norm, item] of manifestByFile.entries()) {
                registerEntry(norm, item);
            }
            return Array.from(entriesByFile.values());
        }

        // 3. Fallback known files ONLY when neither scores-manifest.js nor HTTP directory discovery is available
        for (const fn of DEFAULT_SCORES_FOLDER_FILES) {
            registerEntry(fn);
        }

        return Array.from(entriesByFile.values());
    }

    async function scanHttpDirectoryForScores(dirPrefix = '') {
        const cleanPrefix = String(dirPrefix || '').replace(/^\/+|\/+$/g, '');
        const urlPath = cleanPrefix
            ? `Scores/${encodeScoreRelativePath(cleanPrefix)}/`
            : 'Scores/';
        const resp = await fetch(urlPath);
        if (!resp.ok) return { files: [], subfolders: [] };

        const html = await resp.text();
        const doc = new DOMParser().parseFromString(html, 'text/html');
        const links = doc.querySelectorAll('a[href]');
        const files = [];
        const subfolders = [];

        links.forEach((a) => {
            const rawHref = a.getAttribute('href') || '';
            const stripped = rawHref.split('?')[0].split('#')[0];
            if (!stripped || stripped === '../' || stripped === './' || stripped === '/') return;

            const decoded = decodeURIComponent(stripped).replace(/\\/g, '/');
            const isDir = decoded.endsWith('/');
            const trimmed = decoded.replace(/\/+$/, '');
            const baseName = trimmed.replace(/^.*\//, '');
            if (!baseName || baseName.startsWith('.')) return;

            if (isDir && !cleanPrefix) {
                subfolders.push(baseName);
            } else if (/\.(mxl|musicxml|xml|midi|mid)$/i.test(baseName)) {
                files.push(cleanPrefix ? `${cleanPrefix}/${baseName}` : baseName);
            }
        });

        return { files, subfolders };
    }

    async function discoverScoresFolderOverHttp() {
        if (window.location.protocol === 'file:') return;
        try {
            const rootResult = await scanHttpDirectoryForScores('');
            const allFiles = [...rootResult.files];
            const foldersToScan = new Set([
                ...KNOWN_SCORE_SUBFOLDERS,
                ...rootResult.subfolders,
            ]);

            for (const sub of foldersToScan) {
                try {
                    const subResult = await scanHttpDirectoryForScores(sub);
                    for (const f of subResult.files) {
                        if (!allFiles.includes(f)) {
                            allFiles.push(f);
                        }
                    }
                } catch (_) { /* ignore subfolder without listing */ }
            }

            if (allFiles.length > 0) {
                state.discoveredScoresFolderFiles = allFiles;
                renderScoresFolderUI();
            }
        } catch (_) {
            // Static servers without directory listing use manifest + default catalog
        }
    }

    async function loadScoreFromScoresFolder(fileName) {
        if (!fileName) return;
        const normalizedFile = String(fileName).replace(/\\/g, '/').replace(/^Scores\//i, '');
        const entries = getScoresFolderEntries();
        const entry = entries.find((e) => e.fileName === normalizedFile) || {
            fileName: normalizedFile,
            folder: extractFolderFromRelPath(normalizedFile),
            path: `Scores/${normalizedFile}`,
            format: (normalizedFile.split('.').pop() || 'mxl').toLowerCase(),
            base64: null,
            label: formatScoreFileLabel(normalizedFile),
        };

        const isMxl = entry.format === 'mxl' || entry.fileName.toLowerCase().endsWith('.mxl');
        const isMidi = entry.format === 'mid' || entry.format === 'midi' || /\.(mid|midi)$/i.test(entry.fileName);
        const rawBaseName = stripScoreExtension(entry.fileName) || entry.label;

        // 1. If pre-bundled base64 data is available in manifest, decode directly in memory (works on file:// & http://)
        if (entry.base64) {
            try {
                if (isMidi) {
                    const bytes = Uint8Array.from(window.atob(entry.base64), (c) => c.charCodeAt(0));
                    const generatedXml = convertMidiBufferToMusicXML(bytes.buffer, entry.label);
                    await loadMusicXMLContent(generatedXml, entry.label, rawBaseName);
                    return;
                } else if (isMxl) {
                    const binaryStr = window.atob(entry.base64);
                    await loadMusicXMLContent(binaryStr, entry.label, rawBaseName);
                    return;
                } else {
                    const bytes = Uint8Array.from(window.atob(entry.base64), (c) => c.charCodeAt(0));
                    const xmlText = new TextDecoder('utf-8').decode(bytes);
                    await loadMusicXMLContent(xmlText, entry.label, rawBaseName);
                    return;
                }
            } catch (err) {
                console.warn('[PYP] Manifest base64 decode failed, trying HTTP fetch:', err);
            }
        }

        // 2. Otherwise fetch from Scores/<relPath> over HTTP (encoding each path segment safely)
        try {
            const encodedPath = `Scores/${encodeScoreRelativePath(entry.fileName)}`;
            const resp = await fetch(encodedPath);
            if (!resp.ok) {
                throw new Error(`HTTP ${resp.status}`);
            }
            if (isMidi) {
                const buf = await resp.arrayBuffer();
                const generatedXml = convertMidiBufferToMusicXML(buf, entry.label);
                await loadMusicXMLContent(generatedXml, entry.label, rawBaseName);
            } else if (isMxl) {
                const blob = await resp.blob();
                const reader = new FileReader();
                reader.onload = (e) => {
                    loadMusicXMLContent(e.target.result, entry.label, rawBaseName);
                };
                reader.onerror = () => {
                    toast(`Could not read ${entry.fileName}`, 'error');
                };
                reader.readAsBinaryString(blob);
            } else {
                const xmlText = await resp.text();
                await loadMusicXMLContent(xmlText, entry.label, rawBaseName);
            }
        } catch (err) {
            console.error('[PYP] Failed to fetch score from Scores folder:', err);
            toast(`Could not load Scores/${entry.fileName}`, 'error');
        }
    }

    function renderScoresFolderUI() {
        const entries = getScoresFolderEntries();
        const userEntries = Array.isArray(state.userPlaylistEntries) ? state.userPlaylistEntries : [];

        // Group uploaded user playlist entries by folder name
        const userFoldersMap = new Map();
        for (const entry of userEntries) {
            const fName = entry.folderName || 'Uploaded Scores';
            if (!userFoldersMap.has(fName)) {
                userFoldersMap.set(fName, []);
            }
            userFoldersMap.get(fName).push(entry);
        }

        // Group built-in entries by folder (root files vs subfolder collections such as "Johann Kuhnau Magnificat")
        const rootEntries = entries.filter((e) => !e.folder);
        const foldersMap = new Map();
        for (const entry of entries) {
            if (!entry.folder) continue;
            if (!foldersMap.has(entry.folder)) {
                foldersMap.set(entry.folder, []);
            }
            foldersMap.get(entry.folder).push(entry);
        }

        // 1. Top Toolbar dropdown (User uploaded playlists first, then built-in Scores folder)
        const hasAnyListedScores = entries.length > 0 || userEntries.length > 0;
        syncBatchMp3ButtonState();
        if (dom.scoresFolderSelect) {
            const currentVal = dom.scoresFolderSelect.value;
            dom.scoresFolderSelect.innerHTML = '';
            dom.scoresFolderSelect.hidden = !hasAnyListedScores;

            const placeholderOpt = document.createElement('option');
            placeholderOpt.value = '';
            placeholderOpt.textContent = userEntries.length > 0 ? 'My Playlist / Scores…' : 'Scores Folder…';
            dom.scoresFolderSelect.appendChild(placeholderOpt);

            for (const [folderName, folderEntries] of userFoldersMap.entries()) {
                const group = document.createElement('optgroup');
                group.label = `★ ${folderName} (My Playlist)`;
                for (const entry of folderEntries) {
                    const opt = document.createElement('option');
                    opt.value = `${USER_PLAYLIST_PREFIX}${entry.id}`;
                    opt.textContent = entry.label;
                    opt.title = `${folderName}/${entry.fileName}`;
                    group.appendChild(opt);
                }
                dom.scoresFolderSelect.appendChild(group);
            }

            for (const [folderName, folderEntries] of foldersMap.entries()) {
                const group = document.createElement('optgroup');
                group.label = folderName;
                for (const entry of folderEntries) {
                    const opt = document.createElement('option');
                    opt.value = entry.fileName;
                    opt.textContent = entry.label;
                    opt.title = `Scores/${entry.fileName}`;
                    group.appendChild(opt);
                }
                dom.scoresFolderSelect.appendChild(group);
            }

            if (rootEntries.length > 0 && userEntries.length > 0) {
                const builtinGroup = document.createElement('optgroup');
                builtinGroup.label = 'Built-in Scores';
                for (const entry of rootEntries) {
                    const opt = document.createElement('option');
                    opt.value = entry.fileName;
                    opt.textContent = entry.label;
                    opt.title = `Scores/${entry.fileName}`;
                    builtinGroup.appendChild(opt);
                }
                dom.scoresFolderSelect.appendChild(builtinGroup);
            } else {
                for (const entry of rootEntries) {
                    const opt = document.createElement('option');
                    opt.value = entry.fileName;
                    opt.textContent = entry.label;
                    opt.title = `Scores/${entry.fileName}`;
                    dom.scoresFolderSelect.appendChild(opt);
                }
            }

            const hasValidCurrent =
                currentVal &&
                (entries.some((e) => e.fileName === currentVal) ||
                    userEntries.some((e) => `${USER_PLAYLIST_PREFIX}${e.id}` === currentVal));
            if (hasValidCurrent) {
                dom.scoresFolderSelect.value = currentVal;
            }
        }

        // 2. Welcome Screen Scores Folder list (Uploaded folders at top, then built-in scores)
        const sectionEl = document.getElementById('welcomeScoresFolderSection');
        const listEl = document.getElementById('welcomeScoresFolderList');
        const rightColEl = sectionEl ? sectionEl.closest('.empty-state-right') : null;
        const splitEl = sectionEl ? sectionEl.closest('.empty-state-split') : null;
        if (sectionEl && listEl) {
            listEl.innerHTML = '';
            if (!hasAnyListedScores) {
                sectionEl.hidden = true;
                if (rightColEl) rightColEl.hidden = true;
                if (splitEl) splitEl.classList.add('no-scores-list');
                return;
            }
            sectionEl.hidden = false;
            if (rightColEl) rightColEl.hidden = false;
            if (splitEl) splitEl.classList.remove('no-scores-list');
            const frag = document.createDocumentFragment();

            const createMusicIconSvg = () => {
                const span = document.createElement('span');
                span.innerHTML = `
                    <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                        <path d="M9 18V5l12-2v13"></path>
                        <circle cx="6" cy="18" r="3"></circle>
                        <circle cx="18" cy="16" r="3"></circle>
                    </svg>
                `;
                return span.firstElementChild;
            };

            const createUserScoreRow = (entry) => {
                const row = document.createElement('div');
                row.className = 'score-folder-item-row';

                const btn = document.createElement('button');
                btn.type = 'button';
                btn.className = 'score-folder-item-btn';
                btn.title = `Load ${entry.relPath || entry.fileName}`;
                btn.appendChild(createMusicIconSvg());

                const nameSpan = document.createElement('span');
                nameSpan.className = 'score-folder-item-name';
                nameSpan.textContent = entry.label;
                btn.appendChild(nameSpan);

                btn.addEventListener('click', (e) => {
                    e.stopPropagation();
                    if (dom.scoresFolderSelect) {
                        dom.scoresFolderSelect.value = `${USER_PLAYLIST_PREFIX}${entry.id}`;
                    }
                    loadScoreFromUserPlaylist(entry.id);
                });

                const removeBtn = document.createElement('button');
                removeBtn.type = 'button';
                removeBtn.className = 'score-folder-item-remove';
                removeBtn.title = `Remove "${entry.label}" from playlist`;
                removeBtn.setAttribute('aria-label', `Remove ${entry.label}`);
                removeBtn.textContent = '×';
                removeBtn.addEventListener('click', (e) => {
                    e.stopPropagation();
                    deleteUserPlaylistEntry(entry.id);
                });

                row.appendChild(btn);
                row.appendChild(removeBtn);
                return row;
            };

            // Render user uploaded folders first
            for (const [folderName, folderEntries] of userFoldersMap.entries()) {
                const folderGroup = document.createElement('div');
                folderGroup.className = 'score-subfolder-group user-playlist-group';

                const folderHeader = document.createElement('div');
                folderHeader.className = 'score-subfolder-title user-playlist-header';

                const titleLeft = document.createElement('div');
                titleLeft.className = 'user-playlist-title-left';
                titleLeft.innerHTML = `
                    <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                        <path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"></path>
                    </svg>
                `;
                const titleText = document.createElement('span');
                titleText.className = 'user-playlist-title-text';
                titleText.textContent = folderName;
                titleLeft.appendChild(titleText);

                const countBadge = document.createElement('span');
                countBadge.className = 'user-playlist-count';
                countBadge.textContent = `${folderEntries.length}`;
                titleLeft.appendChild(countBadge);

                const clearBtn = document.createElement('button');
                clearBtn.type = 'button';
                clearBtn.className = 'user-playlist-clear-btn';
                clearBtn.title = `Remove uploaded folder "${folderName}"`;
                clearBtn.textContent = 'Remove';
                clearBtn.addEventListener('click', (e) => {
                    e.stopPropagation();
                    deleteUserPlaylistFolder(folderName);
                });

                folderHeader.appendChild(titleLeft);
                folderHeader.appendChild(clearBtn);
                folderGroup.appendChild(folderHeader);

                for (const entry of folderEntries) {
                    folderGroup.appendChild(createUserScoreRow(entry));
                }
                frag.appendChild(folderGroup);
            }

            const createScoreButton = (entry) => {
                const btn = document.createElement('button');
                btn.type = 'button';
                btn.className = 'score-folder-item-btn';
                btn.title = `Load Scores/${entry.fileName}`;
                btn.appendChild(createMusicIconSvg());

                const nameSpan = document.createElement('span');
                nameSpan.className = 'score-folder-item-name';
                nameSpan.textContent = entry.label;
                btn.appendChild(nameSpan);

                btn.addEventListener('click', (e) => {
                    e.stopPropagation();
                    if (dom.scoresFolderSelect) {
                        dom.scoresFolderSelect.value = entry.fileName;
                    }
                    loadScoreFromScoresFolder(entry.fileName);
                });
                return btn;
            };

            for (const [folderName, folderEntries] of foldersMap.entries()) {
                const folderGroup = document.createElement('div');
                folderGroup.className = 'score-subfolder-group';

                const folderHeader = document.createElement('div');
                folderHeader.className = 'score-subfolder-title';
                folderHeader.innerHTML = `
                    <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                        <path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"></path>
                    </svg>
                `;
                const folderLabelSpan = document.createElement('span');
                folderLabelSpan.textContent = folderName;
                folderHeader.appendChild(folderLabelSpan);
                folderGroup.appendChild(folderHeader);

                for (const entry of folderEntries) {
                    folderGroup.appendChild(createScoreButton(entry));
                }
                frag.appendChild(folderGroup);
            }

            for (const entry of rootEntries) {
                frag.appendChild(createScoreButton(entry));
            }

            listEl.appendChild(frag);
        }
    }

    // ===========================================
    // CLICK-ON-SCORE TO SEEK (MUSESCORE STYLE)
    // ===========================================

    /**
     * Checks whether a viewport client point (clientX, clientY) lands inside the vertical and horizontal
     * bounds of a rendered staff system (the staves section, excluding empty whitespace above or below).
     * Returns system bounds in `#osmdScoreInner` local coordinates if inside a staff system, or `null` otherwise.
     */
    function findRenderedStaffSystemAtPoint(innerEl, clientX, clientY) {
        if (!state.scoreLoaded || !state.osmd || !innerEl) return null;

        const innerRect = innerEl.getBoundingClientRect();
        const rawScaleX = (innerEl.offsetWidth > 0 && innerRect.width > 0) ? (innerRect.width / innerEl.offsetWidth) : 1;
        const rawScaleY = (innerEl.offsetHeight > 0 && innerRect.height > 0) ? (innerRect.height / innerEl.offsetHeight) : 1;
        const scaleX = (Number.isFinite(rawScaleX) && rawScaleX > 0.05) ? rawScaleX : 1;
        const scaleY = (Number.isFinite(rawScaleY) && rawScaleY > 0.05) ? rawScaleY : 1;

        const localX = (clientX - innerRect.left) / scaleX;
        const localY = (clientY - innerRect.top) / scaleY;

        const osmd = state.osmd;
        const effZoom = getEffectiveOsmdZoom();
        const getMapper = buildPageCoordinateMappers(innerEl, effZoom);
        const fiveLineStaffUnits = (typeof osmd.EngravingRules?.StaffHeight === 'number' && osmd.EngravingRules.StaffHeight > 0)
            ? osmd.EngravingRules.StaffHeight
            : 4.0;

        const pages = osmd.GraphicSheet?.MusicPages;
        let checkedAnySystem = false;

        if (Array.isArray(pages) && pages.length > 0) {
            let sysCounter = 0;
            for (let pIdx = 0; pIdx < pages.length; pIdx++) {
                const page = pages[pIdx];
                const systems = page?.MusicSystems;
                if (!Array.isArray(systems) || systems.length === 0) continue;
                const mapper = getMapper(pIdx);

                for (let sIdx = 0; sIdx < systems.length; sIdx++) {
                    const sys = systems[sIdx];
                    const staffLines = sys?.StaffLines;
                    if (!Array.isArray(staffLines) || staffLines.length === 0) continue;

                    let minTop = Infinity;
                    let maxBot = -Infinity;
                    let minLeft = Infinity;
                    let maxRight = -Infinity;
                    let staffHeightSum = 0;
                    let visibleStaffCount = 0;

                    for (let k = 0; k < staffLines.length; k++) {
                        const sl = staffLines[k];
                        if (!sl) continue;
                        const parentInst = sl.ParentStaff?.ParentInstrument;
                        if (parentInst && parentInst.Visible === false) continue;
                        const rect = measureStaffLineRect(sl, mapper, fiveLineStaffUnits);
                        if (!rect) continue;

                        if (rect.topLinePx < minTop) minTop = rect.topLinePx;
                        if (rect.bottomLinePx > maxBot) maxBot = rect.bottomLinePx;
                        if (rect.startXPx < minLeft) minLeft = rect.startXPx;
                        if (rect.endXPx > maxRight) maxRight = rect.endXPx;
                        staffHeightSum += rect.staffHeightPx;
                        visibleStaffCount++;
                    }

                    if (visibleStaffCount === 0) continue;
                    checkedAnySystem = true;

                    const avgStaffH = staffHeightSum / visibleStaffCount;
                    // Cover ledger lines & lyric baseline immediately attached to the top/bottom staff,
                    // while rejecting taps/clicks in the blank white space above or below the staves.
                    const padTop = Math.max(10, Math.min(28, avgStaffH * 0.45));
                    const padBottom = Math.max(12, Math.min(34, avgStaffH * 0.55));
                    const padHoriz = Math.max(10, Math.min(24, avgStaffH * 0.35));

                    if (
                        localX >= (minLeft - padHoriz) &&
                        localX <= (maxRight + padHoriz) &&
                        localY >= (minTop - padTop) &&
                        localY <= (maxBot + padBottom)
                    ) {
                        return {
                            systemIndex: sysCounter,
                            pageIndex: pIdx,
                            topPx: minTop,
                            bottomPx: maxBot,
                            leftPx: minLeft,
                            rightPx: maxRight,
                            localX,
                            localY,
                        };
                    }
                    sysCounter++;
                }
            }
        }

        if (checkedAnySystem) {
            return null;
        }

        // Fallback if GraphicSheet.MusicPages is unavailable
        for (let i = 0; i < state.cursorSteps.length; i++) {
            const st = state.cursorSteps[i];
            const endX = st.measureEndX ?? (st.x + 80);
            if (
                localX >= st.x - 18 &&
                localX <= endX + 18 &&
                localY >= st.y &&
                localY <= st.y + st.height
            ) {
                return {
                    systemIndex: 0,
                    pageIndex: 0,
                    topPx: st.y,
                    bottomPx: st.y + st.height,
                    leftPx: st.x,
                    rightPx: endX,
                    localX,
                    localY,
                };
            }
        }
        return null;
    }

    function handleScoreClick(event, options = {}) {
        if (!state.scoreLoaded || !state.cursorSteps.length) return;
        const { forceLoopPick = false } = options;

        // Ignore clicks on scrollbars using viewport-relative coordinates (NOT event.offsetX!)
        const box = dom.scoreDisplayArea;
        const boxRect = box.getBoundingClientRect();
        const relBoxX = event.clientX - boxRect.left;
        const relBoxY = event.clientY - boxRect.top;
        if (relBoxX < 0 || relBoxY < 0 || relBoxX > box.clientWidth || relBoxY > box.clientHeight) return;

        // Focus score area so Space / arrow keys immediately control playback
        box.focus({ preventScroll: true });

        const innerEl = box.querySelector('.osmd-score-inner') || box;
        const innerRect = innerEl.getBoundingClientRect();
        const rawScaleX = (innerEl.offsetWidth > 0 && innerRect.width > 0) ? (innerRect.width / innerEl.offsetWidth) : 1;
        const rawScaleY = (innerEl.offsetHeight > 0 && innerRect.height > 0) ? (innerRect.height / innerEl.offsetHeight) : 1;
        const localScaleX = (Number.isFinite(rawScaleX) && rawScaleX > 0.05) ? rawScaleX : 1;
        const localScaleY = (Number.isFinite(rawScaleY) && rawScaleY > 0.05) ? rawScaleY : 1;
        const clickX = (event.clientX - innerRect.left) / localScaleX;
        const clickY = (event.clientY - innerRect.top) / localScaleY;

        const clickedSvgGroup = typeof event.target?.closest === 'function'
            ? event.target.closest('g.vf-stavenote')
            : null;

        // Ignore clicks/touches in the blank white space above or below the rendered staff system
        if (!clickedSvgGroup && !findRenderedStaffSystemAtPoint(innerEl, event.clientX, event.clientY)) {
            return;
        }

        let bestStep = null;
        let clickedNote = null;

        // 1. If the user clicked directly on a rendered VexFlow stavenote group, match it immediately
        //    (when repeats are ON, multiple passes share the same SVG element — prefer the pass closest to current playback!)
        if (clickedSvgGroup) {
            const matchedCandidates = [];
            for (const step of state.cursorSteps) {
                if (!step.clickableNotes) continue;
                const matchingNotes = step.clickableNotes.filter((cn) => cn.svgEl === clickedSvgGroup);
                if (matchingNotes.length > 0) {
                    matchedCandidates.push({ step, matchingNotes });
                    if (!state.repeatsEnabled) break;
                }
            }
            if (matchedCandidates.length > 0) {
                const refTicks = state.isPlaying ? state.smoothTicks : state.currentTicks;
                let chosen = matchedCandidates[0];
                if (matchedCandidates.length > 1) {
                    let bestTickDist = Math.abs(chosen.step.ticks - refTicks);
                    for (let i = 1; i < matchedCandidates.length; i++) {
                        const d = Math.abs(matchedCandidates[i].step.ticks - refTicks);
                        if (d < bestTickDist) {
                            bestTickDist = d;
                            chosen = matchedCandidates[i];
                        }
                    }
                }
                bestStep = chosen.step;
                // If chord shares a stavenote group, pick note closest vertically to clickY
                let bestNoteDistY = Infinity;
                for (const cn of chosen.matchingNotes) {
                    const dy = cn.noteY !== null ? Math.abs(clickY - cn.noteY) : 0;
                    if (dy < bestNoteDistY) {
                        bestNoteDistY = dy;
                        clickedNote = cn;
                    }
                }
            }
        }

        // 2. Otherwise, find the closest beat step using actual notehead center X (hitX)
        if (!bestStep) {
            const refTicks = state.isPlaying ? state.smoothTicks : state.currentTicks;
            let bestDist = Infinity;
            let bestTickTieDist = Infinity;
            for (const step of state.cursorSteps) {
                const stepHitX = step.hitX ?? step.x;
                let dist;
                if (state.continuousScrollMode) {
                    dist = Math.abs(stepHitX - clickX);
                } else {
                    // In Page View, strongly prefer steps on the same vertical staff system
                    const stepMidY = step.y + step.height * 0.5;
                    const dy = Math.abs(stepMidY - clickY);
                    const dx = Math.abs(stepHitX - clickX);
                    const withinSystem = clickY >= (step.y - 28) && clickY <= (step.y + step.height + 28);
                    dist = withinSystem ? dx : (dy * 12 + dx);
                }
                const tickTieDist = Math.abs(step.ticks - refTicks);
                if (dist < bestDist - 1.5 || (Math.abs(dist - bestDist) <= 1.5 && tickTieDist < bestTickTieDist)) {
                    bestDist = dist;
                    bestTickTieDist = tickTieDist;
                    bestStep = step;
                }
            }

            // Refine among nearby steps using actual DOM notehead bounding boxes on screen
            if (bestStep) {
                const startIdx = Math.max(0, bestStep.stepIdx - 2);
                const endIdx = Math.min(state.cursorSteps.length - 1, bestStep.stepIdx + 2);
                let bestBoxScore = Infinity;

                for (let idx = startIdx; idx <= endIdx; idx++) {
                    const candStep = state.cursorSteps[idx];
                    if (!state.continuousScrollMode && Math.abs(candStep.y - bestStep.y) > 40) continue;
                    if (!candStep.clickableNotes || !candStep.clickableNotes.length) continue;

                    for (const cn of candStep.clickableNotes) {
                        if (!cn.svgEl) continue;
                        const headEl = cn.svgEl.querySelector('.vf-notehead') || cn.svgEl;
                        const r = headEl.getBoundingClientRect();
                        if (r.width <= 0 && r.height <= 0) continue;

                        const cx = (r.left + r.right) * 0.5;
                        const cy = (r.top + r.bottom) * 0.5;
                        const dx = Math.abs(event.clientX - cx);
                        const dy = Math.abs(event.clientY - cy);
                        // Weight horizontal precision strongly so beat selection is exact, while vertical selects the staff/voice
                        const score = dx * 2.4 + dy * 0.55;
                        if (score < bestBoxScore) {
                            bestBoxScore = score;
                            bestStep = candStep;
                            clickedNote = cn;
                        }
                    }
                }
            }
        }

        // 3. Ensure we have the closest individual note in bestStep for vertical staff selection & auditioning
        if (bestStep && !clickedNote && bestStep.clickableNotes && bestStep.clickableNotes.length > 0) {
            let bestVerticalDist = Infinity;
            for (const cn of bestStep.clickableNotes) {
                let dy = Infinity;
                if (cn.svgEl) {
                    const headEl = cn.svgEl.querySelector('.vf-notehead') || cn.svgEl;
                    const r = headEl.getBoundingClientRect();
                    if (r.height > 0) {
                        dy = Math.abs(event.clientY - ((r.top + r.bottom) * 0.5));
                    }
                }
                if (!Number.isFinite(dy) && cn.noteY !== null) {
                    dy = Math.abs(clickY - cn.noteY);
                }
                if (dy < bestVerticalDist) {
                    bestVerticalDist = dy;
                    clickedNote = cn;
                }
            }
            if (!clickedNote) {
                clickedNote = bestStep.clickableNotes[0];
            }
        }

        if (bestStep && clickedNote) {
            state.activeAuditionPartId = clickedNote.partId;
        }

        if (!bestStep) return;

        // When the user clicks inside a measure where visible parts have only rests (such as the 1-bar count-in
        // rest at the end of a multi-measure rest), snap to Beat 1 of that bar so they get a full count-in bar!
        const hasVisibleNoteAtStep = Boolean(bestStep.clickableNotes && bestStep.clickableNotes.length > 0);
        const stepPlayBar = (typeof bestStep.playBarIndex === 'number' && state.barData[bestStep.playBarIndex])
            ? state.barData[bestStep.playBarIndex]
            : state.barData[bestStep.measureIndex];
        const targetSeekTicks = (!hasVisibleNoteAtStep && stepPlayBar)
            ? stepPlayBar.startTicks
            : bestStep.ticks;

        const nextStep = state.cursorSteps[bestStep.stepIdx + 1];
        const noteDurationTicks = (clickedNote && clickedNote.durationWhole > 0)
            ? Math.max(12, Math.round(clickedNote.durationWhole * state.ticksPerWhole))
            : (nextStep && nextStep.ticks > targetSeekTicks
                ? Math.max(12, nextStep.ticks - targetSeekTicks)
                : Math.round(state.ticksPerWhole * 0.25));
        const targetNoteEndTicks = Math.min(state.totalMusicalTicks, targetSeekTicks + noteDurationTicks);

        // Quick Note-Precise A-B Loop Selection:
        // - Desktop: Shift + Click on two notes sets exact note-to-note loop
        // - Mobile / Touch: Long-Press (~420ms) on first note, then tap second note (or use "Pick A-B" button)
        const isTouchOrButtonPickActive = Boolean(
            state.loopPickMode &&
            (state.loopPickSource === 'touch' || state.loopPickSource === 'button')
        );
        if (forceLoopPick || event.shiftKey || isTouchOrButtonPickActive) {
            const clickedBarNum = stepPlayBar?.barNumber ?? bestStep.barNumber ?? getBarNumberAtTicks(targetSeekTicks);
            const pickSource = forceLoopPick
                ? 'touch'
                : (event.shiftKey ? 'shift' : (state.loopPickSource || 'button'));
            selectLoopPointOnScore({
                barNumber: clickedBarNum,
                startTicks: targetSeekTicks,
                endTicks: targetNoteEndTicks,
                svgEl: clickedNote?.svgEl || null,
                source: pickSource,
            });
            if (!state.isPlaying && hasVisibleNoteAtStep) {
                highlightStepNotes(bestStep.stepIdx, clickedNote?.svgEl || null);
                if (clickedNote) {
                    auditionClickedNote(clickedNote);
                }
            }
            return;
        }

        // Plain click on the score (without Shift): cancel any pending Shift-pick and toggle active loop OFF
        if (state.loopPickMode) {
            cancelLoopPickMode();
        }
        if (state.loopEnabled) {
            if (state.melismaTrainerEnabled) {
                toggleMelismaTrainer(false);
            }
            state.loopEnabled = false;
            state.loopCustomStartTicks = null;
            state.loopCustomEndTicks = null;
            clearLoopNoteAnchorHighlights();
            syncLoopInputsUI();
        }

        if (state.isPlaying) {
            // During playback: jump immediately to the clicked note/bar and continue playing smoothly from there
            seekToTicks(targetSeekTicks, { snapScroll: false, keepPlaying: true, glideCamera: true });
        } else {
            // While paused: place cursor on clicked note/bar without jerking the score away from the mouse,
            // highlight the selected note, and play its pitch & note value
            seekToTicks(targetSeekTicks, { snapScroll: false, keepPlaying: false, keepViewport: true });
            if (hasVisibleNoteAtStep) {
                highlightStepNotes(bestStep.stepIdx, clickedNote?.svgEl || null);
                if (clickedNote) {
                    auditionClickedNote(clickedNote);
                }
            }
        }
    }

    // ===========================================
    // BUILT-IN 4-PART DEMO CHORALE (SATB, 8 BARS)
    // ===========================================

    function getDemoChoraleMusicXML() {
        const makeNote = (step, octave, duration, type, alter = 0, tieStart = false, tieStop = false) => {
            const alterTag = alter !== 0 ? `<alter>${alter}</alter>` : '';
            const tieTags = `${tieStop ? '<tie type="stop"/>' : ''}${tieStart ? '<tie type="start"/>' : ''}`;
            const tiedNotations = (tieStart || tieStop)
                ? `<notations>${tieStop ? '<tied type="stop"/>' : ''}${tieStart ? '<tied type="start"/>' : ''}</notations>`
                : '';
            return `<note><pitch><step>${step}</step>${alterTag}<octave>${octave}</octave></pitch><duration>${duration}</duration>${tieTags}<voice>1</voice><type>${type}</type>${tiedNotations}</note>`;
        };

        const buildPart = (id, clefSign, clefLine, clefOctaveChange, measuresXml) => {
            const octTag = clefOctaveChange ? `<clef-octave-change>${clefOctaveChange}</clef-octave-change>` : '';
            const attrs = `<attributes><divisions>2</divisions><key><fifths>0</fifths></key><time><beats>4</beats><beat-type>4</beat-type></time><clef><sign>${clefSign}</sign><line>${clefLine}</line>${octTag}</clef></attributes>`;
            const tempoDir = id === 'P1'
                ? `<direction placement="above"><direction-type><metronome><beat-unit>quarter</beat-unit><per-minute>92</per-minute></metronome></direction-type><sound tempo="92"/></direction>`
                : '';
            return `<part id="${id}">${measuresXml.map((m, i) => `<measure number="${i + 1}">${i === 0 ? attrs + tempoDir : ''}${m}</measure>`).join('')}</part>`;
        };

        // 8-bar SATB chorale in C major with idiomatic vocal ranges & a tied 4-3 suspension across bars 5-6
        const soprano = [
            makeNote('G', 4, 2, 'quarter') + makeNote('G', 4, 2, 'quarter') + makeNote('A', 4, 2, 'quarter') + makeNote('G', 4, 2, 'quarter'),
            makeNote('A', 4, 2, 'quarter') + makeNote('B', 4, 2, 'quarter') + makeNote('C', 5, 2, 'quarter') + makeNote('B', 4, 2, 'quarter'),
            makeNote('C', 5, 2, 'quarter') + makeNote('B', 4, 2, 'quarter') + makeNote('A', 4, 2, 'quarter') + makeNote('G', 4, 2, 'quarter'),
            makeNote('A', 4, 4, 'half') + makeNote('G', 4, 4, 'half'),
            makeNote('G', 4, 2, 'quarter') + makeNote('C', 5, 2, 'quarter') + makeNote('C', 5, 2, 'quarter') + makeNote('C', 5, 2, 'quarter', 0, true, false),
            makeNote('C', 5, 2, 'quarter', 0, false, true) + makeNote('B', 4, 2, 'quarter') + makeNote('C', 5, 2, 'quarter') + makeNote('D', 5, 2, 'quarter'),
            makeNote('E', 5, 2, 'quarter') + makeNote('C', 5, 2, 'quarter') + makeNote('D', 5, 2, 'quarter') + makeNote('B', 4, 2, 'quarter'),
            makeNote('C', 5, 8, 'whole'),
        ];

        const alto = [
            makeNote('E', 4, 2, 'quarter') + makeNote('E', 4, 2, 'quarter') + makeNote('F', 4, 2, 'quarter') + makeNote('E', 4, 2, 'quarter'),
            makeNote('F', 4, 2, 'quarter') + makeNote('G', 4, 2, 'quarter') + makeNote('G', 4, 2, 'quarter') + makeNote('G', 4, 2, 'quarter'),
            makeNote('E', 4, 2, 'quarter') + makeNote('G', 4, 2, 'quarter') + makeNote('F', 4, 2, 'quarter') + makeNote('E', 4, 2, 'quarter'),
            makeNote('F', 4, 4, 'half') + makeNote('D', 4, 4, 'half'),
            makeNote('E', 4, 2, 'quarter') + makeNote('G', 4, 2, 'quarter') + makeNote('A', 4, 2, 'quarter') + makeNote('G', 4, 2, 'quarter'),
            makeNote('G', 4, 2, 'quarter') + makeNote('G', 4, 2, 'quarter') + makeNote('E', 4, 2, 'quarter') + makeNote('F', 4, 2, 'quarter'),
            makeNote('G', 4, 2, 'quarter') + makeNote('G', 4, 2, 'quarter') + makeNote('G', 4, 2, 'quarter') + makeNote('F', 4, 2, 'quarter'),
            makeNote('E', 4, 8, 'whole'),
        ];

        const tenor = [
            makeNote('C', 4, 2, 'quarter') + makeNote('C', 4, 2, 'quarter') + makeNote('C', 4, 2, 'quarter') + makeNote('C', 4, 2, 'quarter'),
            makeNote('D', 4, 2, 'quarter') + makeNote('D', 4, 2, 'quarter') + makeNote('E', 4, 2, 'quarter') + makeNote('D', 4, 2, 'quarter'),
            makeNote('A', 3, 2, 'quarter') + makeNote('B', 3, 2, 'quarter') + makeNote('C', 4, 2, 'quarter') + makeNote('C', 4, 2, 'quarter'),
            makeNote('D', 4, 4, 'half') + makeNote('B', 3, 4, 'half'),
            makeNote('C', 4, 2, 'quarter') + makeNote('C', 4, 2, 'quarter') + makeNote('C', 4, 2, 'quarter') + makeNote('D', 4, 2, 'quarter'),
            makeNote('D', 4, 2, 'quarter') + makeNote('D', 4, 2, 'quarter') + makeNote('C', 4, 2, 'quarter') + makeNote('A', 3, 2, 'quarter'),
            makeNote('C', 4, 2, 'quarter') + makeNote('C', 4, 2, 'quarter') + makeNote('B', 3, 2, 'quarter') + makeNote('D', 4, 2, 'quarter'),
            makeNote('C', 4, 8, 'whole'),
        ];

        const bass = [
            makeNote('C', 3, 2, 'quarter') + makeNote('C', 3, 2, 'quarter') + makeNote('F', 3, 2, 'quarter') + makeNote('E', 3, 2, 'quarter'),
            makeNote('F', 3, 2, 'quarter') + makeNote('G', 3, 2, 'quarter') + makeNote('C', 3, 2, 'quarter') + makeNote('G', 3, 2, 'quarter'),
            makeNote('A', 2, 2, 'quarter') + makeNote('E', 3, 2, 'quarter') + makeNote('F', 3, 2, 'quarter') + makeNote('C', 3, 2, 'quarter'),
            makeNote('F', 3, 4, 'half') + makeNote('G', 3, 4, 'half'),
            makeNote('C', 3, 2, 'quarter') + makeNote('E', 3, 2, 'quarter') + makeNote('F', 3, 2, 'quarter') + makeNote('G', 3, 2, 'quarter'),
            makeNote('G', 3, 2, 'quarter') + makeNote('G', 3, 2, 'quarter') + makeNote('A', 3, 2, 'quarter') + makeNote('F', 3, 2, 'quarter'),
            makeNote('G', 3, 2, 'quarter') + makeNote('G', 3, 2, 'quarter') + makeNote('G', 3, 2, 'quarter') + makeNote('G', 3, 2, 'quarter'),
            makeNote('C', 3, 8, 'whole'),
        ];

        return `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE score-partwise PUBLIC "-//Recordare//DTD MusicXML 3.1 Partwise//EN" "http://www.musicxml.org/dtds/partwise.dtd">
<score-partwise version="3.1">
  <work><work-title>Chorale in C Major (Demo)</work-title></work>
  <identification><creator type="composer">PYP Practice Suite</creator></identification>
  <part-list>
    <score-part id="P1"><part-name>Soprano</part-name><score-instrument id="P1-I1"><instrument-name>Soprano</instrument-name><instrument-sound>voice.soprano</instrument-sound></score-instrument></score-part>
    <score-part id="P2"><part-name>Alto</part-name><score-instrument id="P2-I1"><instrument-name>Alto</instrument-name><instrument-sound>voice.alto</instrument-sound></score-instrument></score-part>
    <score-part id="P3"><part-name>Tenor</part-name><score-instrument id="P3-I1"><instrument-name>Tenor</instrument-name><instrument-sound>voice.tenor</instrument-sound></score-instrument></score-part>
    <score-part id="P4"><part-name>Bass</part-name><score-instrument id="P4-I1"><instrument-name>Bass</instrument-name><instrument-sound>voice.bass</instrument-sound></score-instrument></score-part>
  </part-list>
  ${buildPart('P1', 'G', 2, 0, soprano)}
  ${buildPart('P2', 'G', 2, 0, alto)}
  ${buildPart('P3', 'G', 2, -1, tenor)}
  ${buildPart('P4', 'F', 4, 0, bass)}
</score-partwise>`;
    }

    /**
     * Built-in 4-Part Classical Chamber Quartet Demo (Flute, Oboe, Violin, Violoncello)
     * Demonstrates automatic classical instrument detection from MusicXML.
     */
    function getDemoEnsembleMusicXML() {
        const makeNote = (step, octave, duration, type, alter = 0) => {
            const alterTag = alter !== 0 ? `<alter>${alter}</alter>` : '';
            return `<note><pitch><step>${step}</step>${alterTag}<octave>${octave}</octave></pitch><duration>${duration}</duration><voice>1</voice><type>${type}</type></note>`;
        };

        const buildPart = (id, clefSign, clefLine, measuresXml) => {
            const attrs = `<attributes><divisions>2</divisions><key><fifths>1</fifths></key><time><beats>4</beats><beat-type>4</beat-type></time><clef><sign>${clefSign}</sign><line>${clefLine}</line></clef></attributes>`;
            const tempoDir = id === 'P1'
                ? `<direction placement="above"><direction-type><metronome><beat-unit>quarter</beat-unit><per-minute>104</per-minute></metronome></direction-type><sound tempo="104"/></direction>`
                : '';
            return `<part id="${id}">${measuresXml.map((m, i) => `<measure number="${i + 1}">${i === 0 ? attrs + tempoDir : ''}${m}</measure>`).join('')}</part>`;
        };

        // 8-bar Classical Quartet in G major (Flute, Oboe, Violin, Violoncello)
        const flute = [
            makeNote('D', 5, 4, 'half') + makeNote('B', 4, 2, 'quarter') + makeNote('G', 5, 2, 'quarter'),
            makeNote('F', 5, 2, 'quarter', 1) + makeNote('E', 5, 2, 'quarter') + makeNote('D', 5, 4, 'half'),
            makeNote('E', 5, 2, 'quarter') + makeNote('G', 5, 2, 'quarter') + makeNote('F', 5, 2, 'quarter', 1) + makeNote('E', 5, 2, 'quarter'),
            makeNote('D', 5, 4, 'half') + makeNote('A', 5, 4, 'half'),
            makeNote('B', 5, 2, 'quarter') + makeNote('G', 5, 2, 'quarter') + makeNote('E', 5, 2, 'quarter') + makeNote('C', 5, 2, 'quarter'),
            makeNote('D', 5, 2, 'quarter') + makeNote('G', 5, 2, 'quarter') + makeNote('F', 5, 2, 'quarter', 1) + makeNote('G', 5, 2, 'quarter'),
            makeNote('E', 5, 2, 'quarter') + makeNote('C', 5, 2, 'quarter') + makeNote('D', 5, 2, 'quarter') + makeNote('F', 5, 2, 'quarter', 1),
            makeNote('G', 5, 8, 'whole'),
        ];

        const oboe = [
            makeNote('B', 4, 4, 'half') + makeNote('G', 4, 2, 'quarter') + makeNote('B', 4, 2, 'quarter'),
            makeNote('A', 4, 2, 'quarter') + makeNote('C', 5, 2, 'quarter') + makeNote('B', 4, 4, 'half'),
            makeNote('C', 5, 2, 'quarter') + makeNote('B', 4, 2, 'quarter') + makeNote('A', 4, 2, 'quarter') + makeNote('G', 4, 2, 'quarter'),
            makeNote('F', 4, 4, 'half', 1) + makeNote('D', 5, 4, 'half'),
            makeNote('D', 5, 2, 'quarter') + makeNote('B', 4, 2, 'quarter') + makeNote('C', 5, 2, 'quarter') + makeNote('A', 4, 2, 'quarter'),
            makeNote('B', 4, 2, 'quarter') + makeNote('B', 4, 2, 'quarter') + makeNote('A', 4, 2, 'quarter') + makeNote('B', 4, 2, 'quarter'),
            makeNote('C', 5, 2, 'quarter') + makeNote('A', 4, 2, 'quarter') + makeNote('A', 4, 2, 'quarter') + makeNote('A', 4, 2, 'quarter'),
            makeNote('B', 4, 8, 'whole'),
        ];

        const violin = [
            makeNote('G', 4, 2, 'quarter') + makeNote('D', 4, 2, 'quarter') + makeNote('D', 4, 2, 'quarter') + makeNote('D', 4, 2, 'quarter'),
            makeNote('D', 4, 2, 'quarter') + makeNote('G', 4, 2, 'quarter') + makeNote('G', 4, 4, 'half'),
            makeNote('G', 4, 2, 'quarter') + makeNote('D', 4, 2, 'quarter') + makeNote('D', 4, 2, 'quarter') + makeNote('C', 4, 2, 'quarter', 1),
            makeNote('D', 4, 4, 'half') + makeNote('F', 4, 4, 'half', 1),
            makeNote('G', 4, 2, 'quarter') + makeNote('D', 4, 2, 'quarter') + makeNote('G', 4, 2, 'quarter') + makeNote('E', 4, 2, 'quarter'),
            makeNote('G', 4, 2, 'quarter') + makeNote('D', 4, 2, 'quarter') + makeNote('D', 4, 2, 'quarter') + makeNote('D', 4, 2, 'quarter'),
            makeNote('G', 4, 2, 'quarter') + makeNote('E', 4, 2, 'quarter') + makeNote('F', 4, 2, 'quarter', 1) + makeNote('D', 4, 2, 'quarter'),
            makeNote('D', 4, 8, 'whole'),
        ];

        const cello = [
            makeNote('G', 2, 4, 'half') + makeNote('G', 2, 2, 'quarter') + makeNote('E', 3, 2, 'quarter'),
            makeNote('D', 3, 2, 'quarter') + makeNote('C', 3, 2, 'quarter') + makeNote('G', 2, 4, 'half'),
            makeNote('C', 3, 2, 'quarter') + makeNote('G', 2, 2, 'quarter') + makeNote('A', 2, 2, 'quarter') + makeNote('A', 2, 2, 'quarter'),
            makeNote('D', 3, 4, 'half') + makeNote('D', 3, 4, 'half'),
            makeNote('G', 2, 2, 'quarter') + makeNote('B', 2, 2, 'quarter') + makeNote('C', 3, 2, 'quarter') + makeNote('A', 2, 2, 'quarter'),
            makeNote('G', 2, 2, 'quarter') + makeNote('G', 2, 2, 'quarter') + makeNote('D', 3, 2, 'quarter') + makeNote('G', 2, 2, 'quarter'),
            makeNote('C', 3, 2, 'quarter') + makeNote('A', 2, 2, 'quarter') + makeNote('D', 3, 2, 'quarter') + makeNote('D', 2, 2, 'quarter'),
            makeNote('G', 2, 8, 'whole'),
        ];

        return `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE score-partwise PUBLIC "-//Recordare//DTD MusicXML 3.1 Partwise//EN" "http://www.musicxml.org/dtds/partwise.dtd">
<score-partwise version="3.1">
  <work><work-title>Quartet in G Major (Flute, Oboe, Violin, Cello)</work-title></work>
  <identification><creator type="composer">PYP Classical Suite</creator></identification>
  <part-list>
    <score-part id="P1">
      <part-name>Flute</part-name>
      <score-instrument id="P1-I1"><instrument-name>Flute</instrument-name><instrument-sound>wind.flutes.flute</instrument-sound></score-instrument>
      <midi-instrument id="P1-I1"><midi-program>74</midi-program></midi-instrument>
    </score-part>
    <score-part id="P2">
      <part-name>Oboe</part-name>
      <score-instrument id="P2-I1"><instrument-name>Oboe</instrument-name><instrument-sound>wind.reed.oboe</instrument-sound></score-instrument>
      <midi-instrument id="P2-I1"><midi-program>69</midi-program></midi-instrument>
    </score-part>
    <score-part id="P3">
      <part-name>Violin</part-name>
      <score-instrument id="P3-I1"><instrument-name>Violin</instrument-name><instrument-sound>strings.violin</instrument-sound></score-instrument>
      <midi-instrument id="P3-I1"><midi-program>41</midi-program></midi-instrument>
    </score-part>
    <score-part id="P4">
      <part-name>Violoncello</part-name>
      <score-instrument id="P4-I1"><instrument-name>Violoncello</instrument-name><instrument-sound>strings.cello</instrument-sound></score-instrument>
      <midi-instrument id="P4-I1"><midi-program>43</midi-program></midi-instrument>
    </score-part>
  </part-list>
  ${buildPart('P1', 'G', 2, flute)}
  ${buildPart('P2', 'G', 2, oboe)}
  ${buildPart('P3', 'G', 2, violin)}
  ${buildPart('P4', 'F', 4, cello)}
</score-partwise>`;
    }

    // ===========================================
    // INTERACTIVE ARROW-GUIDED APP TOUR
    // ===========================================

    const TOUR_STORAGE_KEY = 'pyp_tour_invite_dismissed_v1';
    const TOUR_DEMO_SCORE_PATH = 'Demo/tourdion_demo.musicxml';
    let tourActive = false;
    let tourStepIndex = 0;
    let tourIsLoadingDemo = false;
    let tourLoadedDemoScore = false;
    let tourDemoHighlightedPartId = null;
    let tourRepositionTimer = null;

    function isTourInviteDismissed() {
        try {
            return window.localStorage.getItem(TOUR_STORAGE_KEY) === '1';
        } catch (_) {
            return false;
        }
    }

    function setTourInviteDismissed() {
        try {
            window.localStorage.setItem(TOUR_STORAGE_KEY, '1');
        } catch (_) { /* ignore */ }
        const banner = document.getElementById('tourInviteBanner');
        if (banner) banner.hidden = true;
    }

    function getFirstVocalPartIdForTour() {
        const parts = Object.values(state.parts || {});
        if (parts.length === 0) return null;
        const vocal = parts.find((p) => !p.hidden && !p.defaultHidden && !p.isKeyboard && !/\b(harpsichord|continuo|piano|organ)\b/i.test(p.name || ''));
        return (vocal || parts.find((p) => !p.hidden) || parts[0]).id;
    }

    function ensureTourDemoPartHighlighted(shouldHighlight) {
        if (!state.scoreLoaded) return;
        const parts = Object.values(state.parts || {});
        if (shouldHighlight) {
            if (parts.some((p) => p.highlighted)) return;
            const partId = getFirstVocalPartIdForTour();
            if (partId) {
                togglePartHighlight(partId);
                tourDemoHighlightedPartId = partId;
            }
        } else if (tourDemoHighlightedPartId && state.parts[tourDemoHighlightedPartId]?.highlighted) {
            togglePartHighlight(tourDemoHighlightedPartId);
            tourDemoHighlightedPartId = null;
        }
    }

    function getVisibleFirstStaffMyPartBtn() {
        const box = dom.scoreDisplayArea;
        if (!box) return null;
        const btns = Array.from(box.querySelectorAll('.staff-my-part-btn'));
        if (btns.length === 0) return null;
        const cr = box.getBoundingClientRect();
        const fullyVisibleBtn = btns.find((b) => {
            const r = b.getBoundingClientRect();
            return r.width > 0 && r.height > 0
                && r.top >= cr.top + 4 && r.bottom <= cr.bottom - 4
                && r.left >= cr.left + 4 && r.right <= cr.right - 4;
        });
        if (fullyVisibleBtn) return fullyVisibleBtn;
        const partialBtn = btns.find((b) => {
            const r = b.getBoundingClientRect();
            return r.width > 0 && r.height > 0 && r.bottom > cr.top && r.top < cr.bottom && r.right > 0 && r.left < window.innerWidth;
        });
        return partialBtn || btns[0];
    }

    function scrollScoreStartIntoViewForTour() {
        const box = dom.scoreDisplayArea;
        if (!box) return;
        box.scrollLeft = 0;
        box.scrollTop = 0;
        renderStaffStartPartPointers();
        const firstBtn = box.querySelector('.staff-my-part-btn');
        if (firstBtn) {
            const br = firstBtn.getBoundingClientRect();
            const cr = box.getBoundingClientRect();
            if (br.left < cr.left + 8) {
                box.scrollLeft = Math.max(0, box.scrollLeft - (cr.left + 12 - br.left));
            } else if (br.right > cr.right - 8) {
                box.scrollLeft = Math.max(0, box.scrollLeft + (br.right - (cr.right - 12)));
            }
            if (br.top < cr.top + 8) {
                box.scrollTop = Math.max(0, box.scrollTop - (cr.top + 12 - br.top));
            } else if (br.bottom > cr.bottom - 8) {
                box.scrollTop = Math.max(0, box.scrollTop + (br.bottom - (cr.bottom - 12)));
            }
        }
    }

    async function loadTourDemoScoreIfNeeded() {
        if (state.scoreLoaded) {
            tourLoadedDemoScore = false;
            return true;
        }
        try {
            const resp = await fetch(TOUR_DEMO_SCORE_PATH, { cache: 'no-cache' });
            if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
            const xmlText = await resp.text();
            await loadMusicXMLContent(xmlText, 'Tourdion (Demo)', 'tourdion_demo');
            if (state.scoreLoaded) {
                tourLoadedDemoScore = true;
                return true;
            }
        } catch (err) {
            console.warn('[PYP] Could not fetch Demo/tourdion_demo.musicxml directly, trying bundled fallback:', err);
        }

        // Offline file:// fallback: load first bundled score if available
        const entries = getScoresFolderEntries();
        const bundled = entries.find((e) => Boolean(e.base64));
        if (bundled) {
            await loadScoreFromScoresFolder(bundled.fileName);
            if (state.scoreLoaded) {
                tourLoadedDemoScore = true;
                return true;
            }
        }
        return false;
    }

    function getMobileTourSteps() {
        return [
            {
                title: '1. Pick Your Voice',
                desc: 'Tap "This is my part →" beside your staff. PYP highlights your line in yellow, centers it on screen, boosts your volume, and lowers the other voices.',
                onEnter: () => {
                    closeMobileSheets();
                    ensureTourDemoPartHighlighted(false);
                    scrollScoreStartIntoViewForTour();
                },
                getTarget: () => getVisibleFirstStaffMyPartBtn() || dom.scoreDisplayArea,
            },
            {
                title: '2. Your Part Controls',
                desc: 'Once you pick a voice, this panel unlocks your focused controls: adjust your volume, balance the rest of the choir, switch parts, or turn on Auto-skip rests.',
                onEnter: () => {
                    closeMobileSheets();
                    ensureTourDemoPartHighlighted(true);
                },
                getTarget: () => document.getElementById('mobilePartPanelBtn') || document.getElementById('mobileThumbBar'),
            },
            {
                title: '3. Tempo, Loops & Settings',
                desc: 'Tap Controls to adjust Tempo live, set an A–B practice loop, toggle the Metronome, switch 440Hz / 415Hz Baroque pitch, or zoom the score.',
                onEnter: () => {
                    closeMobileSheets();
                },
                getTarget: () => document.getElementById('mobileControlsPanelBtn') || document.getElementById('mobileThumbBar'),
            },
            {
                title: '4. Swipe to Any Bar',
                desc: 'Slide your finger along the bottom bar scrubber to jump straight to any measure—or tap any note directly on the score to hear its pitch and start there.',
                onEnter: () => {
                    closeMobileSheets();
                },
                getTarget: () => document.getElementById('mobileDockScrubber') || document.getElementById('mobileThumbBar'),
            },
            {
                title: '5. Scores & Sections',
                desc: 'Tap the top bar to switch between loaded scores or jump straight to section bookmarks (like Section 1 & Section 2 in this Tourdion demo).',
                onEnter: () => {
                    closeMobileSheets();
                    syncMobileQuickNavPills();
                },
                getTarget: () => {
                    const group = document.getElementById('mobileTopQuickNav');
                    if (group && !group.hidden && group.getBoundingClientRect().width > 0) return group;
                    const sec = document.getElementById('mobileQuickSectionBtn');
                    if (sec && !sec.hidden && sec.getBoundingClientRect().width > 0) return sec;
                    return document.getElementById('mobileQuickFileBtn') || document.getElementById('mobileTopBar');
                },
            },
            {
                title: '6. Play & Full Screen',
                desc: 'Tap Play on the right to start rehearsing, and use Full at the top (or rotate your phone to landscape) for the widest score view. Try pressing Play on Tourdion now!',
                onEnter: () => {
                    closeMobileSheets();
                },
                getTarget: () => document.getElementById('mobilePlayPauseBtn') || document.getElementById('mobileThumbBar'),
            },
        ];
    }

    function getDesktopTourSteps() {
        return [
            {
                title: '1. Pick Your Voice',
                desc: 'Click "This is my part →" beside your staff to highlight it in yellow, center it on screen, boost your voice, and balance the rest of the choir.',
                onEnter: () => {
                    ensureTourDemoPartHighlighted(false);
                    scrollScoreStartIntoViewForTour();
                },
                getTarget: () => getVisibleFirstStaffMyPartBtn() || dom.scoreDisplayArea,
            },
            {
                title: '2. Playback, Loops & Auto-Skip',
                desc: 'Play or pause (Space), step bar by bar, toggle an A–B loop (L) or Shift+Click notes/bars to loop a phrase, switch on the Metronome (M), or Auto-skip long rests.',
                getTarget: () => document.querySelector('.toolbar-center'),
            },
            {
                title: '3. Bar Timeline & Section Bookmarks',
                desc: 'Drag the bar slider knob to scrub smoothly with the bar number shown right inside the knob, click any note to hear its pitch, or jump via section bookmarks above the score.',
                getTarget: () => document.querySelector('.timeline-row'),
            },
            {
                title: '4. Live Tempo & Instruments',
                desc: 'Adjust Tempo from 25% to 200% live without stopping, control Master Volume, and switch between Grand Piano, Harpsichord, and Smooth Wave.',
                getTarget: () => document.querySelector('.tempo-pill') || document.querySelector('.audio-controls-row'),
            },
            {
                title: '5. Part Mixer & MP3 Export',
                desc: 'Fine-tune every part with Mute (M), Solo (S), Highlight (H), Center (C), Hide, individual volumes, and one-click MP3 export for your voice.',
                onEnter: () => {
                    ensureTourDemoPartHighlighted(true);
                    if (window.PYP_UX && typeof window.PYP_UX.setMixerExpanded === 'function') {
                        window.PYP_UX.setMixerExpanded(true);
                    }
                    if (dom.partControlsContentWrapper) {
                        dom.partControlsContentWrapper.scrollLeft = 0;
                    }
                },
                getTarget: () => document.querySelector('.part-control-entry') || dom.partControlsContentWrapper,
            },
            {
                title: '6. Open Scores, Folders & Batch MP3s',
                desc: 'Open single MusicXML/MIDI files, upload a whole Folder as a playlist, export All MP3s at once, or click the p y p logo anytime to return home. Try playing Tourdion now!',
                getTarget: () => document.querySelector('.toolbar-left') || dom.loadScoreButton,
            },
        ];
    }

    function getTourSteps() {
        return isMobileViewport() ? getMobileTourSteps() : getDesktopTourSteps();
    }

    function positionTourStep() {
        if (!tourActive) return;
        const steps = getTourSteps();
        const step = steps[tourStepIndex];
        if (!step) return;

        const overlay = document.getElementById('tourOverlay');
        const spotlight = document.getElementById('tourSpotlight');
        const popover = document.getElementById('tourPopover');
        const arrow = document.getElementById('tourArrow');
        const swipePill = document.getElementById('tourSwipeHintPill');
        const badgeEl = document.getElementById('tourStepBadge');
        const titleEl = document.getElementById('tourStepTitle');
        const descEl = document.getElementById('tourStepDesc');
        const prevBtn = document.getElementById('tourPrevBtn');
        const nextBtn = document.getElementById('tourNextBtn');

        if (!overlay || !spotlight || !popover || !arrow) return;
        if (swipePill) swipePill.hidden = true;

        badgeEl.textContent = `Step ${tourStepIndex + 1} of ${steps.length}`;
        titleEl.textContent = step.title;
        descEl.textContent = step.desc;
        prevBtn.disabled = tourStepIndex === 0;
        nextBtn.textContent = tourStepIndex === steps.length - 1 ? 'Finish' : 'Next';

        const target = step.getTarget && step.getTarget();
        const vw = window.innerWidth;
        const vh = window.innerHeight;
        const pad = 6;

        let rect = target ? target.getBoundingClientRect() : null;
        if (!rect || (rect.width === 0 && rect.height === 0)) {
            rect = { top: vh * 0.4, left: vw * 0.3, width: vw * 0.4, height: 52, bottom: vh * 0.4 + 52, right: vw * 0.7 };
        }

        const spotTop = Math.max(4, Math.min(vh - 20, rect.top - pad));
        const spotLeft = Math.max(4, Math.min(vw - 20, rect.left - pad));
        const spotWidth = Math.max(24, Math.min(vw - spotLeft - 4, rect.width + pad * 2));
        const spotHeight = Math.max(24, Math.min(vh - spotTop - 4, rect.height + pad * 2));

        spotlight.style.top = `${spotTop}px`;
        spotlight.style.left = `${spotLeft}px`;
        spotlight.style.width = `${spotWidth}px`;
        spotlight.style.height = `${spotHeight}px`;

        // Measure popover AFTER text is updated
        const popRect = popover.getBoundingClientRect();
        const popW = popRect.width || Math.min(336, vw - 20);
        const popH = popRect.height || 170;
        const margin = 10;

        const targetCenterX = spotLeft + spotWidth * 0.5;
        const targetCenterY = spotTop + spotHeight * 0.5;
        const spaceAbove = spotTop;
        const spaceBelow = vh - (spotTop + spotHeight);
        const spaceRight = vw - (spotLeft + spotWidth);
        const spaceLeft = spotLeft;

        let popTop;
        let popLeft;

        // Reset arrow inline offsets
        arrow.style.left = '';
        arrow.style.right = '';
        arrow.style.top = '';
        arrow.style.bottom = '';

        if (spaceBelow >= popH + 22) {
            popTop = Math.min(vh - popH - margin, spotTop + spotHeight + 18);
            popLeft = Math.max(margin, Math.min(vw - popW - margin, targetCenterX - popW * 0.5));
            arrow.className = 'tour-arrow arrow-top';
            arrow.style.left = `${Math.round(Math.max(16, Math.min(popW - 52, targetCenterX - popLeft - 18)))}px`;
        } else if (spaceAbove >= popH + 22) {
            popTop = Math.max(margin, spotTop - popH - 18);
            popLeft = Math.max(margin, Math.min(vw - popW - margin, targetCenterX - popW * 0.5));
            arrow.className = 'tour-arrow arrow-bottom';
            arrow.style.left = `${Math.round(Math.max(16, Math.min(popW - 52, targetCenterX - popLeft - 18)))}px`;
        } else if (spaceRight >= popW + 22) {
            popLeft = Math.min(vw - popW - margin, spotLeft + spotWidth + 18);
            popTop = Math.max(margin, Math.min(vh - popH - margin, targetCenterY - popH * 0.5));
            arrow.className = 'tour-arrow arrow-left';
            arrow.style.top = `${Math.round(Math.max(16, Math.min(popH - 38, targetCenterY - popTop - 11)))}px`;
        } else if (spaceLeft >= popW + 22) {
            popLeft = Math.max(margin, spotLeft - popW - 18);
            popTop = Math.max(margin, Math.min(vh - popH - margin, targetCenterY - popH * 0.5));
            arrow.className = 'tour-arrow arrow-right';
            arrow.style.top = `${Math.round(Math.max(16, Math.min(popH - 38, targetCenterY - popTop - 11)))}px`;
        } else {
            // Very tight viewport fallback: place on the larger vertical side and clamp inside viewport
            popTop = spaceBelow >= spaceAbove
                ? Math.max(margin, Math.min(vh - popH - margin, spotTop + spotHeight + 10))
                : Math.max(margin, spotTop - popH - 10);
            popLeft = Math.max(margin, Math.min(vw - popW - margin, targetCenterX - popW * 0.5));
            arrow.className = 'tour-arrow arrow-none';
        }

        popover.style.top = `${Math.round(popTop)}px`;
        popover.style.left = `${Math.round(popLeft)}px`;
    }

    function goToTourStep(newIndex) {
        if (tourRepositionTimer) {
            window.clearTimeout(tourRepositionTimer);
            tourRepositionTimer = null;
        }
        const steps = getTourSteps();
        if (newIndex < 0 || newIndex >= steps.length) {
            endGuidedTour();
            return;
        }
        tourStepIndex = newIndex;
        const step = steps[tourStepIndex];
        if (typeof step.onEnter === 'function') {
            step.onEnter();
        }
        positionTourStep();
        requestAnimationFrame(() => {
            if (tourActive) positionTourStep();
        });
        // Re-sync once after any staff highlight / scroll / layout settle
        tourRepositionTimer = window.setTimeout(() => {
            tourRepositionTimer = null;
            if (tourActive) positionTourStep();
        }, 160);
    }

    async function startGuidedTour() {
        if (tourIsLoadingDemo) return;
        setTourInviteDismissed();
        const overlay = document.getElementById('tourOverlay');
        if (!overlay) return;

        // Exit viewport full screen if active so mobile/desktop chrome targets are visible
        if (state.viewportFullscreen && dom.viewportFullscreenBtn) {
            dom.viewportFullscreenBtn.click();
        }
        closeMobileSheets();

        const startBtn = document.getElementById('welcomeStartTourBtn');
        const prevBtnHtml = startBtn ? startBtn.innerHTML : null;
        if (!state.scoreLoaded) {
            tourIsLoadingDemo = true;
            if (startBtn) {
                startBtn.disabled = true;
                startBtn.textContent = 'Loading Demo…';
            }
            try {
                await loadTourDemoScoreIfNeeded();
            } finally {
                tourIsLoadingDemo = false;
                if (startBtn) {
                    startBtn.disabled = false;
                    if (prevBtnHtml !== null) startBtn.innerHTML = prevBtnHtml;
                }
            }
        }

        // Keep the full-screen prompt banner out of the way during the guided walkthrough
        state.mobileFsBannerDismissed = true;
        syncMobileUI();
        syncMobileQuickNavPills();

        tourDemoHighlightedPartId = null;
        tourActive = true;
        overlay.hidden = false;
        goToTourStep(0);
    }

    function endGuidedTour() {
        if (tourRepositionTimer) {
            window.clearTimeout(tourRepositionTimer);
            tourRepositionTimer = null;
        }
        tourActive = false;
        const overlay = document.getElementById('tourOverlay');
        if (overlay) overlay.hidden = true;
        const swipePill = document.getElementById('tourSwipeHintPill');
        if (swipePill) swipePill.hidden = true;
        setTourInviteDismissed();
    }

    function initGuidedTourControls() {
        const prevBtn = document.getElementById('tourPrevBtn');
        const nextBtn = document.getElementById('tourNextBtn');
        const skipBtn = document.getElementById('tourSkipBtn');

        if (prevBtn) {
            prevBtn.addEventListener('click', () => goToTourStep(tourStepIndex - 1));
        }
        if (nextBtn) {
            nextBtn.addEventListener('click', () => goToTourStep(tourStepIndex + 1));
        }
        if (skipBtn) {
            skipBtn.addEventListener('click', () => endGuidedTour());
        }

        window.addEventListener('resize', () => {
            if (tourActive) {
                const steps = getTourSteps();
                if (tourStepIndex >= steps.length) tourStepIndex = steps.length - 1;
                positionTourStep();
            }
        });

        document.addEventListener('keydown', (e) => {
            if (!tourActive) return;
            if (e.key === 'Escape') {
                e.preventDefault();
                endGuidedTour();
            } else if (e.key === 'ArrowRight' || e.key === 'Enter') {
                e.preventDefault();
                goToTourStep(tourStepIndex + 1);
            } else if (e.key === 'ArrowLeft') {
                e.preventDefault();
                if (tourStepIndex > 0) goToTourStep(tourStepIndex - 1);
            }
        });
    }
    // ===========================================
    // EVENT LISTENERS
    // ===========================================

    function triggerFolderPicker(e) {
        if (e) e.stopPropagation();
        configureFileInputsForPlatform();
        // Mobile browsers (Android/iOS/DuckDuckGo) expose `webkitdirectory` on <input>, but their native file pickers
        // do not offer a "Use this folder" button and block multi-select when `webkitdirectory` is set.
        // Launch the unfiltered multi-file picker synchronously first inside the user gesture, then show the tip toast.
        if (isMobileBrowserDevice()) {
            if (dom.mobileMultiFileInput) {
                dom.mobileMultiFileInput.value = '';
                dom.mobileMultiFileInput.click();
                window.setTimeout(() => {
                    toast('Open your folder, select your score files (or Select All), then tap Open/Select.', 'info', 4800);
                }, 150);
                return;
            }
        }
        if (dom.folderInput && 'webkitdirectory' in dom.folderInput) {
            dom.folderInput.value = '';
            dom.folderInput.click();
        } else if (dom.mobileMultiFileInput) {
            dom.mobileMultiFileInput.value = '';
            dom.mobileMultiFileInput.click();
            window.setTimeout(() => {
                toast('Your browser does not support folder selection directly — select multiple score files instead.', 'info', 4000);
            }, 150);
        } else if (dom.fileInput) {
            dom.fileInput.value = '';
            dom.fileInput.click();
            window.setTimeout(() => {
                toast('Your browser does not support folder selection directly — pick score files instead.', 'info', 4000);
            }, 150);
        }
    }

    function bindWelcomeScreenActions() {
        const welcomeOpenBtn = document.getElementById('welcomeOpenBtn');
        const welcomeFolderBtn = document.getElementById('welcomeFolderBtn');
        const welcomeStartTourBtn = document.getElementById('welcomeStartTourBtn');

        if (welcomeStartTourBtn) {
            welcomeStartTourBtn.addEventListener('click', (e) => {
                e.stopPropagation();
                startGuidedTour();
            });
        }
        if (welcomeOpenBtn) {
            welcomeOpenBtn.addEventListener('click', triggerSingleFilePicker);
        }
        if (welcomeFolderBtn) {
            welcomeFolderBtn.addEventListener('click', triggerFolderPicker);
        }
        renderScoresFolderUI();
    }

    function resetAppToHome() {
        state.loadGenerationId = (state.loadGenerationId || 0) + 1;
        if (state.isExportingMp3) {
            confirmCancelActiveMp3Export();
        }
        closeCancelMp3ConfirmModal();
        closeImportMarksConflictModal();
        state.auditionSequenceId++;
        clearPendingAuditionTimers();
        if (state.isPlaying) {
            pausePlayback(false);
        }
        if (state.audioInitialized) {
            getToneTransport().stop();
            getToneTransport().ticks = 0;
        }
        cutOffAllInstruments(Tone.now());
        releaseScreenWakeLock();
        closeMobileSheets();
        state.mobileShowAllParts = false;
        state.mobileFsBannerDismissed = false;
        document.body.classList.remove('has-score-loaded', 'mobile-hud-dimmed');
        hidePinnedPlayhead(false);
        disposeToneParts();
        disposePartAudioNodes();
        clearAllNoteHighlights();

        state.osmd = null;
        state.scoreLoaded = false;
        state.scoreTitle = '';
        state.scoreFileBaseName = '';
        state.rawXmlPartMeta = {};
        state.rawXmlTempoEvents = [];
        state.tempoEvents = [];
        state.parts = {};
        state.notes = [];
        state.allScoreNotes = [];
        state.cursorSteps = [];
        state.sourceBarData = [];
        state.barData = [];
        state.metronomeBeats = [];
        state.scoreHasRepeats = false;
        state.repeatsEnabled = false;
        state.repeatPlayCount = 2;
        state.highlightedStaffBands = [];
        state.centeredStaffBands = [];
        state.totalMusicalTicks = 0;
        state.currentTicks = 0;
        state.smoothTicks = 0;
        state.playbackStartTicks = 0;
        state.currentStepIndex = 0;
        state.loopEnabled = false;
        state.melismaTrainerEnabled = false;
        state.savedSections = [];
        state.scoreBookmarks = [];
        state.activeBookmarkIndex = -1;
        state.mobileShowAllParts = false;
        state.mobileFsBannerDismissed = false;
        closeMobileSheets();
        renderScoreBookmarksUI();
        state.loopStartBar = 1;
        state.loopEndBar = 4;
        cancelLoopPickMode();
        state.baseScoreBpm = CONFIG.DEFAULT_BPM;
        state.activeBarBaseBpm = CONFIG.DEFAULT_BPM;
        state.tempoPercent = CONFIG.DEFAULT_TEMPO_PERCENT;
        state.zoom = 1.0;
        state.soundPreset = 'auto';

        if (dom.soundSelect) dom.soundSelect.value = 'auto';
        if (dom.scoresFolderSelect) dom.scoresFolderSelect.value = '';
        if (dom.zoomResetBtn) dom.zoomResetBtn.textContent = '100%';
        if (dom.fileInput) dom.fileInput.value = '';
        if (dom.folderInput) dom.folderInput.value = '';
        if (dom.mobileMultiFileInput) dom.mobileMultiFileInput.value = '';

        if (dom.scoreDisplayArea) {
            dom.scoreDisplayArea.classList.remove('score-loaded');
            dom.scoreDisplayArea.innerHTML = initialWelcomeMarkup;
            dom.scoreDisplayArea.scrollLeft = 0;
            dom.scoreDisplayArea.scrollTop = 0;
            bindWelcomeScreenActions();
        }

        updateScoreTitleUI();
        setScoreControlsEnabled(false);
        syncBatchMp3ButtonState();
        syncLoopInputsUI();
        updateTempoReadoutUI();
        setupTimelineUI();
        renderPartMixerUI();
    }

    function bindEvents() {
        // PYP Brand Logo -> Return to Home Screen (Reset App)
        if (dom.brandHomeBtn) {
            dom.brandHomeBtn.addEventListener('click', () => {
                resetAppToHome();
            });
            dom.brandHomeBtn.addEventListener('keydown', (e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    resetAppToHome();
                }
            });
        }

        // Re-center vertically when the Part Mixer drawer is expanded or collapsed
        const toggleMixerBtn = document.getElementById('togglePartControlsButton');
        if (toggleMixerBtn) {
            toggleMixerBtn.addEventListener('click', () => {
                state._camMetricsCache = null;
                state._pinnedLayoutDirty = true;
                requestAnimationFrame(() => {
                    if (state.scoreLoaded) {
                        syncCursorBoundsToRenderedSystems();
                        updateVerticalCenteringForHighlight(true, 1 / 60, false);
                        updateCameraForTicks(state.isPlaying ? state.smoothTicks : state.currentTicks, 0, !state.isPlaying);
                    }
                });
            });
        }

        // File & Folder Open buttons
        configureFileInputsForPlatform();
        if (dom.loadScoreButton) dom.loadScoreButton.addEventListener('click', triggerSingleFilePicker);
        if (dom.loadFolderButton) dom.loadFolderButton.addEventListener('click', triggerFolderPicker);

        if (dom.fileInput) {
            dom.fileInput.addEventListener('change', (e) => {
                const files = e.target.files ? Array.from(e.target.files) : [];
                if (files.length > 1) {
                    importUserScoreFiles(files);
                } else if (files.length === 1) {
                    if (dom.scoresFolderSelect) dom.scoresFolderSelect.value = '';
                    loadScoreFromFile(files[0]);
                }
                dom.fileInput.value = '';
            });
        }

        if (dom.folderInput) {
            dom.folderInput.addEventListener('change', (e) => {
                const files = e.target.files ? Array.from(e.target.files) : [];
                if (files.length > 0) {
                    importUserScoreFiles(files);
                }
                dom.folderInput.value = '';
            });
        }

        if (dom.mobileMultiFileInput) {
            dom.mobileMultiFileInput.addEventListener('change', (e) => {
                const files = e.target.files ? Array.from(e.target.files) : [];
                if (files.length > 1) {
                    importUserScoreFiles(files);
                } else if (files.length === 1) {
                    if (dom.scoresFolderSelect) dom.scoresFolderSelect.value = '';
                    loadScoreFromFile(files[0]);
                }
                dom.mobileMultiFileInput.value = '';
            });
        }

        if (dom.batchMp3ExportBtn) {
            dom.batchMp3ExportBtn.addEventListener('click', (e) => {
                e.stopPropagation();
                openBatchMp3Modal();
            });
        }

        const closeBatchMp3Btn = document.getElementById('closeBatchMp3ModalBtn');
        const cancelBatchMp3Btn = document.getElementById('cancelBatchMp3Btn');
        const startBatchMp3Btn = document.getElementById('startBatchMp3Btn');
        const batchMp3PartSelect = document.getElementById('batchMp3PartSelect');
        const batchMp3Pitch440Btn = document.getElementById('batchMp3Pitch440Btn');
        const batchMp3Pitch415Btn = document.getElementById('batchMp3Pitch415Btn');
        const batchMp3ModalEl = document.getElementById('batchMp3Modal');

        if (closeBatchMp3Btn) closeBatchMp3Btn.addEventListener('click', closeBatchMp3Modal);
        if (cancelBatchMp3Btn) cancelBatchMp3Btn.addEventListener('click', closeBatchMp3Modal);
        if (startBatchMp3Btn) startBatchMp3Btn.addEventListener('click', runBatchMp3Export);
        if (batchMp3PartSelect) batchMp3PartSelect.addEventListener('change', syncBatchMp3ModalControls);
        if (batchMp3Pitch440Btn) {
            batchMp3Pitch440Btn.addEventListener('click', () => {
                state.batchMp3PitchHz = CONFIG.DEFAULT_PITCH_HZ;
                syncBatchMp3ModalControls();
            });
        }
        if (batchMp3Pitch415Btn) {
            batchMp3Pitch415Btn.addEventListener('click', () => {
                state.batchMp3PitchHz = CONFIG.BAROQUE_PITCH_HZ;
                syncBatchMp3ModalControls();
            });
        }
        if (batchMp3ModalEl) {
            batchMp3ModalEl.addEventListener('click', (e) => {
                if (e.target === batchMp3ModalEl && !state.isBatchExportingMp3) {
                    closeBatchMp3Modal();
                }
            });
        }

        if (dom.scoresFolderSelect) {
            dom.scoresFolderSelect.addEventListener('change', () => {
                const chosenFile = dom.scoresFolderSelect.value;
                if (!chosenFile) return;
                if (chosenFile.startsWith(USER_PLAYLIST_PREFIX)) {
                    loadScoreFromUserPlaylist(chosenFile.slice(USER_PLAYLIST_PREFIX.length));
                } else {
                    loadScoreFromScoresFolder(chosenFile);
                }
            });
        }

        bindWelcomeScreenActions();
        initGuidedTourControls();
        loadUserPlaylistFromDB();
        discoverScoresFolderOverHttp();

        // Cancel MP3 Rendering confirmation splash modal bindings
        const cancelMp3Modal = document.getElementById('cancelMp3Modal');
        const closeCancelMp3ModalBtn = document.getElementById('closeCancelMp3ModalBtn');
        const keepRenderingMp3Btn = document.getElementById('keepRenderingMp3Btn');
        const confirmCancelMp3Btn = document.getElementById('confirmCancelMp3Btn');

        if (closeCancelMp3ModalBtn) closeCancelMp3ModalBtn.addEventListener('click', closeCancelMp3ConfirmModal);
        if (keepRenderingMp3Btn) keepRenderingMp3Btn.addEventListener('click', closeCancelMp3ConfirmModal);
        if (confirmCancelMp3Btn) confirmCancelMp3Btn.addEventListener('click', confirmCancelActiveMp3Export);
        if (cancelMp3Modal) {
            cancelMp3Modal.addEventListener('click', (e) => {
                if (e.target === cancelMp3Modal) closeCancelMp3ConfirmModal();
            });
        }

        // Cancel Folder Import button
        const cancelFolderImportBtn = document.getElementById('cancelFolderImportBtn');
        if (cancelFolderImportBtn) {
            cancelFolderImportBtn.addEventListener('click', () => {
                if (state.isImportingFolder) {
                    state.folderImportCancelled = true;
                }
            });
        }

        // Drag & Drop support (supports single file, multiple files, or whole folders)
        if (window.PYP_UX && typeof window.PYP_UX.initDropZone === 'function') {
            window.PYP_UX.initDropZone(
                (payload, meta = {}) => {
                    if (meta.isBatch && Array.isArray(payload)) {
                        importUserScoreFiles(payload, { isFolder: !!meta.isFolder, fromDropScan: true });
                    } else if (payload) {
                        if (dom.scoresFolderSelect) dom.scoresFolderSelect.value = '';
                        loadScoreFromFile(payload);
                    }
                },
                {
                    onScanStart: (folderName) => {
                        state.isImportingFolder = true;
                        state.folderImportCancelled = false;
                        setFolderUploadButtonsDisabled(true);
                        showFolderImportProgress({
                            title: folderName ? `Scanning "${folderName}"…` : 'Scanning Folder…',
                            stats: 'Scanning files…',
                            fileName: '',
                            percent: null,
                        });
                    },
                    onScanProgress: (scannedCount, fileName) => {
                        showFolderImportProgress({
                            title: 'Scanning Folder…',
                            stats: `Scanned ${scannedCount} ${scannedCount === 1 ? 'file' : 'files'}…`,
                            fileName: fileName || '',
                            percent: null,
                        });
                    },
                    isScanCancelled: () => state.folderImportCancelled,
                    onScanEnd: (wasCancelled) => {
                        state.isImportingFolder = false;
                        state.folderImportCancelled = false;
                        setFolderUploadButtonsDisabled(false);
                        hideFolderImportProgress();
                        if (wasCancelled) {
                            toast('Folder import cancelled.', 'info', 2500);
                        }
                    },
                }
            );
        }

        // Transport Controls
        if (dom.playPauseButton) {
            dom.playPauseButton.addEventListener('click', () => {
                if (state.isPlaying) {
                    pausePlayback(true);
                } else {
                    startPlayback();
                }
            });
        }

        if (dom.stopButton) {
            dom.stopButton.addEventListener('click', stopPlayback);
        }

        if (dom.startButton) {
            dom.startButton.addEventListener('click', rewindToStart);
        }

        if (dom.prevBarButton) {
            dom.prevBarButton.addEventListener('click', () => stepBar(-1));
        }

        if (dom.nextBarButton) {
            dom.nextBarButton.addEventListener('click', () => stepBar(1));
        }

        // Loop Controls
        if (dom.loopToggleButton) {
            dom.loopToggleButton.addEventListener('click', () => {
                if (!state.scoreLoaded || !state.barData.length) return;
                state.loopEnabled = !state.loopEnabled;
                if (state.loopEnabled) {
                    // Default loop to current bar + 3 bars if invalid
                    const currBarNum = getBarNumberAtTicks(state.currentTicks);
                    const maxWritten = Math.max(1, getWrittenBarCount());
                    if (state.loopStartBar < 1 || state.loopEndBar > maxWritten || state.loopEndBar < state.loopStartBar) {
                        state.loopStartBar = currBarNum;
                        state.loopEndBar = Math.min(maxWritten, currBarNum + 3);
                    }
                } else {
                    if (state.melismaTrainerEnabled) {
                        toggleMelismaTrainer(false);
                    }
                    state.loopCustomStartTicks = null;
                    state.loopCustomEndTicks = null;
                    clearLoopNoteAnchorHighlights();
                    cancelLoopPickMode();
                }
                syncLoopInputsUI();
            });
        }

        if (dom.melismaTrainerBtn) {
            dom.melismaTrainerBtn.addEventListener('click', () => {
                if (!state.scoreLoaded) return;
                toggleMelismaTrainer();
            });
        }

        if (dom.saveSectionMarkBtn) {
            dom.saveSectionMarkBtn.addEventListener('click', () => {
                saveCurrentLoopAsDifficultSection();
            });
        }

        if (dom.shareSavedSectionsBtn) {
            dom.shareSavedSectionsBtn.addEventListener('click', () => {
                copyShareableSavedSectionsLink();
            });
        }

        if (dom.clearAllSectionsBtn) {
            dom.clearAllSectionsBtn.addEventListener('click', () => {
                clearAllSavedSectionsForCurrentScore();
            });
        }

        const importMarksModal = document.getElementById('importMarksModal');
        const closeImportMarksModalBtn = document.getElementById('closeImportMarksModalBtn');
        const combineImportMarksBtn = document.getElementById('combineImportMarksBtn');
        const replaceImportMarksBtn = document.getElementById('replaceImportMarksBtn');

        if (closeImportMarksModalBtn) closeImportMarksModalBtn.addEventListener('click', closeImportMarksConflictModal);
        if (combineImportMarksBtn) {
            combineImportMarksBtn.addEventListener('click', () => {
                const incoming = state.pendingConflictMarks;
                closeImportMarksConflictModal();
                if (incoming) commitImportedUrlSections(incoming, 'combine');
            });
        }
        if (replaceImportMarksBtn) {
            replaceImportMarksBtn.addEventListener('click', () => {
                const incoming = state.pendingConflictMarks;
                closeImportMarksConflictModal();
                if (incoming) commitImportedUrlSections(incoming, 'replace');
            });
        }
        if (importMarksModal) {
            importMarksModal.addEventListener('click', (e) => {
                if (e.target === importMarksModal) closeImportMarksConflictModal();
            });
        }

        window.addEventListener('hashchange', checkUrlHashForSharedSectionsOnStartup);
        checkUrlHashForSharedSectionsOnStartup();

        if (dom.loopPickScoreBtn) {
            dom.loopPickScoreBtn.addEventListener('click', () => {
                if (!state.scoreLoaded || !state.barData.length) return;
                if (state.loopPickMode) {
                    cancelLoopPickMode();
                } else {
                    state.loopPickMode = 'awaiting-start';
                    state.loopPickSource = 'button';
                    state.loopPickAnchor = null;
                    state.loopPickAnchorBar = null;
                    syncLoopPickBannerUI();
                }
            });
        }

        if (dom.loopPickCancelBtn) {
            dom.loopPickCancelBtn.addEventListener('click', (e) => {
                e.stopPropagation();
                cancelLoopPickMode();
            });
        }

        if (dom.activeLoopSaveBtn) {
            dom.activeLoopSaveBtn.addEventListener('click', (e) => {
                e.stopPropagation();
                saveCurrentLoopAsDifficultSection();
            });
        }

        if (dom.activeLoopExitBtn) {
            dom.activeLoopExitBtn.addEventListener('click', (e) => {
                e.stopPropagation();
                exitActiveLoop({ showToast: true });
            });
        }

        const handleLoopRangeChange = () => {
            const maxBar = Math.max(1, getWrittenBarCount());
            let s = parseInt(dom.loopStartInput.value, 10) || 1;
            let e = parseInt(dom.loopEndInput.value, 10) || maxBar;
            s = Math.max(1, Math.min(maxBar, s));
            e = Math.max(s, Math.min(maxBar, e));
            state.loopStartBar = s;
            state.loopEndBar = e;
            state.loopCustomStartTicks = null;
            state.loopCustomEndTicks = null;
            clearLoopNoteAnchorHighlights();
            syncLoopInputsUI();
        };

        if (dom.loopStartInput) dom.loopStartInput.addEventListener('change', handleLoopRangeChange);
        if (dom.loopEndInput) dom.loopEndInput.addEventListener('change', handleLoopRangeChange);

        // Score Repeats Toggle & Count Selector
        if (dom.repeatToggleButton) {
            dom.repeatToggleButton.addEventListener('click', () => {
                if (!state.scoreLoaded || !state.scoreHasRepeats) return;
                if (state.isExportingMp3) {
                    toast('Wait for MP3 export to finish (or cancel it) before changing repeats', 'info', 2600);
                    return;
                }
                state.repeatsEnabled = !state.repeatsEnabled;
                applyRepeatPlaybackSettings({ announce: true });
            });
        }

        if (dom.repeatCountSelect) {
            dom.repeatCountSelect.addEventListener('change', () => {
                if (!state.scoreLoaded || !state.scoreHasRepeats) return;
                if (state.isExportingMp3) {
                    toast('Wait for MP3 export to finish (or cancel it) before changing repeats', 'info', 2600);
                    syncRepeatControlsUI();
                    return;
                }
                const nextCount = Math.max(2, Math.min(8, parseInt(dom.repeatCountSelect.value, 10) || 2));
                state.repeatPlayCount = nextCount;
                if (!state.repeatsEnabled) {
                    state.repeatsEnabled = true;
                }
                applyRepeatPlaybackSettings({ announce: true });
            });
        }

        // Metronome Toggle
        if (dom.metronomeToggleButton) {
            dom.metronomeToggleButton.addEventListener('click', () => {
                state.metronomeEnabled = !state.metronomeEnabled;
                dom.metronomeToggleButton.classList.toggle('active', state.metronomeEnabled);
                dom.metronomeToggleButton.setAttribute('aria-pressed', String(state.metronomeEnabled));
                syncMobileUI();
            });
        }

        // Auto-Skip Empty Bars Toggle (for highlighted part)
        if (dom.autoSkipRestsToggleButton) {
            dom.autoSkipRestsToggleButton.addEventListener('click', () => {
                state.autoSkipRestsEnabled = !state.autoSkipRestsEnabled;
                state.lastAutoSkipTime = 0;
                dom.autoSkipRestsToggleButton.classList.toggle('active', state.autoSkipRestsEnabled);
                dom.autoSkipRestsToggleButton.setAttribute('aria-pressed', String(state.autoSkipRestsEnabled));
                updateActiveMultiRestSkipVisibility(true);
                syncMobileUI();

            });
        }

        // View Mode Segmented Switch (Continuous vs Page)
        const setViewMode = (continuous) => {
            if (state.continuousScrollMode === continuous) return;
            state.continuousScrollMode = continuous;
            if (dom.viewContinuousBtn) dom.viewContinuousBtn.classList.toggle('active', continuous);
            if (dom.viewPageBtn) dom.viewPageBtn.classList.toggle('active', !continuous);
            syncMobileUI();
            if (state.scoreLoaded) {
                reRenderScorePreservingState();
            }
        };

        if (dom.viewContinuousBtn) dom.viewContinuousBtn.addEventListener('click', () => setViewMode(true));
        if (dom.viewPageBtn) dom.viewPageBtn.addEventListener('click', () => setViewMode(false));

        // Zoom Controls (supports button steps, keyboard shortcuts, and 2-finger pinch focal zoom)
        const setZoom = (newZoom, options = {}) => {
            const { fineGrain = false, focalClientX = null, focalClientY = null } = options;
            const factor = fineGrain ? 100 : 100;
            const clamped = Math.round(Math.max(CONFIG.MIN_ZOOM, Math.min(CONFIG.MAX_ZOOM, newZoom)) * factor) / factor;
            if (clamped === state.zoom) return;

            const box = dom.scoreDisplayArea;
            const track = box ? box.querySelector('.osmd-score-track') : null;
            const prevZoom = state.zoom;
            const prevEffZoom = getEffectiveOsmdZoom();
            const scaleRatio = prevZoom > 0 ? (clamped / prevZoom) : 1;

            let focalViewportX = null;
            let focalViewportY = null;
            let prevInnerX = null;
            let prevInnerY = null;

            if (box && track && state.scoreLoaded && typeof focalClientX === 'number' && typeof focalClientY === 'number') {
                const rect = box.getBoundingClientRect();
                focalViewportX = focalClientX - rect.left;
                focalViewportY = focalClientY - rect.top;
                const prevPadTop = parseFloat(track.style.paddingTop) || 0;
                prevInnerX = Math.max(0, (box.scrollLeft + focalViewportX) - (state.continuousPadX || 0));
                prevInnerY = Math.max(0, (box.scrollTop + focalViewportY) - prevPadTop);
            }

            state.zoom = clamped;
            const newEffZoom = getEffectiveOsmdZoom();
            if (dom.zoomResetBtn) dom.zoomResetBtn.textContent = `${Math.round(state.zoom * 100)}%`;
            syncMobileUI();
            if (state.scoreLoaded) {
                if (state._pageZoomReflowTimer) {
                    window.clearTimeout(state._pageZoomReflowTimer);
                    state._pageZoomReflowTimer = null;
                }
                applyFastVectorZoom(prevEffZoom, newEffZoom);

                if (!state.continuousScrollMode) {
                    // In Page View, immediately re-wrap systems to fit cleanly inside the visible viewport at the new zoom level!
                    state._pageZoomReflowTimer = window.setTimeout(() => {
                        state._pageZoomReflowTimer = null;
                        if (state.scoreLoaded && !state.continuousScrollMode) {
                            reRenderScorePreservingState();
                        }
                    }, 90);
                } else if (box && track && focalViewportX !== null && focalViewportY !== null) {
                    // Preserve user's pinch focal point after vector zoom in Continuous View
                    const hasCenteredPart = state.centeredStaffBands && state.centeredStaffBands.length > 0;
                    if (!hasCenteredPart && prevInnerY !== null) {
                        const newPadTop = parseFloat(track.style.paddingTop) || 0;
                        const maxScrollY = Math.max(0, box.scrollHeight - box.clientHeight);
                        box.scrollTop = Math.max(0, Math.min(maxScrollY, Math.round((newPadTop + prevInnerY * scaleRatio) - focalViewportY)));
                    }
                    if (!state.isPlaying && prevInnerX !== null) {
                        const maxScrollX = Math.max(0, box.scrollWidth - box.clientWidth);
                        box.scrollLeft = Math.max(0, Math.min(maxScrollX, Math.round(((state.continuousPadX || 0) + prevInnerX * scaleRatio) - focalViewportX)));
                        state.cameraScrollX = box.scrollLeft;
                        state.isCameraGliding = true;
                    }
                }
            }
        };

        if (dom.zoomOutBtn) dom.zoomOutBtn.addEventListener('click', () => setZoom(state.zoom - CONFIG.ZOOM_STEP));
        if (dom.zoomInBtn) dom.zoomInBtn.addEventListener('click', () => setZoom(state.zoom + CONFIG.ZOOM_STEP));
        if (dom.zoomResetBtn) dom.zoomResetBtn.addEventListener('click', () => setZoom(1.0));

        // Concert Pitch Switch (A=440Hz / A=415Hz — Live Acoustic Pitch!)
        const setConcertPitch = (hz) => {
            state.concertPitchHz = hz;
            if (dom.a440Button) dom.a440Button.classList.toggle('active', hz === CONFIG.DEFAULT_PITCH_HZ);
            if (dom.a415Button) dom.a415Button.classList.toggle('active', hz === CONFIG.BAROQUE_PITCH_HZ);
            syncMobileUI();
        };

        if (dom.a440Button) dom.a440Button.addEventListener('click', () => setConcertPitch(CONFIG.DEFAULT_PITCH_HZ));
        if (dom.a415Button) dom.a415Button.addEventListener('click', () => setConcertPitch(CONFIG.BAROQUE_PITCH_HZ));

        // Fullscreen Modes:
        // 1. Score Viewport Full Screen (expands #scoreWorkspace edge-to-edge, hiding toolbars with a floating HUD)
        // 2. App Full Screen (uses browser Fullscreen API to run the entire PYP app full screen)
        const syncViewportFullscreenUI = () => {
            const active = Boolean(state.viewportFullscreen);
            document.body.classList.toggle('viewport-fullscreen', active);

            if (dom.viewportFullscreenBtn) {
                dom.viewportFullscreenBtn.classList.toggle('active', active);
                dom.viewportFullscreenBtn.setAttribute('aria-pressed', String(active));
                const exp = dom.viewportFullscreenBtn.querySelector('.icon-vp-expand');
                const col = dom.viewportFullscreenBtn.querySelector('.icon-vp-collapse');
                if (exp) exp.hidden = active;
                if (col) col.hidden = !active;
                dom.viewportFullscreenBtn.title = active
                    ? 'Exit Score Viewport Full Screen (V / Esc)'
                    : 'Score Viewport Full Screen (V)';
            }

            if (dom.viewportFloatingHud) {
                dom.viewportFloatingHud.hidden = !state.scoreLoaded && !active;
            }
            if (dom.viewportFloatingPlayBtn) {
                dom.viewportFloatingPlayBtn.hidden = !active || !state.scoreLoaded;
            }
            if (dom.viewportFloatingFsBtn) {
                const exp = dom.viewportFloatingFsBtn.querySelector('.icon-vp-expand');
                const col = dom.viewportFloatingFsBtn.querySelector('.icon-vp-collapse');
                if (exp) exp.hidden = active;
                if (col) col.hidden = !active;
                dom.viewportFloatingFsBtn.title = active
                    ? 'Exit Score Full Screen (V / Esc)'
                    : 'Score Full Screen (V)';
            }
            if (dom.viewportFloatingFsLabel) {
                dom.viewportFloatingFsLabel.textContent = active
                    ? (isMobileViewport() ? 'Exit' : 'Exit Full')
                    : 'Score Full';
            }
            syncMobileUI();
            syncMobileHudAutoFade();

            state._camMetricsCache = null;
            state._pinnedLayoutDirty = true;
            requestAnimationFrame(() => {
                renderBarTickMarks();
                updateLoopTrackHighlight();
                if (state.scoreLoaded && dom.scoreDisplayArea) {
                    if (state.continuousScrollMode) {
                        updateContinuousHorizontalPadding(false);
                        syncCursorBoundsToRenderedSystems();
                        updateVerticalCenteringForHighlight(true, 1 / 60, false);
                        updateCameraForTicks(state.isPlaying ? state.smoothTicks : state.currentTicks, 0, true);
                    } else {
                        reRenderScorePreservingState();
                    }
                }
            });
        };

        const toggleViewportFullscreen = (forceState) => {
            const nextState = typeof forceState === 'boolean' ? forceState : !state.viewportFullscreen;
            if (Boolean(state.viewportFullscreen) === nextState) return;
            state.viewportFullscreen = nextState;
            if (!nextState) clearMobileFsHudToastLift();
            syncViewportFullscreenUI();
        };

        const getNativeFullscreenElement = () =>
            document.fullscreenElement ||
            document.webkitFullscreenElement ||
            document.msFullscreenElement ||
            null;

        let mobileFsToastClearTimer = null;
        const clearMobileFsHudToastLift = () => {
            if (mobileFsToastClearTimer) {
                window.clearTimeout(mobileFsToastClearTimer);
                mobileFsToastClearTimer = null;
            }
            document.body.classList.remove('mobile-fs-toast-clear');
        };

        const liftMobileFsHudForBrowserToast = (durationMs = 4200) => {
            if (!state.viewportFullscreen) return;
            if (!isMobileViewport() && !isMobileAudioPlatform()) return;
            document.body.classList.add('mobile-fs-toast-clear');
            if (mobileFsToastClearTimer) {
                window.clearTimeout(mobileFsToastClearTimer);
            }
            mobileFsToastClearTimer = window.setTimeout(() => {
                mobileFsToastClearTimer = null;
                document.body.classList.remove('mobile-fs-toast-clear');
            }, durationMs);
        };

        const syncAppFullscreenUI = () => {
            const isFs = Boolean(getNativeFullscreenElement());
            if (dom.appFullscreenBtn) {
                dom.appFullscreenBtn.classList.toggle('active', isFs);
                dom.appFullscreenBtn.setAttribute('aria-pressed', String(isFs));
                const enterIcon = dom.appFullscreenBtn.querySelector('.icon-fs-enter');
                const exitIcon = dom.appFullscreenBtn.querySelector('.icon-fs-exit');
                if (enterIcon) enterIcon.hidden = isFs;
                if (exitIcon) exitIcon.hidden = !isFs;
                dom.appFullscreenBtn.title = isFs
                    ? 'Exit App Full Screen (F)'
                    : 'App Full Screen (F)';
            }
            if (isFs && state.viewportFullscreen) {
                liftMobileFsHudForBrowserToast(4200);
            } else if (!isFs) {
                clearMobileFsHudToastLift();
            }
        };

        const toggleAppFullscreen = async () => {
            const root = document.documentElement;
            const currentFs = getNativeFullscreenElement();
            try {
                if (!currentFs) {
                    if (typeof root.requestFullscreen === 'function') {
                        await root.requestFullscreen();
                    } else if (typeof root.webkitRequestFullscreen === 'function') {
                        root.webkitRequestFullscreen();
                    } else {
                        // iOS iPhone Safari fallback where Fullscreen API is unavailable on documentElement
                        toggleViewportFullscreen();
                        return;
                    }
                } else {
                    if (typeof document.exitFullscreen === 'function') {
                        await document.exitFullscreen();
                    } else if (typeof document.webkitExitFullscreen === 'function') {
                        document.webkitExitFullscreen();
                    }
                }
            } catch (_) {
                toggleViewportFullscreen();
            }
            syncAppFullscreenUI();
        };

        if (dom.viewportFullscreenBtn) {
            dom.viewportFullscreenBtn.addEventListener('click', () => toggleViewportFullscreen());
        }
        if (dom.viewportFloatingFsBtn) {
            dom.viewportFloatingFsBtn.addEventListener('click', (e) => {
                e.stopPropagation();
                toggleViewportFullscreen();
            });
        }
        if (dom.viewportFloatingPlayBtn) {
            dom.viewportFloatingPlayBtn.addEventListener('click', (e) => {
                e.stopPropagation();
                if (!state.scoreLoaded) return;
                if (state.isPlaying) {
                    pausePlayback(true);
                } else {
                    startPlayback();
                }
            });
        }
        if (dom.appFullscreenBtn) {
            dom.appFullscreenBtn.addEventListener('click', () => toggleAppFullscreen());
        }

        document.addEventListener('fullscreenchange', syncAppFullscreenUI);
        document.addEventListener('webkitfullscreenchange', syncAppFullscreenUI);

        // Unified Navigation Slider (Single clean listener set — ZERO duplicates, ZERO freezing!)
        if (dom.navigationSlider) {
            let dragJustEnded = false;
            const dragKnobEl = document.getElementById('navSliderDragKnob');

            const updateNavDragKnob = (ticks) => {
                if (!dragKnobEl || !state.scoreLoaded || state.totalMusicalTicks <= 0) return;
                const frac = Math.max(0, Math.min(1, ticks / state.totalMusicalTicks));
                dragKnobEl.style.left = `calc(8px + (100% - 16px) * ${frac.toFixed(5)})`;
                dragKnobEl.textContent = String(getBarNumberAtTicks(ticks));
                dragKnobEl.hidden = false;
            };

            const hideNavDragKnob = () => {
                if (dragKnobEl) dragKnobEl.hidden = true;
                if (dom.sliderWithTicks) dom.sliderWithTicks.classList.remove('is-dragging');
                document.documentElement.classList.remove('is-bar-slider-dragging');
                document.body.classList.remove('is-bar-slider-dragging');
            };

            const beginDrag = (e) => {
                if (!state.scoreLoaded || state.isSliderDragging) return;
                // Apply cursor-hide & knob state synchronously before any audio/layout work
                document.documentElement.classList.add('is-bar-slider-dragging');
                document.body.classList.add('is-bar-slider-dragging');
                if (dom.sliderWithTicks) dom.sliderWithTicks.classList.add('is-dragging');
                if (dom.sliderHoverTooltip) dom.sliderHoverTooltip.hidden = true;

                dragJustEnded = false;
                state.isSliderDragging = true;
                state.wasPlayingBeforeDrag = state.isPlaying;
                if (state.isPlaying) {
                    pausePlayback(false);
                }

                let initialTicks = parseFloat(dom.navigationSlider.value) || 0;
                if (e && typeof e.clientX === 'number' && state.totalMusicalTicks > 0) {
                    const rect = dom.navigationSlider.getBoundingClientRect();
                    const usableW = Math.max(1, rect.width - 16);
                    const relX = Math.max(0, Math.min(usableW, e.clientX - rect.left - 8));
                    initialTicks = (relX / usableW) * state.totalMusicalTicks;
                }
                updateNavDragKnob(initialTicks);
            };

            const endDrag = () => {
                if (!state.isSliderDragging) return;
                state.isSliderDragging = false;
                dragJustEnded = true;
                hideNavDragKnob();
                window.setTimeout(() => { dragJustEnded = false; }, 0);

                const targetTicks = parseFloat(dom.navigationSlider.value) || 0;
                const shouldResume = state.wasPlayingBeforeDrag;
                state.wasPlayingBeforeDrag = false;

                seekToTicks(targetTicks, { snapScroll: true, keepPlaying: false });
                if (shouldResume) {
                    startPlayback();
                }
            };

            dom.navigationSlider.addEventListener('pointerdown', beginDrag);

            // Live lightweight bar preview + instant cursor preview while dragging
            dom.navigationSlider.addEventListener('input', () => {
                if (!state.scoreLoaded) return;
                const targetTicks = parseFloat(dom.navigationSlider.value) || 0;
                if (dom.currentTimeDisplay) {
                    dom.currentTimeDisplay.textContent = formatBarReadout(targetTicks);
                }
                if (state.isSliderDragging) {
                    if (dom.sliderHoverTooltip) dom.sliderHoverTooltip.hidden = true;
                    updateNavDragKnob(targetTicks);
                }
                // Move cursor cleanly on drag without audio glitches
                const targetStep = getStepIndexAtTicks(targetTicks);
                moveCursorToStep(targetStep);
                updateCameraForTicks(targetTicks, 0, true);
            });

            dom.navigationSlider.addEventListener('change', () => {
                if (state.isSliderDragging) {
                    endDrag();
                } else if (!dragJustEnded && state.scoreLoaded) {
                    // Handles keyboard changes on focused range slider
                    const targetTicks = parseFloat(dom.navigationSlider.value) || 0;
                    seekToTicks(targetTicks, { snapScroll: true, keepPlaying: state.isPlaying });
                }
            });

            window.addEventListener('pointerup', () => {
                if (state.isSliderDragging) endDrag();
            });
            window.addEventListener('pointercancel', () => {
                if (state.isSliderDragging) endDrag();
            });
            window.addEventListener('blur', () => {
                if (state.isSliderDragging) endDrag();
            });

            // Hover Bar Preview Tooltip (only when hovering, never while dragging!)
            if (dom.sliderWithTicks && dom.sliderHoverTooltip) {
                dom.navigationSlider.addEventListener('mousemove', (e) => {
                    if (state.isSliderDragging) {
                        dom.sliderHoverTooltip.hidden = true;
                        return;
                    }
                    if (!state.scoreLoaded || !state.barData.length || state.totalMusicalTicks <= 0) return;
                    const rect = dom.navigationSlider.getBoundingClientRect();
                    const usableW = Math.max(1, rect.width - 16);
                    const relX = Math.max(0, Math.min(usableW, e.clientX - rect.left - 8));
                    const frac = relX / usableW;
                    const hoverTicks = frac * state.totalMusicalTicks;
                    dom.sliderHoverTooltip.textContent = formatBarReadout(hoverTicks);
                    dom.sliderHoverTooltip.style.left = `${8 + relX}px`;
                    dom.sliderHoverTooltip.hidden = false;
                });

                dom.navigationSlider.addEventListener('mouseleave', () => {
                    dom.sliderHoverTooltip.hidden = true;
                });
            }
        }

        // Click on Score to Jump Cursor + Two-Finger Pinch-to-Zoom in Mobile/Touch Viewport
        if (dom.scoreDisplayArea) {
            dom.scoreDisplayArea.addEventListener('scroll', () => {
                state._cachedBoxScrollTop = dom.scoreDisplayArea.scrollTop;
            }, { passive: true });
            let pointerDownPos = null;
            let pinchActive = false;
            let pinchStartDist = 0;
            let pinchStartZoom = 1.0;
            let pinchPreviewZoom = 1.0;
            let pinchMidClientX = 0;
            let pinchMidClientY = 0;
            let pinchOriginX = 0;
            let pinchOriginY = 0;
            let lastPinchEndTime = 0;

            const isInteractiveWelcomeTarget = (target) => {
                if (!target || typeof target.closest !== 'function') return false;
                return Boolean(target.closest('#scorePlaceholder, .empty-state, .score-loading-state, .score-error-state, button, a, input, select'));
            };

            const getTouchDistance = (t0, t1) => Math.hypot(t1.clientX - t0.clientX, t1.clientY - t0.clientY);

            dom.scoreDisplayArea.addEventListener('touchstart', (e) => {
                if (!state.scoreLoaded || e.touches.length !== 2) return;
                const d = getTouchDistance(e.touches[0], e.touches[1]);
                if (d < 12) return;

                e.preventDefault();
                pointerDownPos = null;
                pinchActive = true;
                pinchStartDist = d;
                pinchStartZoom = state.zoom;
                pinchPreviewZoom = state.zoom;
                pinchMidClientX = (e.touches[0].clientX + e.touches[1].clientX) * 0.5;
                pinchMidClientY = (e.touches[0].clientY + e.touches[1].clientY) * 0.5;

                const box = dom.scoreDisplayArea;
                const track = box.querySelector('.osmd-score-track');
                const rect = box.getBoundingClientRect();
                pinchOriginX = (pinchMidClientX - rect.left) + box.scrollLeft;
                pinchOriginY = (pinchMidClientY - rect.top) + box.scrollTop;

                if (track) {
                    track.style.transformOrigin = `${pinchOriginX.toFixed(1)}px ${pinchOriginY.toFixed(1)}px`;
                    track.style.willChange = 'transform';
                }
            }, { passive: false });

            dom.scoreDisplayArea.addEventListener('touchmove', (e) => {
                if (!pinchActive || !state.scoreLoaded || e.touches.length !== 2) return;
                e.preventDefault();

                const d = getTouchDistance(e.touches[0], e.touches[1]);
                if (d < 8 || pinchStartDist <= 0) return;

                pinchMidClientX = (e.touches[0].clientX + e.touches[1].clientX) * 0.5;
                pinchMidClientY = (e.touches[0].clientY + e.touches[1].clientY) * 0.5;

                const rawZoom = pinchStartZoom * (d / pinchStartDist);
                pinchPreviewZoom = Math.max(CONFIG.MIN_ZOOM, Math.min(CONFIG.MAX_ZOOM, rawZoom));
                const liveScale = pinchPreviewZoom / state.zoom;

                const track = dom.scoreDisplayArea.querySelector('.osmd-score-track');
                if (track) {
                    track.style.transform = `scale(${liveScale.toFixed(4)})`;
                }
                if (dom.zoomResetBtn) {
                    dom.zoomResetBtn.textContent = `${Math.round(pinchPreviewZoom * 100)}%`;
                }
            }, { passive: false });

            const finishPinchGesture = (e) => {
                if (!pinchActive) return;
                if (e && e.touches && e.touches.length >= 2) return;

                pinchActive = false;
                pointerDownPos = null;
                lastPinchEndTime = performance.now();

                const track = dom.scoreDisplayArea.querySelector('.osmd-score-track');
                if (track) {
                    track.style.transform = '';
                    track.style.transformOrigin = '';
                    track.style.willChange = '';
                }

                const finalZoom = Math.round(pinchPreviewZoom * 100) / 100;
                if (Math.abs(finalZoom - state.zoom) >= 0.02) {
                    setZoom(finalZoom, {
                        fineGrain: true,
                        focalClientX: pinchMidClientX,
                        focalClientY: pinchMidClientY,
                    });
                } else if (dom.zoomResetBtn) {
                    dom.zoomResetBtn.textContent = `${Math.round(state.zoom * 100)}%`;
                }
            };

            dom.scoreDisplayArea.addEventListener('touchend', finishPinchGesture);
            dom.scoreDisplayArea.addEventListener('touchcancel', finishPinchGesture);

            // Trackpad / touchscreen Ctrl+Wheel pinch zoom inside the score viewport
            let wheelZoomTimer = null;
            let wheelPreviewZoom = null;
            dom.scoreDisplayArea.addEventListener('wheel', (e) => {
                if (!state.scoreLoaded || !e.ctrlKey) return;
                e.preventDefault();

                const baseZoom = wheelPreviewZoom !== null ? wheelPreviewZoom : state.zoom;
                const factor = Math.exp(-e.deltaY * 0.0045);
                wheelPreviewZoom = Math.max(CONFIG.MIN_ZOOM, Math.min(CONFIG.MAX_ZOOM, baseZoom * factor));

                const box = dom.scoreDisplayArea;
                const track = box.querySelector('.osmd-score-track');
                const rect = box.getBoundingClientRect();
                const originX = (e.clientX - rect.left) + box.scrollLeft;
                const originY = (e.clientY - rect.top) + box.scrollTop;
                const liveScale = wheelPreviewZoom / state.zoom;

                if (track) {
                    track.style.transformOrigin = `${originX.toFixed(1)}px ${originY.toFixed(1)}px`;
                    track.style.transform = `scale(${liveScale.toFixed(4)})`;
                }
                if (dom.zoomResetBtn) {
                    dom.zoomResetBtn.textContent = `${Math.round(wheelPreviewZoom * 100)}%`;
                }

                const clientX = e.clientX;
                const clientY = e.clientY;
                window.clearTimeout(wheelZoomTimer);
                wheelZoomTimer = window.setTimeout(() => {
                    const targetZoom = wheelPreviewZoom;
                    wheelPreviewZoom = null;
                    if (track) {
                        track.style.transform = '';
                        track.style.transformOrigin = '';
                    }
                    if (targetZoom !== null) {
                        setZoom(targetZoom, {
                            fineGrain: true,
                            focalClientX: clientX,
                            focalClientY: clientY,
                        });
                    }
                }, 140);
            }, { passive: false });

            let longPressTimer = null;
            let longPressTriggered = false;
            let mousePanCandidate = false;
            let mousePanMoved = false;
            let mousePanPointerId = null;
            let mousePanStartX = 0;
            let mousePanStartY = 0;
            let mousePanStartScrollLeft = 0;
            let mousePanStartScrollTop = 0;
            let suppressNextScoreClick = false;

            const clearLongPressTimer = () => {
                if (longPressTimer) {
                    window.clearTimeout(longPressTimer);
                    longPressTimer = null;
                }
            };

            const endMousePan = (e) => {
                if (!mousePanCandidate && !mousePanMoved) return;
                const didMove = mousePanMoved;
                const pid = mousePanPointerId;
                mousePanCandidate = false;
                mousePanMoved = false;
                mousePanPointerId = null;
                state.isUserPanningScore = false;
                dom.scoreDisplayArea.classList.remove('is-panning');
                if (pid !== null && typeof dom.scoreDisplayArea.releasePointerCapture === 'function') {
                    try {
                        if (dom.scoreDisplayArea.hasPointerCapture(pid)) {
                            dom.scoreDisplayArea.releasePointerCapture(pid);
                        }
                    } catch (_) { /* ignore */ }
                }
                if (didMove) {
                    suppressNextScoreClick = true;
                    window.setTimeout(() => { suppressNextScoreClick = false; }, 0);
                }
            };

            // Prevent accidental native text selection (lyrics/titles turning blue) or ghost-dragging inside loaded scores
            dom.scoreDisplayArea.addEventListener('selectstart', (e) => {
                if (state.scoreLoaded && !isInteractiveWelcomeTarget(e.target)) {
                    e.preventDefault();
                }
            });
            dom.scoreDisplayArea.addEventListener('dragstart', (e) => {
                if (state.scoreLoaded) {
                    e.preventDefault();
                }
            });

            dom.scoreDisplayArea.addEventListener('pointerdown', (e) => {
                clearLongPressTimer();
                longPressTriggered = false;
                if (pinchActive || (performance.now() - lastPinchEndTime) < 350) {
                    pointerDownPos = null;
                    return;
                }
                if (!state.scoreLoaded || isInteractiveWelcomeTarget(e.target)) {
                    pointerDownPos = null;
                    return;
                }

                // Do not hijack clicks on the native horizontal or vertical scrollbar tracks
                const box = dom.scoreDisplayArea;
                const rect = box.getBoundingClientRect();
                const onVerticalScrollbar = e.clientX >= rect.left + box.clientWidth;
                const onHorizontalScrollbar = e.clientY >= rect.top + box.clientHeight;
                if (onVerticalScrollbar || onHorizontalScrollbar) {
                    pointerDownPos = null;
                    return;
                }

                pointerDownPos = { x: e.clientX, y: e.clientY };

                // Desktop mouse grab-and-drag panning (primary button, without Shift which is reserved for A-B loop)
                if (e.pointerType === 'mouse' && e.button === 0) {
                    // Prevent native browser text/SVG selection on drag or rapid clicks
                    e.preventDefault();
                    if (!e.shiftKey) {
                        mousePanCandidate = true;
                        mousePanMoved = false;
                        mousePanPointerId = e.pointerId;
                        mousePanStartX = e.clientX;
                        mousePanStartY = e.clientY;
                        mousePanStartScrollLeft = box.scrollLeft;
                        mousePanStartScrollTop = box.scrollTop;
                    }
                    return;
                }

                // Mobile / touch Long-Press (~420ms) on any note/bar sets Loop Start (A) and arms next tap for End (B)
                if (e.pointerType === 'touch' || e.pointerType === 'pen') {
                    const startX = e.clientX;
                    const startY = e.clientY;
                    const targetEl = e.target;
                    longPressTimer = window.setTimeout(() => {
                        longPressTimer = null;
                        if (pinchActive || !pointerDownPos) return;
                        const innerForCheck = box.querySelector('.osmd-score-inner') || box;
                        const onStaveNote = typeof targetEl?.closest === 'function' && Boolean(targetEl.closest('g.vf-stavenote'));
                        if (!onStaveNote && !findRenderedStaffSystemAtPoint(innerForCheck, startX, startY)) {
                            return;
                        }
                        longPressTriggered = true;
                        pointerDownPos = null;
                        try {
                            if (typeof navigator.vibrate === 'function') {
                                navigator.vibrate(18);
                            }
                        } catch (_) { /* ignore */ }
                        handleScoreClick({ clientX: startX, clientY: startY, target: targetEl, shiftKey: false }, { forceLoopPick: true });
                    }, 420);
                }
            });

            dom.scoreDisplayArea.addEventListener('pointermove', (e) => {
                if (mousePanCandidate && e.pointerId === mousePanPointerId) {
                    const dx = e.clientX - mousePanStartX;
                    const dy = e.clientY - mousePanStartY;
                    if (!mousePanMoved && Math.hypot(dx, dy) > 6) {
                        mousePanMoved = true;
                        state.isUserPanningScore = true;
                        dom.scoreDisplayArea.classList.add('is-panning');
                        if (typeof dom.scoreDisplayArea.setPointerCapture === 'function') {
                            try { dom.scoreDisplayArea.setPointerCapture(e.pointerId); } catch (_) { /* ignore */ }
                        }
                    }
                    if (mousePanMoved) {
                        const box = dom.scoreDisplayArea;
                        box.scrollLeft = mousePanStartScrollLeft - dx;
                        box.scrollTop = mousePanStartScrollTop - dy;
                        state.cameraScrollX = box.scrollLeft;
                        state.isCameraGliding = true;
                    }
                    return;
                }

                if (!longPressTimer || !pointerDownPos) return;
                if (Math.hypot(e.clientX - pointerDownPos.x, e.clientY - pointerDownPos.y) > 12) {
                    clearLongPressTimer();
                }
            });

            dom.scoreDisplayArea.addEventListener('pointerup', (e) => {
                clearLongPressTimer();
                endMousePan(e);
            });
            dom.scoreDisplayArea.addEventListener('pointercancel', (e) => {
                clearLongPressTimer();
                endMousePan(e);
            });
            dom.scoreDisplayArea.addEventListener('lostpointercapture', (e) => {
                clearLongPressTimer();
                endMousePan(e);
            });

            dom.scoreDisplayArea.addEventListener('click', (e) => {
                clearLongPressTimer();
                if (suppressNextScoreClick) {
                    suppressNextScoreClick = false;
                    pointerDownPos = null;
                    return;
                }
                if (longPressTriggered) {
                    longPressTriggered = false;
                    pointerDownPos = null;
                    return;
                }
                if (pinchActive || (performance.now() - lastPinchEndTime) < 350) {
                    pointerDownPos = null;
                    return;
                }
                if (!state.scoreLoaded || !pointerDownPos || isInteractiveWelcomeTarget(e.target)) {
                    pointerDownPos = null;
                    return;
                }
                const moved = Math.hypot(e.clientX - pointerDownPos.x, e.clientY - pointerDownPos.y);
                pointerDownPos = null;
                if (moved > 18) return; // Ignore large drags / scrollbar drags while tolerating slight hand movement during playback
                handleScoreClick(e);
            });
        }

        // Master Volume & Mute
        if (dom.masterVolumeSlider) {
            dom.masterVolumeSlider.addEventListener('input', () => {
                state.masterVolume = parseInt(dom.masterVolumeSlider.value, 10);
                if (state.masterVolume > 0 && state.masterMuted) {
                    state.masterMuted = false;
                }
                applyMasterVolume();
            });

            dom.masterVolumeSlider.addEventListener('dblclick', () => {
                state.masterVolume = CONFIG.DEFAULT_PART_VOLUME;
                dom.masterVolumeSlider.value = String(CONFIG.DEFAULT_PART_VOLUME);
                if (state.masterMuted) {
                    state.masterMuted = false;
                }
                applyMasterVolume();
            });
        }

        if (dom.masterMuteBtn) {
            dom.masterMuteBtn.addEventListener('click', () => {
                state.masterMuted = !state.masterMuted;
                applyMasterVolume();
            });
        }

        // Live Tempo Control (NO pause, NO restart — instant seamless speed scaling!)
        if (dom.tempoSlider) {
            dom.tempoSlider.addEventListener('input', () => {
                applyTempoPercent(parseInt(dom.tempoSlider.value, 10));
            });
            dom.tempoSlider.addEventListener('dblclick', () => {
                applyTempoPercent(CONFIG.DEFAULT_TEMPO_PERCENT);
            });
        }
        if (dom.tempoDownBtn) dom.tempoDownBtn.addEventListener('click', () => applyTempoPercent(state.tempoPercent - 5));
        if (dom.tempoUpBtn) dom.tempoUpBtn.addEventListener('click', () => applyTempoPercent(state.tempoPercent + 5));
        if (dom.tempoRandomBtn) {
            dom.tempoRandomBtn.addEventListener('click', () => {
                randomizeTempoWithin10Percent({ showToast: true });
            });
        }
        if (dom.tempoResetBtn) dom.tempoResetBtn.addEventListener('click', () => applyTempoPercent(100));

        // Global Instrument Preset / Override Selector
        if (dom.soundSelect) {
            dom.soundSelect.addEventListener('change', async () => {
                const chosen = dom.soundSelect.value;
                if (chosen === 'auto') {
                    state.soundPreset = 'auto';
                    for (const part of Object.values(state.parts)) {
                        part.patchId = part.detectedPatchId || 'piano';
                    }
                } else {
                    if (!INSTRUMENT_CATALOG[chosen]) return;
                    state.soundPreset = chosen;
                    for (const part of Object.values(state.parts)) {
                        part.patchId = chosen;
                    }
                }
                renderPartMixerUI();

                if (state.audioInitialized && Object.keys(state.parts).length > 0) {
                    await loadAndBuildAllPartInstruments();
                }

            });
        }

        // Cursor Style Selector (4 clean, descriptive styles)
        if (dom.cursorTypeSelect) {
            const currentVal = VALID_CURSOR_MODE_IDS.has(dom.cursorTypeSelect.value)
                ? dom.cursorTypeSelect.value
                : 'thin-line';
            dom.cursorTypeSelect.innerHTML = '';
            for (const cm of CURSOR_MODES) {
                const opt = document.createElement('option');
                opt.value = cm.id;
                opt.textContent = cm.label;
                dom.cursorTypeSelect.appendChild(opt);
            }
            dom.cursorTypeSelect.value = currentVal;

            dom.cursorTypeSelect.addEventListener('change', () => {
                applyCursorStyle();
                if (state.scoreLoaded && state.cursorSteps.length > 0) {
                    const liveTicks = state.isPlaying ? state.smoothTicks : state.currentTicks;
                    updateCameraForTicks(liveTicks, 0, !state.isPlaying);
                }
            });
        }

        // Reset Mixer button (Restores volume, mute/solo, AND default instruments!)
        if (dom.resetMixerBtn) {
            dom.resetMixerBtn.addEventListener('click', async () => {
                state.soundPreset = 'auto';
                if (dom.soundSelect) dom.soundSelect.value = 'auto';

                const anyVisibilityChanged = Object.values(state.parts).some((p) => Boolean(p.hidden) !== Boolean(p.defaultHidden));
                for (const part of Object.values(state.parts)) {
                    part.volume = CONFIG.DEFAULT_PART_VOLUME;
                    part.muted = false;
                    part.soloed = false;
                    part.highlighted = false;
                    part.centered = false;
                    part.hidden = Boolean(part.defaultHidden);
                    part.patchId = part.detectedPatchId || 'piano';
                }
                syncGlobalSoundSelectUI();
                if (anyVisibilityChanged) {
                    reRenderScorePreservingState();
                } else {
                    renderPartMixerUI();
                    renderStaffHighlights();
                    renderStaffStartPartPointers();
                    renderMultiRestSkipPointers();
                    refreshActiveNoteHighlightColors();
                }
                if (state.audioInitialized && Object.keys(state.parts).length > 0) {
                    await loadAndBuildAllPartInstruments();
                } else {
                    applyAllPartGains(false);
                }
            });
        }

        // Keep --app-height synced only on DuckDuckGo mobile browser (standard browsers like Chrome & Firefox use native 100dvh)
        if (/DuckDuckGo/i.test(navigator.userAgent || '')) {
            document.body.classList.add('ddg-mobile-browser');
            const syncVisualViewportHeight = () => {
                const candidates = [
                    window.innerHeight,
                    window.visualViewport ? window.visualViewport.height : 0,
                    document.documentElement ? document.documentElement.clientHeight : 0,
                ].filter((h) => typeof h === 'number' && h > 100);
                if (candidates.length > 0) {
                    const visibleH = Math.floor(Math.min(...candidates));
                    document.documentElement.style.setProperty('--app-height', `${visibleH}px`);
                }
            };
            syncVisualViewportHeight();
            window.addEventListener('resize', syncVisualViewportHeight);
            window.addEventListener('orientationchange', syncVisualViewportHeight);
            if (window.visualViewport) {
                window.visualViewport.addEventListener('resize', syncVisualViewportHeight);
                window.visualViewport.addEventListener('scroll', syncVisualViewportHeight);
            }
        }

        // Responsive Window Resize & Mobile Portrait/Landscape Orientation Reflow
        let resizeTimer = null;
        const scheduleScoreViewportReflow = (delayMs = 130) => {
            state._camMetricsCache = null;
            state._pinnedLayoutDirty = true;
            window.clearTimeout(resizeTimer);
            resizeTimer = window.setTimeout(() => {
                renderBarTickMarks();
                updateLoopTrackHighlight();
                if (state.scoreLoaded && dom.scoreDisplayArea) {
                    if (state.continuousScrollMode) {
                        const targetEffZoom = getEffectiveOsmdZoom();
                        const currentEffZoom = state.osmd?.zoom || state.renderedEffZoom || targetEffZoom;
                        if (Math.abs(targetEffZoom - currentEffZoom) > 0.005) {
                            applyFastVectorZoom(currentEffZoom, targetEffZoom);
                        }
                        updateContinuousHorizontalPadding(false);
                        syncCursorBoundsToRenderedSystems();
                        renderStaffHighlights();
                        renderStaffStartPartPointers();
                        updateVerticalCenteringForHighlight(true, 1 / 60, false);
                        updateCameraForTicks(state.isPlaying ? state.smoothTicks : state.currentTicks, 0, true);
                    } else {
                        const newW = dom.scoreDisplayArea.clientWidth;
                        const prevW = typeof state._lastPageRenderWidth === 'number' ? state._lastPageRenderWidth : 0;
                        const targetEffZoom = getEffectiveOsmdZoom();
                        const currentEffZoom = state.osmd?.zoom || state.renderedEffZoom || targetEffZoom;
                        if (Math.abs(newW - prevW) > 8 || Math.abs(targetEffZoom - currentEffZoom) > 0.005) {
                            state._lastPageRenderWidth = newW;
                            reRenderScorePreservingState();
                        } else {
                            syncCursorBoundsToRenderedSystems();
                            renderStaffHighlights();
                            renderStaffStartPartPointers();
                            updateVerticalCenteringForHighlight(true, 1 / 60, false);
                            updateCameraForTicks(state.isPlaying ? state.smoothTicks : state.currentTicks, 0, !state.isPlaying);
                        }
                    }
                }
            }, delayMs);
        };
        window.addEventListener('resize', () => scheduleScoreViewportReflow(130));
        window.addEventListener('orientationchange', () => scheduleScoreViewportReflow(180));
        if (window.visualViewport) {
            window.visualViewport.addEventListener('resize', () => scheduleScoreViewportReflow(150));
        }

        // MuseScore-Style Keyboard Shortcuts
        document.addEventListener('keydown', (e) => {
            if (tourActive) return;
            const activeEl = document.activeElement;
            const tag = activeEl?.tagName;
            const isTextInput = tag === 'TEXTAREA' ||
                (tag === 'INPUT' && activeEl.type !== 'range' && activeEl.type !== 'button' && activeEl.type !== 'checkbox');
            if (isTextInput) return;
            if (tag === 'SELECT' && e.key !== ' ') return;

            if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'o') {
                e.preventDefault();
                triggerOpen();
                return;
            }
            if (e.ctrlKey || e.metaKey || e.altKey) return;

            switch (e.key) {
                case ' ':
                    e.preventDefault();
                    if (state.scoreLoaded) {
                        if (state.isPlaying) pausePlayback(true);
                        else startPlayback();
                    }
                    break;
                case 'Home':
                    if (state.scoreLoaded) {
                        e.preventDefault();
                        rewindToStart();
                    }
                    break;
                case 'ArrowLeft':
                    if (state.scoreLoaded) {
                        e.preventDefault();
                        if (e.shiftKey) {
                            stepNote(-1);
                        } else {
                            stepBar(-1);
                        }
                    }
                    break;
                case 'ArrowRight':
                    if (state.scoreLoaded) {
                        e.preventDefault();
                        if (e.shiftKey) {
                            stepNote(1);
                        } else {
                            const activeRestRun = getActiveHighlightedRestRun();
                            if (activeRestRun) {
                                skipToRestTargetBar(
                                    activeRestRun.targetM,
                                    activeRestRun.targetBar,
                                    `Skipped ${activeRestRun.count}-bar rest in ${activeRestRun.partName} to Bar ${activeRestRun.targetBarNumber}`
                                );
                            } else {
                                stepBar(1);
                            }
                        }
                    }
                    break;
                case 'l':
                case 'L':
                    if (state.scoreLoaded && dom.loopToggleButton) {
                        e.preventDefault();
                        dom.loopToggleButton.click();
                    }
                    break;
                case 'r':
                case 'R':
                    if (state.scoreLoaded && state.scoreHasRepeats && dom.repeatToggleButton) {
                        e.preventDefault();
                        dom.repeatToggleButton.click();
                    }
                    break;
                case 'm':
                case 'M':
                    if (dom.metronomeToggleButton) {
                        e.preventDefault();
                        dom.metronomeToggleButton.click();
                    }
                    break;
                case '+':
                case '=':
                    if (state.scoreLoaded) {
                        e.preventDefault();
                        setZoom(state.zoom + CONFIG.ZOOM_STEP);
                    }
                    break;
                case '-':
                    if (state.scoreLoaded) {
                        e.preventDefault();
                        setZoom(state.zoom - CONFIG.ZOOM_STEP);
                    }
                    break;
                case '0':
                    if (state.scoreLoaded) {
                        e.preventDefault();
                        setZoom(1.0);
                    }
                    break;
                case 'v':
                case 'V':
                    e.preventDefault();
                    toggleViewportFullscreen();
                    break;
                case 'f':
                case 'F':
                    e.preventDefault();
                    toggleAppFullscreen();
                    break;
                case 'Escape': {
                    const batchModal = document.getElementById('batchMp3Modal');
                    if (state.mobileQuickNavOpen) {
                        e.preventDefault();
                        closeMobileQuickNav();
                    } else if (state.mobileActiveSheet) {
                        e.preventDefault();
                        closeMobileSheets();
                    } else if (batchModal && !batchModal.hidden && !state.isBatchExportingMp3) {
                        e.preventDefault();
                        closeBatchMp3Modal();
                    } else if (state.loopPickMode) {
                        e.preventDefault();
                        cancelLoopPickMode();
                    } else if (state.loopEnabled) {
                        e.preventDefault();
                        exitActiveLoop({ showToast: true });
                    } else if (state.viewportFullscreen) {
                        e.preventDefault();
                        toggleViewportFullscreen(false);
                    }
                    break;
                }
                default:
                    break;
            }
        });

        // ===========================================
        // MOBILE CONTROLS, PANELS & FULL SCREEN EVENTS
        // ===========================================
        const bindClick = (id, fn) => {
            const el = document.getElementById(id);
            if (el) el.addEventListener('click', fn);
        };

        const enterMobileFullScreen = () => {
            state.mobileFsBannerDismissed = true;
            closeMobileSheets();
            toggleViewportFullscreen(true);
            try {
                const root = document.documentElement;
                if (!getNativeFullscreenElement() && typeof root.requestFullscreen === 'function') {
                    liftMobileFsHudForBrowserToast(4200);
                    root.requestFullscreen().catch(() => {
                        clearMobileFsHudToastLift();
                    });
                }
            } catch (_) {
                clearMobileFsHudToastLift();
            }
        };

        const exitMobileFullScreen = () => {
            clearMobileFsHudToastLift();
            toggleViewportFullscreen(false);
            try {
                if (getNativeFullscreenElement() && typeof document.exitFullscreen === 'function') {
                    document.exitFullscreen().catch(() => { /* ignore */ });
                }
            } catch (_) { /* ignore */ }
        };

        // Top Bar, Upper Quick-Switchers & Full Screen Encouragement Banner
        bindClick('mobileHomeBtn', () => resetAppToHome());
        bindClick('mobileHeaderFsBtn', () => enterMobileFullScreen());
        bindClick('mobileHeaderOpenBtn', triggerSingleFilePicker);
        bindClick('mobileBannerGoFsBtn', () => enterMobileFullScreen());
        bindClick('mobileBannerDismissBtn', () => {
            state.mobileFsBannerDismissed = true;
            syncMobileUI();
        });

        // Upper Quick-Jump Pills (Normal Top Bar & Floating Full Screen Upper Bar)
        bindClick('mobileQuickFileBtn', (e) => { e.stopPropagation(); openMobileQuickNav('files'); });
        bindClick('mobileQuickSectionBtn', (e) => { e.stopPropagation(); openMobileQuickNav('sections'); });
        bindClick('mobileFsQuickFileBtn', (e) => { e.stopPropagation(); openMobileQuickNav('files'); });
        bindClick('mobileFsQuickSectionBtn', (e) => { e.stopPropagation(); openMobileQuickNav('sections'); });
        const fsUpperBarEl = document.getElementById('mobileFsUpperBar');
        if (fsUpperBarEl) {
            fsUpperBarEl.addEventListener('pointerdown', () => wakeMobileHud());
        }

        // Upper Quick-Jump Dropdown Popover Controls
        bindClick('closeMobileQuickNavBtn', () => closeMobileQuickNav());
        bindClick('mobQnavTabFiles', () => {
            state.mobileQuickNavTab = 'files';
            renderMobileQuickNavPopover();
            syncMobileQuickNavPills();
        });
        bindClick('mobQnavTabSections', () => {
            state.mobileQuickNavTab = 'sections';
            renderMobileQuickNavPopover();
            syncMobileQuickNavPills();
        });
        bindClick('mobQnavPrevBtn', () => stepMobileQuickNav(-1));
        bindClick('mobQnavNextBtn', () => stepMobileQuickNav(1));
        bindClick('mobQnavScrollMoreBtn', () => {
            const qList = document.getElementById('mobQnavList');
            if (qList) {
                qList.scrollBy({ top: Math.max(90, Math.round(qList.clientHeight * 0.72)), behavior: 'smooth' });
            }
        });
        const qnavListEl = document.getElementById('mobQnavList');
        if (qnavListEl) {
            qnavListEl.addEventListener('scroll', () => updateMobileQuickNavScrollIndicators(), { passive: true });
        }
        window.addEventListener('resize', () => {
            if (state.mobileQuickNavOpen) updateMobileQuickNavScrollIndicators();
        });
        bindClick('mobQnavOpenFileBtn', (e) => {
            triggerSingleFilePicker(e);
            window.setTimeout(() => closeMobileQuickNav(), 120);
        });
        bindClick('mobQnavOpenFolderBtn', (e) => {
            triggerFolderPicker(e);
            window.setTimeout(() => closeMobileQuickNav(), 120);
        });
        const qnavBackdrop = document.getElementById('mobileQuickNavPopover');
        if (qnavBackdrop) {
            qnavBackdrop.addEventListener('click', (e) => {
                if (e.target === qnavBackdrop) closeMobileQuickNav();
            });
        }

        // Silent first-gesture Web Audio unlock & pre-scheduling so tapping Play later starts in <20ms!
        // (Skips file/folder picker triggers so mobile browser file-picker gestures are never disturbed.)
        const warmUpAudioOnFirstGesture = (e) => {
            if (state.audioInitialized) return;
            const tgt = e?.target;
            if (tgt && typeof tgt.closest === 'function') {
                if (tgt.closest('input[type="file"], #welcomeOpenBtn, #welcomeFolderBtn, #loadScoreButton, #loadFolderButton, #mobileHeaderOpenBtn, #mobOpenFileBtn, #mobOpenFolderBtn, #mobQnavOpenFileBtn, #mobQnavOpenFolderBtn')) {
                    return;
                }
            }
            document.removeEventListener('pointerdown', warmUpAudioOnFirstGesture);
            document.removeEventListener('keydown', warmUpAudioOnFirstGesture);
            initMobilePlaybackAudioContextOnce();
            Tone.start().then(() => {
                if (!state.audioInitialized) {
                    try {
                        const ctx = typeof Tone.getContext === 'function' ? Tone.getContext() : Tone.context;
                        if (ctx && typeof ctx.lookAhead === 'number') {
                            ctx.lookAhead = isMobileAudioPlatform() ? 0.22 : 0.08;
                        }
                    } catch (_) { /* ignore */ }
                    ensureMasterAudioChain();
                    state.audioInitialized = true;
                    bindAudioDeviceAndContextRecovery();
                }
                if (state.scoreLoaded) {
                    buildAllPartInstrumentsImmediate({ forceRebuild: false });
                    if (!state.playbackPart) {
                        scheduleToneParts();
                    }
                }
                preloadRequiredInstrumentBuffers();
            }).catch(() => { /* ignore until explicit Play gesture */ });
        };
        document.addEventListener('pointerdown', warmUpAudioOnFirstGesture, { passive: true });
        document.addEventListener('keydown', warmUpAudioOnFirstGesture, { passive: true });

        // Mobile Bottom Finger-Swipe Bar Scrubbers (Normal View & Full Screen View)
        const bindSingleMobileScrubber = (rootId, zoneId, calloutId) => {
            const rootEl = document.getElementById(rootId);
            const zoneEl = document.getElementById(zoneId);
            const calloutEl = document.getElementById(calloutId);
            if (!rootEl || !zoneEl) return;

            let activePointerId = null;
            let wasPlayingBeforeScrub = false;
            let lastScrubBarStartTicks = 0;
            let hideCalloutTimer = null;

            const computeScrubPosition = (clientX) => {
                const rect = zoneEl.getBoundingClientRect();
                const w = Math.max(1, rect.width);
                const frac = Math.max(0, Math.min(1, (clientX - rect.left) / w));
                const rawTicks = frac * state.totalMusicalTicks;
                const lastBar = state.barData[state.barData.length - 1];
                const barObj = (frac >= 0.997 && lastBar)
                    ? lastBar
                    : (getBarObjAtTicks(rawTicks) || state.barData[0]);
                const snappedBarTicks = barObj ? barObj.startTicks : Math.round(rawTicks);
                return { frac, pct: frac * 100, snappedBarTicks };
            };

            const applyLiveScrubPreview = (clientX) => {
                const { pct, snappedBarTicks } = computeScrubPosition(clientX);
                lastScrubBarStartTicks = snappedBarTicks;
                state.currentTicks = snappedBarTicks;
                state.smoothTicks = snappedBarTicks;
                if (dom.navigationSlider) {
                    dom.navigationSlider.value = String(Math.round(snappedBarTicks));
                }
                if (dom.currentTimeDisplay) {
                    dom.currentTimeDisplay.textContent = formatBarReadout(snappedBarTicks);
                }
                syncMobileBarScrubbers(snappedBarTicks, { rawPctOverride: pct });
                const targetStep = getStepIndexAtTicks(snappedBarTicks);
                moveCursorToStep(targetStep);
                updateCameraForTicks(snappedBarTicks, 0, true);
            };

            zoneEl.addEventListener('pointerdown', (e) => {
                if (!state.scoreLoaded || !state.barData.length || state.totalMusicalTicks <= 0) return;
                if (e.pointerType === 'mouse' && e.button !== 0) return;
                e.preventDefault();
                e.stopPropagation();

                if (hideCalloutTimer) {
                    window.clearTimeout(hideCalloutTimer);
                    hideCalloutTimer = null;
                }

                activePointerId = e.pointerId;
                wasPlayingBeforeScrub = Boolean(state.isPlaying);
                state.isMobileScrubbing = true;
                state.isSliderDragging = true;
                if (wasPlayingBeforeScrub) {
                    pausePlayback(false);
                }

                rootEl.classList.add('is-scrubbing');
                if (calloutEl) calloutEl.hidden = false;
                wakeMobileHud();

                if (typeof zoneEl.setPointerCapture === 'function') {
                    try { zoneEl.setPointerCapture(e.pointerId); } catch (_) { /* ignore */ }
                }

                applyLiveScrubPreview(e.clientX);
            });

            zoneEl.addEventListener('pointermove', (e) => {
                if (activePointerId === null || e.pointerId !== activePointerId) return;
                e.preventDefault();
                wakeMobileHud();
                applyLiveScrubPreview(e.clientX);
            });

            const finishScrub = (e) => {
                if (activePointerId === null || (e && e.pointerId !== undefined && e.pointerId !== activePointerId)) return;
                const pid = activePointerId;
                activePointerId = null;

                if (typeof zoneEl.releasePointerCapture === 'function') {
                    try {
                        if (zoneEl.hasPointerCapture(pid)) zoneEl.releasePointerCapture(pid);
                    } catch (_) { /* ignore */ }
                }

                if (e && typeof e.clientX === 'number' && e.type !== 'pointercancel') {
                    const { snappedBarTicks } = computeScrubPosition(e.clientX);
                    lastScrubBarStartTicks = snappedBarTicks;
                }

                const resumePlayback = wasPlayingBeforeScrub;
                wasPlayingBeforeScrub = false;
                state.isSliderDragging = false;
                state.isMobileScrubbing = false;

                seekToTicks(lastScrubBarStartTicks, { snapScroll: true, keepPlaying: false });
                if (resumePlayback) {
                    startPlayback();
                }

                // Brief 150ms settle so user clearly sees the landed Bar number before collapsing back to compact rail
                hideCalloutTimer = window.setTimeout(() => {
                    hideCalloutTimer = null;
                    rootEl.classList.remove('is-scrubbing');
                    if (calloutEl) calloutEl.hidden = true;
                    syncMobileBarScrubbers(state.currentTicks);
                    syncMobileHudAutoFade();
                }, 150);
            };

            zoneEl.addEventListener('pointerup', finishScrub);
            zoneEl.addEventListener('pointercancel', finishScrub);
            zoneEl.addEventListener('lostpointercapture', finishScrub);

            rootEl.addEventListener('keydown', (e) => {
                if (!state.scoreLoaded || !state.barData.length) return;
                if (e.key === 'ArrowLeft') {
                    e.preventDefault();
                    e.stopPropagation();
                    stepBar(-1);
                } else if (e.key === 'ArrowRight') {
                    e.preventDefault();
                    e.stopPropagation();
                    stepBar(1);
                }
            });
        };

        bindSingleMobileScrubber('mobileDockScrubber', 'mobDockScrubZone', 'mobDockScrubCallout');
        bindSingleMobileScrubber('vpMobileScrubber', 'vpMobScrubZone', 'vpMobScrubCallout');

        // Bottom Thumb Action Bar
        bindClick('mobilePrevBarBtn', () => stepBar(-1));
        bindClick('mobileNextBarBtn', () => stepBar(1));
        bindClick('mobilePlayPauseBtn', () => {
            if (dom.playPauseButton && !dom.playPauseButton.disabled) dom.playPauseButton.click();
        });
        bindClick('mobilePartPanelBtn', () => openMobileSheet('parts'));
        bindClick('mobileControlsPanelBtn', () => openMobileSheet('controls'));

        // Floating Full Screen HUD Mobile Panel Openers + Wake on Touch
        bindClick('viewportFloatingPartBtn', (e) => {
            e.stopPropagation();
            wakeMobileHud();
            openMobileSheet('parts');
        });
        bindClick('viewportFloatingControlsBtn', (e) => {
            e.stopPropagation();
            wakeMobileHud();
            openMobileSheet('controls');
        });
        if (dom.viewportFloatingHud) {
            dom.viewportFloatingHud.addEventListener('pointerdown', () => wakeMobileHud());
        }
        if (dom.scoreDisplayArea) {
            dom.scoreDisplayArea.addEventListener('pointerdown', () => {
                if (state.viewportFullscreen && isMobileViewport()) wakeMobileHud();
            });
        }

        // Sheet Close Buttons & Backdrop Tap-to-Dismiss
        bindClick('closeMobileControlsSheetBtn', () => closeMobileSheets());
        bindClick('closeMobilePartSheetBtn', () => closeMobileSheets());
        ['mobileControlsSheet', 'mobilePartSheet'].forEach((sheetId) => {
            const backdrop = document.getElementById(sheetId);
            if (backdrop) {
                backdrop.addEventListener('click', (e) => {
                    if (e.target === backdrop) closeMobileSheets();
                });
            }
        });

        // Controls Sheet: Rehearsal Toggles & Loop
        bindClick('mobLoopBtn', () => { if (dom.loopToggleButton) dom.loopToggleButton.click(); });
        bindClick('mobAutoSkipBtn', () => { if (dom.autoSkipRestsToggleButton) dom.autoSkipRestsToggleButton.click(); });
        bindClick('mobMetroBtn', () => { if (dom.metronomeToggleButton) dom.metronomeToggleButton.click(); });
        bindClick('mobRewindBtn', () => {
            if (dom.startButton) dom.startButton.click();
            closeMobileSheets();
        });
        bindClick('mobRepeatBtn', () => { if (dom.repeatToggleButton) dom.repeatToggleButton.click(); });
        const mobRepSel = document.getElementById('mobRepeatCountSelect');
        if (mobRepSel && dom.repeatCountSelect) {
            mobRepSel.addEventListener('change', () => {
                dom.repeatCountSelect.value = mobRepSel.value;
                dom.repeatCountSelect.dispatchEvent(new Event('change'));
            });
        }
        const mobLoopStart = document.getElementById('mobLoopStartInput');
        if (mobLoopStart && dom.loopStartInput) {
            mobLoopStart.addEventListener('change', () => {
                dom.loopStartInput.value = mobLoopStart.value;
                dom.loopStartInput.dispatchEvent(new Event('change'));
            });
        }
        const mobLoopEnd = document.getElementById('mobLoopEndInput');
        if (mobLoopEnd && dom.loopEndInput) {
            mobLoopEnd.addEventListener('change', () => {
                dom.loopEndInput.value = mobLoopEnd.value;
                dom.loopEndInput.dispatchEvent(new Event('change'));
            });
        }
        bindClick('mobLoopPickBtn', () => {
            closeMobileSheets();
            if (dom.loopPickScoreBtn) dom.loopPickScoreBtn.click();
        });
        bindClick('mobMelismaBtn', () => { if (dom.melismaTrainerBtn) dom.melismaTrainerBtn.click(); });
        bindClick('mobSaveSectionBtn', () => {
            if (dom.saveSectionMarkBtn) dom.saveSectionMarkBtn.click();
            closeMobileSheets();
        });

        // Controls Sheet: Tempo & Volume
        const mobTempoSlider = document.getElementById('mobTempoSlider');
        if (mobTempoSlider) {
            mobTempoSlider.addEventListener('input', () => applyTempoPercent(parseInt(mobTempoSlider.value, 10)));
        }
        bindClick('mobTempoDownBtn', () => applyTempoPercent(state.tempoPercent - 5));
        bindClick('mobTempoResetBtn', () => applyTempoPercent(100));
        bindClick('mobTempoUpBtn', () => applyTempoPercent(state.tempoPercent + 5));
        bindClick('mobTempoRandBtn', () => randomizeTempoWithin10Percent({ showToast: true }));

        const mobVolSlider = document.getElementById('mobMasterVolSlider');
        if (mobVolSlider) {
            mobVolSlider.addEventListener('input', () => {
                state.masterVolume = parseInt(mobVolSlider.value, 10);
                if (state.masterVolume > 0 && state.masterMuted) state.masterMuted = false;
                if (dom.masterVolumeSlider) dom.masterVolumeSlider.value = String(state.masterVolume);
                applyMasterVolume();
            });
        }
        bindClick('mobMasterMuteBtn', () => {
            state.masterMuted = !state.masterMuted;
            applyMasterVolume();
        });

        // Controls Sheet: View, Pitch, Zoom, Instruments
        bindClick('mobViewContBtn', () => setViewMode(true));
        bindClick('mobViewPageBtn', () => setViewMode(false));
        bindClick('mobPitch440Btn', () => setConcertPitch(CONFIG.DEFAULT_PITCH_HZ));
        bindClick('mobPitch415Btn', () => setConcertPitch(CONFIG.BAROQUE_PITCH_HZ));
        bindClick('mobZoomOutBtn', () => setZoom(state.zoom - CONFIG.ZOOM_STEP));
        bindClick('mobZoomResetBtn', () => setZoom(1.0));
        bindClick('mobZoomInBtn', () => setZoom(state.zoom + CONFIG.ZOOM_STEP));

        const mobSoundSel = document.getElementById('mobSoundSelect');
        if (mobSoundSel && dom.soundSelect) {
            mobSoundSel.addEventListener('change', () => {
                dom.soundSelect.value = mobSoundSel.value;
                dom.soundSelect.dispatchEvent(new Event('change'));
            });
        }
        const mobCursorSel = document.getElementById('mobCursorSelect');
        if (mobCursorSel && dom.cursorTypeSelect) {
            mobCursorSel.addEventListener('change', () => {
                dom.cursorTypeSelect.value = mobCursorSel.value;
                dom.cursorTypeSelect.dispatchEvent(new Event('change'));
            });
        }

        // Controls Sheet: Files, Playlist & Full Screen
        bindClick('mobToggleFsBtn', () => {
            if (state.viewportFullscreen) exitMobileFullScreen();
            else enterMobileFullScreen();
        });
        bindClick('mobOpenFileBtn', (e) => {
            triggerSingleFilePicker(e);
            window.setTimeout(() => closeMobileSheets(), 120);
        });
        bindClick('mobOpenFolderBtn', (e) => {
            triggerFolderPicker(e);
            window.setTimeout(() => closeMobileSheets(), 120);
        });
        bindClick('mobBatchMp3Btn', () => {
            closeMobileSheets();
            openBatchMp3Modal();
        });
        const mobScoresSel = document.getElementById('mobScoresSelect');
        if (mobScoresSel && dom.scoresFolderSelect) {
            mobScoresSel.addEventListener('change', () => {
                dom.scoresFolderSelect.value = mobScoresSel.value;
                dom.scoresFolderSelect.dispatchEvent(new Event('change'));
                closeMobileSheets();
            });
        }

        // Also exit native fullscreen cleanly when tapping floating Exit Full on mobile
        if (dom.viewportFloatingFsBtn) {
            dom.viewportFloatingFsBtn.addEventListener('click', () => {
                if (!state.viewportFullscreen && getNativeFullscreenElement() && typeof document.exitFullscreen === 'function') {
                    document.exitFullscreen().catch(() => { /* ignore */ });
                }
            });
        }
    }

    // ===========================================
    // INITIALIZATION
    // ===========================================

    document.addEventListener('DOMContentLoaded', () => {
        initMobilePlaybackAudioContextOnce();
        applyMasterVolume();
        updateTempoReadoutUI();
        setScoreControlsEnabled(false);
        bindEvents();

        // Immediately begin preloading Grand Piano & Harpsichord samples in the background on page load
        // so there is zero waiting time when Play is pressed after loading a score.
        window.setTimeout(() => {
            preloadAllSampledInstruments();
        }, 80);

        // Expose lightweight debug handle for diagnostics
        window.__PYP_STATE__ = state;
    });
})();
