/* =========================================================
   Feliz Cumpleaños Anciana · 20
   Lógica de la tarjeta, botón de cierre y lluvia de confeti
   ========================================================= */

const FALLBACK_DATA = {
  greeting: 'Feliz Cumpleaños',
  nickname: 'Anciana',
  age: 20,
};

const CONFETTI_COLORS = [
  '#FFD166', // dorado
  '#FF5C8A', // fucsia
  '#4CC9F0', // celeste
  '#A66CFF', // violeta
  '#40E0A0', // menta
  '#FF914D', // naranja
  '#FF5D5D', // coral
  '#F4E04D', // limón
  '#5CA8FF', // azul
  '#FF7AD9', // rosa
  '#2EE6D6', // turquesa
  '#E0AAFF', // lavanda
  '#A8E05F', // lima
  '#FF8FB1', // rosa palo
  '#FFF3D6', // crema
];

const CONFETTI_SHAPES = [
  'rect',
  'rect',
  'rect',
  'rect',
  'rect',
  'circle',
  'circle',
  'strip',
  'strip',
  'triangle',
];

// El efecto completo dura 5 segundos y luego se limpia por completo.
const CONFETTI_DURATION = 5000;
const CONFETTI_EMIT_UNTIL = 4200;
const CONFETTI_FADE_START = 4500;

// Estallido de lirios de araña y cigarrillos al abrir la carta.
// Dura 5 s; al final se desvanece poco a poco, del último al primero.
const BURST_DURATION = 5000;
const BURST_FADE_DURATION = 480;
const BURST_FADE_START = 2520;
const OPEN_DELAY = 820;

const PALLMALL_FLAVORS = [
  '#35b56a', // menta
  '#3f8fe0', // hielo / mentolado
  '#f08a2a', // naranja
  '#9b59d0', // mora / uva
  '#e6c229', // vainilla / limón
  '#e85d9a', // fresa
];

// Efecto de la cajetilla de Marlboro al cerrar la tarjeta.
const PACK_EFFECT_DURATION = 3000;
const PACK_CIGARETTE_COUNT = 20;
const PACK_FINAL_MESSAGE =
  'Durante nuestra amistad hemos compartido un total de 100 cajetillas';

// Collage que se revela tras el efecto de la cajetilla.
const COLLAGE_STAGGER_MIN = 90;
const COLLAGE_STAGGER_MAX = 190;
const SCROLL_HINT_FADE = 380;

const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)');

const stage = document.getElementById('stage');
const closeBtn = document.getElementById('closeCard');
const openLetterBtn = document.getElementById('openLetter');
const burstLayer = document.getElementById('burst');
const packMessage = document.getElementById('packMessage');
const packBtn = document.getElementById('marlboroPack');
const packBurstLayer = document.getElementById('packBurst');
const scrollHint = document.getElementById('scrollHint');
const collageSection = document.getElementById('collage');
const collageGrid = document.getElementById('collageGrid');
const footerEl = document.getElementById('footer');
const confettiCanvas = document.getElementById('confetti');
const greetingEl = document.getElementById('greeting');
const nicknameEl = document.getElementById('nickname');
const ageEl = document.getElementById('age');
const ageNumberEl = document.getElementById('ageNumber');
const cardEl = document.getElementById('card');

let state = stage?.dataset.state ?? 'loading';
let exitTimer = 0;
let openTimer = 0;
let burstTimer = 0;
let packTimer = 0;
let packLaunched = false;
let collageShown = false;
let collageObserver = null;
let collageRevealTimer = 0;
let collageLastRevealAt = 0;
let scrollHintTimer = 0;
const collageQueue = [];

/* ---------------------------------------------------------
   Utilidades
   --------------------------------------------------------- */

function randomBetween(min, max) {
  return min + Math.random() * (max - min);
}

function setState(nextState) {
  state = nextState;
  stage.dataset.state = nextState;
}

/* ---------------------------------------------------------
   Datos de la API (Rust)
   --------------------------------------------------------- */

