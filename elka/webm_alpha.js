// Экспорт прозрачного видеостикера прямо в браузере, без сервера и без ffmpeg.
//
// Как устроен прозрачный WebM VP9: это два обычных потока VP9. Цвет лежит в блоке кадра, а альфа-канал -
// второй поток VP9 (альфа записана как яркость), он лежит рядом в BlockAdditional с номером 1.
// У браузерного VideoEncoder (WebCodecs) готового режима «с альфой» нет, поэтому здесь:
//   1) кадры RGBA переводятся в I420 своими формулами (цвет - BT.601, альфа - как есть в яркость);
//   2) цвет и альфа кодируются двумя экземплярами VideoEncoder (кодек VP9 встроен в браузер);
//   3) свой упаковщик пишет WebM: AlphaMode = 1, частота кадров дорожки 30, блоки с BlockAdditional.
// Размер подгоняется перебором битрейта (несколько быстрых проходов), частота кадров остаётся 30.
// Первый (ключевой) кадр альфа-потока кодируется с повышенным битрейтом: от него зависят все следующие кадры,
// а без этого кодировщик браузера делает его грубым (слабая дымка в прозрачной зоне).

export const CODEC = 'vp09.00.30.08';

export async function support() {
  const r = { secure: self.isSecureContext, hasEncoder: typeof VideoEncoder !== 'undefined', vp9: false, quantizer: false, error: '' };
  if (!r.hasEncoder) return r;
  try {
    const base = { codec: CODEC, width: 512, height: 512, framerate: 30 };
    r.vp9 = (await VideoEncoder.isConfigSupported({ ...base, bitrate: 900000 })).supported === true;
    const q = await VideoEncoder.isConfigSupported({ ...base, bitrateMode: 'quantizer' });
    r.quantizer = q.supported === true && q.config && q.config.bitrateMode === 'quantizer';
  } catch (e) { r.error = String(e); }
  return r;
}

// Цвет под прозрачными пикселями растягивается от края силуэта (как в загрузчике EXE), чтобы после сжатия не было тёмной каймы.
export function bleed(src, w, h, iters) {
  const f = new Uint8ClampedArray(src);
  const n = w * h;
  const known = new Uint8Array(n);
  for (let i = 0; i < n; i++) known[i] = f[i * 4 + 3] > 8 ? 1 : 0;
  const dx = [-1, 1, 0, 0, -1, 1, -1, 1], dy = [0, 0, -1, 1, -1, -1, 1, 1];
  for (let it = 0; it < iters; it++) {
    const front = [];
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const i = y * w + x;
      if (known[i]) continue;
      let r = 0, g = 0, b = 0, c = 0;
      for (let k = 0; k < 8; k++) {
        const xx = x + dx[k], yy = y + dy[k];
        if (xx < 0 || yy < 0 || xx >= w || yy >= h) continue;
        const j = yy * w + xx;
        if (!known[j]) continue;
        r += f[j * 4]; g += f[j * 4 + 1]; b += f[j * 4 + 2]; c++;
      }
      if (c) { f[i * 4] = r / c | 0; f[i * 4 + 1] = g / c | 0; f[i * 4 + 2] = b / c | 0; front.push(i); }
    }
    if (!front.length) break;
    for (const i of front) known[i] = 1;
  }
  return f;
}

// RGBA -> I420, BT.601, ограниченный диапазон (так же переводит ffmpeg в EXE-версии)
export function colorI420(rgba, w, h) {
  const out = new Uint8Array(w * h * 3 / 2);
  const cw = w >> 1, ch = h >> 1;
  for (let i = 0, p = 0; i < w * h; i++, p += 4) {
    out[i] = Math.round(16 + 0.25679 * rgba[p] + 0.50413 * rgba[p + 1] + 0.09791 * rgba[p + 2]);
  }
  const U = w * h, V = U + cw * ch;
  for (let y = 0; y < ch; y++) for (let x = 0; x < cw; x++) {
    let r = 0, g = 0, b = 0;
    for (let k = 0; k < 4; k++) {
      const p = ((y * 2 + (k >> 1)) * w + x * 2 + (k & 1)) * 4;
      r += rgba[p]; g += rgba[p + 1]; b += rgba[p + 2];
    }
    r /= 4; g /= 4; b /= 4;
    out[U + y * cw + x] = Math.round(128 - 0.14822 * r - 0.29099 * g + 0.43922 * b);
    out[V + y * cw + x] = Math.round(128 + 0.43922 * r - 0.36779 * g - 0.07143 * b);
  }
  return out;
}

