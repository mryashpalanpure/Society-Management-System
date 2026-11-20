const AppError = require('../utils/AppError');
const { societyRepo } = require('../repositories');
const { storeUpload } = require('../storage');
const { sendMail } = require('../utils/mailer');
const audit = require('./audit.service');

const listForAdmin = ({ status } = {}) => societyRepo.find(status ? { status } : {});

async function setStatus(id, { status, reason }, admin) {
  const society = await societyRepo.findById(id);
  if (!society) throw AppError.notFound('Society not found');
  const updated = await societyRepo.updateById(id, {
    status,
    rejectionReason: status === 'REJECTED' ? reason : undefined,
    reviewedBy: admin.id,
    reviewedAt: new Date(),
  });
  await sendMail({
    to: society.secretary.email,
    subject: `Your society "${society.name}" was ${status.toLowerCase()}`,
    text:
      status === 'APPROVED'
        ? 'Your society is approved. You can now log in and add buildings and flats.'
        : `Your society registration was rejected. Reason: ${reason}`,
  });
  return updated;
}

async function listPublic() {
  const societies = await societyRepo.find({ status: 'APPROVED' }, { name: 1 });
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

module.exports = { listForAdmin, setStatus, listPublic, getMine, updateBankDetails };