async function fetchBirthday() {
  try {
    const response = await fetch('/api/birthday', {
      headers: { Accept: 'application/json' },
      cache: 'no-store',
    });
    if (!response.ok) {
      throw new Error(`HTTP ${response.status}`);
    }
    const data = await response.json();
    const age = Number(data.age);
    return {
      greeting:
        typeof data.greeting === 'string' && data.greeting.trim()
          ? data.greeting.trim()
          : FALLBACK_DATA.greeting,
      nickname:
        typeof data.nickname === 'string' && data.nickname.trim()
          ? data.nickname.trim()
          : FALLBACK_DATA.nickname,
      age: Number.isFinite(age) && age > 0 ? age : FALLBACK_DATA.age,
    };
  } catch (error) {
    console.warn('No se pudo consultar /api/birthday; se usan los datos locales.', error);
    return { ...FALLBACK_DATA };
  }
}

function applyBirthday(data) {
  if (greetingEl) greetingEl.textContent = data.greeting;
  if (nicknameEl) nicknameEl.textContent = data.nickname;
  if (ageNumberEl) ageNumberEl.textContent = String(data.age);
  if (ageEl) ageEl.setAttribute('aria-label', `${data.age} años`);
  document.title = `${data.greeting} ${data.nickname} · ${data.age}`;
}

/* ---------------------------------------------------------
   Abrir la carta sellada / cerrar la tarjeta
   --------------------------------------------------------- */

function openLetter() {
  if (state !== 'sealed') return;

  window.clearTimeout(openTimer);
  window.clearTimeout(exitTimer);
  stopConfetti();
  stopBurst();
  setState('opening');

  const delay = reduceMotion.matches ? 40 : OPEN_DELAY;
  openTimer = window.setTimeout(() => {
    if (state !== 'opening') return;
    setState('open');
    launchBurst();
    launchConfetti();
    cardEl.focus({ preventScroll: true });
  }, delay);
}

function closeCelebration() {
  if (state !== 'open') return;

  setState('closing');
  stopConfetti();
  stopBurst();

  window.clearTimeout(exitTimer);
  window.clearTimeout(openTimer);
  const delay = reduceMotion.matches ? 40 : 580;
  exitTimer = window.setTimeout(() => {
    if (state !== 'closing') return;
    resetPack();
    setState('pack');
    packBtn.focus({ preventScroll: true });
  }, delay);
}

/* ---------------------------------------------------------
   Cajetilla de Marlboro tras cerrar la tarjeta
   --------------------------------------------------------- */

function resetPack() {
  window.clearTimeout(packTimer);
  packTimer = 0;
  packLaunched = false;
  stopPackBurst();

  if (packBtn) {
    packBtn.classList.remove('is-open');
    packBtn.removeAttribute('aria-disabled');
  }

  if (packMessage) {
    packMessage.textContent = 'Presioname';
    packMessage.classList.remove('pack__message--final');
  }
}

function pressPack() {
  if (state !== 'pack' || packLaunched) return;

  packLaunched = true;
  packBtn.classList.add('is-open');
  packBtn.setAttribute('aria-disabled', 'true');

  launchPackCigarettes();

  window.clearTimeout(packTimer);
  const effectDuration = reduceMotion.matches ? 400 : PACK_EFFECT_DURATION;
  packTimer = window.setTimeout(() => {
    packTimer = 0;
    stopPackBurst();
    if (packMessage) {
      packMessage.textContent = PACK_FINAL_MESSAGE;
      packMessage.classList.add('pack__message--final');
    }
    revealCollage();
  }, effectDuration);
}

/* ---------------------------------------------------------
   Flecha para deslizar y collage de recuerdos
   Aparecen cuando termina el efecto de la cajetilla; las fotos
   se revelan de forma espontánea una a una al entrar en pantalla.
   --------------------------------------------------------- */

function hideScrollHint() {
  if (!scrollHint || scrollHint.hidden) return;
  if (scrollHint.classList.contains('is-hidden')) return;

  window.clearTimeout(scrollHintTimer);
  scrollHint.classList.add('is-hidden');
  scrollHintTimer = window.setTimeout(() => {
    scrollHintTimer = 0;
    scrollHint.hidden = true;
    scrollHint.classList.remove('is-hidden');
  }, reduceMotion.matches ? 0 : SCROLL_HINT_FADE);
}

function scrollToCollage() {
  if (!collageSection) return;
  hideScrollHint();
  collageSection.scrollIntoView({
    behavior: reduceMotion.matches ? 'auto' : 'smooth',
    block: 'start',
  });
}

function handleScroll() {
  if (!collageShown) return;
  if (window.scrollY > 24) hideScrollHint();
}

