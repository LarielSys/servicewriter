const express = require('express');
const router = express.Router();

// Placeholder for parts/inventory routes
router.get('/list', (req, res) => {
  res.json({ message: 'Parts list - Coming soon' });
});

router.post('/request', (req, res) => {
  res.json({ message: 'Parts request - Coming soon' });
});

module.exports = router;
