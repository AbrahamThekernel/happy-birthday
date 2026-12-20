import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
  mkdir,
  readdir,
  readFile,
  rm,
  writeFile,
} from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const webDir = path.join(root, 'web');
const distDir = path.join(root, 'dist');

const STYLES_TOKEN = '__STYLES_URL__';
const SCRIPT_TOKEN = '__SCRIPT_URL__';
const REQUIRED_HTML_SNIPPETS = [
  'Feliz Cumpleaños',
  'Anciana',
  'id="openLetter"',
  'img/Sello_de_Pureza.webp',
  'id="closeCard"',
  'aria-label="Cerrar tarjeta"',
  'id="ageNumber">20<',
  'id="confetti"',
  'sprite-lily',
  'sprite-cig-marlboro',
  'sprite-cig-clavo',
  'sprite-cig-pallmall',
  'id="marlboroPack"',
  'id="packMessage"',
  'Presioname',
  'id="scrollHint"',
  'id="collage"',
  'id="collageGrid"',
  'Desliza hacia abajo',
  'img/08813cf7-10f1-400f-b364-600c76ec1e97.jpeg',
  'img/e8761262-a134-49bb-b67a-5d8e15150f7b.jpeg',
  STYLES_TOKEN,
  SCRIPT_TOKEN,
];

function shortHash(content) {
  return createHash('sha256').update(content).digest('hex').slice(0, 10);
}

async function listFiles(dir, base = dir) {
  const files = [];
  const entries = await readdir(dir, { withFileTypes: true });

  for (const entry of entries) {
    const abs = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      files.push(...(await listFiles(abs, base)));
    } else if (entry.isFile()) {
      files.push({
        abs,
        rel: path.relative(base, abs).split(path.sep).join('/'),
      });
    }
  }

  return files;
}

async function build() {
  const sourceFiles = await listFiles(webDir);

  const jsCheck = spawnSync(
    process.execPath,
    ['--check', path.join(webDir, 'app.js')],
    { encoding: 'utf8' },
  );
  if (jsCheck.status !== 0) {
    throw new Error(`web/app.js tiene errores de sintaxis:\n${jsCheck.stderr}`);
  }

  const sourceIndex = await readFile(path.join(webDir, 'index.html'), 'utf8');
  for (const snippet of REQUIRED_HTML_SNIPPETS) {
    if (!sourceIndex.includes(snippet)) {
      throw new Error(`web/index.html debe incluir «${snippet}»`);
    }
  }

  await rm(distDir, { recursive: true, force: true });
  await mkdir(distDir, { recursive: true });

  const manifest = {
    name: 'happy-birthday',
    version: '1.0.0',
    builtAt: new Date().toISOString(),
    files: {},
  };

  let totalBytes = 0;

  for (const { abs, rel } of sourceFiles) {
    const destination = path.join(distDir, rel);
    await mkdir(path.dirname(destination), { recursive: true });
    const content = await readFile(abs);
    await writeFile(destination, content);
    manifest.files[rel] = shortHash(content);
    totalBytes += content.length;
  }

  const indexPath = path.join(distDir, 'index.html');
  let html = await readFile(indexPath, 'utf8');
  const previousLength = Buffer.byteLength(html);

  html = html
    .replaceAll(STYLES_TOKEN, `/styles.css?v=${manifest.files['styles.css']}`)
    .replaceAll(SCRIPT_TOKEN, `/app.js?v=${manifest.files['app.js']}`);

  await writeFile(indexPath, html, 'utf8');
  const htmlBuffer = Buffer.from(html, 'utf8');
  manifest.files['index.html'] = shortHash(htmlBuffer);
  totalBytes += htmlBuffer.length - previousLength;

  await writeFile(
    path.join(distDir, 'manifest.json'),
    `${JSON.stringify(manifest, null, 2)}\n`,
    'utf8',
  );

  const fileCount = Object.keys(manifest.files).length + 1;
  console.log(
    `✔ Build listo → dist/ (${fileCount} archivos, ${(totalBytes / 1024).toFixed(1)} KB)`,
  );
}

build().catch((error) => {
  console.error(`✖ Error de build: ${error.message}`);
  process.exit(1);
});
