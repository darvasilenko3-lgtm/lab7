const express = require('express');
const multer = require('multer');
const path = require('path');
const pool = require('./db');
const { HttpError, methodNotAllowed } = require('./http');
const { MAX_PHOTO_SIZE } = require('./photos');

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

router.route('/items')
    .get(async (req, res) => {
        const { rows } = await pool.query('SELECT * FROM items ORDER BY created_at, id');
        res.json(rows.map((row) => toJson(req, row)));
    })
    .all(methodNotAllowed(['GET']));

router.route('/items/:id')
    .get(async (req, res) => {
        const row = await findItem(req.params.id);
        res.json(toJson(req, row));
    })
    .all(methodNotAllowed(['GET']));

module.exports = router;