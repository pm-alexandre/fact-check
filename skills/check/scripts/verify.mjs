// Opens web pages and checks that a quote is really on them. No dependencies.
import http from 'node:http';
import https from 'node:https';
import dns from 'node:dns';
import net from 'node:net';
import zlib from 'node:zlib';

const MAX_BYTES = 8 * 1024 * 1024;
const TIMEOUT_MS = 20_000;
const MAX_REDIRECTS = 6;
export const MIN_QUOTE = 15;

// ---------- network safety: URLs come from AI text, so never touch the local network ----------

const blocked = new net.BlockList();
for (const [ip, bits] of [
  ['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8], ['169.254.0.0', 16],
  ['172.16.0.0', 12], ['192.0.0.0', 24], ['192.168.0.0', 16], ['198.18.0.0', 15],
  ['224.0.0.0', 4], ['240.0.0.0', 4],
]) blocked.addSubnet(ip, bits, 'ipv4');

export function isPublicAddress(ip) {
  const family = net.isIP(ip);
  if (family === 4) return !blocked.check(ip, 'ipv4');
  // Global unicast is 2000::/3. 6to4 (2002::) and Teredo/ORCHID (2001:0-1ff::) can wrap private IPv4.
  if (family === 6) return /^[23][0-9a-f]{3}:/i.test(ip) && !/^(2002:|2001:(0{0,3}[0-9a-f]?|0?1[0-9a-f]{2}):)/i.test(ip);
  return false;
}

class CheckError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}

// Runs inside the connection itself, so the address checked is the address used.
function safeLookup(hostname, options, callback) {
  dns.lookup(hostname, { ...options, all: true }, (err, list) => {
    if (err) return callback(err);
    const ok = list.filter((a) => isPublicAddress(a.address));
    if (!ok.length) return callback(new CheckError('refused', 'private network address'));
    if (options.all) return callback(null, ok);
    callback(null, ok[0].address, ok[0].family);
  });
}

function requestOnce(url, signal) {
  return new Promise((resolve, reject) => {
    const host = url.hostname.replace(/^\[|\]$/g, '');
    if (!/^https?:$/.test(url.protocol)) return reject(new CheckError('refused', 'not a web address'));
    if (net.isIP(host) && !isPublicAddress(host)) return reject(new CheckError('refused', 'private network address'));
    const lib = url.protocol === 'https:' ? https : http;
    const req = lib.get(url, {
      lookup: safeLookup,
      signal,
      headers: {
        'user-agent': 'Mozilla/5.0 (compatible; fact-check-skill/1.0)',
        accept: 'text/html,application/xhtml+xml,text/plain;q=0.9,*/*;q=0.5',
        'accept-language': 'en,*;q=0.5',
        'accept-encoding': 'gzip, deflate, br',
      },
    }, (res) => {
      if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
        res.destroy();
        return resolve({ status: res.statusCode, location: res.headers.location });
      }
      const encoding = (res.headers['content-encoding'] || '').toLowerCase();
      const decoder = encoding === 'gzip' || encoding === 'deflate' ? zlib.createUnzip()
        : encoding === 'br' ? zlib.createBrotliDecompress() : null;
      const stream = decoder ? res.pipe(decoder) : res;
      const chunks = [];
      let size = 0;
      const finish = () => resolve({ status: res.statusCode, headers: res.headers, body: Buffer.concat(chunks) });
      stream.on('data', (chunk) => {
        size += chunk.length;
        if (size > MAX_BYTES) { res.destroy(); return reject(new CheckError('unreadable', 'page is too large')); }
        chunks.push(chunk);
      });
      stream.on('end', finish);
      stream.on('error', reject);
      res.on('error', reject);
    });
    req.on('error', reject);
  });
}

// ---------- text ----------

