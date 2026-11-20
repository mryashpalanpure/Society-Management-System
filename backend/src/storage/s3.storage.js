const crypto = require('crypto');
const env = require('../config/env');

/**
 * S3-compatible storage (AWS S3, MinIO, Cloudflare R2...). Selected with STORAGE_DRIVER=s3.
 * The AWS SDK is loaded lazily so local development does not need it.
 */
class S3Storage {
  constructor() {
    this.sdk = require('@aws-sdk/client-s3');

    this.presigner = require('@aws-sdk/s3-request-presigner');
    this.bucket = env.S3_BUCKET;
    this.client = new this.sdk.S3Client({
      region: env.S3_REGION,
      endpoint: env.S3_ENDPOINT || undefined,
      forcePathStyle: env.S3_FORCE_PATH_STYLE,
      credentials: env.S3_ACCESS_KEY_ID
        ? { accessKeyId: env.S3_ACCESS_KEY_ID, secretAccessKey: env.S3_SECRET_ACCESS_KEY }
        : undefined,
    });
  }

  async save({ buffer, societyId, folder, ext, contentType }) {
    const key = `${societyId}/${folder}/${crypto.randomUUID()}${ext}`;
    await this.client.send(
      new this.sdk.PutObjectCommand({
        Bucket: this.bucket,
        Key: key,
        Body: buffer,
        ContentType: contentType,
      }),
    );
    return key;
  }

  /** Authorisation already happened in the API; hand the browser a 60s pre-signed URL. */
  async getDownload(key) {
    const url = await this.presigner.getSignedUrl(
      this.client,
      new this.sdk.GetObjectCommand({ Bucket: this.bucket, Key: key }),
      { expiresIn: 60 },
    );
    return { redirectUrl: url };
  }

  async remove(key) {
    await this.client.send(new this.sdk.DeleteObjectCommand({ Bucket: this.bucket, Key: key }));
  }
}

module.exports = S3Storage;
