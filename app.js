// Страница-резюме Slava Po: рисованный персонаж в каждом разделе, реплики, реакции на клик; версия (igaming/gamedev/indiestone/ai/it) задана сборкой, язык EN/RU - кнопкой.
const sleep = ms => new Promise(r => setTimeout(r, ms));
const pick = (arr, not) => { const a = arr.length > 1 ? arr.filter(x => x !== not) : arr; return a[Math.floor(Math.random() * a.length)]; };

// Что говорит персонаж при появлении раздела (по версиям) и как реагирует на клик (случайно, без повтора подряд).
// Каждая реплика - пара [английский, русский]. Реакция: face - кадр лица, move - 'wave' | 'once' | 'hold', say - реплика.
const SCRIPT = {
  hero: {
    lines: { igaming: [["Hi! I'm Slava Po.", "Привет! Я Слава По."], ["Poker pro since 2009, Ethereum dev since 2017.", "В покере с 2009-го, в Ethereum с 2017-го."], ["Scroll down - I'll show you around.", "Листай вниз - я всё покажу."]],
             gamedev: [["Hi! I'm Slava Po.", "Привет! Я Слава По."], ["Game designer. I build with AI.", "Геймдизайнер. Строю игры с ИИ."], ["My Railroader mod has {subs} subscribers. All aboard!", "У моего мода Railroader {subs_ru} подписчиков. Все на борт!"]],
             ai: [["Hi! I'm Slava Po.", "Привет! Я Слава По."], ["I build products with AI - and show others how.", "Делаю продукты на ИИ - и показываю, как это делать."], ["Scroll down - I'll show you what I can do.", "Листай вниз - покажу, что умею."]],
             it: [["Hello! I'm Slava Po.", "Здравствуйте! Я Слава По."], ["I solve IT tasks for organizations.", "Решаю ИТ-задачи организаций."], ["Scroll down - here's what I can do.", "Листайте вниз - покажу, что умею."]],
             indiestone: [["Hi, Indie Stone! I'm Slava Po.", "Привет, Indie Stone! Я Слава По."], ["I made Railroader - trains for Project Zomboid.", "Я сделал Railroader - поезда для Project Zomboid."], ["Now I'd love to work on the game itself.", "Теперь хочу работать над самой игрой."]] },
    end: 'wink',
    react: [{ face: 'laugh', move: 'wave' }, { face: 'wink', move: 'wave', say: ["Yep, that's me. Drawn, but accurate.", "Да, это я. Нарисованный, но похож."] },
            { face: 'talk', say: ["Psst - there's a Russian version up top.", "Пс-с - наверху есть английская версия."] }, { face: 'laugh', say: ["Careful, I'm ticklish.", "Осторожно, я боюсь щекотки."] },
            { face: 'blink', move: 'wave', say: ["Still here. Still waving.", "Я всё ещё тут. Всё ещё машу."] }],
  },
  poker: {
    lines: { igaming: [["Macau, 2011. First place.", "Макао, 2011-й. Первое место."], ["Fifteen years at the tables taught me how players think.", "Пятнадцать лет за столами научили меня, как думают игроки."]],
             gamedev: [["On the side: fifteen years of poker.", "А ещё - пятнадцать лет покера."], ["Great training in why players come back.", "Отличная школа того, почему игроки возвращаются."]] },
    end: 'smirk',
    react: [{ face: 'smirk', say: ["I'd still call.", "Я бы всё равно заколлировал."] }, { face: 'smirk', move: 'once', say: ["Shuffling chips is a lifestyle.", "Перебирать фишки - образ жизни."] },
            { face: 'talk', say: ["Variance is temporary. Edge is forever.", "Дисперсия временна. Преимущество - навсегда."] }, { face: 'blink', move: 'once' },
            { face: 'smirk', say: ["Nice try reading me.", "Неплохая попытка меня прочитать."] }],
  },
  coach: {
    lines: { igaming: [["I coached Spin & Go for VPluse.", "Я тренировал Spin & Go в VPluse."], ["Dozens of students - and the school's fund backed my game.", "Десятки учеников - и фонд школы ставил на мою игру."]],
             gamedev: [["Teaching players is onboarding.", "Учить игроков - это и есть онбординг."], ["I've done it for poker pros and for Ethereum devs.", "Я делал это для покеристов и для Ethereum-разработчиков."]] },
    end: 'base',
    react: [{ face: 'thinking', say: ["Let me draw that range for you…", "Сейчас нарисую тебе этот диапазон…"] }, { face: 'talk', move: 'once', say: ["Question from the back row?", "Вопрос с задней парты?"] },
            { face: 'thinking' }, { face: 'talk', move: 'once', say: ["Key point: fold the ego, not the hand.", "Главное: сбрасывай эго, а не руку."] }],
  },
  bangkok: {
    lines: { igaming: [["Bangkok, 2018: RNG math for casino games.", "Бангкок, 2018-й: RNG-математика для казино-игр."], ["Pull the reels - they land on my stack.", "Крути барабаны - выпадет мой стек."]],
             gamedev: [["Unity, C++, JavaScript - production code for casino games.", "Unity, C++, JavaScript - боевой код для казино-игр."], ["Pull the lever!", "Дёргай рычаг!"]] },
    end: 'surprised',
    react: [{ face: 'surprised', move: 'once', slot: true, say: ["Jackpot! Well… a skill set.", "Джекпот! Ну… набор навыков."] }, { face: 'surprised', move: 'once', slot: true },
            { face: 'talk', move: 'once', slot: true, say: ["Provably not rigged.", "Доказуемо честно."] }, { face: 'blink', move: 'once', slot: true }],
  },
  crypto: {
    lines: { igaming: [["Ethereum since 2017.", "Ethereum с 2017-го."], ["I taught ~100 developers and built a chat of 830.", "Выучил ~100 разработчиков и собрал чат на 830 человек."]],
             gamedev: [["Web3 since 2017: contracts, tokens, a whole school.", "Web3 с 2017-го: контракты, токены, целая школа."], ["Smart contracts were my first love.", "Смарт-контракты - моя первая любовь."]] },
    end: 'wink',
    react: [{ face: 'wink', toss: true, say: ["Ethereum since 2017. Still flipping.", "Ethereum с 2017-го. Всё ещё подбрасываю."] }, { face: 'talk', toss: true, say: ["Not financial advice. Just a coin flip.", "Не финансовый совет. Просто монетка."] },
            { face: 'wink', toss: true }, { face: 'talk', toss: true, say: ["Gas fees? I remember 2017.", "Комиссии за газ? Я помню 2017-й."] }, { face: 'talk', toss: true, say: ["Heads - we talk. Tails - we also talk.", "Орёл - созвонимся. Решка - тоже созвонимся."] }],
  },
  pokrix: {
    lines: { igaming: [["Pokrix: my own game.", "Pokrix - моя собственная игра."], ["Poker hands, falling like blocks. Try it!", "Покерные комбинации падают, как блоки. Попробуй!"]],
             gamedev: [["Pokrix: a mechanic I invented.", "Pokrix - механика, которую я придумал."], ["Poker meets falling blocks. Press play!", "Покер встречает падающие блоки. Жми «Играть»!"]] },
    end: 'focused',
    react: [{ face: 'focused', move: 'wave', say: ["Royal flush incoming…", "Сейчас будет роял-флеш…"] }, { face: 'talk', move: 'wave', say: ["One more game. Just one.", "Ещё одну партию. Только одну."] },
            { face: 'focused', move: 'wave' }, { face: 'talk', say: ["Beat my high score, then we talk salary.", "Побей мой рекорд - потом обсудим зарплату."] },
            { face: 'focused', move: 'wave', say: ["Left, left, drop!", "Влево, влево, вниз!"] }],
  },
  unicorn: {
    lines: { igaming: [["2018: I co-founded UnicornGO.", "2018-й: я сооснователь UnicornGO."], ["NFT unicorns - three years before NFTs were cool.", "NFT-единороги - за три года до моды на NFT."]],
             gamedev: [["UnicornGO: I was CTO and game designer.", "UnicornGO: я был CTO и геймдизайнером."], ["Breeding, trading, smart contracts - giddy-up!", "Разведение, торговля, смарт-контракты - н-но!"]] },
    end: 'laugh',
    react: [{ face: 'laugh', move: 'wave', run: true, say: ["Giddy-up!", "Н-но, поехали!"] }, { face: 'talk', run: true, say: ["She's faster than she looks.", "Она быстрее, чем кажется."] },
            { face: 'laugh', move: 'wave', run: true }, { face: 'talk', run: true, say: ["Legendary rarity, obviously.", "Легендарная редкость, разумеется."] },
            { face: 'laugh', run: true, say: ["Wheee!", "Уи-и-и!"] }],
  },
  travel: {
    lines: { igaming: [["Off the clock I travel the hard way.", "После работы я путешествую по-сложному."], ["500 km by pedal kayak. 200 km on rollerblades.", "500 км на педальном каяке. 200 км на роликах."]],
             gamedev: [["Survival isn't just a genre for me.", "Выживание для меня - не просто жанр."], ["Eight days down the Mekong in a fishermen's boat.", "Восемь дней по Меконгу на рыбацкой лодке."]] },
    end: 'laugh', introMove: 'hold',
    react: [{ face: 'laugh', move: 'hold', say: ["Next stop: wherever the map runs out.", "Следующая остановка - там, где кончается карта."] }, { face: 'talk', move: 'hold', say: ["Land ho!", "Земля!"] },
            { face: 'laugh' }, { face: 'talk', say: ["Yes, I filmed all of it.", "Да, я всё это снял."] }, { face: 'talk', move: 'hold', say: ["I can see your office from here.", "Отсюда видно твой офис."] }],
  },
  railroader: {
    lines: { igaming: [["My hobby got a little out of hand.", "Моё хобби немного вышло из-под контроля."], ["Railroader: {subs} subscribers in under {months} months.", "Railroader: {subs_ru} подписчиков меньше чем за {months_ru}."]],
             gamedev: [["Meet Railroader!", "Знакомься - Railroader!"], ["Drivable trains, multiplayer, rolling stock - {subs} subscribers.", "Управляемые поезда, мультиплеер, вагоны - {subs_ru} подписчиков."], ["TOOT TOOT!", "ТУ-ТУ!"]],
             it: [["A live product: {subs} subscribers.", "Живой продукт: {subs_ru} подписчиков."], ["Updates, fixes, answers to people - all on me.", "Обновления, исправления, ответы людям - всё на мне."]] },
    end: 'laugh',
    react: [{ face: 'laugh', move: 'once', say: ["TOOT TOOT!", "ТУ-ТУ!"] }, { face: 'talk', move: 'once', say: ["Next stop: your studio.", "Следующая станция - твоя студия."] },
            { face: 'laugh', move: 'once' }, { face: 'talk', say: ["Mind the gap.", "Осторожно, двери закрываются."] }, { face: 'blink', move: 'once', say: ["All aboard!", "Все на борт!"] }],
  },
  crisis: {
    lines: { igaming: [["Launch week: 2,500 upvotes against me.", "Неделя релиза: 2 500 апвоутов против меня."], ["I answered every comment and fixed the model in a week.", "Я ответил на каждый комментарий и за неделю исправил модель."]],
             gamedev: [["Day one, Reddit took my locomotive apart.", "В первый же день Reddit разобрал мой локомотив."], ["A week later: seven times lighter. Ratings back on top.", "Через неделю - в семь раз легче. Рейтинг снова наверху."]] },
    end: 'focused',
    react: [{ face: 'focused', move: 'wave', say: ["Feedback is just free QA.", "Критика - это бесплатное тестирование."] }, { face: 'talk', move: 'wave', say: ["67,647 triangles… not anymore.", "67 647 треугольников… уже нет."] },
            { face: 'focused', move: 'wave' }, { face: 'talk', say: ["The clouds always break.", "Тучи всегда расходятся."] }],
  },
  community: {
    lines: { igaming: [["Communities are my thing.", "Сообщества - это моё."], ["Discord, Telegram, YouTube - and translators in 10 languages.", "Discord, Telegram, YouTube - и переводчики на 10 языков."]],
             gamedev: [["A mod is only as good as its community.", "Мод хорош настолько, насколько хорошо его сообщество."], ["Ten languages, all volunteers.", "Десять языков, все - волонтёры."]] },
    end: 'shout',
    react: [{ face: 'shout', move: 'once', say: ["WELCOME, EVERYONE!", "ДОБРО ПОЖАЛОВАТЬ, ВСЕ!"] }, { face: 'talk', move: 'once', say: ["Be kind in the comments.", "Будьте добры в комментариях."] },
            { face: 'shout', move: 'once' }, { face: 'talk', say: ["Read the pinned message, please.", "Прочитайте закреп, пожалуйста."] }],
  },
  claude: {
    lines: { igaming: [["I ship with Claude.", "Я делаю продукты с Claude."], ["Code, tools - and this very page.", "Код, инструменты - и эту самую страницу."]],
             gamedev: [["Claude writes the code, I direct.", "Claude пишет код, я руковожу."], ["Even this drawn me came out of that workflow.", "Даже этот нарисованный я - оттуда же."]],
             ai: [["Claude writes the code, I direct.", "Claude пишет код, я руковожу."], ["The first consultation is free.", "Первая консультация - бесплатно."]],
             it: [["Claude writes the code, I set the task and check.", "Claude пишет код, я ставлю задачу и проверяю."], ["One specialist instead of a studio.", "Один специалист вместо студии."]],
             indiestone: [["Claude writes the code, I direct.", "Claude пишет код, я руковожу."], ["And I always tell players how it was made.", "И всегда честно говорю игрокам, как это сделано."]] },
    end: 'base',
    react: [{ face: 'laugh', move: 'once', say: ["Prompt engineering? More like pair programming.", "Промпт-инжиниринг? Скорее парное программирование."] }, { face: 'talk', move: 'once', say: ["Ask me how this page was made.", "Спроси, как сделана эта страница."] },
            { face: 'laugh', move: 'once' }, { face: 'blink', move: 'once', say: ["Compiling…", "Компилирую…"] }],
  },
  farewell: {
    lines: { igaming: [["That's my stop!", "Моя остановка!"], ["Message me - I answer fast.", "Пиши - я отвечаю быстро."]], gamedev: [["End of the line!", "Конечная!"], ["Message me - let's build something.", "Пиши - давай что-нибудь построим."]],
             ai: [["That's my stop!", "Моя остановка!"], ["Tell me your idea on Telegram.", "Расскажи свою идею в Telegram."]],
             it: [["That's my stop!", "Моя остановка!"], ["Tell me about your task - the first review is free.", "Расскажите о задаче - первый разбор бесплатно."]],
             indiestone: [["End of the line!", "Конечная!"], ["Message me - let's make Zomboid even better.", "Пиши - давай сделаем Zomboid ещё лучше."]] },
    end: 'laugh',
    react: [{ face: 'laugh', move: 'wave', say: ["Bye! Write to me!", "Пока! Пиши!"] }, { face: 'talk', move: 'wave', say: ["Telegram is fastest.", "Быстрее всего - в Telegram."] },
            { face: 'laugh', move: 'wave' }, { face: 'blink', move: 'wave', say: ["See you on the next train.", "Увидимся в следующем поезде."] }],
  },
};