const ENTITIES = {
  amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', ndash: '–', mdash: '—', lsquo: '‘', rsquo: '’',
  ldquo: '“', rdquo: '”', laquo: '«', raquo: '»', hellip: '…', shy: '', thinsp: ' ', ensp: ' ', emsp: ' ',
  eacute: 'é', egrave: 'è', ecirc: 'ê', euml: 'ë', agrave: 'à', acirc: 'â', auml: 'ä', aacute: 'á', aring: 'å',
  ccedil: 'ç', ocirc: 'ô', ouml: 'ö', oacute: 'ó', ugrave: 'ù', ucirc: 'û', uuml: 'ü', uacute: 'ú', icirc: 'î',
  iuml: 'ï', iacute: 'í', ntilde: 'ñ', oelig: 'œ', aelig: 'æ', szlig: 'ß', Eacute: 'É', Egrave: 'È', Agrave: 'À',
  Ccedil: 'Ç', Auml: 'Ä', Ouml: 'Ö', Uuml: 'Ü', euro: '€', pound: '£', deg: '°', times: '×', middot: '·', bull: '•',
};

function decodeEntities(text) {
  return text.replace(/&(#x[0-9a-f]+|#\d+|\w+);/gi, (whole, name) => {
    if (name[0] !== '#') return ENTITIES[name] ?? whole;
    const code = /^#x/i.test(name) ? parseInt(name.slice(2), 16) : parseInt(name.slice(1), 10);
    return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : ' ';
  });
}

// The rest of a tag up to its real end: a ">" inside a quoted attribute does not close it.
// Otherwise hidden attribute data would pass for text that is visible on the page.
const TAG_REST = String.raw`(?:=\s*(?:"[^"]*"|'[^']*'|(?!["'\s]))|[^>=])*>`;
const INLINE_TAG = new RegExp(String.raw`<\/?(?:a|abbr|b|bdi|cite|code|em|font|i|mark|q|s|small|span|strong|sub|sup|time|u|wbr)\b${TAG_REST}`, 'gi');
const ANY_TAG = new RegExp(String.raw`<[a-z/!?]${TAG_REST}`, 'gi');

export function htmlToText(html) {
  return decodeEntities(html
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<(script|style|noscript|template|svg|head)\b[\s\S]*?<\/\1\s*>/gi, ' ')
    .replace(/<sup\b[^>]*class="[^"]*reference[^"]*"[^>]*>[\s\S]*?<\/sup>/gi, '')
    // Inline tags can sit in the middle of a word; every other tag separates words.
    .replace(INLINE_TAG, '')
    .replace(ANY_TAG, ' ')
    .replace(/<[^>]+>/g, ' '))
    .replace(/\s+/g, ' ').trim();
}

