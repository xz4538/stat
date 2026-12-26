/* GetAV: parse server-rendered pages and embedded videoSources; never execute remote scripts. */
Park.register({
  key: 'getav', name: 'GetAV', version: '0.0.1', minAppVersion: '0.13.6',
  type: 'video', category: 'jav', color: '#F97316',
  description: '日本AV影片，支持热门、最新、4K、搜索与 HLS 播放',
  homepage: 'https://getav.co/zh',
  domains: ['getav.co', 'getav.net', 'worldstatic.com'],
  language: 'zh-Hans',
  network: {mode: 'auto', origin: 'https://getav.co'},
  media: {mode: 'native', scope: 'session', origin: 'https://getav.co'},
  imageHeaders: {Referer: 'https://getav.co/'},
  linkPatterns: ['getav\\.(?:co|net)/zh/videos/([a-z0-9][a-z0-9-]{0,80})'],
  idPattern: '^[a-z0-9][a-z0-9-]{0,80}$', idExample: 'avop-227',
  defaultFeed: 'hot',
  feeds: [
    {key: 'hot', label: '热门'},
    {key: 'latest', label: '最新'},
    {key: '4k', label: '4K'},
    {key: 'censored', label: '有码'},
  ],
  searchHint: '输入番号、演员或标题',
  BASE: 'https://getav.co',
  async getHtml(url, params) {
    const headers = {Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8', 'Accept-Language': 'zh-CN,zh;q=0.9,en;q=0.8'};
    const res = await this.http.get(url, params ? {params, headers} : {headers});
    if (res.status === 404) throw Park.error('NOT_FOUND', '影片不存在');
    if (!res.ok) throw Park.error('HTTP', 'GetAV 返回 HTTP {status}', {params: {status: res.status}, status: res.status});
    return res.body;
  },
  cards(doc) {
    const items = [], seen = new Set();
    for (const a of doc.querySelectorAll('a[href^="/zh/videos/"]')) {
      const href = (a.getAttribute('href') || '').split('?')[0].replace(/\/$/, '');
      const m = /^\/zh\/videos\/([a-z0-9][a-z0-9-]{0,80})$/.exec(href);
      if (!m || seen.has(m[1])) continue;
      const img = a.querySelector('img');
      const cover = img && (img.getAttribute('src') || img.getAttribute('data-src'));
      const title = (img && img.getAttribute('alt')) || Park.html.text(a);
      if (!title || !/^https:\/\//.test(cover || '')) continue;
      seen.add(m[1]);
      items.push({id: m[1], title, cover, coverAspect: 16 / 9});
    }
    return items;
  },
  hasNextPage(doc, html, page, basePath) {
    if (doc.querySelector('a[rel="next"]')) return true;
    return new RegExp('[?&]page=' + (page + 1) + '(?:[&#"]|$)').test(html);
  },
  async listing(path, req, params = {}) {
    const page = Math.max(1, Math.floor(Number(req.page) || 1));
    const html = await this.getHtml(this.BASE + path, {page, ...params});
    const doc = Park.html.parse(html);
    const items = this.cards(doc);
    return {items, page, hasNext: items.length > 0 && this.hasNextPage(doc, html, page)};
  },
  async feed(key, req) {
    const routes = {
      hot: ['/zh/hot', {sort: 'views'}],
      latest: ['/zh/latest', {sort: 'uploadDate'}],
      '4k': ['/zh/4k', {}],
      censored: ['/zh/censored', {source: 'uc', sort: 'latest'}],
    };
    const route = routes[key];
    if (!route) throw Park.error('CONFIG', '未知的列表');
    return this.listing(route[0], req, route[1]);
  },
  async search(req) {
    const keyword = String(req.keyword || '').trim();
    const page = Math.max(1, Math.floor(Number(req.page) || 1));
    if (!keyword) return {items: [], page: 1, hasNext: false};
    const html = await this.getHtml(this.BASE + '/zh/search', {q: keyword, page});
    const doc = Park.html.parse(html);
    const items = this.cards(doc);
    return {items, page, hasNext: items.length > 0 && this.hasNextPage(doc, html, page)};
  },
  ld(doc) {
    for (const s of doc.querySelectorAll('script[type="application/ld+json"]')) {
      try {
        const d = JSON.parse(s.textContent);
        const rows = Array.isArray(d) ? d : [d];
        const v = rows.find(x => x && x['@type'] === 'VideoObject');
        if (v) return v;
      } catch (_) { /* ignore invalid JSON-LD */ }
    }
    return null;
  },
  async detail(id) {
    const key = String(id).toLowerCase();
    if (!/^[a-z0-9][a-z0-9-]{0,80}$/.test(key)) throw Park.error('NOT_FOUND', '影片编号无效');
    const pageUrl = this.BASE + '/zh/videos/' + key;
    const html = await this.getHtml(pageUrl);
    const doc = Park.html.parse(html);
    const data = this.ld(doc);
    const h1 = doc.querySelector('h1');
    const meta = doc.querySelector('meta[property="og:title"]');
    const title = (data && data.name) || Park.html.text(h1) || (meta && meta.getAttribute('content') || '').replace(/\s*\|\s*GetAV.*$/, '');
    if (!title) throw Park.error('NOT_FOUND', '影片不存在');
    const img = doc.querySelector('meta[property="og:image"]');
    const cover = (data && data.thumbnailUrl) || (img && img.getAttribute('content')) || '';
    const authors = [], genres = [], publishers = [], directors = [];
    const collect = (prefix, list) => {
      for (const a of doc.querySelectorAll(`a[href^="${prefix}"]`)) {
        const name = Park.html.text(a);
        if (name && !list.some(x => x.name === name)) list.push({name, keyword: name});
      }
    };
    collect('/zh/stars/', authors);
    collect('/zh/genres/', genres);
    collect('/zh/publishers/', publishers);
    collect('/zh/directors/', directors);
    const tags = [];
    if (authors.length) tags.push({namespace: 'actor', label: '演员', tags: authors});
    if (genres.length) tags.push({namespace: 'tag', label: '类型', tags: genres});
    if (publishers.length) tags.push({namespace: 'publisher', label: '片商', tags: publishers});
    if (directors.length) tags.push({namespace: 'director', label: '导演', tags: directors});
    const related = this.cards(doc).filter(i => i.id !== key);
    return {
      id: key, title, cover, coverAspect: 16 / 9, url: pageUrl,
      workCode: /^[a-z0-9]+(?:-[a-z0-9]+)*$/i.test(key) ? key.toUpperCase() : '',
      description: (data && data.description) || '',
      authors: authors.map(x => x.name), tags, chapters: null, singleChapterId: '_', related,
    };
  },
  parseSources(html) {
    const pos = html.indexOf('videoSources');
    if (pos < 0) return [];
    const start = html.indexOf('[', pos);
    if (start < 0) return [];
    let depth = 0, end = -1;
    for (let i = start; i < html.length; i++) {
      const ch = html[i];
      if (ch === '[') depth++;
      else if (ch === ']') { depth--; if (depth === 0) { end = i; break; } }
    }
    if (end < 0) return [];
    let seg = html.slice(start, end + 1);
    seg = seg.replace(/\\u([0-9a-fA-F]{4})/g, (_, h) => String.fromCharCode(parseInt(h, 16)))
      .replace(/\\"/g, '"').replace(/\\\\/g, '\\');
    let arr;
    try { arr = JSON.parse(seg); } catch (_) { return []; }
    if (!Array.isArray(arr)) return [];
    return arr.filter(x => x && typeof x.url === 'string' && /^https:\/\//.test(x.url));
  },
  async videos(id) {
    const key = String(id).toLowerCase();
    if (!/^[a-z0-9][a-z0-9-]{0,80}$/.test(key)) throw Park.error('NOT_FOUND', '影片编号无效');
    const pageUrl = this.BASE + '/zh/videos/' + key;
    const res = await this.http.get(pageUrl, {headers: {Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8', 'Accept-Language': 'zh-CN,zh;q=0.9,en;q=0.8'}});
    if (res.status === 404) throw Park.error('NOT_FOUND', '影片不存在');
    if (!res.ok) throw Park.error('HTTP', 'GetAV 返回 HTTP {status}', {params: {status: res.status}, status: res.status});
    const sources = this.parseSources(res.body);
    const rows = [];
    for (const src of sources) {
      const u = Park.url.parse(src.url, pageUrl, ['getav.co', 'worldstatic.com']);
      if (!u) continue;
      let quality = 0;
      const qm = /_(\d{3,4})p(?:_|$)/i.exec(src.type || '') || /(\d{3,4})p/i.exec(src.type || '');
      if (qm) quality = Number(qm[1]);
      else if (/4k/i.test(src.type || '')) quality = 2160;
      const label = quality >= 2160 ? '4K' : quality ? quality + 'P' : '原画';
      if (rows.some(r => r.quality === quality)) continue;
      rows.push({url: u.href, quality, label, format: 'hls', preferred: rows.length === 0,
        headers: {Referer: pageUrl, Origin: this.BASE}, _priority: Number(src.priority) || 0});
    }
    rows.sort((a, b) => b.quality - a.quality || b._priority - a._priority);
    rows.forEach((r, i) => { r.preferred = i === 0; delete r._priority; });
    if (!rows.length) throw Park.error('UNSUPPORTED', '此影片没有可用的播放源');
    return rows;
  },
  async resolveContentLink(link) {
    const m = /^https:\/\/getav\.(?:co|net)\/zh\/videos\/([a-z0-9][a-z0-9-]{0,80})\/?$/.exec(String(link || ''));
    return m ? {type: 'work', id: m[1]} : null;
  },
});