function track() { return document.body.dataset.track; }
const lang = () => document.documentElement.lang === 'ru' ? 'ru' : 'en';
// живые цифры мода (число подписчиков и т. п.): значения на момент сборки вписаны в страницу (window.STATS),
// свежие - в stats.json, который раз в сутки обновляет задача GitHub; в репликах - метки вида {subs}
const STATS = Object.assign({}, window.STATS);
const live = s => typeof s === 'string' ? s.replace(/\{(\w+)\}/g, (m, k) => k in STATS ? STATS[k] : m) : s;
const tx = v => live(Array.isArray(v) ? v[lang() === 'ru' ? 1 : 0] : v);   // реплика на текущем языке

// барабаны нарисованного автомата в позе bangkok: окна барабанов в пикселях исходной картинки 1024×1024
// монета в позе crypto: центр и диаметр в пикселях исходной картинки 896×1200
const COIN = { crypto: { cx: 205, cy: 252, d: 150, W: 896, H: 1200 } };
const COIN_SVG = '<svg viewBox="0 0 100 100"><circle cx="50" cy="50" r="46" fill="#e9b42a" stroke="#3a2a10" stroke-width="5"/><circle cx="50" cy="50" r="36" fill="#f6cd45" stroke="#b9861a" stroke-width="3"/><path d="M50 20 L33 51 L50 61 L67 51 Z" fill="#c9951f" stroke="#7a5512" stroke-width="2.5" stroke-linejoin="round"/><path d="M50 20 L50 61 L67 51 Z" fill="#dcaa2c"/><path d="M33 56 L50 81 L67 56 L50 66 Z" fill="#c9951f" stroke="#7a5512" stroke-width="2.5" stroke-linejoin="round"/><ellipse cx="38" cy="32" rx="9" ry="4" fill="#fff6c8" opacity=".7" transform="rotate(-35 38 32)"/></svg>';
const REELS = { bangkok: [[254, 446, 310, 562], [322, 446, 388, 562], [403, 446, 459, 562]] };
const SYM = {
  cherry: '<svg viewBox="0 0 40 40"><path d="M20 6 Q24 16 13 25 M20 6 Q22 18 28 26" stroke="#2f7d32" stroke-width="2.5" fill="none"/><circle cx="12" cy="28" r="7" fill="#d62828" stroke="#0d1321" stroke-width="2"/><circle cx="28" cy="29" r="7" fill="#d62828" stroke="#0d1321" stroke-width="2"/></svg>',
  bell: '<svg viewBox="0 0 40 40"><path d="M20 6 C11 6 10 16 10 22 L6 30 H34 L30 22 C30 16 29 6 20 6 Z" fill="#ffc94a" stroke="#0d1321" stroke-width="2"/><circle cx="20" cy="33" r="3.5" fill="#e0a800" stroke="#0d1321" stroke-width="2"/></svg>',
  seven: '<svg viewBox="0 0 40 40"><path d="M9 8 H32 L19 34 H12 L23 15 H9 Z" fill="#d62828" stroke="#0d1321" stroke-width="2" stroke-linejoin="round"/></svg>',
  lemon: '<svg viewBox="0 0 40 40"><ellipse cx="20" cy="21" rx="13" ry="10" fill="#ffe04a" stroke="#0d1321" stroke-width="2"/></svg>',
  bar: '<svg viewBox="0 0 40 40"><rect x="5" y="13" width="30" height="14" rx="3" fill="#0d1321"/><rect x="8" y="16" width="24" height="8" rx="2" fill="#ffc94a"/></svg>',
};
const SYMBOLS = ['cherry', 'bell', 'seven', 'lemon', 'bar', 'cherry', 'seven', 'bell'].map(k => `<i>${SYM[k]}</i>`);
// прокрутка барабанов картинки: окна показываются на время вращения и по одному останавливаются,
// открывая нарисованные вишню, колокольчик и семёрку
async function spinDrawnReels() {
  const c = chars.find(c => c.name === 'bangkok'); if (!c || !c.reels || c.spinning) return;
  c.spinning = true;
  c.reels.forEach((r, i) => { r.classList.add('on'); r.firstElementChild.style.animationDuration = (0.32 + i * 0.05) + 's'; });
  for (let i = 0; i < c.reels.length; i++) { await sleep(700 + i * 420); c.reels[i].classList.remove('on'); }
  c.spinning = false;
}