function scheduleCollageReveal() {
  if (collageRevealTimer) return;

  let delay = 0;
  if (collageLastRevealAt > 0) {
    const spacing = reduceMotion.matches
      ? 0
      : randomBetween(COLLAGE_STAGGER_MIN, COLLAGE_STAGGER_MAX);
    delay = Math.max(0, spacing - (performance.now() - collageLastRevealAt));
  }

  collageRevealTimer = window.setTimeout(() => {
    collageRevealTimer = 0;
    const item = collageQueue.shift();
    if (!item) return;

    item.classList.add('is-visible');
    collageLastRevealAt = performance.now();

    if (collageQueue.length > 0) scheduleCollageReveal();
  }, delay);
}

function queueCollageItem(item) {
  if (!item || item.classList.contains('is-visible')) return;
  if (collageQueue.includes(item)) return;

  collageQueue.push(item);
  scheduleCollageReveal();
}

function setupCollageReveal() {
  if (!collageGrid) return;
  const items = Array.from(collageGrid.querySelectorAll('.collage__item'));
  if (items.length === 0) return;

  if (reduceMotion.matches || !('IntersectionObserver' in window)) {
    for (const item of items) item.classList.add('is-visible');
    return;
  }

  collageObserver = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        collageObserver?.unobserve(entry.target);
        queueCollageItem(entry.target);
      }
    },
    {
      rootMargin: '0px 0px -8% 0px',
      threshold: 0.12,
    },
  );

  for (const item of items) {
    if (!item.classList.contains('is-visible')) {
      collageObserver.observe(item);
    }
  }
}

function revealCollage() {
  if (collageShown) return;
  collageShown = true;

  if (collageSection) collageSection.hidden = false;
  if (footerEl) footerEl.hidden = false;
  if (scrollHint) {
    scrollHint.hidden = false;
    scrollHint.classList.remove('is-hidden');
  }

  setupCollageReveal();
}

/* ---------------------------------------------------------
   Lluvia de confeti
   Un único <canvas> con requestAnimationFrame. Al terminar
   (5 s) o al cerrar la tarjeta se cancelan el bucle y el
   temporizador, se libera el canvas y se oculta.
   --------------------------------------------------------- */

let confettiFrame = 0;
let confettiStopTimer = 0;
let confettiPieces = [];
let confettiContext = null;
let confettiView = { width: 0, height: 0, dpr: 1 };

function createConfettiPiece(width, height, bornAt) {
  const shape = CONFETTI_SHAPES[Math.floor(Math.random() * CONFETTI_SHAPES.length)];

  let pieceWidth;
  let pieceHeight;

  if (shape === 'circle') {
    pieceWidth = randomBetween(6, 10);
    pieceHeight = pieceWidth;
  } else if (shape === 'strip') {
    pieceWidth = randomBetween(4, 6);
    pieceHeight = randomBetween(12, 20);
  } else if (shape === 'triangle') {
    pieceWidth = randomBetween(9, 13);
    pieceHeight = randomBetween(9, 13);
  } else {
    pieceWidth = randomBetween(7, 11);
    pieceHeight = randomBetween(9, 15);
  }

  return {
    bornAt,
    shape,
    width: pieceWidth,
    height: pieceHeight,
    x: randomBetween(-20, width + 20),
    y: -randomBetween(16, 90),
    vy: height * randomBetween(0.3, 0.52),
    vx: randomBetween(-18, 18),
    swayAmp: randomBetween(8, 30),
    swayFreq: randomBetween(1.1, 2.4),
    swayPhase: randomBetween(0, Math.PI * 2),
    rotation: randomBetween(0, Math.PI * 2),
    spin: randomBetween(-3.4, 3.4),
    flutterPhase: randomBetween(0, Math.PI * 2),
    flutterFreq: randomBetween(3, 7),
    color: CONFETTI_COLORS[Math.floor(Math.random() * CONFETTI_COLORS.length)],
  };
}

