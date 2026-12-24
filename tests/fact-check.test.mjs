import { fileURLToPath } from 'node:url';
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import os from 'node:os';
import { grade, score } from '../benchmark/score.mjs';
import path from 'node:path';
import { completeStudy, containsQuote, quoteContext, findDoi, htmlToText, isPublicAddress, looksOffline, ncbiRecord, openAll, openPage, readEuropePmc, readOpenAlex, readPmc, readPubmed } from '../skills/check/scripts/verify.mjs';
import { judge, linksIn, urlsToOpen, validate } from '../skills/check/scripts/judge.mjs';
import { inspectFile, pictureOf } from '../skills/check/scripts/inspect.mjs';
import { quoteLink, renderReport } from '../skills/check/scripts/report.mjs';

const ok = (text) => ({ status: 'ok', detail: 'HTTP 200', text, title: 'Page' });
const gone = { status: 'missing', detail: 'HTTP 404', text: '' };

test('a quote matches despite typography, never despite wording', () => {
  const page = 'He said: “It’s  a well-known fact” – and left.';
  assert.ok(containsQuote(page, 'it\'s a well-known fact" - and left'));
  assert.ok(!containsQuote(page, "It's a little-known fact"));
});

test('a quote cannot cut through a word or a number', () => {
  assert.ok(!containsQuote('In total 21 million people died there.', '1 million people died'));
  assert.ok(!containsQuote('It grew by 3.14 percent that year.', '14 percent that year'));
  assert.ok(!containsQuote('The final price rose to 12.5 dollars', 'The final price rose to 12'));
  assert.ok(!containsQuote('The final price rose to 1,200 dollars', 'The final price rose to 1'));
  assert.ok(containsQuote('The final price rose to 12.', 'The final price rose to 12'));
});

test('a very short quote proves nothing', () => {
  assert.ok(!containsQuote('the year was 1903 indeed', '1903'));
});

test('quotes work in languages written without spaces', () => {
  assert.ok(containsQuote('東京は日本の首都であり、世界最大の都市圏を形成している。', '日本の首都であり、世界最大の都市圏'));
});

test('html becomes the text a reader sees', () => {
  const html = '<head><title>x</title></head><script>var a="hidden"</script><p>Marie <b>Cu</b>rie<sup class="reference">[1]</sup> won&nbsp;it.</p><p>Next &eacute;&#33;</p>';
  assert.equal(htmlToText(html), 'Marie Curie won it. Next é!');
});

test('private addresses are never opened', async () => {
  for (const ip of ['127.0.0.1', '10.1.2.3', '192.168.1.1', '172.20.0.1', '169.254.169.254', '100.64.0.1', '0.0.0.0', '::1', 'fe80::1', 'fd00::1', '::ffff:127.0.0.1', '2002:7f00:1::', '2001:0:1::']) {
    assert.ok(!isPublicAddress(ip), ip);
  }
  for (const ip of ['8.8.8.8', '2606:4700::1111', '2001:4860:4860::8888']) assert.ok(isPublicAddress(ip), ip);
  for (const url of ['http://127.0.0.1/', 'http://2130706433/', 'http://[::1]/', 'http://localhost:1/', 'file:///etc/passwd', 'nonsense']) {
    assert.equal((await openPage(url)).status, 'refused', url);
  }
});

test('being offline does not make sources look fake', async () => {
  const offline = async () => ({ status: 'missing', detail: 'site not found', text: '' });
  assert.equal((await openAll(['https://a.test'], offline)).get('https://a.test').status, 'error');
  const mixed = async (u) => (u.includes('good') ? ok('hi') : offline());
  assert.equal((await openAll(['https://good.test', 'https://bad.test'], mixed)).get('https://bad.test').status, 'missing');
});

test('links are read cleanly out of prose and markdown', () => {
  assert.deepEqual(linksIn('See [a](https://x.org/a), (https://en.wikipedia.org/wiki/Mercury_(planet)). And **https://x.org/b**.'),
    ['https://x.org/a', 'https://en.wikipedia.org/wiki/Mercury_(planet)', 'https://x.org/b']);
});

