import { AUS_SCALE, levelMeta } from './scale.js';

const AUS_SIGNALS = /\b(australia|australian|australians|aussie|aussies|sydney|melbourne|brisbane|perth|adelaide|canberra|hobart|darwin|gold coast|newcastle|geelong|wollongong|cairns|townsville|new south wales|victoria|victorian|queensland|western australia|south australia|tasmania|tasmanian|northern territory|australian capital territory|albanese|dutton|chalmers|pliba?sek|marles|bandt|parliament house|rba|reserve bank|asx|asic|accc|apra|ato|abs|medicare|ndis|centrelink|bureau of meteorology|csiro|adf|afp|abc news|sbs|qantas|telstra|optus|commbank|westpac|woolworths|coles|bunnings|bhp|rio tinto|woodside|afl|nrl|big bash|bbl|ashes|wallabies|matildas|socceroos|boomers|opals|kangaroos|supercars|bathurst|melbourne cup|state of origin|a-league|nbl|aus open|australian open)\b/i;

const AUS_ACRONYMS = /\b(NSW|QLD|VIC|WA|SA|TAS|NT|ACT|BOM|ABC|CBA|NAB|ANZ|ASX|RBA)\b/;

const FOREIGN_ONLY_SIGNALS = /\b(white house|congress|capitol hill|pentagon|wall street|fed chair|dow jones|s&p 500|nasdaq|premier league|nfl|nba|mlb|nhl|champions league|bundesliga|la liga|serie a|westminster|downing street|nhs|brexit|kremlin|ukraine|gaza|israel|iran|syria|beijing|taiwan|north korea|european union|brussels|macron|starmer|trump|biden|putin|xi jinping|netanyahu|zelensky|united states|britain|british|london|england|scotland|surrey|manchester|liverpool|yorkshire|met police|scotland yard|fbi|new york|los angeles|california|texas|florida|chicago|washington dc|toronto|paris|berlin|moscow|indiana|ohio|michigan|pennsylvania|virginia|illinois|georgia|arizona|colorado|seattle|boston|miami)\b/i;

const FOREIGN_ACRONYMS = /\b(US|USA|UK|EU|FBI|CIA|NYPD)\b/;

const FOREIGN_URL_RE = /\/(world|united-states|us-news|uk-news|europe|asia|middle-east|americas|africa|international)\//i;

const LIFESTYLE_FLUFF_RE = /\b(price and specs|gets another facelift|concept previews|design language|robot vacuum|per cent off|%\s*off|cocktail hour|tequila|cupcake hack|christmas appetiser|pastry tree|crowd-pleaser|gift guide|meaningful christmas gifts|picky artsy friends|teams calls while you drive|rhd debut|luxury auto brand)\b/i;