// альфа -> яркость второго потока, цветность нейтральная
export function alphaI420(rgba, w, h) {
  const out = new Uint8Array(w * h * 3 / 2).fill(128);
  for (let i = 0; i < w * h; i++) out[i] = rgba[i * 4 + 3];
  return out;
}

// planes: кадры I420. opt: { bitrate, first } - first: битрейт для первого кадра (потом кодировщик перенастраивается без нового ключевого кадра)
async function encodeStream(planes, w, h, fps, opt) {
  const out = [];
  let err = null;
  const enc = new VideoEncoder({
    output: c => { const b = new Uint8Array(c.byteLength); c.copyTo(b); out.push({ data: b, key: c.type === 'key', ts: c.timestamp }); },
    error: e => { err = e; } });
  const cfg = { codec: CODEC, width: w, height: h, framerate: fps, latencyMode: 'quality', bitrateMode: 'variable', bitrate: Math.round(opt.first || opt.bitrate) };
  enc.configure(cfg);
  for (let i = 0; i < planes.length; i++) {
    if (i === 1 && opt.first) { await enc.flush(); enc.configure({ ...cfg, bitrate: Math.round(opt.bitrate) }); }
    const vf = new VideoFrame(planes[i], { format: 'I420', codedWidth: w, codedHeight: h,
      timestamp: Math.round(i * 1e6 / fps), duration: Math.round(1e6 / fps),
      colorSpace: { matrix: 'smpte170m', primaries: 'smpte170m', transfer: 'smpte170m', fullRange: false } });
    enc.encode(vf, { keyFrame: i === 0 });
    vf.close();
    if (enc.encodeQueueSize > 6) await new Promise(r => setTimeout(r, 0));
    if (err) break;
  }
  if (!err) await enc.flush();
  enc.close();
  if (err) throw err;
  out.sort((a, b) => a.ts - b.ts);
  if (out.length !== planes.length) throw new Error('кодировщик вернул ' + out.length + ' кадров вместо ' + planes.length);
  if (!out[0].key) throw new Error('первый кадр не ключевой');
  return out;
}
const total = s => s.reduce((a, c) => a + c.data.length, 0);

// ---------- упаковщик WebM ----------

function vint(n) {                       // размер элемента EBML
  if (n < 0x7f) return [0x80 | n];
  if (n < 0x3fff) return [0x40 | (n >> 8), n & 255];
  if (n < 0x1fffff) return [0x20 | (n >> 16), (n >> 8) & 255, n & 255];
  return [0x10 | (n >>> 24), (n >> 16) & 255, (n >> 8) & 255, n & 255];
}
function uint(v) { const a = []; do { a.unshift(v & 255); v = Math.floor(v / 256); } while (v > 0); return a; }
function cat(parts) {
  let n = 0;
  for (const p of parts) n += p.length;
  const o = new Uint8Array(n);
  let k = 0;
  for (const p of parts) { o.set(p, k); k += p.length; }
  return o;
}
function el(id, body) {
  if (Array.isArray(body) && body.length && typeof body[0] !== 'number') body = cat(body);
  return cat([id, vint(body.length), body]);
}
const str = s => Array.from(new TextEncoder().encode(s));
function f64(v) { const b = new Uint8Array(8); new DataView(b.buffer).setFloat64(0, v); return b; }

