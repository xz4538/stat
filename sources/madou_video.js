/* 麻豆视频 (MacCMS): parse server-rendered pages and player_aaaa data. */
Park.register({
  key: 'madou_video', name: '麻豆视频', version: '0.0.1', minAppVersion: '0.13.6',
  type: 'video', category: 'adult', color: '#EC4899',
  description: '麻豆传媒原创视频，支持首页推荐、搜索与 HLS 播放',
  homepage: 'https://www.madou.pw',
  domains: ['madou.pw', '18md.me', '17185.cc'],
  language: 'zh-Hans',
  network: {mode: 'auto', origin: 'https://www.madou.pw'},
  media: {mode: 'native', scope: 'session', origin: 'https://www.madou.pw'},
  imageHeaders: {Referer: 'https://www.madou.pw/'},
  linkPatterns: ['(?:madou\\.pw|18md\\.me|17185\\.cc)/index\\.php/vod/(?:play|detail)/id/(\\d+)'],
  idPattern: '^\\d{2,12}$',
  defaultFeed: 'home',
  feeds: [
    {key: 'home', label: '首页推荐'},
  ],
  searchHint: '输入影片标题或番号',
  BASE: 'https://www.madou.pw',
  async getHtml(url, params) {
    const headers = {Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8', 'Accept-Language': 'zh-CN,zh;q=0.9,en;q=0.8'};
    const res = await this.http.get(url, params ? {params, headers} : {headers});
    if (res.status === 404) throw Park.error('NOT_FOUND', '影片不存在');
    if (!res.ok) throw Park.error('HTTP', '麻豆视频返回 HTTP {status}', {params: {status: res.status}, status: res.status});
    return res.body;
  },
  cards(doc) {
    const items = [], seen = new Set();
    for (const a of doc.querySelectorAll('a[href*="/vod/"]')) {
      const m = /\/vod\/(?:play|detail)\/id\/(\d{2,12})(?:\/|\.html|$)/.exec(a.getAttribute('href') || '');
      if (!m || seen.has(m[1])) continue;
      const img = a.querySelector('img');
      const cover = img && (img.getAttribute('data-original') || img.getAttribute('data-src') || img.getAttribute('src') || '');
      const title = (a.getAttribute('title') || (img && img.getAttribute('alt')) || Park.html.text(a) || '').trim();
      if (!title || !/^https?:\/\//.test(cover || '')) continue;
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
    const html = await this.getHtml(this.BASE + '/index.php/vod/search.html', {wd: keyword, page});
    const doc = Park.html.parse(html);
    const items = this.cards(doc);
    return {items, page, hasNext: items.length > 0 && (!!doc.querySelector('a[rel="next"][href]') || new RegExp('page=' + (page + 1) + '(?:[&#"]|$)').test(html))};
  },
  player(html) {
    const m = /player_aaaa\s*=\s*(\{[\s\S]*?\})\s*(?:;|<\/script>|\s*var\s)/.exec(html) || /player_aaaa\s*=\s*(\{[\s\S]*?\})\s*;/.exec(html);
    if (!m) return null;
    try { return JSON.parse(m[1].replace(/\\\//g, '/')); } catch (_) {
      try { return JSON.parse(m[1]); } catch (__) { return null; }
    }
  },
  async detail(id) {
    const key = String(id);
    if (!/^\d{2,12}$/.test(key)) throw Park.error('NOT_FOUND', '影片编号无效');
    const pageUrl = this.BASE + '/index.php/vod/play/id/' + key + '/sid/1/nid/1.html';
    const html = await this.getHtml(pageUrl);
    const doc = Park.html.parse(html);
    const h1 = doc.querySelector('h1');
    const ogTitle = doc.querySelector('meta[property="og:title"]');
    const title = (Park.html.text(h1) || (ogTitle && ogTitle.getAttribute('content')) || '').trim();
    if (!title) throw Park.error('NOT_FOUND', '影片不存在');
    const ogImage = doc.querySelector('meta[property="og:image"]');
    const ogDesc = doc.querySelector('meta[property="og:description"]') || doc.querySelector('meta[name="description"]');
    const tags = [];
    for (const a of doc.querySelectorAll('a[href*="/vod/search/"]')) {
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
  async videos(id) {
    const key = String(id);
    if (!/^\d{2,12}$/.test(key)) throw Park.error('NOT_FOUND', '影片编号无效');
    const pageUrl = this.BASE + '/index.php/vod/play/id/' + key + '/sid/1/nid/1.html';
    const html = await this.getHtml(pageUrl);
    const p = this.player(html);
    if (!p || !p.url) throw Park.error('UNSUPPORTED', '此影片没有可用的播放源');
    let raw = String(p.url).replace(/\\\//g, '/');
    if (!/^https?:\/\//i.test(raw)) raw = new URL(raw, pageUrl).href;
    if (raw.startsWith('http://')) raw = 'https://' + raw.slice(7);
    const u = Park.url.parse(raw, pageUrl, [new URL(raw).hostname]);
    if (!u) throw Park.error('UNSUPPORTED', '此影片没有可用的播放源');
    const out = {url: u.href, quality: 1080, label: '原画', preferred: true, headers: {Referer: pageUrl}};
    if (/\.m3u8/i.test(u.pathname)) out.format = 'hls';
    return [out];
  },
  async resolveContentLink(link) {
    const m = /^https:\/\/(?:www\.)?(?:madou\.pw|18md\.me|17185\.cc)\/index\.php\/vod\/(?:play|detail)\/id\/(\d{2,12})(?:\/|\.html|$)/.exec(String(link || ''));
    return m ? {type: 'work', id: m[1]} : null;
  },
});