const CATEGORY_RULES = [
  {
    id: 'sports',
    label: 'Sports',
    weight: 0.85,
    re: /\b(afl|nrl|cricket|ashes|test match|test captain|odi|t20|bbl|big bash|wallabies|matildas|socceroos|boomers|opals|a-league|nbl|supercars|bathurst|melbourne cup|state of origin|grand final|premiership|olympic|olympics|olympian|paralympic|paralympian|tennis|australian open|golf|rugby|netball|swimming|surf|footy|coach|striker|wicket|innings|bowling|batting|try|goal|medal|championship|championships|tournament|fixture|ladder|world cup|athletics|marathon|cycling|basketball|soccer|football|boxing|ufc|formula 1|f1|figure skating|skating|gymnastics|rowing|sailing|triathlon|weightlifting|hockey|volleyball|softball|baseball|motorsport|motogp|horse racing|jockey|semi[- ]final|quarter[- ]final|playoffs?|stadium|athlete|winger|midfielder|goalkeeper|referee|umpire)\b/i,
    urlRe: /\/(sport|sports|afl|nrl|cricket|tennis|football|soccer|rugby|olympics|motorsport|racing)\//i
  },
  {
    id: 'government',
    label: 'Government & Politics',
    weight: 1.3,
    re: /\b(albanese|dutton|chalmers|wong|burke|taylor|parliament|senate|cabinet|minister|premier|pm|prime minister|labor|liberal|coalition|greens|nationals|teal|election|poll|legislation|parliamentary bill|draft bill|senate bill|amendment bill|policy|royal commission|icac|nacc|federal|state government|treasurer|opposition|referendum|immigration|visa|defence|aukus|medicare|ndis|myefo|energy policy|nuclear|renewables|high court|federal court|treaty|canberra)\b/i,
    urlRe: /\/(politics|government|federal-politics|state-politics)\//i
  },
  {
    id: 'finance',
    label: 'Finance & Economy',
    weight: 1.4,
    re: /\b(rba|reserve bank|asx|aud|dollar|inflation|cpi|interest rate|rate cut|rate hike|cash rate|mortgage|housing|rent|rental|property|economy|economic|gdp|recession|surplus|deficit|budget|tax|superannuation|super|unemployment|jobs|wages|wage|cost of living|cost-of-living|grocery|supermarket|woolworths|coles|commbank|westpac|nab|anz|qantas|bhp|iron ore|export|trade|tariff|shares|market|stocks|retail sales|insolvency|bankruptcy|cyber[- ]?attacks?|data breach(?:es)?|ransomware|stolen data|dark web|cyber fears?|scam(?:s|mers)?)\b/i,
    urlRe: /\/(business|finance|economy|markets|money|property|technology)\//i
  },
  {
    id: 'weather',
    label: 'Weather & Disasters',
    weight: 1.25,
    re: /\b(bushfire|wildfire|fire danger|cyclone|flood|flooding|flash flood|heatwave|drought|storm|hailstorm|severe weather|bom|bureau of meteorology|evacuation|emergency warning|landslide|earthquake|tsunami(?!\s+of)|coral bleaching|reef|shark attack|crocodile|power outage|blackout)\b/i,
    urlRe: /\/(weather|bushfires|floods|climate)\//i
  }
];

const POSITIVE_PHRASES = [
  [/\b(rate cut|cuts? rates|interest rates? cut|interest rates? fall)\b/i, 2.4],
  [/\b(inflation (eases?|cools?|falls?|drops?|slows?))\b/i, 2.2],
  [/\b(budget surplus|record surplus|trade surplus)\b/i, 1.9],
  [/\b(avoids? recession|averts? recession|recession fears ease)\b/i, 2.0],
  [/\b(wage growth|wages? (rise|grow|boost|increase)|pay rise)\b/i, 1.8],
  [/\b(jobs? (boom|growth|surge|added)|unemployment (falls?|drops?|low))\b/i, 1.9],
  [/\b(cost[- ]of[- ]living relief|energy rebate|tax cut|bulk billing boost)\b/i, 1.8],
  [/\b(asx (surges?|rallies?|jumps?|hits? record|reaches? record)|record high)\b/i, 1.7],
  [/\b(gold medal|wins? ashes|retains? ashes|world champion\b|historic win|thrilling win|clean sweep|breaks? record|world record|triumph|victorious|makes? history|figure skating gold)\b/i, 2.0],
  [/\b(breakthrough|milestone|landmark deal|peace deal|funding boost|major investment|clean energy record|renewable record|solar record|reef recovery)\b/i, 1.7],
  [/\b(rescued|saved|safe and well|contained|downgraded|fire contained|floods? recede|all clear)\b/i, 1.7],
  [/\b(wins?|won|victory|beats?|defeats?|thrash(?:es|ed)?|dominates?|boosts?|rallies?|recovers?|rebounds?|improves?|expands?|stronger|bright|optimism|celebrates?|praised|applauded|success|thriving|relief|reopens?|restored|approved|major win|bounce back)\b/i, 1.05],
  [/\b(more affordable|gala|festival|green surprise|reforms?|reward points return)\b/i, 0.55]
];

