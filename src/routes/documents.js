const express = require('express');
const fs = require('fs');
const path = require('path');
const PDFDocument = require('pdfkit');
const jwt = require('jsonwebtoken');

const router = express.Router();

// Middleware to verify JWT token
const verifyToken = (req, res, next) => {
  const authHeader = req.headers.authorization;
  if (!authHeader) {
    return res.status(401).json({ error: 'No token provided' });
  }

  const token = authHeader.split(' ')[1];

  try {
    const decoded = jwt.verify(token, process.env.JWT_SECRET);
    req.user = decoded;
    next();
  } catch (error) {
    res.status(401).json({ error: 'Invalid token' });
  }
};

/**
 * POST /api/documents/work-order-pdf
 * Generate PDF document from work order JSON
 * Body: { woNumber: "WO-2026-12345", customerName: "John Smith" }
 */
router.post('/work-order-pdf', verifyToken, (req, res) => {
  try {
    const { woNumber, customerName } = req.body;

    if (!woNumber || !customerName) {
      return res.status(400).json({ error: 'woNumber and customerName are required' });
    }

    // Construct path to work order JSON
    const customerPath = path.join(__dirname, `../../database/customers/${customerName.replace(/\s+/g, '_')}`);
    const workOrderPath = path.join(customerPath, woNumber, 'work_order.json');

    if (!fs.existsSync(workOrderPath)) {
      return res.status(404).json({ error: 'Work order not found' });
    }

    // Read work order data
    const workOrderData = JSON.parse(fs.readFileSync(workOrderPath, 'utf8'));

    // Create PDF
    const doc = new PDFDocument({ margin: 50 });
    const filename = `${woNumber}_${customerName.replace(/\s+/g, '_')}.pdf`;
    const filepath = path.join(customerPath, woNumber, filename);

    // Pipe to file
    const stream = fs.createWriteStream(filepath);
    doc.pipe(stream);

    // Header
    doc.fontSize(24).font('Helvetica-Bold').text('SANROMAN SHOP', { align: 'center' });
    doc.fontSize(12).font('Helvetica').text('Service Work Order', { align: 'center' });
    doc.moveDown(0.5);

    // Work Order Number and Date
    doc.fontSize(11).font('Helvetica-Bold').text(`Work Order: ${workOrderData.woNumber}`, 50, doc.y);
    doc.fontSize(10).font('Helvetica').text(`Created: ${new Date(workOrderData.createdAt).toLocaleDateString()}`, 50, doc.y);
    doc.moveDown(1);

    // Customer Section
    doc.fontSize(12).font('Helvetica-Bold').text('CUSTOMER INFORMATION');
    doc.moveTo(50, doc.y).lineTo(550, doc.y).stroke();
    doc.moveDown(0.5);

    doc.fontSize(10).font('Helvetica');
    doc.text(`Name: ${workOrderData.customerName}`);
    doc.text(`Customer ID: ${workOrderData.customerId}`);
    doc.moveDown(0.5);

    // Vehicle Information
    if (workOrderData.vehicleInfo) {
      doc.fontSize(12).font('Helvetica-Bold').text('VEHICLE INFORMATION');
      doc.moveTo(50, doc.y).lineTo(550, doc.y).stroke();
      doc.moveDown(0.5);

      doc.fontSize(10).font('Helvetica');
      doc.text(`Year: ${workOrderData.vehicleInfo.year}`);
      doc.text(`Make/Model: ${workOrderData.vehicleInfo.make} ${workOrderData.vehicleInfo.model}`);
      if (workOrderData.vehicleInfo.vin) {
        doc.text(`VIN: ${workOrderData.vehicleInfo.vin}`);
      }
      doc.moveDown(0.5);
    }

    // QC Checklist
    if (workOrderData.qcChecklist) {
      const checkedItems = Object.keys(workOrderData.qcChecklist).filter(
        key => workOrderData.qcChecklist[key] === true
      );
      
      if (checkedItems.length > 0) {
        doc.fontSize(12).font('Helvetica-Bold').text('QC CHECKLIST');
        doc.moveTo(50, doc.y).lineTo(550, doc.y).stroke();
        doc.moveDown(0.5);

        doc.fontSize(10).font('Helvetica');
        checkedItems.forEach(key => {
          doc.text(`✓ ${key.charAt(0).toUpperCase() + key.slice(1)}`);
        });
        doc.moveDown(0.5);
      }
    }

    // Observations
    if (workOrderData.observations) {
      doc.fontSize(12).font('Helvetica-Bold').text('OBSERVATIONS');
      doc.moveTo(50, doc.y).lineTo(550, doc.y).stroke();
      doc.moveDown(0.5);

      doc.fontSize(10).font('Helvetica');
      doc.text(workOrderData.observations, { align: 'left', width: 500 });
      doc.moveDown(0.5);
    }

    // Status
    doc.fontSize(12).font('Helvetica-Bold').text('STATUS');
    doc.moveTo(50, doc.y).lineTo(550, doc.y).stroke();
    doc.moveDown(0.5);
    doc.fontSize(10).font('Helvetica').text(workOrderData.status.toUpperCase());
    doc.moveDown(1);

    // Audit Trail
    doc.fontSize(12).font('Helvetica-Bold').text('AUDIT TRAIL');
    doc.moveTo(50, doc.y).lineTo(550, doc.y).stroke();
    doc.moveDown(0.5);

    if (workOrderData.auditTrail && workOrderData.auditTrail.length > 0) {
      doc.fontSize(9).font('Helvetica');
      workOrderData.auditTrail.forEach(entry => {
        const timestamp = new Date(entry.timestamp).toLocaleString();
        doc.text(`${timestamp} - ${entry.action.toUpperCase()} by ${entry.user} (${entry.role})`);
      });
    }

    // Footer
    doc.moveDown(1);
    doc.fontSize(8).font('Helvetica').text('Generated by Sanroman Service Writer System', { align: 'center' });
    doc.text(`Generated at: ${new Date().toLocaleString()}`, { align: 'center' });

    // Finalize PDF
    doc.end();

    stream.on('finish', () => {
      console.log(`[PDF] ✓ Generated work order PDF: ${path.resolve(filepath)}`);
      res.json({
        success: true,
        message: 'Work order PDF generated successfully',
        filename: filename,
        path: filepath,
        woNumber: woNumber
      });
    });

    stream.on('error', (err) => {
      console.error('[PDF] Error writing file:', err);
      res.status(500).json({ error: 'Failed to generate PDF' });
    });

  } catch (error) {
    console.error('[PDF] Error generating work order PDF:', error);
    res.status(500).json({ error: 'Failed to generate work order PDF' });
  }
});

/**
 * GET /api/documents/work-order-pdf/:woNumber/:customerName
 * Retrieve/download generated PDF
 */
router.get('/work-order-pdf/:woNumber/:customerName', verifyToken, (req, res) => {
  try {
    const { woNumber, customerName } = req.params;
    const decodedName = decodeURIComponent(customerName);

    const customerPath = path.join(__dirname, `../../database/customers/${decodedName.replace(/\s+/g, '_')}`);
    const filename = `${woNumber}_${decodedName.replace(/\s+/g, '_')}.pdf`;
    const filepath = path.join(customerPath, woNumber, filename);

    if (!fs.existsSync(filepath)) {
      return res.status(404).json({ error: 'PDF not found. Generate it first.' });
    }

    res.download(filepath, filename, (err) => {
      if (err) {
        console.error('[PDF] Download error:', err);
      }
    });

  } catch (error) {
    console.error('[PDF] Error retrieving PDF:', error);
    res.status(500).json({ error: 'Failed to retrieve PDF' });
  }
});

module.exports = router;