const input = {
  answer: '**Paris** has 9 bridges. Rome is old. Oslo is big. See https://fake.org/study',
  claims: [
    { text: '**Paris** has 9 bridges', verdict: 'false', correction: 'It has 37.', sources: [{ url: 'https://p.org', quote: 'Paris counts 37 bridges in all' }] },
    { text: 'Rome is old', verdict: 'supported', sources: [{ url: 'https://p.org', quote: 'Rome was founded long ago' }] },
    { text: 'Oslo is big', verdict: 'false', correction: 'UNPROVEN-FIX', sources: [{ url: 'https://404.org', quote: 'Oslo is a small city' }] },
    { text: 'See https://fake.org/study', verdict: 'unverified' },
  ],
};
const pages = new Map([['https://p.org', ok('Paris counts 37 bridges in all.')], ['https://404.org', gone], ['https://fake.org/study', gone]]);

test('no confirmed quote, no colour', () => {
  assert.deepEqual(validate(input), []);
  assert.deepEqual(urlsToOpen(input), ['https://fake.org/study', 'https://p.org', 'https://p.org', 'https://404.org']);
  const result = judge(input, pages);
  assert.deepEqual(result.claims.map((c) => c.verdict), ['false', 'unverified', 'unverified', 'broken-source']);
  assert.deepEqual(result.totals, { supported: 0, false: 1, brokenSource: 1, replacedSource: 0, unverified: 2 });
  assert.equal(result.claims[1].sources[0].reason, 'quote-not-found');
  assert.ok(!renderReport(result).includes('UNPROVEN-FIX'));
});

test('a dead source is replaced when another one proves the claim', () => {
  const claim = { text: 'Paris has 37 bridges (https://fake.org/study)', verdict: 'supported', sources: [{ url: 'https://p.org', quote: 'Paris counts 37 bridges in all' }] };
  const run = (c) => judge({ answer: claim.text, claims: [c] }, pages);
  const replaced = run(claim);
  assert.equal(replaced.claims[0].verdict, 'replaced-source');
  assert.equal(replaced.totals.supported, 0);
  const html = renderReport(replaced);
  assert.match(html, /1 problem in this answer/);
  assert.ok(html.includes('<del>https://fake.org/study</del>'));
  assert.ok(html.includes('A real source:'));
  // The replacement needs a confirmed quote like everything else.
  assert.equal(run({ ...claim, sources: [{ url: 'https://p.org', quote: 'Paris has thirty-seven bridges' }] }).claims[0].verdict, 'broken-source');
  assert.equal(run({ ...claim, verdict: 'false', correction: 'x' }).claims[0].verdict, 'false');
});

test('data hidden in an attribute is not text of the page', () => {
  assert.equal(htmlToText(`<p>Seen <span data-x='{"a":"<b>hidden words</b>"}'>here</span><img alt="1 > 0 hidden"> too</p>`), 'Seen here too');
  assert.equal(htmlToText('<p title=it\'s>One</p><p class = "x">two</p><br/>3 < 4'), 'One two 3 < 4');
  const start = Date.now();
  htmlToText('<a ' + 'x="y" '.repeat(20000));
  assert.ok(Date.now() - start < 1000);
});

test('PubMed and PMC studies are read without the words of the studies they cite', () => {
  assert.deepEqual(ncbiRecord('https://pubmed.ncbi.nlm.nih.gov/9500320/'), { db: 'pubmed', id: '9500320' });
  assert.deepEqual(ncbiRecord('https://www.ncbi.nlm.nih.gov/pmc/articles/PMC4492928/#s1'), { db: 'pmc', id: '4492928' });
  assert.equal(ncbiRecord('https://evil.org/?u=https://pubmed.ncbi.nlm.nih.gov/1/'), null);
  assert.equal(ncbiRecord('https://pubmed.ncbi.nlm.nih.gov/?term=flu'), null);
  const xml = (type) => `<PubmedArticle><ArticleTitle>Tea and <i>sleep</i></ArticleTitle><ELocationID EIdType="doi" ValidYN="Y">10.1000/tea</ELocationID><Abstract><AbstractText Label="RESULTS">Sleep was 5&lt;6 h.</AbstractText></Abstract><PublicationType UI="D1">${type}</PublicationType><ReferenceList><Reference><Citation>Coffee cures all</Citation><ArticleId IdType="doi">10.1/other</ArticleId></Reference></ReferenceList></PubmedArticle>`;
  assert.deepEqual(readPubmed(xml('Journal Article')), { status: 'ok', title: 'Tea and sleep', text: 'Tea and sleep RESULTS: Sleep was 5<6 h.', doi: '10.1000/tea', retracted: false });
  assert.equal(readPubmed(xml('Retracted Publication')).retracted, true);
  assert.equal(readPubmed('<PubmedArticleSet></PubmedArticleSet>').status, 'missing');
  const pmc = readPmc('<article><front><article-id pub-id-type="pmid">12</article-id><article-id pub-id-type="doi">10.1000/x</article-id><article-title>Naps</article-title><abstract><p>Short.</p></abstract></front><body><p>As shown [<xref rid="b1">1</xref>].</p></body><back><ref-list>Coffee cures all</ref-list></back></article>');
  assert.deepEqual(pmc, { status: 'ok', title: 'Naps', text: 'Naps Short. As shown [1].', doi: '10.1000/x', pmid: '12' });
  assert.equal(readPmc('<error id="9">not available</error>').status, 'error');
});