function buildConfettiPieces(width, height) {
  const rate = Math.max(9, Math.min(24, width / 62));
  const interval = 1000 / rate;
  const pieces = [];

  const leadCount = Math.round(rate * 0.7);
  for (let i = 0; i < leadCount; i += 1) {
    pieces.push(
      createConfettiPiece(width, height, -randomBetween(0.1, 0.85) * 1000),
    );
  }

  const count = Math.ceil((CONFETTI_EMIT_UNTIL / 1000) * rate);
  for (let i = 0; i < count; i += 1) {
    const jitter = randomBetween(-0.35, 0.35) * interval;
    const bornAt = Math.max(
      0,
      Math.min(CONFETTI_EMIT_UNTIL, i * interval + jitter),
    );
    pieces.push(createConfettiPiece(width, height, bornAt));
  }

  return pieces;
}

function drawConfettiPiece(context, piece, age) {
  const flutter =
    0.36 + 0.64 * Math.abs(Math.cos(piece.flutterPhase + age * piece.flutterFreq));
  const x =
    piece.x +
    piece.vx * age +
    Math.sin(piece.swayPhase + age * piece.swayFreq) * piece.swayAmp;
  const y = piece.y + piece.vy * age;

  context.save();
  context.translate(x, y);
  context.rotate(piece.rotation + piece.spin * age);
  context.scale(1, flutter);
  context.fillStyle = piece.color;

  if (piece.shape === 'circle') {
    context.beginPath();
    context.arc(0, 0, piece.width / 2, 0, Math.PI * 2);
    context.fill();
  } else if (piece.shape === 'triangle') {
    context.beginPath();
    context.moveTo(0, -piece.height / 2);
    context.lineTo(piece.width / 2, piece.height / 2);
    context.lineTo(-piece.width / 2, piece.height / 2);
    context.closePath();
    context.fill();
  } else {
    context.fillRect(
      -piece.width / 2,
      -piece.height / 2,
      piece.width,
      piece.height,
    );
  }

  context.restore();
}

function stopConfetti() {
  if (confettiFrame) {
    window.cancelAnimationFrame(confettiFrame);
    confettiFrame = 0;
  }

  if (confettiStopTimer) {
    window.clearTimeout(confettiStopTimer);
    confettiStopTimer = 0;
  }

  if (confettiCanvas) {
    if (confettiContext) {
      confettiContext.setTransform(1, 0, 0, 1, 0, 0);
      confettiContext.clearRect(0, 0, confettiCanvas.width, confettiCanvas.height);
    }
    confettiCanvas.width = 0;
    confettiCanvas.height = 0;
    confettiCanvas.hidden = true;
  }

  confettiContext = null;
  confettiPieces = [];
  confettiView = { width: 0, height: 0, dpr: 1 };
}

function launchConfetti() {
  if (!confettiCanvas) return;

  stopConfetti();
  if (reduceMotion.matches) return;

  const context = confettiCanvas.getContext('2d', { alpha: true });
  if (!context) return;

  confettiContext = context;
  confettiCanvas.hidden = false;

  const startedAt = performance.now();
  let lastWidth = 0;
  let lastHeight = 0;
  let lastDpr = 0;

  const syncCanvasSize = () => {
    const width = window.innerWidth;
    const height = window.innerHeight;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    if (width === lastWidth && height === lastHeight && dpr === lastDpr) return;

    lastWidth = width;
    lastHeight = height;
    lastDpr = dpr;
    confettiView = { width, height, dpr };

    const pixelWidth = Math.max(1, Math.round(width * dpr));
    const pixelHeight = Math.max(1, Math.round(height * dpr));
    if (
      confettiCanvas.width !== pixelWidth ||
      confettiCanvas.height !== pixelHeight
    ) {
      confettiCanvas.width = pixelWidth;
      confettiCanvas.height = pixelHeight;
    }
  };

  syncCanvasSize();
  confettiPieces = buildConfettiPieces(confettiView.width, confettiView.height);

  const frame = (now) => {
    const elapsed = now - startedAt;
    if (elapsed >= CONFETTI_DURATION) {
      stopConfetti();
      return;
    }

    syncCanvasSize();
    const ctx = confettiContext;
    if (!ctx) return;

    const { width, height, dpr } = confettiView;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, width, height);

    let fade = 1;
    if (elapsed > CONFETTI_FADE_START) {
      const progress =
        (elapsed - CONFETTI_FADE_START) /
        (CONFETTI_DURATION - CONFETTI_FADE_START);
      fade = 1 - progress * progress * (3 - 2 * progress);
    }
    ctx.globalAlpha = fade;

    for (const piece of confettiPieces) {
      const ageMs = elapsed - piece.bornAt;
      if (ageMs < 0) continue;

      const age = ageMs / 1000;
      const y = piece.y + piece.vy * age;
      if (y - piece.height > height + 20) continue;

      drawConfettiPiece(ctx, piece, age);
    }

    ctx.globalAlpha = 1;
    confettiFrame = window.requestAnimationFrame(frame);
  };

  confettiFrame = window.requestAnimationFrame(frame);
  confettiStopTimer = window.setTimeout(stopConfetti, CONFETTI_DURATION);
}

