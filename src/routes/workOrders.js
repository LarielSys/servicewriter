const express = require('express');
const fs = require('fs');
const path = require('path');
const { v4: uuidv4 } = require('uuid');
const jwt = require('jsonwebtoken');
const { trackOperation } = require('./debug');

const router = express.Router();

// Middleware to verify JWT token
const verifyToken = (req, res, next) => {
  const authHeader = req.headers.authorization;
  if (!authHeader) {
    console.error('[TOKEN] No authorization header');
    return res.status(401).json({ error: 'No token provided' });
  }

  console.log(`[TOKEN] Authorization header: ${authHeader.substring(0, 80)}...`);
  const token = authHeader.split(' ')[1];
  console.log(`[TOKEN] Extracted token: ${token ? token.substring(0, 80) + '...' : 'NULL'}`);
  
  try {
    console.log(`[TOKEN] Verifying token, JWT_SECRET length: ${process.env.JWT_SECRET.length}`);
    const decoded = jwt.verify(token, process.env.JWT_SECRET);
    req.user = decoded;
    console.log(`[TOKEN] ✓ Token verified for user: ${decoded.userName}`);
    next();
  } catch (error) {
    console.error(`[TOKEN] ✗ Verification failed: ${error.name}: ${error.message}`);
    console.error(`[TOKEN] Token value: ${token}`);
    console.error(`[TOKEN] Token length: ${token ? token.length : 0}`);
    if (error.name === 'TokenExpiredError') {
      return res.status(401).json({ error: 'Token expired', expiredAt: error.expiredAt });
    }
    res.status(401).json({ error: 'Invalid token', details: error.message });
  }
};

/**
 * POST /api/work-orders/create
 * Service Writer submits completed intake form
 */