test('a retracted study proves nothing', () => {
  const { claims } = judge({ answer: 'Tea cures flu', claims: [{ text: 'Tea cures flu', verdict: 'supported', sources: [{ url: 'https://p.org', quote: 'tea was shown to cure flu' }] }] },
    new Map([['https://p.org', { ...ok('In this trial tea was shown to cure flu.'), retracted: true }]]));
  assert.equal(claims[0].verdict, 'unverified');
  assert.equal(claims[0].sources[0].reason, 'retracted');
  const cited = judge({ answer: 'Tea cures flu (https://p.org).', claims: [{ text: 'Tea cures flu (https://p.org)', verdict: 'unverified' }] },
    new Map([['https://p.org', { ...ok('Tea cures flu.'), retracted: true }]]));
  assert.deepEqual(cited.claims[0].retractedLinks, ['https://p.org']);
  assert.ok(renderReport(cited).includes('was retracted, so it proves nothing'));
});

test('the DOI of a source is read from its metadata or address, never from its text', () => {
  assert.equal(findDoi('<meta name="citation_doi" content="doi:10.1038/171737a0">'), '10.1038/171737a0');
  assert.equal(findDoi("<meta content='https://doi.org/10.3390/en17184753' name='dc.identifier'/>"), '10.3390/en17184753');
  assert.equal(findDoi('<meta name="dc.identifier" content="ISBN 123"><p>See doi:10.1038/171737a0</p>', 'https://a.org/10.1038/171737a0'), '');
  assert.equal(findDoi('', 'https://doi.org/10.1016/S0140-6736(97)11096-0?x=1'), '10.1016/S0140-6736(97)11096-0');
  assert.equal(findDoi('', 'https://arxiv.org/abs/1706.03762v7'), '10.48550/arXiv.1706.03762');
  assert.equal(findDoi('', 'https://link.springer.com/book/10.1007/978-0-387-84858-7'), '10.1007/978-0-387-84858-7');
  assert.equal(findDoi('', 'https://www.science.org/doi/full/10.1126/science.1058040?x=1'), '10.1126/science.1058040');
});

test('the report shows the DOI only when there is one', () => {
  const run = (doi) => renderReport(judge({ answer: 'Rome is old', claims: [{ text: 'Rome is old', verdict: 'supported', sources: [{ url: 'https://p.org', quote: 'Rome was founded long ago' }] }] },
    new Map([['https://p.org', { ...ok('Rome was founded long ago'), doi }]])));
  assert.ok(run('10.1000/a<b').includes('href="https://doi.org/10.1000/a%3Cb"'));
  assert.ok(!run('10.1000/a<b').includes('a<b'));
  assert.ok(!run('').includes('class="doi"'));
  assert.ok(run('10.1000/a<b').includes('data-copy="10.1000/a&lt;b"'));
  // The security policy must allow exactly the script that is in the page.
  const html = run('10.1000/x');
  const script = /<script>([^]*?)<\/script>/.exec(html)[1];
  assert.ok(html.includes(`script-src 'sha256-${createHash('sha256').update(script).digest('base64')}'`));
});

