const obsidian = require('obsidian');
const {
    Plugin, PluginSettingTab, Setting, Menu, Notice, TFile, MarkdownView,
    requestUrl, parseYaml, stringifyYaml, setIcon, moment, editorLivePreviewField,
} = obsidian;
// Obsidian ships CodeMirror 6 to plugins at runtime; used to draw inline chips in Live Preview.
const { ViewPlugin, Decoration, WidgetType } = require('@codemirror/view');
const { RangeSetBuilder } = require('@codemirror/state');

const BLOCK = 'prettylink';
const LAYOUTS = ['card', 'cover', 'compact'];
const LAYOUT_ICONS = { card: 'layout-list', cover: 'image', compact: 'link' };
const KEY_ORDER = ['url', 'title', 'description', 'image', 'favicon', 'site', 'author', 'stars', 'language', 'layout'];
const MAX_DESCRIPTION = 280;
const COVER_HOSTS = ['roblox.com', 'youtube.com', 'youtu.be', 'vimeo.com', 'itch.io', 'twitch.tv', 'dribbble.com', 'behance.net', 'artstation.com'];
const GITHUB_RESERVED = ['orgs', 'topics', 'features', 'marketplace', 'settings', 'sponsors', 'about', 'pricing', 'login', 'explore', 'collections', 'trending', 'notifications', 'search'];
// Inline chips are plain Markdown links marked with the title "pretty":
// [Title](https://example.com "pretty"). Without the plugin they stay ordinary links.
const INLINE_MARK = 'pretty';
const INLINE_RE = () => /\[((?:\\.|[^\\\]\n])*)\]\((https?:\/\/[^\s)]+) "pretty"\)/g;
const MAX_CHIP_TITLE = 80;

// Sites whose own favicon sits behind bot protection (so the plugin can't load it):
// use the official icon from their open CDN instead.
const KNOWN_ICONS = {
    'itch.io': 'https://static.itch.io/images/app-icon.png',
    'drive.google.com': 'https://ssl.gstatic.com/images/branding/product/1x/drive_2020q4_32dp.png',
};
const BLOCK_RE = () => /(^|\n)([ \t>]*)(`{3,}|~{3,})prettylink[^\n]*\n([\s\S]*?)\n\2\3[ \t]*(?=\n|$)/g;

const DEFAULT_SETTINGS = {
    pasteAction: 'ask',
    defaultLayout: 'card',
    smartLayouts: true,
    showDescription: true,
    showFavicon: true,
    githubStats: true,
    inlinePaste: true,
    favicons: {},
};

// ---------- i18n ----------

const I18N = {
    en: {
        layout_card: 'Card',
        layout_cover: 'Cover',
        layout_compact: 'Compact',
        keep_link: 'Keep as link',
        refresh: 'Refresh',
        copy_url: 'Copy link',
        to_plain: 'Convert to plain link',
        more: 'More',
        copied: 'Link copied',
        loading: 'Loading preview…',
        failed: "Couldn't load a preview",
        retry: 'Retry',
        tiktok_video: (handle) => `Video by @${handle}`,
        tiktok_video_plain: 'TikTok video',
        tiktok_by: (name) => `${name} on TikTok`,
        fallback_notice: (host) => `${host} didn't share a preview, so the card is made from the link. It will try again next time, or use Refresh.`,
        block_not_found: "Couldn't find this card in the note. Save the note and try again.",
        drive_folder: 'Google Drive folder',
        drive_file: 'Google Drive file',
        gdoc: 'Google Doc',
        gsheet: 'Google Sheet',
        gslides: 'Google Slides',
        gform: 'Google Form',
        no_url: 'This card has no link',
        no_url_line: 'No link on this line',
        clipboard_not_url: 'The clipboard has no link',
        converted: (n) => `Cards converted: ${n}`,
        nothing_to_convert: 'No Link Embed blocks in this note',
        cmd_convert_line: 'Turn the link on this line into a card',
        cmd_insert_clipboard: 'Insert card from clipboard link',
        cmd_convert_embeds: 'Convert Link Embed blocks in this note',
        cmd_make_inline: 'Turn the link under the cursor into an inline chip',
        inline_chip: 'Inline chip',
        edit_source: 'Edit',
        no_url_cursor: 'No link under the cursor',
        s_inline: 'Inline chips when pasting into text',
        s_inline_desc: 'A link pasted in the middle of a line can become a small chip.',
        s_paste: 'When you paste a link',
        s_paste_desc: 'Applies when a link is pasted on an empty line.',
        s_paste_ask: 'Ask what to do',
        s_paste_card: 'Always make a card',
        s_paste_link: 'Do nothing',
        s_layout: 'Default look',
        s_smart: 'Pick the look by site',
        s_smart_desc: 'Videos and game pages get a large cover, the rest use the default look.',
        s_desc: 'Show description',
        s_favicon: 'Show site icon',
        s_github: 'GitHub repository stats',
        s_github_desc: 'Stars and main language for GitHub repository links.',
    },
    ru: {
        layout_card: 'Карточка',
        layout_cover: 'Обложка',
        layout_compact: 'Плашка',
        keep_link: 'Оставить ссылкой',
        refresh: 'Обновить',
        copy_url: 'Копировать ссылку',
        to_plain: 'Превратить в обычную ссылку',
        more: 'Ещё',
        copied: 'Ссылка скопирована',
        loading: 'Загружаю превью…',
        failed: 'Не удалось загрузить превью',
        retry: 'Повторить',
        tiktok_video: (handle) => `Видео @${handle}`,
        tiktok_video_plain: 'Видео в TikTok',
        tiktok_by: (name) => `${name} в TikTok`,
        fallback_notice: (host) => `${host} не отдал превью, карточка собрана из ссылки. В следующий раз плагин попробует снова, или нажми «Обновить».`,
        block_not_found: 'Не нашёл эту карточку в заметке. Сохрани заметку и попробуй ещё раз.',
        drive_folder: 'Папка на Google Диске',
        drive_file: 'Файл на Google Диске',
        gdoc: 'Google Документ',
        gsheet: 'Google Таблица',
        gslides: 'Google Презентация',
        gform: 'Google Форма',
        no_url: 'В карточке нет ссылки',
        no_url_line: 'На этой строке нет ссылки',
        clipboard_not_url: 'В буфере обмена нет ссылки',
        converted: (n) => `Превращено в карточки: ${n}`,
        nothing_to_convert: 'В заметке нет блоков Link Embed',
        cmd_convert_line: 'Превратить ссылку на строке в карточку',
        cmd_insert_clipboard: 'Вставить карточку из буфера обмена',
        cmd_convert_embeds: 'Превратить блоки Link Embed в заметке в карточки',
        cmd_make_inline: 'Превратить ссылку под курсором в плашку в тексте',
        inline_chip: 'Плашка в тексте',
        edit_source: 'Редактировать',
        no_url_cursor: 'Под курсором нет ссылки',
        s_inline: 'Плашки при вставке в текст',
        s_inline_desc: 'Ссылка, вставленная посреди строки, может стать маленькой плашкой.',
        s_paste: 'При вставке ссылки',
        s_paste_desc: 'Срабатывает, когда ссылка вставляется в пустую строку.',
        s_paste_ask: 'Спрашивать',
        s_paste_card: 'Сразу делать карточку',
        s_paste_link: 'Ничего не делать',
        s_layout: 'Вид по умолчанию',
        s_smart: 'Подбирать вид по сайту',
        s_smart_desc: 'Видео и страницы игр получают большую обложку, остальные ссылки вид по умолчанию.',
        s_desc: 'Показывать описание',
        s_favicon: 'Показывать иконку сайта',
        s_github: 'Статистика GitHub-репозиториев',
        s_github_desc: 'Звёзды и основной язык для ссылок на репозитории GitHub.',
    },
};

function t(key, ...args) {
    const locale = (moment && moment.locale && moment.locale()) || 'en';
    const lang = locale.startsWith('ru') ? 'ru' : 'en';
    const value = I18N[lang][key] !== undefined ? I18N[lang][key] : I18N.en[key];
    return typeof value === 'function' ? value(...args) : value;
}

