
const DP_CDN = 'https://cdn.discordapp.com';
const DP_SIMPLE_ICONS = 'https://cdn.jsdelivr.net/npm/simple-icons@13.21.0/icons';
const DP_APP_CACHE_KEY = 'discord-apps-v1';
const DP_APP_CACHE_TTL = 24 * 60 * 60 * 1000;
const DP_BADGE_LIMIT = 6;
const DP_STATUS_LABELS = { online: 'Online', idle: 'Idle', dnd: 'Do Not Disturb', offline: 'Offline', streaming: 'Streaming' };
const DP_CONNECTIONS = {
    domain: { icon: null, symbol: 'language', url: (c) => `https://${c.name}` },
    github: { icon: 'github', url: (c) => `https://github.com/${c.name}` },
    steam: { icon: 'steam', url: (c) => `https://steamcommunity.com/profiles/${c.id}` },
    youtube: { icon: 'youtube', url: (c) => `https://www.youtube.com/channel/${c.id}` },
    tiktok: { icon: 'tiktok', url: (c) => `https://www.tiktok.com/@${c.name}` },
    roblox: { icon: 'roblox', url: (c) => `https://www.roblox.com/users/${c.id}/profile` },
    spotify: { icon: 'spotify', url: (c) => `https://open.spotify.com/user/${c.id}` },
    twitch: { icon: 'twitch', url: (c) => `https://www.twitch.tv/${c.name}` },
    reddit: { icon: 'reddit', url: (c) => `https://www.reddit.com/user/${c.name}` },
    twitter: { icon: 'x', url: (c) => `https://x.com/${c.name}` },
    bluesky: { icon: 'bluesky', url: (c) => `https://bsky.app/profile/${c.name}` },
    instagram: { icon: 'instagram', url: (c) => `https://www.instagram.com/${c.name}` },
    facebook: { icon: 'facebook', url: null },
    battlenet: { icon: 'battledotnet', url: null },
    epicgames: { icon: 'epicgames', url: null },
    playstation: { icon: 'playstation', url: null },
    xbox: { fa: 'fa-xbox', url: (c) => `https://account.xbox.com/profile?gamertag=${encodeURIComponent(c.name)}` }
};
const DP_ACTIVITY_VERBS = { 0: 'Playing', 1: 'Streaming', 2: 'Listening to', 3: 'Watching', 5: 'Competing in' };

window.discordProfileState = window.discordProfileState || { dcdn: null, presence: null };

const dpAppRequests = new Map();
let dpTickTimer = null;
let dpActiveTab = 'board';
let dpLastTrigger = null;

function dpEl(tag, props, ...children) {
    const element = document.createElement(tag);
    if (props) {
        Object.entries(props).forEach(([key, value]) => {
            if (value === null || value === undefined || value === false) return;
            if (key === 'class') element.className = value;
            else if (key === 'text') element.textContent = value;
            else if (key === 'style') element.style.cssText = value;
            else if (key === 'dataset') Object.assign(element.dataset, value);
            else if (key.startsWith('on')) element.addEventListener(key.slice(2), value);
            else element.setAttribute(key, value === true ? '' : value);
        });
    }
    children.flat(Infinity).forEach((child) => {
        if (child === null || child === undefined || child === false) return;
        element.append(child instanceof Node ? child : String(child));
    });
    return element;
}

function dpSymbol(name, extraClass) {
    return dpEl('span', { class: `material-symbols-outlined${extraClass ? ` ${extraClass}` : ''}`, 'aria-hidden': 'true', text: name });
}

function dpSafeUrl(url) {
    try {
        const parsed = new URL(url);
        return parsed.protocol === 'https:' || parsed.protocol === 'http:' ? parsed.href : null;
    } catch (error) {
        return null;
    }
}

function dpColorHex(value) {
    return Number.isFinite(value) ? `#${Math.max(0, Math.round(value)).toString(16).padStart(6, '0')}` : null;
}

function dpLuminance(hex) {
    const value = parseInt(hex.slice(1), 16);
    const channel = (shift) => {
        const c = ((value >> shift) & 255) / 255;
        return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
    };
    return 0.2126 * channel(16) + 0.7152 * channel(8) + 0.0722 * channel(0);
}

function dpMemberSince(id) {
    try {
        const timestamp = Number((BigInt(id) >> 22n) + 1420070400000n);
        return new Date(timestamp).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
    } catch (error) {
        return '';
    }
}

function dpFormatDuration(ms) {
    const total = Math.max(0, Math.floor(ms / 1000));
    const hours = Math.floor(total / 3600);
    const minutes = Math.floor((total % 3600) / 60);
    const seconds = total % 60;
    const pad = (value) => String(value).padStart(2, '0');
    return hours > 0 ? `${hours}:${pad(minutes)}:${pad(seconds)}` : `${minutes}:${pad(seconds)}`;
}

function dpHumanize(tag) {
    const text = String(tag).replace(/_/g, ' ');
    return text.charAt(0).toUpperCase() + text.slice(1);
}