test('bad input is explained', () => {
  const errors = validate({ answer: 'Hello there', claims: [
    { text: 'Goodbye', verdict: 'maybe' }, { text: 'Hello', verdict: 'false' }, { text: 'Hello there', verdict: 'unverified' }, null,
  ] });
  assert.equal(errors.length, 5);
  assert.equal(validate(null).length, 1);
  assert.equal(validate({}).length, 2);
});

test('repeated claims are placed one after the other', () => {
  const twice = { answer: 'It is hot. It is hot.', claims: [{ text: 'It is hot', verdict: 'unverified' }, { text: 'It is hot', verdict: 'unverified' }] };
  assert.deepEqual(validate(twice), []);
  assert.deepEqual(judge(twice, new Map()).claims.map((c) => c.start), [0, 11]);
});

test('the report cannot be hijacked by page or answer text', () => {
  const evil = '<img src=x onerror=alert(1)>';
  const html = renderReport(judge({
    question: evil, answer: `A ${evil} claim`,
    claims: [{ text: evil, verdict: 'false', correction: evil, note: evil, sources: [{ url: 'https://p.org', quote: 'some long quoted passage' }] }],
  }, new Map([['https://p.org', { ...ok('some long quoted passage'), title: evil }]])));
  assert.ok(!html.includes('<img'));
  assert.equal(quoteLink('javascript:alert(1)', 'x'), '');
});

test('source links jump to the quote', () => {
  assert.equal(quoteLink('https://a.org/p#top', 'a well-known fact'), 'https://a.org/p#:~:text=a%20well%2Dknown%20fact');
});

test('French reports are in French', () => {
  assert.match(renderReport(judge({ ...input, lang: 'fr' }, pages)), /2 problèmes dans cette réponse/);
});

// ---------- files ----------

async function cluesOf(bytes) {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'fact-check-'));
  try {
    const file = path.join(dir, 'sample');
    await writeFile(file, bytes);
    return (await inspectFile(file)).clues.map((c) => c.code);
  } finally { await rm(dir, { recursive: true, force: true }); }
}
const bin = (s) => Buffer.from(s, 'latin1');
const u32 = (n) => { const b = Buffer.alloc(4); b.writeUInt32BE(n); return b; };
const png = (type, body) => Buffer.concat([bin('\x89PNG\r\n\x1a\n'), u32(body.length), bin(type + body), u32(0), u32(0), bin('IEND'), u32(0)]);
const segment = (marker, body) => Buffer.concat([Buffer.from([0xff, marker, (body.length + 2) >> 8, (body.length + 2) & 255]), bin(body)]);
const jpeg = (...parts) => Buffer.concat([Buffer.from([0xff, 0xd8]), ...parts, Buffer.from([0xff, 0xd9])]);
const c2pa = (piece, body) => segment(0xeb, `JP\0\x01\0\0\0${String.fromCharCode(piece)}${piece > 1 ? '\0\0\0\0jumb' : ''}${body}`);
const label = 'http://cv.iptc.org/newscodes/digitalsourcetype/trainedAlgorithmicMedia';

test('AI labels and settings are found in images', async () => {
  assert.deepEqual(await cluesOf(png('tEXt', 'parameters\0a cat\nSteps: 20, Sampler: Euler')), ['ai-settings']);
  assert.deepEqual(await cluesOf(jpeg(segment(0xe1, `http://ns.adobe.com/xap/1.0/\0<x DigitalSourceType="${label}"/>`))), ['ai-label']);
  assert.deepEqual(await cluesOf(jpeg(c2pa(1, `c2pa ${label}`))), ['ai-label', 'credentials']);
  // A label cut in two by the format is still found.
  assert.deepEqual(await cluesOf(jpeg(c2pa(1, `c2pa ${label.slice(0, 60)}`), c2pa(2, label.slice(60)))), ['ai-label', 'credentials']);
});