// Ignores differences nobody would call a misquote: case, curly quotes, dash style, spacing.
export function normalize(text) {
  return text.normalize('NFKC').toLowerCase()
    .replace(/[\u00ad\u200b-\u200f\u2060\ufeff]/g, '')
    .replace(/[‘’‚‛′`]/g, "'")
    .replace(/[“”„‟″«»]/g, '"')
    .replace(/[‐‑‒–—―−]/g, '-')
    .replace(/\s+/g, ' ')
    .replace(/" /g, '"').replace(/ "/g, '"')
    .replace(/ ([.,;:!?)\]])/g, '$1')
    .trim();
}

function locate(pageText, quote) {
  const needle = normalize(quote).replace(/^["']+|["']+$/g, '');
  if (needle.length < MIN_QUOTE) return null;
  const page = normalize(pageText);
  const word = /[\p{L}\p{N}]/u;
  // Whole words only: "1 million people died" must not match inside "21 million people died".
  // Scripts written without spaces have no word edges to check.
  const spaced = (c) => c && word.test(c) && !/[\p{sc=Han}\p{sc=Hiragana}\p{sc=Katakana}\p{sc=Thai}]/u.test(c);
  for (let at = page.indexOf(needle); at !== -1; at = page.indexOf(needle, at + 1)) {
    const before = page[at - 1];
    const after = page[at + needle.length];
    const cutsNumber = (/\d/.test(needle[0]) && /[.,]/.test(before ?? '') && /\d/.test(page[at - 2] ?? ''))
      || (/\d$/.test(needle) && /[.,]/.test(after ?? '') && /\d/.test(page[at + needle.length + 1] ?? ''));
    if (!cutsNumber && !(spaced(before) && spaced(needle[0])) && !(spaced(after) && spaced(needle.at(-1)))) return { page, at, needle };
  }
  return null;
}

export const containsQuote = (pageText, quote) => locate(pageText, quote) !== null;

const MAX_AROUND = 280;
const sentences = (text) => [...new Intl.Segmenter('en', { granularity: 'sentence' }).segment(text)].map((s) => s.segment);
const ended = (text) => /[.!?。！？]["'”’»)\]]*\s*$/.test(text);

/** The page's own words just before and after a quote, so that a reader can see whether it was taken out of context. */
export function quoteContext(pageText, quote) {
  const hit = locate(pageText, quote);
  if (!hit) return null;
  // The match was made on simplified text. Counting what is not a space leads back to the same place in the original.
  const solid = (text) => text.replace(/\s/g, '').length;
  const from = solid(hit.page.slice(0, hit.at));
  const to = from + solid(hit.needle);
  let seen = 0;
  let start = -1;
  let end = -1;
  for (const m of pageText.matchAll(/\S\p{M}*/gu)) {
    const size = m[0].length === 1 && m[0] < '\x7f' ? 1 : solid(normalize(m[0]));
    if (seen === from && size) start = m.index;
    seen += size;
    if (seen >= to) { end = m.index + m[0].length; break; }
  }
  // Any doubt about the place: better no context than the wrong one.
  if (start === -1 || end === -1 || normalize(pageText.slice(start, end)) !== hit.needle) return null;

  let before = pageText.slice(Math.max(0, start - 1000), start);
  let after = pageText.slice(end, end + 1000);
  // One whole sentence on each side, plus the rest of the quote's own sentence.
  before = sentences(before).slice(ended(before) ? -1 : -2).join('');
  after = sentences(after).slice(0, ended(pageText.slice(start, end)) ? 1 : 2).join('');
  if (before.length > MAX_AROUND) before = before.slice(-MAX_AROUND).replace(/^\S*\s/, '');
  if (after.length > MAX_AROUND) after = after.slice(0, MAX_AROUND).replace(/\s\S*$/, '');
  return {
    before: (before.trim() && start > before.length ? '… ' : '') + before.trimStart(),
    after: after.trimEnd() + (after.trim() && end + after.length < pageText.length ? ' …' : ''),
  };
}

// ---------- DOI ----------

function cleanDoi(value) {
  let s = decodeEntities(String(value ?? '')).trim();
  try { s = decodeURIComponent(s); } catch { /* keep as is */ }
  return /^(?:https?:\/\/(?:dx\.)?doi\.org\/|doi:\s*)?(10\.\d{4,9}\/[^\s"<>?#]+)$/i.exec(s)?.[1].replace(/[.,;]+$/, '') ?? '';
}

/** The DOI of the page itself. Never read from its text, which is full of other papers' DOIs. */
export function findDoi(html, ...urls) {
  const metas = (html.match(/<meta\b[^>]*>/gi) ?? []).map((tag) => {
    const attr = (name) => new RegExp(`\\s${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, 'i').exec(tag)?.slice(1).find((v) => v !== undefined) ?? '';
    return [(attr('name') || attr('property')).toLowerCase(), attr('content')];
  });
  for (const key of ['citation_doi', 'prism.doi', 'bepress_citation_doi', 'dc.identifier', 'dc.identifier.doi']) {
    for (const [name, content] of metas) if (name === key && cleanDoi(content)) return cleanDoi(content);
  }
  for (const address of urls.filter(Boolean)) {
    if (/^https?:\/\/(dx\.)?doi\.org\//i.test(address)) return cleanDoi(address.split(/[?#]/)[0]);
    // arXiv gives every paper a DOI built from its number.
    const arxiv = /^https?:\/\/(?:www\.)?arxiv\.org\/(?:abs|html|pdf)\/(\d{4}\.\d{4,5})/i.exec(address);
    if (arxiv) return `10.48550/arXiv.${arxiv[1]}`;
    const nature = /^https?:\/\/(?:www\.)?nature\.com\/articles\/([a-z0-9.-]+)/i.exec(address);
    if (nature && /\d/.test(nature[1])) return `10.1038/${nature[1].replace(/\.pdf$/i, '')}`;
    // Publishers that put the DOI of the page in its address: Springer, Wiley, Science, ACM, Taylor & Francis...
    const inPath = /^https?:\/\/(?:link\.springer\.com\/(?:article|book|chapter|referencework|referenceworkentry)|[^/]+\/doi(?:\/(?:abs|full|book|epdf|pdf|epub))?)\/(10\.[^?#]+)/i.exec(address);
    if (inPath) return cleanDoi(inPath[1].replace(/\/$/, ''));
  }
  return '';
}

// ---------- PubMed and PMC ----------
// Their pages refuse programs, but the library offers the same content to programs at another address.

const NCBI = 'https://eutils.ncbi.nlm.nih.gov/entrez/eutils/efetch.fcgi?retmode=xml&tool=fact-check-skill';

export function ncbiRecord(address) {
  const m = /^https?:\/\/(?:pubmed\.ncbi\.nlm\.nih\.gov|(?:www\.)?ncbi\.nlm\.nih\.gov\/pubmed)\/(\d{1,9})(?:[/?#]|$)/i.exec(address);
  if (m) return { db: 'pubmed', id: m[1] };
  const c = /^https?:\/\/(?:pmc\.ncbi\.nlm\.nih\.gov|(?:www\.)?ncbi\.nlm\.nih\.gov\/pmc)\/articles\/PMC(\d{1,9})(?:[/?#]|$)/i.exec(address);
  return c ? { db: 'pmc', id: c[1] } : null;
}

const parts = (xml, tag) => [...xml.matchAll(new RegExp(`<${tag}\\b([^>]*)>([\\s\\S]*?)</${tag}>`, 'g'))];
const xmlText = (xml) => htmlToText(xml.replace(/<\/?(?:xref|italic|bold|underline|sc|monospace|named-content|styled-content|ext-link)\b[^>]*>/g, ''));

/** Keeps the study itself. Its list of references is left out: those are the words of other studies. */
export function readPubmed(xml) {
  const own = xml.replace(/<ReferenceList>[\s\S]*<\/ReferenceList>/g, '');
  if (!/<PubmedArticle\b|<PubmedBookArticle\b/.test(own)) return { status: 'missing', text: '' };
  const title = xmlText((parts(own, 'ArticleTitle')[0] ?? parts(own, 'BookTitle')[0])?.[2] ?? '');
  const abstract = parts(parts(own, 'Abstract')[0]?.[2] ?? '', 'AbstractText')
    .map(([, attrs, text]) => `${/\bLabel="([^"]*)"/.exec(attrs)?.[1] ?? ''}: ${xmlText(text)}`.replace(/^: /, ''));
  const doi = cleanDoi(/<ELocationID\b[^>]*EIdType="doi"[^>]*>([^<]*)/.exec(own)?.[1] ?? /<ArticleId IdType="doi">([^<]*)/.exec(own)?.[1]);
  return { status: 'ok', title, text: [title, ...abstract].join(' '), doi, retracted: /<PublicationType\b[^>]*>Retracted Publication</.test(own) };
}

export function readPmc(xml) {
  const front = parts(xml, 'front')[0]?.[2];
  // "Not available" can also mean "not public yet", so it does not prove that the study does not exist.
  if (!front) return { status: 'error', text: '' };
  const id = (type) => new RegExp(`<article-id pub-id-type="${type}">([^<]*)`).exec(front)?.[1] ?? '';
  const title = xmlText(parts(front, 'article-title')[0]?.[2] ?? '');
  const text = [title, ...parts(front, 'abstract').map((a) => xmlText(a[2])), ...parts(xml, 'body').map((b) => xmlText(b[2]))].join(' ');
  return { status: 'ok', title, text, doi: cleanDoi(id('doi')), pmid: id('pmid') };
}

// The library allows three requests per second.
let ncbiTurn = Promise.resolve();
function askNcbi(db, id, read) {
  const turn = ncbiTurn;
  ncbiTurn = turn.then(() => new Promise((done) => { setTimeout(done, 400); }));
  return turn.then(async () => {
    // Several copies of this program can run at once: when the library says "too many", wait and try again.
    for (let attempt = 1; ; attempt++) {
      const page = await loadPage(`${NCBI}&db=${db}&id=${id}`, read);
      if (page.detail !== 'HTTP 429' || attempt === 4) return page;
      await new Promise((done) => { setTimeout(done, attempt * 1000 + Math.random() * 1000); });
    }
  });
}

async function openStudy({ db, id }, address) {
  const page = { ...await askNcbi(db, id, db === 'pmc' ? readPmc : readPubmed), finalUrl: address };
  // PMC does not say in a reliable way that a study was retracted. PubMed does.
  if (page.status === 'ok' && page.pmid) page.retracted = (await askNcbi('pubmed', page.pmid, readPubmed)).retracted ?? false;
  return page;
}

// ---------- other studies ----------
// Most publishers refuse programs. Two free libraries give the abstract of a study to anyone who knows its DOI.

const sameDoi = (a, b) => cleanDoi(a).toLowerCase() === b.toLowerCase();
const study = (name, url, title, abstract, retracted) => ({
  status: 'ok', title, retracted, text: abstract ? `${title}${/[.?!]$/.test(title) ? '' : '.'} ${abstract}` : '', via: { name, url },
});

export function readEuropePmc(json, doi) {
  const r = JSON.parse(json).resultList?.result?.find((x) => sameDoi(x.doi, doi));
  if (!r) return { status: 'missing', text: '' };
  return study('Europe PMC', `https://europepmc.org/article/${encodeURIComponent(r.source)}/${encodeURIComponent(r.id)}`,
    htmlToText(r.title ?? ''), htmlToText(r.abstractText ?? ''), (r.pubTypeList?.pubType ?? []).some((t) => /^retracted publication$/i.test(t)));
}

export function readOpenAlex(json, doi) {
  const r = JSON.parse(json);
  if (!sameDoi(r.doi, doi) || !/^https:\/\/openalex\.org\/W\d+$/.test(r.id)) return { status: 'missing', text: '' };
  // The abstract comes as a list of words with their positions.
  const words = [];
  for (const [word, places] of Object.entries(r.abstract_inverted_index ?? {})) for (const at of places) words[at] = word;
  return study('OpenAlex', r.id, htmlToText(r.title ?? ''), htmlToText(words.join(' ')), r.is_retracted === true);
}

const askEuropePmc = (doi) => loadPage(`https://www.ebi.ac.uk/europepmc/webservices/rest/search?format=json&resultType=core&query=${encodeURIComponent(`DOI:"${doi}"`)}`, (raw) => readEuropePmc(raw, doi));
const askOpenAlex = (doi) => loadPage(`https://api.openalex.org/works/doi:${encodeURIComponent(doi)}?select=id,doi,title,is_retracted,abstract_inverted_index`, (raw) => readOpenAlex(raw, doi));

/** ScienceDirect addresses hold the publisher's own number. Crossref knows the DOI that goes with it. */
async function doiOfPii(address) {
  const pii = /^https?:\/\/(?:www\.)?sciencedirect\.com\/science\/article\/(?:abs\/)?pii\/(S[\dX]{16})(?:[/?#]|$)/i.exec(address)?.[1];
  if (!pii) return '';
  const found = await loadPage(`https://api.crossref.org/works?rows=2&select=DOI&filter=alternative-id:${pii}`, (raw) => ({ status: 'ok', items: JSON.parse(raw).message.items }));
  return found.items?.length === 1 ? cleanDoi(found.items[0].DOI) : '';
}

/** Adds what the libraries know: is the study retracted, and its abstract when the page itself cannot be read. */
export async function completeStudy(page, ask = [askEuropePmc, askOpenAlex]) {
  // arXiv pages can be read, and the libraries often mix them up with the published version.
  if (!page.doi || page.status === 'missing' || page.status === 'refused' || /^10\.48550\//.test(page.doi)) return page;
  const answers = (await Promise.all(ask.map((f) => f(page.doi)))).filter((a) => a.status === 'ok');
  const retracted = page.retracted || answers.some((a) => a.retracted);
  const abstract = page.status !== 'ok' && answers.find((a) => a.text);
  if (abstract) return { ...page, ...abstract, detail: page.detail, retracted };
  return { ...page, title: page.title || answers[0]?.title || '', retracted };
}

// ---------- pages ----------

function decodeBody(body, contentType) {
  const label = /charset=["']?([\w-]+)/i.exec(contentType)?.[1]
    ?? /<meta[^>]+charset=["']?([\w-]+)/i.exec(body.subarray(0, 4096).toString('latin1'))?.[1] ?? 'utf-8';
  try { return new TextDecoder(label).decode(body); } catch { return new TextDecoder().decode(body); }
}

/**
 * status: ok | missing (the page or site does not exist) | blocked (the site refuses robots)
 *       | unreadable (PDF, image, empty page) | refused (unsafe address) | error (temporary)
 */
export async function openPage(address) {
  const record = ncbiRecord(address);
  const page = await (record ? openStudy(record, address) : loadPage(address));
  // A blocked page still has a DOI when its address gives one. A missing page does not.
  if (!page.doi && page.status !== 'missing') page.doi = findDoi('', address, page.finalUrl) || (page.status === 'ok' ? '' : await doiOfPii(address));
  return record && page.status === 'ok' ? page : completeStudy(page);
}

// "Are you a robot?" pages answer 200 like a normal page.
const ROBOT_CHECK = /client challenge|checking your browser|just a moment|captcha|cookies must be enabled|enable javascript and cookies|verify(?:ing)? (?:that )?you are (?:a )?human/i;

async function loadPage(address, read) {
  let url;
  try { url = new URL(address); } catch { return { status: 'refused', detail: 'not a valid address', text: '' }; }
  const signal = AbortSignal.timeout(TIMEOUT_MS);
  try {
    for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
      const res = await requestOnce(url, signal);
      if (res.location) { url = new URL(res.location, url); continue; }
      const code = res.status;
      if (code === 404 || code === 410) return { status: 'missing', detail: `HTTP ${code}`, text: '' };
      if ([401, 402, 403, 405, 406, 418, 429, 451, 503, 999].includes(code)) return { status: 'blocked', detail: `HTTP ${code}`, text: '' };
      if (code < 200 || code >= 300) return { status: 'error', detail: `HTTP ${code}`, text: '' };
      const type = (res.headers['content-type'] || 'text/html').toLowerCase();
      if (!/text\/|html|xml|json/.test(type)) return { status: 'unreadable', detail: type.split(';')[0], text: '' };
      const raw = decodeBody(res.body, type);
      if (read) return { detail: `HTTP ${code}`, ...read(raw) };
      const text = /html|xml/.test(type) ? htmlToText(raw) : raw;
      const title = decodeEntities(/<title[^>]*>([\s\S]*?)<\/title>/i.exec(raw)?.[1] ?? '').replace(/\s+/g, ' ').trim();
      if (!text.trim()) return { status: 'unreadable', detail: 'empty page', text: '', title };
      if (text.length < 1500 && ROBOT_CHECK.test(`${title} ${text}`)) return { status: 'blocked', detail: 'robot check', text: '', title: '', finalUrl: url.href };
      return { status: 'ok', detail: `HTTP ${code}`, text, title, finalUrl: url.href, doi: findDoi(/html|xml/.test(type) ? raw : '', address, url.href) };
    }
    return { status: 'error', detail: 'too many redirects', text: '' };
  } catch (err) {
    if (err instanceof CheckError) return { status: err.status, detail: err.message, text: '' };
    if (err.code === 'ENOTFOUND') return { status: 'missing', detail: 'site not found', text: '' };
    if (err.name === 'TimeoutError' || err.name === 'AbortError') return { status: 'error', detail: 'timed out', text: '' };
    return { status: 'error', detail: err.code || err.message, text: '' };
  }
}

/** Opens each distinct page once, at most `limit` at a time. */
const NO_NETWORK = /^(site not found|EAI_AGAIN|EPERM|EACCES|ENETUNREACH|ENETDOWN|EHOSTUNREACH|ECONNREFUSED)$/;

/** True when no page at all could be reached: the network is probably off, or closed to this program. */
export const looksOffline = (pages) => pages.length > 0 && pages.every((p) => NO_NETWORK.test(p.detail));

export async function openAll(addresses, open = openPage, limit = 6) {
  const queue = [...new Set(addresses)];
  const pages = new Map();
  await Promise.all(Array.from({ length: Math.min(limit, queue.length) }, async () => {
    for (let a = queue.shift(); a !== undefined; a = queue.shift()) pages.set(a, await open(a));
  }));
  // ENOTFOUND is also what being offline looks like: without one working page, prove nothing.
  if (![...pages.values()].some((p) => /^HTTP|^robot check/.test(p.detail))) {
    for (const p of pages.values()) if (p.detail === 'site not found') p.status = 'error';
  }
  return pages;
}
