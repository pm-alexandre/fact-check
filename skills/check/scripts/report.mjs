// Writes the report: one self-contained HTML file, nothing loaded from the web.
import { createHash } from 'node:crypto';

// The only script of the page. Its hash is in the page's security policy, so no other script can run.
const COPY_SCRIPT = `
for (const button of document.querySelectorAll('.copy')) {
  const label = button.textContent;
  button.hidden = false;
  button.addEventListener('click', async () => {
    const text = button.dataset.copy;
    let done = false;
    try { await navigator.clipboard.writeText(text); done = true; } catch {
      const box = document.createElement('textarea');
      box.value = text;
      document.body.append(box);
      box.select();
      done = document.execCommand('copy');
      box.remove();
      button.focus();
    }
    if (!done) return;
    button.textContent = button.dataset.done;
    setTimeout(() => { button.textContent = label; }, 1800);
  });
}
`;
const COPY_HASH = createHash('sha256').update(COPY_SCRIPT).digest('base64');

const STRINGS = {
  en: {
    title: '· Fact Check',
    problems: (n) => (n === 1 ? '1 problem in this answer.' : `${n} problems in this answer.`),
    problemsDoc: (n) => (n === 1 ? '1 problem in this document.' : `${n} problems in this document.`),
    clueCount: (n) => (n === 1 ? '1 thing to look at.' : `${n} things to look at.`), noClue: 'No clue found. That does not make it genuine.',
    text: 'The text', clues: 'Clues in the file', observed: 'What the AI noticed', observedNote: 'An opinion, not a measurement.',
    cluesNote: 'Clues are not proof. The information inside a file can be removed, copied or forged, and a file without a clue can still be fake.',
    clue: {
      'software-label': 'The file is labelled as made by software, with no mention of AI', 'credentials-missing': 'It refers to Content Credentials that are no longer in the file', taken: 'Date taken, as stated by the file',
      'ai-label': 'The file is labelled as made by AI', 'ai-edit-label': 'The file is labelled as edited with AI', 'ai-settings': 'It contains AI generation settings',
      'ai-tool': 'It names an AI tool', editor: 'It went through editing software', changed: 'It was changed after it was created', 'other-author': 'The last person to save it is not the author',
      resaved: 'The PDF was saved more than once (number of saves)', signature: 'It contains a digital signature (not checked here)', credentials: 'It contains Content Credentials (signature not checked here)',
      camera: 'It names a camera', software: 'Software used', 'no-metadata': 'It says nothing about its origin. This is common: messaging apps and websites remove it.', unsupported: 'This type of file cannot be read.',
    },
    allGood: 'Every claim checked has a source.',
    unproven: (n) => (n === 1 ? '1 claim has no proof.' : `${n} claims have no proof.`),
    question: 'Question', answer: 'The answer', proof: 'The proof',
    supported: 'Proven', false: 'Wrong', 'broken-source': 'Source does not exist', 'replaced-source': 'True, but its source does not exist',
    tallyUnproven: 'without proof', tallyReplaced: 'true with a dead source', noOther: 'No other source was confirmed either.', realSource: 'A real source:',
    unverified: 'No proof found',
    instead: 'Instead', open: 'See it on the page', copy: 'Copy', copied: 'Copied ✓', confirmed: 'Quote found on the page', confirmedVia: (name) => `Quote found in the summary of the study, as kept by ${name}`, around: 'In grey, the text around it.',
    deadLink: 'This address leads nowhere:', retractedLink: 'The study cited here was retracted, so it proves nothing:',
    reasons: {
      'quote-not-found': 'The quote is not on this page.', 'quote-too-short': 'The quote is too short to prove anything.',
      missing: 'This page does not exist.', blocked: 'This site refuses automatic checks.',
      unreadable: 'This page has no readable text.', refused: 'This address was not opened, for safety.', error: 'This page did not load.',
      retracted: 'This study was retracted: it proves nothing.',
    },
    footer: 'Green and red need a quote that a program found word for word on the source page. A real quote can still be read wrongly: open the page when it matters. Text without colour was not checked.',
  },
  fr: {
    title: '· Fact Check',
    problems: (n) => (n === 1 ? '1 problème dans cette réponse.' : `${n} problèmes dans cette réponse.`),
    problemsDoc: (n) => (n === 1 ? '1 problème dans ce document.' : `${n} problèmes dans ce document.`),
    clueCount: (n) => (n === 1 ? '1 point à regarder.' : `${n} points à regarder.`), noClue: 'Aucun indice trouvé. Ça ne prouve pas que c’est authentique.',
    text: 'Le texte', clues: 'Indices dans le fichier', observed: 'Ce que l’IA a remarqué', observedNote: 'Un avis, pas une mesure.',
    cluesNote: 'Un indice n’est pas une preuve. Les informations d’un fichier peuvent être effacées, copiées ou falsifiées, et un fichier sans indice peut quand même être faux.',
    clue: {
      'software-label': 'Le fichier est étiqueté comme fabriqué par un logiciel, sans mention d’IA', 'credentials-missing': 'Il renvoie à des Content Credentials qui n’y sont plus', taken: 'Date de prise de vue indiquée',
      'ai-label': 'Le fichier est étiqueté comme créé par une IA', 'ai-edit-label': 'Le fichier est étiqueté comme modifié avec une IA', 'ai-settings': 'Il contient des réglages de génération par IA',
      'ai-tool': 'Il cite un outil d’IA', editor: 'Il est passé par un logiciel de retouche ou d’édition', changed: 'Il a été modifié après sa création', 'other-author': 'La dernière personne à l’avoir enregistré n’est pas l’auteur',
      resaved: 'Le PDF a été enregistré plusieurs fois (nombre d’enregistrements)', signature: 'Il contient une signature numérique (non vérifiée ici)', credentials: 'Il contient des Content Credentials (signature non vérifiée ici)',
      camera: 'Il cite un appareil photo', software: 'Logiciel utilisé', 'no-metadata': 'Il ne dit rien sur son origine. C’est courant : les messageries et les sites effacent ces informations.', unsupported: 'Ce type de fichier ne peut pas être lu.',
    },
    allGood: 'Chaque affirmation vérifiée a une source.',
    unproven: (n) => (n === 1 ? '1 affirmation est sans preuve.' : `${n} affirmations sont sans preuve.`),
    question: 'Question', answer: 'La réponse', proof: 'Les preuves',
    supported: 'Prouvé', false: 'Faux', 'broken-source': 'Source inexistante', 'replaced-source': 'Vrai, mais sa source n’existe pas',
    tallyUnproven: 'sans preuve', tallyReplaced: 'vrai mais source inexistante', noOther: 'Aucune autre source n’a pu être confirmée non plus.', realSource: 'Une vraie source :',
    unverified: 'Aucune preuve trouvée',
    instead: 'En réalité', open: 'Voir sur la page', copy: 'Copier', copied: 'Copié ✓', confirmed: 'Citation trouvée sur la page', confirmedVia: (name) => `Citation trouvée dans le résumé de l’étude, conservé par ${name}`, around: 'En gris, le texte autour.',
    deadLink: 'Cette adresse ne mène nulle part :', retractedLink: 'L’étude citée ici a été rétractée, elle ne prouve donc rien :',
    reasons: {
      'quote-not-found': 'La citation n’est pas sur cette page.', 'quote-too-short': 'La citation est trop courte pour prouver quoi que ce soit.',
      missing: 'Cette page n’existe pas.', blocked: 'Ce site refuse les vérifications automatiques.',
      unreadable: 'Cette page n’a pas de texte lisible.', refused: 'Cette adresse n’a pas été ouverte, par sécurité.', error: 'Cette page n’a pas pu être chargée.',
      retracted: 'Cette étude a été rétractée : elle ne prouve rien.',
    },
    footer: 'Le vert et le rouge exigent une citation qu’un programme a retrouvée mot pour mot sur la page source. Une vraie citation peut quand même être mal interprétée : ouvre la page quand c’est important. Le texte sans couleur n’a pas été vérifié.',
  },
};

