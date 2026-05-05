const express = require('express');
const jwt = require('jsonwebtoken');
const fs = require('fs');
const path = require('path');

const router = express.Router();

// Load QR codes from test database
const qrCodesPath = path.join(__dirname, '../../database/qr_codes/test_qr_codes.json');
const qrData = JSON.parse(fs.readFileSync(qrCodesPath, 'utf8'));

/**
 * POST /api/auth/qr
 * Tablet scans QR code to authenticate
 * Body: { qrCode: "SW-001", deviceId: "tablet-sw-01" }
 */
router.post('/qr', (req, res) => {
  try {
    const { qrCode, deviceId } = req.body;

    if (!qrCode || !deviceId) {
      return res.status(400).json({
        success: false,
        error: 'QR Code and Device ID required'
      });
    }

    // Find QR code in database
    const qrRecord = qrData.qr_codes.find(qr => qr.qrId === qrCode);

    if (!qrRecord) {
      return res.status(401).json({
        success: false,
        error: 'Invalid QR Code'
      });
    }

    if (!qrRecord.active) {
      return res.status(403).json({
        success: false,
        error: 'QR Code is inactive'
      });
    }

    // Verify device matches
    if (qrRecord.deviceId !== deviceId) {
      return res.status(403).json({
        success: false,
        error: 'Device ID does not match QR Code assignment'
      });
    }

    // Generate JWT Token
    console.log(`[AUTH] Generating token with expiry: ${process.env.JWT_EXPIRY}`);
    const token = jwt.sign(
      {
        qrId: qrRecord.qrId,
        userName: qrRecord.userName,
        role: qrRecord.role,
        deviceId: qrRecord.deviceId,
        permissions: qrRecord.permissions
      },
      process.env.JWT_SECRET,
      { expiresIn: process.env.JWT_EXPIRY }
    );

    // Log authentication
    logAuthEvent({
      qrId: qrRecord.qrId,
      userName: qrRecord.userName,
      role: qrRecord.role,
      deviceId: deviceId,
      timestamp: new Date(),
      success: true
    });

    res.json({
      success: true,
      token: token,
      user: {
        qrId: qrRecord.qrId,
        userName: qrRecord.userName,
        role: qrRecord.role,
        permissions: qrRecord.permissions
      }
    });

  } catch (error) {
    console.error('Auth error:', error);
    res.status(500).json({
      success: false,
      error: 'Authentication failed'
    });
  }
});

/**
 * GET /api/auth/verify
 * Verify JWT token is valid (used by tablet to confirm token)
 */
router.get('/verify', (req, res) => {
  const authHeader = req.headers.authorization;
  
  if (!authHeader) {
    return res.status(401).json({ success: false, error: 'No token provided' });
  }

  const token = authHeader.split(' ')[1];

  try {
    const decoded = jwt.verify(token, process.env.JWT_SECRET);
    res.json({
      success: true,
      user: decoded
    });
  } catch (error) {
    res.status(401).json({
      success: false,
      error: 'Invalid or expired token'
    });
  }
});

/**
 * Helper function to log authentication events
 */
function logAuthEvent(eventData) {
  const logDir = path.join(__dirname, '../../database/logs');
  const logFile = path.join(logDir, `auth_${new Date().toISOString().split('T')[0]}.json`);

  if (!fs.existsSync(logDir)) {
    fs.mkdirSync(logDir, { recursive: true });
  }

  let logs = [];
  if (fs.existsSync(logFile)) {
    logs = JSON.parse(fs.readFileSync(logFile, 'utf8'));
  }

  logs.push(eventData);
  fs.writeFileSync(logFile, JSON.stringify(logs, null, 2));
}

module.exports = router;
