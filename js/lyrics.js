let currentLyricsData = null;
let lastLyricTrackId = null;
let lyricsStartTime = 0;
let lyricsFrame = null;
let lyricsLines = [];
let lyricsType = 'None';
let lyricsLastFrameAt = 0;
let lyricsBlurIndex = -1;
let lyricsScrollIndex = -3;
let lyricsUserScrolling = false;
let lyricsUserScrollAt = 0;
let lyricsRequestId = 0;

const LYRICS_PROVIDER_URL = 'https://spotifyplus-api.devon-shoutz.workers.dev/api/lyrics/';
const LYRICS_PROXY_URL = 'https://lyrics.meow67-2a4.workers.dev/?target=';
const LYRICS_TIME_OFFSET_MS = 120;
const LYRICS_BETWEEN_SHOW_S = 3;
const LYRICS_DOT_PRE_HIDDEN_MS = 500;
const LYRICS_DOT_PADDING_MS = -550;
const LYRICS_LETTER_MIN_MS = 1000;
const LYRICS_LETTER_END_TRIM_MS = 250;
const LYRICS_BLUR_MULTIPLIER = 1.25;
const LYRICS_USER_SCROLL_COOLDOWN_MS = 750;
const LYRICS_SCROLL_OFFSET_PX = 30;
const LYRICS_LETTER_GLOW_OPACITY = 185;
const LYRICS_RTL_PATTERN = /[\u0590-\u05FF\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF\uFB1D-\uFB4F\uFB50-\uFDFF\uFE70-\uFEFF]/;
const LYRICS_NEUTRAL_PATTERN = /[\d\s,.;:?!()[\]{}"'\\/<>@#$%^&*_=+-]/;
const LYRICS_ZERO_WIDTH_PATTERN = /[\u200B-\u200D\u2060\uFEFF]/g;

class LyricsSpring {
    constructor(position, frequency, damping) {
        this.d = damping;
        this.f = frequency;
        this.g = position;
        this.p = position;
        this.v = 0;
    }

    step(dt) {
        const d = this.d;
        const f = this.f * 2 * Math.PI;
        const g = this.g;
        let p = this.p;
        let v = this.v;
        const o = p - g;
        if (d === 1) {
            const q = Math.exp(-f * dt);
            const w = dt * q;
            p = o * (q + w * f) + v * w + g;
            v = v * (q - w * f) - o * (w * f * f);
        } else if (d < 1) {
            const q = Math.exp(-d * f * dt);
            const c = Math.sqrt(1 - d * d);
            const i = Math.cos(dt * f * c);
            const j = Math.sin(dt * f * c);
            const z = j / c;
            const y = j / (f * c);
            p = (o * (i + z * d) + v * y) * q + g;
            v = (v * (i - z * d) - o * (z * f)) * q;
        } else {
            const c = Math.sqrt(d * d - 1);
            const r1 = -f * (d + c);
            const r2 = -f * (d - c);
            const co2 = (v - o * r1) / (2 * f * c);
            const co1 = Math.exp(r1 * dt) * (o - co2);
            const e2 = Math.exp(r2 * dt);
            p = co1 + co2 * e2 + g;
            v = co1 * r1 + co2 * e2 * r2;
        }
        this.p = p;
        this.v = v;
        return p;
    }

    canSleep() {
        if (this.v * this.v > 1e-4) return false;
        const offset = this.p - this.g;
        return offset * offset <= (1 / 3840) ** 2;
    }

    setGoal(goal, snap) {
        this.g = goal;
        if (snap) {
            this.p = goal;
            this.v = 0;
        }
    }
}

function createLyricsSpline(points) {
    const n = points.length;
    const x = points.map(point => point[0]);
    const a = points.map(point => point[1]);
    const h = [];
    for (let i = 0; i < n - 1; i++) h.push(x[i + 1] - x[i]);
    const l = new Array(n).fill(1);
    const mu = new Array(n).fill(0);
    const z = new Array(n).fill(0);
    for (let i = 1; i < n - 1; i++) {
        const alpha = 3 / h[i] * (a[i + 1] - a[i]) - 3 / h[i - 1] * (a[i] - a[i - 1]);
        l[i] = 2 * (x[i + 1] - x[i - 1]) - h[i - 1] * mu[i - 1];
        mu[i] = h[i] / l[i];
        z[i] = (alpha - h[i - 1] * z[i - 1]) / l[i];
    }
    const b = new Array(n).fill(0);
    const c = new Array(n).fill(0);
    const d = new Array(n).fill(0);
    for (let j = n - 2; j >= 0; j--) {
        c[j] = z[j] - mu[j] * c[j + 1];
        b[j] = (a[j + 1] - a[j]) / h[j] - h[j] * (c[j + 1] + 2 * c[j]) / 3;
        d[j] = (c[j + 1] - c[j]) / (3 * h[j]);
    }
    return function (value) {
        let i = n - 2;
        for (let k = 0; k < n - 1; k++) {
            if (value <= x[k + 1]) {
                i = k;
                break;
            }
        }
        const dx = value - x[i];
        return a[i] + b[i] * dx + c[i] * dx * dx + d[i] * dx * dx * dx;
    };
}

const lyricsScaleSpline = createLyricsSpline([[0, 0.95], [0.7, 1.0505], [1, 1]]);
const lyricsYOffsetSpline = createLyricsSpline([[0, 1 / 100], [0.9, -(1 / 60)], [1, 0]]);
const lyricsGlowSpline = createLyricsSpline([[0, 0], [0.15, 1], [0.6, 1], [1, 0]]);
const lyricsLetterScaleSpline = createLyricsSpline([[0, 0.95], [0.7, 1.175], [1, 1]]);
const lyricsLetterYOffsetSpline = createLyricsSpline([[0, 1 / 100], [0.9, -(1 / 56)], [1, 0]]);
const lyricsDotScaleSpline = createLyricsSpline([[0, 0.75], [0.7, 1.05], [1, 1]]);
const lyricsDotYOffsetSpline = createLyricsSpline([[0, 0], [0.9, -0.12], [1, 0]]);
const lyricsDotGlowSpline = createLyricsSpline([[0, 0], [0.6, 1], [1, 1]]);
const lyricsDotOpacitySpline = createLyricsSpline([[0, 0.35], [0.6, 1], [1, 1]]);

function createLyricsWordSprings() {
    return {
        scale: new LyricsSpring(lyricsScaleSpline(0), 0.88, 0.64),
        y: new LyricsSpring(lyricsYOffsetSpline(0), 1.45, 0.4),
        glow: new LyricsSpring(lyricsGlowSpline(0), 1.18, 0.56)
    };
}

function createLyricsLetterSprings() {
    return {
        scale: new LyricsSpring(lyricsLetterScaleSpline(0), 0.88, 0.64),
        y: new LyricsSpring(lyricsLetterYOffsetSpline(0), 1.45, 0.4),
        glow: new LyricsSpring(lyricsGlowSpline(0), 1.18, 0.56)
    };
}

function createLyricsDotSprings() {
    return {
        scale: new LyricsSpring(lyricsDotScaleSpline(0), 0.7, 0.6),
        y: new LyricsSpring(lyricsDotYOffsetSpline(0), 1.25, 0.4),
        glow: new LyricsSpring(lyricsDotGlowSpline(0), 1, 0.5),
        opacity: new LyricsSpring(lyricsDotOpacitySpline(0), 1, 0.5)
    };
}

function isLyricsRtl(text) {
    if (!text) return false;
    for (let i = 0; i < text.length; i++) {
        if (LYRICS_NEUTRAL_PATTERN.test(text[i])) continue;
        return LYRICS_RTL_PATTERN.test(text[i]);
    }
    return false;
}

function lyricsState(position, start, end) {
    if (position < start) return 'NotSung';
    if (position >= end) return 'Sung';
    return 'Active';
}

function lyricsProgress(position, start, end) {
    if (position <= start) return 0;
    if (position >= end) return 1;
    return (position - start) / (end - start);
}

function setLyricsStyle(item, prop, value) {
    if (!item.styles) item.styles = {};
    if (item.styles[prop] === value) return;
    item.styles[prop] = value;
    if (prop.startsWith('--')) item.el.style.setProperty(prop, value);
    else item.el.style[prop] = value;
}

function lyricsTranslate(amount) {
    return `translate3d(0, calc(var(--lyrics-size) * ${amount.toFixed(5)}), 0)`;
}

function setLyricsCardVisible(visible) {
    const lyricsCard = document.getElementById('lyricsCard');
    if (!lyricsCard) return;
    lyricsCard.classList.toggle('lyrics-active', visible);
    updateContainerLayout();
}

function clearLyricsView() {
    const container = document.getElementById('lyricsContainer');
    currentLyricsData = null;
    resetLyricsTimeline();
    if (container) container.innerHTML = '';
    setLyricsCardVisible(false);
}

function parseLrc(text) {
    const entries = [];
    String(text || '').split(/\r?\n/).forEach(raw => {
        const stamps = [...raw.matchAll(/\[(\d+):(\d+(?:\.\d+)?)\]/g)];
        if (!stamps.length) return;
        const lineText = cleanLyricsText(raw.replace(/\[[^\]]*\]/g, '')).trim();
        stamps.forEach(m => entries.push({ time: parseInt(m[1], 10) * 60 + parseFloat(m[2]), text: lineText }));
    });
    entries.sort((a, b) => a.time - b.time);
    return entries
        .map((entry, i) => ({ Text: entry.text, StartTime: entry.time, EndTime: entries[i + 1] ? entries[i + 1].time : entry.time + 5 }))
        .filter(line => line.Text);
}

