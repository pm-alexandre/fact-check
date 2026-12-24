// Reads what a file says about its own origin: AI labels, editing software, camera, dates.
// These are clues, never proof: metadata can be removed, copied or forged. No dependencies.
import { open, readFile, stat } from 'node:fs/promises';
import path from 'node:path';
import zlib from 'node:zlib';

const MAX_FILE = 256 * 1024 * 1024;
const MAX_PART = 32 * 1024 * 1024;

const AI_TOOLS = /midjourney|dall[-·. ]?e\b|stable ?diffusion|comfyui|automatic1111|novelai|invokeai|adobe firefly|leonardo\.ai|ideogram|imagen\b|gpt-image|gpt-4o|chatgpt|flux\.1|\bsora\b|runwayml|\bveo\b/i;
const EDITORS = /photoshop|lightroom|gimp|affinity|pixelmator|snapseed|photoscape|fotor|befunky|photodirector|meitu|beautyplus|faceapp|remini|vsco|krita|darktable|rawtherapee|capture one|picsart|facetune|canva|photopea|paint\.net|illustrator|inkscape|premiere|after effects|davinci|capcut|inshot|kinemaster|imovie|shotcut|kdenlive|clipchamp|final cut|sejda|smallpdf|ilovepdf|pdfescape|foxit|nitro|pdf-?xchange|acrobat (?!distiller)|pdffiller|libreoffice draw/i;

const latin = (buf) => buf.toString('latin1');
const clean = (s) => String(s ?? '').replace(/[\u0000-\u001f\u007f]+/g, ' ').trim().slice(0, 200);

function inflate(buf) {
  try { return zlib.inflateSync(buf, { maxOutputLength: MAX_PART, finishFlush: zlib.constants.Z_SYNC_FLUSH }); } catch { return Buffer.alloc(0); }
}

// ---------- containers: each reader returns { exif, xmp, c2pa, text, fields } ----------

function readJpeg(buf) {
  const out = { text: {} };
  let c2pa = '';
  for (let at = 2; at + 4 <= buf.length && buf[at] === 0xff;) {
    const marker = buf[at + 1];
    if (marker === 0xda || marker === 0xd9) break;
    const size = buf.readUInt16BE(at + 2);
    const body = buf.subarray(at + 4, at + 2 + size);
    if (marker === 0xe1 && latin(body.subarray(0, 6)) === 'Exif\0\0') out.exif = body.subarray(6);
    else if (marker === 0xe1 && latin(body.subarray(0, 28)).startsWith('http://ns.adobe.com/xap/1.0/')) out.xmp = body.toString('utf8');
    // A long record is cut into numbered pieces, and each piece repeats a header that is not part of it.
    else if (marker === 0xeb && body.length >= 8 && latin(body.subarray(0, 2)) === 'JP') c2pa += latin(body.subarray(body.readUInt32BE(4) > 1 ? 16 : 8));
    at += 2 + size;
  }
  if (/c2pa/.test(c2pa)) out.c2pa = c2pa;
  return out;
}

function readPng(buf) {
  const out = { text: {} };
  for (let at = 8; at + 12 <= buf.length;) {
    const size = buf.readUInt32BE(at);
    const type = latin(buf.subarray(at + 4, at + 8));
    const body = buf.subarray(at + 8, at + 8 + size);
    if (type === 'eXIf') out.exif = body;
    if (type === 'caBX') out.c2pa = latin(body);
    if (type === 'tEXt' || type === 'zTXt' || type === 'iTXt') {
      const end = body.indexOf(0);
      if (end > 0) {
        const key = latin(body.subarray(0, end));
        let value;
        if (type === 'tEXt') value = latin(body.subarray(end + 1));
        else if (type === 'zTXt') value = latin(inflate(body.subarray(end + 2)));
        else {
          const lang = body.indexOf(0, end + 3);
          const start = body.indexOf(0, lang + 1) + 1;
          value = (body[end + 1] ? inflate(body.subarray(start)) : body.subarray(start)).toString('utf8');
        }
        if (key === 'XML:com.adobe.xmp') out.xmp = value;
        else out.text[key] = value;
      }
    }
    if (type === 'IEND') break;
    at += 12 + size;
  }
  return out;
}