const KIND = { supported: 'ok', false: 'bad', 'broken-source': 'bad', 'replaced-source': 'ok', unverified: 'maybe' };
const MARK = { ok: '✓', bad: '✕', maybe: '?' };

export function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
}

function safeHref(url) {
  try { return /^https?:$/.test(new URL(url).protocol) ? new URL(url).href : ''; } catch { return ''; }
}

/** Link that makes the browser scroll to the quote and highlight it. */
export function quoteLink(url, quote) {
  const href = safeHref(url);
  if (!href) return '';
  const enc = (s) => encodeURIComponent(s).replace(/-/g, '%2D');
  const words = quote.trim().split(/\s+/);
  const target = words.length > 12 ? `${enc(words.slice(0, 5).join(' '))},${enc(words.slice(-5).join(' '))}` : enc(words.join(' '));
  return `${href.split('#')[0]}#:~:text=${target}`;
}

function hostOf(url) {
  try { return new URL(url).hostname.replace(/^www\./, ''); } catch { return url; }
}

/** Escapes a claim and strikes out the addresses that lead nowhere. */
function claimText(c) {
  let html = escapeHtml(c.text);
  // Longest first, in one pass, so an address that starts another one is not marked twice.
  const dead = c.deadLinks.map(escapeHtml).sort((a, b) => b.length - a.length);
  if (dead.length) {
    const any = dead.map((u) => u.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|');
    html = html.replace(new RegExp(any, 'g'), '<del>$&</del>');
  }
  return html;
}

function answerHtml(result, t) {
  let html = '';
  let at = 0;
  result.claims.forEach((c, i) => {
    const kind = KIND[c.verdict];
    html += escapeHtml(result.answer.slice(at, c.start));
    html += `<a class="claim ${kind}" id="a${i + 1}" href="#r${i + 1}" title="${escapeHtml(t[c.verdict])}">${claimText(c)}<sup>${MARK[kind]}${i + 1}</sup></a>`;
    at = c.end;
  });
  return html + escapeHtml(result.answer.slice(at));
}

function doiHtml(doi, t) {
  if (!doi) return '';
  const href = `https://doi.org/${doi.split('/').map(encodeURIComponent).join('/')}`;
  return `<p class="doi">DOI <a href="${escapeHtml(href)}" target="_blank" rel="noopener noreferrer">${escapeHtml(doi)}</a> <button type="button" class="copy" data-copy="${escapeHtml(doi)}" data-done="${t.copied}" aria-live="polite" hidden>${t.copy}</button></p>`;
}

const around = (text) => (text?.trim() ? `<span>${escapeHtml(text)}</span>` : '');

function sourceHtml(s, t) {
  const name = escapeHtml(s.title || hostOf(s.url));
  if (!s.confirmed) {
    return `<div class="source off"><p>${name}<br><small>${escapeHtml(hostOf(s.url))} · ${escapeHtml(t.reasons[s.reason] ?? s.reason)}</small></p>${doiHtml(s.doi, t)}</div>`;
  }
  return `<div class="source"><blockquote>${around(s.around?.before)}<b>${escapeHtml(s.quote)}</b>${around(s.around?.after)}</blockquote>
<p>${name}<br><small>${escapeHtml(hostOf(s.via?.url ?? s.url))} · ${s.via ? t.confirmedVia(escapeHtml(s.via.name)) : t.confirmed}${s.around?.before.trim() || s.around?.after.trim() ? `. ${t.around}` : ''}</small></p>
${doiHtml(s.doi, t)}
<a class="go" href="${escapeHtml(quoteLink(s.via?.url ?? s.url, s.quote))}" target="_blank" rel="noopener noreferrer">${t.open} ↗</a></div>`;
}

function claimHtml(c, i, t) {
  const kind = KIND[c.verdict];
  const dead = c.deadLinks.map((u) => `<p>${t.deadLink} <code>${escapeHtml(u)}</code></p>`).join('')
    + c.retractedLinks.map((u) => `<p><b>${t.retractedLink}</b> <code>${escapeHtml(u)}</code></p>`).join('');
  // Confirmed quotes first; failed attempts only matter when nothing was confirmed.
  const confirmed = c.sources.filter((s) => s.confirmed);
  const shown = confirmed.length ? confirmed : c.sources;
  return `<li class="${kind}" id="r${i + 1}">
<h3><span class="mark" aria-hidden="true">${MARK[kind]}</span>${t[c.verdict]}<a class="back" href="#a${i + 1}">${i + 1}</a></h3>
<p class="said">${claimText(c)}</p>
${c.correction ? `<p class="fix"><b>${t.instead}</b> ${escapeHtml(c.correction)}</p>` : ''}${dead}
${c.verdict === 'broken-source' ? `<p>${t.noOther}</p>` : ''}${c.verdict === 'replaced-source' ? `<p><b>${t.realSource}</b></p>` : ''}
${c.note && !c.downgraded ? `<p>${escapeHtml(c.note)}</p>` : ''}
${shown.map((s) => sourceHtml(s, t)).join('\n')}
</li>`;
}

function fileHtml(result, t) {
  const picture = /^data:image\/[a-z]+;base64,[A-Za-z0-9+/=]+$/.test(result.picture ?? '') ? result.picture : '';
  if (!result.file && !result.observations.length && !picture) return '';
  const clues = (result.file?.clues ?? []).map((c) => `<li class="${c.warning ? 'maybe' : 'info'}"><span class="mark" aria-hidden="true">${c.warning ? '!' : 'i'}</span><span>${escapeHtml(t.clue[c.code] ?? c.code)}${c.detail ? `<br><small>${escapeHtml(c.detail)}</small>` : ''}</span></li>`).join('\n');
  return `<section class="file${picture ? ' pictured' : ''}">
${picture ? `<img src="${picture}" alt="${escapeHtml(result.file?.name ?? '')}">\n<div>` : ''}
${result.file ? `<h2>${t.clues} · ${escapeHtml(result.file.name)}</h2>\n<ul>${clues}</ul>` : ''}
${result.observations.length ? `<h2>${t.observed}</h2><ul class="seen">${result.observations.map((o) => `<li>${escapeHtml(o)}</li>`).join('')}</ul><p><small>${t.observedNote}</small></p>` : ''}
<p><small>${t.cluesNote}</small></p>
${picture ? '</div>\n' : ''}</section>`;
}

export function renderReport(result) {
  const t = STRINGS[result.lang];
  const { supported, brokenSource, replacedSource, unverified } = result.totals;
  const problems = result.totals.false + brokenSource + replacedSource;
  const isDoc = result.kind === 'document';
  const warnings = (result.file?.clues ?? []).filter((c) => c.warning).length + result.observations.length;
  const headline = problems ? (isDoc ? t.problemsDoc : t.problems)(problems)
    : warnings ? t.clueCount(warnings)
      : unverified ? t.unproven(unverified) : result.claims.length ? t.allGood : t.noClue;
  return `<!DOCTYPE html>
<html lang="${result.lang}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="referrer" content="no-referrer">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; img-src data:; script-src 'sha256-${COPY_HASH}'">
<title>${escapeHtml(headline)} ${t.title}</title>
<style>
:root{color-scheme:light dark;--desk:#dfe5e3;--paper:#fcfdfc;--ink:#17211e;--soft:#56625e;--line:#b9c4c0;
--ok:#0b6b3f;--ok-bg:#bdeccd;--bad:#b01b2e;--bad-bg:#ffc9cb;--maybe:#765300;--maybe-bg:#ffe79a}
@media(prefers-color-scheme:dark){:root{--desk:#101614;--paper:#1a2220;--ink:#e8efec;--soft:#9daba6;--line:#3c4945;
--ok:#74dda0;--ok-bg:#164a30;--bad:#ff9ba2;--bad-bg:#64202a;--maybe:#f4cf66;--maybe-bg:#514010}}
*{box-sizing:border-box}
html{scroll-behavior:smooth}
@media(prefers-reduced-motion:reduce){html{scroll-behavior:auto}}
body{margin:0;background:var(--desk);color:var(--ink);font:17px/1.65 system-ui,"Segoe UI",sans-serif;overflow-wrap:anywhere}
main{max-width:1180px;margin:auto;padding:44px 24px 64px}
h1{font-size:clamp(2.1rem,5vw,3.5rem);line-height:1.05;letter-spacing:-.03em;margin:0 0 18px;text-wrap:balance}
h2{font-size:1rem;margin:0 0 14px;color:var(--soft);font-weight:600}
h3,p,blockquote{margin:0}
.tally{display:flex;flex-wrap:wrap;gap:8px;margin:0 0 36px;padding:0;list-style:none}
.tally li{padding:3px 12px;font-weight:600;border-radius:4px}
.ok{--c:var(--ok);--b:var(--ok-bg)}.bad{--c:var(--bad);--b:var(--bad-bg)}.maybe{--c:var(--maybe);--b:var(--maybe-bg)}
.tally li,.mark{color:var(--c);background:var(--b)}
.cols{display:grid;grid-template-columns:minmax(0,1.15fr) minmax(0,1fr);gap:40px;align-items:start}
.question{margin-bottom:24px;color:var(--soft)}
.answer{white-space:pre-wrap;font-size:1.12rem;line-height:1.85}
.claim{color:inherit;text-decoration:none;background:var(--b);padding:2px 3px;border-radius:3px;box-decoration-break:clone;-webkit-box-decoration-break:clone}
.claim:hover,.claim:target{outline:2px solid var(--c)}
.claim sup{color:var(--c);font-weight:700;font-size:.68em;margin-left:3px;line-height:0}
h1+.file{margin-top:32px}
.info{--c:var(--soft);--b:var(--desk)}
.file{background:var(--paper);padding:26px;margin-bottom:40px}.file ul{list-style:none;margin:0 0 18px;padding:0;display:grid;gap:12px}
.file .seen{list-style:disc;padding-left:22px}.file ul:not(.seen) li{display:grid;grid-template-columns:24px minmax(0,1fr);gap:11px}
.pictured{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1.15fr);gap:30px;align-items:start}.pictured img{display:block;max-width:100%;max-height:560px;margin:auto;border-radius:4px}
.claim del,.said del{color:var(--bad);text-decoration-thickness:2px}
.paper{background:var(--paper);padding:30px 26px 40px;--z:10px;
-webkit-mask:conic-gradient(from -45deg at bottom,#0000,#000 1deg 89deg,#0000 90deg) bottom/calc(var(--z)*2) var(--z) repeat-x,linear-gradient(#000 0 0) top/100% calc(100% - var(--z)) no-repeat;
mask:conic-gradient(from -45deg at bottom,#0000,#000 1deg 89deg,#0000 90deg) bottom/calc(var(--z)*2) var(--z) repeat-x,linear-gradient(#000 0 0) top/100% calc(100% - var(--z)) no-repeat}
.paper ol{list-style:none;margin:0;padding:0}
.paper>ol>li{padding:20px 0;border-top:2px dashed var(--line);display:grid;gap:9px;font-size:.95rem;line-height:1.5}
.paper>ol>li:target{background:color-mix(in srgb,var(--b) 35%,transparent);box-shadow:0 0 0 10px color-mix(in srgb,var(--b) 35%,transparent)}
h3{display:flex;align-items:center;gap:9px;font-size:1rem;color:var(--c)}
.mark{width:24px;height:24px;display:grid;place-items:center;border-radius:50%;font-size:.85rem}
.back{margin-left:auto;color:var(--soft);text-decoration:none;font:600 .9rem ui-monospace,Consolas,monospace;padding:2px 8px}
.said{color:var(--soft)}
.fix{font-size:1.02rem}
.source{display:grid;gap:6px;margin-top:4px}
blockquote{font:.88rem/1.55 ui-monospace,Consolas,monospace;background:var(--desk);padding:10px 12px;border-radius:4px}
blockquote b{font-weight:700}blockquote span{color:var(--soft)}
small{color:var(--soft);font-size:.82rem}
code{font-size:.85em}
.doi{font-size:.88rem;color:var(--soft)}.doi a{color:var(--ink);font-family:ui-monospace,Consolas,monospace}
.copy{font:600 .84rem system-ui,"Segoe UI",sans-serif;color:var(--ink);background:var(--desk);border:1px solid var(--line);border-radius:4px;padding:5px 12px;margin-left:6px;cursor:pointer}.copy:hover{border-color:var(--ink)}
.go{color:var(--ink);font-weight:600;justify-self:start;text-underline-offset:3px}
a:focus-visible,button:focus-visible{outline:3px solid var(--ink);outline-offset:2px}
footer{margin-top:44px;color:var(--soft);font-size:.88rem;max-width:70ch}
@media(max-width:820px){main{padding:28px 16px 48px}.cols,.pictured{grid-template-columns:minmax(0,1fr)}.paper{padding:24px 18px 34px}}
</style>
</head>
<body>
<main>
<h1>${escapeHtml(headline)}</h1>
${result.claims.length ? `<ul class="tally">
${result.totals.false ? `<li class="bad">✕ ${result.totals.false} ${t.false.toLowerCase()}</li>` : ''}
${brokenSource ? `<li class="bad">✕ ${brokenSource} ${t['broken-source'].toLowerCase()}</li>` : ''}
<li class="maybe">? ${unverified} ${t.tallyUnproven}</li>
${replacedSource ? `<li class="ok">✓ ${replacedSource} ${t.tallyReplaced}</li>` : ''}
<li class="ok">✓ ${supported} ${t.supported.toLowerCase()}</li>
</ul>` : ''}
${fileHtml(result, t)}
${result.claims.length ? `<div class="cols">
<section>
${result.question ? `<h2>${t.question}</h2><p class="question">${escapeHtml(result.question)}</p>` : ''}
<h2>${isDoc ? t.text : t.answer}</h2>
<div class="answer">${answerHtml(result, t)}</div>
</section>
<section class="paper">
<h2>${t.proof}</h2>
<ol>
${result.claims.map((c, i) => claimHtml(c, i, t)).join('\n')}
</ol>
</section>
</div>
<footer>${t.footer}</footer>` : ''}
</main>
<script>${COPY_SCRIPT}</script>
</body>
</html>
`;
}