test('the tools named by an image are told apart', async () => {
  const xmp = (s) => jpeg(segment(0xe1, `http://ns.adobe.com/xap/1.0/\0<x ${s}/>`));
  assert.deepEqual(await cluesOf(xmp('xmp:CreatorTool="PhotoScape"')), ['editor']);
  assert.deepEqual(await cluesOf(xmp('stEvt:softwareAgent="Adobe Premiere Rush"')), ['editor']);
  assert.deepEqual(await cluesOf(xmp('dcterms:provenance="self#jumbf=/c2pa/urn:uuid:1/c2pa.claim"')), ['credentials-missing']);
  assert.deepEqual(await cluesOf(jpeg(c2pa(1, 'c2pa softwareAgentgChatGPT'))), ['ai-tool', 'credentials']);
  assert.deepEqual(await cluesOf(jpeg(c2pa(1, 'c2pa softwareAgent\xa1dnamefGPT-4o'))), ['ai-tool', 'credentials']);
  assert.deepEqual(await cluesOf(jpeg(c2pa(1, 'c2pa http://cv.iptc.org/newscodes/digitalsourcetype/algorithmicMedia'))), ['software-label', 'credentials']);
});

test('silence about the origin is not presented as a warning', async () => {
  assert.deepEqual(await cluesOf(jpeg()), ['no-metadata']);
  assert.deepEqual(await cluesOf(bin('just some text, no known format')), ['unsupported']);
});

test('PDF edits are found, and a linearized PDF is not called resaved', async () => {
  const info = '/Creator (Word) /Producer (iLovePDF) /CreationDate (D:20260101100000Z) /ModDate (D:20260301100000Z)';
  assert.deepEqual(await cluesOf(bin(`%PDF-1.7 ${info} %%EOF more %%EOF`)), ['editor', 'changed', 'resaved', 'software']);
  assert.deepEqual(await cluesOf(bin('%PDF-1.7 /Linearized 1 /Producer (Word) %%EOF more %%EOF')), ['software']);
});

test('video tools are found without reading the whole video', async () => {
  const box = (type, body) => Buffer.concat([u32(body.length + 8), bin(type), body]);
  const tool = box('\u00a9too', box('data', Buffer.concat([u32(1), u32(0), bin('CapCut 5')])));
  const mp4 = Buffer.concat([box('ftyp', bin('isom0000')), box('mdat', Buffer.alloc(64)), box('moov', tool)]);
  assert.deepEqual(await cluesOf(mp4), ['editor']);
});

test('damaged files do not crash or hang', async () => {
  const samples = [png('tEXt', 'parameters\0Steps: 20, Sampler: x'), jpeg(segment(0xe1, 'Exif\0\0II*\0\x08\0\0\0\xff\xff')), bin('RIFF\0\0\0\0WEBPEXIF\xff\xff\xff\xff'), bin('\0\0\0\x08ftypisom\0\0\0\x01moov\0\0\0\0\0\0\0\0')];
  for (const s of samples) for (let cut = 12; cut <= s.length; cut += 3) await cluesOf(s.subarray(0, cut));
});

test('links in a suspicious document are never opened', () => {
  const doc = { kind: 'document', answer: 'Pay at https://bank-login.example now', claims: [{ text: 'Pay at https://bank-login.example now', verdict: 'unverified' }] };
  assert.deepEqual(urlsToOpen(doc), []);
  assert.deepEqual(urlsToOpen({ ...doc, openLinks: true }), ['https://bank-login.example']);
  assert.equal(judge(doc, new Map()).links[0].status, 'not-opened');
});

test('an image alone gets a report that never calls it genuine', () => {
  const input = { kind: 'document', file: 'a.png', observations: ['The <b>sign</b> is unreadable'] };
  assert.deepEqual(validate(input), []);
  const html = renderReport(judge(input, new Map(), { name: '<i>.png', type: 'image', clues: [{ code: 'ai-label', detail: '', warning: true }] }));
  assert.match(html, /2 things to look at/);
  assert.match(html, /Clues are not proof/);
  assert.match(renderReport(judge({ kind: 'document', file: 'a.png' }, new Map(), { name: 'a', type: 'image', clues: [] })), /does not make it genuine/);
  assert.ok(!html.includes('<i>.png') && !html.includes('<b>sign'));
});