function dpRichText(text) {
    const fragment = document.createDocumentFragment();
    const pattern = /<(a?):([A-Za-z0-9_~]+):(\d+)>|(https?:\/\/[^\s<]+)|\n/g;
    let lastIndex = 0;
    let match;
    while ((match = pattern.exec(text)) !== null) {
        if (match.index > lastIndex) fragment.append(text.slice(lastIndex, match.index));
        if (match[3]) {
            fragment.append(dpEl('img', {
                class: 'dp-emoji',
                src: `${DP_CDN}/emojis/${match[3]}.${match[1] ? 'gif' : 'webp'}?size=48`,
                alt: `:${match[2]}:`,
                title: `:${match[2]}:`,
                loading: 'lazy'
            }));
        } else if (match[4]) {
            const href = dpSafeUrl(match[4]);
            fragment.append(href ? dpEl('a', { href, target: '_blank', rel: 'noopener noreferrer', text: match[4] }) : match[4]);
        } else {
            fragment.append(dpEl('br'));
        }
        lastIndex = pattern.lastIndex;
    }
    if (lastIndex < text.length) fragment.append(text.slice(lastIndex));
    return fragment;
}

function dpActivityImage(activity, key) {
    const value = activity.assets && activity.assets[key];
    if (!value) return null;
    if (value.startsWith('mp:')) return `https://media.discordapp.net/${value.slice(3)}`;
    if (value.startsWith('spotify:')) return `https://i.scdn.co/image/${value.slice(8)}`;
    if (value.startsWith('external:')) return value.slice(9);
    if (value.startsWith('https%3A%2F%2F')) return decodeURIComponent(value);
    if (!activity.application_id) return null;
    return `${DP_CDN}/app-assets/${activity.application_id}/${value}.png?size=256`;
}

function dpLoadAppCache() {
    try {
        return JSON.parse(localStorage.getItem(DP_APP_CACHE_KEY)) || {};
    } catch (error) {
        return {};
    }
}

function dpGetApp(id) {
    if (!id) return Promise.resolve(null);
    if (dpAppRequests.has(id)) return dpAppRequests.get(id);
    const cache = dpLoadAppCache();
    const cached = cache[id];
    if (cached && Date.now() - cached.time < DP_APP_CACHE_TTL) {
        const result = Promise.resolve(cached.app);
        dpAppRequests.set(id, result);
        return result;
    }
    const request = fetch(`https://discord.com/api/v10/applications/${id}/rpc`)
        .then((response) => (response.ok ? response.json() : null))
        .then((data) => {
            const app = data ? { id: data.id, name: data.name, icon: data.icon || null, cover: data.cover_image || null } : null;
            if (app) {
                const fresh = dpLoadAppCache();
                fresh[id] = { time: Date.now(), app };
                try {
                    localStorage.setItem(DP_APP_CACHE_KEY, JSON.stringify(fresh));
                } catch (error) {}
            }
            return app;
        })
        .catch(() => (cached ? cached.app : null));
    dpAppRequests.set(id, request);
    return request;
}

function dpAppIcon(app, id, size) {
    if (app && app.icon) return `${DP_CDN}/app-icons/${app.id}/${app.icon}.webp?size=${size}`;
    return `https://dcdn.dstn.to/app-icons/${id}.png?size=${size}`;
}

function dpGetData() {
    const state = window.discordProfileState;
    const dcdn = state.dcdn || {};
    const presence = state.presence || {};
    const lanyardUser = presence.discord_user || {};
    const user = { ...lanyardUser, ...(dcdn.user || {}) };
    if (!user.id) user.id = typeof coderId !== 'undefined' ? coderId : null;
    ['avatar', 'avatar_decoration_data', 'global_name', 'display_name_styles', 'primary_guild'].forEach((key) => {
        if (lanyardUser[key] !== undefined) user[key] = lanyardUser[key];
    });
    const profile = dcdn.user_profile || {};
    const activities = Array.isArray(presence.activities) ? presence.activities : [];
    const isStreaming = activities.some((activity) => activity.type === 1);
    return {
        user,
        profile,
        badges: dcdn.badges || [],
        connections: dcdn.connected_accounts || [],
        widgets: dcdn.widgets || [],
        activities,
        spotify: presence.listening_to_spotify ? presence.spotify : null,
        customStatus: activities.find((activity) => activity.type === 4) || null,
        status: isStreaming ? 'streaming' : (presence.discord_status || 'offline'),
        themeColors: Array.isArray(profile.theme_colors) ? profile.theme_colors.map(dpColorHex).filter(Boolean) : []
    };
}

function dpApplyTheme(element, data) {
    const [primary, accent] = data.themeColors;
    element.classList.toggle('dp-themed', !!primary);
    if (!primary) {
        element.style.removeProperty('--dp-theme-primary');
        element.style.removeProperty('--dp-theme-accent');
        element.classList.remove('dp-light');
        return;
    }
    const second = accent || primary;
    element.style.setProperty('--dp-theme-primary', primary);
    element.style.setProperty('--dp-theme-accent', second);
    element.classList.toggle('dp-light', (dpLuminance(primary) + dpLuminance(second)) / 2 > 0.4);
}

function dpBuildBanner(data, size) {
    const { user } = data;
    const banner = dpEl('div', { class: 'dp-banner' });
    if (user.banner) {
        const ext = user.banner.startsWith('a_') ? 'gif' : 'png';
        banner.append(dpEl('img', { src: `${DP_CDN}/banners/${user.id}/${user.banner}.${ext}?size=${size}`, alt: '', loading: 'lazy' }));
    } else {
        banner.style.background = user.banner_color || data.themeColors[0] || 'var(--md-sys-color-primary-container)';
    }
    return banner;
}

