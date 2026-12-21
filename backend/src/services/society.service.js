const AppError = require('../utils/AppError');
const { societyRepo } = require('../repositories');
const { storeUpload } = require('../storage');
const audit = require('./audit.service');

const listForAdmin = () => societyRepo.find({});

async function listPublic() {
  const societies = await societyRepo.find({}, { name: 1 });
  return societies.map(({ _id, name, city }) => ({ _id, name, city }));
}

async function getMine(societyId) {
  const society = await societyRepo.findById(societyId);
  if (!society) throw AppError.notFound('Society not found');
  return society;
}

async function updateBankDetails(ctx, details, qrFile) {
  const update = { bankDetails: details };
  if (qrFile)
    update.upiQrKey = await storeUpload(qrFile, { societyId: ctx.societyId, folder: 'qr' });
  const updated = await societyRepo.updateById(ctx.societyId, update);
  await audit.record(ctx, 'BANK_DETAILS_UPDATED', 'Society', ctx.societyId);
  return updated;
}

module.exports = { listForAdmin, listPublic, getMine, updateBankDetails };
