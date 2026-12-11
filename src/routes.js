const express = require('express');
const multer = require('multer');
const path = require('path');
const fs = require('fs/promises');
const pool = require('./db');
const { HttpError, methodNotAllowed, wantsHtml, htmlPage, esc } = require('./http');
const { MAX_PHOTO_SIZE, savePhoto, deletePhoto } = require('./photos');

const router = express.Router();
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const upload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: MAX_PHOTO_SIZE, files: 1 },
});

function toJson(req, row) {
    return {
        id: row.id,
        name: row.name,
        description: row.description,
        photo_url: row.photo_file ? `${req.protocol}://${req.get('host')}/items/${row.id}/photo` : null,
        created_at: row.created_at,
        updated_at: row.updated_at,
    };
}

async function findItem(id) {
    if (!UUID_RE.test(id)) throw new HttpError(400, 'invalid_id', 'ID має бути UUID');
    const { rows } = await pool.query('SELECT * FROM items WHERE id = $1', [id]);
    if (!rows[0]) throw new HttpError(404, 'item_not_found', 'Річ не знайдено');
    return rows[0];
}

function requireMultipart(req) {
    if (!req.is('multipart/form-data')) {
        throw new HttpError(415, 'unsupported_media_type', 'Очікується multipart/form-data');
    }
}

function requireJson(req) {
    if (!req.is('application/json')) {
        throw new HttpError(415, 'unsupported_media_type', 'Очікується application/json');
    }
}


router.route('/forms/register')
    .get((req, res) => res.sendFile(path.join(__dirname, '..', 'public', 'register.html')))
    .all(methodNotAllowed(['GET']));


router.route('/items')
    .get(async (req, res) => {
        const { rows } = await pool.query('SELECT * FROM items ORDER BY created_at, id');
        res.json(rows.map((row) => toJson(req, row)));
    })
    .post(upload.single('photo'), async (req, res) => {
        requireMultipart(req);

        const name = String(req.body.name ?? '').trim();
        if (!name) throw new HttpError(400, 'name_required', 'Назва є обов\'язковою');
        if (name.length > 200) throw new HttpError(400, 'name_too_long', 'Назва довша за 200 символів');
        const description = String(req.body.description ?? '').trim() || null;


        let photoFile = null;
        if (req.file && req.file.size > 0) {
            photoFile = await savePhoto(req.app.locals.photoDir, req.file.buffer);
            if (!photoFile) {
                throw new HttpError(415, 'unsupported_media_type', 'Файл не є зображенням JPEG, PNG, GIF або WebP');
            }
        }

        let row;
        try {
            const result = await pool.query(
                'INSERT INTO items (name, description, photo_file) VALUES ($1, $2, $3) RETURNING *',
                [name, description, photoFile],
            );
            row = result.rows[0];
        } catch (err) {
            await deletePhoto(req.app.locals.photoDir, photoFile); 
            throw err;
        }

        res.location(`/items/${row.id}`);
        if (wantsHtml(req)) {
            return res.status(201).type('html').send(htmlPage('Річ зареєстровано',
                `<p>ID: <code>${esc(row.id)}</code></p>
         <p>Назва: ${esc(row.name)}</p>
         <p><a href="/items/${row.id}">Дані речі (JSON)</a></p>`));
        }
        res.status(201).json(toJson(req, row));
    })
    .all(methodNotAllowed(['GET', 'POST']));