async function fetchLrclibLyrics(spotifyData, signal) {
    try {
        const artist = String(spotifyData.artist || '').split(';')[0].trim();
        const track = String(spotifyData.song || '').trim();
        if (!track) return null;
        const ts = spotifyData.timestamps || {};
        const duration = ts.end && ts.start ? Math.round((ts.end - ts.start) / 1000) : 0;
        const base = 'https://lrclib.net/api/';
        let item = null;

        const exact = await fetch(`${base}get?track_name=${encodeURIComponent(track)}&artist_name=${encodeURIComponent(artist)}${duration ? `&duration=${duration}` : ''}`, { signal });
        if (exact.ok) item = await exact.json();

        if (!item || (!item.syncedLyrics && !item.plainLyrics)) {
            const search = await fetch(`${base}search?q=${encodeURIComponent(`${track} ${artist}`.trim())}`, { signal });
            if (search.ok) {
                const results = await search.json();
                const usable = (Array.isArray(results) ? results : []).filter(r => r && (r.syncedLyrics || r.plainLyrics));
                usable.sort((a, b) => Math.abs((a.duration || 0) - duration) - Math.abs((b.duration || 0) - duration));
                item = usable[0] || null;
            }
        }
        if (!item) return null;

        if (item.syncedLyrics) {
            const lines = parseLrc(item.syncedLyrics);
            if (lines.length) return { Type: 'Line', Content: lines };
        }
        if (item.plainLyrics) {
            const lines = String(item.plainLyrics).split(/\r?\n/).map(l => cleanLyricsText(l).trim()).filter(Boolean);
            if (lines.length) return { Type: 'Static', Lines: lines };
        }
    } catch (error) {
        console.warn('LRCLIB lyrics failed:', error);
    }
    return null;
}

