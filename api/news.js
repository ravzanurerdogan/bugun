// Haber başlıklarını RSS'ten okur; tarayıcı bu adresleri CORS yüzünden doğrudan okuyamaz.
const FEEDS = [
  { source: 'BBC Türkçe', url: 'https://feeds.bbci.co.uk/turkce/rss.xml' },
  { source: 'TRT Haber', url: 'https://www.trthaber.com/manset_articles.rss' },
];

const decode = (s) => s
  .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
  .replace(/<[^>]*>/g, '')
  .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(+n))
  .replace(/&#x([\da-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
  .replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&')
  .trim();

export function parseFeed(xml, limit = 6) {
  const out = [];
  for (const [, item] of xml.matchAll(/<item[\s>]([\s\S]*?)<\/item>/g)) {
    const title = decode(/<title[^>]*>([\s\S]*?)<\/title>/.exec(item)?.[1] ?? '');
    const url = decode(/<link[^>]*>([\s\S]*?)<\/link>/.exec(item)?.[1] ?? '');
    if (title && /^https?:\/\//.test(url)) out.push({ title: title.slice(0, 200), url });
    if (out.length === limit) break;
  }
  return out;
}

export default async function handler(req, res) {
    res.setHeader('access-control-allow-origin', '*');
  for (const f of FEEDS) {
    try {
      const r = await fetch(f.url, { signal: AbortSignal.timeout(6000) });
      const items = r.ok ? parseFeed(await r.text()) : [];
      if (items.length) {
        res.setHeader('cache-control', 's-maxage=900, stale-while-revalidate=3600');
        return res.status(200).json({ source: f.source, items });
      }
      console.error('news', f.source, r.status, 'başlık yok');
    } catch (e) { console.error('news', f.source, e.message); }
  }
  return res.status(502).json({ error: 'news' });
}
