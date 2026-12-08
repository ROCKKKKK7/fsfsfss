# Практическая работа №4.1: потоки, HTTP Range и архивация на лету

## Запуск

    npm install
    npm run bench    # задание 1.1
    npm start        # http://localhost:3000
    npm run dev      # то же с автоперезапуском

## Структура

- `benchmark.js` — буферизация против потоков
- `server.js` — маршруты
- `services/paths.js` — защита пути, проверка и список файлов
- `services/stream.js` — стриминг с Range (200 / 206 / 416)
- `services/archive.js` — проверка выбора и сборка ZIP
- `public/index.html` — плеер и архиватор

## Скриншоты (папка docs/)

![alt text](docs/bench.png)

![alt text](docs/manifest.png)

![alt text](docs/network.png)