function dpBuildAvatar(data, options) {
    const { user } = data;
    let avatarUrl = `${DP_CDN}/embed/avatars/0.png`;
    if (user.avatar) {
        const ext = user.avatar.startsWith('a_') ? 'gif' : 'png';
        avatarUrl = `${DP_CDN}/avatars/${user.id}/${user.avatar}.${ext}?size=256`;
    }
    const tag = options.onClick ? 'button' : 'div';
    const avatar = dpEl(tag, {
        class: 'dp-avatar',
        type: options.onClick ? 'button' : null,
        'aria-label': options.onClick ? 'Open full profile' : null,
        onclick: options.onClick || null
    },
        dpEl('img', { class: 'dp-avatar-img', src: avatarUrl, alt: `${user.global_name || user.username || ''} avatar` }),
        dpEl('span', { class: `dp-status dp-status-${data.status}`, title: DP_STATUS_LABELS[data.status] || '', 'aria-label': DP_STATUS_LABELS[data.status] || '' })
    );
    const decoration = user.avatar_decoration_data && user.avatar_decoration_data.asset;
    if (decoration) {
        avatar.append(dpEl('img', {
            class: 'dp-avatar-decoration',
            src: `${DP_CDN}/avatar-decoration-presets/${decoration}.png?size=240&passthrough=true`,
            alt: ''
        }));
    }
    return avatar;
}

function dpBuildStatusBubble(data) {
    const status = data.customStatus;
    if (!status || (!status.state && !status.emoji)) return null;
    const bubble = dpEl('div', { class: 'dp-bubble' });
    if (status.emoji) {
        if (status.emoji.id) {
            bubble.append(dpEl('img', {
                class: 'dp-emoji',
                src: `${DP_CDN}/emojis/${status.emoji.id}.${status.emoji.animated ? 'gif' : 'webp'}?size=48`,
                alt: status.emoji.name ? `:${status.emoji.name}:` : ''
            }));
        } else if (status.emoji.name) {
            bubble.append(dpEl('span', { text: status.emoji.name }));
        }
    }
    if (status.state) bubble.append(dpEl('span', { class: 'dp-bubble-text', text: status.state }));
    return bubble;
}

function dpBuildNameBlock(data) {
    const { user, profile } = data;
    const name = dpEl('h2', { class: 'dp-name', text: user.global_name || user.username || '' });
    if (typeof applyNameEffect === 'function') applyNameEffect(name, user.global_name || user.username || '', 'hover');

    const meta = dpEl('div', { class: 'dp-meta' }, dpEl('span', { class: 'dp-username', text: user.username || '' }));
    if (profile.pronouns) {
        meta.append(dpEl('span', { class: 'dp-dot', 'aria-hidden': 'true', text: '•' }), dpEl('span', { text: profile.pronouns }));
    }
    const guild = user.primary_guild;
    if (guild && guild.tag && guild.identity_enabled !== false) {
        const chip = dpEl('span', { class: 'dp-tag', title: 'Server tag' });
        if (guild.badge && guild.identity_guild_id) {
            chip.append(dpEl('img', { src: `${DP_CDN}/clan-badges/${guild.identity_guild_id}/${guild.badge}.png?size=32`, alt: '' }));
        }
        chip.append(guild.tag);
        meta.append(chip);
    }
    return [name, meta];
}

function dpBuildBadges(data, showAll) {
    if (!data.badges.length) return null;
    const list = dpEl('div', { class: 'dp-badges' });
    const makeBadge = (badge) => {
        const image = dpEl('img', { src: `${DP_CDN}/badge-icons/${badge.icon}.png`, alt: badge.description || '' });
        const href = badge.link ? dpSafeUrl(badge.link) : null;
        return href
            ? dpEl('a', { class: 'dp-badge', href, target: '_blank', rel: 'noopener noreferrer', title: badge.description || '' }, image)
            : dpEl('span', { class: 'dp-badge', title: badge.description || '' }, image);
    };
    const limit = showAll ? data.badges.length : DP_BADGE_LIMIT;
    data.badges.slice(0, limit).forEach((badge) => list.append(makeBadge(badge)));
    const hidden = data.badges.slice(limit);
    if (hidden.length) {
        const more = dpEl('button', {
            class: 'dp-badge dp-badge-more',
            type: 'button',
            'aria-label': `Show ${hidden.length} more badges`,
            text: `+${hidden.length}`,
            onclick: () => {
                more.replaceWith(...hidden.map(makeBadge));
            }
        });
        list.append(more);
    }
    return list;
}

function dpBuildConnections(data) {
    if (!data.connections.length) return null;
    const list = dpEl('div', { class: 'dp-connections' });
    data.connections.forEach((connection) => {
        const type = DP_CONNECTIONS[connection.type] || { icon: null, symbol: 'link', url: null };
        let icon;
        if (type.fa) icon = dpEl('i', { class: `fa-brands ${type.fa} dp-connection-fa`, 'aria-hidden': 'true' });
        else if (type.icon) icon = dpEl('span', { class: 'dp-connection-icon', style: `--dp-icon: url('${DP_SIMPLE_ICONS}/${type.icon}.svg')`, 'aria-hidden': 'true' });
        else icon = dpSymbol(type.symbol || 'link', 'dp-connection-symbol');
        const href = type.url ? dpSafeUrl(type.url(connection)) : null;
        const label = dpEl('span', { class: 'dp-connection-name', text: connection.name });
        const content = [icon, label];
        if (connection.verified) content.push(dpSymbol('verified', 'dp-connection-verified'));
        if (href) content.push(dpSymbol('arrow_outward', 'dp-connection-open'));
        list.append(href
            ? dpEl('a', { class: 'dp-connection', href, target: '_blank', rel: 'noopener noreferrer', title: `${connection.type}: ${connection.name}` }, content)
            : dpEl('div', { class: 'dp-connection', title: `${connection.type}: ${connection.name}` }, content));
    });
    return list;
}