test('the benchmark tells serious errors from missed answers', () => {
  assert.equal(grade('false', 'supported'), 'serious');
  assert.equal(grade('unverified', 'false'), 'serious');
  assert.equal(grade('supported', 'false'), 'serious');
  assert.equal(grade('supported', 'unverified'), 'missed');
  assert.equal(grade('replaced-source', 'supported'), 'wrong-label');
  assert.equal(grade('broken-source', 'broken-source'), 'correct');
  const key = [{ id: 1, text: 'Rome is old and big.', expected: 'supported' }, { id: 2, text: 'Paris is new.', expected: 'false' }];
  const rows = score(key, [{ text: 'Rome is old', verdict: 'supported' }, { text: 'and big', verdict: 'false' }]);
  assert.deepEqual(rows.map((r) => r.grade), ['serious', 'not-checked']);
});

test('a real image made by ChatGPT is recognised by its original label', async () => {
  const { clues } = await inspectFile(fileURLToPath(new URL('../examples/rooster.webp', import.meta.url)));
  assert.deepEqual(clues.map((c) => c.code), ['ai-label', 'ai-tool', 'credentials']);
  assert.equal(clues[1].detail, 'DALL·E');
});

test('a WebM video gives its software, camera and AI label', async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'fact-check-'));
  const el = (id, body) => { const b = Buffer.from(body); const size = Buffer.alloc(8); size.writeBigUInt64BE(BigInt(b.length)); size[0] = 1; return Buffer.concat([Buffer.from(id, 'hex'), size, b]); };
  const tag = (name, value) => el('67c8', Buffer.concat([el('45a3', name), el('4487', value)]));
  const read = async (...parts) => {
    const file = path.join(dir, 'clip.webm');
    await writeFile(file, Buffer.concat([el('1a45dfa3', el('4282', 'webm')), ...parts]));
    return inspectFile(file);
  };
  try {
    const info = el('1549a966', el('5741', 'Shotcut 24.10'));
    const pictures = el('1f43b675', Buffer.alloc(5000, 0x18));
    const tags = el('1254c367', el('7373', Buffer.concat([tag('MAKE', 'Example'), tag('MODEL', 'Phone 1'), tag('SOURCE', 'http://cv.iptc.org/newscodes/digitalsourcetype/trainedAlgorithmicMedia')])));
    const streamed = Buffer.from('1853806701ffffffffffffff', 'hex'); // recorders often leave the size out
    for (const segment of [[el('18538067', Buffer.concat([info, pictures, tags]))], [streamed, info, pictures, tags]]) {
      const { type, clues } = await read(...segment);
      assert.equal(type, 'video');
      assert.deepEqual(clues.map((c) => `${c.code} ${c.detail}`.trim()), ['ai-label', 'editor Shotcut 24.10', 'camera Example Phone 1']);
    }
    assert.deepEqual((await read(streamed, info.subarray(0, 20))).clues.map((c) => c.code), ['no-metadata']);
    assert.deepEqual((await read(streamed, Buffer.alloc(40))).clues.map((c) => c.code), ['no-metadata']);
  } finally { await rm(dir, { recursive: true, force: true }); }
});

test('a closed network is told apart from a page that does not exist', () => {
  const page = (status, detail) => ({ status, detail, text: '' });
  assert.equal(looksOffline([page('error', 'site not found'), page('error', 'EPERM')]), true);
  assert.equal(looksOffline([page('missing', 'site not found'), page('missing', 'HTTP 404')]), false);
  assert.equal(looksOffline([page('error', 'EAI_AGAIN'), page('ok', 'HTTP 200')]), false);
  assert.equal(looksOffline([]), false);
});

test('the report shows the picture that was checked, and nothing else', async () => {
  const picture = await pictureOf(fileURLToPath(new URL('../examples/rooster.webp', import.meta.url)));
  assert.match(picture, /^data:image\/webp;base64,/);
  assert.equal(await pictureOf(fileURLToPath(new URL('../README.md', import.meta.url))), '');
  const report = (shown) => renderReport({ ...judge({ kind: 'document', file: 'a' }, new Map(), { name: '"><b>.webp', type: 'image', clues: [] }), picture: shown });
  assert.ok(report(picture).includes(`<img src="${picture}" alt="&quot;&gt;&lt;b&gt;.webp">`));
  assert.ok(!report('https://example.com/a.png').includes('<img'));
  assert.ok(!report('data:image/png;base64,AAAA" onerror="x').includes('<img'));
  assert.ok(!report('').includes('<img'));
});

