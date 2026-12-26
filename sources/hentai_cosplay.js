/* Hentai Cosplay: parse server-rendered video pages; media is native HLS from the page's <source>. */
Park.register({
  key: 'hentai_cosplay', name: 'Hentai Cosplay', version: '0.0.1', minAppVersion: '0.13.6',
  type: 'video', category: 'adult', color: '#EC4899',
  description: 'Cosplay 成人视频，支持最新与热门（原站搜索仅覆盖图集，故不提供视频搜索）',
  homepage: 'https://hentai-cosplay-xxx.com',
  domains: ['hentai-cosplay-xxx.com', 'hentai-cosplay.com'],
  language: 'zh-Hans',
  network: {mode: 'auto', origin: 'https://hentai-cosplay-xxx.com'},
  media: {mode: 'native', scope: 'session', origin: 'https://hentai-cosplay-xxx.com'},
  imageHeaders: {Referer: 'https://hentai-cosplay-xxx.com/'},
  linkPatterns: ['hentai-cosplay(?:-xxx)?\\.com/video/([a-z0-9][a-z0-9-]{0,200})/'],
  idPattern: '^[a-z0-9][a-z0-9-]{0,200}$',
  defaultFeed: 'latest',
  feeds: [
    {key: 'latest', label: '最新视频'},
    {key: 'ranking', label: '热门视频'},
  ],
  BASE: 'https://hentai-cosplay-xxx.com',
  async getHtml(url) {
    const res = await this.http.get(url);
    if (res.status === 404) throw Park.error('NOT_FOUND', '视频不存在');
    if (!res.ok) throw Park.error('HTTP', '站点返回 HTTP {status}', {params: {status: res.status}, status: res.status});
    return res.body;
  },
  cards(doc) {
    const items = [], seen = new Set();
    for (const li of doc.querySelectorAll('li')) {
      const a = li.querySelector('a[href*="/video/"]');
      if (!a) continue;
      const m = /^(?:https:\/\/hentai-cosplay(?:-xxx)?\.com)?\/video\/([a-z0-9][a-z0-9-]{0,200})\/$/.exec(a.getAttribute('href') || '');
      if (!m || seen.has(m[1])) continue;
      const img = li.querySelector('img');
      const cover = img && (img.getAttribute('src') || img.getAttribute('data-src') || '');
      const title = (img && img.getAttribute('alt')) || Park.html.text(li) || '';
      if (!title || !/^https?:\/\//.test(cover)) continue;
      seen.add(m[1]);
      items.push({id: m[1], title, cover, coverAspect: 3 / 4});
    }
    return items;
  },
  async listing(path, req) {
    const page = Math.max(1, Math.floor(Number(req.page) || 1));
    const url = this.BASE + path + (page > 1 ? 'page/' + page + '/' : '');
    const html = await this.getHtml(url);
    const doc = Park.html.parse(html);
    const items = this.cards(doc);
    return {items, page, hasNext: items.length > 0 && !!doc.querySelector('a[rel="next"][href]')};
  },
  async feed(key, req) {
    const routes = {latest: '/search-video/', ranking: '/ranking-video/'};
    if (!routes[key]) throw Park.error('CONFIG', '未知的列表');
    return this.listing(routes[key], req);
  },
  async detail(id) {
    const key = String(id).toLowerCase();
    if (!/^[a-z0-9][a-z0-9-]{0,200}$/.test(key)) throw Park.error('NOT_FOUND', '视频编号无效');
    const pageUrl = this.BASE + '/video/' + key + '/';
    const html = await this.getHtml(pageUrl);
    const doc = Park.html.parse(html);
    const ogTitle = doc.querySelector('meta[property="og:title"]');
    const h1 = doc.querySelector('h1');
    const title = ((ogTitle && ogTitle.getAttribute('content')) || Park.html.text(h1) || '').replace(/\s+-\s+Hentai Cosplay\s*$/i, '');
    if (!title) throw Park.error('NOT_FOUND', '视频不存在');
    const ogImage = doc.querySelector('meta[property="og:image"]');
    const ogDesc = doc.querySelector('meta[property="og:description"]');
    const tags = [];
    for (const a of doc.querySelectorAll('a[href^="/search/tag/"]')) {
      const name = Park.html.text(a);
      if (name && name.length <= 60 && !tags.some(t => t.name === name)) tags.push({name, keyword: name});
    }
    const related = this.cards(doc).filter(i => i.id !== key);
    return {
      id: key, title, cover: (ogImage && ogImage.getAttribute('content')) || '', coverAspect: 16 / 9,
      url: pageUrl, description: (ogDesc && ogDesc.getAttribute('content')) || '',
      authors: [], tags: tags.length ? [{namespace: 'tag', label: '标签', tags}] : [], chapters: null, singleChapterId: '_', related,
    };
  },
  extractMedia(html) {
    const patterns = [
      /<video[\s\S]*?<source[^>]+src=["'](https:[^"']+)["']/i,
      /<source[^>]+src=["'](https:[^"']+\.m3u8[^"']*)["']/i,
      /["'](https:[^"'\s<]+\.m3u8[^"'\s<]*)["']/i,
    ];
    for (const re of patterns) {
      const m = re.exec(html);
      if (m && m[1]) return m[1].replace(/&amp;/g, '&');
    }
    return '';
  },
  async videos(id) {
    const key = String(id).toLowerCase();
    if (!/^[a-z0-9][a-z0-9-]{0,200}$/.test(key)) throw Park.error('NOT_FOUND', '视频编号无效');
    const pageUrl = this.BASE + '/video/' + key + '/';
    const html = await this.getHtml(pageUrl);
    const raw = this.extractMedia(html);
    const u = raw && Park.url.parse(raw, pageUrl, [new URL(raw).hostname]);
    if (!u || !/\.m3u8$/i.test(u.pathname + (u.search ? '' : '')) && !/m3u8/i.test(raw)) {
      throw Park.error('UNSUPPORTED', '此视频没有可用的 HLS 源');
    }
    return [{url: u.href, quality: 1080, label: '原画', format: 'hls', preferred: true,
      headers: {Referer: pageUrl}}];
  },
  async resolveContentLink(link) {
    const m = /^https:\/\/hentai-cosplay(?:-xxx)?\.com\/video\/([a-z0-9][a-z0-9-]{0,200})\/$/.exec(String(link || ''));
    return m ? {type: 'work', id: m[1]} : null;
  },
});