// буква → форма рта (английский текст): гласные открывают рот по-разному, m/b/p смыкают губы
function VISEME(ch) {
  const c = ch.toLowerCase();
  if ('ая'.includes(c)) return 'vA';
  if ('оуюё'.includes(c)) return 'vO';
  if ('еэиыйь'.includes(c)) return 'vE';
  if ('мбпв'.includes(c)) return 'vM';
  if (/[а-я]/.test(c)) return Math.random() < 0.5 ? 'vE' : 'vM';
  if ('a'.includes(c)) return 'vA';
  if ('ou'.includes(c) || c === 'w') return 'vO';
  if ('eiy'.includes(c)) return 'vE';
  if ('mbp'.includes(c) || c === ' ') return 'vM';
  if (/[0-9]/.test(c)) return 'vE';
  return /[a-z]/.test(c) ? (Math.random() < 0.5 ? 'vE' : 'vM') : 'vM';
}

class Character {
  constructor(stage, name) {
    this.cache = {};
    this.name = name; this.stage = stage; this.m = window.POSES[name]; this.dir = `assets/${name}/`;
    this.script = SCRIPT[name] || { lines: { igaming: [], gamedev: [] }, react: [] };
    const m = this.m;
    stage.classList.toggle('square', m.w === m.h);
    this.el = document.createElement('div'); this.el.className = 'char'; this.el.style.aspectRatio = `${m.w}/${m.h}`;
    this.el.title = tx(['Click me', 'Нажми на меня']);
    stage.appendChild(this.el);
    this.bubble = document.createElement('div'); this.bubble.className = 'bubble'; stage.appendChild(this.bubble);
    const pct = (v, t) => (v / t * 100) + '%';
    const add = (src, r) => { const i = new Image(); i.src = src; i.alt = ''; i.loading = 'lazy';
      Object.assign(i.style, r ? { left: pct(r[0], m.w), top: pct(r[1], m.h), width: pct(r[2] - r[0], m.w), height: pct(r[3] - r[1], m.h) }
                                 : { left: 0, top: 0, width: '100%', height: '100%' }); this.el.appendChild(i); return i; };
    add(this.dir + 'bg.webp');
    this.layers = {};
    for (const [reg, names] of Object.entries(m.frames)) {
      const frames = Object.fromEntries(names.map(n => [n, `${this.dir}${reg}_${n}.webp`]));
      this.layers[reg] = { el: add(frames[names[0]], m.regions[reg]), frames, names };
    }
    if (this.layers.mouth) this.layers.mouth.el.style.opacity = 0;   // рот-накладка виден только во время речи
    this.mood = 'base'; this.talking = false; this.busy = false; this.lastReact = null; this.played = null;
    if (COIN[name]) {   // монета для подброса: рисуется поверх руки, пока в руке пусто
      const c = COIN[name]; this.coin = document.createElement('div'); this.coin.className = 'coin';
      Object.assign(this.coin.style, { left: pct(c.cx - c.d / 2, c.W), top: pct(c.cy - c.d / 2, c.H), width: pct(c.d, c.W), height: pct(c.d, c.H) });
      this.coin.innerHTML = COIN_SVG; this.el.appendChild(this.coin);
    }
    if (REELS[name]) this.reels = REELS[name].map(r => {   // барабаны нарисованного автомата
      const d = document.createElement('div'); d.className = 'dreel';
      Object.assign(d.style, { left: pct(r[0], 1024), top: pct(r[1], 1024), width: pct(r[2] - r[0], 1024), height: pct(r[3] - r[1], 1024) });
      d.innerHTML = `<div class="strip">${SYMBOLS.concat(SYMBOLS).join('')}</div>`;
      this.el.appendChild(d); return d;
    });
    this.el.addEventListener('click', () => this.react());
    // показать персонажа, только когда загружены фон и все стартовые кадры: в фоне вырезаны окна под анимируемые части,
    // и пока кадры не пришли, сквозь окна виден тёмный фон страницы
    const first = [...this.el.querySelectorAll('img')];
    this.ready = Promise.all(first.map(i => i.decode().catch(() => {}))).then(() => { this.el.classList.add('ready'); this.preload(); });
    this.blinkLoop();
  }
  has(reg, n) { return this.layers[reg] && this.layers[reg].frames[n]; }
  // смена кадра: новый кадр ставится, только когда он уже загружен, - иначе на миг открылось бы окно в фоне
  set(reg, n) {
    const L = this.layers[reg]; if (!L || !L.frames[n]) return;
    const src = L.frames[n]; L.want = n;
    const im = this.cache[src] || (this.cache[src] = Object.assign(new Image(), { src }));
    if (im.complete && im.naturalWidth) { L.el.src = src; return; }
    im.decode().then(() => { if (L.want === n) L.el.src = src; }).catch(() => {});
  }
  face(n) { if (!this.lock) this.set('face', this.has('face', n) ? n : 'base'); }   // lock - лицо занято жестом
  // форма рта поверх лица: vA «а», vE «э/и», vO «о/у», vM губы сомкнуты; null - рот самого лица
  mouth(v) { const L = this.layers.mouth; if (!L) return;
    if (!v) { L.el.style.opacity = 0; return; }
    this.set('mouth', v); L.el.style.opacity = 1; }
  preload() { for (const l of Object.values(this.layers)) for (const s of Object.values(l.frames)) if (!this.cache[s]) { const i = new Image(); i.src = s; this.cache[s] = i; } }
  async blinkLoop() {
    for (;;) {
      await sleep(2200 + Math.random() * 3200);
      if (!this.talking && !this.busy && this.mood === 'base') { this.face('blink'); await sleep(130); this.face(this.mood); }
    }
  }
  async move(kind, times = 2) {
    const L = this.layers.move; if (!L) return;
    const set = f => { this.set('move', f);   // кадр жеста, заходящего на лицо, есть и у лица - ставится вместе
      if (this.has('face', f)) { this.lock = f; this.set('face', f); }
      else if (this.lock) { this.lock = null; this.face(this.talking ? 'base' : this.mood); } };
    const extra = L.names.filter(n => n !== 'base');
    if (kind === 'wave' && extra.length >= 2) {
      for (let k = 0; k < times; k++) for (const f of [extra[0], 'base', extra[1], 'base']) { set(f); await sleep(150); }
    } else if (kind === 'hold') {
      set(extra[0]); await sleep(1600); set('base');
    } else {
      for (let k = 0; k < times; k++) { set(extra[0]); await sleep(kind === 'wave' ? 180 : 420); set('base'); await sleep(kind === 'wave' ? 180 : 300); }
    }
  }
  // Реплика. hold - лицо, которое держится всю фразу (реакция): тогда рот не шевелится.
  // Без hold - говорит: рот открывается и закрывается спокойно, раз в ~0,2 с, на знаках препинания закрыт.
  // бег (единорог): ноги перебирают по фазам галопа, фигура скачет вперёд-назад, из-под копыт пыль
  async run(cycles = 6) {
    const L = this.layers.legs; if (!L || this.running) return; this.running = true;
    this.el.classList.remove('hop', 'run'); void this.el.offsetWidth; this.el.classList.add('run');
    const seq = ['g1', 'base', 'g2', 'base'];
    for (let k = 0; k < cycles; k++) {
      for (const f of seq) { this.set('legs', f); await sleep(95); }
      this.dust();
    }
    this.set('legs', 'base'); this.el.classList.remove('run'); this.running = false;
  }
  dust() {
    for (let i = 0; i < 2; i++) {
      const d = document.createElement('i'); d.className = 'dust';
      d.style.left = (30 + Math.random() * 30) + '%'; d.style.bottom = (2 + Math.random() * 6) + '%';
      d.style.setProperty('--s', (0.6 + Math.random() * 0.8).toFixed(2));
      this.el.appendChild(d); setTimeout(() => d.remove(), 800);
    }
  }
  async toss() {   // подбросить монету: рука пустеет, монета взлетает, крутится и ложится обратно
    if (!this.coin || this.tossing) return; this.tossing = true;
    this.set('move', 'nocoin'); this.coin.classList.remove('fly'); void this.coin.offsetWidth; this.coin.classList.add('fly');
    await sleep(1400); this.coin.classList.remove('fly'); this.set('move', 'base'); this.tossing = false;
  }
  async say(text, end = 'base', pause = 1400, holdFace = null) {
    const b = this.bubble; b.classList.add('show'); b.innerHTML = '<span></span><i class="cur"></i>';
    const span = b.firstChild; this.talking = true;
    if (holdFace) this.face(holdFace);
    // рот открыт, пока идёт фраза; закрывается на знаках препинания и коротко раз в 0,6-0,9 с - без мельтешения
    let open = false, next = 0, last = 0;
    const lips = !holdFace && this.layers.mouth;   // есть формы рта - настоящий липсинк по буквам
    if (lips) this.face('base');
    for (const ch of text) {
      span.textContent += ch;
      const stop = /[.,!?…:\-]/.test(ch);
      if (lips) {
        const now = performance.now();
        if (stop) this.mouth(null);
        else if (now - last >= 85) { last = now; this.mouth(VISEME(ch)); }
      } else if (!holdFace) {
        const now = performance.now();
        if (stop) { if (open) { open = false; this.face('base'); } }
        else if (!open && /\S/.test(ch)) { open = true; this.face('talk'); next = now + 600 + Math.random() * 300; }
        else if (open && now > next && ch === ' ') { open = false; this.face('base'); }
      }
      await sleep(stop ? 280 : 38);
    }
    this.mouth(null); this.talking = false; this.face(end); this.mood = end; await sleep(pause);
  }
  async intro() {
    const tr = track() + lang(); if (this.played === tr) return; this.played = tr;
    await Promise.race([this.ready, sleep(4000)]); this.el.classList.add('ready');   // на экране: ждём слои не дольше 4 с
    const L = this.script.lines, lines = (L[track()] || L[{ indiestone: 'gamedev', ai: 'igaming' }[track()]] || []).map(tx);   // indiestone без своих реплик говорит как gamedev, ai - как igaming
    const hasMove = !!this.layers.move;
    if (this.coin) this.toss(); else if (hasMove) this.move(this.script.introMove || (this.layers.move.names.length > 2 ? 'wave' : 'once'), 2);
    for (let i = 0; i < lines.length; i++) {
      if (this.played !== tr) return;
      await this.say(lines[i], i === lines.length - 1 ? (this.script.end || 'base') : 'base');
    }
    await sleep(800); this.bubble.classList.remove('show'); this.mood = 'base'; this.face('base');
  }
  async react() {
    if (this.busy || this.talking) return; this.busy = true;
    const r = pick(this.script.react, this.lastReact); this.lastReact = r;
    if (!r.run) { this.el.classList.remove('hop'); void this.el.offsetWidth; this.el.classList.add('hop'); }
    if (r.slot) spinSlot();
    if (r.toss) this.toss();
    const rn = r.run ? this.run() : null;
    const mv = r.move ? this.move(r.move, r.move === 'wave' ? 2 : 1) : null;
    if (r.say) { await this.say(tx(r.say), r.face, 1200, r.face === 'talk' ? null : r.face); } else { this.face(r.face); await sleep(1300); }
    if (mv) await mv;
    if (rn) await rn;
    this.face('base'); this.mood = 'base'; this.bubble.classList.remove('show'); this.busy = false;
  }
}