/* ---------------------------------------------------------
   Estallido de lirios de araña y cigarrillos sueltos
   --------------------------------------------------------- */

function pickBurstType() {
  const roll = Math.random();
  if (roll < 0.4) return { kind: 'lily', flavor: '' };
  if (roll < 0.62) return { kind: 'marlboro', flavor: '' };
  if (roll < 0.78) return { kind: 'clavo', flavor: '' };
  return {
    kind: 'pallmall',
    flavor:
      PALLMALL_FLAVORS[Math.floor(Math.random() * PALLMALL_FLAVORS.length)],
  };
}

function launchBurst() {
  if (!burstLayer) return;

  stopBurst();
  if (reduceMotion.matches) return;

  const width = window.innerWidth;
  const height = window.innerHeight;
  const compact = Math.min(width, height) < 620;
  const count = compact ? 16 : 24;
  const fragment = document.createDocumentFragment();
  const fadeWindow =
    BURST_DURATION - BURST_FADE_DURATION - BURST_FADE_START;

  for (let i = 0; i < count; i += 1) {
    const { kind, flavor } = pickBurstType();
    const isLily = kind === 'lily';
    const order = count > 1 ? i / (count - 1) : 0;

    const item = document.createElement('span');
    item.className = `burst__item burst__item--${kind}`;

    const angle = (i / count) * Math.PI * 2 + randomBetween(-0.34, 0.34);
    const reachX = width * randomBetween(0.3, 0.47);
    const reachY = height * randomBetween(0.3, 0.46);
    const tx = Math.cos(angle) * reachX;
    const ty = Math.sin(angle) * reachY;

    const baseSize = isLily
      ? randomBetween(112, 184)
      : randomBetween(126, 190);
    const size = Math.round(compact ? baseSize * 0.72 : baseSize);

    const delay = order * 0.35 + randomBetween(0, 0.08);
    const fadeDelay = (BURST_FADE_START + (1 - order) * fadeWindow) / 1000;

    item.style.width = `${size}px`;
    item.style.setProperty('--tx', `${tx.toFixed(0)}px`);
    item.style.setProperty('--ty', `${ty.toFixed(0)}px`);
    item.style.setProperty('--rot', `${randomBetween(-170, 170).toFixed(0)}deg`);
    item.style.setProperty('--scale', randomBetween(0.86, 1.16).toFixed(2));
    item.style.setProperty('--fly', `${randomBetween(1.5, 2).toFixed(2)}s`);
    item.style.setProperty('--delay', `${delay.toFixed(2)}s`);
    item.style.setProperty(
      '--fade-dur',
      `${(BURST_FADE_DURATION / 1000).toFixed(2)}s`,
    );
    item.style.setProperty('--fade-delay', `${fadeDelay.toFixed(2)}s`);

    const inner = document.createElement('span');
    inner.className = 'burst__inner';

    const symbolId = isLily ? 'sprite-lily' : `sprite-cig-${kind}`;
    const viewBox = isLily ? '0 0 240 320' : '0 0 260 80';
    const flavorStyle =
      kind === 'pallmall' ? ` style="--flavor:${flavor}"` : '';
    inner.innerHTML = `<svg viewBox="${viewBox}"${flavorStyle} aria-hidden="true" focusable="false"><use href="#${symbolId}"></use></svg>`;
    item.appendChild(inner);

    fragment.appendChild(item);
  }

  burstLayer.replaceChildren(fragment);
  burstLayer.hidden = false;
  burstTimer = window.setTimeout(stopBurst, BURST_DURATION);
}

function stopBurst() {
  if (burstTimer) {
    window.clearTimeout(burstTimer);
    burstTimer = 0;
  }

  if (burstLayer) {
    burstLayer.replaceChildren();
    burstLayer.hidden = true;
  }
}

