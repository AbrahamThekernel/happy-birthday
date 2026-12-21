import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const binary = path.join(root, 'target', 'release', 'happy-birthday');

let server;
let port;

function startServer() {
  return new Promise((resolve, reject) => {
    const child = spawn(binary, [], {
      cwd: root,
      env: {
        ...process.env,
        HOST: '127.0.0.1',
        PORT: '0',
        DIST_DIR: 'dist',
      },
      stdio: ['ignore', 'pipe', 'pipe'],
    });

    let output = '';
    const timeout = setTimeout(() => {
      reject(new Error(`El servidor no arrancó a tiempo.\n${output}`));
    }, 8000);

    const onData = (chunk) => {
      output += chunk;
      const match = output.match(/http:\/\/127\.0\.0\.1:(\d+)/);
      if (match) {
        clearTimeout(timeout);
        resolve({ child, port: Number(match[1]) });
      }
    };

    child.stdout.setEncoding('utf8');
    child.stderr.setEncoding('utf8');
    child.stdout.on('data', onData);
    child.stderr.on('data', onData);
    child.on('exit', (code) => {
      clearTimeout(timeout);
      reject(new Error(`El servidor terminó antes de iniciar (código ${code}).\n${output}`));
    });
  });
}

function request(pathname, { method = 'GET' } = {}) {
  return new Promise((resolve, reject) => {
    const req = http.request(
      {
        host: '127.0.0.1',
        port,
        path: pathname,
        method,
        headers: { Connection: 'close' },
      },
      (res) => {
        const chunks = [];
        res.on('data', (chunk) => chunks.push(chunk));
        res.on('end', () => {
          resolve({
            status: res.statusCode,
            headers: res.headers,
            body: Buffer.concat(chunks),
          });
        });
      },
    );
    req.on('error', reject);
    req.end();
  });
}

before(async () => {
  const started = await startServer();
  server = started.child;
  port = started.port;
});

after(async () => {
  if (!server) return;
  if (server.exitCode === null) {
    await new Promise((resolve) => {
      const fallback = setTimeout(() => {
        server.kill('SIGKILL');
        resolve();
      }, 1500);
      fallback.unref();
      server.once('exit', () => {
        clearTimeout(fallback);
        resolve();
      });
      server.kill('SIGTERM');
    });
  }
});