function readWebp(buf) {
  const out = { text: {} };
  for (let at = 12; at + 8 <= buf.length;) {
    const type = latin(buf.subarray(at, at + 4));
    const size = buf.readUInt32LE(at + 4);
    const body = buf.subarray(at + 8, at + 8 + size);
    if (type === 'EXIF') out.exif = latin(body.subarray(0, 6)) === 'Exif\0\0' ? body.subarray(6) : body;
    if (type === 'XMP ') out.xmp = body.toString('utf8');
    if (type === 'C2PA') out.c2pa = latin(body);
    at += 8 + size + (size % 2);
  }
  return out;
}

const C2PA_BOX = 'd8fec3d61b0e483c92975828877ec481';
const XMP_BOX = 'be7acfcb97a942e89c71999491e3afac';

// MP4, MOV, HEIC, AVIF. Reads the index boxes only, so a long video is not loaded in memory.
async function readBoxes(file, length) {
  const out = { text: {} };
  for (let at = 0; at + 8 <= length;) {
    const head = Buffer.alloc(32);
    await file.read(head, 0, 32, at);
    let size = head.readUInt32BE(0);
    const type = latin(head.subarray(4, 8));
    let headSize = 8;
    if (size === 1) { size = Number(head.readBigUInt64BE(8)); headSize = 16; }
    if (size === 0) size = length - at;
    if (size < headSize) break;
    if (['uuid', 'moov', 'meta'].includes(type)) {
      const body = Buffer.alloc(Math.min(size - headSize, MAX_PART, length - at - headSize));
      await file.read(body, 0, body.length, at + headSize);
      const id = body.subarray(0, 16).toString('hex');
      if (type === 'uuid' && id === C2PA_BOX) out.c2pa = latin(body);
      if (type === 'uuid' && id === XMP_BOX) out.xmp = body.subarray(16).toString('utf8');
      if (type === 'moov') {
        const raw = latin(body);
        for (const [tag, key] of [['\u00a9too', 'Encoder'], ['\u00a9swr', 'Software'], ['\u00a9mak', 'Make'], ['\u00a9mod', 'Model']]) {
          const i = raw.indexOf(tag);
          if (i < 4) continue;
          const atom = raw.slice(i + 4, i - 4 + body.readUInt32BE(i - 4));
          // iTunes style wraps the value in a "data" box; QuickTime style has a 4-byte prefix.
          out.text[key] = clean(atom.slice(4, 8) === 'data' ? atom.slice(16) : atom.slice(4));
        }
        const xmp = /<x:xmpmeta[\s\S]*?<\/x:xmpmeta>/.exec(raw);
        if (xmp) out.xmp = xmp[0];
      }
    }
    at += size;
  }
  return out;
}

/** Reads the id and the size at the start of a WebM or MKV element. A size of -1 means "not stated". */
function elementAt(buf, at) {
  const idSize = Math.clz32(buf[at] ?? 0) - 23;
  const first = buf[at + idSize] ?? 0;
  const sizeSize = Math.clz32(first) - 23;
  const start = at + idSize + sizeSize;
  if (idSize > 4 || sizeSize > 8 || start > buf.length) return null;
  let size = first & (0xff >> sizeSize);
  let unknown = size === 0xff >> sizeSize;
  for (let i = at + idSize + 1; i < start; i++) { size = size * 256 + buf[i]; unknown &&= buf[i] === 0xff; }
  return { id: buf.toString('hex', at, at + idSize), start, size: unknown ? -1 : size };
}

function* elements(buf) {
  for (let at = 0; at < buf.length;) {
    const e = elementAt(buf, at);
    if (!e || e.size < 0) return;
    yield { id: e.id, body: buf.subarray(e.start, e.start + e.size) };
    at = e.start + e.size;
  }
}

// WebM and MKV. Reads the information and the tags, and jumps over the pictures and the sound.
async function readWebm(file, length) {
  const out = { text: {} };
  const text = (buf) => clean(buf.toString('utf8'));
  const labels = [];
  for (let at = 0; at < length;) {
    const head = Buffer.alloc(Math.min(12, length - at));
    await file.read(head, 0, head.length, at);
    const e = elementAt(head, 0);
    if (!e) break;
    if (e.id === '18538067') { at += e.start; continue; } // the segment holds everything else
    if (e.size < 0) break;
    if (e.id === '1549a966' || e.id === '1254c367') {
      const body = Buffer.alloc(Math.max(0, Math.min(e.size, MAX_PART, length - at - e.start)));
      await file.read(body, 0, body.length, at + e.start);
      for (const part of elements(body)) {
        if (part.id === '5741') out.text.Encoder = text(part.body);
        if (part.id !== '7373') continue;
        for (const tag of elements(part.body)) {
          if (tag.id !== '67c8') continue;
          const fields = Object.fromEntries([...elements(tag.body)].map((f) => [f.id, f.body]));
          const value = fields['4487']?.toString('utf8') ?? '';
          const name = /(?:^|\.)(software|make|model)$/i.exec(text(fields['45a3'] ?? Buffer.alloc(0)))?.[1].toLowerCase();
          if (name) out.text[name[0].toUpperCase() + name.slice(1)] = clean(value);
          labels.push(value);
        }
      }
    }
    at += e.start + e.size;
  }
  if (labels.length) out.xmp = labels.join('\n');
  return out;
}

