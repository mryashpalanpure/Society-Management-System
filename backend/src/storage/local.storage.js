const fs = require('fs');
const fsp = require('fs/promises');
const path = require('path');
const crypto = require('crypto');
const AppError = require('../utils/AppError');

/** Development storage: files live on local disk under UPLOAD_DIR/<societyId>/<folder>/<uuid>.<ext>. */
class LocalStorage {
  constructor(baseDir) {
    this.baseDir = path.resolve(baseDir);
  }

  resolve(key) {
    const full = path.resolve(this.baseDir, key);
    if (!full.startsWith(this.baseDir + path.sep)) throw AppError.badRequest('Invalid file key');
    return full;
  }

  async save({ buffer, societyId, folder, ext }) {
    const key = `${societyId}/${folder}/${crypto.randomUUID()}${ext}`;
    const full = this.resolve(key);
    await fsp.mkdir(path.dirname(full), { recursive: true });
    await fsp.writeFile(full, buffer);
    return key;
  }

  async getDownload(key) {
    const full = this.resolve(key);
    try {
      await fsp.access(full);
    } catch {
      throw AppError.notFound('File not found');
    }
    return { stream: fs.createReadStream(full) };
  }

  async remove(key) {
    await fsp.rm(this.resolve(key), { force: true });
  }
}

module.exports = LocalStorage;
