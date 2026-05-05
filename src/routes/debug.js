const express = require('express');
const router = express.Router();

// Performance monitoring data
let performanceMetrics = {
  startTime: Date.now(),
  requests: [],
  operations: {},
  memoryUsage: []
};

// Keep only last 100 requests
const MAX_REQUESTS = 100;
const MAX_MEMORY_SAMPLES = 50;

// Track request performance
const trackRequest = (method, path, duration, status, bytes) => {
  const request = {
    timestamp: new Date().toISOString(),
    method,
    path,
    duration,
    status,
    bytes,
    slowRequest: duration > 1000 // Flag requests over 1 second
  };
  
  performanceMetrics.requests.push(request);
  
  // Keep array size limited
  if (performanceMetrics.requests.length > MAX_REQUESTS) {
    performanceMetrics.requests.shift();
  }
  
  // Log slow requests
  if (duration > 1000) {
    console.log(`[PERF] SLOW REQUEST: ${method} ${path} took ${duration}ms`);
  }
};

// Track operation performance
const trackOperation = (name, duration, status = 'success') => {
  if (!performanceMetrics.operations[name]) {
    performanceMetrics.operations[name] = {
      count: 0,
      totalTime: 0,
      avgTime: 0,
      maxTime: 0,
      minTime: Infinity,
      lastTime: 0,
      errors: 0
    };
  }
  
  const op = performanceMetrics.operations[name];
  op.count++;
  op.totalTime += duration;
  op.avgTime = op.totalTime / op.count;
  op.maxTime = Math.max(op.maxTime, duration);
  op.minTime = Math.min(op.minTime, duration);
  op.lastTime = duration;
  
  if (status === 'error') {
    op.errors++;
  }
  
  // Log slow operations
  if (duration > 500) {
    console.log(`[PERF] SLOW OPERATION: ${name} took ${duration}ms`);
  }
};

// Track memory usage
const trackMemory = () => {
  const usage = process.memoryUsage();
  const sample = {
    timestamp: new Date().toISOString(),
    heapUsed: Math.round(usage.heapUsed / 1024 / 1024), // MB
    heapTotal: Math.round(usage.heapTotal / 1024 / 1024),
    rss: Math.round(usage.rss / 1024 / 1024),
    external: Math.round(usage.external / 1024 / 1024)
  };
  
  performanceMetrics.memoryUsage.push(sample);
  
  // Keep array size limited
  if (performanceMetrics.memoryUsage.length > MAX_MEMORY_SAMPLES) {
    performanceMetrics.memoryUsage.shift();
  }
};

// Collect memory every 5 seconds
setInterval(trackMemory, 5000);

/**
 * GET /api/debug/metrics
 * Get all performance metrics as JSON
 */
router.get('/metrics', (req, res) => {
  const uptime = Date.now() - performanceMetrics.startTime;
  const slowRequests = performanceMetrics.requests.filter(r => r.slowRequest);
  
  res.json({
    uptime: uptime,
    uptimeFormatted: formatUptime(uptime),
    timestamp: new Date(),
    summary: {
      totalRequests: performanceMetrics.requests.length,
      slowRequests: slowRequests.length,
      averageResponseTime: calculateAverage(performanceMetrics.requests, 'duration'),
      totalDataTransferred: calculateSum(performanceMetrics.requests, 'bytes')
    },
    recentRequests: performanceMetrics.requests.slice(-20),
    slowestRequests: performanceMetrics.requests
      .filter(r => r.slowRequest)
      .sort((a, b) => b.duration - a.duration)
      .slice(0, 10),
    operations: performanceMetrics.operations,
    memory: {
      current: performanceMetrics.memoryUsage[performanceMetrics.memoryUsage.length - 1] || null,
      samples: performanceMetrics.memoryUsage
    },
    bottlenecks: identifyBottlenecks()
  });
});