async function fetchLyrics(spotifyData) {
    const requestId = ++lyricsRequestId;
    clearLyricsView();
    const trackId = spotifyData.track_id;
    if (!trackId) return;

    const target = `${LYRICS_PROVIDER_URL}${encodeURIComponent(trackId)}`;
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 10000);

    try {
        let data = null;
        try {
            const response = await fetch(`${LYRICS_PROXY_URL}${encodeURIComponent(target)}`, { signal: controller.signal });
            if (!response.ok) throw new Error(`Lyrics request failed with status ${response.status}`);
            data = normalizeLyrics(await response.json());
        } catch (primaryError) {
            if (requestId === lyricsRequestId) console.warn('Primary lyrics provider failed, trying LRCLIB:', primaryError);
        }
        if (requestId !== lyricsRequestId) return;
        if (!data) data = await fetchLrclibLyrics(spotifyData, controller.signal);
        if (requestId !== lyricsRequestId) return;
        if (!data) return;
        currentLyricsData = data;
        renderLyrics();
    } catch (error) {
        if (requestId === lyricsRequestId) console.error('Failed to fetch lyrics:', error);
    } finally {
        clearTimeout(timeoutId);
    }
}

function cleanLyricsText(text) {
    return text == null ? '' : String(text).replace(LYRICS_ZERO_WIDTH_PATTERN, '');
}

function hasLyricsSyllables(group) {
    return !!group && Array.isArray(group.Syllables) && group.Syllables.some(syllable => cleanLyricsText(syllable && syllable.Text).trim());
}

