const path = require('path');
const env = require('../config/env');
const LocalStorage = require('./local.storage');

const BACKEND_ROOT = path.resolve(__dirname, '../..');

const MIME_EXT = {
  'image/jpeg': '.jpg',
  'image/png': '.png',
  'image/webp': '.webp',
  'application/pdf': '.pdf',
};

let instance;

/** Storage abstraction: callers use save/getDownload/remove and never know the driver. */
function getStorage() {
  if (!instance) {
    if (env.STORAGE_DRIVER === 's3') {
      const S3Storage = require('./s3.storage');
      instance = new S3Storage();
    } else {
      const uploadDir = path.isAbsolute(env.UPLOAD_DIR)
        ? env.UPLOAD_DIR
        : path.resolve(BACKEND_ROOT, env.UPLOAD_DIR);
      instance = new LocalStorage(uploadDir);
    }
  }
  return instance;
}

const setStorage = (custom) => {
  instance = custom;
};

/** Saves a multer memory file for a tenant and returns the storage key. */
async function storeUpload(file, { societyId, folder }) {
  return getStorage().save({
    buffer: file.buffer,
    societyId: String(societyId),
    folder,
    ext: MIME_EXT[file.mimetype] || '',
    contentType: file.mimetype,
  });
}

module.exports = { getStorage, setStorage, storeUpload, MIME_EXT };