/**
 * GET /api/debug/dashboard
 * HTML dashboard for real-time monitoring
 */
router.get('/dashboard', (req, res) => {
  res.send(getDashboardHTML());
});

/**
 * GET /api/debug/live
 * Server-Sent Events for live updates
 */
router.get('/live', (req, res) => {
  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');
  
  const sendUpdate = () => {
    const data = {
      timestamp: new Date(),
      requests: performanceMetrics.requests.slice(-10),
      operations: performanceMetrics.operations,
      memory: performanceMetrics.memoryUsage[performanceMetrics.memoryUsage.length - 1],
      bottlenecks: identifyBottlenecks()
    };
    res.write(`data: ${JSON.stringify(data)}\n\n`);
  };
  
  // Send initial data
  sendUpdate();
  
  // Send updates every 2 seconds
  const interval = setInterval(sendUpdate, 2000);
  
  req.on('close', () => {
    clearInterval(interval);
    res.end();
  });
});

/**
 * POST /api/debug/operation-start
 * Mark start of operation (called by backend modules)
 */
router.post('/operation-start', (req, res) => {
  const { operationId, operationName } = req.body;
  
  if (!global._operationTimers) {
    global._operationTimers = {};
  }
  
  global._operationTimers[operationId] = {
    name: operationName,
    startTime: Date.now()
  };
  
  res.json({ success: true, operationId });
});

/**
 * POST /api/debug/operation-end
 * Mark end of operation
 */
router.post('/operation-end', (req, res) => {
  const { operationId, status = 'success' } = req.body;
  
  if (global._operationTimers && global._operationTimers[operationId]) {
    const operation = global._operationTimers[operationId];
    const duration = Date.now() - operation.startTime;
    
    trackOperation(operation.name, duration, status);
    
    delete global._operationTimers[operationId];
  }
  
  res.json({ success: true });
});

// Helper functions
function formatUptime(ms) {
  const hours = Math.floor(ms / 3600000);
  const minutes = Math.floor((ms % 3600000) / 60000);
  const seconds = Math.floor((ms % 60000) / 1000);
  return `${hours}h ${minutes}m ${seconds}s`;
}

function calculateAverage(arr, field) {
  if (arr.length === 0) return 0;
  const sum = arr.reduce((acc, item) => acc + item[field], 0);
  return Math.round(sum / arr.length);
}

function calculateSum(arr, field) {
  return arr.reduce((acc, item) => acc + item[field], 0);
}

function identifyBottlenecks() {
  const bottlenecks = [];
  
  // Find slow operations
  Object.entries(performanceMetrics.operations).forEach(([name, stats]) => {
    if (stats.avgTime > 500) {
      bottlenecks.push({
        type: 'slow_operation',
        name,
        avgTime: Math.round(stats.avgTime),
        maxTime: Math.round(stats.maxTime),
        recommendation: stats.avgTime > 1000 ? 'CRITICAL' : 'WARNING'
      });
    }
  });
  
  // Find slow endpoints
  const slowEndpoints = {};
  performanceMetrics.requests.forEach(req => {
    if (req.duration > 500) {
      const key = `${req.method} ${req.path}`;
      if (!slowEndpoints[key]) {
        slowEndpoints[key] = { count: 0, totalTime: 0, avgTime: 0 };
      }
      slowEndpoints[key].count++;
      slowEndpoints[key].totalTime += req.duration;
      slowEndpoints[key].avgTime = slowEndpoints[key].totalTime / slowEndpoints[key].count;
    }
  });
  
  Object.entries(slowEndpoints).forEach(([endpoint, stats]) => {
    bottlenecks.push({
      type: 'slow_endpoint',
      endpoint,
      avgTime: Math.round(stats.avgTime),
      occurrences: stats.count,
      recommendation: stats.avgTime > 2000 ? 'CRITICAL' : 'WARNING'
    });
  });
  
  // Check memory usage
  if (performanceMetrics.memoryUsage.length > 0) {
    const latest = performanceMetrics.memoryUsage[performanceMetrics.memoryUsage.length - 1];
    if (latest.heapUsed > latest.heapTotal * 0.9) {
      bottlenecks.push({
        type: 'memory_pressure',
        message: `Heap usage at ${Math.round(latest.heapUsed / latest.heapTotal * 100)}%`,
        recommendation: 'CRITICAL'
      });
    }
  }
  
  return bottlenecks.sort((a, b) => {
    const priority = { CRITICAL: 0, WARNING: 1 };
    return priority[a.recommendation] - priority[b.recommendation];
  });
}