function pdfString(raw) {
  if (raw.startsWith('<')) raw = Buffer.from(raw.slice(1, -1).replace(/\s/g, ''), 'hex').toString('latin1');
  else raw = raw.slice(1, -1).replace(/\\([0-7]{3})/g, (_, o) => String.fromCharCode(parseInt(o, 8))).replace(/\\(.)/g, '$1');
  if (raw.startsWith('\xfe\xff')) {
    const bytes = Buffer.from(raw.slice(2), 'latin1');
    raw = Buffer.from(bytes.subarray(0, bytes.length & ~1)).swap16().toString('utf16le');
  }
  return clean(raw);
}

function readPdf(buf) {
  let raw = latin(buf);
  const saves = (raw.match(/%%EOF/g) ?? []).length - (/\/Linearized\b/.test(raw.slice(0, 2048)) ? 1 : 0);
  const signed = /\/ByteRange\s*\[/.test(raw);
  const xmp = /<x:xmpmeta[\s\S]*?<\/x:xmpmeta>/.exec(raw)?.[0];
  // Recent PDFs keep their information inside compressed object streams.
  let budget = MAX_PART;
  for (const m of raw.matchAll(/\/Type\s*\/ObjStm\b[^]{0,400}?stream\r?\n/g)) {
    if (budget <= 0) break;
    const start = m.index + m[0].length;
    const end = raw.indexOf('endstream', start);
    const part = latin(inflate(buf.subarray(start, end < 0 ? undefined : end)));
    budget -= part.length;
    raw += part;
  }
  const field = (name) => {
    const all = [...raw.matchAll(new RegExp(`/${name}\\s*(\\((?:\\\\[^]|[^\\\\)])*\\)|<[0-9A-Fa-f\\s]*>)`, 'g'))];
    return all.length ? pdfString(all.at(-1)[1]) : '';
  };
  return {
    text: {}, xmp, saves, signed,
    fields: { creator: field('Creator'), producer: field('Producer'), created: field('CreationDate'), modified: field('ModDate') },
  };
}

function unzipEntry(buf, wanted) {
  const eocd = buf.lastIndexOf(Buffer.from('PK\x05\x06', 'latin1'));
  if (eocd < 0 || eocd + 20 > buf.length) return '';
  for (let at = buf.readUInt32LE(eocd + 16), n = buf.readUInt16LE(eocd + 10); n > 0 && at + 46 <= buf.length; n--) {
    const nameSize = buf.readUInt16LE(at + 28);
    if (latin(buf.subarray(at + 46, at + 46 + nameSize)) === wanted) {
      const local = buf.readUInt32LE(at + 42);
      const start = local + 30 + buf.readUInt16LE(local + 26) + buf.readUInt16LE(local + 28);
      const data = buf.subarray(start, start + buf.readUInt32LE(at + 20));
      return (buf.readUInt16LE(at + 10) === 8 ? zlib.inflateRawSync(data, { maxOutputLength: MAX_PART }) : data).toString('utf8');
    }
    at += 46 + nameSize + buf.readUInt16LE(at + 30) + buf.readUInt16LE(at + 32);
  }
  return '';
}

function readOffice(buf) {
  const core = unzipEntry(buf, 'docProps/core.xml');
  const app = unzipEntry(buf, 'docProps/app.xml');
  const tag = (xml, name) => clean(new RegExp(`<${name}\\b[^>]*>([^<]*)<`).exec(xml)?.[1]);
  return {
    text: {},
    fields: {
      creator: tag(app, 'Application'), created: tag(core, 'dcterms:created'), modified: tag(core, 'dcterms:modified'),
      author: tag(core, 'dc:creator'), lastAuthor: tag(core, 'cp:lastModifiedBy'),
    },
  };
}

export function readExif(tiff) {
  const out = {};
  try {
    const le = latin(tiff.subarray(0, 2)) === 'II';
    const u16 = (o) => (le ? tiff.readUInt16LE(o) : tiff.readUInt16BE(o));
    const u32 = (o) => (le ? tiff.readUInt32LE(o) : tiff.readUInt32BE(o));
    const names = { 0x10f: 'make', 0x110: 'model', 0x131: 'software', 0x132: 'modified', 0x9003: 'taken', 0x9286: 'comment' };
    const walk = (at, deep) => {
      for (let i = 0, n = u16(at); i < n; i++) {
        const e = at + 2 + i * 12;
        const tag = u16(e);
        const size = u32(e + 4);
        if (tag === 0x8769 && !deep) walk(u32(e + 8), true);
        else if (names[tag]) out[names[tag]] = latin(tiff.subarray(size > 4 ? u32(e + 8) : e + 8, (size > 4 ? u32(e + 8) : e + 8) + size)).replace(/\0/g, '').trim();
      }
    };
    walk(u32(4), false);
  } catch { /* damaged metadata: keep what was read */ }
  return out;
}

// ---------- interpretation ----------

/** Reads the texts that follow a key in a C2PA record. The record is CBOR: one byte or two give the length of a text. */
function c2paTexts(raw, key) {
  const found = [];
  const textAt = (at) => {
    const head = raw.charCodeAt(at);
    if (head >= 0x60 && head < 0x78) return raw.slice(at + 1, at + 1 + head - 0x60);
    return head === 0x78 ? raw.slice(at + 2, at + 2 + raw.charCodeAt(at + 1)) : '';
  };
  for (let at = raw.indexOf(key); at !== -1; at = raw.indexOf(key, at + key.length)) {
    const value = at + key.length;
    // Newer records put a small table here, with the name inside.
    const name = (raw.charCodeAt(value) & 0xe0) === 0xa0 ? raw.slice(value, value + 200).indexOf('dname') : -1;
    const text = clean(Buffer.from(name < 0 ? textAt(value) : textAt(value + name + 5), 'latin1').toString('utf8'));
    if (text) found.push(text);
  }
  return [...new Set(found)];
}

function toTime(s) {
  const m = /(\d{4})[-:]?(\d\d)[-:]?(\d\d)(?:[T ]?(\d\d):?(\d\d):?(\d\d)?)?/.exec(s ?? '');
  return m ? Date.UTC(m[1], m[2] - 1, m[3], m[4] ?? 0, m[5] ?? 0, m[6] ?? 0) : NaN;
}
const showTime = (s) => (Number.isNaN(toTime(s)) ? clean(s) : new Date(toTime(s)).toISOString().slice(0, 16).replace('T', ' '));

/** Clue codes: ai-label, ai-edit-label, ai-settings, ai-tool, software-label, editor, changed, resaved, credentials, credentials-missing, signature, camera, taken, software, no-metadata */
export function interpret(meta) {
  const clues = [];
  const add = (code, detail = '') => { if (!clues.some((c) => c.code === code && c.detail === detail)) clues.push({ code, detail: clean(detail) }); };
  const exif = meta.exif ? readExif(meta.exif) : {};
  const xmp = meta.xmp ?? '';
  const labels = `${xmp} ${meta.c2pa ?? ''}`;
  const fields = meta.fields ?? {};

  if (/digitalsourcetype\/trainedAlgorithmicMedia/i.test(labels)) add('ai-label');
  if (/digitalsourcetype\/algorithmicMedia/i.test(labels)) add('software-label');
  if (/digitalsourcetype\/compositeWithTrainedAlgorithmicMedia/i.test(labels)) add('ai-edit-label');

  const settings = [meta.text.parameters, exif.comment].find((t) => /Steps: \d+/.test(t ?? '') && /Sampler|CFG scale/.test(t));
  if (settings) add('ai-settings', settings);
  else if (/"class_type"\s*:/.test(meta.text.prompt ?? '')) add('ai-settings', 'ComfyUI');

  const xmpTool = /CreatorTool(?:="|>)([^"<]+)/.exec(xmp)?.[1];
  const agents = [...xmp.matchAll(/softwareAgent(?:="|>)([^"<]+)/g)].map((m) => m[1]);
  const signedTools = c2paTexts(meta.c2pa ?? '', 'softwareAgent');
  const tools = [...new Set([exif.software, xmpTool, ...agents, ...signedTools, meta.text.Software, meta.text.Encoder, fields.creator, fields.producer].map(clean).filter(Boolean))];
  for (const tool of tools) {
    if (AI_TOOLS.test(tool)) add('ai-tool', tool);
    else if (EDITORS.test(tool)) add('editor', tool);
  }
  if (!clues.some((c) => c.code === 'editor') && /<xmpMM:History>|photoshop:DocumentAncestors/.test(xmp)) add('editor', 'XMP history');

  const created = fields.created || exif.taken;
  const modified = fields.modified || exif.modified;
  if (toTime(modified) - toTime(created) > 60_000) add('changed', `${showTime(created)} → ${showTime(modified)}`);
  if (fields.author && fields.lastAuthor && fields.author !== fields.lastAuthor) add('other-author', `${fields.author} → ${fields.lastAuthor}`);
  if (meta.saves > 1) add('resaved', String(meta.saves));
  if (meta.signed) add('signature');
  if (meta.c2pa) add('credentials', c2paTexts(meta.c2pa, 'claim_generator')[0]);
  else if (/dcterms:provenance(?:="|>)[^"<]*c2pa/.test(xmp)) add('credentials-missing');

  const make = clean(exif.make ?? meta.text.Make);
  const model = clean(exif.model ?? meta.text.Model);
  const camera = model.toLowerCase().startsWith(make.toLowerCase()) ? model : `${make} ${model}`.trim();
  if (camera) add('camera', camera);
  if (exif.taken && !Number.isNaN(toTime(exif.taken))) add('taken', showTime(exif.taken));
  for (const tool of tools) if (!AI_TOOLS.test(tool) && !EDITORS.test(tool)) add('software', tool);
  if (!clues.length) add('no-metadata');
  return clues;
}