function normalizeLyrics(data) {
    if (!data) return null;
    const content = Array.isArray(data.Content) ? data.Content : [];
    if (content.length && (data.Type === 'Syllable' || content[0].Lead)) {
        const lines = content.filter(line => line && hasLyricsSyllables(line.Lead));
        return lines.length ? { Type: 'Syllable', Content: lines, SongWriters: data.SongWriters } : null;
    }
    if (content.length) {
        const lines = content.filter(line => line && cleanLyricsText(line.Text).trim());
        return lines.length ? { Type: 'Line', Content: lines, SongWriters: data.SongWriters } : null;
    }
    if (Array.isArray(data.Lines)) {
        const lines = data.Lines
            .map(line => cleanLyricsText(line && (line.Text || line.text)).trim())
            .filter(text => text);
        return lines.length ? { Type: 'Static', Lines: lines, SongWriters: data.SongWriters } : null;
    }
    return null;
}

function resetLyricsTimeline() {
    if (lyricsFrame) cancelAnimationFrame(lyricsFrame);
    lyricsFrame = null;
    lyricsLines = [];
    lyricsType = 'None';
    lyricsBlurIndex = -1;
    lyricsScrollIndex = -3;
    lyricsUserScrolling = false;
    const container = document.getElementById('lyricsContainer');
    if (container) container.classList.remove('HideLineBlur');
}

function prepareLyricsSyllables(syllables, rtl) {
    const parts = syllables
        .map(syllable => ({
            text: cleanLyricsText(syllable && syllable.Text),
            start: (syllable.StartTime || 0) * 1000,
            end: (syllable.EndTime || 0) * 1000,
            partOfWord: !!syllable.IsPartOfWord
        }))
        .filter(part => part.text.trim());
    if (!rtl) return parts;
    const joined = [];
    let open = null;
    parts.forEach(part => {
        if (open) {
            open.text += part.text;
            open.end = part.end;
        } else {
            open = { text: part.text, start: part.start, end: part.end, partOfWord: false };
            joined.push(open);
        }
        if (!part.partOfWord) open = null;
    });
    return joined;
}

function createLyricsLetterGroup(part) {
    const el = document.createElement('div');
    el.className = 'letterGroup';
    const letters = Array.from(part.text);
    const end = part.end - LYRICS_LETTER_END_TRIM_MS;
    const letterDuration = (end - part.start) / letters.length;
    const word = { el, start: part.start, end, letters: [] };
    letters.forEach((letter, index) => {
        const letterEl = document.createElement('span');
        letterEl.className = 'letter';
        if (!letter.trim()) letterEl.classList.add('SpaceLetter');
        letterEl.textContent = letter;
        const item = { el: letterEl, start: part.start + index * letterDuration, end: part.start + (index + 1) * letterDuration };
        setLyricsStyle(item, '--gradient-position', '-20%');
        setLyricsStyle(item, '--text-shadow-opacity', '0%');
        setLyricsStyle(item, '--text-shadow-blur-radius', '4px');
        setLyricsStyle(item, 'scale', '0.95');
        setLyricsStyle(item, 'transform', lyricsTranslate(0.02));
        el.appendChild(letterEl);
        word.letters.push(item);
    });
    setLyricsStyle(word, 'scale', '0.95');
    setLyricsStyle(word, 'transform', lyricsTranslate(0.02));
    return word;
}

function createLyricsWord(part) {
    const el = document.createElement('span');
    el.className = 'word';
    el.textContent = part.text;
    const word = { el, start: part.start, end: part.end };
    setLyricsStyle(word, '--gradient-position', '-20%');
    setLyricsStyle(word, '--text-shadow-opacity', '0%');
    setLyricsStyle(word, '--text-shadow-blur-radius', '4px');
    setLyricsStyle(word, 'scale', '0.95');
    setLyricsStyle(word, 'transform', lyricsTranslate(0.01));
    return word;
}

