/* xChina: parse server-rendered pages; HLS or MP4 links are read from the video page. */
Park.register({
  key: 'xchina', name: '小黄书 xChina', version: '0.0.1', minAppVersion: '0.13.6',
  type: 'video', category: 'adult', color: '#F59E0B',
  description: '华语成人影片，支持最新、日本AV分类与播放',
  homepage: 'https://xchina.co',
  domains: ['xchina.co'],
  language: 'zh-Hans',
  network: {mode: 'auto', origin: 'https://xchina.co'},
  media: {mode: 'native', scope: 'session', origin: 'https://xchina.co'},
  imageHeaders: {Referer: 'https://xchina.co/'},
  linkPatterns: ['xchina\\.co/video/([a-z0-9]{6,32})'],
  idPattern: '^[a-z0-9]{6,32}$',
  defaultFeed: 'new',
  feeds: [
    {key: 'new', label: '最新影片'},
    {key: 'jav', label: '日本AV'},
  ],
  BASE: 'https://xchina.co',
  async getHtml(url, params) {
    const headers = {Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8', 'Accept-Language': 'zh-CN,zh;q=0.9,en;q=0.8'};
    const res = await this.http.get(url, params ? {params, headers} : {headers});
    if (res.status === 404) throw Park.error('NOT_FOUND', '影片不存在');
    if (!res.ok) throw Park.error('HTTP', 'xChina 返回 HTTP {status}', {params: {status: res.status}, status: res.status});
    return res.body;
  },
  cards(doc) {
    const items = [], seen = new Set();
    for (const a of doc.querySelectorAll('a[href*="/video/"]')) {
      const raw = (a.getAttribute('href') || '').split('?')[0].replace(/\/$/, '');
      const m = /^(?:https:\/\/xchina\.co)?\/video\/([a-z0-9]{6,32})$/.exec(raw);
      if (!m || seen.has(m[1])) continue;
      const img = a.querySelector('img');
      if (!img) continue;
      const cover = img.getAttribute('src') || img.getAttribute('data-src') || img.getAttribute('data-original') || '';
      const title = (img.getAttribute('alt') || Park.html.text(a) || '').trim();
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
    return {items, page, hasNext: items.length > 0 && (!!doc.querySelector('a[rel="next"][href]') || new RegExp('[?&]page=' + (page + 1) + '(?:[&#"]|$)').test(html))};
  },
  async feed(key, req) {
    const routes = {new: '/videos/new', jav: '/video-category/jav'};
    if (!routes[key]) throw Park.error('CONFIG', '未知的列表');
    return this.listing(routes[key], req);
  },
  async detail(id) {
    const key = String(id).toLowerCase();
    if (!/^[a-z0-9]{6,32}$/.test(key)) throw Park.error('NOT_FOUND', '影片编号无效');
    const pageUrl = this.BASE + '/video/' + key;
    const html = await this.getHtml(pageUrl);
    const doc = Park.html.parse(html);
    const h1 = doc.querySelector('h1');
    const ogTitle = doc.querySelector('meta[property="og:title"]');
    const title = (Park.html.text(h1) || (ogTitle && ogTitle.getAttribute('content')) || '').replace(/\s*[-|]\s*xChina.*$/i, '').trim();
    if (!title) throw Park.error('NOT_FOUND', '影片不存在');
    const ogImage = doc.querySelector('meta[property="og:image"]');
    const ogDesc = doc.querySelector('meta[property="og:description"]') || doc.querySelector('meta[name="description"]');
    const tags = [];
    for (const a of doc.querySelectorAll('a[href*="/video-series/"], a[href*="/video-category/"]')) {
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
      /["'](https:\/\/[^"'\s<]+\.m3u8[^"'\s<]*)["']/i,
      /["'](https:\/\/[^"'\s<]+\.mp4[^"'\s<]*)["']/i,
    ];
    for (const re of patterns) {
      const m = re.exec(html);
      if (m && m[1]) return m[1].replace(/\\\//g, '/').replace(/&amp;/g, '&');
    }
    return '';
  },
  async videos(id) {
    const key = String(id).toLowerCase();
    if (!/^[a-z0-9]{6,32}$/.test(key)) throw Park.error('NOT_FOUND', '影片编号无效');
    const pageUrl = this.BASE + '/video/' + key;
    const html = await this.getHtml(pageUrl);
    const raw = this.extractMedia(html);
    const isHls = /\.m3u8/i.test(raw);
    const u = raw && Park.url.parse(raw, pageUrl, [new URL(raw).hostname]);
    if (!u) throw Park.error('UNSUPPORTED', '此影片没有可用的播放源');
    const out = {url: u.href, quality: 1080, label: '原画', preferred: true, headers: {Referer: pageUrl}};
    if (isHls) out.format = 'hls';
    return [out];
  },
  async resolveContentLink(link) {
    const m = /^https:\/\/xchina\.co\/video\/([a-z0-9]{6,32})(?:\/)?$/.exec(String(link || ''));
    return m ? {type: 'work', id: m[1]} : null;
  },
});
