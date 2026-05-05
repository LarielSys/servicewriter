# Sanroman Shop - Service Writer System

Complete backend API + Flutter tablet app for the Sanroman Automotive Shop management system.

## 🎯 Current Status (Feb 19, 2026)

### ✅ Completed
- **Backend API**: Fully functional Node.js/Express server running on port 3000
- **Flutter Tablet App**: Built and deployed to Samsung Galaxy Tab A
  - APK: 50.5 MB (`build/app/outputs/flutter-apk/app-release.apk`)
  - Splash screen working
  - ID entry screen ready
  - Manual ID entry (SW-001, SW-002 for testing)
- **Network**: Hotspot configured as "sanroman-shop.local" on 192.168.137.1
- **Test Credentials**: 
  - SW-001 → Maria García (Service Writer)
  - SW-002 → Juan Pérez (Service Writer)

### 🔄 In Progress
- End-to-end form submission testing on tablet
- Work order file generation verification

### ⏳ Next Steps
1. **Tomorrow**: Full workflow testing
   - Enter ID "SW-001" on tablet
   - Fill out work order form
   - Submit and verify files created in backend
   - Ensure photos are saved correctly
2. **Phase 4+**: Mechanic, Body Shop, Parts apps
3. **Production**: Switch to permanent "sanroman-shop.local" domain (currently using hotspot IP)

---

# Sanroman Shop - Service Writer Backend

## Project Structure

```
sanroman-shop-backend/
├── src/
│   ├── index.js                 # Main server entry point
│   ├── routes/
│   │   ├── auth.js              # QR authentication endpoints
│   │   ├── forms.js             # Form template endpoints
│   │   ├── workOrders.js        # Work order management
│   │   ├── parts.js             # Parts/inventory routes
│   │   └── admin.js             # Admin dashboard routes
│   ├── controllers/             # Business logic (future)
│   ├── middleware/              # Express middleware (future)
│   ├── models/                  # Database models (future)
│   └── config/                  # Configuration files (future)
├── database/
│   ├── templates/
│   │   └── service-writer-intake.json    # Service Writer form template
│   ├── qr_codes/
│   │   └── test_qr_codes.json           # Test QR codes for development
│   ├── customers/               # Customer folders (created at runtime)
│   ├── inventory/               # Parts inventory (future)
│   ├── logs/                    # System logs
│   └── search_index.json        # Fast WO# lookup
├── .env                         # Environment variables
├── .gitignore                   # Git ignore rules
├── package.json                 # Node.js dependencies
└── README.md                    # This file
```

## Installation

