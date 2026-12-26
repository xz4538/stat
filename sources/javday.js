/* JAVDAY: parse server-rendered pages; HLS address is read from page scripts. */
Park.register({
  key: 'javday', name: 'JAVDAY', version: '0.0.1', minAppVersion: '0.13.6',
  type: 'video', category: 'jav', color: '#EF4444',
  description: '日本AV与国产视频，支持分类、搜索与 HLS 播放',
  homepage: 'https://javday.app',
  domains: ['javday.app', 'javday.tv'],
  language: 'zh-Hant',
  network: {mode: 'auto', origin: 'https://javday.app'},
  media: {mode: 'native', scope: 'session', origin: 'https://javday.app'},
  imageHeaders: {Referer: 'https://javday.app/'},
  linkPatterns: ['javday\\.(?:app|tv)/videos/([A-Za-z0-9_-]{2,60})/?'],
  idPattern: '^[A-Za-z0-9][A-Za-z0-9_-]{1,59}$', idExample: 'DLDSS585',
  defaultFeed: 'new-release',
  feeds: [
    {key: 'new-release', label: '新作上市'},
    {key: 'censored', label: '日本中字'},
    {key: 'uncensored-leaked', label: '无码流出'},
    {key: 'chinese-av', label: '国产AV'},
    {key: 'aiav', label: 'AI短剧'},
    {key: 'realhshorts', label: '真人短剧'},
    {key: 'hot-issue', label: '热门事件'},
  ],
  searchHint: '输入番号、标题或演员',
  BASE: 'https://javday.app',
  async getHtml(url, params) {
    const headers = {Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8', 'Accept-Language': 'zh-CN,zh;q=0.9,en;q=0.8'};
    const res = await this.http.get(url, params ? {params, headers} : {headers});
    if (res.status === 404) throw Park.error('NOT_FOUND', '影片不存在');
    if (!res.ok) throw Park.error('HTTP', 'JAVDAY 返回 HTTP {status}', {params: {status: res.status}, status: res.status});
    return res.body;
  },
  cards(doc) {
    const items = [], seen = new Set();
    for (const a of doc.querySelectorAll('a[href*="/videos/"]')) {
      const m = /^https?:\/\/javday\.(?:app|tv)\/videos\/([A-Za-z0-9][A-Za-z0-9_-]{1,59})\/?$/.exec(a.getAttribute('href') || '');
      if (!m || seen.has(m[1])) continue;
      const img = a.querySelector('img');
      if (!img) continue;
      const cover = img.getAttribute('data-src') || img.getAttribute('data-original') || img.getAttribute('src') || '';
      const title = (img.getAttribute('alt') || Park.html.text(a) || '').trim();
      if (!title || !/^https?:\/\//.test(cover)) continue;
      seen.add(m[1]);
      items.push({id: m[1], title, cover, coverAspect: 16 / 9});
    }
    return items;
  },
  async listing(path, req, params = {}) {
    const page = Math.max(1, Math.floor(Number(req.page) || 1));
    const url = this.BASE + path + (page > 1 ? page + '/' : '');
    const html = await this.getHtml(url, params);
    const doc = Park.html.parse(html);
    const items = this.cards(doc);
    const hasNext = items.length > 0 && (!!doc.querySelector('a[rel="next"][href]') || new RegExp('/' + (page + 1) + '/(?:[?#"]|$)').test(html));
    return {items, page, hasNext};
  },
  async feed(key, req) {
    const routes = {new: '/category/new-release/', 'new-release': '/category/new-release/', censored: '/category/censored/',
      'uncensored-leaked': '/category/uncensored-leaked/', 'chinese-av': '/category/chinese-av/',
      aiav: '/category/aiav/', realhshorts: '/category/realhshorts/', 'hot-issue': '/category/hot-issue/'};
    if (!routes[key]) throw Park.error('CONFIG', '未知的列表');
    return this.listing(routes[key], req);
  },
  async search(req) {
    const keyword = String(req.keyword || '').trim();
    if (!keyword) return {items: [], page: 1, hasNext: false};
    return this.listing('/search/' + encodeURIComponent(keyword) + '/', req);
  },
  async detail(id) {
    const key = String(id).replace(/[^A-Za-z0-9_-]/g, '');
    if (!/^[A-Za-z0-9][A-Za-z0-9_-]{1,59}$/.test(key)) throw Park.error('NOT_FOUND', '影片编号无效');
    const pageUrl = this.BASE + '/videos/' + key + '/';
    const html = await this.getHtml(pageUrl);
    const doc = Park.html.parse(html);
    const h1 = doc.querySelector('h1');
    const ogTitle = doc.querySelector('meta[property="og:title"]');
    const title = (Park.html.text(h1) || (ogTitle && ogTitle.getAttribute('content')) || '').replace(/\s+-\s+JAVDAY.*$/, '').trim();
    if (!title) throw Park.error('NOT_FOUND', '影片不存在');
    const ogImage = doc.querySelector('meta[property="og:image"]');
    const ogDesc = doc.querySelector('meta[property="og:description"]') || doc.querySelector('meta[name="description"]');
    const authors = [], tags = [];
    for (const a of doc.querySelectorAll('a[href*="/search/actor/"]')) {
      const name = Park.html.text(a);
      if (name && !authors.some(x => x.name === name)) authors.push({name, keyword: name});
    }
    for (const a of doc.querySelectorAll('a[href*="/search/tag/"]')) {
      const name = Park.html.text(a);
      if (name && !tags.some(x => x.name === name)) tags.push({name, keyword: name});
    }
    const codeMatch = /番號\s*([A-Za-z0-9]+-[A-Za-z0-9]+)/.exec(Park.html.text(doc.body || doc)) || /^([A-Za-z0-9]+-[A-Za-z0-9]+)/.exec(title);
    const code = codeMatch ? codeMatch[1].toUpperCase() : (key.replace(/^([a-z]+)(\d+)$/i, '$1-$2').toUpperCase());
    const tagGroups = [];
    if (authors.length) tagGroups.push({namespace: 'actor', label: '女优', tags: authors});
    if (tags.length) tagGroups.push({namespace: 'tag', label: '标签', tags});
    const related = this.cards(doc).filter(i => i.id !== key);
    return {
      id: key, title, cover: (ogImage && ogImage.getAttribute('content')) || '', coverAspect: 16 / 9,
      url: pageUrl, workCode: /^[A-Za-z0-9]+-[A-Za-z0-9]+$/.test(code) ? code : '',
      description: (ogDesc && ogDesc.getAttribute('content')) || '',
      authors: authors.map(x => x.name), tags: tagGroups, chapters: null, singleChapterId: '_', related,
    };
  },
  async videos(id) {
    const key = String(id).replace(/[^A-Za-z0-9_-]/g, '');
    if (!/^[A-Za-z0-9][A-Za-z0-9_-]{1,59}$/.test(key)) throw Park.error('NOT_FOUND', '影片编号无效');
    const pageUrl = this.BASE + '/videos/' + key + '/';
    const html = await this.getHtml(pageUrl);
    const patterns = [
      /\bhlsUrl\s*[:=]\s*['"](https?:\/\/[^'"\s]+)['"]/i,
      /['"](https:\/\/[^'"\s]+\.m3u8[^'"\s]*)['"]/i,
    ];
    let raw = '';
    for (const re of patterns) {
      const m = re.exec(html);
      if (m && m[1]) { raw = m[1].replace(/\\\//g, '/'); break; }
    }
    const u = raw && Park.url.parse(raw, pageUrl, [new URL(raw).hostname]);
    if (!u || !/\.m3u8$/i.test(u.pathname)) throw Park.error('UNSUPPORTED', '此影片没有可用的 HLS 源');
    return [{url: u.href, quality: 1080, label: '原画', format: 'hls', preferred: true,
      headers: {Referer: pageUrl}}];
  },
  async resolveContentLink(link) {
    const m = /^https:\/\/javday\.(?:app|tv)\/videos\/([A-Za-z0-9][A-Za-z0-9_-]{1,59})\/?$/.exec(String(link || ''));
    return m ? {type: 'work', id: m[1]} : null;
  },
});
