require('dotenv').config();
const express = require('express');
const cors = require('cors');
const path = require('path');
const fs = require('fs');

// Initialize Express App
const app = express();

const isDevelopment = process.env.NODE_ENV === 'development';

const isLocalDevOrigin = (origin) => {
  try {
    const parsedOrigin = new URL(origin);
    return parsedOrigin.hostname === 'localhost' || parsedOrigin.hostname === '127.0.0.1';
  } catch (error) {
    return false;
  }
};

// Network Security Middleware - WiFi Domain Only
const isAllowedOrigin = (origin) => {
  if (!origin) return true; // Allow requests without origin header (like mobile apps)

  if (isDevelopment && isLocalDevOrigin(origin)) return true;
  
  // Allow sanroman-shop hotspot domain (192.168.137.x)
  if (origin.includes('192.168.137.')) return true;
  if (origin.includes('sanroman-shop.local')) return true;
  
  console.warn(`[SECURITY] Rejected origin: ${origin}`);
  return false;
};

// Custom CORS middleware for WiFi-only access
const corsOptions = {
  origin: function(origin, callback) {
    if (isAllowedOrigin(origin)) {
      callback(null, true);
    } else {
      callback(new Error(`[SECURITY] Access denied. Client must connect via sanroman-shop WiFi domain (192.168.137.x)`));
    }
  },
  credentials: true,
  methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization']
};

// Middleware
app.use(cors(corsOptions));
app.use(express.json({ limit: '50mb' }));
app.use(express.urlencoded({ limit: '50mb', extended: true }));

// Request Logging Middleware - Log client IP and origin
app.use((req, res, next) => {
  const clientIP = req.headers['x-forwarded-for'] || req.socket.remoteAddress || 'unknown';
  const origin = req.headers['origin'] || 'no-origin';
  console.log(`[REQUEST] ${req.method} ${req.path} | IP: ${clientIP} | Origin: ${origin}`);
  next();
});

// Import Routes
const authRoutes = require('./routes/auth');
const formRoutes = require('./routes/forms');
const workOrderRoutes = require('./routes/workOrders');
const partsRoutes = require('./routes/parts');
const adminRoutes = require('./routes/admin');
const documentRoutes = require('./routes/documents');
const debugModule = require('./routes/debug');
const debugRoutes = debugModule.router;
const trackRequest = debugModule.trackRequest;

// Performance Tracking Middleware - Track all requests
app.use((req, res, next) => {
  const startTime = Date.now();
  
  // Intercept response end to track performance
  const originalEnd = res.end;
  res.end = function(...args) {
    const duration = Date.now() - startTime;
    const bytes = parseInt(res.getHeader('content-length') || 0);
    const status = res.statusCode;
    
    if (trackRequest) {
      trackRequest(req.method, req.path, duration, status, bytes);
    }
    
    // Log slow requests
    if (duration > 1000) {
      console.log(`[⚠️  SLOW] ${req.method} ${req.path} took ${duration}ms`);
    }
    
    originalEnd.apply(res, args);
  };
  
  next();
});

// Routes
app.use('/api/auth', authRoutes);
app.use('/api/forms', formRoutes);
app.use('/api/work-orders', workOrderRoutes);
app.use('/api/parts', partsRoutes);
app.use('/api/admin', adminRoutes);
app.use('/api/documents', documentRoutes);
app.use('/api/debug', debugRoutes);

// Health Check
app.get('/api/health', (req, res) => {
  res.json({ status: 'OK', server: 'sanroman-shop.local', timestamp: new Date() });
});

// Error Handling Middleware
app.use((err, req, res, next) => {
  console.error('Error:', err);
  res.status(err.status || 500).json({
    error: err.message || 'Internal Server Error',
    timestamp: new Date()
  });
});

// Start Server
const PORT = process.env.PORT || 3000;
const server = app.listen(PORT, '0.0.0.0', () => {
  console.log(`✅ sanroman-shop API running on port ${PORT}`);
  console.log(`📡 Domain: ${process.env.SERVER_HOST}`);
  console.log(`🔒 Environment: ${process.env.NODE_ENV}`);
  console.log(`📱 Accessible from network devices at: http://192.168.137.1:${PORT}`);
});

// Increase server timeouts to prevent premature disconnections
server.timeout = 120000; // 2 minutes for entire request
server.keepAliveTimeout = 65000; // Keep-alive timeout
server.headersTimeout = 66000; // Headers timeout

// Handle client disconnections gracefully
server.on('clientError', (err, socket) => {
  if (err.code === 'ECONNABORTED' || err.code === 'ECONNRESET') {
    console.warn(`[NETWORK] Client disconnected: ${err.code}`);
    socket.destroy();
  } else if (err.code === 'HPE_INVALID_METHOD') {
    console.warn(`[NETWORK] Invalid HTTP method from client`);
    socket.destroy();
  } else {
    console.error(`[NETWORK] Client error:`, err);
    socket.destroy();
  }
});

// Handle uncaught exceptions
process.on('uncaughtException', (err) => {
  console.error('[ERROR] Uncaught Exception:', err);
  console.error('[ERROR] Stack:', err.stack);
  // Keep server running instead of crashing
});

// Handle unhandled promise rejections
process.on('unhandledRejection', (reason, promise) => {
  console.error('[ERROR] Unhandled Rejection at:', promise, 'reason:', reason);
  // Keep server running instead of crashing
});
