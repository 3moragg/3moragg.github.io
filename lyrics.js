function parseLrc(text) {
    const entries = [];
    String(text || '').split(/\r?\n/).forEach(raw => {
        const stamps = [...raw.matchAll(/\[(\d+):(\d+(?:\.\d+)?)\]/g)];
        if (!stamps.length) return;
        const lineText = cleanLyricsText(raw.replace(/\[[^\]]*\]/g, '')).trim();
        stamps.forEach(m => entries.push({
            time: parseInt(m[1], 10) * 60 + parseFloat(m[2]),
            text: lineText
        }));
    });
    entries.sort((a, b) => a.time - b.time);
    return entries
        .map((entry, i) => ({
            Text: entry.text,
            StartTime: entry.time,
            EndTime: entries[i + 1] ? entries[i + 1].time : entry.time + 5
        }))
        .filter(line => line.Text);
}

// fetch آمن: يمرّر signal، ويتجاهل الإلغاء وأخطاء الشبكة بدون ما يكسر الموقع
async function safeFetchJson(url, signal) {
    try {
        const res = await fetch(url, { signal });
        if (!res.ok) return null;
        return await res.json();
    } catch (e) {
        if (e && e.name === 'AbortError') return null; // تغيّرت الأغنية، عادي
        console.warn('LRCLIB request failed:', e && e.message);
        return null;
    }
}

async function fetchLrclibLyrics(spotifyData, signal) {
    try {
        const artist = String(spotifyData.artist || '').split(';')[0].trim();
        const track = String(spotifyData.song || '').trim();
        if (!track) return null;

        const ts = spotifyData.timestamps || {};
        const duration = ts.end && ts.start ? Math.round((ts.end - ts.start) / 1000) : 0;
        const base = 'https://lrclib.net/api/';

        // 1) بحث مطابق تماماً
        const params = new URLSearchParams({ track_name: track, artist_name: artist });
        if (duration) params.set('duration', String(duration));
        let item = await safeFetchJson(`${base}get?${params}`, signal);

        // 2) إذا ما لقى، بحث عام
        if (!item || (!item.syncedLyrics && !item.plainLyrics)) {
            const results = await safeFetchJson(
                `${base}search?q=${encodeURIComponent(`${track} ${artist}`.trim())}`,
                signal
            );
            const usable = (Array.isArray(results) ? results : [])
                .filter(r => r && (r.syncedLyrics || r.plainLyrics));
            usable.sort((a, b) =>
                Math.abs((a.duration || 0) - duration) - Math.abs((b.duration || 0) - duration));
            item = usable[0] || null;
        }
        if (!item) return null;

        // ⚠️ هذا الجزء كان مقطوعاً في الصورة: عدّل شكل الإرجاع ليطابق كودك
        if (item.syncedLyrics) {
            const lines = parseLrc(item.syncedLyrics);
            if (lines.length) return { synced: true, lines };
        }
        if (item.plainLyrics) {
            return { synced: false, lines: String(item.plainLyrics).split(/\r?\n/).filter(Boolean).map(t => ({ Text: cleanLyricsText(t) })) };
        }
        return null;
    } catch (e) {
        if (!e || e.name !== 'AbortError') console.warn('Lyrics unavailable:', e && e.message);
        return null;
    }
}