test('the text around a quote is shown as the page has it', () => {
  const page = 'Menu Home. Critics made a claim. They said that “coffee  cures every cold” in 2019. Later trials found no effect. More text here.';
  assert.deepEqual(quoteContext(page, 'coffee cures every cold'), { before: '… Critics made a claim. They said that “', after: '” in 2019. Later trials found no effect. …' });
  assert.deepEqual(quoteContext('Coffee cures every cold.', 'coffee cures every cold.'), { before: '', after: '' });
  // Characters that change length when simplified must not shift the place.
  const odd = 'Ste\u0301phane a dit… Voilà ½ ﬁn. L\u00ade café guérit le rhume. C’est faux.';
  assert.deepEqual(quoteContext(odd, 'Le café guérit le rhume.'), { before: 'Ste\u0301phane a dit… Voilà ½ ﬁn. ', after: ' C’est faux.' });
  assert.equal(quoteContext(page, 'coffee cures every fever'), null);
  const long = quoteContext(`${'word '.repeat(400)}the quote is right here ${'word '.repeat(400)}`, 'the quote is right here');
  assert.ok(long.before.length < 290 && long.after.length < 290);
  const claim = { text: 'Tea works', verdict: 'supported', sources: [{ url: 'https://p.org', quote: 'tea works very well indeed' }] };
  const html = renderReport(judge({ answer: 'Tea works', claims: [claim] }, new Map([['https://p.org', ok('Nobody proved that <b>tea works very well indeed</b>.')]])));
  assert.ok(html.includes('<span>Nobody proved that &lt;b&gt;</span><b>tea works very well indeed</b><span>&lt;/b&gt;.</span>'));
});

test('a blocked study is read from a free library, a missing one stays missing', async () => {
  const pmc = JSON.stringify({ resultList: { result: [{ doi: '10.1000/other' }, { source: 'MED', id: '12', doi: '10.1000/TEA', title: 'Tea and sleep.', abstractText: '<h4>Results</h4>Tea did not change sleep at all.', pubTypeList: { pubType: ['Journal Article'] } }] } });
  const alex = (retracted) => JSON.stringify({ id: 'https://openalex.org/W1', doi: 'https://doi.org/10.1000/tea', title: 'Tea and sleep', is_retracted: retracted, abstract_inverted_index: { did: [1], Tea: [0, 4], 'nothing.': [2], More: [3] } });
  assert.equal(readEuropePmc(pmc, '10.1000/tea').text, 'Tea and sleep. Results Tea did not change sleep at all.');
  assert.equal(readEuropePmc(pmc, '10.1000/nope').status, 'missing');
  assert.equal(readOpenAlex(alex(false), '10.1000/tea').text, 'Tea and sleep. Tea did nothing. More Tea');
  assert.equal(readOpenAlex(alex(false), '10.1000/nope').status, 'missing');
  const ask = (retracted) => [async (d) => readEuropePmc(pmc, d), async (d) => readOpenAlex(alex(retracted), d)];
  const blocked = { status: 'blocked', detail: 'HTTP 403', text: '', doi: '10.1000/tea' };
  const page = await completeStudy(blocked, ask(false));
  assert.equal(page.status, 'ok');
  assert.equal(page.via.name, 'Europe PMC');
  assert.equal((await completeStudy({ ...blocked, status: 'missing' }, ask(false))).status, 'missing');
  assert.equal((await completeStudy(blocked, [async () => ({ status: 'error', text: '' })])).status, 'blocked');
  // A page that can be read keeps its own text, but a retraction is still seen.
  const readable = await completeStudy({ ...blocked, status: 'ok', text: 'Full text' }, ask(true));
  assert.deepEqual([readable.text, readable.via, readable.retracted], ['Full text', undefined, true]);
  const claim = { text: 'Tea works', verdict: 'supported', sources: [{ url: 'https://doi.org/10.1000/tea', quote: 'Tea did not change sleep at all' }] };
  const html = renderReport(judge({ answer: 'Tea works', claims: [claim] }, new Map([['https://doi.org/10.1000/tea', page]])));
  assert.ok(html.includes('Quote found in the summary of the study, as kept by Europe PMC'));
  assert.ok(html.includes('href="https://europepmc.org/article/MED/12'));
});