// ---------- helpers ----------

function isUrl(text) {
    return /^https?:\/\/[^\s<>"]+$/i.test(text);
}

function extractUrl(line) {
    const text = line.trim().replace(/^[-*+]\s+/, '');
    if (isUrl(text)) return text;
    const md = text.match(/^\[[^\]]*\]\((https?:\/\/[^\s)]+)\)$/i);
    if (md) return md[1];
    const angle = text.match(/^<(https?:\/\/[^\s>]+)>$/i);
    if (angle) return angle[1];
    return null;
}

function hostOf(url) {
    try { return new URL(url).hostname.replace(/^www\./, ''); } catch (e) { return url; }
}

function hostMatches(host, list) {
    return list.some((h) => host === h || host.endsWith('.' + h));
}

function absolutize(value, base) {
    if (!value) return '';
    try { return new URL(value, base).href; } catch (e) { return ''; }
}

function clean(text, max) {
    if (!text) return '';
    let s = String(text).replace(/\s+/g, ' ').trim();
    if (max && s.length > max) s = s.slice(0, max - 1).replace(/\s+\S*$/, '') + '…';
    return s;
}

function formatCount(n) {
    if (n >= 1000000) return (n / 1000000).toFixed(1).replace(/\.0$/, '') + 'M';
    if (n >= 1000) return (n / 1000).toFixed(1).replace(/\.0$/, '') + 'k';
    return String(n);
}

function serialize(data) {
    const ordered = {};
    for (const key of KEY_ORDER) {
        const v = data[key];
        if (v !== undefined && v !== null && v !== '') ordered[key] = v;
    }
    return stringifyYaml(ordered).trimEnd();
}

function buildBlock(data) {
    return '```' + BLOCK + '\n' + serialize(data) + '\n```';
}

// A readable stand-in title made from the link: .../ultradependence -> "Ultradependence".
function googleKind(url) {
    try {
        const u = new URL(url);
        if (u.hostname === 'drive.google.com') return u.pathname.includes('/folders/') ? 'drive_folder' : 'drive_file';
        if (u.hostname === 'docs.google.com') {
            const kind = u.pathname.split('/')[1];
            return { document: 'gdoc', spreadsheets: 'gsheet', presentation: 'gslides', forms: 'gform' }[kind] || 'drive_file';
        }
    } catch (e) { /* not a URL */ }
    return null;
}

// Drive's "open?id=" links redirect through a sign-in check; the file view page is the one
// that carries a preview when the file is shared publicly.
function googleFetchUrl(url) {
    try {
        const u = new URL(url);
        if (u.hostname === 'drive.google.com' && u.pathname === '/open' && u.searchParams.get('id')) {
            return `https://drive.google.com/file/d/${u.searchParams.get('id')}/view`;
        }
    } catch (e) { /* keep the link */ }
    return url;
}

// What a card shows when the site gave nothing: a title from the link and the site name.
function stubFor(data) {
    return Object.assign({ site: hostOf(data.url) }, data, { title: data.title || titleFromUrl(data.url) });
}

// A block written by an older version from the link alone (no preview): load it again.
function isStubBlock(data) {
    if (!data.title) return false;
    const plain = Object.keys(data).every((k) => ['url', 'title', 'site', 'layout'].includes(k));
    const linkTitle = data.title === titleFromUrl(data.url) || data.title === oldTitleFromUrl(data.url);
    return plain && linkTitle && (!data.site || data.site === hostOf(data.url));
}

function titleFromUrl(url) {
    const google = googleKind(url);
    if (google) return t(google);
    return oldTitleFromUrl(url);
}

function oldTitleFromUrl(url) {
    try {
        const u = new URL(url);
        const last = u.pathname.split('/').filter(Boolean).pop();
        if (!last) return hostOf(url);
        const words = decodeURIComponent(last).replace(/\.[a-z0-9]{1,5}$/i, '').replace(/[-_+]+/g, ' ').trim();
        return words ? clean(words.charAt(0).toUpperCase() + words.slice(1), 120) : hostOf(url);
    } catch (e) { return url; }
}

// Splits a line around a chip and puts a card block in its place:
// "see [x](url "pretty") here" -> "see" / block / "here", keeping quote, indent and list nesting.
function chipLineToBlock(lineText, start, end, block) {
    const before = lineText.slice(0, start);
    const after = lineText.slice(end).trim();
    const prefix = (before.match(/^[ \t>]*/) || [''])[0];
    const rest = before.slice(prefix.length);
    const marker = (rest.match(/^(?:[-*+]|\d+[.)])[ \t]+/) || [''])[0];
    const inner = prefix + ' '.repeat(marker.length);
    const lines = block.split('\n');
    const out = [];
    if (rest.trim() && rest.trim() !== marker.trim()) {
        out.push(before.replace(/[ \t]+$/, ''));
        lines.forEach((l) => out.push(inner + l));
    } else {
        out.push(prefix + marker + lines[0]);
        lines.slice(1).forEach((l) => out.push(inner + l));
    }
    if (after) out.push(inner + after);
    return out.join('\n');
}

function escapeLinkText(text) {
    return String(text).replace(/[\\[\]]/g, '\\$&');
}

function unescapeLinkText(text) {
    return String(text).replace(/\\([\\[\]])/g, '$1');
}

function safeUrl(url) {
    return url.replace(/ /g, '%20').replace(/\(/g, '%28').replace(/\)/g, '%29');
}

// "::" inside [...] is read by Dataview as an inline field ([key:: value]), which breaks the chip.
function buildInline(title, url) {
    return `[${escapeLinkText(String(title).replace(/\s*::\s*/g, ': '))}](${url} "${INLINE_MARK}")`;
}

// True when `line` sits inside a fenced code block or the frontmatter.
function inCodeOrFrontmatter(editor, line) {
    let fence = null;
    let front = editor.getLine(0).trim() === '---';
    for (let i = front ? 1 : 0; i < line; i++) {
        const text = editor.getLine(i);
        if (front) { if (text.trim() === '---') front = false; continue; }
        const m = text.match(/^[\s>]*(`{3,}|~{3,})/);
        if (!m) continue;
        if (!fence) fence = m[1];
        else if (m[1][0] === fence[0] && m[1].length >= fence.length) fence = null;
    }
    return front || fence !== null;
}

// True when the cursor is inside inline code, a Markdown link target or a wikilink.
function insideMarkup(lineText, ch) {
    const before = lineText.slice(0, ch);
    if ((before.match(/`/g) || []).length % 2) return true;
    return /\]\($/.test(before) || /\[\[[^\]]*$/.test(before) || /<$/.test(before);
}

// Every prettylink block in the note's lines, with what sits before its fence
// (quote marks, indent, a list marker) and the matching prefix for its inner lines.
function findBlocks(lines) {
    const blocks = [];
    for (let i = 0; i < lines.length; i++) {
        const m = lines[i].match(/^([ \t>]*(?:(?:[-*+]|\d+[.)])[ \t]+)?)(`{3,}|~{3,})prettylink(?:[ \t].*)?$/);
        if (!m) continue;
        const lead = m[1];
        const fence = m[2];
        const col = lead.length;
        const inner = lead.replace(/(?:[-*+]|\d+[.)])[ \t]+$/, (mk) => ' '.repeat(mk.length));
        const body = [];
        let j = i + 1;
        for (; j < lines.length; j++) {
            const l = lines[j];
            const content = /^[ \t>]*$/.test(l.slice(0, col)) ? l.slice(col) : l.replace(/^[ \t>]*/, '');
            const bare = content.trim();
            if (bare.length >= fence.length && bare[0] === fence[0] && /^[`~]+$/.test(bare)) break;
            body.push(content);
        }
        if (j >= lines.length) break;
        blocks.push({ start: i, end: j, lead, inner, fence, body: body.join('\n') });
        i = j;
    }
    return blocks;
}

function normBlock(text) {
    return String(text).replace(/\r\n?/g, '\n').split('\n').map((l) => l.replace(/[ \t]+$/, '')).join('\n').trim();
}

