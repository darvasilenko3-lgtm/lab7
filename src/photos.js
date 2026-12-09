const crypto = require('crypto');
const fs = require('fs/promises');
const path = require('path');

const MAX_PHOTO_SIZE = 5 * 1024 * 1024; 

function detectImageType(buf) {
    if (buf.length < 12) return null;
    if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'image/jpeg';
    if (buf.subarray(0, 8).equals(Buffer.from('89504e470d0a1a0a', 'hex'))) return 'image/png';
    const head6 = buf.subarray(0, 6).toString('ascii');
    if (head6 === 'GIF87a' || head6 === 'GIF89a') return 'image/gif';
    if (buf.subarray(0, 4).toString('ascii') === 'RIFF'
        && buf.subarray(8, 12).toString('ascii') === 'WEBP') return 'image/webp';
    return null;
}

const EXT = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/gif': 'gif', 'image/webp': 'webp' };

async function savePhoto(dir, buffer) {
    const type = detectImageType(buffer);
    if (!type) return null;
    const fileName = `${crypto.randomUUID()}.${EXT[type]}`; 
    await fs.writeFile(path.join(dir, fileName), buffer);
    return fileName;
}

async function deletePhoto(dir, fileName) {
    if (!fileName) return;
    await fs.rm(path.join(dir, fileName), { force: true });
}

module.exports = { MAX_PHOTO_SIZE, savePhoto, deletePhoto };