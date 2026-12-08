const path = require('path');
const express = require('express');
const { listFiles } = require('./services/paths');
const { streamMedia } = require('./services/stream');
const { resolveSelection, sendArchive } = require('./services/archive');

const MEDIA_DIR = path.join(__dirname, 'media');
const FILES_DIR = path.join(__dirname, 'files');
const PORT = process.env.PORT || 3000;

const app = express();
app.use(express.static(path.join(__dirname, 'public')));

app.get('/api/media', async (req, res) => {
  const files = await listFiles(MEDIA_DIR);
  res.json(files.filter((f) => /\.(mp4|webm|mp3)$/i.test(f.name)));
});

app.get('/api/stream/:filename', (req, res) =>
  streamMedia(req, res, MEDIA_DIR, req.params.filename));

app.get('/api/files', async (req, res) => {
  res.json(await listFiles(FILES_DIR));
});

app.get('/api/archive', async (req, res) => {
  const files = await resolveSelection(FILES_DIR, req.query.files);
  await sendArchive(res, files);
});

// Express 5 сам передаёт сюда ошибки из async-обработчиков
app.use((err, req, res, next) => {
  const status = err.status || 500;
  if (status >= 500) console.error(err);
  if (res.headersSent) return res.destroy();
  res.status(status).json({ error: status >= 500 ? 'Внутренняя ошибка сервера' : err.message });
});

app.listen(PORT, (err) => {
  if (err) throw err;
  console.log(`Сервер запущен: http://localhost:${PORT}`);
});