function getDashboardHTML() {
  return `
<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Sanroman Service Writer - Debug Dashboard</title>
  <style>
    * { margin: 0; padding: 0; box-sizing: border-box; }
    body {
      font-family: 'Segoe UI', Tahoma, Geneva, Verdana, sans-serif;
      background: linear-gradient(135deg, #1e3c72 0%, #2a5298 100%);
      color: #333;
      min-height: 100vh;
      padding: 20px;
    }
    .container {
      max-width: 1400px;
      margin: 0 auto;
    }
    h1 {
      color: white;
      margin-bottom: 20px;
      text-align: center;
      font-size: 32px;
    }
    .dashboard {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(300px, 1fr));
      gap: 20px;
      margin-bottom: 20px;
    }
    .card {
      background: white;
      border-radius: 8px;
      padding: 20px;
      box-shadow: 0 4px 6px rgba(0, 0, 0, 0.1);
    }
    .card h2 {
      font-size: 18px;
      color: #1976d2;
      margin-bottom: 15px;
      border-bottom: 2px solid #1976d2;
      padding-bottom: 10px;
    }
    .metric {
      display: flex;
      justify-content: space-between;
      align-items: center;
      padding: 10px 0;
      border-bottom: 1px solid #eee;
    }
    .metric:last-child {
      border-bottom: none;
    }
    .metric-label {
      font-weight: 500;
      color: #666;
    }
    .metric-value {
      font-size: 20px;
      font-weight: bold;
      color: #1976d2;
    }
    .bottleneck {
      padding: 12px;
      margin: 10px 0;
      border-left: 4px solid;
      border-radius: 4px;
      background-color: #f5f5f5;
    }
    .bottleneck.critical {
      border-left-color: #d32f2f;
      background-color: #ffebee;
    }
    .bottleneck.warning {
      border-left-color: #f57c00;
      background-color: #fff3e0;
    }
    .bottleneck-title {
      font-weight: bold;
      color: #333;
    }
    .bottleneck-detail {
      font-size: 12px;
      color: #666;
      margin-top: 5px;
    }
    .table-scroll {
      overflow-x: auto;
    }
    table {
      width: 100%;
      border-collapse: collapse;
      font-size: 12px;
    }
    th {
      background: #f5f5f5;
      padding: 8px;
      text-align: left;
      font-weight: bold;
      color: #333;
    }
    td {
      padding: 8px;
      border-bottom: 1px solid #eee;
    }
    tr:hover {
      background: #f9f9f9;
    }
    .slow {
      background: #fff3cd !important;
    }
    .status-ok {
      color: #4caf50;
    }
    .status-warning {
      color: #ff9800;
    }
    .status-error {
      color: #d32f2f;
    }
    .chart {
      width: 100%;
      height: 200px;
      background: #f9f9f9;
      border-radius: 4px;
      display: flex;
      align-items: flex-end;
      gap: 2px;
      padding: 10px;
    }
    .bar {
      flex: 1;
      background: #1976d2;
      border-radius: 2px 2px 0 0;
      min-height: 2px;
    }
    .bar.slow {
      background: #d32f2f;
    }
    .full-width {
      grid-column: 1 / -1;
    }
    .update-time {
      text-align: right;
      font-size: 12px;
      color: #999;
      margin-top: 10px;
    }
  </style>
</head>
<body>
  <div class="container">
    <h1>🔍 Sanroman Service Writer - Debug Dashboard</h1>
    
    <div class="dashboard">
      <div class="card">
        <h2>Server Status</h2>
        <div class="metric">
          <span class="metric-label">Uptime</span>
          <span class="metric-value" id="uptime">-</span>
        </div>
        <div class="metric">
          <span class="metric-label">Total Requests</span>
          <span class="metric-value" id="totalRequests">0</span>
        </div>
        <div class="metric">
          <span class="metric-label">Slow Requests</span>
          <span class="metric-value" id="slowRequests" style="color: #ff9800;">0</span>
        </div>
        <div class="metric">
          <span class="metric-label">Avg Response</span>
          <span class="metric-value" id="avgResponse">0ms</span>
        </div>
      </div>

      <div class="card">
        <h2>Memory Usage</h2>
        <div class="metric">
          <span class="metric-label">Heap Used</span>
          <span class="metric-value" id="heapUsed">0 MB</span>
        </div>
        <div class="metric">
          <span class="metric-label">Heap Total</span>
          <span class="metric-value" id="heapTotal">0 MB</span>
        </div>
        <div class="metric">
          <span class="metric-label">RSS</span>
          <span class="metric-value" id="rss">0 MB</span>
        </div>
        <div class="metric">
          <span class="metric-label">Heap %</span>
          <span class="metric-value" id="heapPercent">0%</span>
        </div>
      </div>

      <div class="card">
        <h2>Data Transfer</h2>
        <div class="metric">
          <span class="metric-label">Total Sent</span>
          <span class="metric-value" id="totalBytes">0 MB</span>
        </div>
        <div class="metric">
          <span class="metric-label">Avg Per Request</span>
          <span class="metric-value" id="avgBytes">0 KB</span>
        </div>
      </div>

      <div class="card full-width">
        <h2>⚠️ Bottlenecks & Recommendations</h2>
        <div id="bottlenecks">
          <p style="color: #999;">Analyzing...</p>
        </div>
      </div>

      <div class="card full-width">
        <h2>Response Time Trend</h2>
        <div class="chart" id="responseChart"></div>
      </div>

      <div class="card full-width">
        <h2>Recent Requests (Last 10)</h2>
        <div class="table-scroll">
          <table>
            <thead>
              <tr>
                <th>Time</th>
                <th>Method</th>
                <th>Endpoint</th>
                <th>Duration</th>
                <th>Status</th>
                <th>Size</th>
              </tr>
            </thead>
            <tbody id="recentRequests"></tbody>
          </table>
        </div>
      </div>

      <div class="card full-width">
        <h2>Top Operations by Time</h2>
        <div class="table-scroll">
          <table>
            <thead>
              <tr>
                <th>Operation</th>
                <th>Count</th>
                <th>Avg Time</th>
                <th>Max Time</th>
                <th>Total Time</th>
                <th>Errors</th>
              </tr>
            </thead>
            <tbody id="operations"></tbody>
          </table>
        </div>
      </div>
    </div>
  </div>

  <script>
    async function updateDashboard() {
      try {
        const response = await fetch('/api/debug/metrics');
        const data = await response.json();

        // Update summary
        document.getElementById('uptime').textContent = data.uptimeFormatted;
        document.getElementById('totalRequests').textContent = data.summary.totalRequests;
        document.getElementById('slowRequests').textContent = data.summary.slowRequests;
        document.getElementById('avgResponse').textContent = Math.round(data.summary.averageResponseTime) + 'ms';
        document.getElementById('totalBytes').textContent = (data.summary.totalDataTransferred / 1024 / 1024).toFixed(2) + ' MB';
        document.getElementById('avgBytes').textContent = Math.round(data.summary.totalDataTransferred / Math.max(data.summary.totalRequests, 1) / 1024) + ' KB';

        // Update memory
        if (data.memory.current) {
          const mem = data.memory.current;
          document.getElementById('heapUsed').textContent = mem.heapUsed + ' MB';
          document.getElementById('heapTotal').textContent = mem.heapTotal + ' MB';
          document.getElementById('rss').textContent = mem.rss + ' MB';
          const percent = Math.round(mem.heapUsed / mem.heapTotal * 100);
          document.getElementById('heapPercent').textContent = percent + '%';
        }

        // Update bottlenecks
        const bottlenecksHtml = data.bottlenecks.length > 0
          ? data.bottlenecks.map(b => \`
              <div class="bottleneck \${b.recommendation.toLowerCase()}">
                <div class="bottleneck-title">\${b.type === 'slow_operation' ? '🔴' : b.type === 'slow_endpoint' ? '🟡' : '🔶'} \${b.name || b.endpoint || b.message}</div>
                <div class="bottleneck-detail">
                  \${b.avgTime ? 'Avg: ' + b.avgTime + 'ms | ' : ''}
                  \${b.maxTime ? 'Max: ' + b.maxTime + 'ms | ' : ''}
                  \${b.occurrences ? 'Count: ' + b.occurrences + ' | ' : ''}
                  \${b.recommendation}
                </div>
              </div>
            \`).join('')
          : '<p style="color: #4caf50;">✓ No bottlenecks detected</p>';
        document.getElementById('bottlenecks').innerHTML = bottlenecksHtml;

        // Update chart
        const chart = document.getElementById('responseChart');
        chart.innerHTML = data.recentRequests.map(r => {
          const height = Math.max((r.duration / 2000) * 100, 5);
          const isSlow = r.slowRequest ? 'slow' : '';
          return \`<div class="bar \${isSlow}" style="height: \${height}%;" title="\${r.duration}ms"></div>\`;
        }).join('');

        // Update recent requests
        const recentHtml = data.recentRequests.map(r => \`
          <tr class="\${r.slowRequest ? 'slow' : ''}>
            <td>\${new Date(r.timestamp).toLocaleTimeString()}</td>
            <td><strong>\${r.method}</strong></td>
            <td>\${r.path}</td>
            <td><strong>\${r.duration}ms</strong></td>
            <td><span class="status-\${r.status < 300 ? 'ok' : r.status < 400 ? 'warning' : 'error'}">\${r.status}</span></td>
            <td>\${(r.bytes / 1024).toFixed(1)} KB</td>
          </tr>
        \`).join('');
        document.getElementById('recentRequests').innerHTML = recentHtml || '<tr><td colspan="6">No requests yet</td></tr>';

        // Update operations
        const opsHtml = Object.entries(data.operations)
          .sort((a, b) => b[1].avgTime - a[1].avgTime)
          .slice(0, 15)
          .map(([name, stats]) => \`
            <tr class="\${stats.avgTime > 1000 ? 'slow' : ''}">
              <td><strong>\${name}</strong></td>
              <td>\${stats.count}</td>
              <td>\${Math.round(stats.avgTime)}ms</td>
              <td>\${Math.round(stats.maxTime)}ms</td>
              <td>\${Math.round(stats.totalTime)}ms</td>
              <td>\${stats.errors > 0 ? '<span class="status-error">' + stats.errors + '</span>' : '0'}</td>
            </tr>
          \`).join('');
        document.getElementById('operations').innerHTML = opsHtml || '<tr><td colspan="6">No operations tracked</td></tr>';

      } catch (e) {
        console.error('Failed to fetch metrics:', e);
      }
    }

    // Update every 2 seconds
    updateDashboard();
    setInterval(updateDashboard, 2000);
  </script>
</body>
</html>
  `;
}

// Export middleware and tracking functions for use in other routes
module.exports = {
  router,
  trackRequest,
  trackOperation
};