function dpBuildSpotifyCard(spotify, compact) {
    const card = dpEl('div', { class: `dp-activity dp-activity-spotify${compact ? ' dp-compact' : ''}` });
    card.append(dpEl('div', { class: 'dp-activity-head' },
        dpEl('span', { text: 'Listening to Spotify' }),
        dpEl('span', { class: 'dp-activity-head-icon', style: `--dp-icon: url('${DP_SIMPLE_ICONS}/spotify.svg')`, 'aria-hidden': 'true' })
    ));
    const body = dpEl('div', { class: 'dp-activity-body' });
    if (spotify.album_art_url) body.append(dpEl('img', { class: 'dp-activity-art', src: spotify.album_art_url, alt: spotify.album || '' }));
    const info = dpEl('div', { class: 'dp-activity-info' },
        dpEl('div', { class: 'dp-activity-name', text: spotify.song || '' }),
        dpEl('div', { class: 'dp-activity-line', text: spotify.artist ? spotify.artist.replace(/;/g, ',') : '' })
    );
    if (!compact && spotify.album) info.append(dpEl('div', { class: 'dp-activity-line', text: spotify.album }));
    const times = spotify.timestamps || {};
    if (times.start && times.end) {
        info.append(dpEl('div', { class: 'dp-progress', dataset: { start: times.start, end: times.end } },
            dpEl('div', { class: 'dp-progress-track' }, dpEl('div', { class: 'dp-progress-bar' })),
            dpEl('div', { class: 'dp-progress-times' }, dpEl('span', { class: 'dp-progress-now' }), dpEl('span', { class: 'dp-progress-end' }))
        ));
    }
    body.append(info);
    card.append(body);
    if (!compact && spotify.track_id) {
        card.append(dpEl('div', { class: 'dp-activity-actions' },
            dpEl('a', { class: 'dp-btn', href: `https://open.spotify.com/track/${encodeURIComponent(spotify.track_id)}`, target: '_blank', rel: 'noopener noreferrer' },
                dpSymbol('play_arrow'), 'Play on Spotify')
        ));
    }
    return card;
}

function dpBuildActivityCard(activity, compact) {
    const verb = DP_ACTIVITY_VERBS[activity.type] || 'Playing';
    const card = dpEl('div', { class: `dp-activity${compact ? ' dp-compact' : ''}` });
    card.append(dpEl('div', { class: 'dp-activity-head' }, dpEl('span', { text: activity.type === 1 ? 'Streaming' : verb })));
    const body = dpEl('div', { class: 'dp-activity-body' });
    const large = dpActivityImage(activity, 'large_image') || dpActivityImage(activity, 'small_image')
        || (activity.application_id ? `https://dcdn.dstn.to/app-icons/${activity.application_id}.png?size=256` : null);
    if (large) {
        const art = dpEl('div', { class: 'dp-activity-art-wrap' },
            dpEl('img', { class: 'dp-activity-art', src: large, alt: '', onerror: (event) => event.target.closest('.dp-activity-art-wrap').remove() })
        );
        const small = dpActivityImage(activity, 'large_image') ? dpActivityImage(activity, 'small_image') : null;
        if (small) art.append(dpEl('img', { class: 'dp-activity-small', src: small, alt: '', title: (activity.assets && activity.assets.small_text) || '' }));
        body.append(art);
    }
    const info = dpEl('div', { class: 'dp-activity-info' }, dpEl('div', { class: 'dp-activity-name', text: activity.name || '' }));
    if (activity.details) info.append(dpEl('div', { class: 'dp-activity-line', text: activity.details }));
    if (activity.state) info.append(dpEl('div', { class: 'dp-activity-line', text: activity.state }));
    const times = activity.timestamps || {};
    if (times.start && times.end) {
        info.append(dpEl('div', { class: 'dp-progress', dataset: { start: times.start, end: times.end } },
            dpEl('div', { class: 'dp-progress-track' }, dpEl('div', { class: 'dp-progress-bar' })),
            dpEl('div', { class: 'dp-progress-times' }, dpEl('span', { class: 'dp-progress-now' }), dpEl('span', { class: 'dp-progress-end' }))
        ));
    } else if (times.start) {
        info.append(dpEl('div', { class: 'dp-activity-elapsed', dataset: { start: times.start } },
            dpSymbol('sports_esports'), dpEl('span', { class: 'dp-elapsed-text' })));
    }
    body.append(info);
    card.append(body);

    if (!compact) {
        const actions = [];
        const streamUrl = activity.type === 1 && activity.url ? dpSafeUrl(activity.url) : null;
        if (streamUrl) actions.push(dpEl('a', { class: 'dp-btn', href: streamUrl, target: '_blank', rel: 'noopener noreferrer' }, dpSymbol('live_tv'), 'Watch'));
        const urls = (activity.metadata && activity.metadata.button_urls) || [];
        (activity.buttons || []).forEach((button, index) => {
            const label = typeof button === 'string' ? button : button.label;
            const href = dpSafeUrl(urls[index] || (button && button.url) || '');
            if (label && href) actions.push(dpEl('a', { class: 'dp-btn', href, target: '_blank', rel: 'noopener noreferrer', text: label }));
        });
        if (actions.length) card.append(dpEl('div', { class: 'dp-activity-actions' }, actions));
    }
    return card;
}

