// «Стань ёлкой из Химок», версия для браузера: один экран - селфи, посадка лица, подпись, отрезок танца, сохранение.
// Сервера нет: страница только скачивает свои файлы. Стикеры кодируются здесь же (webm_alpha.js), фото не покидает устройство.
// Сборка кадра: лицо под слоем костюма с прозрачным проёмом. Костюм и движение - заранее просчитанные
// спрайты и дорожки из pack/ (танец 1:1 с эталоном, 30 кадров/с). Здесь ничего не ускоряется и не зеркалится.
import * as FACE from './face.js';
import * as ENC from './webm_alpha.js';
import { zipStore } from './zip.js';

const $ = id => document.getElementById(id);
const SIZE = 512;
const PACK = (new URLSearchParams(location.search).get('pack') || 'pack').replace(/[^a-z_]/g, '') || 'pack';   // авторский пакет полного танца

let M = null;                       // manifest
const imgs = new Map();             // номер кадра -> Image
let tile = null;                    // плитка лица
let photo = null;
const fit = { dx: 0, dy: 0, s: 1, rot: 0 };
let stickers = [];                  // [0] - «Как в Химках», дальше набор
let cur = 0;
let playT0 = performance.now();
let holdUntil = 0;                  // пауза на кадре-обложке, пока правят посадку
let busy = false;
let sup = null;                     // что умеет кодировщик этого браузера
const results = [];                 // готовые стикеры: { name, bytes, stats }
// Телефон или планшет: лицо пальцем не двигаем (касание сцены листает страницу), а готовые файлы
// сохраняем через меню телефона «Поделиться» или обычным скачиванием - смотря что умеет браузер.
const UA = navigator.userAgent;
const isIOS = /iPhone|iPad|iPod/.test(UA) || (/Macintosh/.test(UA) && navigator.maxTouchPoints > 1);
const isAndroid = /Android/.test(UA);
const phone = isIOS || isAndroid || matchMedia('(pointer: coarse)').matches;
const shareOK = (() => {
  try { return !!(navigator.share && navigator.canShare && navigator.canShare({ files: [new File([new Uint8Array(8)], 'a.webm', { type: 'video/webm' })] })); }
  catch (e) { return false; }
})();
// Окно внутри приложения (Telegram и другие): скачивание там обычно не работает. У настоящего Chrome на Android
// меню «Поделиться» есть всегда, поэтому Chrome без него - это встроенное окно.
const inApp = /; wv\)|Telegram|FBAN|FBAV|Instagram|VKAndroidApp|vkclient/i.test(UA) || (isIOS && !/Safari\//.test(UA)) ||
  (isAndroid && /Chrome\//.test(UA) && !navigator.share) || 'TelegramWebviewProxy' in window || 'TelegramWebview' in window;
const sharePrimary = phone && shareOK && (isIOS || inApp);   // на iPhone одно меню сохраняет все файлы сразу
let shareBroken = false;            // меню «Поделиться» не сработало - показываем скачивание

const view = $('view'), vctx = view.getContext('2d');
const off = document.createElement('canvas'); off.width = off.height = SIZE;
const octx = off.getContext('2d', { willReadFrequently: true });

function status(t) { $('status').textContent = t; }
function log(t, cls) { const d = document.createElement('div'); d.textContent = t; if (cls) d.className = cls; $('log').prepend(d); }

// ---------- данные ----------

function segById(id) { return M.segments.find(s => s.id === id); }
function segOf(st) { return segById(st.seg); }
function framesOf(seg) { const a = []; for (let n = seg.start; n <= seg.end; n++) a.push(n); return a; }

function loadImg(n) {
  if (imgs.has(n)) return imgs.get(n).p;
  const im = new Image();
  const rec = { im, p: null, ok: false };
  rec.p = new Promise((res, rej) => { im.onload = () => { rec.ok = true; res(im); }; im.onerror = () => rej(new Error('нет кадра ' + n)); });
  rec.p.catch(() => { if (imgs.get(n) === rec) imgs.delete(n); });     // неудачная загрузка не остаётся в кэше
  im.src = PACK + '/f/' + String(n).padStart(4, '0') + '.webp';
  imgs.set(n, rec);
  return rec.p;
}
async function loadSeg(seg) {
  const fr = framesOf(seg);
  if (fr.length > 120) return;                    // авторский пакет полного танца: кадры берутся по одному
  // кэш может быть подрезан, пока кадры грузятся (быстрое переключение отрезков), а сеть может моргнуть
  // (на телефоне - обычное дело): проверяем и догружаем недостающее, неудачные запросы повторяем с паузой
  let err = null;
  for (let pass = 0; pass < 6; pass++) {
    if (pass) await new Promise(z => setTimeout(z, 400 * pass));
    const got = await Promise.allSettled(fr.map(loadImg));
    err = (got.find(x => x.status === 'rejected') || {}).reason || err;
    await Promise.all(got.filter(x => x.status === 'fulfilled').map(x => x.value.decode().catch(() => {})));
    if (fr.every(n => imgs.has(n) && imgs.get(n).ok)) return;
  }
  throw err || new Error('не удалось загрузить кадры отрезка ' + seg.id);
}
const pinned = new Set();                         // кадры, которые сейчас кодируются: из кэша не убирать
function trimCache(keepSegs) {
  const keep = new Set(M.segments.map(s => s.cover));
  for (const s of keepSegs) for (const n of framesOf(s)) keep.add(n);
  if (stickers[cur]) for (const n of framesOf(segOf(stickers[cur]))) keep.add(n);
  for (const n of [...imgs.keys()]) if (!keep.has(n) && !pinned.has(n) && imgs.get(n).ok) imgs.delete(n);   // недогруженные не трогаем
}

// ---------- подпись ----------

const FONT = '"Russo One", "Segoe UI", sans-serif';
function fitCaption(g, text) {
  text = (text || '').trim().replace(/\s+/g, ' ');
  if (!text) return null;
  const maxW = SIZE - 28;
  const wOf = (t, px) => { g.font = px + 'px ' + FONT; return g.measureText(t).width; };
  for (let px = 50; px >= 34; px -= 2) if (wOf(text, px) <= maxW) return { lines: [text], px };
  const words = text.split(' ');
  if (words.length > 1) {
    let best = null;
    for (let i = 1; i < words.length; i++) {
      const a = words.slice(0, i).join(' '), b = words.slice(i).join(' ');
      const w = Math.max(wOf(a, 40), wOf(b, 40));
      if (!best || w < best.w) best = { a, b, w };
    }
    for (let px = 40; px >= 22; px -= 2) if (Math.max(wOf(best.a, px), wOf(best.b, px)) <= maxW) return { lines: [best.a, best.b], px };
    for (let px = 20; px >= 12; px -= 1) if (Math.max(wOf(best.a, px), wOf(best.b, px)) <= maxW) return { lines: [best.a, best.b], px };
    return { lines: [best.a, best.b], px: 12 };
  }
  for (let px = 32; px >= 12; px -= 1) if (wOf(text, px) <= maxW) return { lines: [text], px };
  return { lines: [text], px: 12 };
}
function bandOf(cap) { return cap ? Math.ceil(cap.lines.length * cap.px * 1.2 + 22) : 0; }
function drawCaption(g, cap) {
  const band = bandOf(cap);
  g.font = cap.px + 'px ' + FONT;
  g.textAlign = 'center'; g.textBaseline = 'middle';
  g.lineJoin = 'round'; g.miterLimit = 2;
  const lh = cap.px * 1.2;
  const y0 = SIZE - band + 8 + (band - 14 - cap.lines.length * lh) / 2 + lh / 2;
  cap.lines.forEach((t, i) => {
    const y = y0 + i * lh;
    g.lineWidth = Math.max(5, cap.px * 0.26); g.strokeStyle = '#141a3c'; g.strokeText(t, SIZE / 2, y);
    g.fillStyle = '#ffffff'; g.fillText(t, SIZE / 2, y);
  });
}

// ---------- кадр ----------

function layout(seg, cap) {
  const band = bandOf(cap);
  const [x0, y0, side] = seg.crop;
  const S = (SIZE - band) / side;
  return { S, tx: (SIZE - side * S) / 2 - x0 * S, ty: -y0 * S, band };
}

function drawFrame(g, st, n) {
  const seg = segOf(st), fm = M.frame[n];
  const cap = st.capOn ? fitCaption(g, st.cap) : null;
  const L = layout(seg, cap);
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.clearRect(0, 0, SIZE, SIZE);
  g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'high';
  g.setTransform(L.S, 0, 0, L.S, L.tx, L.ty);
  if (fm.clip && fm.clip.length > 2) {
    g.save();
    g.beginPath();
    for (const poly of [fm.clip].concat(fm.clipx || [])) {     // clipx - остальные части проёма, если его делит рука
      poly.forEach((p, i) => i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1]));
      g.closePath();
    }
    g.clip();
    g.fillStyle = '#231f24';                      // глубина капюшона за лицом
    g.fill();
    if (tile && fm.vis > 0.02) {
      const [cx, cy, a, b, th] = fm.hole;
      g.globalAlpha = fm.vis;
      g.translate(cx, cy);
      g.rotate(th * Math.PI / 180);
      g.translate(0, (M.faceDy || 0) * b);         // лицо сидит чуть ниже центра проёма, как в эталоне
      g.scale(fm.sq, 1);                          // сжатие проёма при повороте корпуса
      g.rotate(fit.rot * Math.PI / 180);
      const k = b / FACE.TILE_UNIT * M.faceFit * fit.s;
      g.scale(k, k);
      g.drawImage(tile, -FACE.TILE_W / 2 + fit.dx, -FACE.TILE_H / 2 + fit.dy);
    }
    g.restore();
  }
  const rec = imgs.get(n);
  if (rec && rec.ok) g.drawImage(rec.im, fm.ox, fm.oy, fm.w, fm.h);
  g.setTransform(1, 0, 0, 1, 0, 0);
  if (cap) drawCaption(g, cap);
}

