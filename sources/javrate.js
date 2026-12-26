/* Javrate: parse server-rendered pages; playback opens the site's own player page in the app WebView. */
Park.register({
  key: 'javrate', name: 'Javrate 鉴黄师', version: '0.0.1', minAppVersion: '0.13.6',
  type: 'video', category: 'jav', color: '#8B5CF6',
  description: '日本AV与国产AV影片，支持分类、搜索与站内网页播放',
  homepage: 'https://www.javrate.com/',
  domains: ['javrate.com'],
  language: 'zh-Hans',
  network: {mode: 'auto', origin: 'https://www.javrate.com'},
  imageHeaders: {Referer: 'https://www.javrate.com/'},
  linkPatterns: ['javrate\\.com/movie/detail/([0-9a-f-]{8,64})\\.html'],
  idPattern: '^[0-9a-f-]{8,64}$',
  defaultFeed: 'new',
  feeds: [
    {key: 'new', label: '最新A片'},
    {key: 'subtitle', label: '中文字幕'},
    {key: 'uncensored', label: '无码A片'},
    {key: 'chinese', label: '国产AV'},
  ],
  searchHint: '输入番号、标题或女优',
  BASE: 'https://www.javrate.com',
  async getHtml(url, params) {
    const headers = {Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8', 'Accept-Language': 'zh-CN,zh;q=0.9,en;q=0.8'};
    const res = await this.http.get(url, params ? {params, headers} : {headers});
    if (res.status === 404) throw Park.error('NOT_FOUND', '影片不存在');
    if (!res.ok) throw Park.error('HTTP', 'Javrate 返回 HTTP {status}', {params: {status: res.status}, status: res.status});
    return res.body;
  },
  cards(doc) {
    const items = [], seen = new Set();
    for (const a of doc.querySelectorAll('a[href*="/movie/detail/"]')) {
      const m = /\/movie\/detail\/([0-9a-f-]{8,64})\.html/.exec(a.getAttribute('href') || '');
      if (!m || seen.has(m[1])) continue;
      const img = a.querySelector('img');
      if (!img) continue;
      const cover = img.getAttribute('src') || img.getAttribute('data-src') || '';
      const title = ((img.getAttribute('alt') || a.getAttribute('title') || Park.html.text(a)) || '').replace(/\s*封面$/, '').trim();
      if (!title || !/^https?:\/\//.test(cover)) continue;
      seen.add(m[1]);
      items.push({id: m[1], title, cover, coverAspect: 16 / 9});
    }
    return items;
  },
  async listing(path, req) {
    const page = Math.max(1, Math.floor(Number(req.page) || 1));
    const html = await this.getHtml(this.BASE + path, page > 1 ? {page} : null);
    const doc = Park.html.parse(html);
    const items = this.cards(doc);
    return {items, page, hasNext: items.length > 0 && !!doc.querySelector('a[rel="next"][href]')};
  },
  async feed(key, req) {
    const routes = {new: '/movie/new', subtitle: '/movie/subtitle', uncensored: '/menu/uncensored', chinese: '/menu/chinese'};
    if (!routes[key]) throw Park.error('CONFIG', '未知的列表');
    return this.listing(routes[key], req);
  },
  async search(req) {
    const keyword = String(req.keyword || '').trim();
    const page = Math.max(1, Math.floor(Number(req.page) || 1));
    if (!keyword) return {items: [], page: 1, hasNext: false};
    const html = await this.getHtml(this.BASE + '/search', {keyword, page});
    const doc = Park.html.parse(html);
    const items = this.cards(doc);
    return {items, page, hasNext: items.length > 0 && !!doc.querySelector('a[rel="next"][href]')};
  },
  embedUrl(html) {
    const m = /"embedUrl"\s*:\s*"([^"]+)"/.exec(html);
    if (!m) return '';
    let s = m[1].replace(/\\\//g, '/').replace(/&amp;/g, '&').replace(/\\u0026/g, '&');
    try { s = JSON.parse('"' + m[1].replace(/"/g, '\\"') + '"'); } catch (_) { /* keep basic decode */ }
    return s.replace(/\\\//g, '/');
  },
  async detail(id) {
    const key = String(id).toLowerCase();
    if (!/^[0-9a-f-]{8,64}$/.test(key)) throw Park.error('NOT_FOUND', '影片编号无效');
    const pageUrl = this.BASE + '/movie/detail/' + key + '.html';
    const html = await this.getHtml(pageUrl);
    const doc = Park.html.parse(html);
    const h1 = doc.querySelector('h1');
    const ogTitle = doc.querySelector('meta[property="og:title"]');
    const title = (Park.html.text(h1) || (ogTitle && ogTitle.getAttribute('content')) || '').replace(/\s*\|\s*Javrate\s*$/i, '').trim();
    if (!title) throw Park.error('NOT_FOUND', '影片不存在');
    const ogImage = doc.querySelector('meta[property="og:image"]');
    const ogDesc = doc.querySelector('meta[property="og:description"]') || doc.querySelector('meta[name="description"]');
    const tags = [], actors = [];
    for (const a of doc.querySelectorAll('a[href*="/keywords/movie/"]')) {
      const name = Park.html.text(a).replace(/^#/, '');
      if (name && name.length <= 60 && name !== '全部標簽' && !tags.some(t => t.name === name)) tags.push({name, keyword: name});
    }
    for (const a of doc.querySelectorAll('a[href*="/actor/detail/"]')) {
      const name = Park.html.text(a);
      if (name && !actors.some(t => t.name === name)) actors.push({name, keyword: name});
    }
    const tagGroups = [];
    if (actors.length) tagGroups.push({namespace: 'actor', label: '女优', tags: actors});
    if (tags.length) tagGroups.push({namespace: 'tag', label: '标签', tags});
    const codeMatch = /\b([A-Z]{2,8}-\d{2,6})\b/.exec(title);
    const related = this.cards(doc).filter(i => i.id !== key);
    return {
      id: key, title, cover: (ogImage && ogImage.getAttribute('content')) || '', coverAspect: 16 / 9,
      url: pageUrl, workCode: codeMatch ? codeMatch[1] : '',
      description: (ogDesc && ogDesc.getAttribute('content')) || '',
      authors: actors.map(a => a.name), tags: tagGroups, chapters: null, singleChapterId: '_', related,
    };
  },
  async webVideo(id) {
    const key = String(id).toLowerCase();
    if (!/^[0-9a-f-]{8,64}$/.test(key)) throw Park.error('NOT_FOUND', '影片编号无效');
    const pageUrl = this.BASE + '/movie/detail/' + key + '.html';
    const html = await this.getHtml(pageUrl);
    const raw = this.embedUrl(html);
    if (!raw) throw Park.error('UNSUPPORTED', '此影片没有可用的播放页');
    let u;
    try { u = new URL(raw); } catch (_) { throw Park.error('PARSE', '播放页地址无效'); }
    if (u.protocol !== 'https:' || u.port || u.username || u.password) throw Park.error('PARSE', '播放页地址无效');
    return {url: u.href, navigationDomains: [u.hostname], frameDomains: []};
  },
  async resolveContentLink(link) {
    const m = /^https:\/\/www\.javrate\.com\/movie\/detail\/([0-9a-f-]{8,64})\.html$/.exec(String(link || ''));
    return m ? {type: 'work', id: m[1]} : null;
  },
});