router.route('/items/:id')
    .get(async (req, res) => {
        const row = await findItem(req.params.id);
        res.json(toJson(req, row));
    })
    .patch(async (req, res) => {
        requireJson(req);
        const current = await findItem(req.params.id);
        const body = req.body;

        if (!body || typeof body !== 'object' || Array.isArray(body)) {
            throw new HttpError(400, 'invalid_body', 'Очікується JSON-об\'єкт');
        }
        const unknown = Object.keys(body).filter((k) => k !== 'name' && k !== 'description');
        if (unknown.length) throw new HttpError(400, 'unknown_field', `Невідомі поля: ${unknown.join(', ')}`);

        let name = current.name;
        if ('name' in body) {
            if (typeof body.name !== 'string' || !body.name.trim()) {
                throw new HttpError(400, 'name_required', 'Назва не може бути порожньою');
            }
            if (body.name.trim().length > 200) throw new HttpError(400, 'name_too_long', 'Назва довша за 200 символів');
            name = body.name.trim();
        }

        let description = current.description;
        if ('description' in body) {
            if (body.description !== null && typeof body.description !== 'string') {
                throw new HttpError(400, 'invalid_description', 'Опис має бути рядком або null');
            }
            description = body.description?.trim() || null;
        }

        const { rows } = await pool.query(
            'UPDATE items SET name = $1, description = $2, updated_at = now() WHERE id = $3 RETURNING *',
            [name, description, current.id],
        );
        res.json(toJson(req, rows[0]));
    })
    .delete(async (req, res) => {
        const row = await findItem(req.params.id);
        await pool.query('DELETE FROM items WHERE id = $1', [row.id]);
        await deletePhoto(req.app.locals.photoDir, row.photo_file);
        res.status(204).end();
    })
    .all(methodNotAllowed(['GET', 'PATCH', 'DELETE']));

router.route('/items/:id/photo')
    .get(async (req, res) => {
        const row = await findItem(req.params.id);
        if (!row.photo_file) throw new HttpError(404, 'photo_not_found', 'У речі немає фото');

        const file = path.join(req.app.locals.photoDir, row.photo_file);
        try {
            await fs.access(file);
        } catch {
            throw new HttpError(404, 'photo_not_found', 'Файл фото відсутній на диску');
        }
        res.set('X-Content-Type-Options', 'nosniff');
        return res.sendFile(file);
    })
    .put(upload.single('photo'), async (req, res) => {
        requireMultipart(req);
        const row = await findItem(req.params.id);
        const dir = req.app.locals.photoDir;

        if (!req.file || req.file.size === 0) {
            throw new HttpError(400, 'photo_required', 'Додайте файл у полі photo');
        }
        const newFile = await savePhoto(dir, req.file.buffer);
        if (!newFile) {
            throw new HttpError(415, 'unsupported_media_type', 'Файл не є зображенням JPEG, PNG, GIF або WebP');
        }

        let updated;
        try {
            const result = await pool.query(
                'UPDATE items SET photo_file = $1, updated_at = now() WHERE id = $2 RETURNING *',
                [newFile, row.id],
            );
            updated = result.rows[0];
        } catch (err) {
            await deletePhoto(dir, newFile);
            throw err;
        }

        await deletePhoto(dir, row.photo_file); 
        res.json(toJson(req, updated));
    })
    .all(methodNotAllowed(['GET', 'PUT']));

router.route('/forms/search')
    .get((req, res) => res.sendFile(path.join(__dirname, '..', 'public', 'search.html')))
    .all(methodNotAllowed(['GET']));

router.route('/search')
    .get(async (req, res) => {
        const id = typeof req.query.id === 'string' ? req.query.id.trim() : '';
        if (!id) throw new HttpError(400, 'id_required', 'Вкажіть ID речі');

        const withPhoto = Object.prototype.hasOwnProperty.call(req.query, 'includePhoto');

        const row = await findItem(id);
        const item = toJson(req, row);
        if (!withPhoto) delete item.photo_url;

        if (wantsHtml(req)) {
            const img = withPhoto && item.photo_url
                ? `<p><img src="${esc(item.photo_url)}" alt="Фото речі" style="max-width:300px"></p>`
                : '';
            return res.type('html').send(htmlPage('Результат пошуку',
                `<p>ID: <code>${esc(row.id)}</code></p>
         <p>Назва: ${esc(row.name)}</p>
         <p>Опис: ${esc(row.description ?? '—')}</p>${img}`));
        }
        res.json(item);
    })
    .all(methodNotAllowed(['GET']));

    //зміна змісту файла для частини 4

module.exports = router;