function frameAt(st, tMs) {
  const seg = segOf(st), N = seg.end - seg.start + 1;
  return seg.start + (Math.floor(tMs / 1000 * M.fps) % N + N) % N;
}

let lastDrawn = -1;
function tick(now) {
  if (M && stickers.length) {
    const st = stickers[cur];
    const n = now < holdUntil ? segOf(st).cover : frameAt(st, now - playT0);
    const key = n + '|' + stamp;
    if (key !== lastDrawn) {
      drawFrame(vctx, st, n);
      for (const id of ['mL', 'mD']) {
        const c = $(id), g = c.getContext('2d');
        g.clearRect(0, 0, c.width, c.height);
        g.imageSmoothingQuality = 'high';
        g.drawImage(view, 0, 0, c.width, c.height);
      }
      lastDrawn = key;
    }
  }
  requestAnimationFrame(tick);
}
let stamp = 0;                      // меняется при любой правке, чтобы перерисовать тот же кадр
function touch() { stamp++; scheduleThumbs(); }

// ---------- лента ----------

function buildStrip() {
  const strip = $('strip');
  strip.innerHTML = '';
  stickers.forEach((st, i) => {
    if (i === 0) return;
    const t = document.createElement('div');
    t.className = 'tile'; t.dataset.i = i;
    const c = document.createElement('canvas'); c.width = c.height = 128;
    const d = document.createElement('div');
    t.append(c, d);
    t.onclick = () => select(i);
    strip.append(t);
  });
}
let thumbTimer = 0;
function scheduleThumbs() { clearTimeout(thumbTimer); thumbTimer = setTimeout(drawThumbs, 120); }
function drawThumbs() {
  document.querySelectorAll('#strip .tile').forEach(t => {
    const i = +t.dataset.i, st = stickers[i];
    drawFrame(octx, st, segOf(st).cover);
    const g = t.firstChild.getContext('2d');
    g.clearRect(0, 0, 128, 128);
    g.imageSmoothingQuality = 'high';
    g.drawImage(off, 0, 0, 128, 128);
    t.lastChild.textContent = st.capOn && st.cap ? st.cap : 'без подписи';
    t.classList.toggle('sel', i === cur);
  });
  $('btnKhimki').classList.toggle('sel', cur === 0);
}