### Prerequisites
- Node.js 18+ (https://nodejs.org/)
- PostgreSQL 14+ (https://www.postgresql.org/)
- Or VirtualBox with Ubuntu VM (see VIRTUALBOX_SETUP.md)

### Setup

1. **Install dependencies:**
```bash
npm install
```

2. **Configure environment:**
```bash
# Copy .env file and update values
cat .env
```

3. **Start development server:**
```bash
npm run dev
```

Server will start on `http://localhost:3000`

---

## Flutter Tablet App

### Quick Start

**For Testing Tomorrow:**
1. Ensure backend is running: `npm run dev` (port 3000)
2. Keep hotspot enabled on PC (named "sanroman-shop.local")
3. Tablet connected to hotspot (IP: 192.168.137.x)
4. Launch app on tablet → Splash screen → ID entry screen
5. Enter: **SW-001** or **SW-002**
6. Fill out work order form and submit

### App Files
- **Source**: `C:\Service Writer\service-writer-tablet\`
- **APK (Latest)**: `build/app/outputs/flutter-apk/app-release.apk` (50.5 MB)
- **Config**: `lib/config/network_config.dart` (API_BASE_URL set to `http://192.168.137.1:3000`)

### Features Implemented
✅ Splash screen with 2-second delay
✅ Manual ID entry (replaces QR scanner for testing)
✅ Work order form
✅ Photo capture and gallery
✅ Form submission to backend
❌ Signature capture (removed for compatibility)
❌ QR camera scanning (simplified to manual entry)

### Device Details
- Target: Samsung Galaxy Tab A
- Android: API 21-34
- Orientation: Landscape (locked)
- Min SDK: 21, Target SDK: 34

---

## API Endpoints

### Authentication

**POST /api/auth/qr**
- Tablet scans QR code to authenticate
- Request: `{ qrCode: "SW-001", deviceId: "tablet-sw-01" }`
- Response: JWT token + user permissions

**GET /api/auth/verify**
- Verify JWT token validity
- Headers: `Authorization: Bearer <token>`

### Forms

**GET /api/forms/:formId**
- Get form template for tablet
- Example: `/api/forms/service-writer-intake`

**GET /api/forms/list/all**
- List all available form templates

### Work Orders

**POST /api/work-orders/create**
- Service Writer submits completed intake form
- Creates customer folder structure
- Generates work order number
- Saves photos to disk

**GET /api/work-orders/:woNumber**
- Retrieve work order by number
- Shows full intake, observations, photos, etc.

### Health Check

**GET /api/health**
- Server status check
- Returns: `{ status: "OK", server: "sanroman-shop.local", timestamp: ... }`

## Service Writer Form

The form template (`service-writer-intake.json`) includes:

- **Vehicle Information** - Make, model, VIN, license plate, mileage
- **QC Checklist** - Engine, body, suspension, tires, etc.
- **Vehicle Diagram** - Mark damage locations
- **Observations** - Professional assessment + customer complaints
- **Photos** - Multiple images of vehicle condition
- **Department Routing** - Send to Mechanic and/or Body Shop
- **Digital Signature** - Customer acknowledgment

## Test QR Codes

Available test users in `database/qr_codes/test_qr_codes.json`:

| QR ID | User | Role | Device |
|-------|------|------|--------|
| SW-001 | Maria García | Service Writer | tablet-sw-01 |
| MECH-001 | Juan Rodriguez | Mechanic | tablet-mech-01 |
| BODY-001 | Diego Torres | Body Shop | tablet-body-01 |
| PARTS-001 | Angela Ruiz | Parts & Supplies | tablet-parts-01 |
| ADMIN-001 | Marco Lariel | Admin | admin-pc-01 |

### Testing QR Authentication

```bash
curl -X POST http://localhost:3000/api/auth/qr \
  -H "Content-Type: application/json" \
  -d '{
    "qrCode": "SW-001",
    "deviceId": "tablet-sw-01"
  }'
```

Response:
```json
{
  "success": true,
  "token": "eyJhbGc...",
  "user": {
    "qrId": "SW-001",
    "userName": "Maria García",
    "role": "service_writer",
    "permissions": [...]
  }
}
```

### Testing Form Load

```bash
curl -X GET http://localhost:3000/api/forms/service-writer-intake \
  -H "Authorization: Bearer <token_from_above>"
```

Returns complete form template that Flutter app renders.

## Database Structure

### Customer Folder Layout

```
database/customers/
├── Maria_García/
│   ├── WO-2026-00001/
│   │   ├── work_order.json      # All intake data
│   │   ├── photos/
│   │   │   ├── photo_001.png    # Compressed, uniform size
│   │   │   ├── photo_002.png
│   │   │   └── ...
│   │   └── audit_trail.json     # Who did what, when
│   ├── WO-2026-00002/
│   └── ...
└── ...

database/search_index.json       # Fast lookup: WO# → customer path
database/logs/                   # Daily auth, activity, sync logs
database/qr_codes/               # QR code database
database/templates/              # Form templates
```

## Environment Variables

Key variables in `.env`:

```
PORT=3000
SERVER_HOST=sanroman-shop.local
JWT_SECRET=your-secret-key-change-in-production
PHOTO_WIDTH=1920
PHOTO_HEIGHT=1440
LOG_RETENTION_MONTHS=6
BACKUP_TIME=00:00
```

## Key Features

✅ **QR Code Authentication** - Role-locked tablets
✅ **Dynamic Form Loading** - Server controls form templates
✅ **Append-Only Records** - Immutable audit trail
✅ **Real-Time Notifications** - Blocking alerts for findings
✅ **Photo Storage** - Compressed PNG, uniform size
✅ **Work Order Tracking** - Unique ID across departments
✅ **Local Domain** - `sanroman-shop.local` (no external contact)
✅ **Test Data** - Pre-loaded QR codes and test users

## Development

### Run with nodemon (auto-restart on changes):
```bash
npm run dev
```

### Check logs:
```bash
# Authentication logs (today)
cat database/logs/auth_2026-02-12.json

# All endpoints
tail -f console output
```

---

## Testing & Troubleshooting

### Before Testing Tomorrow

**Checklist:**
- [ ] Backend running: `npm run dev` (port 3000)
- [ ] Hotspot enabled on PC: "sanroman-shop.local" at 192.168.137.1
- [ ] Tablet connected to hotspot: Settings → WiFi → sanroman-shop.local
- [ ] Tablet IP in 192.168.137.x range: Settings → About → View IP address
- [ ] Backend reachable from tablet: Open browser → `http://192.168.137.1:3000/api/health`
- [ ] Latest APK installed on tablet (v50.5 MB)

### Test Workflow

**Step 1: Launch App**
- App shows splash screen (2 seconds)
- Transitions to ID entry screen

**Step 2: Enter ID**
- Tap ID input field
- Type: `SW-001` (or `SW-002`)
- Tap button to proceed
- Should navigate to work order form

**Step 3: Fill Form**
- Customer name: Enter any name
- Phone: Tap to fill
- Vehicle info: Fill out section
- QC checklist: Select items
- Photos: Tap camera button to take photo(s)
- At least 1 photo required

**Step 4: Submit**
- Tap "Submit" button
- Should show success message
- Check backend for generated work order files

### Expected Backend Output

After successful submission:
```
database/customers/
└── {CustomerName}/
    └── WO-{YYYYMMDD-XXXXX}/
        ├── work_order.json      (intake data)
        ├── photos/
        │   ├── photo_1.png
        │   ├── photo_2.png
        │   └── ...
        └── metadata.json        (timestamps, user info)
```

### Common Issues & Fixes

| Issue | Cause | Fix |
|-------|-------|-----|
| App stuck on splash screen | Route not registered | Reinstall APK |
| Cannot reach server | Hotspot off / Wrong IP | Check PC hotspot settings, tablet WiFi |
| Null check error | Old APK cached | Uninstall → Reinstall |
| Photos not saved | Storage permissions | Check app permissions in tablet Settings |
| Form won't submit | API error | Check backend console for error messages |

### Debug Info

**Check Backend Logs:**
```bash
# Last 20 log lines
tail -n 20 database/logs/app_*.json

# Grep for errors
grep -i error database/logs/* 
```

**Check Tablet Network:**
```
Settings → About tablet → Status → IP address (should be 192.168.137.x)
Settings → WiFi → Connected network (should be "sanroman-shop.local")
```

**Rebuild App (if needed):**
```bash
cd "C:\Service Writer\service-writer-tablet"
flutter build apk --release
# New APK at: build/app/outputs/flutter-apk/app-release.apk
```

---

### Add new routes:

1. Create file in `src/routes/`
2. Export Express Router
3. Import in `src/index.js`
4. Add to `app.use()`

Example:
```javascript
// src/routes/newfeature.js
const router = require('express').Router();
router.get('/', (req, res) => res.json({ message: 'Hello' }));
module.exports = router;

// In src/index.js
app.use('/api/newfeature', require('./routes/newfeature'));
```

## Production Deployment

Before deploying to actual shop:

1. ✅ Change JWT_SECRET in .env
2. ✅ Change database password
3. ✅ Enable HTTPS
4. ✅ Set NODE_ENV=production
5. ✅ Configure firewall
6. ✅ Set up systemd service for auto-restart
7. ✅ Configure backup schedule

## Troubleshooting

**Cannot connect:**
- Check if server is running: `ps aux | grep node`
- Check port: `lsof -i :3000`
- Check firewall: `ufw allow 3000`

**QR Auth fails:**
- Verify deviceId matches in test_qr_codes.json
- Check JWT_SECRET in .env

**Photos not saving:**
- Check `database/customers/` exists
- Check write permissions: `ls -la database/`
- Check disk space: `df -h`

## Support

For issues or questions, contact Marco Lariel
Email: marco@larielystems.com

## Next Steps

1. ✅ Backend project structure created
2. ✅ Authentication endpoints ready
3. ✅ Form template system ready
4. → Create Flutter app for tablets
5. → Test work order creation flow
6. → Implement mechanic work order view
7 → Integrate parts inventory system