function createLyricsSyllableLine(group, opposite, lead) {
    const el = document.createElement('div');
    el.className = 'line';
    if (lead) el.classList.add('bg-line');
    if (opposite) el.classList.add('OppositeAligned');
    const rtl = group.Syllables.some(syllable => isLyricsRtl(cleanLyricsText(syllable && syllable.Text)));
    if (rtl) el.classList.add('rtl');
    const line = {
        el,
        start: (group.StartTime || 0) * 1000,
        end: (group.EndTime || 0) * 1000,
        words: [],
        lead: lead || null
    };
    let wordGroup = null;
    prepareLyricsSyllables(group.Syllables, rtl).forEach((part, index, parts) => {
        const emphasised = part.end - part.start >= LYRICS_LETTER_MIN_MS && !isLyricsRtl(part.text);
        const word = emphasised ? createLyricsLetterGroup(part) : createLyricsWord(part);
        if (index === parts.length - 1) word.el.classList.add('LastWordInLine');
        else if (part.partOfWord) word.el.classList.add('PartOfWord');
        line.words.push(word);
        const previous = parts[index - 1];
        if (part.partOfWord || (previous && previous.partOfWord && wordGroup)) {
            if (!wordGroup) {
                wordGroup = document.createElement('span');
                wordGroup.className = 'word-group';
                el.appendChild(wordGroup);
            }
            wordGroup.appendChild(word.el);
            if (!part.partOfWord) wordGroup = null;
        } else {
            wordGroup = null;
            el.appendChild(word.el);
        }
    });
    return line;
}

function createLyricsMusicalLine(start, end, opposite) {
    const el = document.createElement('div');
    el.className = 'line musical-line';
    if (opposite) el.classList.add('OppositeAligned');
    const dotGroup = document.createElement('div');
    dotGroup.className = 'dotGroup';
    const total = end - start;
    const firstEnd = start + Math.max(0, total / 3 + LYRICS_DOT_PADDING_MS / 3);
    const secondEnd = Math.max(firstEnd, start + total * 2 / 3 + LYRICS_DOT_PADDING_MS * 2 / 3);
    const thirdEnd = Math.max(secondEnd, end + LYRICS_DOT_PADDING_MS);
    const bounds = [start, firstEnd, secondEnd, thirdEnd];
    const line = { el, start, end, words: [], dotLine: true, lead: null };
    for (let i = 0; i < 3; i++) {
        const dot = document.createElement('span');
        dot.className = 'word dot';
        dot.textContent = '\u2022';
        dotGroup.appendChild(dot);
        line.words.push({ el: dot, start: bounds[i], end: bounds[i + 1], dot: true });
    }
    el.appendChild(dotGroup);
    return line;
}

function buildLyricsLines(data) {
    const lines = [];
    const content = data.Content;
    const startOf = item => (item.Lead ? item.Lead.StartTime : item.StartTime) || 0;
    const endOf = item => (item.Lead ? item.Lead.EndTime : item.EndTime) || 0;
    if (startOf(content[0]) >= LYRICS_BETWEEN_SHOW_S) {
        lines.push(createLyricsMusicalLine(0, startOf(content[0]) * 1000, !!content[0].OppositeAligned));
    }
    content.forEach((item, index) => {
        const opposite = !!item.OppositeAligned;
        if (data.Type === 'Syllable') {
            const lead = createLyricsSyllableLine(item.Lead, opposite, null);
            lines.push(lead);
            if (Array.isArray(item.Background)) {
                item.Background.filter(hasLyricsSyllables).forEach(background => {
                    lines.push(createLyricsSyllableLine(background, opposite, lead));
                });
            }
        } else {
            const el = document.createElement('div');
            el.className = 'line';
            const text = cleanLyricsText(item.Text).trim();
            el.textContent = text;
            if (opposite) el.classList.add('OppositeAligned');
            if (isLyricsRtl(text)) el.classList.add('rtl');
            const next = content[index + 1];
            const end = endOf(item) || (next ? startOf(next) : startOf(item) + 5);
            lines.push({ el, start: startOf(item) * 1000, end: end * 1000, words: [], lead: null, whole: true });
        }
        const next = content[index + 1];
        const end = lines.filter(line => !line.lead && !line.dotLine).pop().end / 1000;
        if (next && startOf(next) - end >= LYRICS_BETWEEN_SHOW_S) {
            lines.push(createLyricsMusicalLine(end * 1000, startOf(next) * 1000, !!next.OppositeAligned));
        }
    });
    return lines;
}