router.post('/create', verifyToken, (req, res) => {
  const requestStartTime = Date.now();
  try {
    // Generate Work Order Number (WO-YYYY-XXXXX)
    const woNumber = `WO-${new Date().getFullYear()}-${String(Math.floor(Math.random() * 100000)).padStart(5, '0')}`;
    
    const { customerName, vehicleInfo, qcChecklist, observations, photos, routing } = req.body;

    // Validate required fields
    if (!customerName || customerName.trim() === '') {
      console.error('[WORK_ORDER] Error: customerName is required');
      return res.status(400).json({ 
        error: 'Customer name is required',
        details: 'customerName field is missing or empty'
      });
    }

    if (!vehicleInfo || typeof vehicleInfo !== 'object') {
      console.error('[WORK_ORDER] Error: vehicleInfo is required');
      return res.status(400).json({ 
        error: 'Vehicle information is required',
        details: 'vehicleInfo object is missing'
      });
    }

    if (!qcChecklist || typeof qcChecklist !== 'object') {
      console.error('[WORK_ORDER] Error: qcChecklist is required');
      return res.status(400).json({ 
        error: 'QC Checklist is required',
        details: 'qcChecklist object is missing'
      });
    }

    // Create customer folder
    const customerId = `CUST-${uuidv4().substring(0, 8).toUpperCase()}`;
    const customerPath = path.join(__dirname, `../../database/customers/${customerName.replace(/\s+/g, '_')}`);
    const jobPath = path.join(customerPath, woNumber);

    // Log the absolute paths being used
    console.log(`[WORK_ORDER] Creating work order for: ${customerName}`);
    console.log(`[WORK_ORDER] Full customer path: ${path.resolve(customerPath)}`);
    console.log(`[WORK_ORDER] Full job path: ${path.resolve(jobPath)}`);
    console.log(`[WORK_ORDER] Work order number: ${woNumber}`);

    const dirStartTime = Date.now();
    if (!fs.existsSync(jobPath)) {
      fs.mkdirSync(jobPath, { recursive: true });
      fs.mkdirSync(path.join(jobPath, 'photos'), { recursive: true });
      console.log(`[WORK_ORDER] ✓ Created directory: ${path.resolve(jobPath)} (${Date.now() - dirStartTime}ms)`);
    }

    // Save work order data
    const workOrderData = {
      woNumber: woNumber,
      customerId: customerId,
      createdBy: req.user.qrId,
      createdAt: new Date(),
      customerName: customerName,
      vehicleInfo: vehicleInfo,
      qcChecklist: qcChecklist,
      observations: observations,
      routing: routing,
      status: 'intake_complete',
      auditTrail: [
        {
          timestamp: new Date(),
          action: 'intake_submitted',
          user: req.user.userName,
          role: req.user.role
        }
      ]
    };

    const saveStartTime = Date.now();
    fs.writeFileSync(
      path.join(jobPath, 'work_order.json'),
      JSON.stringify(workOrderData, null, 2)
    );
    console.log(`[WORK_ORDER] ✓ Saved work order file (${Date.now() - saveStartTime}ms)`);

    // Create search index entry immediately (before responding)
    const indexPath = path.join(__dirname, '../../database/search_index.json');
    let searchIndex = [];
    if (fs.existsSync(indexPath)) {
      searchIndex = JSON.parse(fs.readFileSync(indexPath, 'utf8'));
    }
    searchIndex.push({
      woNumber: woNumber,
      customerId: customerId,
      customerName: customerName,
      customerPath: customerPath.replace(__dirname, ''),
      createdAt: new Date()
    });
    fs.writeFileSync(indexPath, JSON.stringify(searchIndex, null, 2));

    // RESPOND IMMEDIATELY (don't wait for photos)
    const responseTime = Date.now() - requestStartTime;
    console.log(`[WORK_ORDER] ✓ Work order created and indexed in ${responseTime}ms`);
    console.log(`[WORK_ORDER] Photos will be saved in background (${photos ? photos.length : 0} photos)`);
    trackOperation('work-order.create', responseTime, 'success');
    
    // Send response to client immediately
    res.json({
      success: true,
      workOrderNumber: woNumber,
      customerId: customerId,
      message: 'Work order created successfully',
      routing: routing,
      _debug: {
        responseTime: responseTime,
        photoCount: photos ? photos.length : 0
      }
    });

    // BACKGROUND: Save photos asynchronously (don't block response)
    if (photos && photos.length > 0) {
      setImmediate(() => {
        const photoStartTime = Date.now();
        let photosSaved = 0;
        photos.forEach((photo, index) => {
          try {
            // Handle base64 data URLs from tablet (data:image/png;base64,...)
            let imageBuffer;
            if (typeof photo.data === 'string') {
              if (photo.data.startsWith('data:')) {
                // Extract base64 data from data URL
                const base64Data = photo.data.split(',')[1];
                imageBuffer = Buffer.from(base64Data, 'base64');
              } else {
                // Assume it's already base64
                imageBuffer = Buffer.from(photo.data, 'base64');
              }
            } else {
              imageBuffer = photo.data;
            }

            // Get file extension from photo name or use .png default
            const ext = photo.name ? photo.name.split('.').pop().toLowerCase() : 'png';
            const photoPath = path.join(jobPath, `photos/photo_${String(index + 1).padStart(3, '0')}.${ext}`);
            fs.writeFileSync(photoPath, imageBuffer);
            photosSaved++;
          } catch (photoError) {
            console.error(`Failed to save photo ${index + 1}:`, photoError);
            // Continue with other photos even if one fails
          }
        });
        console.log(`[WORK_ORDER] ✓ Background: Saved ${photosSaved}/${photos.length} photos (${Date.now() - photoStartTime}ms)`);
      });
    }

    return;

  } catch (error) {
    const totalDuration = Date.now() - requestStartTime;
    console.error(`Work order creation error (${totalDuration}ms):`, error);
    trackOperation('work-order.create', totalDuration, 'error');
    res.status(500).json({ error: 'Failed to create work order', duration: totalDuration });
  }
});

/**
 * GET /api/work-orders/:woNumber
 * Retrieve work order by number
 */