function dpBuildCurrentActivities(data, compact) {
    const cards = [];
    if (data.spotify) cards.push(dpBuildSpotifyCard(data.spotify, compact));
    data.activities
        .filter((activity) => activity.type !== 4 && !(activity.name === 'Spotify' && data.spotify))
        .forEach((activity) => cards.push(dpBuildActivityCard(activity, compact)));
    return cards;
}

const DP_GAME_COVERS = {
    '1402418491272986635': 'https://images.igdb.com/igdb/image/upload/t_cover_big/coa77e.jpg'
};
const DP_COVER_HOSTS = ['images.igdb.com', 'cdn.discordapp.com', 'media.discordapp.net'];

function dpDiscordCover(gameId) {
    const url = DP_GAME_COVERS[gameId] ? dpSafeUrl(DP_GAME_COVERS[gameId]) : null;
    if (!url) return null;
    if (!DP_COVER_HOSTS.includes(new URL(url).hostname)) return null;
    return url.replace('/t_cover_big/', '/t_cover_big_2x/');
}

const DP_PROXY = 'https://lyrics.meow67-2a4.workers.dev/?target=';
const DP_IGDB_CACHE_KEY = 'igdb-covers-v1';
const DP_IGDB_CACHE_TTL = 7 * 24 * 60 * 60 * 1000;
const dpIgdbRequests = new Map();

function dpNormName(name) {
    return String(name || '').toLowerCase().replace(/[^a-z0-9]/g, '');
}

function dpReadIgdbCache() {
    try {
        const cached = JSON.parse(localStorage.getItem(DP_IGDB_CACHE_KEY));
        if (cached && cached.covers && Date.now() - cached.time < DP_IGDB_CACHE_TTL) return cached;
    } catch (error) {}
    return { time: Date.now(), covers: {} };
}

function dpGetIgdbCover(name) {
    const key = dpNormName(name);
    if (!key) return Promise.resolve(null);
    const cache = dpReadIgdbCache();
    if (Object.prototype.hasOwnProperty.call(cache.covers, key)) return Promise.resolve(cache.covers[key]);
    if (dpIgdbRequests.has(key)) return dpIgdbRequests.get(key);
    const target = `https://www.igdb.com/search_autocomplete_all?q=${encodeURIComponent(name)}`;
    const request = fetch(`${DP_PROXY}${encodeURIComponent(target)}`)
        .then((response) => (response.ok ? response.json() : Promise.reject(new Error(`IGDB ${response.status}`))))
        .then((data) => {
            const games = (data && Array.isArray(data.game_suggest) ? data.game_suggest : [])
                .filter((game) => game && typeof game.cloudinary === 'string' && /^[a-z0-9]+$/i.test(game.cloudinary));
            const match = games.find((game) => dpNormName(game.name) === key);
            const url = match ? `https://images.igdb.com/igdb/image/upload/t_cover_big_2x/${match.cloudinary}.jpg` : null;
            const fresh = dpReadIgdbCache();
            fresh.covers[key] = url;
            try {
                localStorage.setItem(DP_IGDB_CACHE_KEY, JSON.stringify(fresh));
            } catch (error) {}
            return url;
        })
        .catch(() => null);
    dpIgdbRequests.set(key, request);
    return request;
}

const DP_STEAM_CACHE_KEY = 'discord-steam-ids-v2';
const DP_STEAM_CACHE_TTL = 7 * 24 * 60 * 60 * 1000;
const DP_TAG_ICONS = { love_it: 'thumb_up', better_than_you: 'military_tech', obsessed: 'favorite', open_to_play: 'waving_hand' };
let dpDetectablePromise = null;

function dpReadSteamCache() {
    try {
        const cached = JSON.parse(localStorage.getItem(DP_STEAM_CACHE_KEY));
        if (cached && cached.ids && Date.now() - cached.time < DP_STEAM_CACHE_TTL) return cached;
    } catch (error) {}
    return { time: Date.now(), ids: {} };
}

function dpGetSteamId(gameId) {
    const cache = dpReadSteamCache();
    if (Object.prototype.hasOwnProperty.call(cache.ids, gameId)) return Promise.resolve(cache.ids[gameId]);
    if (!dpDetectablePromise) {
        dpDetectablePromise = fetch('https://discord.com/api/v10/applications/detectable')
            .then((response) => (response.ok ? response.json() : []))
            .then((apps) => {
                const map = new Map();
                apps.forEach((app) => {
                    const steamIds = (app.third_party_skus || [])
                        .filter((sku) => sku.distributor === 'steam' && sku.id)
                        .map((sku) => sku.id);
                    if (steamIds.length) map.set(app.id, steamIds);
                });
                return map;
            })
            .catch(() => new Map());
    }
    return dpDetectablePromise.then((map) => {
        const steamIds = map.get(gameId) || [];
        const fresh = dpReadSteamCache();
        fresh.ids[gameId] = steamIds;
        try {
            localStorage.setItem(DP_STEAM_CACHE_KEY, JSON.stringify(fresh));
        } catch (error) {}
        return steamIds;
    });
}

function dpLoadFirstImage(urls) {
    return urls.reduce((chain, url) => chain.then((found) => found || new Promise((resolve) => {
        const image = new Image();
        image.onload = () => resolve(image.naturalWidth > 1 ? url : null);
        image.onerror = () => resolve(null);
        image.src = url;
    })), Promise.resolve(null));
}