function renderLyrics() {
    const container = document.getElementById('lyricsContainer');
    if (!container) return;
    resetLyricsTimeline();
    container.innerHTML = '';
    if (!currentLyricsData) {
        setLyricsCardVisible(false);
        return;
    }

    const data = currentLyricsData;
    const scroller = document.createElement('div');
    scroller.className = 'lyrics-scroll';
    scroller.dataset.lyricsType = data.Type;

    if (data.Type === 'Static') {
        data.Lines.forEach(text => {
            const el = document.createElement('div');
            el.className = 'line static';
            if (isLyricsRtl(text)) el.classList.add('rtl');
            el.textContent = text;
            scroller.appendChild(el);
        });
    } else {
        lyricsLines = buildLyricsLines(data);
        scroller.classList.toggle('HasDuetLines', data.Content.some(item => item.OppositeAligned));
        scroller.classList.toggle('HasRtlLines', lyricsLines.some(line => line.el.classList.contains('rtl')));
        lyricsLines.forEach(line => {
            line.state = 'NotSung';
            line.el.classList.add('NotSung');
            scroller.appendChild(line.el);
        });
    }

    if (Array.isArray(data.SongWriters) && data.SongWriters.length) {
        const credits = document.createElement('div');
        credits.className = 'Credits';
        credits.textContent = `Written by: ${data.SongWriters.join(', ')}`;
        scroller.appendChild(credits);
    }

    container.appendChild(scroller);
    lyricsType = data.Type;
    setLyricsCardVisible(true);
    setLyricsScrollTop(container, 0, true);

    if (lyricsType !== 'Static') {
        lyricsLastFrameAt = performance.now();
        lyricsFrame = requestAnimationFrame(runLyricsFrame);
    }
}

function setLyricsScrollTop(container, top, instant) {
    if (instant) container.classList.add('InstantScroll');
    container.scrollTop = top;
    if (instant) setTimeout(() => container.classList.remove('InstantScroll'), 50);
}

function scrollLyricsToLine(line, instant) {
    const container = document.getElementById('lyricsContainer');
    if (!container || !line) return;
    const top = line.el.offsetTop - (container.clientHeight / 2 - line.el.offsetHeight / 2) + LYRICS_SCROLL_OFFSET_PX;
    setLyricsScrollTop(container, Math.max(0, top), instant);
}

function applyLyricsBlur(activeIndex) {
    const max = LYRICS_BLUR_MULTIPLIER * 5 + LYRICS_BLUR_MULTIPLIER * 0.465;
    lyricsLines.forEach((line, index) => {
        const distance = Math.abs(index - activeIndex);
        const blur = line.state === 'Active' || distance === 0 ? 0 : Math.min(LYRICS_BLUR_MULTIPLIER * distance, max);
        setLyricsStyle(line, '--BlurAmount', `${blur}px`);
    });
}

function animateLyricsDot(word, state, progress, dt) {
    if (!word.springs) word.springs = createLyricsDotSprings();
    const at = state === 'Active' ? progress : state === 'NotSung' ? 0 : 1;
    const springs = word.springs;
    springs.scale.setGoal(lyricsDotScaleSpline(at));
    springs.y.setGoal(lyricsDotYOffsetSpline(at));
    springs.glow.setGoal(lyricsDotGlowSpline(at));
    springs.opacity.setGoal(lyricsDotOpacitySpline(at));
    const glow = springs.glow.step(dt);
    setLyricsStyle(word, 'transform', lyricsTranslate(springs.y.step(dt)));
    setLyricsStyle(word, 'scale', springs.scale.step(dt).toFixed(3));
    setLyricsStyle(word, 'opacity', springs.opacity.step(dt).toFixed(3));
    setLyricsStyle(word, '--text-shadow-blur-radius', `${(4 + 6 * glow).toFixed(1)}px`);
    setLyricsStyle(word, '--text-shadow-opacity', `${Math.round(glow * 90)}%`);
    return springs.scale.canSleep() && springs.y.canSleep() && springs.glow.canSleep() && springs.opacity.canSleep();
}

