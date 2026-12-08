const fs = require('fs');
const path = require('path');
const { pipeline } = require('stream/promises');
const { safePath, statFile } = require('./paths');

const CHUNK_SIZE = 1024 * 1024; // 1 МБ для открытых диапазонов "bytes=N-"

const MIME_TYPES = {
  '.mp4': 'video/mp4',
  '.webm': 'video/webm',
  '.mp3': 'audio/mpeg',
};

const getMimeType = (name) =>
  MIME_TYPES[path.extname(name).toLowerCase()] || 'application/octet-stream';

// Возвращает { start, end } или null, если диапазон нельзя удовлетворить
function parseRange(header, fileSize) {
  const match = /^bytes=(\d*)-(\d*)$/.exec(header);
  if (!match || (!match[1] && !match[2])) return null;

  let start;
  let end;
  if (!match[1]) {
    // суффиксный диапазон "bytes=-500": последние 500 байт
    const length = Number(match[2]);
    if (length === 0) return null;
    start = Math.max(fileSize - length, 0);
    end = fileSize - 1;
  } else {
    start = Number(match[1]);
    const requestedEnd = match[2] ? Number(match[2]) : start + CHUNK_SIZE - 1;
    end = Math.min(requestedEnd, fileSize - 1);
  }

  if (start >= fileSize || start > end) return null;
  return { start, end };
}

async function streamMedia(req, res, mediaDir, filename) {
  const fullPath = safePath(mediaDir, filename);
  const { size } = await statFile(fullPath);
  const headers = { 'Accept-Ranges': 'bytes', 'Content-Type': getMimeType(filename) };

  let status = 200;
  let range;
  if (req.headers.range !== undefined) {
    range = parseRange(req.headers.range, size);
    if (!range) {
      return res.status(416).set('Content-Range', `bytes */${size}`).end();
    }
    status = 206;
    headers['Content-Range'] = `bytes ${range.start}-${range.end}/${size}`;
    // диапазон включительный, поэтому + 1
    headers['Content-Length'] = range.end - range.start + 1;
  } else {
    headers['Content-Length'] = size;
  }

  res.writeHead(status, headers);
  if (req.method === 'HEAD') return res.end();

  try {
    // pipeline закроет файловый дескриптор, даже если клиент оборвал соединение
    await pipeline(fs.createReadStream(fullPath, range), res);
  } catch (err) {
    // обрыв при перемотке или закрытии вкладки — штатная ситуация
    if (err.code !== 'ERR_STREAM_PREMATURE_CLOSE') console.error('Ошибка стриминга:', err);
  }
}

module.exports = { streamMedia, parseRange };
