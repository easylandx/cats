// Cats: Pixabay proxy. Add a secret named PIXABAY_API_KEY.
const CORS = { 'Access-Control-Allow-Origin': '*' };
const TTL = 86400; // Pixabay requires 24 h caching
// Real cat photos and films only
const BANNED = /\b(tigers?|lions?|lioness|leopards?|cheetahs?|jaguars?|panthers?|pumas?|cougars?|lynx|big cats?|red pandas?|pandas?|ailurus|animat\w*|cartoons?|comics?|anime|manga|illustrat\w*|drawings?|drawn|painting|vector|clip ?art|sticker|doodle|sketch|3d|render\w*|cgi|digital art|fantasy|ai|ai[ -]generated|artificial intelligence|midjourney|stable diffusion)\b/i;
// Nothing violent or showing a hurt or sick animal
const HARM = /\b(dead|death|died|dying|kill\w*|blood\w*|injur\w*|wound\w*|hurt|harm\w*|abus\w*|cruel\w*|tortur\w*|violen\w*|fight\w*|attack\w*|hunt\w*|prey|carcass|corpse|skeleton|skull|taxiderm\w*|mumm\w*|surgery|sick|ill|illness|disease\w*|infect\w*|tumou?r|amputa\w*|amputee|one[ -]eyed|three[ -]legged|trapped|caged|euthan\w*|roadkill|weapon|gun|knife|horror|zombie)\b/i;
// No dogs
const DOGS = /\b(dogs?|doggy|doggie|pupp(y|ies)|pups?|canines?|hounds?|terriers?|retrievers?|spaniels?|poodles?|bulldogs?|labradors?|chihuahuas?|dachshunds?|beagles?|pugs?|husky|huskies|corgis?|rottweilers?|dobermann?s?|dalmatians?|german shepherds?|perros?|cachorros?|chiens?|hunde?|welpen?)\b/i;
// Uploads from before AI image generators became common. The upload date is part of Pixabay's preview address.
const LAST_YEAR = 2021;
const real = h => {
  const year = /\/(?:photo|video)\/(20\d\d)\//.exec(h.previewURL || h.videos?.medium?.thumbnail || h.videos?.small?.thumbnail || '')?.[1];
  // "tiger cat" is a tabby, not a tiger
  return !h.isAiGenerated && !['illustration', 'vector', 'animation'].some(t => String(h.type).includes(t))
    && !BANNED.test((h.tags || '').replace(/tiger cats?/gi, 'tabby')) && !HARM.test(h.tags || '') && !DOGS.test(h.tags || '') && !(year > LAST_YEAR);
};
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
    const key = new Request(`${u.origin}/?v=5&type=${type}&page=${page}&id=${id}`);
    const hit = await caches.default.match(key);
    if (hit) return hit;

    const get = async kind => {
      const api = new URL('https://pixabay.com/api/' + (kind === 'video' ? 'videos/' : ''));
      const p = { key: env.PIXABAY_API_KEY, safesearch: 'true' };
      Object.assign(p, id ? { id } : { q: 'cat', category: 'animals', per_page: '100', page: String(page) });
      Object.assign(p, kind === 'video' ? { video_type: 'film' } : { image_type: 'photo' });
      api.search = new URLSearchParams(p);
      const r = await fetch(api);
      if (!r.ok) throw new Error('Pixabay ' + r.status);
      return (await r.json()).hits.filter(real).map(h => {
        const v = kind === 'video' && (h.videos.medium.url ? h.videos.medium : h.videos.small);
        return { id: h.id, type: kind, url: v ? v.url : h.largeImageURL,
          thumb: v ? v.thumbnail : h.previewURL, sourceUrl: h.pageURL, author: h.user, source: 'pixabay' };
      });
    };
    try {
      const kinds = type === 'all' ? ['image', 'video'] : [type];
      // One kind can run out of pages before the other: keep the one that answers
      const done = await Promise.allSettled(kinds.map(get));
      const ok = done.filter(d => d.status === 'fulfilled');
      if (!ok.length) throw done[0].reason;
      const res = json(ok.flatMap(d => d.value));
      if (ok.length === kinds.length) ctx.waitUntil(caches.default.put(key, res.clone()));
      return res;
    } catch (e) { return json({ error: e.message }, 502); }
  }
};