// слот-машина с навыками
const SKILLS = ['RNG math', 'Unity', 'C++', 'JavaScript', 'Slot math', 'Front-end'];   // только то, что было в Бангкоке
let slotBusy = false;
async function spinSlot() {
  spinDrawnReels();
  if (slotBusy) return; slotBusy = true;
  const reels = [...document.querySelectorAll('#slot .reel')];
  const finals = [['RNG math', 'Unity', 'C++'], ['Unity', 'JavaScript', 'C++'], ['Slot math', 'C++', 'JavaScript']][Math.floor(Math.random() * 3)];
  reels.forEach(r => r.classList.add('spin'));
  const timers = reels.map(r => setInterval(() => { r.firstElementChild.textContent = pick(SKILLS); }, 90));
  for (let i = 0; i < reels.length; i++) {
    await sleep(500 + i * 380); clearInterval(timers[i]); reels[i].classList.remove('spin'); reels[i].firstElementChild.textContent = finals[i];
  }
  slotBusy = false;
}

// свежие цифры из stats.json: текст с data-live, счётчики с data-live-count (если уже досчитали - показываем новое число)
fetch('stats.json', { cache: 'no-cache' }).then(r => r.ok ? r.json() : null).then(s => {
  if (!s) return;
  for (const k in s) if (typeof s[k] === 'string' || typeof s[k] === 'number') STATS[k] = s[k];
  document.querySelectorAll('[data-live]').forEach(el => { if (el.dataset.live in STATS) el.textContent = STATS[el.dataset.live]; });
  document.querySelectorAll('[data-live-count]').forEach(el => {
    if (!(el.dataset.liveCount in STATS)) return;
    el.dataset.count = STATS[el.dataset.liveCount];
    if (el.dataset.done) countUp(el);
  });
}).catch(() => {});