router.get('/:woNumber', verifyToken, (req, res) => {
  try {
    const { woNumber } = req.params;
    
    // Search in index
    const indexPath = path.join(__dirname, '../../database/search_index.json');
    if (!fs.existsSync(indexPath)) {
      return res.status(404).json({ error: 'Work order not found' });
    }

    const searchIndex = JSON.parse(fs.readFileSync(indexPath, 'utf8'));
    const record = searchIndex.find(r => r.woNumber === woNumber);

    if (!record) {
      return res.status(404).json({ error: 'Work order not found' });
    }

    const woPath = path.join(__dirname, `../../database/customers/${record.customerName.replace(/\s+/g, '_')}/${woNumber}`);
    const workOrderData = JSON.parse(fs.readFileSync(path.join(woPath, 'work_order.json'), 'utf8'));

    res.json({
      success: true,
      workOrder: workOrderData
    });

  } catch (error) {
    console.error('Work order retrieval error:', error);
    res.status(500).json({ error: 'Failed to retrieve work order' });
  }
});

/**
 * GET /api/work-orders/:woNumber/invoice
 * Render a simple HTML invoice/authorization for customer signature
 */
router.get('/:woNumber/invoice', verifyToken, (req, res) => {
  try {
    const { woNumber } = req.params;

    const indexPath = path.join(__dirname, '../../database/search_index.json');
    if (!fs.existsSync(indexPath)) {
      return res.status(404).send('Work order not found');
    }

    const searchIndex = JSON.parse(fs.readFileSync(indexPath, 'utf8'));
    const record = searchIndex.find(r => r.woNumber === woNumber);

    if (!record) {
      return res.status(404).send('Work order not found');
    }

    const woPath = path.join(
      __dirname,
      `../../database/customers/${record.customerName.replace(/\s+/g, '_')}/${woNumber}`
    );
    if (!fs.existsSync(woPath)) {
      return res.status(404).send('Work order not found');
    }

    const workOrderData = JSON.parse(
      fs.readFileSync(path.join(woPath, 'work_order.json'), 'utf8')
    );

    const vehicle = workOrderData.vehicleInfo || {};
    const qcChecklist = workOrderData.qcChecklist || {};
    const routing = workOrderData.routing || {};
    const observations = workOrderData.observations || {};
    const auditTrail = Array.isArray(workOrderData.auditTrail)
      ? workOrderData.auditTrail
      : [];

    const createdAt = new Date(workOrderData.createdAt || new Date()).toLocaleString();
    const latestAudit = auditTrail[0] || {};

    const qcRows = Object.entries(qcChecklist)
      .map(([key, value]) => {
        const label = key.replace(/_/g, ' ').toUpperCase();
        return `<tr><td>${label}</td><td style="text-align:right;">${value ? 'YES' : 'NO'}</td></tr>`;
      })
      .join('');

    const routingRows = Object.entries(routing)
      .map(([key, value]) => {
        const label = key.replace(/_/g, ' ').toUpperCase();
        return `<tr><td>${label}</td><td style="text-align:right;">${value ? '✔' : ''}</td></tr>`;
      })
      .join('');

    const customerObs = observations.customer || '';
    const professionalObs = observations.professional || '';

    const html = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <title>Work Order ${workOrderData.woNumber} - Customer Invoice</title>
  <style>
    body { font-family: Arial, sans-serif; margin: 24px; color: #222; }
    h1, h2, h3 { margin: 0; }
    .header { display: flex; justify-content: space-between; margin-bottom: 16px; }
    .section { margin-top: 16px; }
    table { width: 100%; border-collapse: collapse; }
    td, th { padding: 4px 0; }
    .label { font-weight: bold; width: 140px; }
    .box { border: 1px solid #ccc; padding: 8px; min-height: 40px; }
    .signature-block { margin-top: 40px; display: flex; justify-content: space-between; }
    .sig-line { border-top: 1px solid #000; width: 280px; text-align: center; padding-top: 4px; }
    .small { font-size: 12px; color: #666; }
  </style>
</head>
<body>
  <div class="header">
    <div>
      <h1>Work Order / Intake Authorization</h1>
      <div class="small">Work Order #: ${workOrderData.woNumber}</div>
      <div class="small">Customer ID: ${workOrderData.customerId}</div>
    </div>
    <div style="text-align:right;">
      <h3>San Román Shop</h3>
      <div class="small">Date: ${createdAt}</div>
      <div class="small">Status: ${workOrderData.status || ''}</div>
      <div class="small">Service Writer: ${latestAudit.user || ''}</div>
    </div>
  </div>

  <div class="section">
    <h2>Customer & Vehicle</h2>
    <table>
      <tr><td class="label">Customer</td><td>${workOrderData.customerName || ''}</td></tr>
      <tr><td class="label">Year</td><td>${vehicle.year || ''}</td></tr>
      <tr><td class="label">Make</td><td>${vehicle.make || ''}</td></tr>
      <tr><td class="label">Model</td><td>${vehicle.model || ''}</td></tr>
      <tr><td class="label">VIN</td><td>${vehicle.vin || ''}</td></tr>
      <tr><td class="label">License Plate</td><td>${vehicle.licensePlate || ''}</td></tr>
      <tr><td class="label">Mileage</td><td>${vehicle.mileage || ''}</td></tr>
    </table>
  </div>

  <div class="section">
    <h2>Quick Check (QC)</h2>
    <table>
      ${qcRows}
    </table>
  </div>

  <div class="section">
    <h2>Routing</h2>
    <table>
      ${routingRows}
    </table>
  </div>

  <div class="section">
    <h2>Customer Observations / Concerns</h2>
    <div class="box">${customerObs}</div>
  </div>

  <div class="section">
    <h2>Professional Notes</h2>
    <div class="box">${professionalObs}</div>
  </div>

  <div class="section small">
    I authorize San Román Shop to inspect and, if approved later, perform work as described on this work order.
  </div>

  <div class="signature-block">
    <div class="sig-line">Customer Signature</div>
    <div class="sig-line">Date</div>
  </div>
</body>
</html>`;

    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.send(html);
  } catch (error) {
    console.error('Work order invoice render error:', error);
    res.status(500).send('Failed to generate invoice');
  }
});

/**
 * GET /api/work-orders/:woNumber/view
 * Display work order in full format (professional work order view)
 * NOTE: Public access - this is a read-only display endpoint
 */
router.get('/:woNumber/view', (req, res) => {
  try {
    const { woNumber } = req.params;

    // Search in index
    const indexPath = path.join(__dirname, '../../database/search_index.json');
    if (!fs.existsSync(indexPath)) {
      return res.status(404).send('Work order not found');
    }

    const searchIndex = JSON.parse(fs.readFileSync(indexPath, 'utf8'));
    const record = searchIndex.find(r => r.woNumber === woNumber);

    if (!record) {
      return res.status(404).send('Work order not found');
    }

    const woPath = path.join(
      __dirname,
      `../../database/customers/${record.customerName.replace(/\s+/g, '_')}/${woNumber}`
    );
    if (!fs.existsSync(woPath)) {
      return res.status(404).send('Work order not found');
    }

    const workOrderData = JSON.parse(
      fs.readFileSync(path.join(woPath, 'work_order.json'), 'utf8')
    );

    // Extract data
    const wo = workOrderData;
    const vehicle = wo.vehicleInfo || {};
    const customer = wo.customer || {};
    const serviceWriter = wo.serviceWriter || {};
    const qcChecklist = wo.qcChecklist || {};
    const observations = wo.observations || {};
    const recommendations = wo.recommendations || [];
    const inspector = wo.inspector || {};
    const serviceHistory = wo.serviceHistory || {};
    const totals = wo.totals || {};
    const createdAt = new Date(wo.createdAt || new Date()).toLocaleDateString();

    // Build QC checklist HTML
    const qcSectionsHtml = Object.entries(qcChecklist)
      .map(([sectionKey, sectionData]) => {
        if (!sectionData || typeof sectionData !== 'object' || !sectionData.items) {
          return '';
        }

        const section = sectionData.title || sectionKey.replace(/_/g, ' ').toUpperCase();
        const itemsHtml = sectionData.items
          .map((item, idx) => {
            const statusClass = item.passed ? 'pass' : 'flag';
            const statusText = item.passed ? '✓ PASS' : '⚠ FLAG';
            return `
              <tr class="qc-row">
                <td>${idx + 1}</td>
                <td>${item.name || item}</td>
                <td>${item.notes || ''}</td>
                <td class="status ${statusClass}">${statusText}</td>
              </tr>
            `;
          })
          .join('');

        return `
          <h3>${section}</h3>
          <table class="qc-table">
            <tr class="qc-header">
              <th style="width:5%">#</th>
              <th style="width:45%">Item</th>
              <th style="width:35%">Notes</th>
              <th style="width:15%">Status</th>
            </tr>
            ${itemsHtml}
          </table>
        `;
      })
      .join('');

    // Build recommendations HTML
    const recommendationsHtml = recommendations
      .map((rec, idx) => `
        <tr>
          <td>${idx + 1}</td>
          <td>${rec.description || ''}</td>
          <td>${rec.priority || 'MEDIUM'}</td>
          <td style="text-align: right;">$${rec.cost || '0.00'}</td>
        </tr>
      `)
      .join('');

    // Build photos HTML
    const photosHtml = wo.photos && wo.photos.length > 0
      ? wo.photos
          .map((photo, idx) => `
            <div class="photo-item">
              <div class="photo-number">Photo ${idx + 1}</div>
              <div class="photo-name">${photo.name || 'Photo ' + (idx + 1)}</div>
              ${photo.data ? `<img src="data:image/png;base64,${photo.data.substring(0, 100)}..." alt="photo" style="max-height:100px; border:1px solid #ddd;">` : '<div style="height:100px; background:#f0f0f0; display:flex; align-items:center; justify-content:center;">No image</div>'}
            </div>
          `)
          .join('')
      : '<p style="color:#999;">No photos attached</p>';

    const html = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Work Order ${wo.workOrderNumber}</title>
  <style>
    * { margin: 0; padding: 0; box-sizing: border-box; }
    body {
      font-family: 'Segoe UI', Tahoma, Geneva, Verdana, sans-serif;
      line-height: 1.4;
      color: #333;
      background: #f5f5f5;
    }
    .container {
      max-width: 900px;
      margin: 20px auto;
      background: white;
      box-shadow: 0 2px 8px rgba(0,0,0,0.1);
      padding: 40px;
    }
    .header {
      text-align: center;
      border-bottom: 3px solid #0066cc;
      padding-bottom: 20px;
      margin-bottom: 30px;
    }
    .header h1 {
      font-size: 28px;
      color: #0066cc;
      margin-bottom: 5px;
    }
    .header p {
      color: #666;
      font-size: 14px;
    }
    .wo-number {
      font-size: 36px;
      font-weight: bold;
      color: #0066cc;
      margin: 10px 0;
    }
    .grid-2 {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 30px;
      margin-bottom: 30px;
    }
    .grid-3 {
      display: grid;
      grid-template-columns: 1fr 1fr 1fr;
      gap: 20px;
      margin-bottom: 30px;
    }
    .section {
      margin-bottom: 30px;
    }
    .section-title {
      background: #0066cc;
      color: white;
      padding: 10px 15px;
      font-size: 16px;
      font-weight: bold;
      margin-bottom: 15px;
      border-radius: 4px;
    }
    .info-block {
      border: 1px solid #ddd;
      padding: 15px;
      border-radius: 4px;
      background: #fafafa;
    }
    .info-row {
      display: flex;
      padding: 8px 0;
      border-bottom: 1px solid #eee;
    }
    .info-row:last-child {
      border-bottom: none;
    }
    .info-label {
      font-weight: bold;
      width: 35%;
      color: #666;
    }
    .info-value {
      width: 65%;
      color: #333;
    }
    table {
      width: 100%;
      border-collapse: collapse;
      margin: 10px 0;
    }
    th {
      background: #e8f0ff;
      padding: 10px;
      text-align: left;
      font-weight: bold;
      border-bottom: 2px solid #0066cc;
    }
    td {
      padding: 10px;
      border-bottom: 1px solid #eee;
    }
    .qc-table tr.qc-header {
      background: #e8f0ff;
    }
    .qc-row:nth-child(even) {
      background: #fafafa;
    }
    .status {
      font-weight: bold;
      padding: 4px 8px;
      border-radius: 3px;
      text-align: center;
    }
    .status.pass {
      background: #d4edda;
      color: #155724;
    }
    .status.flag {
      background: #fff3cd;
      color: #856404;
    }
    h3 {
      font-size: 14px;
      color: #0066cc;
      margin: 20px 0 10px 0;
      border-left: 4px solid #0066cc;
      padding-left: 10px;
    }
    .observation-block {
      background: #f9f9f9;
      border-left: 4px solid #0066cc;
      padding: 15px;
      margin: 10px 0;
      border-radius: 4px;
    }
    .photo-grid {
      display: grid;
      grid-template-columns: repeat(auto-fill, minmax(150px, 1fr));
      gap: 15px;
      margin: 10px 0;
    }
    .photo-item {
      border: 1px solid #ddd;
      padding: 10px;
      border-radius: 4px;
      text-align: center;
      background: #fafafa;
    }
    .photo-number {
      font-weight: bold;
      color: #0066cc;
      font-size: 12px;
    }
    .photo-name {
      font-size: 11px;
      color: #666;
      margin-top: 5px;
    }
    .footer {
      margin-top: 40px;
      padding-top: 20px;
      border-top: 1px solid #ddd;
      text-align: center;
      color: #999;
      font-size: 12px;
    }
    .status-badge {
      display: inline-block;
      padding: 5px 12px;
      border-radius: 20px;
      font-size: 12px;
      font-weight: bold;
      margin-top: 10px;
    }
    .status-badge.completed {
      background: #d4edda;
      color: #155724;
    }
    .print-btn {
      background: #0066cc;
      color: white;
      border: none;
      padding: 10px 20px;
      border-radius: 4px;
      cursor: pointer;
      font-size: 14px;
      margin-bottom: 20px;
    }
    .print-btn:hover {
      background: #0052a3;
    }
    @media print {
      .print-btn { display: none; }
      body { background: white; }
      .container { box-shadow: none; margin: 0; padding: 0; }
    }
  </style>
</head>
<body>
  <div class="container">
    <button class="print-btn" onclick="window.print()">🖨️ Print Work Order</button>

    <div class="header">
      <h1>SAN ROMÁN SHOP</h1>
      <p>Professional Vehicle Inspection & Service</p>
      <div class="wo-number">${wo.workOrderNumber}</div>
      <p>Created: ${createdAt}</p>
    </div>

    <div class="grid-2">
      <div class="section">
        <div class="section-title">CUSTOMER INFORMATION</div>
        <div class="info-block">
          <div class="info-row">
            <span class="info-label">Name:</span>
            <span class="info-value">${customer.name || 'N/A'}</span>
          </div>
          <div class="info-row">
            <span class="info-label">Phone:</span>
            <span class="info-value">${customer.phone || 'N/A'}</span>
          </div>
          <div class="info-row">
            <span class="info-label">Email:</span>
            <span class="info-value">${customer.email || 'N/A'}</span>
          </div>
          <div class="info-row">
            <span class="info-label">Address:</span>
            <span class="info-value">${customer.address || 'N/A'}</span>
          </div>
        </div>
      </div>

      <div class="section">
        <div class="section-title">VEHICLE INFORMATION</div>
        <div class="info-block">
          <div class="info-row">
            <span class="info-label">Year/Make/Model:</span>
            <span class="info-value">${vehicle.year || ''} ${vehicle.make || ''} ${vehicle.model || ''}</span>
          </div>
          <div class="info-row">
            <span class="info-label">VIN:</span>
            <span class="info-value">${vehicle.vin || 'N/A'}</span>
          </div>
          <div class="info-row">
            <span class="info-label">License Plate:</span>
            <span class="info-value">${vehicle.licensePlate || 'N/A'}</span>
          </div>
          <div class="info-row">
            <span class="info-label">Mileage:</span>
            <span class="info-value">${vehicle.mileage || 'N/A'} miles</span>
          </div>
        </div>
      </div>
    </div>

    <div class="grid-2">
      <div class="section">
        <div class="section-title">SERVICE WRITER</div>
        <div class="info-block">
          <div class="info-row">
            <span class="info-label">Name:</span>
            <span class="info-value">${serviceWriter.name || 'N/A'}</span>
          </div>
          <div class="info-row">
            <span class="info-label">Badge:</span>
            <span class="info-value">${serviceWriter.badge || 'N/A'}</span>
          </div>
          <div class="info-row">
            <span class="info-label">Device:</span>
            <span class="info-value">${serviceWriter.device || 'N/A'}</span>
          </div>
          <div class="info-row">
            <span class="info-label">Time:</span>
            <span class="info-value">${serviceWriter.timestamp || 'N/A'}</span>
          </div>
        </div>
      </div>

      <div class="section">
        <div class="section-title">INSPECTOR</div>
        <div class="info-block">
          <div class="info-row">
            <span class="info-label">Name:</span>
            <span class="info-value">${inspector.name || 'N/A'}</span>
          </div>
          <div class="info-row">
            <span class="info-label">Badge:</span>
            <span class="info-value">${inspector.badge || 'N/A'}</span>
          </div>
          <div class="info-row">
            <span class="info-label">Status:</span>
            <span class="info-value">${wo.status || 'IN PROGRESS'}</span>
          </div>
        </div>
      </div>
    </div>

    <div class="section">
      <div class="section-title">QUALITY CONTROL CHECKLIST</div>
      ${qcSectionsHtml}
    </div>

    ${wo.photos && wo.photos.length > 0 ? `
      <div class="section">
        <div class="section-title">ATTACHED PHOTOS</div>
        <div class="photo-grid">
          ${photosHtml}
        </div>
      </div>
    ` : ''}

    <div class="grid-2">
      <div class="section">
        <div class="section-title">CUSTOMER OBSERVATIONS</div>
        <div class="observation-block">
          ${observations.customer || '<em style="color:#999;">No observations recorded</em>'}
        </div>
      </div>

      <div class="section">
        <div class="section-title">PROFESSIONAL NOTES</div>
        <div class="observation-block">
          ${observations.professional || '<em style="color:#999;">No professional notes</em>'}
        </div>
      </div>
    </div>

    ${recommendations && recommendations.length > 0 ? `
      <div class="section">
        <div class="section-title">RECOMMENDATIONS & ESTIMATES</div>
        <table>
          <tr>
            <th>#</th>
            <th>Description</th>
            <th>Priority</th>
            <th style="text-align:right;">Cost</th>
          </tr>
          ${recommendationsHtml}
        </table>
      </div>
    ` : ''}

    <div class="section">
      <div class="section-title">SUMMARY</div>
      <div class="info-block">
        <div class="info-row">
          <span class="info-label">Total Items Checked:</span>
          <span class="info-value">${totals.itemsChecked || 0}</span>
        </div>
        <div class="info-row">
          <span class="info-label">Items Passing:</span>
          <span class="info-value">${totals.itemsPassing || 0}</span>
        </div>
        <div class="info-row">
          <span class="info-label">Items Flagged:</span>
          <span class="info-value">${totals.itemsFlagged || 0}</span>
        </div>
        <div class="info-row">
          <span class="info-label">Total Estimated Cost:</span>
          <span class="info-value" style="font-weight:bold; color:#0066cc;">$${totals.estimatedCost || '0.00'}</span>
        </div>
      </div>
    </div>

    <div class="footer">
      <p>This work order was generated by the San Román Shop Service Writer System</p>
      <p>For questions or concerns, please contact your service manager</p>
    </div>
  </div>
</body>
</html>`;

    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.send(html);
  } catch (error) {
    console.error('Work order view render error:', error);
    res.status(500).send(`Failed to generate work order view: ${error.message}`);
  }
});

module.exports = router;
