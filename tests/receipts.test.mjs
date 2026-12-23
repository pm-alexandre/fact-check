import test from 'node:test';
import assert from 'node:assert/strict';
import { containsQuote, htmlToText, isPublicAddress, openAll, openPage } from '../skills/receipts/scripts/verify.mjs';
import { judge, linksIn, urlsToOpen, validate } from '../skills/receipts/scripts/judge.mjs';
import { quoteLink, renderReport } from '../skills/receipts/scripts/report.mjs';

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
  assert.deepEqual(result.totals, { supported: 0, false: 1, brokenSource: 1, unverified: 2 });
  assert.equal(result.claims[1].sources[0].reason, 'quote-not-found');
  assert.ok(!renderReport(result).includes('UNPROVEN-FIX'));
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
