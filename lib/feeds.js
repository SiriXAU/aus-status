// Configured Australian news RSS feeds.
export const AUSTRALIA_FEEDS = [
  {
    name: 'ABC News',
    url: 'https://www.abc.net.au/news/feed/46182/rss.xml',
    site: 'https://www.abc.net.au/news',
    strictAusFeed: true
  },
  {
    name: 'The Guardian Australia',
    url: 'https://www.guardian.co.uk/world/australia/rss',
    site: 'https://www.theguardian.com/australia-news',
    strictAusFeed: true
  },
  {
    name: 'BBC News - Australia',
    url: 'https://feeds.bbci.co.uk/news/world/australia/rss.xml',
    site: 'https://www.bbc.com/news/world/australia',
    strictAusFeed: true
  },
  {
    name: '7NEWS.com.au',
    url: 'https://7news.com.au/feed/',
    site: 'https://7news.com.au',
    strictAusFeed: true
  },
  {
    name: 'The Age',
    url: 'https://www.theage.com.au/rss/feed.xml',
    site: 'https://www.theage.com.au',
    strictAusFeed: true
  }
];

const ENTITY_MAP = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
  ndash: '-',
  mdash: '-',
  lsquo: "'",
  rsquo: "'",
  ldquo: '"',
  rdquo: '"',
  hellip: '...'
};

export const MAX_FEED_BYTES = 2 * 1024 * 1024;

export function safeHttpUrl(raw) {
  if (!raw || typeof raw !== 'string') return '';
  const cleaned = raw.replace(/[\u0000-\u001f\u007f]/g, '').trim();
  if (!cleaned) return '';
  try {
    const u = new URL(cleaned);
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return '';
    return u.toString();
  } catch {
    return '';
  }
}

export function decodeEntities(str) {
  if (!str) return '';
  return String(str)
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&#x([0-9a-f]+);/gi, (_, hex) => {
      const cp = parseInt(hex, 16);
      return Number.isInteger(cp) && cp >= 0 && cp <= 0x10ffff ? String.fromCodePoint(cp) : '';
    })
    .replace(/&#(\d+);/g, (_, dec) => {
      const cp = parseInt(dec, 10);
      return Number.isInteger(cp) && cp >= 0 && cp <= 0x10ffff ? String.fromCodePoint(cp) : '';
    })
    .replace(/&([a-z]+);/gi, (m, name) => ENTITY_MAP[name.toLowerCase()] ?? m);
}

