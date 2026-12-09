const multer = require('multer');

class HttpError extends Error {
    constructor(status, errorCode, message) {
        super(message);
        this.status = status;
        this.errorCode = errorCode;
    }
}

function methodNotAllowed(methods) {
    return (req, res) => {
        res.set('Allow', methods.join(', '));
        throw new HttpError(405, 'method_not_allowed',
            `Метод ${req.method} не підтримується для цього ресурсу`);
    };
}

function esc(value) {
    return String(value).replace(/[&<>"']/g, (c) =>
        ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
}

function wantsHtml(req) {
    return req.accepts(['json', 'html']) === 'html';
}

function htmlPage(title, body) {
    return `<!DOCTYPE html><html lang="uk"><head><meta charset="utf-8"><title>${esc(title)}</title></head>
<body><h1>${esc(title)}</h1>${body}
<p><a href="/forms/register">Реєстрація</a> | <a href="/forms/search">Пошук</a> | <a href="/docs">Документація</a></p>
</body></html>`;
}

function errorHandler(err, req, res, next) {
    if (res.headersSent) return next(err);

    let status = 500;
    let errorCode = 'internal_error';
    let message = 'Внутрішня помилка сервера';

    if (err instanceof HttpError) {
        status = err.status;
        errorCode = err.errorCode;
        message = err.message;
    } else if (err instanceof multer.MulterError) {
        status = err.code === 'LIMIT_FILE_SIZE' ? 413 : 400;
        errorCode = status === 413 ? 'payload_too_large' : 'upload_error';
        message = status === 413 ? 'Файл завеликий (максимум 5 МБ)' : 'Некоректна передача файлу';
    } else if (err.type === 'entity.parse.failed') {
        status = 400; errorCode = 'invalid_json'; message = 'Некоректний JSON';
    } else if (err.type === 'entity.too.large') {
        status = 413; errorCode = 'payload_too_large'; message = 'Тіло запиту завелике';
    } else {
        console.error(err); 
    }

    if (wantsHtml(req)) {
        return res.status(status).type('html').send(htmlPage(`Помилка ${status}`, `<p>${esc(message)}</p>`));
    }
    res.status(status).json({ error: { code: errorCode, message } });
}

module.exports = { HttpError, methodNotAllowed, wantsHtml, htmlPage, esc, errorHandler };