async function select(i) {
  cur = i;
  const st = stickers[cur];
  $('cap').value = st.cap;
  $('capOn').checked = st.capOn;
  const order = M.energyOrder;
  $('segSel').max = order.length - 1;
  $('segSel').value = order.indexOf(st.seg);
  showSegInfo();
  drawThumbs();
  status('Загружаю отрезок танца...');
  await loadSeg(segOf(st));
  if (cur !== i || stickers[cur] !== st) return;  // пока грузилось, выбрали другой стикер
  if (!busy) trimCache([segOf(st)]);
  playT0 = performance.now();
  touch();
  status(tile ? 'Готово. Можно сохранять.' : 'Выберите селфи.');
}
function showSegInfo() {
  const st = stickers[cur], seg = segOf(st), order = M.energyOrder;
  const N = seg.end - seg.start + 1;
  $('segInfo').textContent = 'Отрезок ' + (order.indexOf(seg.id) + 1) + ' из ' + order.length + ': кадры эталона ' + seg.start + '-' + seg.end +
    ', ' + (N / M.fps).toFixed(2).replace('.', ',') + ' с, ' + N + ' кадров, ' + M.fps + ' кадров/с' + (seg.note ? '. ' + seg.note : '');
}

// ---------- селфи ----------

async function onFile(file) {
  if (!file) return;
  if (!/^image\/(jpeg|png)$/.test(file.type)) { status('Нужен файл JPG или PNG.'); return; }
  status('Ищу лицо на фото...');
  try {
    photo = await FACE.loadPhoto(file);
    let faces = [];
    try { faces = await FACE.detect(photo); } catch (e) { console.warn(e); }
    let face = null;
    if (faces.length === 1) face = faces[0];
    else face = await pickFace(photo, faces);
    if (!face) { status('Лицо не выбрано.'); return; }
    setFace(face);
    $('selfieInfo').textContent = 'Фото ' + photo.width + '×' + photo.height + (faces.length === 1 ? ', лицо найдено' : ', область выбрана вручную');
  } catch (e) {
    console.error(e);
    status('Не удалось открыть фото: ' + e.message);
  }
}
function setFace(face) {
  tile = FACE.makeTile(photo, face);
  Object.assign(fit, { dx: 0, dy: 0, s: 1, rot: 0 });
  $('fitS').value = 100; $('fitR').value = 0;
  $('hint0').style.display = 'none';
  $('btnPack').disabled = $('btnOne').disabled = false;
  holdUntil = performance.now() + 1500;
  touch();
  status(phone ? 'Готово. Нажмите «Сделать весь стикерпак».' : 'Готово. Лицо можно подвинуть прямо на ёлке мышью - посадка применится ко всем стикерам.');
}

