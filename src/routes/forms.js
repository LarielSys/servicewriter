const express = require('express');
const fs = require('fs');
const path = require('path');
const jwt = require('jsonwebtoken');
const { trackOperation } = require('./debug');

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
 * GET /api/forms/:formId
 * Get form template for tablet
 * Example: /api/forms/service-writer-intake
 */
router.get('/:formId', (req, res) => {
  const startTime = Date.now();
  const { formId } = req.params;
  
  try {
    const formPath = path.join(__dirname, `../../database/templates/${formId}.json`);

    console.log(`[FORMS] Loading form: ${formId}`);
    console.log(`[FORMS] Full path: ${path.resolve(formPath)}`);

    const fileStartTime = Date.now();
    
    if (!fs.existsSync(formPath)) {
      const duration = Date.now() - startTime;
      console.error(`[FORMS] Form not found: ${formPath} (${duration}ms)`);
      trackOperation(`forms.load.${formId}`, duration, 'error');
      
      return res.status(404).json({
        error: `Form template not found: ${formId}`,
        duration
      });
    }

    const fileReadTime = Date.now();
    const fileContent = fs.readFileSync(formPath, 'utf8');
    const fileReadDuration = Date.now() - fileReadTime;
    console.log(`[FORMS] File read took ${fileReadDuration}ms`);

    const parseStartTime = Date.now();
    const formData = JSON.parse(fileContent);
    const parseDuration = Date.now() - parseStartTime;
    console.log(`[FORMS] JSON parsing took ${parseDuration}ms`);

    const responseSize = JSON.stringify(formData).length;
    console.log(`[FORMS] Form loaded, size: ${responseSize} bytes, sections: ${formData.sections?.length || 0}`);

    const response = {
      success: true,
      form: formData,
      retrievedAt: new Date(),
      user: req.user ? req.user.userName : 'anonymous',
      _debug: {
        fileReadTime: fileReadDuration,
        parseTime: parseDuration,
        responseSize: responseSize
      }
    };

    const duration = Date.now() - startTime;
    console.log(`[FORMS] ✓ Sending form response (${JSON.stringify(response).length} bytes) - Total: ${duration}ms`);
    trackOperation(`forms.load.${formId}`, duration, 'success');
    
    res.json(response);

  } catch (error) {
    console.error('[FORMS] Error loading form:', error);
    res.status(500).json({
      error: 'Failed to load form',
      details: error.message
    });
  }
});

/**
 * GET /api/forms/list/all
 * List all available form templates
 */
router.get('/list/all', (req, res) => {
  try {
    const templatesDir = path.join(__dirname, '../../database/templates');
    const files = fs.readdirSync(templatesDir).filter(f => f.endsWith('.json'));

    const templates = files.map(file => {
      const data = JSON.parse(fs.readFileSync(path.join(templatesDir, file), 'utf8'));
      return {
        formId: data.formId,
        title: data.title,
        version: data.version
      };
    });

    res.json({
      success: true,
      templates: templates,
      count: templates.length
    });

  } catch (error) {
    console.error('Forms list error:', error);
    res.status(500).json({ error: 'Failed to list forms' });
  }
});

module.exports = router;
