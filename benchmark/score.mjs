// Scores Fact Check on claims whose answer is known.
//   node benchmark/score.mjs --prepare <folder>          writes the claims, without the answers
//   node benchmark/score.mjs --check-key                 confirms every quote of the answer key
//   node benchmark/score.mjs <output.json> [more.json]   compares what `report` printed with the key
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { openAll } from '../skills/check/scripts/verify.mjs';
import { judge, urlsToOpen, validate } from '../skills/check/scripts/judge.mjs';

const GREEN = ['supported', 'replaced-source'];
const OPEN = ['unverified', 'broken-source'];
const SEVERITY = ['correct', 'wrong-label', 'missed', 'not-checked', 'serious'];

/**
 * serious: a true claim called false, or a false or unprovable one called proven or false.
 * missed: the answer exists but was not found. wrong-label: right about the fact, wrong about the source.
 */
export function grade(expected, got) {
  if (got === expected) return 'correct';
  if (!got) return 'not-checked';
  if (GREEN.includes(expected) && GREEN.includes(got)) return 'wrong-label';
  if (OPEN.includes(expected) && OPEN.includes(got)) return 'wrong-label';
  return OPEN.includes(got) ? 'missed' : 'serious';
}

const simple = (s) => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

export function score(key, claims) {
  return key.map((item) => {
    const want = simple(item.text);
    // The AI may cut a claim in two, or drop the reference: keep the worst grade.
    const matches = claims.filter((c) => { const t = simple(c.text); return t && (want.includes(t) || t.includes(want)); });
    const worst = matches.map((c) => ({ got: c.verdict, grade: grade(item.expected, c.verdict) }))
      .sort((a, b) => SEVERITY.indexOf(b.grade) - SEVERITY.indexOf(a.grade))[0];
    return { ...item, ...(worst ?? { got: undefined, grade: grade(item.expected) }) };
  });
}

function print(rows) {
  for (const r of rows) console.log(`${r.grade === 'correct' ? 'ok ' : '-> '} ${String(r.id).padStart(2)} ${r.grade.padEnd(12)} expected ${r.expected.padEnd(16)} got ${(r.got ?? '-').padEnd(16)} ${r.text}`);
  console.log(`\n${SEVERITY.map((g) => `${g}: ${rows.filter((r) => r.grade === g).length}`).join(' | ')} | total: ${rows.length}`);
}

async function main(args) {
  const key = JSON.parse(await readFile(new URL('key.json', import.meta.url), 'utf8'));
  if (args[0] === '--prepare' && args[1]) {
    await mkdir(args[1], { recursive: true });
    for (const set of new Set(key.map((k) => k.set))) {
      const file = path.join(args[1], `claims-${set}.txt`);
      await writeFile(file, key.filter((k) => k.set === set).map((k) => `${k.text}\n`).join(''));
      console.log(file);
    }
  } else if (args[0] === '--check-key') {
    const input = { answer: key.map((k) => k.text).join('\n'), claims: key.map((k) => ({ ...k, verdict: OPEN.includes(k.expected) ? 'unverified' : GREEN.includes(k.expected) ? 'supported' : 'false' })) };
    const errors = validate(input);
    if (errors.length) throw new Error(errors.join('\n'));
    const rows = score(key, judge(input, await openAll(urlsToOpen(input))).claims);
    print(rows);
    process.exitCode = rows.every((r) => r.grade === 'correct') ? 0 : 1;
  } else if (args.length && !args[0].startsWith('--')) {
    const outputs = await Promise.all(args.map(async (f) => JSON.parse((await readFile(f, 'utf8')).replace(/^\ufeff/, ''))));
    print(score(key, outputs.flatMap((o) => o.claims)));
  } else {
    console.error('Usage: score.mjs --prepare <folder> | --check-key | <output.json> [more.json]');
    process.exitCode = 2;
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await main(process.argv.slice(2));