// Ручной выбор лица: щелчок по найденному лицу или овал, который двигают и масштабируют колесом.
function pickFace(ph, faces) {
  return new Promise(resolve => {
    const dlg = $('dlg'), c = $('pick'), g = c.getContext('2d');
    const k = Math.min(1, 900 / ph.width, 620 / ph.height);
    c.width = Math.round(ph.width * k); c.height = Math.round(ph.height * k);
    $('dlgTitle').textContent = faces.length > 1 ? 'На фото несколько лиц' : 'Лицо не нашлось само';
    $('dlgText').textContent = faces.length > 1
      ? 'Щёлкните по нужному лицу. Или поставьте овал сами: щелчок - центр, колесо мыши - размер.'
      : 'Поставьте овал на лицо: щелчок или перетаскивание - центр, колесо мыши - размер. Овал - от бровей до подбородка.';
    let man = { x: ph.width / 2, y: ph.height / 2, u: Math.min(ph.width, ph.height) * 0.22, on: faces.length === 0 };
    let chosen = null;
    const draw = () => {
      g.drawImage(ph, 0, 0, c.width, c.height);
      g.lineWidth = 3;
      faces.forEach((f, i) => {
        g.strokeStyle = chosen === i ? '#6f8cff' : '#ffffff';
        g.strokeRect(f.box[0] * k, f.box[1] * k, (f.box[2] - f.box[0]) * k, (f.box[3] - f.box[1]) * k);
      });
      if (man.on) {
        g.strokeStyle = '#6f8cff';
        g.beginPath(); g.ellipse(man.x * k, man.y * k, man.u * 0.76 * k, man.u * k, 0, 0, Math.PI * 2); g.stroke();
      }
    };
    const pos = e => { const r = c.getBoundingClientRect(); return [(e.clientX - r.left) / r.width * ph.width, (e.clientY - r.top) / r.height * ph.height]; };
    let down = false;
    c.onpointerdown = e => {
      const [x, y] = pos(e);
      const hit = faces.findIndex(f => x >= f.box[0] && x <= f.box[2] && y >= f.box[1] && y <= f.box[3]);
      if (hit >= 0 && !man.on) { chosen = hit; draw(); return; }
      chosen = null; man.on = true; man.x = x; man.y = y; down = true; c.setPointerCapture(e.pointerId); draw();
    };
    c.onpointermove = e => { if (down) { [man.x, man.y] = pos(e); draw(); } };
    c.onpointerup = () => { down = false; };
    c.onwheel = e => { e.preventDefault(); man.on = true; chosen = null; man.u = Math.max(12, man.u * (e.deltaY < 0 ? 1.06 : 0.94)); draw(); };
    const done = v => { dlg.close(); resolve(v); };
    $('dlgOk').onclick = () => done(chosen !== null ? faces[chosen] : (man.on ? FACE.manualFace(man.x, man.y, man.u) : null));
    $('dlgCancel').onclick = () => done(null);
    draw();
    window.__pick = { faces: faces.map(f => f.box), k };      // для авторских проверок
    dlg.showModal();
  });
}

// ---------- посадка ----------