function animateLyricsLetters(word, state, position, dt) {
    let activeIndex = -1;
    let activeProgress = 0;
    if (state === 'Active') {
        for (let i = 0; i < word.letters.length; i++) {
            const letter = word.letters[i];
            if (lyricsState(position, letter.start, letter.end) === 'Active') {
                activeIndex = i;
                activeProgress = lyricsProgress(position, letter.start, letter.end);
                break;
            }
        }
    }
    let asleep = true;
    word.letters.forEach((letter, index) => {
        if (!letter.springs) letter.springs = createLyricsLetterSprings();
        const letterState = lyricsState(position, letter.start, letter.end);
        const restScale = lyricsLetterScaleSpline(0);
        const restY = lyricsLetterYOffsetSpline(0);
        let scale = restScale;
        let y = restY;
        let glow = 0;
        let gradient = -20;
        if (state === 'Sung') {
            scale = lyricsLetterScaleSpline(1);
            y = lyricsLetterYOffsetSpline(1);
            gradient = 100;
        } else if (state === 'Active') {
            if (activeIndex !== -1) {
                const distance = Math.abs(index - activeIndex);
                const falloff = 1 / (1 + Math.pow(distance, 2.8));
                const glowFalloff = 1 / (1 + distance * 0.9);
                scale = restScale + (lyricsLetterScaleSpline(activeProgress) - restScale) * falloff;
                y = restY + (lyricsLetterYOffsetSpline(activeProgress) - restY) * falloff;
                glow = lyricsGlowSpline(activeProgress) * glowFalloff;
            }
            if (letterState === 'NotSung') {
                scale = restScale;
                y = restY;
                glow = 0;
            } else if (letterState === 'Sung') {
                if (activeIndex === -1) glow = lyricsGlowSpline(0.2);
                gradient = 100;
            } else if (index === activeIndex) {
                gradient = -20 + 120 * Math.sin(activeProgress * Math.PI / 2);
            }
        }
        const springs = letter.springs;
        springs.scale.setGoal(scale);
        springs.y.setGoal(y);
        springs.glow.setGoal(glow);
        const currentGlow = springs.glow.step(dt);
        setLyricsStyle(letter, '--gradient-position', `${gradient.toFixed(1)}%`);
        setLyricsStyle(letter, 'transform', lyricsTranslate(springs.y.step(dt) * 2));
        setLyricsStyle(letter, 'scale', springs.scale.step(dt).toFixed(3));
        setLyricsStyle(letter, '--text-shadow-blur-radius', `${(4 + 12 * currentGlow).toFixed(1)}px`);
        setLyricsStyle(letter, '--text-shadow-opacity', `${Math.round(clamp(currentGlow * LYRICS_LETTER_GLOW_OPACITY, 0, 100))}%`);
        if (!springs.scale.canSleep() || !springs.y.canSleep() || !springs.glow.canSleep()) asleep = false;
    });
    return asleep;
}

function animateLyricsWord(word, position, dt) {
    const state = lyricsState(position, word.start, word.end);
    const progress = lyricsProgress(position, word.start, word.end);
    if (word.dot) return animateLyricsDot(word, state, progress, dt);
    if (!word.springs) word.springs = createLyricsWordSprings();
    const at = state === 'Active' ? progress : state === 'NotSung' ? 0 : 1;
    const springs = word.springs;
    springs.scale.setGoal(lyricsScaleSpline(at));
    springs.y.setGoal(lyricsYOffsetSpline(at));
    springs.glow.setGoal(lyricsGlowSpline(at));
    const glow = springs.glow.step(dt);
    setLyricsStyle(word, 'scale', springs.scale.step(dt).toFixed(3));
    setLyricsStyle(word, 'transform', lyricsTranslate(springs.y.step(dt)));
    let asleep = springs.scale.canSleep() && springs.y.canSleep() && springs.glow.canSleep();
    if (word.letters) {
        if (!animateLyricsLetters(word, state, position, dt)) asleep = false;
    } else {
        const gradient = state === 'Active' ? -20 + 120 * progress : state === 'NotSung' ? -20 : 100;
        setLyricsStyle(word, '--gradient-position', `${gradient.toFixed(1)}%`);
        setLyricsStyle(word, '--text-shadow-blur-radius', `${(4 + 2 * glow).toFixed(1)}px`);
        setLyricsStyle(word, '--text-shadow-opacity', `${Math.round(clamp(glow * 35, 0, 100))}%`);
    }
    return asleep;
}

function animateLyricsWholeLine(line, position, dt) {
    if (!line.springs) line.springs = { glow: new LyricsSpring(0, 1.18, 0.56) };
    const progress = lyricsProgress(position, line.start, line.end);
    const active = line.state === 'Active';
    line.springs.glow.setGoal(active ? lyricsGlowSpline(progress) : 0);
    const glow = line.springs.glow.step(dt);
    const gradient = active ? -20 + 120 * progress : line.state === 'NotSung' ? -20 : 100;
    setLyricsStyle(line, '--gradient-position', `${gradient.toFixed(1)}%`);
    setLyricsStyle(line, '--text-shadow-blur-radius', `${(4 + 8 * glow).toFixed(1)}px`);
    setLyricsStyle(line, '--text-shadow-opacity', `${Math.round(clamp(glow * 50, 0, 100))}%`);
    return line.springs.glow.canSleep();
}

