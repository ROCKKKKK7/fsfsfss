// Задание 1.1: сравнение буферизации и потоков.
// Каждый способ запускается в отдельном процессе, чтобы память первого
// замера не искажала второй.
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const { once } = require('events');
const { fork } = require('child_process');
const { pipeline } = require('stream/promises');

const TMP = path.join(__dirname, 'tmp');
const SOURCE = path.join(TMP, 'big.log');
const BUFFER_GZ = path.join(TMP, 'big-buffer.gz');
const STREAM_GZ = path.join(TMP, 'big-stream.gz');
const SIZE_MB = Math.max(50, Number(process.env.SIZE_MB) || 100);

const toMb = (bytes) => (bytes / 1024 / 1024).toFixed(2);

async function generateLog() {
  await fs.promises.mkdir(TMP, { recursive: true });
  const out = fs.createWriteStream(SOURCE);
  const target = SIZE_MB * 1024 * 1024;
  let written = 0;

  for (let i = 0; written < target; i++) {
    const line = `${new Date().toISOString()} INFO request=${i} user=${Math.floor(Math.random() * 10000)} ` +
      `token=${Math.random().toString(36).slice(2)} status=200\n`;
    written += Buffer.byteLength(line);
    // write() вернул false: буфер полон, ждём, пока он опустеет
    if (!out.write(line)) await once(out, 'drain');
  }

  out.end();
  await once(out, 'finish');
}

async function compressWithBuffer(sample) {
  const data = await fs.promises.readFile(SOURCE);
  sample();
  const compressed = zlib.gzipSync(data);
  sample();
  await fs.promises.writeFile(BUFFER_GZ, compressed);
}

async function compressWithStream() {
  await pipeline(
    fs.createReadStream(SOURCE),
    zlib.createGzip(),
    fs.createWriteStream(STREAM_GZ)
  );
}

async function measure(mode) {
  const before = process.memoryUsage().rss;
  let peak = before;
  const sample = () => { peak = Math.max(peak, process.memoryUsage().rss); };
  // таймер нужен потоковому варианту; gzipSync блокирует цикл событий,
  // поэтому в буферном варианте память дополнительно замеряется вручную
  const timer = setInterval(sample, 10);
  const startedAt = process.hrtime.bigint();

  if (mode === 'buffer') await compressWithBuffer(sample);
  else await compressWithStream();

  const ms = Number(process.hrtime.bigint() - startedAt) / 1e6;
  sample();
  clearInterval(timer);

  console.log(`\n=== ${mode === 'buffer' ? 'Буферизация (readFile + gzipSync)' : 'Потоки (pipeline)'} ===`);
  console.log(`Время:       ${ms.toFixed(0)} мс`);
  console.log(`RSS до:      ${toMb(before)} МБ`);
  console.log(`RSS после:   ${toMb(process.memoryUsage().rss)} МБ`);
  console.log(`RSS пик:     ${toMb(peak)} МБ (прирост ${toMb(peak - before)} МБ)`);
}

function runChild(mode) {
  return new Promise((resolve, reject) => {
    fork(__filename, [mode])
      .on('error', reject)
      .on('exit', (code) => (code === 0 ? resolve() : reject(new Error(`${mode}: код ${code}`))));
  });
}

async function main() {
  const mode = process.argv[2];
  if (mode) return measure(mode);

  console.log(`Генерация tmp/big.log (${SIZE_MB} МБ)...`);
  await generateLog();
  console.log(`Готово: ${toMb((await fs.promises.stat(SOURCE)).size)} МБ`);

  await runChild('buffer');
  await runChild('stream');

  const a = (await fs.promises.stat(BUFFER_GZ)).size;
  const b = (await fs.promises.stat(STREAM_GZ)).size;
  console.log(`\nbig-buffer.gz: ${a} байт\nbig-stream.gz: ${b} байт`);
  console.log(a === b ? 'Размеры совпадают.' : 'Размеры различаются!');
}

main().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