// счётчики
function countUp(el) {
  const to = +el.dataset.count, plain = el.hasAttribute('data-plain'), pre = el.dataset.prefix || '', suf = el.dataset.suffix || '';
  const t0 = performance.now(), dur = 1400;
  const step = now => { const k = Math.min(1, (now - t0) / dur), v = Math.round(to * (1 - Math.pow(1 - k, 3)));
    el.textContent = pre + (plain ? v : v.toLocaleString(lang() === 'ru' ? 'ru-RU' : 'en-US')) + suf; if (k < 1) requestAnimationFrame(step); };
  requestAnimationFrame(step);
}

// язык: кнопки EN/RU, выбор запоминается; при смене персонажи заново поздороваются на новом языке
function setLang(l) {
  document.documentElement.lang = l;
  document.title = document.documentElement.dataset['title' + (l === 'ru' ? 'Ru' : 'En')] || document.title;
  try { localStorage.setItem('lang', l); } catch (e) {}
  try { const u = new URL(location.href); u.searchParams.set('lang', l); history.replaceState(null, '', u); } catch (e) {}   // в песочнице может быть запрещено
  document.querySelectorAll('[data-count][data-done]').forEach(el => countUp(el));
  chars.forEach(c => { c.played = null; c.el.title = tx(['Click me', 'Нажми на меня']); });
  const vis = chars.find(c => { const r = c.stage.getBoundingClientRect(); return r.top < innerHeight * 0.6 && r.bottom > innerHeight * 0.3; });
  if (vis && !vis.busy && !vis.talking) vis.intro();
}

