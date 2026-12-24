// Turns the AI's proposed verdicts into final ones. The rule: no confirmed quote, no colour.
import { containsQuote, quoteContext, normalize, MIN_QUOTE } from './verify.mjs';

const VERDICTS = ['supported', 'false', 'unverified'];

/** Removes the Markdown marks that would clutter the report. Applied to the answer and to each claim. */
export function plain(text) {
  return String(text ?? '')
    .replace(/\r\n?/g, '\n')
    .replace(/(?<!\w)\*\*|\*\*(?!\w)/g, '')
    .replace(/^#{1,6}\s+/gm, '')
    .replace(/^(\s*)[-*]\s+/gm, '$1• ')
    .replace(/\[([^\]\n]+)\]\((https?:\/\/[^\s)]+)\)/g, '$1 ($2)');
}

export function linksIn(text) {
  const found = String(text ?? '').match(/https?:\/\/[^\s<>"'`\]]+/g) ?? [];
  return [...new Set(found.map((u) => {
    u = u.replace(/[.,;:!?*]+$/, '');
    // Keep a final ")" only when it belongs to the address, as in .../Mercury_(planet)
    while (u.endsWith(')') && u.split(')').length > u.split('(').length) u = u.slice(0, -1).replace(/[.,;:!?*]+$/, '');
    return u;
  }))];
}

export function validate(input) {
  const errors = [];
  if (!input || typeof input !== 'object' || Array.isArray(input)) return ['the file must contain a JSON object'];
  // A picture or a video may have nothing to quote: its file clues are enough.
  const fileOnly = typeof input.file === 'string' && !input.claims?.length;
  if (input.file !== undefined && typeof input.file !== 'string') errors.push('"file" must be the path of the file being checked');
  if (input.observations !== undefined && !(Array.isArray(input.observations) && input.observations.every((o) => typeof o === 'string'))) errors.push('"observations" must be a list of sentences');
  if (input.preview !== undefined && typeof input.preview !== 'string') errors.push('"preview" must be the path of a picture');
  if (fileOnly) return errors;
  if (typeof input.answer !== 'string' || !input.answer.trim()) errors.push('"answer" must be the full text being checked');
  if (!Array.isArray(input.claims) || !input.claims.length) errors.push('"claims" must be a non-empty list');
  if (errors.length) return errors;
  const answer = plain(input.answer);
  const taken = [];
  input.claims.forEach((claim, i) => {
    const where = `claims[${i}]`;
    if (!claim || typeof claim !== 'object') return errors.push(`${where} must be an object`);
    if (!VERDICTS.includes(claim.verdict)) errors.push(`${where}.verdict must be one of: ${VERDICTS.join(', ')}`);
    if (claim.verdict === 'false' && !claim.correction) errors.push(`${where}.correction is required when the verdict is false`);
    if (claim.sources !== undefined && !Array.isArray(claim.sources)) errors.push(`${where}.sources must be a list`);
    for (const [j, s] of (Array.isArray(claim.sources) ? claim.sources : []).entries()) {
      if (typeof s?.url !== 'string' || typeof s?.quote !== 'string') errors.push(`${where}.sources[${j}] needs "url" and "quote"`);
    }
    const text = plain(claim.text).trim();
    let start = text ? answer.indexOf(text) : -1;
    while (start !== -1 && taken.some(([a, b]) => start < b && start + text.length > a)) start = answer.indexOf(text, start + 1);
    if (start === -1) errors.push(`${where}.text must be copied exactly from "answer" and not overlap another claim`);
    else taken.push([start, start + text.length]);
  });
  return errors;
}

/** Links in a suspicious document are never opened: that can tell the sender someone took the bait. */
export function urlsToOpen(input) {
  const own = input.kind === 'document' && !input.openLinks ? [] : linksIn(input.answer);
  return [...own, ...(input.claims ?? []).flatMap((c) => (c.sources ?? []).map((s) => s.url))];
}

function checkSource(source, page) {
  const base = { url: source.url, quote: source.quote, title: page.title || source.title || '', doi: page.doi || '', ...(page.via && { via: page.via }) };
  // Its publisher withdrew it: whatever it says, it proves nothing.
  if (page.retracted) return { ...base, confirmed: false, reason: 'retracted' };
  if (page.status !== 'ok') return { ...base, confirmed: false, reason: page.status, detail: page.detail };
  if (normalize(source.quote).length < MIN_QUOTE) return { ...base, confirmed: false, reason: 'quote-too-short' };
  const confirmed = containsQuote(page.text, source.quote);
  return { ...base, confirmed, reason: confirmed ? '' : 'quote-not-found', around: confirmed ? quoteContext(page.text, source.quote) : null };
}

export function judge(input, pages, file = null) {
  const answer = plain(input.answer);
  const taken = [];
  const claims = (input.claims ?? []).map((claim) => {
    const text = plain(claim.text).trim();
    let start = answer.indexOf(text);
    while (taken.some(([a, b]) => start < b && start + text.length > a)) start = answer.indexOf(text, start + 1);
    taken.push([start, start + text.length]);

    const sources = (claim.sources ?? []).map((s) => checkSource(s, pages.get(s.url)));
    const deadLinks = linksIn(claim.text).filter((u) => pages.get(u)?.status === 'missing');
    const retractedLinks = linksIn(claim.text).filter((u) => pages.get(u)?.retracted);
    const proven = sources.some((s) => s.confirmed);
    let verdict = claim.verdict;
    let downgraded = false;
    if (verdict !== 'unverified' && !proven) { verdict = 'unverified'; downgraded = true; }
    // A page that does not exist is a fact this program established itself.
    // The claim itself can still be true: a confirmed quote elsewhere replaces the dead source.
    if (deadLinks.length && verdict !== 'false') { verdict = verdict === 'supported' ? 'replaced-source' : 'broken-source'; downgraded = false; }
    return {
      text, start, end: start + text.length, verdict, proposed: claim.verdict, downgraded, deadLinks, retractedLinks, sources,
      note: claim.note ?? '',
      // An unproven correction would be one more unverified AI claim.
      correction: verdict === 'false' ? claim.correction : '',
    };
  }).sort((a, b) => a.start - b.start);

  const links = linksIn(input.answer).map((url) => ({ url, status: pages.get(url)?.status ?? 'not-opened', detail: pages.get(url)?.detail ?? '', ...(pages.get(url)?.retracted && { retracted: true }) }));
  const count = (v) => claims.filter((c) => c.verdict === v).length;
  return {
    question: input.question ?? '', lang: input.lang === 'fr' ? 'fr' : 'en', kind: input.kind === 'document' || file ? 'document' : 'answer',
    file, observations: input.observations ?? [], answer, claims, links,
    totals: { supported: count('supported'), false: count('false'), brokenSource: count('broken-source'), replacedSource: count('replaced-source'), unverified: count('unverified') },
  };
}