const NEGATIVE_PHRASES = [
  [/\b(catastrophic|state of emergency|emergency warning|evacuate now|mass casualty|multiple dead|fatalities|kills?|killed|murder|homicide|terror|massacre|deadly|ambush|machetes?)\b/i, -3.0],
  [/\b(tsunami of cyber[- ]?attacks?|cyber[- ]?attack crisis|high[- ]profile cyber[- ]?attacks?|accounts? wiped|millions? affected)\b/i, -2.6],
  [/\b(cyber[- ]?attacks?|data breach(?:es)?|ransomware|stolen data|dark web|hacked|hackers?|major outage|network outage|scam(?:s|med|mers)?|cyber fears?)\b/i, -2.2],
  [/\b(rate hike|hikes? rates|interest rates? (rise|up|hike)|inflation (surges?|jumps?|spikes?|hotter))\b/i, -2.3],
  [/\b(recession|economic slump|market crash|asx (plunges?|tumbles?|slumps?|sinks?|crashes?))\b/i, -2.4],
  [/\b(cost[- ]of[- ]living crisis|no cost[- ]of[- ]living support|housing crisis|rental crisis|homelessness|mortgage stress|insolvency surge|mass layoffs?|job cuts?|cuts? \d+ jobs|ndis cuts?|payment freeze|stripped bare|supply disruption|supply shortages?)\b/i, -2.2],
  [/\b(bushfire emergency|cyclone warning|heatwave warning|extreme heatwave|nationwide heatwave|heatwave|extreme heat|temperatures? soar|severe storm|flood warning|severe flood|flash flooding|devastating flood|power outage|blackout|drought crisis|coral bleaching)\b/i, -2.3],
  [/\b(corruption|scandal|resigns? in disgrace|disgraced|charged with|charged over|arrested|jailed|sentenced|guilty|fraud|cover[- ]up|inquiry finds failure|breached law|fined millions|criminal gangs?|child sex abuse|indecent assaults?)\b/i, -2.1],
  [/\b(crisis|disaster|collapse|collapses|catastrophe|tragedy|dead|death|dies|kills?|killed|injured|crash|wreck|wreckage|missing|warning|warnings|alert|threat|threatened|severe|chaos|gridlock|strike|walkout|shortage|shortages|slashed|disruption|delay|cancelled|fears?|plunge|slump|tumble|drop|loss|losses|deficit|backlash|outrage|fury|slammed|blasted|condemned|failed|fails|failing|failure|let down|eroded|stalled|broken|toxic|contaminated|recall|ban|sanction|clash|violence|assault|assaulting|robbery|shooting|stabbing|defeat|humiliated|eliminated|suspended|blunder|reckless|ordeal|heartbreaking|dire plea|stranded|knife edge|crackdown|brutal|scramble|accuses?|rushed to hospital|low blows|head knock|exodus|sues|sued|bearing the brunt|fighting to keep)\b/i, -1.25]
];

const MITIGATORS = /\b(avoids?|averts?|eases?|cools?|drops?|falls?|ends?|stops?|recovers? from|downgraded|contained|no longer|ruled out|false alarm)\b/i;

export function isAustralianArticle(item) {
  const title = item.title || '';
  const text = `${title} ${item.summary || ''} ${(item.categories || []).join(' ')}`;
  const link = item.link || '';
  if (LIFESTYLE_FLUFF_RE.test(title)) return false;
  if (AUS_SIGNALS.test(text) || AUS_ACRONYMS.test(text)) return true;
  // Exclude clearly foreign URL sections (except Guardian/BBC Australia section URLs which contain /australia)
  if (FOREIGN_URL_RE.test(link) && !/australia/i.test(link)) return false;
  // If the feed itself is an Australia-section feed, keep stories unless they are clearly foreign-only with zero Australian cue
  if (item.strictAusFeed) {
    if (FOREIGN_ONLY_SIGNALS.test(text) || FOREIGN_ACRONYMS.test(text)) return false;
    return true;
  }
  return false;
}