/* ---------------------------------------------------------
   Lanzamiento de 20 cigarrillos desde la cajetilla de Marlboro
   --------------------------------------------------------- */

function launchPackCigarettes() {
  if (!packBurstLayer || !packBtn) return;

  stopPackBurst();
  if (reduceMotion.matches) return;

  const width = window.innerWidth;
  const height = window.innerHeight;
  const compact = width < 620;
  const rect = packBtn.getBoundingClientRect();
  const fragment = document.createDocumentFragment();

  for (let i = 0; i < PACK_CIGARETTE_COUNT; i += 1) {
    const item = document.createElement('span');
    item.className = 'pack-cig';

    const baseSize = randomBetween(compact ? 80 : 98, compact ? 112 : 144);
    const size = Math.round(baseSize);
    const x0 =
      rect.left + rect.width / 2 + randomBetween(-rect.width * 0.16, rect.width * 0.16);
    const y0 = rect.top + rect.height * 0.12 + randomBetween(-4, 4);
    const angle = randomBetween(-Math.PI * 0.88, -Math.PI * 0.12);
    const distance = randomBetween(height * 0.34, height * 0.62);
    const x1 = x0 + Math.cos(angle) * distance * 0.62;
    const y1 = y0 + Math.sin(angle) * distance * 0.62;
    const x2 = x0 + Math.cos(angle) * distance + randomBetween(-50, 50);
    const y2 =
      y0 + Math.sin(angle) * distance + randomBetween(0, height * 0.16);
    const rot = randomBetween(-540, 540);
    const rotMid = rot * randomBetween(0.45, 0.7);

    item.style.width = `${size}px`;
    item.style.setProperty('--x0', `${x0.toFixed(0)}px`);
    item.style.setProperty('--y0', `${y0.toFixed(0)}px`);
    item.style.setProperty('--x1', `${x1.toFixed(0)}px`);
    item.style.setProperty('--y1', `${y1.toFixed(0)}px`);
    item.style.setProperty('--x2', `${x2.toFixed(0)}px`);
    item.style.setProperty('--y2', `${y2.toFixed(0)}px`);
    item.style.setProperty('--rot-mid', `${rotMid.toFixed(0)}deg`);
    item.style.setProperty('--rot', `${rot.toFixed(0)}deg`);
    item.style.setProperty('--dur', `${randomBetween(1.7, 2.25).toFixed(2)}s`);
    item.style.setProperty(
      '--delay',
      `${(0.18 + i * 0.022 + randomBetween(0, 0.05)).toFixed(2)}s`,
    );
    item.innerHTML =
      '<svg viewBox="0 0 260 80" aria-hidden="true" focusable="false"><use href="#sprite-cig-marlboro"></use></svg>';
    fragment.appendChild(item);
  }

  packBurstLayer.replaceChildren(fragment);
  packBurstLayer.hidden = false;
}

function stopPackBurst() {
  if (packBurstLayer) {
    packBurstLayer.replaceChildren();
    packBurstLayer.hidden = true;
  }
}

/* ---------------------------------------------------------
   Inicialización
   --------------------------------------------------------- */

async function init() {
  if (
    !stage ||
    !closeBtn ||
    !openLetterBtn ||
    !burstLayer ||
    !packMessage ||
    !packBtn ||
    !packBurstLayer ||
    !scrollHint ||
    !collageSection ||
    !collageGrid ||
    !confettiCanvas ||
    !cardEl
  ) {
    console.warn('Faltan elementos necesarios en el DOM.');
    return;
  }

  openLetterBtn.addEventListener('click', openLetter);
  closeBtn.addEventListener('click', closeCelebration);
  packBtn.addEventListener('click', pressPack);
  scrollHint.addEventListener('click', scrollToCollage);
  window.addEventListener('scroll', handleScroll, { passive: true });

  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && state === 'open') {
      closeCelebration();
    }
  });

  const data = await fetchBirthday();
  applyBirthday(data);

  try {
    await Promise.race([
      document.fonts ? document.fonts.ready : Promise.resolve(),
      new Promise((resolve) => window.setTimeout(resolve, 600)),
    ]);
  } catch {
    // Si las fuentes fallan, seguimos con las de respaldo.
  }

  setState('sealed');
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', init, { once: true });
} else {
  init();
}
