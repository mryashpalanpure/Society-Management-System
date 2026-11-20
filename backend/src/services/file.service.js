const AppError = require('../utils/AppError');
const { paymentRepo } = require('../repositories');
const { getStorage } = require('../storage');

/**
 * File access rules (tenant isolation applies to files too):
 *  - key must start with the caller's societyId
 *  - payment screenshots: secretary, or the member that owns that flat's payment
 *  - QR codes and expense bills: any member of the same society (transparency)
 */
async function open(ctx, key) {
  const [societyId, folder] = key.split('/');
  if (!societyId || societyId !== ctx.societyId || key.split('/').includes('..')) {
    throw AppError.notFound('File not found'); // 404, never reveal that another tenant's file exists
  }
  if (folder === 'payments' && ctx.user.role !== 'SECRETARY') {
    const own = await paymentRepo.exists(ctx.societyId, {
      screenshotKey: key,
      flatId: ctx.user.flatId,
    });
    if (!own) throw AppError.notFound('File not found');
  }
  return getStorage().getDownload(key);
}

module.exports = { open };