export function stripHtml(str) {
  return decodeEntities(str)
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function firstTagContent(block, tagNames) {
  for (const tag of tagNames) {
    const escaped = tag.replace(':', '\\:');
    const re = new RegExp(`<${escaped}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/${escaped}>`, 'i');
    const m = re.exec(block);
    if (m && m[1] !== undefined) return m[1];
  }
  return '';
}

function allTagContents(block, tagName) {
  const out = [];
  const escaped = tagName.replace(':', '\\:');
  const re = new RegExp(`<${escaped}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/${escaped}>`, 'gi');
  let m;
  while ((m = re.exec(block)) !== null) {
    const val = stripHtml(m[1]);
    if (val) out.push(val);
  }
  return out;
}

function extractLink(block, isAtom) {
  if (isAtom) {
    const alt = /<link\b[^>]*rel=["']alternate["'][^>]*href=["']([^"']+)["'][^>]*\/?>/i.exec(block)
      || /<link\b[^>]*href=["']([^"']+)["'][^>]*rel=["']alternate["'][^>]*\/?>/i.exec(block)
      || /<link\b[^>]*href=["']([^"']+)["'][^>]*\/?>/i.exec(block);
    if (alt && alt[1]) return safeHttpUrl(decodeEntities(alt[1]));
  }
  const direct = firstTagContent(block, ['link', 'guid']);
  const cleaned = safeHttpUrl(stripHtml(direct));
  if (cleaned) return cleaned;
  const hrefMatch = /<link\b[^>]*href=["']([^"']+)["'][^>]*\/?>/i.exec(block);
  return hrefMatch ? safeHttpUrl(decodeEntities(hrefMatch[1])) : '';
}

export function parseFeedXml(xml, feedMeta = {}) {
  if (!xml || typeof xml !== 'string') return [];
  const items = [];
  const isAtom = /<feed\b[^>]*>/i.test(xml) && /<entry\b[^>]*>/i.test(xml);
  const blockRe = isAtom
    ? /<entry\b[^>]*>([\s\S]*?)<\/entry>/gi
    : /<item\b[^>]*>([\s\S]*?)<\/item>/gi;

  let m;
  while ((m = blockRe.exec(xml)) !== null) {
    const block = m[1];
    const title = stripHtml(firstTagContent(block, ['title']));
    if (!title) continue;

    const summary = stripHtml(
      firstTagContent(block, ['description', 'summary', 'content:encoded', 'content'])
    ).slice(0, 600);

    const rawDate = stripHtml(
      firstTagContent(block, ['pubDate', 'published', 'updated', 'dc:date', 'date'])
    );
    const parsedTs = rawDate ? Date.parse(rawDate) : NaN;
    const publishedAt = Number.isFinite(parsedTs) ? new Date(parsedTs).toISOString() : null;
    const link = extractLink(block, isAtom);

    const categories = allTagContents(block, 'category');
    const atomCatRe = /<category\b[^>]*term=["']([^"']+)["'][^>]*\/?>/gi;
    let cm;
    while ((cm = atomCatRe.exec(block)) !== null) {
      const term = decodeEntities(cm[1]).trim();
      if (term) categories.push(term);
    }

    items.push({
      title,
      summary,
      link,
      publishedAt,
      publishedMs: Number.isFinite(parsedTs) ? parsedTs : null,
      categories: [...new Set(categories)],
      source: feedMeta.name || 'Australian Feed',
      feedUrl: feedMeta.url || '',
      feedCategory: feedMeta.category || null,
      strictAusFeed: feedMeta.strictAusFeed !== false
    });
  }

  return items;
}

export async function fetchFeed(feed, { timeoutMs = 5500, fetchImpl = fetch } = {}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetchImpl(feed.url, {
      signal: controller.signal,
      headers: {
        'User-Agent': 'aus-status/1.0 (+https://vercel.app)',
        Accept: 'application/rss+xml, application/atom+xml, application/xml, text/xml;q=0.9, */*;q=0.1'
      }
    });
    if (!res.ok) {
      return { feed, ok: false, error: `HTTP ${res.status}`, items: [] };
    }
    const contentLength = Number(res.headers?.get?.('content-length') || 0);
    if (Number.isFinite(contentLength) && contentLength > MAX_FEED_BYTES) {
      return { feed, ok: false, error: 'Feed too large', items: [] };
    }
    const rawXml = await res.text();
    const xml = rawXml.length > MAX_FEED_BYTES ? rawXml.slice(0, MAX_FEED_BYTES) : rawXml;
    const items = parseFeedXml(xml, feed);
    return { feed, ok: true, error: null, items };
  } catch (err) {
    const msg = err && err.name === 'AbortError' ? 'Timeout' : String(err?.message || 'Fetch failed');
    return { feed, ok: false, error: msg, items: [] };
  } finally {
    clearTimeout(timer);
  }
}

export async function fetchAllFeeds(feeds = AUSTRALIA_FEEDS, opts = {}) {
  const settled = await Promise.all(feeds.map((f) => fetchFeed(f, opts)));
  const items = [];
  const feedStatus = [];
  for (const r of settled) {
    items.push(...r.items);
    feedStatus.push({
      name: r.feed.name,
      url: r.feed.url,
      ok: r.ok,
      count: r.items.length,
      error: r.error
    });
  }
  return { items, feedStatus };
}