function dpBuildGameArt(gameId, extraClass) {
    const icon = dpEl('img', { class: 'dp-game-art-icon', src: dpAppIcon(null, gameId, 128), alt: '', loading: 'lazy' });
    const fallback = dpEl('div', { class: 'dp-game-art-fallback' }, icon);
    const art = dpEl('div', { class: `dp-game-art${extraClass ? ` ${extraClass}` : ''}`, role: 'img', 'aria-label': 'Game' }, fallback);
    dpGetApp(gameId).then(async (app) => {
        const name = app ? app.name : 'Unknown game';
        art.title = name;
        art.setAttribute('aria-label', name);
        if (app && app.icon) icon.src = dpAppIcon(app, gameId, 128);
        if (app && app.cover) {
            icon.replaceWith(dpEl('img', { class: 'dp-game-art-cover', src: `${DP_CDN}/app-icons/${app.id}/${app.cover}.webp?size=512`, alt: '', loading: 'lazy' }));
        }

        const listed = dpDiscordCover(gameId);
        let url = listed ? await dpLoadFirstImage([listed]) : null;
        if (!url && app) {
            const igdb = await dpGetIgdbCover(app.name);
            if (igdb) url = await dpLoadFirstImage([igdb]);
        }
        if (!url) {
            const steamIds = await dpGetSteamId(gameId);
            if (Array.isArray(steamIds) && steamIds.length) {
                url = await dpLoadFirstImage(steamIds.flatMap((steamId) => [
                    `https://steamcdn-a.akamaihd.net/steam/apps/${steamId}/library_600x900.jpg`,
                    `https://shared.steamstatic.com/store_item_assets/steam/apps/${steamId}/library_600x900.jpg`
                ]));
            }
        }
        if (!url) return;
        art.append(dpEl('img', { class: 'dp-game-art-img', src: url, alt: '' }));
        art.classList.add('has-art');
    });
    return art;
}

function dpBuildWidget(widget) {
    const data = widget.data || {};
    if (data.type === 'favorite_games' && Array.isArray(data.games) && data.games.length) {
        return dpEl('div', { class: 'dp-widget' },
            dpEl('div', { class: 'dp-widget-title', text: data.games.length > 1 ? 'Favorite Games' : 'Favorite Game' }),
            data.games.map((game) => {
                const name = dpEl('div', { class: 'dp-favorite-name', text: '…' });
                const info = dpEl('div', { class: 'dp-favorite-info' }, name);
                if (game.comment) info.append(dpEl('p', { class: 'dp-favorite-comment', text: game.comment }));
                if (Array.isArray(game.tags) && game.tags.length) {
                    info.append(dpEl('div', { class: 'dp-chips' }, game.tags.map((tag) => dpEl('span', { class: 'dp-chip' },
                        dpSymbol(DP_TAG_ICONS[tag] || 'sell'), dpHumanize(tag)))));
                }
                dpGetApp(game.game_id).then((app) => {
                    name.textContent = app ? app.name : 'Unknown game';
                });
                return dpEl('div', { class: 'dp-favorite' }, dpBuildGameArt(game.game_id, 'dp-favorite-art'), info);
            })
        );
    }
    if (data.type === 'played_games' && Array.isArray(data.games) && data.games.length) {
        return dpEl('div', { class: 'dp-widget' },
            dpEl('div', { class: 'dp-widget-title', text: 'Games I Like' }),
            dpEl('div', { class: 'dp-games' }, data.games.map((game) => dpBuildGameArt(game.game_id)))
        );
    }
    return null;
}

function dpBuildEmpty(symbol, text) {
    return dpEl('div', { class: 'dp-empty' }, dpSymbol(symbol), dpEl('span', { text }));
}

function dpTick() {
    const now = Date.now();
    document.querySelectorAll('.dp-root .dp-progress').forEach((element) => {
        const start = Number(element.dataset.start);
        const end = Number(element.dataset.end);
        const duration = Math.max(1, end - start);
        const elapsed = Math.min(duration, Math.max(0, now - start));
        const bar = element.querySelector('.dp-progress-bar');
        const width = `${(elapsed / duration) * 100}%`;
        if (element.dataset.ready) {
            bar.style.width = width;
        } else {
            bar.style.transition = 'none';
            bar.style.width = width;
            void bar.offsetWidth;
            bar.style.transition = '';
            element.dataset.ready = '1';
        }
        element.querySelector('.dp-progress-now').textContent = dpFormatDuration(elapsed);
        element.querySelector('.dp-progress-end').textContent = dpFormatDuration(duration);
    });
    document.querySelectorAll('.dp-root .dp-activity-elapsed').forEach((element) => {
        element.querySelector('.dp-elapsed-text').textContent = `${dpFormatDuration(now - Number(element.dataset.start))} elapsed`;
    });
}

function dpStartTicking() {
    dpTick();
    if (!dpTickTimer) dpTickTimer = setInterval(dpTick, 1000);
}

function dpStopTicking() {
    clearInterval(dpTickTimer);
    dpTickTimer = null;
}

