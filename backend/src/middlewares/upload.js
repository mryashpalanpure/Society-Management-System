const multer = require('multer');
const env = require('../config/env');
const AppError = require('../utils/AppError');
const { MIME_EXT } = require('../storage');

/** Magic-number sniffing: never trust the client supplied mimetype/extension alone. */
function sniffMime(buf) {
  if (!buf || buf.length < 12) return null;
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'image/jpeg';
  if (buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])))
    return 'image/png';
  if (
    buf.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buf.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    return 'image/webp';
  }
  if (buf.subarray(0, 4).toString('ascii') === '%PDF') return 'application/pdf';
  return null;
}

const normalizeMime = (mime) => (mime === 'image/jpg' ? 'image/jpeg' : mime);

const fileFilter = (_req, file, cb) => {
  const mime = normalizeMime(file.mimetype);
  if (!MIME_EXT[mime]) {
    return cb(
      AppError.badRequest(
        'Only JPG, PNG, WEBP or PDF files are allowed',
        undefined,
        'INVALID_FILE_TYPE',
      ),
    );
  }
  file.mimetype = mime;
  return cb(null, true);
};

const translateMulterError = (err) => {
  if (err instanceof multer.MulterError) {
    if (err.code === 'LIMIT_FILE_SIZE') {
      return new AppError(413, `File too large (max ${env.MAX_UPLOAD_MB} MB)`, 'FILE_TOO_LARGE');
    }
    return AppError.badRequest(err.message, undefined, 'UPLOAD_ERROR');
  }
  return err;
};

/**
 * Single-file upload kept in memory (then handed to the storage service).
 * Checks: size limit, declared mimetype whitelist, real content signature must match.
 */
function uploadSingle(field, { required = false } = {}) {
  const upload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: env.maxUploadBytes, files: 1 },
    fileFilter,
  }).single(field);

  return (req, res, next) =>
    upload(req, res, (err) => {
      if (err) return next(translateMulterError(err));
      if (!req.file) {
        return required
          ? next(AppError.badRequest(`File "${field}" is required`, undefined, 'FILE_REQUIRED'))
          : next();
      }
      if (sniffMime(req.file.buffer) !== req.file.mimetype) {
        return next(
          AppError.badRequest(
            'File content does not match its type',
            undefined,
            'INVALID_FILE_CONTENT',
          ),
        );
      }
      return next();
    });
}

module.exports = { uploadSingle, sniffMime };
