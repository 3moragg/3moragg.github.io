let lyricsFullscreenOpen = false;
const LYRICS_BG_WIDTH = 128;
const LYRICS_BG_FALLBACK_WIDTH = 32;
const LYRICS_BG_PERIOD_MS = 35000;
const LYRICS_BG_FRAME_MS = 33;
let lyricsBgArt = null;
let lyricsBgSource = null;
let lyricsBgFrame = null;
let lyricsBgLastDraw = 0;
let lyricsBgCanvasFilter = null;

function lyricsBgSupportsFilter() {
    if (lyricsBgCanvasFilter === null) {
        const ctx = document.createElement('canvas').getContext('2d');
        lyricsBgCanvasFilter = !!ctx && 'filter' in ctx;
        if (lyricsBgCanvasFilter) {
            ctx.filter = 'blur(1px)';
            lyricsBgCanvasFilter = ctx.filter === 'blur(1px)';
        }
    }
    return lyricsBgCanvasFilter;
}

function setLyricsBackdropImage(url) {
    if (!url || url === lyricsBgSource) return;
    lyricsBgSource = url;
    const image = new Image();
    image.decoding = 'async';
    image.onload = () => {
        if (lyricsBgSource !== url) return;
        const size = 256;
        const art = document.createElement('canvas');
        art.width = size;
        art.height = size;
        const ctx = art.getContext('2d');
        ctx.beginPath();
        ctx.arc(size / 2, size / 2, size / 2, 0, Math.PI * 2);
        ctx.clip();
        const crop = Math.min(image.naturalWidth, image.naturalHeight);
        ctx.drawImage(image, (image.naturalWidth - crop) / 2, (image.naturalHeight - crop) / 2, crop, crop, 0, 0, size, size);
        lyricsBgArt = art;
        drawLyricsBackdrop(performance.now());
    };
    image.src = url;
}

function drawLyricsBackdrop(now) {
    const canvas = document.getElementById('lyricsFsCanvas');
    if (!canvas || !lyricsBgArt) return;
    const box = canvas.parentElement;
    const width = box.clientWidth;
    const height = box.clientHeight;
    if (!width || !height) return;
    const filter = lyricsBgSupportsFilter();
    const canvasWidth = filter ? LYRICS_BG_WIDTH : LYRICS_BG_FALLBACK_WIDTH;
    const canvasHeight = Math.max(1, Math.round(canvasWidth * height / width));
    if (canvas.width !== canvasWidth || canvas.height !== canvasHeight) {
        canvas.width = canvasWidth;
        canvas.height = canvasHeight;
    }
    canvas.classList.toggle('no-canvas-filter', !filter);
    const scale = canvasWidth / width;
    const narrow = window.innerWidth <= 900;
    const side = (narrow ? 3 : 2) * width;
    const layers = [
        { x: width * 1.5 - 3 * width, y: -0.2 * height, size: 3 * width, direction: -1 },
        { x: 0, y: height - side, size: side, direction: -1 },
        { x: width - side, y: 0, size: side, direction: 1 }
    ];
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const turn = still ? 0 : ((now % LYRICS_BG_PERIOD_MS) / LYRICS_BG_PERIOD_MS) * Math.PI * 2;
    const ctx = canvas.getContext('2d');
    ctx.filter = 'none';
    ctx.fillStyle = '#0b0b0b';
    ctx.fillRect(0, 0, canvasWidth, canvasHeight);
    if (filter) ctx.filter = `blur(${(40 * scale).toFixed(2)}px) saturate(2.5) brightness(0.65)`;
    layers.forEach(layer => {
        const radius = (layer.size * scale) / 2;
        ctx.save();
        ctx.translate(layer.x * scale + radius, layer.y * scale + radius);
        ctx.rotate(turn * layer.direction);
        ctx.drawImage(lyricsBgArt, -radius, -radius, radius * 2, radius * 2);
        ctx.restore();
    });
    ctx.filter = 'none';
}

function runLyricsBackdrop(now) {
    lyricsBgFrame = null;
    if (!lyricsFullscreenOpen) return;
    if (now - lyricsBgLastDraw >= LYRICS_BG_FRAME_MS) {
        lyricsBgLastDraw = now;
        drawLyricsBackdrop(now);
    }
    lyricsBgFrame = requestAnimationFrame(runLyricsBackdrop);
}

function startLyricsBackdrop() {
    if (lyricsBgFrame === null) lyricsBgFrame = requestAnimationFrame(runLyricsBackdrop);
}

function stopLyricsBackdrop() {
    if (lyricsBgFrame !== null) cancelAnimationFrame(lyricsBgFrame);
    lyricsBgFrame = null;
}

function updateLyricsFullscreenInfo(spotifyData) {
    document.getElementById('lyricsFsArt').src = spotifyData.album_art_url;
    setLyricsBackdropImage(spotifyData.album_art_url);
    document.getElementById('lyricsFsTrack').textContent = spotifyData.song;
    document.getElementById('lyricsFsArtist').textContent = spotifyData.artist;
}

function updateLyricsFullscreenProgress(progress, currentTimeText, totalTimeText) {
    if (!lyricsFullscreenOpen) return;
    document.getElementById('lyricsFsProgress').style.width = `${progress}%`;
    document.getElementById('lyricsFsCurrent').textContent = currentTimeText;
    document.getElementById('lyricsFsTotal').textContent = totalTimeText;
}

function openLyricsFullscreen() {
    if (lyricsFullscreenOpen) return;
    const overlay = document.getElementById('lyricsFullscreen');
    lyricsFullscreenOpen = true;
    document.getElementById('lyricsFsSlot').appendChild(document.getElementById('lyricsContainer'));
    overlay.hidden = false;
    document.documentElement.classList.add('lyrics-fs-open');
    drawLyricsBackdrop(performance.now());
    startLyricsBackdrop();
    document.getElementById('lyricsFsClose').focus({ preventScroll: true });
    if (overlay.requestFullscreen) overlay.requestFullscreen().catch(() => {});
}

function closeLyricsFullscreen() {
    if (!lyricsFullscreenOpen) return;
    lyricsFullscreenOpen = false;
    document.getElementById('lyricsCard').appendChild(document.getElementById('lyricsContainer'));
    document.getElementById('lyricsFullscreen').hidden = true;
    stopLyricsBackdrop();
    document.documentElement.classList.remove('lyrics-fs-open');
    if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
    document.getElementById('lyricsFsOpen').focus({ preventScroll: true });
}

function initializeLyricsFullscreen() {
    document.getElementById('lyricsFsOpen').addEventListener('click', openLyricsFullscreen);
    document.getElementById('lyricsFsClose').addEventListener('click', closeLyricsFullscreen);
    document.addEventListener('keydown', event => {
        if (event.key === 'Escape') closeLyricsFullscreen();
    });
    window.addEventListener('resize', () => {
        if (lyricsFullscreenOpen) drawLyricsBackdrop(performance.now());
    });
    document.addEventListener('fullscreenchange', () => {
        if (!document.fullscreenElement) closeLyricsFullscreen();
    });
}
