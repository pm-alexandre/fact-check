#!/usr/bin/env node
import { readFile, writeFile } from 'node:fs/promises';
import { spawn } from 'node:child_process';
import path from 'node:path';
import { openAll, openPage, containsQuote, quoteContext, looksOffline, normalize, MIN_QUOTE } from './verify.mjs';
import { inspectFile, pictureOf } from './inspect.mjs';
import { judge, urlsToOpen, validate } from './judge.mjs';
import { renderReport } from './report.mjs';

const HELP = `fact-check - check an answer, an article or a file against real sources

  node fact-check.mjs report <claims.json> [--out report.html] [--open]
      Opens every source, confirms every quote, writes the report.

  node fact-check.mjs quote <url> "<exact quote>"
      Checks one quote on one page.

  node fact-check.mjs read <url> ["word or phrase"]
      Shows the text the program sees on a page, or only the parts around a word.

  node fact-check.mjs inspect <file>
      Reads what an image, video, PDF or Office file says about its origin.
`;

const OFFLINE = 'No page could be reached, so nothing was checked online. Some agents run commands without internet access: ask the user to allow it for this command, then run it again.';

function openInBrowser(file) {
  const [cmd, args] = process.platform === 'win32' ? ['explorer.exe', [file]]
    : process.platform === 'darwin' ? ['open', [file]] : ['xdg-open', [file]];
  const child = spawn(cmd, args, { stdio: 'ignore', detached: true });
  child.on('error', () => console.error(`Could not open a browser. The report is at ${file}`));
  child.unref();
}

async function report(args) {
  let out = 'fact-check-report.html';
  let open = false;
  let source;
  for (let i = 0; i < args.length; i++) {
    if (args[i] === '--out') out = args[++i];
    else if (args[i] === '--open') open = true;
    else source = args[i];
  }
  if (!source || !out) { console.error(HELP); return 2; }

  let input;
  try { input = JSON.parse((await readFile(source, 'utf8')).replace(/^\ufeff/, '')); } catch (err) {
    console.error(`Cannot read ${source}: ${err.message}`);
    return 2;
  }
  const errors = validate(input);
  if (errors.length) { console.error(`Fix these in ${source}:\n- ${errors.join('\n- ')}`); return 2; }

  let inspected = null;
  if (input.file) {
    try { inspected = await inspectFile(input.file); } catch (err) {
      console.error(`Cannot inspect ${input.file}: ${err.message}`);
      return 2;
    }
  }
  let picture = '';
  // A picture that cannot be shown must not stop the check.
  for (const name of [input.preview, input.file]) if (name && !picture) picture = await pictureOf(name).catch(() => '');
  const pages = await openAll(urlsToOpen(input));
  const offline = looksOffline([...pages.values()]);
  const result = judge(input, pages, inspected);
  const file = path.resolve(out);
  await writeFile(file, renderReport({ ...result, picture }));
  console.log(JSON.stringify({
    ...(offline && { warning: OFFLINE }),
    report: file,
    totals: result.totals,
    claims: result.claims.map((c) => ({
      text: c.text, verdict: c.verdict, ...(c.downgraded && { downgradedFrom: c.proposed }),
      ...(c.deadLinks.length && { deadLinks: c.deadLinks }),
      ...(c.retractedLinks.length && { retractedLinks: c.retractedLinks }),
      sources: c.sources.map((s) => ({ url: s.url, confirmed: s.confirmed, ...(s.via && { abstractFrom: s.via.name }), ...(s.doi && { doi: s.doi }), ...(s.reason && { reason: s.reason }), ...(s.around && { around: s.around }) })),
    })),
    links: result.links,
    ...(result.file && { file: result.file }),
  }, null, 2));
  if (open && !offline) openInBrowser(file);
  return 0;
}

async function quote([url, text]) {
  if (!url || !text) { console.error(HELP); return 2; }
  if (normalize(text).length < MIN_QUOTE) { console.error(`The quote must be at least ${MIN_QUOTE} characters.`); return 2; }
  const page = await openPage(url);
  const found = page.status === 'ok' && containsQuote(page.text, text);
  console.log(JSON.stringify({ found, page: page.status, detail: page.detail, ...(page.via && { abstractFrom: page.via.name }), ...(found && { around: quoteContext(page.text, text) }), ...(page.retracted && { retracted: true }), ...(looksOffline([page]) && { warning: OFFLINE }) }));
  return found && !page.retracted ? 0 : 1;
}

const READ_LIMIT = 12_000;

async function read([url, find]) {
  if (!url) { console.error(HELP); return 2; }
  const page = await openPage(url);
  if (page.status !== 'ok') { console.log(JSON.stringify({ page: page.status, detail: page.detail, ...(looksOffline([page]) && { warning: OFFLINE }) })); return 1; }
  console.log(`# ${page.title || url}${page.doi ? `\nDOI: ${page.doi}` : ''}${page.retracted ? '\nRETRACTED: this study cannot be used as proof.' : ''}${page.via ? `\nThe publisher's page cannot be read. This is only the abstract, from ${page.via.name}.` : ''}\n`);
  if (!find) {
    console.log(page.text.slice(0, READ_LIMIT));
    if (page.text.length > READ_LIMIT) console.log(`\n[${page.text.length - READ_LIMIT} more characters. Add a word to see the parts around it.]`);
    return 0;
  }
  const text = page.text.toLowerCase();
  const word = find.toLowerCase();
  let shown = 0;
  for (let at = text.indexOf(word); at !== -1 && shown < 8; at = text.indexOf(word, at + 300)) {
    console.log(`- ${page.text.slice(Math.max(0, at - 300), at + word.length + 300)}\n`);
    shown++;
  }
  if (!shown) console.log('Not on this page.');
  return shown ? 0 : 1;
}

async function inspect([file]) {
  if (!file) { console.error(HELP); return 2; }
  try { console.log(JSON.stringify(await inspectFile(file), null, 2)); return 0; } catch (err) {
    console.error(`Cannot inspect ${file}: ${err.message}`);
    return 2;
  }
}

const [command, ...rest] = process.argv.slice(2);
if (command === 'report') process.exitCode = await report(rest);
else if (command === 'quote') process.exitCode = await quote(rest);
else if (command === 'read') process.exitCode = await read(rest);
else if (command === 'inspect') process.exitCode = await inspect(rest);
else { console.log(HELP); process.exitCode = command && !/^(-h|--help|help)$/.test(command) ? 2 : 0; }