export function mux(color, alpha, w, h, fps) {
  const N = color.length;
  const ms = i => Math.round(i * 1000 / fps);
  const ebml = el([0x1A, 0x45, 0xDF, 0xA3], [
    el([0x42, 0x86], [1]), el([0x42, 0xF7], [1]), el([0x42, 0xF2], [4]), el([0x42, 0xF3], [8]),
    el([0x42, 0x82], str('webm')), el([0x42, 0x87], [4]), el([0x42, 0x85], [2])]);
  const info = el([0x15, 0x49, 0xA9, 0x66], [
    el([0x2A, 0xD7, 0xB1], uint(1000000)),                       // единица времени - миллисекунда
    el([0x4D, 0x80], str('khimki-web')), el([0x57, 0x41], str('khimki-web')),
    el([0x44, 0x89], f64(N * 1000 / fps))]);
  const track = el([0x16, 0x54, 0xAE, 0x6B], [el([0xAE], [
    el([0xD7], [1]), el([0x73, 0xC5], [1]), el([0x9C], [0]), el([0x22, 0xB5, 0x9C], str('und')),
    el([0x86], str('V_VP9')), el([0x83], [1]),
    el([0x23, 0xE3, 0x83], uint(Math.round(1e9 / fps))),         // длительность кадра: клиенты Telegram верят частоте дорожки
    el([0x55, 0xEE], [1]),                                       // у блоков есть дополнение с номером 1 (альфа)
    el([0xE0], [el([0xB0], uint(w)), el([0xBA], uint(h)), el([0x53, 0xC0], [1])])])]);   // AlphaMode = 1
  const groups = [];
  for (let i = 0; i < N; i++) {
    const t = ms(i);
    const parts = [
      el([0xA1], cat([[0x81, (t >> 8) & 255, t & 255, 0x00], color[i].data])),
      el([0x75, 0xA1], [el([0xA6], [el([0xEE], [1]), el([0xA5], alpha[i].data)])]),
      el([0x9B], uint(ms(i + 1) - t))];
    if (!color[i].key) parts.push(el([0xFB], [(ms(i - 1) - t) & 255]));   // ссылка на предыдущий кадр
    groups.push(el([0xA0], parts));
  }
  const cluster = el([0x1F, 0x43, 0xB6, 0x75], [el([0xE7], [0]), ...groups]);
  const head = cat([info, track]);
  const cues = el([0x1C, 0x53, 0xBB, 0x6B], [el([0xBB], [el([0xB3], [0]),
    el([0xB7], [el([0xF7], [1]), el([0xF1], uint(head.length))])])]);
  const body = cat([head, cluster, cues]);
  // размер сегмента - полным 8-байтным числом
  const size = new Uint8Array(8);
  size[0] = 0x01;
  let v = body.length;
  for (let k = 7; k > 0; k--) { size[k] = v & 255; v = Math.floor(v / 256); }
  return cat([ebml, [0x18, 0x53, 0x80, 0x67], size, body]);
}

// ---------- стикер целиком ----------

// Подгонка потока под размер: битрейт двигается пропорционально, пока поток не ляжет чуть ниже бюджета.
async function fitStream(planes, w, h, fps, budget, firstOf, maxTries, tries, tag) {
  const dur = planes.length / fps;
  let bps = Math.max(20000, budget * 8 / dur), best = null, smallest = null;
  for (let a = 0; a < maxTries; a++) {
    const s = await encodeStream(planes, w, h, fps, { bitrate: bps, first: firstOf(bps) });
    const sz = total(s);
    tries.push({ stream: tag, kbps: Math.round(bps / 1000), bytes: sz });
    if (!smallest || sz < total(smallest)) smallest = s;
    if (sz <= budget && (!best || sz > total(best))) best = s;
    if (sz <= budget && sz >= budget * 0.94) break;
    let k = budget / sz * (sz > budget ? 0.95 : 0.985);
    k = Math.max(0.45, Math.min(2.2, k));
    if (bps * k < 20000) break;
    bps *= k;
  }
  return { best, smallest };
}