test('la página principal sirve el HTML con la carta sellada, la tarjeta, el 20 y los recursos versionados', async () => {
  const res = await request('/');
  assert.equal(res.status, 200);
  assert.match(res.headers['content-type'], /^text\/html; charset=utf-8/);

  const html = res.body.toString('utf8');
  assert.match(html, /Feliz Cumpleaños/);
  assert.match(html, />Anciana</);
  assert.match(html, /<canvas class="confetti" id="confetti" aria-hidden="true" hidden><\/canvas>/);
  assert.doesNotMatch(html, /streamer/i);
  assert.match(html, /id="openLetter"[^>]*aria-label="Abrir la carta/);
  assert.match(html, /src="img\/Sello_de_Pureza\.webp"/);
  assert.match(html, /id="burst"/);
  assert.match(html, /id="packBurst"/);
  assert.match(html, /id="sprite-lily"/);
  assert.match(html, /id="sprite-cig-marlboro"/);
  assert.match(html, /id="sprite-cig-clavo"/);
  assert.match(html, /id="sprite-cig-pallmall"/);
  assert.match(html, /id="marlboroPack"[^>]*aria-label="Presionar la cajetilla de Marlboro"/);
  assert.match(html, /id="packMessage"[^>]*>Presioname</);
  assert.match(html, /id="scrollHint"[^>]*aria-label="Deslizar hacia abajo/);
  assert.match(html, /id="collage"[^>]*hidden/);
  assert.match(html, /id="collageGrid"/);
  assert.match(html, /Desliza hacia abajo/);
  const collageItems = html.match(/class="collage__item"/g) ?? [];
  assert.equal(collageItems.length, 25, 'El collage debe tener 25 imágenes');
  assert.match(html, /src="img\/08813cf7-10f1-400f-b364-600c76ec1e97\.jpeg"/);
  assert.match(html, /src="img\/e8761262-a134-49bb-b67a-5d8e15150f7b\.jpeg"/);
  assert.match(html, /id="ageNumber">20</);
  assert.match(html, /id="closeCard"[^>]*aria-label="Cerrar tarjeta"/);
  assert.match(html, /href="styles\.css\?v=[0-9a-f]{10}"/);
  assert.match(html, /src="app\.js\?v=[0-9a-f]{10}"/);
  assert.doesNotMatch(html, /__(STYLES|SCRIPT)_URL__/);
});

test('la API devuelve el saludo, el apodo y la edad', async () => {
  const res = await request('/api/birthday');
  assert.equal(res.status, 200);
  assert.match(res.headers['content-type'], /^application\/json; charset=utf-8/);
  assert.deepEqual(JSON.parse(res.body.toString('utf8')), {
    greeting: 'Feliz Cumpleaños',
    nickname: 'Anciana',
    age: 20,
  });
});

test('el CSS define fondo negro, letra dorada, Glassmorphism y botón de cerrar', async () => {
  const res = await request('/styles.css');
  assert.equal(res.status, 200);
  assert.match(res.headers['content-type'], /^text\/css; charset=utf-8/);

  const css = res.body.toString('utf8');
  assert.match(css, /--black:\s*#000000/);
  assert.match(css, /body\s*\{[\s\S]*?background-color:\s*var\(--black\)/);
  assert.match(css, /-webkit-backdrop-filter:\s*blur\(/);
  assert.match(css, /backdrop-filter:\s*blur\(/);
  assert.match(css, /\.card__close\s*\{[\s\S]*?position:\s*absolute;[\s\S]*?top:/);
  assert.match(css, /--gold-bright:/);
  assert.match(css, /\.card__title\s*\{[\s\S]*?color:\s*var\(--gold-bright\)/);
  assert.match(css, /\.confetti\s*\{[\s\S]*?position:\s*fixed;[\s\S]*?pointer-events:\s*none;/);
  assert.match(css, /\.confetti\[hidden\]\s*\{[\s\S]*?display:\s*none;/);
  assert.match(css, /\.letter__body\s*\{[\s\S]*?#191612/);
  assert.match(css, /\.burst\s*\{[\s\S]*?z-index:\s*5;/);
  assert.match(css, /\.burst__item--lily svg/);
  assert.match(css, /\.burst__item--marlboro svg/);
  assert.match(css, /\.burst__item--clavo svg/);
  assert.match(css, /\.burst__item--pallmall svg/);
  assert.match(css, /\.burst__inner\s*\{[\s\S]*?animation:\s*burst-vanish/);
  assert.match(css, /\.pack\.is-open \.pack__lid\s*\{[\s\S]*?rotateX\(/);
  assert.match(css, /\.pack-cig\s*\{[\s\S]*?pack-cig-fly/);
  assert.match(css, /@keyframes pack-cig-fly/);
  assert.match(css, /\.scroll-hint\s*\{[\s\S]*?position:\s*fixed;/);
  assert.match(css, /\.scroll-hint\[hidden\]\s*\{[\s\S]*?display:\s*none;/);
  assert.match(css, /\.collage-section\s*\{[\s\S]*?background:[\s\S]*?var\(--black\)/);
  assert.match(css, /\.collage\s*\{[\s\S]*?columns:\s*4;/);
  assert.match(css, /\.collage__item\.is-visible\s*\{[\s\S]*?collage-pop/);
  assert.match(css, /@keyframes collage-pop/);
  assert.doesNotMatch(css, /streamer/i);
});

test('el JavaScript usa la API y dibuja la lluvia de confeti de 5 segundos', async () => {
  const res = await request('/app.js');
  assert.equal(res.status, 200);
  assert.match(res.headers['content-type'], /^text\/javascript; charset=utf-8/);

  const js = res.body.toString('utf8');
  assert.match(js, /fetch\('api\/birthday'/);
  assert.match(js, /launchConfetti/);
  assert.match(js, /CONFETTI_DURATION = 5000/);
  assert.match(js, /getContext\('2d'/);
  assert.match(js, /requestAnimationFrame/);
  assert.match(js, /cancelAnimationFrame/);
  assert.match(js, /confettiCanvas\.width = 0/);
  assert.match(js, /function openLetter\(/);
  assert.match(js, /function launchBurst\(/);
  assert.match(js, /function stopBurst\(/);
  assert.match(js, /BURST_DURATION = 5000/);
  assert.match(js, /function pickBurstType\(/);
  assert.match(js, /'marlboro'/);
  assert.match(js, /'clavo'/);
  assert.match(js, /'pallmall'/);
  assert.match(js, /PALLMALL_FLAVORS/);
  assert.match(js, /sprite-cig-\$\{kind\}/);
  assert.match(js, /function pressPack\(/);
  assert.match(js, /function launchPackCigarettes\(/);
  assert.match(js, /PACK_CIGARETTE_COUNT = 20/);
  assert.match(js, /PACK_FINAL_MESSAGE/);
  assert.match(js, /100 cajetillas/);
  assert.match(js, /sprite-cig-marlboro/);
  assert.match(js, /function revealCollage\(/);
  assert.match(js, /function scrollToCollage\(/);
  assert.match(js, /function setupCollageReveal\(/);
  assert.match(js, /IntersectionObserver/);
  assert.match(js, /collage__item\.is-visible|classList\.add\('is-visible'\)/);
  assert.match(js, /revealCollage\(\);/);
  assert.doesNotMatch(js, /streamer/i);

  const paletteBlock = js.match(/const CONFETTI_COLORS = \[([\s\S]*?)\];/);
  assert.ok(paletteBlock, 'Debe existir la paleta de confeti');
  const palette = [...paletteBlock[1].matchAll(/#[0-9A-Fa-f]{6}/g)].map((m) => m[0]);
  assert.ok(palette.length >= 14, `Se esperaban al menos 14 colores, hay ${palette.length}`);
  assert.equal(new Set(palette).size, palette.length, 'Los colores deben ser distintos');
});

test('sirve las fuentes locales woff2', async () => {
  const res = await request('/fonts/cinzel-decorative-900-latin.woff2');
  assert.equal(res.status, 200);
  assert.match(res.headers['content-type'], /^font\/woff2/);
  assert.equal(res.body.subarray(0, 4).toString('ascii'), 'wOF2');
});

test('sirve el sello de pureza como WebP', async () => {
  const res = await request('/img/Sello_de_Pureza.webp');
  assert.equal(res.status, 200);
  assert.match(res.headers['content-type'], /^image\/webp/);
  assert.equal(res.body.subarray(0, 4).toString('ascii'), 'RIFF');
  assert.equal(res.body.subarray(8, 12).toString('ascii'), 'WEBP');
});

test('sirve las imágenes del collage', async () => {
  for (const pathname of [
    '/img/08813cf7-10f1-400f-b364-600c76ec1e97.jpeg',
    '/img/e8761262-a134-49bb-b67a-5d8e15150f7b.jpeg',
  ]) {
    const res = await request(pathname);
    assert.equal(res.status, 200);
    assert.match(res.headers['content-type'], /^image\/jpeg/);
    assert.ok(res.body.length > 1000);
  }
});

test('responde 404 a rutas inexistentes y bloquea traversal', async () => {
  const missing = await request('/no-existe');
  assert.equal(missing.status, 404);

  const apiMissing = await request('/api/otra-cosa');
  assert.equal(apiMissing.status, 404);

  const traversal = await request('/%2e%2e%2fCargo.toml');
  assert.equal(traversal.status, 404);
  assert.doesNotMatch(traversal.body.toString('utf8'), /\[package\]/);
});

test('rechaza métodos no permitidos y responde HEAD sin cuerpo', async () => {
  const post = await request('/api/birthday', { method: 'POST' });
  assert.equal(post.status, 405);
  assert.equal(post.headers.allow, 'GET, HEAD');

  const head = await request('/', { method: 'HEAD' });
  assert.equal(head.status, 200);
  assert.ok(Number(head.headers['content-length']) > 500);
  assert.equal(head.body.length, 0);
});