const chars = [];
document.querySelectorAll('.stage[data-pose]').forEach(st => { if (window.POSES[st.dataset.pose]) chars.push(new Character(st, st.dataset.pose)); });

const io = new IntersectionObserver(es => es.forEach(e => {
  if (!e.isIntersecting) return;
  const c = chars.find(c => c.stage === e.target); if (c) c.intro();
  if (e.target.id === 'numbers') e.target.querySelectorAll('[data-count]').forEach(el => { if (!el.dataset.done) { el.dataset.done = 1; countUp(el); } });
  if (e.target.id === 'crisis') e.target.querySelectorAll('.bar i').forEach(i => { i.style.width = i.dataset.w + '%'; });
  if (e.target.id === 'bangkok') spinSlot();
}), { threshold: 0.45 });
chars.forEach(c => io.observe(c.stage));
['numbers', 'crisis', 'bangkok'].forEach(id => { const s = document.getElementById(id); if (s) io.observe(s); });

document.querySelectorAll('.lang button').forEach(b => b.onclick = () => setLang(b.dataset.lang));
// обложки YouTube могут не загрузиться (внешние картинки запрещены там, где лежит страница) - тогда плитка без картинки
document.querySelectorAll('.videos img').forEach(i => { const off = () => i.closest('a').classList.add('noimg');
  i.addEventListener('error', off); if (i.complete && !i.naturalWidth) off(); });
{ const slot = document.getElementById('slot'); if (slot) slot.onclick = spinSlot; }   // автомата нет в версии ai (без раздела Бангкок)
document.title = document.documentElement.dataset['title' + (lang() === 'ru' ? 'Ru' : 'En')] || document.title;
{ const hero = chars.find(c => c.name === 'hero'); if (hero && window.scrollY < innerHeight / 2) hero.intro(); }

// Pokrix: игра грузится только по кнопке
(() => {
  const b = document.getElementById('pokrixPlay'); if (!b) return;
  b.onclick = () => {
    const f = Object.assign(document.createElement('iframe'), { src: 'https://pokrix-mobile-u74r.vercel.app/', title: 'Pokrix', allow: 'fullscreen; autoplay' });
    const box = document.getElementById('pokrixPhone'); box.innerHTML = ''; box.appendChild(f); box.classList.add('on');
    // игра свёрстана под экран телефона 390×844: рисуем её в этом размере и уменьшаем под рамку целиком
    const fit = () => { f.style.transform = `scale(${box.clientWidth / 390})`; };
    fit(); new ResizeObserver(fit).observe(box);
  };
})();
