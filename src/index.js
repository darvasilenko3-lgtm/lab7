require('dotenv').config();
const fs = require('fs');
const path = require('path');
const { Command } = require('commander');
const createApp = require('./app');
const pool = require('./db');

const program = new Command()
    .name('inventory-service')
    .requiredOption('--host <address>', 'адреса, на якій слухає сервер (наприклад 0.0.0.0)')
    .requiredOption('-p, --port <number>', 'порт сервера')
    .requiredOption('-d, --photo-dir <path>', 'директорія для файлів фото');

program.parse(process.argv);
const { host, port: rawPort, photoDir: rawDir } = program.opts();

const port = Number(rawPort);
if (!Number.isInteger(port) || port < 1 || port > 65535) {
    program.error(`error: порт має бути цілим числом від 1 до 65535, отримано "${rawPort}"`);
}

const photoDir = path.resolve(rawDir);
fs.mkdirSync(photoDir, { recursive: true });

const server = createApp({ photoDir }).listen(port, host, () => {
    console.log(`Сервер: http://${host}:${port}  (фото: ${photoDir})`);
});

function shutdown() {
    server.close(() => pool.end().then(() => process.exit(0)));
}
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);