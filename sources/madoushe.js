/* 麻豆社: parse server-rendered pages; HLS address is built from __ARCHIVE_PLAYER__. */
Park.register({
  key: 'madoushe', name: '麻豆社', version: '0.0.1', minAppVersion: '0.13.6',
  type: 'video', category: 'adult', color: '#EC4899',
  description: '华人国语成人视频，支持首页推荐、搜索与 HLS 播放',
  homepage: 'https://madoushe.cc',
  domains: ['madoushe.cc'],
  language: 'zh-Hans',
  network: {mode: 'auto', origin: 'https://madoushe.cc'},
  media: {mode: 'native', scope: 'session', origin: 'https://madoushe.cc'},
  imageHeaders: {Referer: 'https://madoushe.cc/'},
  linkPatterns: ['madoushe\\.cc/video/(\\d+)/'],
  idPattern: '^\\d{6,25}$',
  defaultFeed: 'home',
  feeds: [
    {key: 'home', label: '推荐'},
  ],
  searchHint: '输入影片标题关键词',
  BASE: 'https://madoushe.cc',
  async getHtml(url, params) {
    const res = await this.http.get(url, params ? {params} : {});
    if (res.status === 404) throw Park.error('NOT_FOUND', '影片不存在');
    if (!res.ok) throw Park.error('HTTP', '麻豆社返回 HTTP {status}', {params: {status: res.status}, status: res.status});
    return res.body;
  },
  cards(doc) {
    const items = [], seen = new Set();
    for (const a of doc.querySelectorAll('a[href^="/video/"]')) {
      const m = /^\/video\/(\d{6,25})\/$/.exec(a.getAttribute('href') || '');
      if (!m || seen.has(m[1])) continue;
      const img = a.querySelector('img');
      if (!img) continue;
      const cover = (img.getAttribute('data-src') || img.getAttribute('src') || '').trim();
      const title = (img.getAttribute('alt') || Park.html.text(a) || '').trim();
      if (!title || !/^https:\/\//.test(cover)) continue;
      seen.add(m[1]);
      items.push({id: m[1], title, cover, coverAspect: 16 / 9});
    }
    return items;
  },
  async feed(key, req) {
    if (key !== 'home') throw Park.error('CONFIG', '未知的列表');
    const html = await this.getHtml(this.BASE + '/');
    const doc = Park.html.parse(html);
    return {items: this.cards(doc), page: 1, hasNext: false};
  },
  async search(req) {
    const keyword = String(req.keyword || '').trim();
    const page = Math.max(1, Math.floor(Number(req.page) || 1));
    if (!keyword) return {items: [], page: 1, hasNext: false};
    const url = this.BASE + '/search/' + encodeURIComponent(keyword) + (page > 1 ? '/page/' + page + '/' : '');
    const html = await this.getHtml(url);
    const doc = Park.html.parse(html);
    const items = this.cards(doc);
    return {items, page, hasNext: items.length > 0 && !!doc.querySelector('a[rel="next"][href]')};
  },
  player(html) {
    const m = /__ARCHIVE_PLAYER__\s*=\s*(\{[\s\S]*?\})\s*;?\s*<\/script>/.exec(html);
    if (!m) return null;
    try { return JSON.parse(m[1]); } catch (_) { return null; }
  },
  async detail(id) {
    const key = String(id);
    if (!/^\d{6,25}$/.test(key)) throw Park.error('NOT_FOUND', '影片编号无效');
    const pageUrl = this.BASE + '/video/' + key + '/';
    const html = await this.getHtml(pageUrl);
    const doc = Park.html.parse(html);
    const player = this.player(html) || {};
    const h1 = doc.querySelector('h1');
    const ogTitle = doc.querySelector('meta[property="og:title"]');
    const title = (Park.html.text(h1) || (ogTitle && ogTitle.getAttribute('content')) || '').replace(/\s+-\s+麻豆社\s*$/, '').trim();
    if (!title) throw Park.error('NOT_FOUND', '影片不存在');
    const cover = player.posterImg || '';
    const ogDesc = doc.querySelector('meta[property="og:description"]') || doc.querySelector('meta[name="description"]');
    const tags = [];
    for (const a of doc.querySelectorAll('a[href^="/tag/"], a[href^="/category/cate"]')) {
      const name = Park.html.text(a);
      if (name && name.length <= 60 && !tags.some(t => t.name === name)) tags.push({name, keyword: name});
    }
    const related = this.cards(doc).filter(i => i.id !== key);
    return {
      id: key, title, cover: /^https:\/\//.test(cover) ? cover : '', coverAspect: 16 / 9,
      url: pageUrl, description: (ogDesc && ogDesc.getAttribute('content')) || '',
      authors: [], tags: tags.length ? [{namespace: 'tag', label: '标签', tags}] : [], chapters: null, singleChapterId: '_', related,
    };
  },
  async videos(id) {
    const key = String(id);
    if (!/^\d{6,25}$/.test(key)) throw Park.error('NOT_FOUND', '影片编号无效');
    const pageUrl = this.BASE + '/video/' + key + '/';
    const html = await this.getHtml(pageUrl);
    const player = this.player(html);
    if (!player || !player.rawPath) throw Park.error('UNSUPPORTED', '此影片没有可用的播放源');
    let raw = String(player.rawPath);
    if (!/^https:\/\//i.test(raw)) raw = String(player.cdnLine || 'https://5fgvd.oshaeo.com') + raw;
    const u = Park.url.parse(raw, pageUrl, [new URL(raw).hostname]);
    if (!u || !/\.m3u8$/i.test(u.pathname)) throw Park.error('UNSUPPORTED', '此影片没有可用的 HLS 源');
    return [{url: u.href, quality: 1080, label: '原画', format: 'hls', preferred: true,
      headers: {Referer: pageUrl, Origin: this.BASE}}];
  },
  async resolveContentLink(link) {
    const m = /^https:\/\/madoushe\.cc\/video\/(\d{6,25})\/$/.exec(String(link || ''));
    return m ? {type: 'work', id: m[1]} : null;
  },
});
