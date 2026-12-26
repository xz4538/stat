/* Coser.tv: listing and post data are server-rendered; playback opens the post's real embed page. */
Park.register({
  key: 'coser_tv', name: 'Coser.tv', version: '0.0.1', minAppVersion: '0.13.6',
  type: 'video', category: 'adult', color: '#E5355F',
  description: '日本与中国 Cosplay 成人视频，支持热门、最新、最多观看与搜索',
  homepage: 'https://coser.tv',
  domains: ['coser.tv'],
  language: 'zh-Hans',
  network: {mode: 'auto', origin: 'https://coser.tv'},
  imageHeaders: {Referer: 'https://coser.tv/'},
  linkPatterns: ['coser\\.tv/(?:[a-z]{2}/)?post/([a-z0-9][a-z0-9-]{0,200})/'],
  idPattern: '^[a-z0-9][a-z0-9-]{0,200}$',
  defaultFeed: 'trending',
  feeds: [
    {key: 'trending', label: '本周热门'},
    {key: 'latest', label: '最新'},
    {key: 'most-viewed', label: '最多观看'},
  ],
  searchHint: '搜索作品或 Coser',
  BASE: 'https://coser.tv',
  async getHtml(url, params) {
    const res = await this.http.get(url, params ? {params} : {});
    if (res.status === 404) throw Park.error('NOT_FOUND', '作品不存在');
    if (!res.ok) throw Park.error('HTTP', 'Coser.tv 返回 HTTP {status}', {params: {status: res.status}, status: res.status});
    return res.body;
  },
  cards(doc) {
    const items = [], seen = new Set();
    for (const card of doc.querySelectorAll('li.post-card')) {
      const a = card.querySelector('a[href]');
      const href = (a && a.getAttribute('href')) || '';
      const m = /^(?:https:\/\/coser\.tv)?\/post\/([a-z0-9][a-z0-9-]{0,200})\/$/.exec(href);
      if (!m || seen.has(m[1])) continue;
      const h3 = card.querySelector('h3');
      const img = card.querySelector('img');
      const cover = img && (img.getAttribute('src') || (img.getAttribute('srcset') || '').split(' ')[0]);
      const title = Park.html.text(h3) || (img && img.getAttribute('alt')) || '';
      if (!title || !/^https:\/\//.test(cover || '')) continue;
      seen.add(m[1]);
      items.push({id: m[1], title, cover, coverAspect: 4 / 3});
    }
    return items;
  },
  async listing(path, req) {
    const page = Math.max(1, Math.floor(Number(req.page) || 1));
    const html = await this.getHtml(this.BASE + path, page > 1 ? {page} : null);
    const doc = Park.html.parse(html);
    const items = this.cards(doc);
    return {items, page, hasNext: items.length > 0 && !!doc.querySelector('a[rel="next"][href], .pagination a[rel="next"]')};
  },
  async feed(key, req) {
    const routes = {trending: '/trending/', latest: '/latest/', 'most-viewed': '/most-viewed/'};
    if (!routes[key]) throw Park.error('CONFIG', '未知的列表');
    return this.listing(routes[key], req);
  },
  async search(req) {
    const keyword = String(req.keyword || '').trim();
    const page = Math.max(1, Math.floor(Number(req.page) || 1));
    if (!keyword) return {items: [], page: 1, hasNext: false};
    const html = await this.getHtml(this.BASE + '/search/', {q: keyword, page});
    const doc = Park.html.parse(html);
    const items = this.cards(doc);
    return {items, page, hasNext: items.length > 0 && !!doc.querySelector('a[rel="next"][href], .pagination a[rel="next"]')};
  },
  mirrorData(html) {
    const m = /<script[^>]*id="mirror-data"[^>]*>([\s\S]*?)<\/script>/.exec(html);
    if (!m) return [];
    try {
      const data = JSON.parse(m[1]);
      return Array.isArray(data) ? data : [];
    } catch (_) { return []; }
  },
  async detail(id) {
    const key = String(id).toLowerCase();
    if (!/^[a-z0-9][a-z0-9-]{0,200}$/.test(key)) throw Park.error('NOT_FOUND', '作品编号无效');
    const pageUrl = this.BASE + '/post/' + key + '/';
    const html = await this.getHtml(pageUrl);
    const doc = Park.html.parse(html);
    const h1 = doc.querySelector('h1');
    const ogTitle = doc.querySelector('meta[property="og:title"]');
    const title = Park.html.text(h1) || (ogTitle && ogTitle.getAttribute('content')) || '';
    if (!title) throw Park.error('NOT_FOUND', '作品不存在');
    const ogImage = doc.querySelector('meta[property="og:image"]');
    const cover = (ogImage && ogImage.getAttribute('content')) || '';
    const desc = doc.querySelector('meta[name="description"]');
    const tags = [], series = [];
    for (const a of doc.querySelectorAll('a[href^="/tag/"]')) {
      const name = Park.html.text(a);
      if (name && !tags.some(t => t.name === name)) tags.push({name, keyword: name});
    }
    for (const a of doc.querySelectorAll('a[href^="/series/"]')) {
      const name = Park.html.text(a);
      if (name && !series.some(t => t.name === name)) series.push({name, keyword: name});
    }
    const tagGroups = [];
    if (series.length) tagGroups.push({namespace: 'series', label: '系列', tags: series});
    if (tags.length) tagGroups.push({namespace: 'tag', label: '标签', tags});
    const videos = this.mirrorData(html);
    const related = this.cards(doc).filter(i => i.id !== key);
    const chapters = videos.length > 1 ? videos.map((v, i) => ({id: String(v.position ?? i), title: '视频 ' + (i + 1)})) : null;
    const singleChapterId = videos.length === 1 ? String(videos[0].position ?? 0) : '_';
    return {
      id: key, title, cover, coverAspect: 4 / 3, url: pageUrl,
      description: (desc && desc.getAttribute('content')) || '',
      authors: tags.map(t => t.name), tags: tagGroups, chapters, singleChapterId, related,
    };
  },
  async webVideo(id, episodeId = '_') {
    const key = String(id).toLowerCase();
    if (!/^[a-z0-9][a-z0-9-]{0,200}$/.test(key)) throw Park.error('NOT_FOUND', '作品编号无效');
    const html = await this.getHtml(this.BASE + '/post/' + key + '/');
    const videos = this.mirrorData(html);
    if (!videos.length) throw Park.error('UNSUPPORTED', '此作品没有可用的播放页');
    let entry = videos[0];
    if (episodeId && episodeId !== '_') {
      const found = videos.find((v, i) => String(v.position ?? i) === String(episodeId));
      if (found) entry = found;
    }
    const mirrors = Array.isArray(entry.mirrors) ? entry.mirrors : [];
    for (const m of mirrors) {
      const raw = m && (m.embed || m.direct);
      if (!raw) continue;
      let u;
      try { u = new URL(raw); } catch (_) { continue; }
      if (u.protocol !== 'https:' || u.port || u.username || u.password) continue;
      return {url: u.href, navigationDomains: [u.hostname], frameDomains: [u.hostname]};
    }
    throw Park.error('UNSUPPORTED', '此作品没有可用的播放线路');
  },
  async resolveContentLink(link) {
    const m = /^https:\/\/coser\.tv\/(?:[a-z]{2}\/)?post\/([a-z0-9][a-z0-9-]{0,200})\/$/.exec(String(link || ''));
    return m ? {type: 'work', id: m[1]} : null;
  },
});