export function classifyCategory(item) {
  if (item.feedCategory && ['government', 'finance', 'sports', 'weather', 'general'].includes(item.feedCategory)) {
    return item.feedCategory;
  }
  const link = item.link || '';
  if (/\/crime\//i.test(link)) return 'general';
  const title = item.title || '';
  const fullText = `${title} ${(item.categories || []).join(' ')} ${(item.summary || '').slice(0, 220)}`;
  // Prefer explicit URL section or headline match before falling back to summary text
  for (const rule of CATEGORY_RULES) {
    if ((rule.urlRe && rule.urlRe.test(link)) || rule.re.test(title)) return rule.id;
  }
  for (const rule of CATEGORY_RULES) {
    if (rule.re.test(fullText)) return rule.id;
  }
  return 'general';
}

export function scoreArticle(item) {
  const title = item.title || '';
  const summary = (item.summary || '').slice(0, 320);

  let raw = 0;
  const matchedPos = [];
  const matchedNeg = [];

  for (const [re, weight] of POSITIVE_PHRASES) {
    if (re.test(title)) {
      raw += weight * 1.25;
      matchedPos.push(re.source.slice(0, 24));
    } else if (re.test(summary)) {
      raw += weight * 0.55;
      matchedPos.push(re.source.slice(0, 24));
    }
  }

  for (const [re, weight] of NEGATIVE_PHRASES) {
    const inTitle = re.test(title);
    const inSummary = !inTitle && re.test(summary);
    if (inTitle || inSummary) {
      let delta = weight * (inTitle ? 1.25 : 0.55);
      // Soften negative score when paired with explicit relief/mitigation phrasing in the headline
      if (inTitle && MITIGATORS.test(title) && !/\b(dead|death|killed|murder|crash|shooting|stabbing)\b/i.test(title)) {
        delta *= 0.25;
      }
      raw += delta;
      matchedNeg.push(re.source.slice(0, 24));
    }
  }

  // Clamp individual article sentiment to [-4, +4] so one wordy headline cannot skew the whole day
  const sentiment = Math.max(-4, Math.min(4, Number(raw.toFixed(2))));
  return { sentiment, matchedPos: matchedPos.length, matchedNeg: matchedNeg.length };
}

function normalizeTitleKey(title) {
  return String(title || '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 72);
}

function categoryWeight(cat) {
  const found = CATEGORY_RULES.find((r) => r.id === cat);
  return found ? found.weight : 1.0;
}

function categoryLabel(cat) {
  const found = CATEGORY_RULES.find((r) => r.id === cat);
  return found ? found.label : 'General';
}

export function sentimentToScore(avgSentiment) {
  // News wires lean slightly negative on ordinary days (~ -0.22),
  // so center a quiet/mixed day around 5.5 and map [-2.9, +2.6] across [1, 10]
  // leaving 1-2 for genuine crises and 3-4 for rough/worrying news cycles.
  const shifted = avgSentiment + 0.22;
  const raw = 5.5 + shifted * 1.65;
  const clamped = Math.max(1.0, Math.min(10.0, Number(raw.toFixed(2))));
  return { rawScore: clamped, score: Math.max(1, Math.min(10, Math.round(clamped))) };
}

export function isSportsArticle(item) {
  return classifyCategory(item) === 'sports';
}

export function excludeSportsArticles(items = []) {
  return items.filter((item) => !isSportsArticle(item));
}

export function analyzeAustralianNews(items, {
  nowMs = Date.now(),
  windowHours = 24,
  categoryFilter = 'all',
  excludeSports = false,
  feedStatus = []
} = {}) {
  const cutoffMs = nowMs - windowHours * 3600 * 1000;
  const seen = new Set();
  const considered = [];
  const dropSports = Boolean(excludeSports) && categoryFilter !== 'sports';
  const sourceItems = dropSports ? excludeSportsArticles(items) : items;

  for (const item of sourceItems) {
    // Strictly require publication date within window (or allow undated items only if no dated items exist)
    if (item.publishedMs !== null) {
      if (item.publishedMs < cutoffMs || item.publishedMs > nowMs + 15 * 60 * 1000) continue;
    } else {
      continue;
    }
    if (!isAustralianArticle(item)) continue;

    const key = normalizeTitleKey(item.title);
    if (!key || seen.has(key)) continue;
    seen.add(key);

    const category = classifyCategory(item);
    if (dropSports && category === 'sports') continue;
    if (categoryFilter && categoryFilter !== 'all' && category !== categoryFilter) continue;

    const { sentiment } = scoreArticle(item);
    const ageHours = Math.max(0, (nowMs - item.publishedMs) / 3600000);
    // Mild recency emphasis: newest stories carry 1.25x weight, 24h-old carry 0.75x
    const recencyWeight = 1.25 - 0.5 * Math.min(1, ageHours / Math.max(1, windowHours));

    // Give stories with actual sentiment signal full weight while letting neutral filler carry lighter weight
    const signalWeight = sentiment === 0 ? 0.65 : 1.0;

    considered.push({
      title: item.title,
      link: item.link,
      source: item.source,
      publishedAt: item.publishedAt,
      ageHours: Number(ageHours.toFixed(1)),
      category,
      sentiment,
      weight: recencyWeight * categoryWeight(category) * signalWeight
    });
  }

  // Group by category so one noisy feed does not drown out everything else
  const byCat = new Map();
  const activeCats = dropSports
    ? ['government', 'finance', 'weather', 'general']
    : ['government', 'finance', 'sports', 'weather', 'general'];
  for (const cat of activeCats) {
    byCat.set(cat, []);
  }
  for (const a of considered) {
    if (byCat.has(a.category)) byCat.get(a.category).push(a);
  }

  const categories = {};
  let catWeightedSum = 0;
  let catWeightTotal = 0;

  for (const [cat, list] of byCat.entries()) {
    if (list.length === 0) {
      categories[cat] = { label: categoryLabel(cat), count: 0, score: null, avgSentiment: null, topStory: null };
      continue;
    }
    let wSum = 0;
    let wTot = 0;
    for (const a of list) {
      wSum += a.sentiment * a.weight;
      wTot += a.weight;
    }
    const avg = wTot > 0 ? wSum / wTot : 0;
    const mapped = sentimentToScore(avg);
    // Category influence scales softly with sqrt(count) so a single headline doesn't outweigh 15
    const influence = categoryWeight(cat) * Math.min(3.5, Math.sqrt(list.length));
    catWeightedSum += avg * influence;
    catWeightTotal += influence;

    const standout = [...list].sort((a, b) => Math.abs(b.sentiment) - Math.abs(a.sentiment))[0];
    categories[cat] = {
      label: categoryLabel(cat),
      count: list.length,
      score: mapped.score,
      avgSentiment: Number(avg.toFixed(2)),
      topStory: standout ? { title: standout.title, source: standout.source, link: standout.link, sentiment: standout.sentiment } : null
    };
  }

  const overallSentiment = catWeightTotal > 0 ? catWeightedSum / catWeightTotal : -0.35;
  const { rawScore, score } = considered.length > 0
    ? sentimentToScore(overallSentiment)
    : { rawScore: 5.0, score: 5 };
  const meta = levelMeta(score);

  const mapDriver = ({ title, source, link, category, sentiment, publishedAt }) => ({
    title, source, link, category, sentiment, publishedAt
  });

  const negPrimary = considered
    .filter((a) => a.sentiment < 0)
    .sort((a, b) => a.sentiment - b.sentiment || a.ageHours - b.ageHours);
  const posPrimary = considered
    .filter((a) => a.sentiment > 0)
    .sort((a, b) => b.sentiment - a.sentiment || a.ageHours - b.ageHours);
  const neutralPool = considered
    .filter((a) => a.sentiment === 0 && !/\/crime\//i.test(a.link || ''))
    .sort((a, b) => a.ageHours - b.ageHours);

  const usedInNeg = new Set();
  const topNegativeList = [];
  for (const a of negPrimary) {
    if (topNegativeList.length >= 5) break;
    topNegativeList.push(a);
    usedInNeg.add(a);
  }

  const usedInPos = new Set();
  const topPositiveList = [];
  for (const a of posPrimary) {
    if (topPositiveList.length >= 5) break;
    topPositiveList.push(a);
    usedInPos.add(a);
  }
  // Backfill Bright Spots up to 5 with the freshest neutral (non-negative) stories so the list stays full
  for (const a of neutralPool) {
    if (topPositiveList.length >= 5) break;
    if (usedInNeg.has(a) || usedInPos.has(a)) continue;
    topPositiveList.push(a);
    usedInPos.add(a);
  }
  // Backfill Rough Patches up to 5 with remaining unused neutral stories on unusually calm days
  for (const a of neutralPool) {
    if (topNegativeList.length >= 5) break;
    if (usedInPos.has(a) || usedInNeg.has(a)) continue;
    topNegativeList.push(a);
    usedInNeg.add(a);
  }

  const topPositive = topPositiveList.map(mapDriver);
  const topNegative = topNegativeList.map(mapDriver);

  return {
    country: 'Australia',
    score,
    rawScore,
    maxScore: 10,
    status: meta.status,
    blurb: meta.blurb,
    tier: meta.tier,
    color: meta.color,
    ink: meta.ink,
    windowHours,
    categoryFilter,
    sportsIncluded: !dropSports,
    generatedAt: new Date(nowMs).toISOString(),
    articleCount: considered.length,
    categories,
    drivers: {
      positive: topPositive,
      negative: topNegative
    },
    scale: AUS_SCALE.map(({ level, status }) => ({ level, status }))
  };
}