function initializeDiscordProfile() {
    const triggers = [...document.querySelectorAll('.coder-avatar-wrap, #profileCard .avatar-container')];
    if (!triggers.length) return;
    let trigger = triggers[0];
    triggers.forEach((element) => {
        element.setAttribute('role', 'button');
        element.setAttribute('tabindex', '0');
        element.setAttribute('aria-label', 'Open Discord profile');
        element.setAttribute('aria-haspopup', 'dialog');
        element.classList.add('dp-trigger');
    });

    const scrim = dpEl('div', { class: 'dp-scrim', id: 'dpScrim' });
    const popout = dpEl('div', { class: 'dp-root dp-popout', id: 'dpPopout', role: 'dialog', 'aria-label': 'Discord profile', tabindex: '-1' });
    const modal = dpEl('div', { class: 'dp-root dp-modal', id: 'dpModal', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Discord profile', tabindex: '-1' });
    document.body.append(scrim, popout, modal);

    const isOpen = (element) => element.classList.contains('open');
    const surfaceObserver = new ResizeObserver((entries) => {
        entries.forEach((entry) => {
            entry.target.style.setProperty('--dp-surface-height', `${entry.target.offsetHeight}px`);
        });
    });
    surfaceObserver.observe(popout);

    function renderPopout() {
        const data = dpGetData();
        dpApplyTheme(popout, data);
        const card = dpEl('div', { class: 'dp-card' });
        const head = dpEl('div', { class: 'dp-head' },
            dpBuildAvatar(data, { onClick: () => openModal('board') }),
            dpBuildStatusBubble(data)
        );
        const body = dpEl('div', { class: 'dp-body' }, dpBuildNameBlock(data), dpBuildBadges(data, true));

        const bio = data.user.bio || data.profile.bio;
        if (bio) {
            const bioText = dpEl('div', { class: 'dp-bio dp-bio-clamp' }, dpRichText(bio));
            body.append(bioText, dpEl('button', { class: 'dp-link-btn', type: 'button', text: 'View Full Bio', onclick: () => openModal('board') }));
        }

        const activityCards = dpBuildCurrentActivities(data, true);
        if (activityCards.length) {
            const first = activityCards[0];
            first.classList.add('dp-clickable');
            first.setAttribute('role', 'button');
            first.setAttribute('tabindex', '0');
            first.setAttribute('aria-label', 'View activity');
            first.addEventListener('click', () => openModal('activity'));
            first.addEventListener('keydown', (event) => {
                if (event.key === 'Enter' || event.key === ' ') {
                    event.preventDefault();
                    openModal('activity');
                }
            });
            body.append(first);
            if (activityCards.length > 1) {
                body.append(dpEl('button', { class: 'dp-link-btn', type: 'button', text: `+${activityCards.length - 1} more activities`, onclick: () => openModal('activity') }));
            }
        }

        body.append(dpEl('button', { class: 'dp-wide-btn', type: 'button', onclick: () => openModal('board') }, dpSymbol('open_in_full'), 'View Full Profile'));
        card.append(dpEl('div', { class: 'dp-top' }, dpBuildBanner(data, 600), head), body);
        popout.replaceChildren(card);
    }

    function renderModal() {
        const data = dpGetData();
        dpApplyTheme(modal, data);
        const side = dpEl('aside', { class: 'dp-side' });
        const head = dpEl('div', { class: 'dp-head' }, dpBuildAvatar(data, {}), dpBuildStatusBubble(data));
        const sideBody = dpEl('div', { class: 'dp-body' }, dpBuildNameBlock(data), dpBuildBadges(data, true));
        sideBody.append(dpEl('div', { class: 'dp-actions' },
            dpEl('a', { class: 'dp-btn dp-btn-primary', href: `https://discord.com/users/${data.user.id}`, target: '_blank', rel: 'noopener noreferrer' },
                dpSymbol('chat_bubble'), 'Open in Discord')
        ));
        const bio = data.user.bio || data.profile.bio;
        if (bio) sideBody.append(dpEl('section', { class: 'dp-field' }, dpEl('h3', { text: 'Bio' }), dpEl('div', { class: 'dp-bio' }, dpRichText(bio))));
        const since = dpMemberSince(data.user.id);
        if (since) sideBody.append(dpEl('section', { class: 'dp-field' }, dpEl('h3', { text: 'Member Since' }), dpEl('div', { class: 'dp-field-text', text: since })));
        const connections = dpBuildConnections(data);
        if (connections) sideBody.append(dpEl('section', { class: 'dp-field' }, dpEl('h3', { text: 'Connections' }), connections));
        side.append(dpEl('div', { class: 'dp-top' }, dpBuildBanner(data, 1024), head), sideBody);

        const tabs = [
            { id: 'board', label: 'Board' },
            { id: 'activity', label: 'Activity' }
        ];
        const tabList = dpEl('div', { class: 'dp-tabs', role: 'tablist' });
        const panels = dpEl('div', { class: 'dp-panels' });

        const boardPanel = dpEl('div', { class: 'dp-panel', role: 'tabpanel', id: 'dpPanel-board', 'aria-labelledby': 'dpTab-board' });
        const widgets = data.widgets.map(dpBuildWidget).filter(Boolean);
        boardPanel.append(...(widgets.length ? widgets : [dpBuildEmpty('dashboard', 'No widgets on this profile yet.')]));

        const activityPanel = dpEl('div', { class: 'dp-panel', role: 'tabpanel', id: 'dpPanel-activity', 'aria-labelledby': 'dpTab-activity' });
        const current = dpBuildCurrentActivities(data, false);
        activityPanel.append(dpEl('h3', { class: 'dp-panel-title', text: 'Current activity' }));
        activityPanel.append(...(current.length ? current : [dpBuildEmpty('bedtime', 'Not doing anything right now.')]));

        const panelMap = { board: boardPanel, activity: activityPanel };
        const selectTab = (id, focus) => {
            dpActiveTab = id;
            tabList.querySelectorAll('.dp-tab').forEach((tab) => {
                const active = tab.dataset.tab === id;
                tab.classList.toggle('active', active);
                tab.setAttribute('aria-selected', String(active));
                tab.tabIndex = active ? 0 : -1;
                if (active && focus) tab.focus();
            });
            Object.entries(panelMap).forEach(([key, panel]) => {
                panel.hidden = key !== id;
            });
        };
        tabs.forEach((tab, index) => {
            tabList.append(dpEl('button', {
                class: 'dp-tab',
                type: 'button',
                role: 'tab',
                id: `dpTab-${tab.id}`,
                'aria-controls': `dpPanel-${tab.id}`,
                dataset: { tab: tab.id },
                text: tab.label,
                onclick: () => selectTab(tab.id),
                onkeydown: (event) => {
                    if (event.key !== 'ArrowRight' && event.key !== 'ArrowLeft') return;
                    const next = tabs[(index + (event.key === 'ArrowRight' ? 1 : tabs.length - 1)) % tabs.length];
                    selectTab(next.id, true);
                }
            }));
        });
        panels.append(boardPanel, activityPanel);

        const main = dpEl('section', { class: 'dp-main' }, tabList, panels);
        const close = dpEl('button', { class: 'dp-close theme-icon-btn', type: 'button', 'aria-label': 'Close profile', onclick: closeAll }, dpSymbol('close'));
        const card = dpEl('div', { class: 'dp-modal-card' }, close, side, main);
        modal.replaceChildren(card);
        surfaceObserver.observe(card);
        selectTab(dpActiveTab);
    }

    function setOrigin(element, rect) {
        const box = element.getBoundingClientRect();
        const style = getComputedStyle(element);
        const left = box.width ? element.offsetLeft : parseFloat(style.left) || 0;
        const top = box.height ? element.offsetTop : parseFloat(style.top) || 0;
        element.style.setProperty('--dp-origin-x', `${rect.left + rect.width / 2 - left}px`);
        element.style.setProperty('--dp-origin-y', `${rect.top + rect.height / 2 - top}px`);
    }

    function positionPopout() {
        const rect = trigger.getBoundingClientRect();
        const margin = 16;
        const width = Math.min(340, window.innerWidth - margin * 2);
        const height = popout.offsetHeight || 480;
        let left;
        let top;
        if (window.innerWidth >= 720 && rect.right + margin + width <= window.innerWidth - margin) {
            left = rect.right + margin;
            top = rect.top;
        } else {
            left = (window.innerWidth - width) / 2;
            top = rect.bottom + 12;
        }
        top = Math.max(margin, Math.min(top, window.innerHeight - height - margin));
        popout.style.left = `${Math.round(left)}px`;
        popout.style.top = `${Math.round(top)}px`;
        popout.style.width = `${Math.round(width)}px`;
        setOrigin(popout, rect);
    }

    function ensureProfileData() {
        const state = window.discordProfileState;
        if (state && !state.dcdn && typeof fetchDcdnData === 'function') fetchDcdnData();
    }

    function openPopout() {
        ensureProfileData();
        renderPopout();
        dpLastTrigger = trigger;
        positionPopout();
        scrim.classList.add('open', 'dp-scrim-light');
        popout.classList.add('open');
        trigger.setAttribute('aria-expanded', 'true');
        dpStartTicking();
        popout.focus({ preventScroll: true });
    }

    function openModal(tab) {
        dpActiveTab = tab || dpActiveTab;
        ensureProfileData();
        renderModal();
        popout.classList.remove('open');
        void modal.offsetWidth;
        scrim.classList.add('open');
        scrim.classList.remove('dp-scrim-light');
        modal.classList.add('open');
        document.documentElement.classList.add('dp-lock');
        dpStartTicking();
        modal.focus({ preventScroll: true });
    }

    function closeAll() {
        const wasOpen = isOpen(popout) || isOpen(modal);
        popout.classList.remove('open');
        modal.classList.remove('open');
        scrim.classList.remove('open');
        document.documentElement.classList.remove('dp-lock');
        trigger.setAttribute('aria-expanded', 'false');
        dpStopTicking();
        if (wasOpen && dpLastTrigger) dpLastTrigger.focus({ preventScroll: true });
    }

    function toggleFrom(element) {
        if (isOpen(popout) && trigger === element) {
            closeAll();
            return;
        }
        if (isOpen(popout)) trigger.setAttribute('aria-expanded', 'false');
        trigger = element;
        openPopout();
    }

    triggers.forEach((element) => {
        element.addEventListener('click', () => toggleFrom(element));
        element.addEventListener('keydown', (event) => {
            if (event.key === 'Enter' || event.key === ' ') {
                event.preventDefault();
                toggleFrom(element);
            }
        });
    });
    scrim.addEventListener('click', closeAll);
    document.addEventListener('keydown', (event) => {
        if (event.key !== 'Escape') return;
        if (isOpen(modal) || isOpen(popout)) {
            event.stopPropagation();
            closeAll();
        }
    });
    window.addEventListener('resize', () => {
        if (isOpen(popout)) positionPopout();
    });
    window.addEventListener('scroll', () => {
        if (!isOpen(popout)) return;
        const rect = trigger.getBoundingClientRect();
        if (rect.bottom < 0 || rect.top > window.innerHeight) closeAll();
        else positionPopout();
    }, { passive: true });
    window.addEventListener('discordprofilechange', () => {
        if (isOpen(popout)) {
            renderPopout();
            positionPopout();
            dpTick();
        }
        if (isOpen(modal)) {
            const scroll = [...modal.querySelectorAll('.dp-side, .dp-panels')].map((element) => element.scrollTop);
            renderModal();
            modal.querySelectorAll('.dp-side, .dp-panels').forEach((element, index) => {
                element.scrollTop = scroll[index] || 0;
            });
            dpTick();
        }
    });
}