const WARNINGS = new Set(['software-label', 'ai-label', 'ai-edit-label', 'ai-settings', 'ai-tool', 'editor', 'changed', 'other-author', 'resaved']);

export async function inspectFile(name) {
  const file = await open(name, 'r');
  try {
    const { size } = await file.stat();
    const head = Buffer.alloc(16);
    await file.read(head, 0, 16, 0);
    const start = latin(head);
    const whole = async () => {
      if (size > MAX_FILE) throw new Error('file is too large');
      const buf = Buffer.alloc(size);
      let at = 0;
      while (at < size) {
        const { bytesRead } = await file.read(buf, at, size - at, at);
        if (!bytesRead) break;
        at += bytesRead;
      }
      return buf;
    };
    let type; let meta;
    if (start.startsWith('\xff\xd8')) { type = 'image'; meta = readJpeg(await whole()); }
    else if (start.startsWith('\x89PNG')) { type = 'image'; meta = readPng(await whole()); }
    else if (start.startsWith('RIFF') && start.slice(8, 12) === 'WEBP') { type = 'image'; meta = readWebp(await whole()); }
    else if (start.slice(4, 8) === 'ftyp') { type = /heic|heix|mif1|avif/.test(start.slice(8, 12)) ? 'image' : 'video'; meta = await readBoxes(file, size); }
    else if (start.startsWith('\x1aE\xdf\xa3')) { type = 'video'; meta = await readWebm(file, size); }
    else if (start.startsWith('%PDF')) { type = 'pdf'; meta = readPdf(await whole()); }
    else if (start.startsWith('PK\x03\x04')) { type = 'document'; meta = readOffice(await whole()); }
    else return { name: path.basename(name), type: 'unknown', clues: [{ code: 'unsupported', detail: '', warning: false }] };
    return { name: path.basename(name), type, clues: interpret(meta).map((c) => ({ ...c, warning: WARNINGS.has(c.code) })) };
  } finally { await file.close(); }
}

const MAX_PICTURE = 15 * 1024 * 1024;

/** The picture itself, ready to be placed in the report. Empty when browsers cannot show it or when it is too large. */
export async function pictureOf(name) {
  if ((await stat(name)).size > MAX_PICTURE) return '';
  const buf = await readFile(name);
  const start = latin(buf.subarray(0, 12));
  const type = start.startsWith('\xff\xd8\xff') ? 'jpeg' : start.startsWith('\x89PNG') ? 'png' : start.startsWith('GIF8') ? 'gif'
    : start.startsWith('RIFF') && start.endsWith('WEBP') ? 'webp' : start.endsWith('ftypavif') ? 'avif' : '';
  return type && `data:image/${type};base64,${buf.toString('base64')}`;
}
