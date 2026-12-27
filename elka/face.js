// Разметка лица на селфи (MediaPipe FaceLandmarker, всё локально) и подготовка «плитки» лица.
// Плитка 320x400: центр проёма в (160, 200), полувысота проёма = 100 пикселей; глаза на 42 пикселя выше центра.

export const TILE_W = 320, TILE_H = 400, TILE_UNIT = 100;
const EYE_UP = 0.42;
// контур лица в разметке MediaPipe (FACEMESH_FACE_OVAL), по кругу
const OVAL = [10, 338, 297, 332, 284, 251, 389, 356, 454, 323, 361, 288, 397, 365, 379, 378, 400, 377, 152, 148, 176, 149, 150, 136, 172, 58, 132, 93, 234, 127, 162, 21, 54, 103, 67, 109];

let ready = null;
let landmarker = null;

export function init() {
  if (!ready) ready = (async () => {
    const V = await import('./lib/vision_bundle.mjs');
    const files = await V.FilesetResolver.forVisionTasks(new URL('./lib/wasm', document.baseURI).href);
    landmarker = await V.FaceLandmarker.createFromOptions(files, {
      baseOptions: { modelAssetPath: new URL('./lib/face_landmarker.task', document.baseURI).href, delegate: 'CPU' },
      runningMode: 'IMAGE', numFaces: 6, minFaceDetectionConfidence: 0.4, minFacePresenceConfidence: 0.4 });
  })();
  return ready;
}

// Файл JPG/PNG -> картинка с учётом поворота EXIF, не больше 2000 пикселей по длинной стороне.
export async function loadPhoto(file) {
  const bmp = await createImageBitmap(file, { imageOrientation: 'from-image' });
  const k = Math.min(1, 2000 / Math.max(bmp.width, bmp.height));
  const c = document.createElement('canvas');
  c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
  const g = c.getContext('2d');
  g.imageSmoothingQuality = 'high';
  g.drawImage(bmp, 0, 0, c.width, c.height);
  bmp.close();
  return c;
}

// Все лица на фото: опорные точки в пикселях картинки.
export async function detect(photo) {
  await init();
  const res = landmarker.detect(photo);
  const out = [];
  for (const lm of (res.faceLandmarks || [])) {
    const P = i => [lm[i].x * photo.width, lm[i].y * photo.height];
    const eyeR = P(33), eyeL = P(263), brow = P(9), fore = P(151), chin = P(152), cl = P(234), cr = P(454), top = P(10);
    // ось лица: вправо вдоль линии глаз, вниз - перпендикуляр
    let rx = eyeL[0] - eyeR[0], ry = eyeL[1] - eyeR[1];
    const rl = Math.hypot(rx, ry) || 1; rx /= rl; ry /= rl;
    const dx = -ry, dy = rx;
    // Посадка как в эталоне: край капюшона идёт сразу над бровями, подбородок - у нижнего края проёма.
    // Линия глаз стоит на 0,42 полувысоты выше центра проёма, подбородок - на 1,0 ниже.
    const E = [(eyeR[0] + eyeL[0]) / 2, (eyeR[1] + eyeL[1]) / 2];
    const D = (chin[0] - E[0]) * dx + (chin[1] - E[1]) * dy;
    const unit = D / (EYE_UP + 1.0);
    // центр - на оси лица (через середину между глазами), а не на подбородке: при повороте головы подбородок уходит вбок
    const O = [E[0] + dx * unit * EYE_UP, E[1] + dy * unit * EYE_UP];
    // голова повёрнута вбок: по горизонтали центр - середина видимого контура лица, иначе пол-проёма останется пустым
    const ov = OVAL.map(P).map(p => (p[0] - E[0]) * rx + (p[1] - E[1]) * ry);
    const mid = (Math.min(...ov) + Math.max(...ov)) / 2;
    O[0] += rx * mid; O[1] += ry * mid;
    const xs = [cl[0], cr[0], top[0], chin[0]], ys = [cl[1], cr[1], top[1], chin[1]];
    out.push({ O, r: [rx, ry], d: [dx, dy], unit, oval: OVAL.map(P),
      box: [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)] });
  }
  out.sort((a, b) => (b.box[2] - b.box[0]) - (a.box[2] - a.box[0]));
  return out;
}

// Ручной выбор: центр и полувысота овала на фото, без поворота.
export function manualFace(cx, cy, unit) {
  return { O: [cx, cy], r: [1, 0], d: [0, 1], unit, box: [cx - unit, cy - unit * 1.3, cx + unit, cy + unit * 1.3] };
}

// Плитка лица: выровненная и приведённая к единому масштабу вырезка.
export function makeTile(photo, face) {
  const c = document.createElement('canvas');
  c.width = TILE_W; c.height = TILE_H;
  const g = c.getContext('2d');
  g.imageSmoothingQuality = 'high';
  const k = TILE_UNIT / face.unit;
  const [rx, ry] = face.r, [dx, dy] = face.d, [ox, oy] = face.O;
  // при сильном уменьшении - сначала промежуточная уменьшенная копия (чище, чем один шаг)
  let src = photo, pre = 1;
  if (k < 0.5) {
    pre = Math.max(k * 2, 0.05);
    const t = document.createElement('canvas');
    t.width = Math.max(1, Math.round(photo.width * pre)); t.height = Math.max(1, Math.round(photo.height * pre));
    const tg = t.getContext('2d');
    tg.imageSmoothingQuality = 'high';
    tg.drawImage(photo, 0, 0, t.width, t.height);
    src = t;
  }
  const kk = k / pre;
  g.setTransform(kk * rx, kk * dx, kk * ry, kk * dy,
    TILE_W / 2 - k * (ox * rx + oy * ry), TILE_H / 2 - k * (ox * dx + oy * dy));
  g.drawImage(src, 0, 0);
  // Мягкая маска по контуру лица: фон селфи, волосы и шея в проём не попадают, вокруг лица остаётся тень капюшона.
  const m = document.createElement('canvas');
  m.width = TILE_W; m.height = TILE_H;
  const mg = m.getContext('2d');
  mg.filter = 'blur(5px)';
  mg.fillStyle = '#000';
  mg.beginPath();
  if (face.oval) {
    const T = p => [TILE_W / 2 + k * ((p[0] - ox) * rx + (p[1] - oy) * ry), TILE_H / 2 + k * ((p[0] - ox) * dx + (p[1] - oy) * dy)];
    const pts = face.oval.map(T);
    const cx = pts.reduce((a, p) => a + p[0], 0) / pts.length, cy = pts.reduce((a, p) => a + p[1], 0) / pts.length;
    pts.forEach((p, i) => { const x = cx + (p[0] - cx) * 1.03, y = cy + (p[1] - cy) * 1.03; i ? mg.lineTo(x, y) : mg.moveTo(x, y); });
    mg.closePath();
  } else {
    mg.ellipse(TILE_W / 2, TILE_H / 2 - 12, TILE_UNIT * 0.86, TILE_UNIT * 1.16, 0, 0, Math.PI * 2);   // ручной овал: без разметки
  }
  mg.fill();
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.globalCompositeOperation = 'destination-in';
  g.drawImage(m, 0, 0);
  g.globalCompositeOperation = 'source-over';
  return c;
}
