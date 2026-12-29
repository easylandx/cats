// Cats: Pixabay proxy. Add a secret named PIXABAY_API_KEY.
const CORS = { 'Access-Control-Allow-Origin': '*' };
const TTL = 86400; // Pixabay requires 24 h caching
const json = (d, status = 200) => new Response(JSON.stringify(d), { status,
  headers: { ...CORS, 'Content-Type': 'application/json', 'Cache-Control': status === 200 ? `public, max-age=${TTL}` : 'no-store' } });

export default {
  async fetch(req, env, ctx) {
    if (req.method === 'OPTIONS') return new Response(null, { headers: CORS });
    if (req.method !== 'GET') return json({ error: 'GET only' }, 405);
    const u = new URL(req.url);
    const type = ['image', 'video'].includes(u.searchParams.get('type')) ? u.searchParams.get('type') : 'all';
    const page = Math.min(Math.max(parseInt(u.searchParams.get('page')) || 1, 1), 10);
    const id = (u.searchParams.get('id') || '').replace(/\D/g, '');
    const key = new Request(`${u.origin}/?type=${type}&page=${page}&id=${id}`);
    const hit = await caches.default.match(key);
    if (hit) return hit;

    const get = async kind => {
      const api = new URL('https://pixabay.com/api/' + (kind === 'video' ? 'videos/' : ''));
      const p = { key: env.PIXABAY_API_KEY, safesearch: 'true' };
      Object.assign(p, id ? { id } : { q: 'cat', category: 'animals', per_page: '40', page: String(page) });
      api.search = new URLSearchParams(p);
      const r = await fetch(api);
      if (!r.ok) throw new Error('Pixabay ' + r.status);
      return (await r.json()).hits.map(h => {
        const v = kind === 'video' && (h.videos.medium.url ? h.videos.medium : h.videos.small);
        return { id: h.id, type: kind, url: v ? v.url : h.largeImageURL,
          thumb: v ? v.thumbnail : h.previewURL, sourceUrl: h.pageURL, author: h.user, source: 'pixabay' };
      });
    };
    try {
      const kinds = type === 'all' ? ['image', 'video'] : [type];
      const res = json((await Promise.all(kinds.map(get))).flat());
      ctx.waitUntil(caches.default.put(key, res.clone()));
      return res;
    } catch (e) { return json({ error: e.message }, 502); }
  }
};
