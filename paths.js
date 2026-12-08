const fs = require('fs');
const path = require('path');

class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

// Защита от Path Traversal: возвращает абсолютный путь строго внутри baseDir
function safePath(baseDir, name) {
  if (typeof name !== 'string' || !name || name.includes('\0') ||
      name.includes('\\') || name !== path.basename(name)) {
    throw new HttpError(400, 'Недопустимое имя файла');
  }
  const base = path.resolve(baseDir);
  const full = path.resolve(base, name);
  // path.sep не даёт принять соседнюю папку вроде media-secret/
  if (!full.startsWith(base + path.sep)) {
    throw new HttpError(400, 'Недопустимое имя файла');
  }
  return full;
}

async function statFile(fullPath) {
  try {
    const stats = await fs.promises.stat(fullPath);
    if (stats.isFile()) return stats;
  } catch (err) {
    if (!['ENOENT', 'ENOTDIR', 'ENAMETOOLONG'].includes(err.code)) throw err;
  }
  throw new HttpError(404, 'Файл не найден');
}

// Только файлы, без подпапок и скрытых файлов
async function listFiles(dir) {
  const entries = await fs.promises.readdir(dir, { withFileTypes: true });
  const files = entries.filter((e) => e.isFile() && !e.name.startsWith('.'));
  return Promise.all(files.map(async (e) => ({
    name: e.name,
    size: (await fs.promises.stat(path.join(dir, e.name))).size,
  })));
}

module.exports = { HttpError, safePath, statFile, listFiles };
