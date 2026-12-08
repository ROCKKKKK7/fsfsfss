const fs = require('fs');
const archiver = require('archiver');
const { HttpError, safePath, statFile } = require('./paths');

// Все проверки выполняются ДО отправки заголовков ответа
async function resolveSelection(filesDir, query) {
  // один выбранный файл приходит строкой, несколько — массивом
  const names = [...new Set([].concat(query ?? []))].filter((n) => n !== '');
  if (names.length === 0) throw new HttpError(400, 'Не выбрано ни одного файла');

  return Promise.all(names.map(async (name) => {
    const fullPath = safePath(filesDir, name);
    if (name.toLowerCase() === 'manifest.txt') {
      throw new HttpError(400, 'Имя manifest.txt зарезервировано');
    }
    const { mtime } = await statFile(fullPath);
    return { name, fullPath, mtime };
  }));
}

async function sendArchive(res, files) {
  // клиент мог отключиться, пока шли проверки
  if (res.destroyed) return;

  res.setHeader('Content-Type', 'application/zip');
  res.setHeader('Content-Disposition', 'attachment; filename="bundle.zip"');

  const archive = archiver('zip', { zlib: { level: 9 } });

  // archive.abort() не закрывает файл, который читается в момент обрыва,
  // поэтому потоки чтения создаём сами и сами уничтожаем
  const sources = [];
  const stop = () => {
    archive.abort();
    sources.forEach((source) => source.destroy());
  };

  const fail = (err) => {
    console.error('Ошибка архивации:', err);
    stop();
    // обрываем соединение, чтобы неполный архив не выглядел успешно скачанным
    res.destroy();
  };
  archive.on('error', fail);
  archive.on('warning', fail);

  res.on('close', () => {
    if (!res.writableFinished) stop();
  });

  archive.pipe(res);

  for (const { name, fullPath, mtime } of files) {
    const source = fs.createReadStream(fullPath);
    sources.push(source);
    archive.append(source, { name, date: mtime });
  }

  const manifest = [
    `Дата сборки: ${new Date().toISOString()}`,
    `Файлов: ${files.length}`,
    '',
    ...files.map((f) => `- ${f.name}`),
    '',
  ].join('\n');
  archive.append(manifest, { name: 'manifest.txt' });

  await archive.finalize();
}

module.exports = { resolveSelection, sendArchive };
