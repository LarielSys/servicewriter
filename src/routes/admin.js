const express = require('express');
const router = express.Router();

// Placeholder for admin routes
router.get('/logs', (req, res) => {
  res.json({ message: 'Admin logs - Coming soon' });
});

router.post('/backup', (req, res) => {
  res.json({ message: 'Manual backup - Coming soon' });
});

module.exports = router;
