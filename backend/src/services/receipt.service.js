const PDFDocument = require('pdfkit');

const line = (doc, label, value) => {
  doc
    .font('Helvetica-Bold')
    .text(`${label}: `, { continued: true })
    .font('Helvetica')
    .text(String(value ?? '-'));
};

/** Builds a payment receipt PDF in memory and resolves with a Buffer. */
function generateReceiptPdf({ payment, collection, society, building, flat, resident }) {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({
      size: 'A4',
      margin: 50,
      info: { Title: `Receipt ${payment.receiptNo}` },
    });
    const chunks = [];
    doc.on('data', (c) => chunks.push(c));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    doc.font('Helvetica-Bold').fontSize(20).text(society.name, { align: 'center' });
    doc
      .font('Helvetica')
      .fontSize(10)
      .text(`${society.address}, ${society.city}`, { align: 'center' });
    doc
      .moveDown(1.5)
      .font('Helvetica-Bold')
      .fontSize(16)
      .text('PAYMENT RECEIPT', { align: 'center' });
    doc
      .moveTo(50, doc.y + 6)
      .lineTo(545, doc.y + 6)
      .stroke();
    doc.moveDown(1.5).fontSize(11);

    line(doc, 'Receipt no', payment.receiptNo);
    line(
      doc,
      'Date',
      new Date(payment.verifiedAt || payment.submittedAt || Date.now()).toISOString().slice(0, 10),
    );
    line(doc, 'Status', 'PAID');
    line(doc, 'Received from', resident?.name);
    if (resident?.email) line(doc, 'Email', resident.email);
    if (resident?.mobile) line(doc, 'Mobile', resident.mobile);
    line(doc, 'Flat', `${building?.name || '-'}-${flat?.number || '-'}`);
    line(doc, 'Towards', collection?.title);
    line(doc, 'Payment method', payment.method);
    line(doc, 'Transaction id (UTR)', payment.utr);
    doc
      .moveDown()
      .font('Helvetica-Bold')
      .fontSize(14)
      .text(`Amount received: Rs. ${payment.amount}`);
    doc
      .moveDown(3)
      .font('Helvetica')
      .fontSize(9)
      .text('This is a computer generated receipt and needs no signature.', {
        align: 'center',
      });
    doc.end();
  });
}

module.exports = { generateReceiptPdf };