function initFit() {
  let drag = null;
  // на телефоне и при любом касании пальцем лицо не двигается: касание сцены листает страницу
  view.onpointerdown = e => { if (!tile || phone || e.pointerType === 'touch') return; drag = [e.clientX, e.clientY]; view.classList.add('drag'); view.setPointerCapture(e.pointerId); holdUntil = performance.now() + 60000; touch(); };
  view.onpointermove = e => {
    if (!drag) return;
    const st = stickers[cur], seg = segOf(st), fm = M.frame[seg.cover];
    const cap = st.capOn ? fitCaption(vctx, st.cap) : null;
    const L = layout(seg, cap);
    const k = L.S * fm.hole[3] / FACE.TILE_UNIT * M.faceFit * fit.s;
    const a = -(fm.hole[4] + fit.rot) * Math.PI / 180;
    const cs = SIZE / view.getBoundingClientRect().width;       // холст может быть показан мельче 512 пикселей
    const dx = (e.clientX - drag[0]) * cs / k, dy = (e.clientY - drag[1]) * cs / k;
    fit.dx += (dx * Math.cos(a) - dy * Math.sin(a)) / Math.max(0.3, fm.sq);
    fit.dy += dx * Math.sin(a) + dy * Math.cos(a);
    fit.dx = Math.max(-150, Math.min(150, fit.dx)); fit.dy = Math.max(-190, Math.min(190, fit.dy));
    drag = [e.clientX, e.clientY];
    touch();
  };
  const up = () => { if (drag) { drag = null; view.classList.remove('drag'); holdUntil = performance.now() + 1200; } };
  view.onpointerup = up; view.onpointercancel = up;
  view.onwheel = e => { if (!tile) return; e.preventDefault(); fit.s = Math.max(0.6, Math.min(1.8, fit.s * (e.deltaY < 0 ? 1.04 : 0.96))); $('fitS').value = Math.round(fit.s * 100); holdUntil = performance.now() + 1200; touch(); };
  $('fitS').oninput = e => { fit.s = e.target.value / 100; holdUntil = performance.now() + 1200; touch(); };
  $('fitR').oninput = e => { fit.rot = +e.target.value; holdUntil = performance.now() + 1200; touch(); };
  $('fitReset').onclick = () => { Object.assign(fit, { dx: 0, dy: 0, s: 1, rot: 0 }); $('fitS').value = 100; $('fitR').value = 0; holdUntil = performance.now() + 1200; touch(); };
}

// ---------- сохранение ----------

const HOWTO = [
  'Откройте в Telegram бота @Stickers: https://t.me/Stickers',
  'Отправьте боту команду /newvideo. Именно её: после /newpack бот ждёт картинки и на файл .webm отвечает «Invalid file type».',
  'Бот спросит название набора - отправьте его обычным текстом, например: Ёлка из Химок. Файл на этом шаге отправлять рано.',
  'Отправьте первый стикер .webm как файл (скрепка - «Файл»), не как видео.',
  'Бот попросит эмодзи для стикера - отправьте любой подходящий.',
  'Так же отправьте остальные стикеры: файл, затем эмодзи.',
  'Отправьте /publish и ответьте на вопросы бота: значок набора можно пропустить, короткое имя для ссылки - латиницей.'];

function setBusy(b, frac) {
  busy = b;
  for (const id of ['btnPack', 'btnOne', 'btnSelfie']) $(id).disabled = b || (!tile && id !== 'btnSelfie') || (id !== 'btnSelfie' && !(sup && sup.vp9));
  $('bar').style.display = b ? 'block' : 'none';
  if (frac !== undefined) $('bar').firstChild.style.width = Math.round(frac * 100) + '%';
}

function download(name, bytes, type) {
  const url = URL.createObjectURL(new Blob([bytes], { type }));
  const a = document.createElement('a');
  a.href = url; a.download = name;
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 120000);
}
const fileOf = r => new File([r.bytes], r.name, { type: 'video/webm' });

async function shareFiles(list) {
  try {
    await navigator.share({ files: list.map(fileOf) });
    status('Готово. Теперь добавьте стикеры в Telegram - шаги ниже.');
  } catch (e) {
    if (e && e.name === 'AbortError') return;             // меню закрыли сами
    shareBroken = true; showResults();
    status('Меню телефона не открылось (' + (e && e.name || 'ошибка') + '). Скачайте стикеры кнопками «Скачать».');
  }
}
async function downloadAll() {
  for (const r of results) { download(r.name, r.bytes, 'video/webm'); await new Promise(z => setTimeout(z, 600)); }
  status('Файлы отправлены на скачивание - ищите их в папке «Загрузки».');
}

