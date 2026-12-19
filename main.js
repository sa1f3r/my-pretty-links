const obsidian = require('obsidian');
const {
    Plugin, PluginSettingTab, Setting, Menu, Notice, TFile,
    requestUrl, parseYaml, stringifyYaml, setIcon, moment,
} = obsidian;

const BLOCK = 'prettylink';
const LAYOUTS = ['card', 'cover', 'compact'];
const LAYOUT_ICONS = { card: 'layout-list', cover: 'image', compact: 'link' };
const KEY_ORDER = ['url', 'title', 'description', 'image', 'favicon', 'site', 'author', 'stars', 'language', 'layout'];
const MAX_DESCRIPTION = 280;
const COVER_HOSTS = ['youtube.com', 'youtu.be', 'vimeo.com', 'itch.io', 'twitch.tv', 'dribbble.com', 'behance.net', 'artstation.com'];
const GITHUB_RESERVED = ['orgs', 'topics', 'features', 'marketplace', 'settings', 'sponsors', 'about', 'pricing', 'login', 'explore', 'collections', 'trending', 'notifications', 'search'];
const BLOCK_RE = () => /(^|\n)([ \t>]*)(`{3,}|~{3,})prettylink[^\n]*\n([\s\S]*?)\n\2\3[ \t]*(?=\n|$)/g;

const DEFAULT_SETTINGS = {
    pasteAction: 'ask',
    defaultLayout: 'card',
    smartLayouts: true,
    showDescription: true,
    showFavicon: true,
    githubStats: true,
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
        no_url: 'This card has no link',
        no_url_line: 'No link on this line',
        clipboard_not_url: 'The clipboard has no link',
        converted: (n) => `Cards converted: ${n}`,
        nothing_to_convert: 'No Link Embed blocks in this note',
        cmd_convert_line: 'Turn the link on this line into a card',
        cmd_insert_clipboard: 'Insert card from clipboard link',
        cmd_convert_embeds: 'Convert Link Embed blocks in this note',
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
        no_url: 'В карточке нет ссылки',
        no_url_line: 'На этой строке нет ссылки',
        clipboard_not_url: 'В буфере обмена нет ссылки',
        converted: (n) => `Превращено в карточки: ${n}`,
        nothing_to_convert: 'В заметке нет блоков Link Embed',
        cmd_convert_line: 'Превратить ссылку на строке в карточку',
        cmd_insert_clipboard: 'Вставить карточку из буфера обмена',
        cmd_convert_embeds: 'Превратить блоки Link Embed в заметке в карточки',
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
    const res = await request({
        url,
        method: 'GET',
        headers: { 'Accept': 'text/html,application/xhtml+xml;q=0.9,*/*;q=0.8' },
    });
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
    return parseHtml(decodeBody(res), url);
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

        this.registerEvent(this.app.workspace.on('editor-paste', (evt, editor) => this.onPaste(evt, editor)));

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
    }

    async saveSettings() {
        await this.saveData(this.settings);
    }

    // ----- paste -----

    onPaste(evt, editor) {
        if (evt.defaultPrevented || this.settings.pasteAction === 'link') return;
        const text = ((evt.clipboardData && evt.clipboardData.getData('text/plain')) || '').trim();
        if (!isUrl(text) || editor.somethingSelected()) return;
        const cursor = editor.getCursor();
        if (editor.getLine(cursor.line).trim() !== '') return;

        evt.preventDefault();
        if (this.settings.pasteAction === 'card') {
            this.replaceLineWithCard(editor, cursor.line, text);
            return;
        }
        editor.replaceSelection(text);
        this.showPasteMenu(editor, cursor.line, text);
    }

    showPasteMenu(editor, line, url) {
        const menu = new Menu();
        for (const layout of LAYOUTS) {
            menu.addItem((item) => item
                .setTitle(t('layout_' + layout))
                .setIcon(LAYOUT_ICONS[layout])
                .onClick(() => {
                    if (editor.getLine(line).trim() !== url) return;
                    this.replaceLineWithCard(editor, line, url, layout);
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

    replaceLineWithCard(editor, line, url, layout) {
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

        if (!data.title) {
            const key = ctx.sourcePath + '|' + data.url;
            if (this.failed.has(key)) {
                this.renderError(el, data, source, ctx, key);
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
            if (!meta.title) meta.title = hostOf(data.url);
            const next = Object.assign({}, meta, data, { title: data.title || meta.title });
            const written = await this.updateBlock(ctx, source, next);
            if (!written) {
                el.empty();
                this.renderCard(el, next, serialize(next), ctx);
            }
        } catch (e) {
            console.warn('My Pretty Links: failed to fetch', data.url, e);
            this.failed.add(key);
            el.empty();
            this.renderError(el, data, source, ctx, key);
        } finally {
            this.inflight.delete(key);
        }
    }

    async fetchMeta(url) {
        if (youtubeId(url)) {
            try { return await fetchYoutube(url); } catch (e) { /* fall back to the page */ }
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
    async rewriteBlock(ctx, source, makeReplacement) {
        const file = this.app.vault.getAbstractFileByPath(ctx.sourcePath);
        if (!(file instanceof TFile)) return false;
        const target = source.trim();
        let done = false;
        await this.app.vault.process(file, (text) => text.replace(BLOCK_RE(), (whole, lead, prefix, fence, body) => {
            if (done || stripPrefix(body, prefix).trim() !== target) return whole;
            done = true;
            return lead + makeReplacement(fence).split('\n').map((l) => prefix + l).join('\n');
        }));
        return done;
    }

    updateBlock(ctx, source, data) {
        return this.rewriteBlock(ctx, source, (fence) => fence + BLOCK + '\n' + serialize(data) + '\n' + fence);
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
            const icon = site.createEl('img', { cls: 'mpl-favicon', attr: { src: data.favicon || absolutize('/favicon.ico', data.url), alt: '', referrerpolicy: 'no-referrer' } });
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
                this.cardMenu(data, source, ctx, layout).showAtMouseEvent(evt);
            });
        } else {
            this.copyButton(body, data.url);
        }

        card.addEventListener('contextmenu', (evt) => {
            evt.preventDefault();
            evt.stopPropagation();
            this.cardMenu(data, source, ctx, layout).showAtMouseEvent(evt);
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

    cardMenu(data, source, ctx, current) {
        const menu = new Menu();
        for (const layout of LAYOUTS) {
            menu.addItem((item) => item
                .setTitle(t('layout_' + layout))
                .setIcon(LAYOUT_ICONS[layout])
                .setChecked(layout === current)
                .onClick(() => {
                    const next = Object.assign({}, data);
                    if (layout === this.layoutFor(data.url)) delete next.layout;
                    else next.layout = layout;
                    this.updateBlock(ctx, source, next);
                }));
        }
        menu.addSeparator();
        menu.addItem((item) => item.setTitle(t('refresh')).setIcon('refresh-cw').onClick(() => {
            const keep = { url: data.url };
            if (data.layout) keep.layout = data.layout;
            this.failed.delete(ctx.sourcePath + '|' + data.url);
            this.updateBlock(ctx, source, keep);
        }));
        menu.addItem((item) => item.setTitle(t('copy_url')).setIcon('copy').onClick(async () => {
            await navigator.clipboard.writeText(data.url);
            new Notice(t('copied'));
        }));
        menu.addItem((item) => item.setTitle(t('to_plain')).setIcon('link-2').onClick(() => {
            this.rewriteBlock(ctx, source, () => data.url);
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