function runLyricsFrame(now) {
    if (!currentLyricsData || lyricsLines.length === 0) {
        lyricsFrame = null;
        return;
    }
    const dt = (now - lyricsLastFrameAt) / 1000;
    lyricsLastFrameAt = now;
    const playerPosition = getListenAlongPositionMs();
    const position = (playerPosition !== null ? playerPosition : Date.now() - lyricsStartTime) + LYRICS_TIME_OFFSET_MS;

    let firstActive = -1;
    let scrollIndex = -1;
    lyricsLines.forEach((line, index) => {
        const state = lyricsState(position, line.start, line.end);
        if (state !== line.state) {
            line.el.classList.remove(line.state);
            line.el.classList.add(state);
            line.state = state;
            line.settling = true;
        }
        if (state === 'Active') {
            if (firstActive === -1) firstActive = index;
            if (scrollIndex === -1) scrollIndex = line.lead ? lyricsLines.indexOf(line.lead) : index;
        }
        if (line.dotLine) {
            const preHidden = state === 'Active' && position > line.end - LYRICS_DOT_PRE_HIDDEN_MS;
            if (preHidden !== !!line.preHidden) {
                line.preHidden = preHidden;
                line.el.classList.toggle('pre-hidden', preHidden);
            }
        }
        if (state !== 'Active' && !line.settling) return;
        let asleep = true;
        if (line.whole) {
            asleep = animateLyricsWholeLine(line, position, dt);
        } else {
            line.words.forEach(word => {
                if (!animateLyricsWord(word, position, dt)) asleep = false;
            });
        }
        if (state !== 'Active' && asleep) line.settling = false;
    });

    lyricsLines.forEach(line => {
        if (!line.lead) return;
        const groupActive = line.state === 'Active' || line.lead.state === 'Active';
        if (groupActive !== !!line.groupActive) {
            line.groupActive = groupActive;
            line.el.classList.toggle('GroupActive', groupActive);
        }
    });

    if (firstActive !== -1 && firstActive !== lyricsBlurIndex) {
        lyricsBlurIndex = firstActive;
        applyLyricsBlur(firstActive);
    }

    if (lyricsUserScrolling && now - lyricsUserScrollAt > LYRICS_USER_SCROLL_COOLDOWN_MS) {
        lyricsUserScrolling = false;
        lyricsScrollIndex = -2;
        const container = document.getElementById('lyricsContainer');
        if (container) container.classList.remove('HideLineBlur');
    }
    if (!lyricsUserScrolling && scrollIndex !== -1 && scrollIndex !== lyricsScrollIndex) {
        const instant = lyricsScrollIndex === -3;
        lyricsScrollIndex = scrollIndex;
        scrollLyricsToLine(lyricsLines[scrollIndex], instant);
    }

    lyricsFrame = requestAnimationFrame(runLyricsFrame);
}

function pauseLyricsAutoScroll() {
    if (lyricsType === 'None' || lyricsType === 'Static') return;
    lyricsUserScrolling = true;
    lyricsUserScrollAt = performance.now();
    const container = document.getElementById('lyricsContainer');
    if (container) container.classList.add('HideLineBlur');
}

function initializeLyricsScroll() {
    const container = document.getElementById('lyricsContainer');
    if (!container) return;
    container.addEventListener('wheel', pauseLyricsAutoScroll, { passive: true });
    container.addEventListener('touchmove', pauseLyricsAutoScroll, { passive: true });
}

function initializeLyricsHeight() {
    const spotifyCard = document.getElementById('spotifyCard');
    const container = document.getElementById('lyricsContainer');
    if (!spotifyCard || !container || !window.ResizeObserver) return;
    new ResizeObserver(() => {
        const height = spotifyCard.getBoundingClientRect().height;
        if (height > 0) document.documentElement.style.setProperty('--app-spotify-card-height', `${height}px`);
    }).observe(spotifyCard);
    new ResizeObserver(() => {
        if (container.clientHeight === 0 || lyricsUserScrolling) return;
        if (lyricsScrollIndex >= 0 && lyricsLines[lyricsScrollIndex]) scrollLyricsToLine(lyricsLines[lyricsScrollIndex], true);
    }).observe(container);
}