function showResults() {
  const box = $('results');
  box.innerHTML = '';
  const many = results.length > 1;
  const share = shareOK && !shareBroken;
  const dl = !phone || !share || !sharePrimary;            // там, где всё сохраняет меню телефона, «Скачать» не показываем
  results.forEach(r => {
    const row = document.createElement('div'); row.className = 'res';
    const nm = document.createElement('span'); nm.textContent = r.name + ' - ' + (r.bytes.length / 1024).toFixed(0) + ' КБ';
    row.append(nm);
    if (share) {
      const b2 = document.createElement('button'); b2.textContent = sharePrimary ? 'Сохранить' : 'Отправить'; b2.dataset.act = 'share';
      b2.title = 'Открыть меню «Поделиться»: сохранить в файлы или отправить в Telegram';
      b2.onclick = () => shareFiles([r]);
      row.append(b2);
    }
    if (dl) {
      const b1 = document.createElement('button'); b1.textContent = 'Скачать'; b1.dataset.act = 'dl';
      b1.onclick = () => download(r.name, r.bytes, 'video/webm');
      row.append(b1);
    }
    box.append(row);
  });
  $('btnZip').hidden = phone || !many;                     // на телефоне архив только мешает: его ещё надо распаковать
  const sa = $('btnShareAll'), da = $('btnAll');
  sa.hidden = !(phone && share && many);
  da.hidden = !(phone && dl && many);
  sa.textContent = sharePrimary ? 'Сохранить все стикеры' : 'Отправить все стикеры';
  sa.classList.toggle('main', sharePrimary);
  da.classList.toggle('main', !(share && sharePrimary));
  sa.parentNode.prepend(share && sharePrimary ? sa : da);      // главная кнопка - первой
  let note = 'Файлы сохраняются в папку «Загрузки».', help = '';
  if (phone && share && sharePrimary) {
    note = 'Нажмите «Сохранить' + (many ? ' все стикеры' : '') + '» - откроется меню телефона. Выберите в нём «Сохранить в Файлы»: оттуда стикеры прикрепляются боту как файлы.';
    help = 'Если меню не открывается - откройте эту страницу в Safari или Chrome и соберите стикеры там.';
  } else if (phone) {
    note = 'Нажмите «Скачать' + (many ? ' все файлы' : '') + '» - стикеры попадут в папку «Загрузки» телефона.' +
      (many ? ' Если браузер спросит, можно ли скачать несколько файлов, - разрешите.' : '');
    help = inApp ? 'Страница открыта внутри приложения, здесь файлы могут не скачаться. Тогда откройте её в Chrome или Safari - подсказка вверху страницы.'
      : 'Если скачивание не начинается - откройте эту страницу в Chrome или Safari.';
  }
  $('resNote').textContent = note;
  $('resHelp').textContent = help;
  $('resPanel').hidden = !results.length;
}
function zipAll() {
  const txt = 'Стикеры «Ёлка из Химок»\r\n\r\nКак добавить в Telegram:\r\n' + HOWTO.map((t, i) => (i + 1) + '. ' + t).join('\r\n') +
    '\r\n\r\nФайлы: WebM VP9 с прозрачностью, 512x512, до 3 секунд, без звука, до 256 КБ.\r\n';
  const files = results.map(r => ({ name: r.name, bytes: r.bytes }));
  files.push({ name: 'КАК ДОБАВИТЬ В TELEGRAM.txt', bytes: new TextEncoder().encode('\ufeff' + txt) });
  download('Ёлка из Химок - стикеры.zip', zipStore(files), 'application/zip');
}

// Если кодировщик телефона пропустил кадр, он заменён повтором соседнего - пишем об этом, чтобы было видно на снимке экрана.
function fixNote(s) {
  const a = [];
  if (s.lostColor && s.lostColor.length) a.push('цвет ' + s.lostColor.join(', '));
  if (s.lostAlpha && s.lostAlpha.length) a.push('прозрачность ' + s.lostAlpha.join(', '));
  return (a.length ? '; кодировщик пропустил кадр (' + a.join('; ') + ') - вместо него повторён соседний' : '') + (s.noBoost ? '; первый кадр без перенастройки' : '');
}

async function exportSticker(st, name, onProgress) {
  const seg = segOf(st);
  const fr = framesOf(seg);
  fr.forEach(n => pinned.add(n));
  let r;
  try {
    await loadSeg(seg);
    r = await ENC.encodeSticker(fr.length, i => {
      const n = fr[i];
      if (!(imgs.has(n) && imgs.get(n).ok)) throw new Error('кадр ' + n + ' не загружен');   // без костюма кадр не кодируем
      drawFrame(octx, st, n);
      return octx.getImageData(0, 0, SIZE, SIZE).data;
    }, SIZE, SIZE, M.fps, 240000, {}, onProgress);
  } finally { pinned.clear(); }
  const s = r.stats;
  const kb = (s.bytes / 1024).toFixed(1).replace('.', ',') + ' КБ';
  if (r.ok) log('✔ ' + name + '.webm - ' + kb + ', ' + s.frames + ' кадров, ' + s.duration.toFixed(2).replace('.', ',') + ' с, VP9 ' + s.width + '×' + s.height +
    ', прозрачность проверена декодированием (' + (s.totalMs / 1000).toFixed(1).replace('.', ',') + ' с)' + fixNote(s), 'ok');
  else log('✘ ' + name + ' - файл не прошёл проверку (' + kb + ')', 'bad');
  return { name: name + '.webm', bytes: r.bytes, stats: s, ok: r.ok };
}