// Проверка декодированием встроенным декодером: число кадров; для альфы - сравнение с исходной.
// Пороги те же, что в EXE-версии: «утечка» (альфа > 40 там, где её быть не должно) и «дыры» (альфа < 200 внутри силуэта) - до 0,4% кадра.
async function decodeCheck(stream, w, h, srcAlpha) {
  let n = 0, err = null, leakMax = 0, holeMax = 0;
  const jobs = [];
  const d = new VideoDecoder({ output: f => {
    const k = n++;
    if (!srcAlpha || !/^(I420|I420A|NV12|I422|I444)$/.test(f.format || '')) { f.close(); return; }   // первая плоскость - яркость
    const buf = new Uint8Array(f.allocationSize());
    jobs.push(f.copyTo(buf).then(lay => {
      const st = lay[0].stride, off = lay[0].offset, src = srcAlpha[k];
      let out = 0, leak = 0, inn = 0, hole = 0;
      for (let y = 2; y < h - 2; y++) for (let x = 2; x < w - 2; x++) {
        const i = y * w + x, s = src[i], v = buf[off + y * st + x];
        if (s === 0) { out++; if (v > 40) leak++; }
        else if (s === 255 && src[i - 2] === 255 && src[i + 2] === 255 && src[i - 2 * w] === 255 && src[i + 2 * w] === 255) { inn++; if (v < 200) hole++; }
      }
      if (out) leakMax = Math.max(leakMax, leak / out);
      if (inn) holeMax = Math.max(holeMax, hole / inn);
    }).finally(() => f.close()));
  }, error: e => { err = e; } });
  d.configure({ codec: CODEC, codedWidth: w, codedHeight: h });
  for (const c of stream) d.decode(new EncodedVideoChunk({ type: c.key ? 'key' : 'delta', timestamp: c.ts, data: c.data }));
  await d.flush();
  await Promise.all(jobs);
  d.close();
  if (err) throw err;
  return { frames: n, leakMax: +leakMax.toFixed(5), holeMax: +holeMax.toFixed(5) };
}

// N кадров; getFrame(i) возвращает RGBA (прямая альфа) w x h. onProgress(доля 0..1). Возвращает { bytes, stats, ok }.
export async function encodeSticker(N, getFrame, w, h, fps, target, opt = {}, onProgress = () => {}) {
  const t0 = performance.now();
  const colorP = [], alphaP = [];
  for (let i = 0; i < N; i++) {
    const f = getFrame(i);
    colorP.push(colorI420(bleed(f, w, h, 6), w, h));
    alphaP.push(alphaI420(f, w, h));
    if (i % 6 === 5) { onProgress(0.4 * (i + 1) / N); await new Promise(r => setTimeout(r, 0)); }
  }
  const tPrep = performance.now() - t0;
  const overhead = 400 + N * 40;
  const tries = [];
  // альфа-канал: доля файла; ниже нижнего предела кодировщика он не сожмётся - тогда берётся самый малый
  const alphaFirst = opt.alphaFirst === undefined ? 1500000 : opt.alphaFirst;
  const colorFirstK = opt.colorFirstK === undefined ? 1 : opt.colorFirstK;      // цвету повышенный первый кадр не помогает (замер 2026-12-27)
  const ra = await fitStream(alphaP, w, h, fps, target * (opt.alphaShare || 0.22), bps => alphaFirst ? Math.max(alphaFirst, bps) : 0, 4, tries, 'alpha');
  const alpha = ra.best || ra.smallest;
  onProgress(0.6);
  const budget = target - total(alpha) - overhead;
  const rc = await fitStream(colorP, w, h, fps, budget, bps => colorFirstK > 1 ? bps * colorFirstK : 0, 8, tries, 'color');
  if (!rc.best) throw new Error('не удалось уложиться в ' + target + ' байт');
  const color = rc.best;
  onProgress(0.9);
  const bytes = mux(color, alpha, w, h, fps);
  const dc = await decodeCheck(color, w, h, null);
  const da = await decodeCheck(alpha, w, h, alphaP);
  const ok = dc.frames === N && da.frames === N && bytes.length <= 256 * 1024 && N / fps <= 3.0001 && fps <= 30 && da.leakMax <= 0.004 && da.holeMax <= 0.004;
  onProgress(1);
  const stats = { ok, bytes: bytes.length, frames: N, fps, duration: N / fps, width: w, height: h, colorBytes: total(color), alphaBytes: total(alpha),
    decodedColor: dc.frames, decodedAlpha: da.frames, alphaLeak: da.leakMax, alphaHoles: da.holeMax, tries, passes: tries.length,
    prepMs: Math.round(tPrep), totalMs: Math.round(performance.now() - t0) };
  return { bytes, stats, ok };
}