function blockUrl(body) {
    const m = body.match(/^\s*url:\s*["']?(\S+?)["']?\s*$/m) || body.trim().match(/^(https?:\/\/\S+)$/m);
    return m ? m[1] : null;
}

function stripPrefix(body, prefix) {
    return body.split('\n').map((l) => (l.startsWith(prefix) ? l.slice(prefix.length) : l.replace(/^[ \t>]*/, ''))).join('\n');
}

function headerOf(res, name) {
    const h = res.headers || {};
    for (const k of Object.keys(h)) if (k.toLowerCase() === name) return String(h[k]);
    return '';
}

function decodeBody(res) {
    const buffer = res.arrayBuffer;
    let charset = (headerOf(res, 'content-type').match(/charset=["']?([\w-]+)/i) || [])[1];
    if (!charset && buffer) {
        const head = new TextDecoder('utf-8').decode(buffer.slice(0, 4096));
        charset = (head.match(/<meta[^>]+charset=["']?([\w-]+)/i) || [])[1];
    }
    if (buffer) {
        try { return new TextDecoder(charset || 'utf-8').decode(buffer); } catch (e) { /* unknown charset */ }
        return new TextDecoder('utf-8').decode(buffer);
    }
    return res.text;
}

// ---------- metadata ----------

const TIMEOUT_MS = 15000;

// requestUrl has no timeout of its own: a site that never answers would leave the card loading forever.
function request(params) {
    let timer;
    const timeout = new Promise((_, reject) => {
        timer = setTimeout(() => reject(new Error('Timed out')), TIMEOUT_MS);
    });
    return Promise.race([requestUrl(Object.assign({ throw: false }, params)), timeout])
        .finally(() => clearTimeout(timer));
}

async function fetchPage(url) {
    // A plain request with Obsidian's own headers: some sites (TikTok) only share their
    // preview tags with requests that look like this.
    const res = await request({ url, method: 'GET' });
    if (res.status >= 400) throw new Error('HTTP ' + res.status);
    return res;
}

function parseHtml(html, url) {
    const doc = new DOMParser().parseFromString(html, 'text/html');
    const meta = (...names) => {
        for (const n of names) {
            const el = doc.querySelector(`meta[property="${n}"], meta[name="${n}"], meta[itemprop="${n}"]`);
            const v = el && el.getAttribute('content');
            if (v && v.trim()) return v.trim();
        }
        return '';
    };
    const canonical = absolutize(meta('og:url'), url) || url;

    let favicon = '';
    const icons = Array.from(doc.querySelectorAll('link[rel~="icon"], link[rel="apple-touch-icon"]'));
    if (icons.length) {
        const score = (el) => {
            const href = el.getAttribute('href') || '';
            if ((el.getAttribute('type') || '').includes('svg') || /\.svg(\?|$)/i.test(href)) return 1000;
            const n = parseInt((el.getAttribute('sizes') || '').split('x')[0], 10) || 16;
            return n >= 32 && n <= 192 ? 500 - Math.abs(64 - n) : n;
        };
        icons.sort((a, b) => score(b) - score(a));
        favicon = absolutize(icons[0].getAttribute('href'), url);
    }
    if (!favicon) favicon = absolutize('/favicon.ico', url);

    const titleEl = doc.querySelector('title');
    return {
        title: clean(meta('og:title', 'twitter:title') || (titleEl ? titleEl.textContent : ''), 200),
        description: clean(meta('og:description', 'twitter:description', 'description'), MAX_DESCRIPTION),
        image: absolutize(meta('og:image:secure_url', 'og:image', 'og:image:url', 'twitter:image', 'twitter:image:src', 'image'), canonical),
        favicon,
        site: clean(meta('og:site_name', 'application-name'), 60),
    };
}

async function fetchGeneric(url) {
    const res = await fetchPage(url);
    const type = headerOf(res, 'content-type').toLowerCase();
    if (type && !type.includes('html')) {
        const name = decodeURIComponent(new URL(url).pathname.split('/').pop() || hostOf(url));
        return { title: name, image: type.startsWith('image/') ? url : '' };
    }
    const meta = parseHtml(decodeBody(res), url);
    // Steam titles pages "Steam Workshop::Item" / "Мастерская Steam::Item": keep the item's name.
    if (/(^|\.)(steamcommunity|steampowered)\.com$/i.test(hostOf(url)) && meta.title && meta.title.includes('::')) {
        meta.title = meta.title.split(/\s*::\s*/).filter(Boolean).pop();
        meta.site = meta.site || 'Steam';
    }
    return meta;
}

function youtubeId(url) {
    try {
        const u = new URL(url);
        const host = u.hostname.replace(/^(www|m|music)\./, '');
        if (host === 'youtu.be') return u.pathname.slice(1).split('/')[0] || null;
        if (host !== 'youtube.com') return null;
        if (u.searchParams.get('v')) return u.searchParams.get('v');
        const m = u.pathname.match(/^\/(shorts|embed|live)\/([\w-]+)/);
        return m ? m[2] : null;
    } catch (e) { return null; }
}

async function fetchYoutube(url) {
    const res = await request({
        url: 'https://www.youtube.com/oembed?format=json&url=' + encodeURIComponent(url),
        throw: false,
    });
    if (res.status >= 400) throw new Error('HTTP ' + res.status);
    const j = res.json;
    const id = youtubeId(url);
    return {
        title: clean(j.title, 200),
        author: clean(j.author_name, 80),
        image: id ? `https://i.ytimg.com/vi/${id}/hqdefault.jpg` : j.thumbnail_url,
        favicon: 'https://www.youtube.com/favicon.ico',
        site: 'YouTube',
    };
}

// itch.io game pages sit behind Cloudflare's bot check, but each creator's public game feed
// (itch.io/games/by-<creator>.xml) is open and lists title, short text and cover per game.
function itchGame(url) {
    try {
        const u = new URL(url);
        const m = u.hostname.match(/^([a-z0-9-]+)\.itch\.io$/i);
        const slug = u.pathname.split('/').filter(Boolean)[0];
        if (!m || !slug || m[1].toLowerCase() === 'www') return null;
        return { creator: m[1].toLowerCase(), link: `https://${m[1].toLowerCase()}.itch.io/${slug.toLowerCase()}` };
    } catch (e) { return null; }
}

// One feed request per creator for ten minutes: itch.io answers 429 to quick repeats,
// and a note often links several games by the same person.
const itchFeeds = new Map();
function itchFeed(creator) {
    const cached = itchFeeds.get(creator);
    if (cached && Date.now() - cached.at < 10 * 60 * 1000) return cached.promise;
    const feedUrl = `https://itch.io/games/by-${creator}.xml`;
    const promise = request({ url: feedUrl }).then(async (res) => {
        if (res.status === 429) {
            await new Promise((r) => setTimeout(r, 1500));
            res = await request({ url: feedUrl });
        }
        if (res.status >= 400) throw new Error('HTTP ' + res.status);
        return new DOMParser().parseFromString(decodeBody(res), 'text/xml');
    });
    promise.catch(() => itchFeeds.delete(creator));
    itchFeeds.set(creator, { at: Date.now(), promise });
    return promise;
}

async function fetchItch(url) {
    const game = itchGame(url);
    const xml = await itchFeed(game.creator);
    const norm = (v) => (v || '').trim().toLowerCase().replace(/\/+$/, '');
    const item = Array.from(xml.getElementsByTagName('item')).find((it) => {
        const text = (tag) => { const el = it.getElementsByTagName(tag)[0]; return el ? el.textContent : ''; };
        return norm(text('link')) === game.link || norm(text('guid')) === game.link;
    });
    if (!item) throw new Error('game not in the creator feed');
    const text = (tag) => { const el = item.getElementsByTagName(tag)[0]; return el ? el.textContent.trim() : ''; };
    const blurb = new DOMParser().parseFromString(text('description'), 'text/html').body.textContent;
    return {
        title: clean(text('plainTitle') || text('title'), 200),
        description: clean(blurb, MAX_DESCRIPTION),
        image: text('imageurl'),
        author: game.creator,
        site: 'itch.io',
    };
}

// Roblox game links (roblox.com/games/<placeId>/...): Roblox's open APIs give the name,
// description, creator and the wide game thumbnail. Share links (roblox.com/share?code=...)
// only resolve for signed-in users, so they keep what the page itself shows.
function robloxPlace(url) {
    try {
        const u = new URL(url);
        if (!/(^|\.)roblox\.com$/i.test(u.hostname)) return null;
        const m = u.pathname.match(/^\/(?:[a-z]{2}(?:-[a-z]{2})?\/)?games\/(\d+)/i);
        return m ? m[1] : null;
    } catch (e) { return null; }
}

async function fetchRoblox(url) {
    const place = robloxPlace(url);
    const json = async (u) => {
        const res = await request({ url: u });
        if (res.status >= 400) throw new Error('HTTP ' + res.status);
        return res.json;
    };
    const { universeId } = await json(`https://apis.roblox.com/universes/v1/places/${place}/universe`);
    if (!universeId) throw new Error('no universe');
    const game = ((await json(`https://games.roblox.com/v1/games?universeIds=${universeId}`)).data || [])[0];
    if (!game) throw new Error('no game');
    let image = '';
    try {
        const thumbs = (await json(`https://thumbnails.roblox.com/v1/games/multiget/thumbnails?universeIds=${universeId}&size=768x432&format=Png&countPerUniverse=1`)).data || [];
        const first = thumbs[0] && (thumbs[0].thumbnails || []).find((x) => x.state === 'Completed');
        image = first ? first.imageUrl : '';
        if (!image) {
            const icons = (await json(`https://thumbnails.roblox.com/v1/games/icons?universeIds=${universeId}&size=512x512&format=Png`)).data || [];
            image = icons[0] && icons[0].state === 'Completed' ? icons[0].imageUrl : '';
        }
    } catch (e) { /* card without a picture */ }
    return {
        title: clean(game.name, 200),
        description: clean(game.description, MAX_DESCRIPTION),
        image,
        author: clean(game.creator && game.creator.name, 80),
        favicon: 'https://images.rbxcdn.com/905bd722ee0a6ceda3caacde54c0b081.png',
        site: 'Roblox',
    };
}

function isTiktok(url) {
    return hostMatches(hostOf(url), ['tiktok.com']);
}

function tiktokHandle(url) {
    try {
        const m = new URL(url).pathname.match(/^\/@([\w.-]+)/);
        return m ? m[1] : null;
    } catch (e) { return null; }
}

// TikTok: the video page keeps its data in a JSON block (__UNIVERSAL_DATA_FOR_REHYDRATION__):
// caption, author and cover. Some responses also carry Open Graph tags. When the page has neither
// (the generic "TikTok - Make Your Day" shell), try TikTok's oEmbed, then the author handle in the link.
function parseTiktokPage(html, url) {
    const doc = new DOMParser().parseFromString(html, 'text/html');
    const script = doc.getElementById('__UNIVERSAL_DATA_FOR_REHYDRATION__');
    if (script) {
        try {
            const scope = (JSON.parse(script.textContent || '{}').__DEFAULT_SCOPE__) || {};
            const detail = scope['webapp.video-detail'] || {};
            const item = (detail.itemInfo && detail.itemInfo.itemStruct) || {};
            const author = item.author || {};
            const video = item.video || {};
            const share = detail.shareMeta || {};
            const name = author.nickname || author.uniqueId;
            if (item.id && (name || item.desc)) {
                return {
                    title: clean(share.title || (name ? t('tiktok_by', name) : ''), 200),
                    description: clean(item.desc || share.desc, MAX_DESCRIPTION),
                    image: video.cover || video.originCover || video.dynamicCover || '',
                    favicon: 'https://www.tiktok.com/favicon.ico',
                    site: 'TikTok',
                };
            }
        } catch (e) { /* fall through to the tags */ }
    }
    const page = parseHtml(html, url);
    if (page.title && !/make your day/i.test(page.title) && page.title.toLowerCase() !== 'tiktok') {
        return Object.assign({}, page, { site: 'TikTok', favicon: 'https://www.tiktok.com/favicon.ico' });
    }
    return null;
}

async function fetchTiktok(url) {
    try {
        const res = await fetchPage(url);
        const found = parseTiktokPage(decodeBody(res), url);
        if (found) return found;
    } catch (e) { /* try oEmbed */ }
    let j = {};
    try {
        const res = await request({ url: 'https://www.tiktok.com/oembed?url=' + encodeURIComponent(url) });
        if (res.status < 400) j = res.json || {};
    } catch (e) { /* use the link alone */ }
    const handle = (j.author_unique_id || tiktokHandle(url) || '').replace(/^@/, '');
    return {
        title: clean(j.title, 200) || (handle ? t('tiktok_video', handle) : t('tiktok_video_plain')),
        author: j.title ? clean(j.author_name, 80) : '',
        image: j.thumbnail_url || '',
        favicon: 'https://www.tiktok.com/favicon.ico',
        site: 'TikTok',
    };
}

function githubRepo(url) {
    try {
        const u = new URL(url);
        if (u.hostname.replace(/^www\./, '') !== 'github.com') return null;
        const parts = u.pathname.split('/').filter(Boolean);
        if (parts.length !== 2 || GITHUB_RESERVED.includes(parts[0])) return null;
        return parts[0] + '/' + parts[1].replace(/\.git$/, '');
    } catch (e) { return null; }
}

async function fetchGithubStats(repo) {
    const res = await request({
        url: 'https://api.github.com/repos/' + repo,
        headers: { 'Accept': 'application/vnd.github+json' },
        throw: false,
    });
    if (res.status >= 400) return {};
    const j = res.json;
    return {
        title: j.full_name,
        description: clean(j.description, MAX_DESCRIPTION),
        stars: typeof j.stargazers_count === 'number' ? j.stargazers_count : undefined,
        language: j.language || undefined,
    };
}

// ---------- plugin ----------

module.exports = class MyPrettyLinksPlugin extends Plugin {
    async onload() {
        await this.loadSettings();
        this.inflight = new Set();
        this.failed = new Set();

        this.registerMarkdownCodeBlockProcessor(BLOCK, (source, el, ctx) => this.processBlock(source, el, ctx));

        this.registerEvent(this.app.workspace.on('editor-paste', (evt, editor, info) => this.onPaste(evt, editor, info)));

        this.registerMarkdownPostProcessor((el, ctx) => this.renderInlineChips(el, ctx));
        this.registerEditorExtension(this.inlineChipExtension());

        this.addCommand({
            id: 'make-inline-chip',
            name: t('cmd_make_inline'),
            editorCallback: (editor, info) => this.makeInlineAtCursor(editor, info),
        });

        this.addCommand({
            id: 'convert-line',
            name: t('cmd_convert_line'),
            editorCallback: (editor) => {
                const line = editor.getCursor().line;
                const url = extractUrl(editor.getLine(line));
                if (!url) { new Notice(t('no_url_line')); return; }
                this.replaceLineWithCard(editor, line, url);
            },
        });

        this.addCommand({
            id: 'insert-from-clipboard',
            name: t('cmd_insert_clipboard'),
            editorCallback: async (editor) => {
                const text = ((await navigator.clipboard.readText()) || '').trim();
                if (!isUrl(text)) { new Notice(t('clipboard_not_url')); return; }
                editor.replaceSelection(buildBlock({ url: text }) + '\n');
            },
        });

        this.addCommand({
            id: 'convert-link-embed',
            name: t('cmd_convert_embeds'),
            editorCallback: (editor) => this.convertLinkEmbeds(editor),
        });

        this.addSettingTab(new PrettyLinksSettingTab(this.app, this));
    }

    async loadSettings() {
        this.settings = Object.assign({}, DEFAULT_SETTINGS, await this.loadData());
        this.settings.favicons = Object.assign({}, this.settings.favicons);
    }

    async saveSettings() {
        await this.saveData(this.settings);
    }

    // ----- paste -----

    onPaste(evt, editor, info) {
        if (evt.defaultPrevented || this.settings.pasteAction === 'link') return;
        const text = ((evt.clipboardData && evt.clipboardData.getData('text/plain')) || '').trim();
        if (!isUrl(text) || editor.somethingSelected()) return;
        const cursor = editor.getCursor();
        const lineText = editor.getLine(cursor.line);

        if (lineText.trim() !== '') {
            if (!this.settings.inlinePaste || insideMarkup(lineText, cursor.ch) || inCodeOrFrontmatter(editor, cursor.line)) return;
            evt.preventDefault();
            const path = info && info.file ? info.file.path : null;
            if (this.settings.pasteAction === 'card') {
                this.insertInline(editor, path, cursor, text, 0);
                return;
            }
            editor.replaceSelection(text);
            this.showInlinePasteMenu(editor, path, cursor, text);
            return;
        }
        if (inCodeOrFrontmatter(editor, cursor.line)) return;

        evt.preventDefault();
        if (this.settings.pasteAction === 'card') {
            this.replaceLineWithCard(editor, cursor.line, text, null, info && info.file ? info.file.path : null);
            return;
        }
        editor.replaceSelection(text);
        this.showPasteMenu(editor, cursor.line, text, info && info.file ? info.file.path : null);
    }

    menuPosition(editor, pos) {
        try {
            const cm = editor.cm;
            const coords = cm && cm.coordsAtPos ? cm.coordsAtPos(editor.posToOffset(pos)) : null;
            if (coords) return { x: coords.left, y: coords.bottom + 4 };
        } catch (e) { /* fall through */ }
        return { x: window.innerWidth / 2, y: window.innerHeight / 3 };
    }

    // ----- inline chips -----

    showInlinePasteMenu(editor, path, from, url) {
        const menu = new Menu();
        menu.addItem((item) => item.setTitle(t('inline_chip')).setIcon('link').onClick(() => {
            const to = { line: from.line, ch: from.ch + url.length };
            if (editor.getRange(from, to) !== url) return;
            this.insertInline(editor, path, from, url, url.length);
        }));
        menu.addItem((item) => item.setTitle(t('keep_link')).setIcon('x').onClick(() => {}));
        menu.showAtPosition(this.menuPosition(editor, { line: from.line, ch: from.ch + url.length }));
    }

    // Writes a chip with the site name as a stand-in title, then swaps in the page title once it loads.
    insertInline(editor, path, from, url, replaceLength, title) {
        const safe = safeUrl(url);
        const placeholder = buildInline(title || hostOf(url), safe);
        editor.replaceRange(placeholder, from, { line: from.line, ch: from.ch + replaceLength });
        editor.setCursor({ line: from.line, ch: from.ch + placeholder.length });
        if (!title) this.fillInlineTitle(path, placeholder, safe);
    }

    async fillInlineTitle(path, placeholder, url) {
        let meta;
        try { meta = await this.fetchMeta(url); } catch (e) { meta = { title: titleFromUrl(url) }; }
        this.rememberFavicon(url, meta.favicon);
        const title = clean(meta.title, MAX_CHIP_TITLE);
        if (!title) return;
        await this.replaceInNote(path, placeholder, buildInline(title, url));
    }

    // Replaces the first occurrence of `from` in the note, through the open editor when there is one.
    async replaceInNote(path, from, to) {
        const view = this.app.workspace.getActiveViewOfType(MarkdownView);
        if (view && view.file && (!path || view.file.path === path)) {
            const editor = view.editor;
            for (let i = 0; i < editor.lineCount(); i++) {
                const ch = editor.getLine(i).indexOf(from);
                if (ch < 0) continue;
                editor.replaceRange(to, { line: i, ch }, { line: i, ch: ch + from.length });
                return true;
            }
            return false;
        }
        const file = path && this.app.vault.getAbstractFileByPath(path);
        if (!(file instanceof TFile)) return false;
        let done = false;
        await this.app.vault.process(file, (text) => {
            const i = text.indexOf(from);
            if (i < 0) return text;
            done = true;
            return text.slice(0, i) + to + text.slice(i + from.length);
        });
        return done;
    }

    makeInlineAtCursor(editor, info) {
        const cursor = editor.getCursor();
        const text = editor.getLine(cursor.line);
        const path = info && info.file ? info.file.path : null;
        const patterns = [
            /\[((?:\\.|[^\\\]\n])*)\]\((https?:\/\/[^\s)]+)(?: "[^"]*")?\)/g,
            // Allows balanced parentheses (Wikipedia-style) and drops trailing punctuation.
            /<?(https?:\/\/(?:[^\s<>()]|\([^\s<>()]*\))+?)(?=[.,;:!?'"]*(?:\s|>|$))>?/g,
        ];
        for (const re of patterns) {
            let m;
            while ((m = re.exec(text))) {
                const start = m.index;
                const end = start + m[0].length;
                if (cursor.ch < start || cursor.ch > end) continue;
                const isMd = m.length > 2;
                const url = isMd ? m[2] : m[1];
                const title = isMd && m[1].trim() && m[1] !== url ? unescapeLinkText(m[1]) : null;
                this.insertInline(editor, path, { line: cursor.line, ch: start }, url, m[0].length, title);
                return;
            }
        }
        new Notice(t('no_url_cursor'));
    }

    iconFor(url, stored) {
        const host = hostOf(url);
        const known = Object.keys(KNOWN_ICONS).find((h) => host === h || host.endsWith('.' + h));
        if (known) return KNOWN_ICONS[known];
        return stored || this.settings.favicons[host] || absolutize('/favicon.ico', url);
    }

    rememberFavicon(url, favicon) {
        if (!favicon) return;
        const host = hostOf(url);
        if (this.settings.favicons[host] === favicon) return;
        this.settings.favicons[host] = favicon;
        clearTimeout(this.saveTimer);
        this.saveTimer = setTimeout(() => this.saveSettings(), 2000);
    }

    buildChip(title, url, onMenu) {
        const chip = createSpan({ cls: 'mpl-inline', attr: { 'aria-label': url, 'data-tooltip-position': 'top' } });
        if (this.settings.showFavicon) {
            const src = this.iconFor(url);
            const icon = chip.createEl('img', { cls: 'mpl-favicon', attr: { src, alt: '', referrerpolicy: 'no-referrer' } });
            icon.addEventListener('error', () => {
                const fallback = createSpan({ cls: 'mpl-favicon mpl-favicon--fallback' });
                setIcon(fallback, 'globe');
                icon.replaceWith(fallback);
            });
        }
        chip.createSpan({ cls: 'mpl-inline-title', text: title });
        this.copyButton(chip, url);
        this.bindOpen(chip, url);
        chip.addEventListener('contextmenu', (evt) => {
            evt.preventDefault();
            evt.stopPropagation();
            const menu = new Menu();
            menu.addItem((item) => item.setTitle(t('copy_url')).setIcon('copy').onClick(async () => {
                await navigator.clipboard.writeText(url);
                new Notice(t('copied'));
            }));
            if (onMenu) onMenu(menu, chip);
            menu.showAtMouseEvent(evt);
        });
        return chip;
    }

    // Reading view: swap marked links for chips.
    renderInlineChips(el, ctx) {
        const links = el.querySelectorAll('a.external-link');
        if (!links.length) return;
        let source = null;
        for (const a of Array.from(links)) {
            const href = a.getAttribute('href') || '';
            let marked = a.getAttribute('title') === INLINE_MARK || a.getAttribute('aria-label') === INLINE_MARK;
            if (!marked) {
                if (source === null) {
                    const info = ctx.getSectionInfo(el);
                    source = info ? info.text.split('\n').slice(info.lineStart, info.lineEnd + 1).join('\n') : '';
                }
                marked = source.includes('](' + href + ' "' + INLINE_MARK + '")');
            }
            if (marked && isUrl(href)) {
                const title = a.textContent || hostOf(href);
                a.replaceWith(this.buildChip(title, href, (menu) => this.addChipLayoutItems(menu, (layout) => this.chipToBlockInNote(ctx.sourcePath, title, href, layout))));
            }
        }
    }

    // Live Preview: draw chips in place of the link source, unless the cursor is on it.
    inlineChipExtension() {
        const plugin = this;

        class ChipWidget extends WidgetType {
            constructor(title, url) {
                super();
                this.title = title;
                this.url = url;
            }
            eq(other) { return other.title === this.title && other.url === this.url; }
            toDOM(view) {
                return plugin.buildChip(this.title, this.url, (menu, chip) => plugin.addEditorChipItems(menu, view, chip, this.title, this.url));
            }
            ignoreEvent() { return true; }
        }

        const isLive = (state) => {
            try { return state.field(editorLivePreviewField); } catch (e) { return false; }
        };

        const build = (view) => {
            const builder = new RangeSetBuilder();
            if (!isLive(view.state)) return builder.finish();
            const ranges = view.state.selection.ranges;
            for (const { from, to } of view.visibleRanges) {
                const text = view.state.doc.sliceString(from, to);
                const re = INLINE_RE();
                let m;
                while ((m = re.exec(text))) {
                    const start = from + m.index;
                    const end = start + m[0].length;
                    if (ranges.some((r) => r.from <= end && r.to >= start)) continue;
                    builder.add(start, end, Decoration.replace({ widget: new ChipWidget(unescapeLinkText(m[1]), m[2]) }));
                }
            }
            return builder.finish();
        };

        return ViewPlugin.fromClass(class {
            constructor(view) { this.decorations = build(view); }
            update(u) {
                if (u.docChanged || u.viewportChanged || u.selectionSet || isLive(u.startState) !== isLive(u.state)) {
                    this.decorations = build(u.view);
                }
            }
        }, { decorations: (v) => v.decorations });
    }

    addEditorChipItems(menu, view, chip, title, url) {
        const locate = () => {
            let pos;
            try { pos = view.posAtDOM(chip); } catch (e) { return null; }
            const line = view.state.doc.lineAt(pos);
            const re = INLINE_RE();
            let m;
            while ((m = re.exec(line.text))) {
                const from = line.from + m.index;
                const to = from + m[0].length;
                if (pos >= from && pos <= to) return { from, to };
            }
            return null;
        };
        const replace = (text) => {
            const at = locate();
            if (at) view.dispatch({ changes: { from: at.from, to: at.to, insert: text } });
        };
        this.addChipLayoutItems(menu, (layout) => {
            const at = locate();
            if (!at) return;
            const line = view.state.doc.lineAt(at.from);
            const text = chipLineToBlock(line.text, at.from - line.from, at.to - line.from, this.chipBlock(url, layout));
            view.dispatch({ changes: { from: line.from, to: line.to, insert: text } });
        });
        menu.addSeparator();
        menu.addItem((item) => item.setTitle(t('refresh')).setIcon('refresh-cw').onClick(async () => {
            let meta;
            try { meta = await this.fetchMeta(url); } catch (e) {
                // No preview: at least swap an unreadable link-made title for a readable one.
                const stub = titleFromUrl(url);
                if (stub !== title) replace(buildInline(stub, url));
                new Notice(t('failed'));
                return;
            }
            this.rememberFavicon(url, meta.favicon);
            const fresh = clean(meta.title, MAX_CHIP_TITLE);
            if (fresh) replace(buildInline(fresh, url));
        }));
        menu.addItem((item) => item.setTitle(t('edit_source')).setIcon('pencil').onClick(() => {
            const at = locate();
            if (at) { view.dispatch({ selection: { anchor: at.from + 1, head: at.from + 1 + escapeLinkText(title).length } }); view.focus(); }
        }));
        menu.addItem((item) => item.setTitle(t('to_plain')).setIcon('link-2').onClick(() => {
            replace(`[${escapeLinkText(title)}](${url})`);
        }));
    }

    showPasteMenu(editor, line, url, path) {
        const menu = new Menu();
        for (const layout of LAYOUTS) {
            menu.addItem((item) => item
                .setTitle(t('layout_' + layout))
                .setIcon(LAYOUT_ICONS[layout])
                .onClick(() => {
                    if (editor.getLine(line).trim() !== url) return;
                    this.replaceLineWithCard(editor, line, url, layout, path);
                }));
        }
        menu.addSeparator();
        menu.addItem((item) => item.setTitle(t('keep_link')).setIcon('x').onClick(() => {}));

        let coords = null;
        try {
            const cm = editor.cm;
            const offset = editor.posToOffset({ line, ch: editor.getLine(line).length });
            coords = cm && cm.coordsAtPos ? cm.coordsAtPos(offset) : null;
        } catch (e) { coords = null; }
        if (coords) menu.showAtPosition({ x: coords.left, y: coords.bottom + 4 });
        else menu.showAtPosition({ x: window.innerWidth / 2, y: window.innerHeight / 3 });
    }

    // "Compact" is no longer a block of its own: it becomes an inline chip, so the line stays
    // ordinary text and can be written around.
    replaceLineWithCard(editor, line, url, layout, path) {
        if ((layout || this.layoutFor(url)) === 'compact') {
            const text = editor.getLine(line);
            const ch = Math.max(0, text.indexOf(url));
            if (!path) { const f = this.app.workspace.getActiveFile(); path = f ? f.path : null; }
            this.insertInline(editor, path, { line, ch }, url, text.indexOf(url) >= 0 ? url.length : 0);
            return;
        }
        const data = { url };
        if (layout && layout !== this.layoutFor(url)) data.layout = layout;
        const text = editor.getLine(line);
        const indent = (text.match(/^\s*/) || [''])[0];
        const block = buildBlock(data).split('\n').map((l) => indent + l).join('\n');
        editor.replaceRange(block + '\n', { line, ch: 0 }, { line, ch: text.length });
        editor.setCursor({ line: line + block.split('\n').length, ch: 0 });
    }

    layoutFor(url) {
        if (this.settings.smartLayouts && hostMatches(hostOf(url), COVER_HOSTS)) return 'cover';
        return this.settings.defaultLayout;
    }

    // ----- Link Embed migration -----

    convertLinkEmbeds(editor) {
        const text = editor.getValue();
        let count = 0;
        const out = text.replace(/^([ \t]*)```embed[ \t]*\n([\s\S]*?)\n\1```[ \t]*$/gm, (whole, indent, body) => {
            let d;
            try { d = parseYaml(stripPrefix(body, indent)) || {}; } catch (e) { return whole; }
            if (!d.url) return whole;
            count++;
            const data = {
                url: d.url,
                title: clean(d.title, 200),
                description: clean(d.description, MAX_DESCRIPTION),
                image: d.image,
                favicon: d.favicon,
            };
            return buildBlock(data).split('\n').map((l) => indent + l).join('\n');
        });
        if (!count) { new Notice(t('nothing_to_convert')); return; }
        const cursor = editor.getCursor();
        editor.setValue(out);
        editor.setCursor(cursor);
        new Notice(t('converted', count));
    }

    // ----- rendering -----

    processBlock(source, el, ctx) {
        let data;
        try { data = parseYaml(source); } catch (e) { data = null; }
        if (typeof data === 'string') data = { url: data.trim() };
        if (!data || typeof data !== 'object') data = {};
        if (!data.url) {
            const first = source.trim().split('\n')[0];
            if (isUrl(first)) data = { url: first };
        }
        el.addClass('mpl-root');

        if (!data.url || !isUrl(String(data.url))) {
            el.createDiv({ cls: 'mpl-message', text: t('no_url') });
            return;
        }
        data.url = String(data.url);

        if (!data.title || isStubBlock(data)) {
            if (data.title) { data = { url: data.url, layout: data.layout }; if (!data.layout) delete data.layout; }
            const key = ctx.sourcePath + '|' + data.url;
            if (this.failed.has(key)) {
                this.renderCard(el, stubFor(data), source, ctx, el);
                return;
            }
            this.renderLoading(el, data);
            this.fillBlock(data, source, ctx, el, key);
            return;
        }
        this.renderCard(el, data, source, ctx);
    }

    async fillBlock(data, source, ctx, el, key) {
        if (this.inflight.has(key)) return;
        this.inflight.add(key);
        try {
            const meta = await this.fetchMeta(data.url);
            this.rememberFavicon(data.url, meta.favicon);
            if (!meta.title) meta.title = hostOf(data.url);
            const next = Object.assign({}, meta, data, { title: data.title || meta.title });
            const written = await this.updateBlock(ctx, source, next, el);
            if (!written) {
                el.empty();
                this.renderCard(el, next, source, ctx);
            }
        } catch (e) {
            // Some sites (Cloudflare-protected ones like itch.io) refuse non-browser requests.
            // Build the card from the link itself so the chosen look still applies; Refresh tries again later.
            // The stand-in is not written to the note, so the next time the note opens it tries again.
            console.warn('My Pretty Links: failed to fetch', data.url, e);
            if (!this.failed.has(key)) new Notice(t('fallback_notice', hostOf(data.url)));
            this.failed.add(key);
            el.empty();
            this.renderCard(el, stubFor(data), source, ctx, el);
        } finally {
            this.inflight.delete(key);
        }
    }

    async fetchMeta(url) {
        if (youtubeId(url)) {
            try { return await fetchYoutube(url); } catch (e) { /* fall back to the page */ }
        }
        if (isTiktok(url)) return fetchTiktok(url);
        if (robloxPlace(url)) {
            try { return await fetchRoblox(url); } catch (e) { /* fall back to the page */ }
        }
        if (googleKind(url)) {
            // Private files only give Google's sign-in page: treat that as "no preview".
            const meta = await fetchGeneric(googleFetchUrl(url));
            if (!meta.title || /sign[- ]?in|вход|войти|google accounts/i.test(meta.title)) throw new Error('private Google file');
            return meta;
        }
        if (itchGame(url)) {
            try { return await fetchItch(url); } catch (e) { /* fall back to the page */ }
        }
        const repo = githubRepo(url);
        let meta = {};
        try {
            meta = await fetchGeneric(url);
        } catch (e) {
            if (!repo) throw e;
        }
        if (repo && this.settings.githubStats) {
            const gh = await fetchGithubStats(repo).catch(() => ({}));
            meta = Object.assign({}, meta, gh, { site: 'GitHub' });
            if (!meta.title) meta.title = repo;
        }
        return meta;
    }

    // Rewrites the first prettylink block whose body matches `source`.
    // Finds the card's block in the note and replaces it. Tries, in order: the exact block text,
    // the line Obsidian drew the card from, then the card's link. Quotes, indents and list items
    // around the block are kept; Windows line endings are written back as they were.
    async rewriteBlock(ctx, source, makeReplacement, el, url) {
        const file = this.app.vault.getAbstractFileByPath(ctx.sourcePath);
        if (!(file instanceof TFile)) return false;
        let line = -1;
        try { const info = el && ctx.getSectionInfo && ctx.getSectionInfo(el); if (info) line = info.lineStart; } catch (e) { line = -1; }
        const target = normBlock(source);
        let done = false;
        await this.app.vault.process(file, (raw) => {
            const crlf = raw.includes('\r\n');
            const lines = (crlf ? raw.replace(/\r\n/g, '\n') : raw).split('\n');
            const blocks = findBlocks(lines);
            const block = blocks.find((b) => normBlock(b.body) === target)
                || (line >= 0 && blocks.find((b) => b.start === line))
                || (url && blocks.find((b) => blockUrl(b.body) === url));
            if (!block) return raw;
            const repl = makeReplacement(block.fence).split('\n');
            const next = [block.lead + repl[0]].concat(repl.slice(1).map((l) => block.inner + l));
            lines.splice(block.start, block.end - block.start + 1, ...next);
            done = true;
            const out = lines.join('\n');
            return crlf ? out.replace(/\n/g, '\r\n') : out;
        });
        if (!done) new Notice(t('block_not_found'));
        return done;
    }

    updateBlock(ctx, source, data, el) {
        return this.rewriteBlock(ctx, source, (fence) => fence + BLOCK + '\n' + serialize(data) + '\n' + fence, el, data.url);
    }

    renderLoading(el, data) {
        const card = el.createDiv({ cls: 'mpl-card mpl-card--card mpl-no-image mpl-loading' });
        const body = card.createDiv({ cls: 'mpl-body' });
        body.createDiv({ cls: 'mpl-site' }).createSpan({ cls: 'mpl-host', text: hostOf(data.url) });
        body.createDiv({ cls: 'mpl-title', text: t('loading') });
        body.createDiv({ cls: 'mpl-skeleton' });
        body.createDiv({ cls: 'mpl-skeleton mpl-skeleton--short' });
    }

    renderError(el, data, source, ctx, key) {
        const card = el.createDiv({ cls: 'mpl-card mpl-card--card mpl-no-image mpl-error' });
        this.bindOpen(card, data.url);
        const body = card.createDiv({ cls: 'mpl-body' });
        body.createDiv({ cls: 'mpl-site' }).createSpan({ cls: 'mpl-host', text: hostOf(data.url) });
        body.createDiv({ cls: 'mpl-title', text: data.url });
        const row = body.createDiv({ cls: 'mpl-error-row' });
        row.createSpan({ text: t('failed') });
        const retry = row.createEl('button', { cls: 'mpl-retry', text: t('retry') });
        retry.addEventListener('click', (evt) => {
            evt.preventDefault();
            evt.stopPropagation();
            this.failed.delete(key);
            el.empty();
            this.processBlock(source, el, ctx);
        });
    }

    renderCard(el, data, source, ctx) {
        const layout = LAYOUTS.includes(data.layout) ? data.layout : this.layoutFor(data.url);
        const card = el.createDiv({ cls: `mpl-card mpl-card--${layout}` });
        card.setAttr('title', data.url);
        this.bindOpen(card, data.url);

        if (layout !== 'compact') {
            if (data.image) {
                const thumb = card.createDiv({ cls: 'mpl-thumb' });
                const img = thumb.createEl('img', { attr: { src: data.image, alt: '', loading: 'lazy', referrerpolicy: 'no-referrer' } });
                img.addEventListener('error', () => { thumb.remove(); card.addClass('mpl-no-image'); });
            } else if (layout === 'cover') {
                // No picture: a tinted banner with the site icon keeps the cover look.
                const thumb = card.createDiv({ cls: 'mpl-thumb mpl-thumb--placeholder' });
                const big = thumb.createEl('img', { cls: 'mpl-placeholder-icon', attr: { src: this.iconFor(data.url, data.favicon), alt: '', referrerpolicy: 'no-referrer' } });
                big.addEventListener('error', () => {
                    const fallback = createSpan({ cls: 'mpl-placeholder-icon mpl-placeholder-icon--fallback' });
                    setIcon(fallback, 'globe');
                    big.replaceWith(fallback);
                });
            } else {
                card.addClass('mpl-no-image');
            }
        }

        const body = card.createDiv({ cls: 'mpl-body' });

        // The chip is one flat row: icon, title, host. Other layouts put icon and site name on their own line above the title.
        const compact = layout === 'compact';
        if (compact) el.addClass('mpl-root--compact');
        const site = compact ? body : body.createDiv({ cls: 'mpl-site' });
        if (this.settings.showFavicon) {
            const icon = site.createEl('img', { cls: 'mpl-favicon', attr: { src: this.iconFor(data.url, data.favicon), alt: '', referrerpolicy: 'no-referrer' } });
            icon.addEventListener('error', () => {
                const fallback = createSpan({ cls: 'mpl-favicon mpl-favicon--fallback' });
                setIcon(fallback, 'globe');
                icon.replaceWith(fallback);
            });
        }
        if (compact) {
            body.createDiv({ cls: 'mpl-title', text: String(data.title) });
            body.createSpan({ cls: 'mpl-host', text: hostOf(data.url) });
        } else {
            site.createSpan({ cls: 'mpl-host', text: data.site || hostOf(data.url) });
            body.createDiv({ cls: 'mpl-title', text: String(data.title) });
        }

        if (layout !== 'compact') {
            const sub = data.author || (this.settings.showDescription ? data.description : '');
            if (sub) body.createDiv({ cls: 'mpl-desc', text: String(sub) });

            if (data.stars !== undefined || data.language) {
                const stats = body.createDiv({ cls: 'mpl-stats' });
                if (data.language) {
                    const lang = stats.createSpan({ cls: 'mpl-stat' });
                    lang.createSpan({ cls: 'mpl-lang-dot' });
                    lang.createSpan({ text: String(data.language) });
                }
                if (data.stars !== undefined) {
                    const st = stats.createSpan({ cls: 'mpl-stat' });
                    setIcon(st.createSpan({ cls: 'mpl-stat-icon' }), 'star');
                    st.createSpan({ text: formatCount(Number(data.stars) || 0) });
                }
            }

            const tools = card.createDiv({ cls: 'mpl-tools' });
            this.copyButton(tools, data.url);
            const more = tools.createEl('button', { cls: 'mpl-tool clickable-icon', attr: { 'aria-label': t('more') } });
            setIcon(more, 'more-horizontal');
            more.addEventListener('click', (evt) => {
                evt.preventDefault();
                evt.stopPropagation();
                this.cardMenu(data, source, ctx, layout, el).showAtMouseEvent(evt);
            });
        } else {
            this.copyButton(body, data.url);
        }

        card.addEventListener('contextmenu', (evt) => {
            evt.preventDefault();
            evt.stopPropagation();
            this.cardMenu(data, source, ctx, layout, el).showAtMouseEvent(evt);
        });
    }

    copyButton(parent, url) {
        const btn = parent.createEl('button', { cls: 'mpl-tool mpl-copy clickable-icon', attr: { 'aria-label': t('copy_url') } });
        setIcon(btn, 'copy');
        let timer = null;
        btn.addEventListener('click', async (evt) => {
            evt.preventDefault();
            evt.stopPropagation();
            await navigator.clipboard.writeText(url);
            setIcon(btn, 'check');
            btn.addClass('is-done');
            btn.setAttr('aria-label', t('copied'));
            clearTimeout(timer);
            timer = setTimeout(() => {
                setIcon(btn, 'copy');
                btn.removeClass('is-done');
                btn.setAttr('aria-label', t('copy_url'));
            }, 1500);
        });
        return btn;
    }

    bindOpen(card, url) {
        card.addEventListener('click', (evt) => {
            if (evt.button !== 0) return;
            evt.preventDefault();
            evt.stopPropagation();
            window.open(url, '_blank');
        });
        card.addEventListener('auxclick', (evt) => {
            if (evt.button !== 1) return;
            evt.preventDefault();
            window.open(url, '_blank');
        });
    }

    chipBlock(url, layout) {
        const data = { url };
        if (layout !== this.layoutFor(data.url)) data.layout = layout;
        return buildBlock(data);
    }

    // Reading view: the chip's first occurrence in the note becomes a card block.
    async chipToBlockInNote(path, title, url, layout) {
        const file = path && this.app.vault.getAbstractFileByPath(path);
        if (!(file instanceof TFile)) return;
        const mark = buildInline(title, url);
        let done = false;
        await this.app.vault.process(file, (raw) => {
            const crlf = raw.includes('\r\n');
            const lines = (crlf ? raw.replace(/\r\n/g, '\n') : raw).split('\n');
            for (let i = 0; i < lines.length && !done; i++) {
                let at = lines[i].indexOf(mark);
                let len = mark.length;
                if (at < 0) {
                    const re = INLINE_RE();
                    let m;
                    while ((m = re.exec(lines[i]))) if (m[2] === url) { at = m.index; len = m[0].length; break; }
                }
                if (at < 0) continue;
                lines[i] = chipLineToBlock(lines[i], at, at + len, this.chipBlock(url, layout));
                done = true;
            }
            const out = lines.join('\n');
            return done ? (crlf ? out.replace(/\n/g, '\r\n') : out) : raw;
        });
        if (!done) new Notice(t('block_not_found'));
    }

    addChipLayoutItems(menu, toBlock) {
        menu.addSeparator();
        for (const layout of ['card', 'cover']) {
            menu.addItem((item) => item.setTitle(t('layout_' + layout)).setIcon(LAYOUT_ICONS[layout]).onClick(() => toBlock(layout)));
        }
    }

    async blockToChip(data, source, ctx, el) {
        const url = safeUrl(data.url);
        const title = clean(data.title, MAX_CHIP_TITLE);
        const chip = buildInline(title || hostOf(data.url), url);
        const done = await this.rewriteBlock(ctx, source, () => chip, el, data.url);
        if (done && !title) this.fillInlineTitle(ctx.sourcePath, chip, url);
    }

    cardMenu(data, source, ctx, current, el) {
        const menu = new Menu();
        for (const layout of LAYOUTS) {
            menu.addItem((item) => item
                .setTitle(t('layout_' + layout))
                .setIcon(LAYOUT_ICONS[layout])
                .setChecked(layout === current)
                .onClick(() => {
                    if (layout === 'compact') { this.blockToChip(data, source, ctx, el); return; }
                    const next = Object.assign({}, data);
                    if (layout === this.layoutFor(data.url)) delete next.layout;
                    else next.layout = layout;
                    this.updateBlock(ctx, source, next, el);
                }));
        }
        menu.addSeparator();
        menu.addItem((item) => item.setTitle(t('refresh')).setIcon('refresh-cw').onClick(() => {
            const keep = { url: data.url };
            if (data.layout) keep.layout = data.layout;
            const key = ctx.sourcePath + '|' + data.url;
            this.failed.delete(key);
            if (el && serialize(keep).trim() === source.trim()) {
                // Nothing in the note changes (a stand-in card), so Obsidian won't redraw: load it here.
                el.empty();
                this.renderLoading(el, keep);
                this.fillBlock(keep, source, ctx, el, key);
                return;
            }
            this.updateBlock(ctx, source, keep, el);
        }));
        menu.addItem((item) => item.setTitle(t('copy_url')).setIcon('copy').onClick(async () => {
            await navigator.clipboard.writeText(data.url);
            new Notice(t('copied'));
        }));
        menu.addItem((item) => item.setTitle(t('to_plain')).setIcon('link-2').onClick(() => {
            this.rewriteBlock(ctx, source, () => data.url, el, data.url);
        }));
        return menu;
    }
};

// ---------- settings ----------

class PrettyLinksSettingTab extends PluginSettingTab {
    constructor(app, plugin) {
        super(app, plugin);
        this.plugin = plugin;
    }

    display() {
        const { containerEl } = this;
        const s = this.plugin.settings;
        const save = () => this.plugin.saveSettings();
        containerEl.empty();

        new Setting(containerEl)
            .setName(t('s_paste'))
            .setDesc(t('s_paste_desc'))
            .addDropdown((d) => d
                .addOption('ask', t('s_paste_ask'))
                .addOption('card', t('s_paste_card'))
                .addOption('link', t('s_paste_link'))
                .setValue(s.pasteAction)
                .onChange((v) => { s.pasteAction = v; save(); }));

        new Setting(containerEl)
            .setName(t('s_inline'))
            .setDesc(t('s_inline_desc'))
            .addToggle((tg) => tg.setValue(s.inlinePaste).onChange((v) => { s.inlinePaste = v; save(); }));

        new Setting(containerEl)
            .setName(t('s_layout'))
            .addDropdown((d) => {
                for (const l of LAYOUTS) d.addOption(l, t('layout_' + l));
                d.setValue(s.defaultLayout).onChange((v) => { s.defaultLayout = v; save(); });
            });

        new Setting(containerEl)
            .setName(t('s_smart'))
            .setDesc(t('s_smart_desc'))
            .addToggle((tg) => tg.setValue(s.smartLayouts).onChange((v) => { s.smartLayouts = v; save(); }));

        new Setting(containerEl)
            .setName(t('s_desc'))
            .addToggle((tg) => tg.setValue(s.showDescription).onChange((v) => { s.showDescription = v; save(); }));

        new Setting(containerEl)
            .setName(t('s_favicon'))
            .addToggle((tg) => tg.setValue(s.showFavicon).onChange((v) => { s.showFavicon = v; save(); }));

        new Setting(containerEl)
            .setName(t('s_github'))
            .setDesc(t('s_github_desc'))
            .addToggle((tg) => tg.setValue(s.githubStats).onChange((v) => { s.githubStats = v; save(); }));
    }
}