const fileName = (st, i) => (i ? String(i).padStart(2, '0') + ' ' : '') + ((st.capOn && st.cap) ? st.cap : (i ? 'без подписи' : 'Как в Химках'));
const safe = s => s.replace(/[\\/:*?"<>|]/g, '_').trim() || 'стикер';

async function saveOne() {
  if (busy || !tile) return;
  setBusy(true, 0);
  status('Кодирую стикер и проверяю файл...');
  let msg = '';
  try {
    const r = await exportSticker(stickers[cur], safe(fileName(stickers[cur], cur)), f => setBusy(true, f));
    if (r.ok) {
      results.length = 0; results.push(r); showResults();
      if (!phone) download(r.name, r.bytes, 'video/webm');
      msg = phone ? 'Стикер готов. Осталось сохранить его - кнопка в блоке «Готовые стикеры».' : 'Стикер скачан: ' + r.name;
    } else msg = 'Файл не прошёл проверку.';
  } catch (e) { msg = 'Ошибка: ' + e.message; log('✘ ' + e.message, 'bad'); }
  setBusy(false);
  await select(cur);
  status(msg);
  toResults();
}

async function savePack() {
  if (busy || !tile) return;
  setBusy(true, 0);
  const t0 = performance.now();
  let msg = '';
  try {
    const got = [];
    const total = stickers.length - 1;
    for (let i = 1; i < stickers.length; i++) {
      status('Стикер ' + i + ' из ' + total + ': кодирую и проверяю...');
      const r = await exportSticker(stickers[i], safe(fileName(stickers[i], i)), f => setBusy(true, (i - 1 + f) / total));
      if (r.ok) got.push(r);
      trimCache([]);
    }
    results.length = 0; results.push(...got); showResults();
    const sec = ((performance.now() - t0) / 1000).toFixed(0);
    if (got.length && !phone) zipAll();
    msg = 'Набор готов: ' + got.length + ' из ' + total + ' за ' + sec + ' с. ' + (phone ? 'Осталось сохранить стикеры - кнопка в блоке «Готовые стикеры».' : 'Архив скачан, отдельные файлы - в списке ниже.');
  } catch (e) { msg = 'Ошибка: ' + e.message; log('✘ ' + e.message, 'bad'); }
  setBusy(false);
  await select(cur);
  status(msg);
  toResults();
}
// на телефоне список готовых стикеров ниже экрана - подводим к нему сами
function toResults() { if (phone && results.length) $('resPanel').scrollIntoView({ behavior: 'smooth', block: 'start' }); }

// Подсказка для окна внутри приложения: как открыть страницу в настоящем браузере.
function initInApp() {
  if (!(phone && inApp && !shareOK)) return;
  const here = location.origin + location.pathname;
  $('inapp').hidden = false;
  $('btnCopyLink').onclick = async () => {
    const box = $('linkBox');
    box.hidden = false; box.value = here;
    let ok = false;
    try { await navigator.clipboard.writeText(here); ok = true; } catch (e) {}
    if (!ok) { box.focus(); box.select(); box.setSelectionRange(0, here.length); try { ok = document.execCommand('copy'); } catch (e) {} }
    $('inappMsg').textContent = ok ? 'Ссылка скопирована. Откройте Chrome или Safari и вставьте её в адресную строку.'
      : 'Скопируйте ссылку из поля выше и вставьте её в адресную строку Chrome или Safari.';
  };
}

// ---------- запуск ----------

async function main() {
  M = await (await fetch(PACK + '/manifest.json')).json();
  await document.fonts.load('40px "Russo One"');
  stickers = [{ seg: M.khimki, cap: '', capOn: false }].concat(M.stickers.map(s => ({ seg: s.seg, cap: s.cap, capOn: true })));
  buildStrip();
  await Promise.all(M.segments.map(s => loadImg(s.cover)));
  initFit();
  $('btnSelfie').onclick = () => $('file').click();
  $('file').onchange = e => { onFile(e.target.files[0]); e.target.value = ''; };
  $('btnKhimki').onclick = () => { stickers[0] = { seg: M.khimki, cap: '', capOn: false }; select(0); };
  $('cap').oninput = e => { const st = stickers[cur]; st.cap = e.target.value; if (st.cap && !st.capOn) { st.capOn = true; $('capOn').checked = true; } touch(); };
  $('capOn').onchange = e => { stickers[cur].capOn = e.target.checked; touch(); };
  $('segSel').oninput = async e => { stickers[cur].seg = M.energyOrder[+e.target.value]; await select(cur); };
  document.querySelectorAll('[data-bg]').forEach(b => b.onclick = () => {
    $('stage').className = 'bg-' + b.dataset.bg;
    document.querySelectorAll('[data-bg]').forEach(x => x.classList.toggle('sel', x === b));
  });
  $('btnOne').onclick = saveOne;
  $('btnPack').onclick = savePack;
  $('btnZip').onclick = zipAll;
  $('btnShareAll').onclick = () => shareFiles(results);
  $('btnAll').onclick = downloadAll;
  if (phone) {
    document.documentElement.classList.add('phone');
    $('btnPack').textContent = 'Сделать весь стикерпак';
    $('btnOne').textContent = 'Сделать этот стикер';
  }
  initInApp();
  $('howto').innerHTML = '';
  HOWTO.forEach(t => { const li = document.createElement('li'); li.textContent = t; $('howto').append(li); });
  sup = await ENC.support();
  if (!sup.vp9) {
    $('noenc').hidden = false;
    $('noenc').textContent = 'Этот браузер не умеет кодировать видеостикеры (нет встроенного кодировщика VP9). Примерить ёлку можно, но чтобы скачать стикеры, откройте страницу в Chrome или Edge - на компьютере или на Android.';
  }
  requestAnimationFrame(tick);
  FACE.init().catch(e => console.warn('face init', e));
  await select(Math.min(1, stickers.length - 1));
  status('Выберите селфи.');
  // для авторских проверок
  const b64 = u8 => { let s = ''; for (let i = 0; i < u8.length; i += 32768) s += String.fromCharCode.apply(null, u8.subarray(i, i + 32768)); return btoa(s); };
  let lastFrames = null;
  window.__proto = { sup, M, stickers, fit, hasTile: () => !!tile,
    layoutOf: i => { const st = stickers[i]; const cap = st.capOn ? fitCaption(octx, st.cap) : null; return layout(segOf(st), cap); },
    render: async i => { const st = stickers[i], seg = segOf(st); await loadSeg(seg); lastFrames = framesOf(seg).map(n => { drawFrame(octx, st, n); return octx.getImageData(0, 0, SIZE, SIZE).data; }); return lastFrames.length; },
    frame: k => b64(new Uint8Array(lastFrames[k].buffer)),
    encode: async (i, opt) => { const st = stickers[i], seg = segOf(st), fr = framesOf(seg); await loadSeg(seg); const t = performance.now();
      const r = await ENC.encodeSticker(fr.length, k => { drawFrame(octx, st, fr[k]); return octx.getImageData(0, 0, SIZE, SIZE).data; }, SIZE, SIZE, M.fps, 240000, opt || {});
      r.stats.allMs = Math.round(performance.now() - t); if (performance.memory) r.stats.jsHeapMB = +(performance.memory.usedJSHeapSize / 1048576).toFixed(1);
      return { stats: r.stats, b64: b64(r.bytes) }; },
    results: () => results.map(r => ({ name: r.name, ok: r.ok, stats: r.stats, b64: b64(r.bytes) })) };
  window.__app = { M, stickers, fit, select, onFile, drawFrame, off, octx, exportSticker, savePack, saveOne, loadSeg, segById, zipBytes: () => null, env: { phone, inApp, shareOK, sharePrimary, isIOS, isAndroid },
    setTile: t => { tile = t; touch(); },
    detectURL: async u => { const im = new Image(); im.src = u; await im.decode(); const c = document.createElement('canvas'); c.width = im.width; c.height = im.height;
      c.getContext('2d').drawImage(im, 0, 0); const f = await FACE.detect(c); return f.map(x => ({ r: x.r, O: x.O, unit: x.unit, box: x.box })); },
    renderOne: async (i, n) => { await loadImg(n); await imgs.get(n).im.decode().catch(() => {}); drawFrame(octx, stickers[i], n);
      const u = off.toDataURL('image/png'); if (framesOf(segOf(stickers[i])).length > 120) { imgs.get(n).im.src = ''; imgs.delete(n); } return u; }, tileURL: () => tile ? tile.toDataURL('image/png') : null,
    layoutOf: i => { const st = stickers[i]; const cap = st.capOn ? fitCaption(octx, st.cap) : null; return Object.assign({ cap }, layout(segOf(st), cap)); }, state: () => ({ cur, busy, hasTile: !!tile, results: results.length }) };
}
main().catch(e => { console.error(e); status('Ошибка запуска: ' + e.message); });
