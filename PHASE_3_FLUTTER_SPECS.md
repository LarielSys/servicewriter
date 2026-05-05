# Phase 3 Implementation Plan - Worker Tablet Apps

**Document:** Detailed specifications for Flutter tablet applications  
**Status:** Planning Phase  
**Next Action:** Flutter development  

---

## 🎯 Overview

Build 5 dedicated Flutter tablet apps that run on actual iOS/Android tablets assigned to each department. Each app will be locked to its role (via QR code), show workers ONLY what they need to see, and handle media/data capture exactly as specified.

---

## 🌐 Network Configuration (CRITICAL - Read First)

### Internal LAN Setup

**All Flutter apps MUST connect to the internal shop network, NOT the internet.**

```
From SYSTEM_OVERVIEW.md:
├─ Internal Domain:  sanroman-shop.local
├─ WiFi Network:     "sanroman-shop" (WPA2 secure)
├─ Backend API:      http://sanroman-shop.local:3000
├─ DNS:              Configured on VirtualBox host
└─ Network:          FULLY ISOLATED (no external contact)
```

### Flutter App Network Configuration

#### Environment Configuration File
```dart
// lib/config/network_config.dart

class NetworkConfig {
  // Backend API endpoint
  static const String API_BASE_URL = 'http://sanroman-shop.local:3000';
  
  // Network timeouts
  static const Duration CONNECTION_TIMEOUT = Duration(seconds: 10);
  static const Duration RESPONSE_TIMEOUT = Duration(seconds: 30);
  
  // Retry configuration
  static const int MAX_RETRIES = 3;
  static const Duration RETRY_DELAY = Duration(seconds: 2);
  
  // WiFi verification
  static const String REQUIRED_SSID = 'sanroman-shop';
  
  // Offline mode
  static const bool OFFLINE_FIRST = true;
  static const Duration OFFLINE_SYNC_INTERVAL = Duration(minutes: 5);
}
```

#### HTTP Client Setup
```dart
// lib/services/api_service.dart

import 'package:http/http.dart' as http;
import 'package:connectivity_plus/connectivity_plus.dart';
import '../config/network_config.dart';

class ApiService {
  static final ApiService _instance = ApiService._internal();
  late http.Client _httpClient;
  
  factory ApiService() {
    return _instance;
  }
  
  ApiService._internal() {
    // Configure HTTP client with timeouts
    _httpClient = http.Client();
  }
  
  Future<http.Response> get(
    String endpoint, {
    required String jwtToken,
  }) async {
    // Check network first
    if (!await isConnected()) {
      throw NetworkException('No WiFi connection to sanroman-shop.local');
    }
    
    try {
      final response = await _httpClient.get(
        Uri.parse('${NetworkConfig.API_BASE_URL}$endpoint'),
        headers: {
          'Authorization': 'Bearer $jwtToken',
          'Content-Type': 'application/json',
        },
      ).timeout(
        NetworkConfig.RESPONSE_TIMEOUT,
        onTimeout: () => throw TimeoutException('API request timeout'),
      );
      
      return response;
    } catch (e) {
      throw NetworkException('Failed to connect to API: $e');
    }
  }
  
  Future<http.Response> post(
    String endpoint, {
    required String jwtToken,
    required String body,
  }) async {
    if (!await isConnected()) {
      throw NetworkException('No WiFi connection to sanroman-shop.local');
    }
    
    try {
      final response = await _httpClient.post(
        Uri.parse('${NetworkConfig.API_BASE_URL}$endpoint'),
        headers: {
          'Authorization': 'Bearer $jwtToken',
          'Content-Type': 'application/json',
        },
        body: body,
      ).timeout(
        NetworkConfig.RESPONSE_TIMEOUT,
        onTimeout: () => throw TimeoutException('API request timeout'),
      );
      
      return response;
    } catch (e) {
      throw NetworkException('Failed to submit to API: $e');
    }
  }
  
  // Check WiFi connection
  Future<bool> isConnected() async {
    final connectivityResult = await Connectivity().checkConnectivity();
    return connectivityResult != ConnectivityResult.none;
  }
  
  // Verify connected to correct WiFi
  Future<bool> isConnectedToShopWiFi() async {
    try {
      final info = await Connectivity().getWifiName();
      return info == NetworkConfig.REQUIRED_SSID;
    } catch (e) {
      return false;
    }
  }
}

class NetworkException implements Exception {
  final String message;
  NetworkException(this.message);
  @override
  String toString() => message;
}

class TimeoutException implements Exception {
  final String message;
  TimeoutException(this.message);
  @override
  String toString() => message;
}
```

#### WiFi Verification On Startup
```dart
// lib/screens/splash_screen.dart

class SplashScreen extends StatefulWidget {
  @override
  _SplashScreenState createState() => _SplashScreenState();
}

class _SplashScreenState extends State<SplashScreen> {
  @override
  void initState() {
    super.initState();
    _verifyNetworkAndProceed();
  }
  
  Future<void> _verifyNetworkAndProceed() async {
    await Future.delayed(Duration(seconds: 1));
    
    // Check WiFi connection
    final ssid = await Connectivity().getWifiName();
    
    if (ssid == NetworkConfig.REQUIRED_SSID) {
      // Connected to correct WiFi
      Navigator.off(context, Routes.qrScannerScreen);
    } else {
      // Not connected or wrong WiFi
      showDialog(
        context: context,
        barrierDismissible: false,
        builder: (context) => AlertDialog(
          title: Text('❌ WiFi Not Connected'),
          content: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text('This tablet must be connected to:'),
              SizedBox(height: 8),
              Container(
                padding: EdgeInsets.all(8),
                color: Colors.grey[100],
                child: Text(
                  'WiFi: "${NetworkConfig.REQUIRED_SSID}"',
                  style: TextStyle(fontWeight: FontWeight.bold),
                ),
              ),
              SizedBox(height: 16),
              Text('Current WiFi: $ssid'),
              SizedBox(height: 16),
              Text('Please connect to the correct shop WiFi network.'),
            ],
          ),
          actions: [
            TextButton(
              onPressed: () => _verifyNetworkAndProceed(),
              child: Text('Retry'),
            ),
          ],
        ),
      );
    }
  }
  
  @override
  Widget build(BuildContext context) {
    return Scaffold(
      body: Center(
        child: Column(
          mainAxisAlignment: MainAxisAlignment.center,
          children: [
            CircularProgressIndicator(),
            SizedBox(height: 16),
            Text('Initializing...'),
            SizedBox(height: 8),
            Text('Checking WiFi connection'),
          ],
        ),
      ),
    );
  }
}
```

### Offline-First Architecture

**Since tablets are in a shop environment, network can be unreliable. Implement offline queue:**

```dart
// lib/services/offline_queue.dart

class OfflineQueue {
  static const String _boxName = 'offline_queue';
  late Box _box;
  
  Future<void> init() async {
    _box = await Hive.openBox(_boxName);
  }
  
  // Queue work order for later submission
  Future<void> queueWorkOrder(Map<String, dynamic> workOrder) async {
    final queueItem = {
      'timestamp': DateTime.now().toIso8601String(),
      'data': workOrder,
      'status': 'pending',
    };
    
    await _box.add(queueItem);
  }
  
  // Get pending submissions
  Future<List<Map>> getPending() async {
    return _box.values.whereType<Map>()
      .where((item) => item['status'] == 'pending')
      .toList();
  }
  
  // Sync pending when WiFi returns
  Future<void> syncPending(String jwtToken) async {
    final pending = await getPending();
    
    for (var item in pending) {
      try {
        final response = await ApiService().post(
          '/api/work-orders/create',
          jwtToken: jwtToken,
          body: jsonEncode(item['data']),
        );
        
        if (response.statusCode == 200) {
          item['status'] = 'synced';
          await _box.delete(item.key);  // Remove from queue
        }
      } catch (e) {
        // Retry later
        print('Sync failed: $e');
      }
    }
  }
}
```

### Android Manifest Network Configuration

```xml
<!-- AndroidManifest.xml -->
<manifest>
  <uses-permission android:name="android.permission.INTERNET" />
  <uses-permission android:name="android.permission.ACCESS_NETWORK_STATE" />
  <uses-permission android:name="android.permission.CHANGE_NETWORK_STATE" />
  
  <!-- Allow accessing 192.168.x.x networks (local DNS) -->
  <uses-permission android:name="android.permission.CHANGE_WIFI_STATE" />
  
  <application>
    <!-- Network security: Allow cleartext HTTP on local domain -->
    <!-- (for sanroman-shop.local:3000) -->
    <domain-config cleartextTrafficPermitted="true">
      <domain includeSubdomains="true">sanroman-shop.local</domain>
      <domain includeSubdomains="true">192.168.1.0/24</domain>
    </domain-config>
  </application>
</manifest>
```

### iOS Configuration

```swift
// Info.plist additions
<key>NSLocalNetworkUsageDescription</key>
<string>This app uses the local network to connect to the automotive shop service system</string>
<key>NSBonjourServices</key>
<array>
  <string>_http._tcp</string>
</array>
<key>NSExceptionDomains</key>
<dict>
  <key>sanroman-shop.local</key>
  <dict>
    <key>NSIncludesSubdomains</key>
    <true/>
    <key>NSThirdPartyExceptionAllowsInsecureHTTPLoads</key>
    <true/>
    <key>NSThirdPartyExceptionRequiresForwardSecrecy</key>
    <false/>
  </dict>
</dict>
```

### pubspec.yaml Dependencies

```yaml
dependencies:
  flutter:
    sdk: flutter
  http: ^0.13.5                      # HTTP client
  connectivity_plus: ^3.0.0          # Check WiFi
  hive: ^2.2.0                       # Offline queue
  hive_flutter: ^1.1.0
  shared_preferences: ^2.0.0         # JWT storage
  image_picker: ^0.8.7               # Camera
  image: ^4.0.0                      # Image processing
  signature: ^5.3.0                  # Signature canvas
  qr_code_scanner: ^1.0.0            # QR scanning
  intl: ^0.17.0                      # Date formatting
  provider: ^6.0.0                   # State management
  
dev_dependencies:
  flutter_test:
    sdk: flutter
  flutter_lints: ^2.0.0
```

### VirtualBox Network Configuration (For Testing)

**On the VirtualBox Host (Windows laptop):**

```powershell
# PowerShell: Add entry to hosts file for DNS resolution
# C:\Windows\System32\drivers\etc\hosts

# Add this line:
192.168.56.101    sanroman-shop.local

# Where 192.168.56.101 is the VirtualBox VM's IP
```

**On the VirtualBox VM (Ubuntu):**

```bash
# When creating the VM, use:
# - Network Adapter 1: NAT (for internet)
# - Network Adapter 2: Host-only (for tablet communication)
# IP will be like 192.168.56.101

# Verify DNS works:
nslookup sanroman-shop.local
ping sanroman-shop.local
```

---

## 📱 Service Writer Tablet App (SW-01)

### What Workers See
```
┌─────────────────────────────────────┐
│  🔧 Service Writer                  │
│  Customer Intake Form               │
└─────────────────────────────────────┘
│                                     │
│  [QR Scanner 📷] ← First action     │
│                                     │
│  ▼ After QR scan                    │
│                                     │
│  Customer Name: [____________]      │
│  Phone: [_____________]             │
│                                     │
│  Vehicle Info Section               │
│  Year: [____]  Make: [_____]        │
│  Model: [_____]  VIN: [________]    │
│                                     │
│  Quality Control Checklist          │
│  ☐ Engine condition OK              │
│  ☐ Body exterior clean              │
│  ☐ Tires good condition             │
│  [etc...]                           │
│                                     │
│  [📷 Take Photos] ← CAMERA BUTTON   │
│  Photos: 0/20                       │
│  [gallery thumbnails...]            │
│                                     │
│  [✍️ Signature]                     │
│  [Canvas area]                      │
│                                     │
│  ✓ Route to Mechanic?               │
│  ✓ Route to Body Shop?              │
│  ✓ Route to Parts?                  │
│                                     │
│  [SUBMIT WORK ORDER] ← Only button  │
│                                     │
└─────────────────────────────────────┘
```

### Features
- **QR Authentication on startup**
  - Tap device to scanner
  - Locks to device ID + user role
  - 24-hour session
  - Auto-logout for security

- **FormFields (what workers fill)**
  ```
  - Customer Name (required)
  - Customer Phone (required)
  - Vehicle Year, Make, Model, VIN, Mileage
  - Professional observations (text)
  - Customer concerns (text)
  - QC Checklist (30+ items, checkboxes)
  - Department routing (3 checkboxes)
  - Signature (canvas)
  ```

- **Photo Capture (MAIN FEATURE)**
  ```
  📷 When [Take Photos] clicked:
  ├─ Opens native camera
  ├─ Photo taken
  ├─ Auto-compresses to 1920×1440 PNG
  ├─ Saves thumbnail locally
  ├─ Shows in gallery (max 20)
  ├─ Workers can delete and retake
  └─ On submit, sends all to backend
  ```

- **Data Submission**
  ```
  On [SUBMIT] click:
  ├─ Validates required fields
  ├─ Packages all form data
  ├─ Includes all photos (base64)
  ├─ Sends to: POST /api/work-orders/create
  ├─ Gets back: WO-2026-XXXXX number
  ├─ Shows confirmation (2 seconds)
  ├─ Logs submission locally
  ├─ Resets form for next customer
  └─ Returns to start (ready for new QR scan)
  ```

- **Local Logging**
  ```
  device/logs/service-writer-YYYY-MM-DD.json
  {
    "timestamp": "2026-02-12T18:45:26Z",
    "action": "work_order_submitted",
    "woNumber": "WO-2026-85705",
    "customerName": "John Smith",
    "photos_count": 12,
    "routed_to": ["mechanic", "parts"],
    "synced": true
  }
  ```

### Implementation Details

#### Dependencies
```yaml
# pubspec.yaml
dependencies:
  flutter:
    sdk: flutter
  image_picker: ^0.8.7          # Camera & gallery
  image: ^4.0.0                 # Image compression
  http: ^0.13.5                 # API calls
  signature: ^5.3.0             # Signature canvas
  shared_preferences: ^2.0.0    # Local storage (JWT)
  qr_code_scanner: ^1.0.0       # QR authentication
  intl: ^0.17.0                 # Date formatting
  provider: ^6.0.0              # State management
```

#### State Management
```dart
// App keeps only ONE state:
class ServiceWriterAppState {
  bool authenticated = false;
  User currentUser;
  WorkOrder currentWorkOrder;    // Being filled out
  List<File> photoFiles = [];    // Local photo cache
  
  // Only shows form if authenticated = true
}
```

#### Photo Capture Process
```dart
Future<void> capturePhoto() async {
  // 1. Open camera
  final image = await ImagePicker().pickImage(
    source: ImageSource.camera,
    imageQuality: 85              // Compression
  );
  
  // 2. Auto-resize to 1920×1440
  final resized = await resizeImage(image, 1920, 1440);
  
  // 3. Save as PNG
  final pngBytes = await resized.readAsBytes();
  
  // 4. Create thumbnail for gallery
  final thumbnail = await createThumbnail(resized);
  
  // 5. Store locally (in RAM for session)
  photoFiles.add(resized);
  thumbnails.add(thumbnail);
  
  // 6. Show in gallery UI
  setState(() {
    photoCount = photoFiles.length;
  });
  
  // Gallery shows: [thumb1] [thumb2] [thumb3]...
  // With [X] delete button on each
}
```

#### Form Submission Process
```dart
Future<void> submitWorkOrder() async {
  // 1. Validate required fields
  if (customerName.isEmpty || !hasPhotos) {
    showError("Required: Customer name + photos");
    return;
  }
  
  // 2. Convert photos to base64
  List<Map> photosData = [];
  for (File photo in photoFiles) {
    String base64 = base64Encode(photo.readAsBytesSync());
    photosData.add({
      'name': photo.path.split('/').last,
      'data': 'data:image/png;base64,$base64'
    });
  }
  
  // 3. Build submission payload
  Map<String, dynamic> payload = {
    'customerName': customerName,
    'vehicleInfo': vehicleInfo,
    'qcChecklist': selectedChecks,
    'observations': observations,
    'photos': photosData,
    'routing': {
      'to_mechanic': routeToMechanic,
      'to_body_shop': routeToBodyShop,
      'to_parts': routeToParts
    },
    'signature': signatureCanvas.toImage(),
    'submittedBy': currentUser.userName,
    'submittedAt': DateTime.now().toIso8601String()
  };
  
  // 4. Send to backend
  try {
    Response response = await http.post(
      Uri.parse('http://sanroman-shop.local:3000/api/work-orders/create'),
      headers: {
        'Authorization': 'Bearer $jwtToken',
        'Content-Type': 'application/json'
      },
      body: jsonEncode(payload)
    );
    
    // 5. Get confirmation
    if (response.statusCode == 200) {
      Map data = jsonDecode(response.body);
      String woNumber = data['woNumber'];
      
      // 6. Log locally
      logEvent({
        'timestamp': DateTime.now().toIso8601String(),
        'action': 'work_order_submitted',
        'woNumber': woNumber,
        'photos': photoFiles.length
      });
      
      // 7. Show success & reset
      showMessage('Work Order $woNumber Created!');
      resetForm();
      resetPhotos();
      showQRScanner();  // Back to start
    }
  } catch (e) {
    showError('Failed to submit: $e');
  }
}
```

---

## 📸 Photo Standardization (Key Requirement)

### Image Processing Pipeline

```
Device Camera Input
    ↓
Image Quality Check (must be clear)
    ↓
Auto-Resize to 1920×1440 (standard size)
    ↓
Convert to PNG (standard format)
    ↓
Compress with quality=85 (reduce file size)
    ↓
Base64 encoding (for transmission)
    ↓
Backend saves to: photos/photo_001.png
```

### Implementation Code
```dart
Future<File> standardizePhoto(File originalImage) async {
  // Load image
  final image.Image photoDecode = image.decodeImage(
    originalImage.readAsBytesSync()
  );
  
  // Resize to standard 1920×1440
  final resized = image.copyResize(
    photoDecode,
    width: 1920,
    height: 1440,
    interpolation: image.Interpolation.average
  );
  
  // Encode as PNG with compression
  final pngData = image.encodePng(
    resized,
    level: 9  // Max compression
  );
  
  // Save locally
  final outputFile = File(
    '${appDir}/temp/photo_${DateTime.now().millisecondsSinceEpoch}.png'
  );
  outputFile.writeAsBytesSync(pngData);
  
  return outputFile;
}
```

---

## 🔒 QR Authentication Flow

### Startup Sequence
```
App Opens
  ↓
Check if JWT token in SharedPreferences
  ├─ YES: Token valid?
  │  ├─ YES: Skip to main form
  │  └─ NO: Show QR scanner
  └─ NO: Show QR scanner
       ↓
    "Ready to scan - Hold tablet to QR code"
       ↓
    [Camera opens, scanning...]
       ↓
    QR Code Detected: "SW-001"
       ↓
    Send to backend: POST /api/auth/qr
       ├─ qrCode: "SW-001"
       └─ deviceId: "tablet-sw-01"
       ↓
    Receive JWT token
       ↓
    Store in SharedPreferences
    {
      "jwt_token": "eyJhbGc...",
      "user_name": "Maria García",
      "user_role": "service_writer",
      "expiry": "2026-02-13T18:45:00Z"
    }
       ↓
    Hide QR scanner
       ↓
    Show Work Order Form
       ↓
    [READY FOR CUSTOMER]
```

### Security Features
- Device ID locked (can't use token on different device)
- 24-hour expiry (auto-logout)
- JWT verified on every API call
- Local logout on app suspend

---

## 📋 Main Work Order Form (What Workers See)

### Layout (Full Screen)
```
┌─────────────────────────────────┐
│  🔧 SERVICE WRITER              │ ← Header
│  Maria García (SW-001)          │    Shows current user
└─────────────────────────────────┘
│                                 │
│  CUSTOMER INTAKE FORM           │
│  ═════════════════════          │
│                                 │
│  📋 CUSTOMER INFORMATION        │
│  ─────────────────────          │
│  Name: [________________]       │
│  Phone: [_______________]       │
│                                 │
│  📋 VEHICLE INFORMATION         │
│  ─────────────────────          │
│  Year: [____]  Make: [___]      │
│  Model: [____]  VIN: [___]      │
│  Mileage: [_______] miles       │
│                                 │
│  📋 CONDITIONS CHECKLIST        │
│  ─────────────────────          │
│  ☐ Engine looks clean           │
│  ☐ No visible leaks             │
│  ☐ Tires have good tread        │
│  [scroll for more...]           │
│                                 │
│  📷 VEHICLE PHOTOS              │
│  ─────────────────────          │
│  [📷 TAKE PHOTOS] 0/20          │
│  [gallery area - empty now]     │
│                                 │
│  ✍️ CUSTOMER SIGNATURE          │
│  ─────────────────────          │
│  [Canvas drawing area]          │
│  [Clear Signature]              │
│                                 │
│  🎯 ROUTING                     │
│  ─────────────────────          │
│  ☐ Needs Mechanic?              │
│  ☐ Needs Body Shop?             │
│  ☐ Needs Parts Ordering?        │
│                                 │
│  [SUBMIT WORK ORDER] ← MAIN BTN │
│                                 │
└─────────────────────────────────┘
```

### Form Validation
```dart
bool validateForm() {
  List<String> errors = [];
  
  // Required fields
  if (customerName.trim().isEmpty) {
    errors.add("Customer name required");
  }
  if (customerPhone.trim().isEmpty) {
    errors.add("Phone number required");
  }
  if (vehicleYear.isEmpty || vehicleYear.length != 4) {
    errors.add("Valid year required");
  }
  if (photoFiles.isEmpty) {
    errors.add("At least 1 photo required");
  }
  if (signatureCanvas.pointList.isEmpty) {
    errors.add("Customer signature required");
  }
  
  if (errors.isNotEmpty) {
    showErrorDialog(errors.join("\n"));
    return false;
  }
  
  return true;
}
```

---

## 📂 Local File Organization (On Device)

```
/data/app.com.example.servicewriter/

├── cache/
│   ├── photos/                    ← Temporary during capture
│   │   ├── photo_temp_001.png
│   │   └── photo_temp_002.png
│   └── temp/                      ← App temp files
│
├── databases/
│   └── service_writer.db          ← Room database (queue)
│
└── shared_prefs/
    ├── com.example.servicewriter_preferences.xml
    │   ├── jwt_token = "eyJhbGc..."
    │   ├── user_name = "Maria García"
    │   ├── user_role = "service_writer"
    │   └── device_id = "tablet-sw-01"
    └── offline_queue.xml          ← Queued submissions if offline
        ├── work_order_1.json
        └── work_order_2.json
```

---

## 📝 Logging System (On Device)

### Local Log File
```
device/logs/service-writer-2026-02-12.json

[
  {
    "timestamp": "2026-02-12T09:15:00Z",
    "event": "app_start",
    "user": "Maria García",
    "device": "tablet-sw-01"
  },
  {
    "timestamp": "2026-02-12T09:16:30Z",
    "event": "qr_scanned",
    "qr_code": "SW-001",
    "result": "authenticated"
  },
  {
    "timestamp": "2026-02-12T09:25:00Z",
    "event": "photo_captured",
    "photo_number": 1,
    "size_bytes": 245120,
    "format": "png",
    "dimensions": "1920x1440"
  },
  {
    "timestamp": "2026-02-12T09:35:00Z",
    "event": "work_order_submitted",
    "woNumber": "WO-2026-85705",
    "customer": "John Smith",
    "photos_count": 12,
    "routed_to": ["mechanic", "parts"],
    "api_response_time_ms": 1250,
    "result": "success"
  },
  {
    "timestamp": "2026-02-12T09:36:00Z",
    "event": "form_reset",
    "ready_for": "next_customer"
  }
]
```

### What Gets Logged
- ✅ App starts/stops
- ✅ QR scans (success/fail)
- ✅ Photos captured (count, size)
- ✅ Photo processing (resize, compression)
- ✅ Form submissions (success/fail, timing)
- ✅ API calls (endpoint, response time)
- ✅ Errors (what failed, why)
- ✅ Offline queue (if network down)

---

## 🔄 Mechanic Tablet App (MECH-01, MECH-02)

### What Mechanics See
```
┌─────────────────────────────────┐
│  🔧 MECHANIC INSPECTION         │
│  Juan Rodriguez (MECH-001)      │
└─────────────────────────────────┘
│                                 │
│  [Search Work Order]            │
│  [Find by Customer Name, VIN]   │
│                                 │
│  ▼ After selecting...           │
│                                 │
│  WO-2026-85705                  │
│  John Smith - 2020 Toyota Camry │
│                                 │
│  📋 SERVICE WRITER NOTES:       │
│  ─────────────────────          │
│  "Vehicle runs well but         │
│  strange noise when accel"      │
│                                 │
│  [← ORIGINAL INTAKE PHOTOS]     │ Car condition when dropped off
│  [photo1] [photo2] [photo3]     │
│                                 │
│  ✓ INSPECTION FORM              │
│  ─────────────────────          │
│  ☐ Engine diagnostic done       │
│  ☐ Transmission checked         │
│  ☐ Brakes inspected             │
│  ☐ Battery tested               │
│  [more items...]                │
│                                 │
│  🚨 ISSUES FOUND                │
│  ─────────────────────          │
│  ☑ Brake pads worn              │ ← Auto-detects: not in original QC
│  [📷 Take ISSUE photo]          │
│  ☑ Coolant low                  │
│  [📷 Take ISSUE photo]          │
│                                 │
│  💰 REQUEST AUTHORIZATION       │
│  ─────────────────────          │
│  Brake pads:    $300            │
│  Coolant refill: $50            │
│  [SEND TO SERVICE WRITER] ← Blocks them
│                                 │
│  (Waits for approval...)        │
│                                 │
│  ✓ APPROVED:                    │
│  ─────────────────────          │
│  Work on: brake pads            │
│  NOT: coolant (denied)          │
│                                 │
│  📝 WORK LOG                    │
│  Replaced brake pads...         │
│  [📷 AFTER photo]               │
│  [COMPLETE WORK] ← Submit when done
│                                 │
└─────────────────────────────────┘
```

### Key Features
- **Work Order Search** (find by customer, VIN, WO#)
- **View Previous Intake** (photos + notes from Service Writer)
- **Inspection Checklist** (engine, transmission, brakes, etc.)
- **Upsell Detection** (compares against original QC)
- **Issue Photography** (separate from intake photos for problems)
- **Authorization Request** (blocks mechanic, alerts Service Writer)
- **Work Tracking** (what was done, by whom, when)
- **Before/After Photos** (document repairs)

---

## 🎨 Body Shop Tablet (BODY-01)

### What Body Shop Sees
```
Search work order...
View: damage assessment form
Assess: dents, scratches, paint
Document: before photos
Perform: repairs
Capture: after photos
Log: completion with notes
```

---

## 🛢️ Parts Tablet (PARTS-01)

### What Parts Manager Sees
```
View: work orders needing parts
Search: part numbers in catalog
Check: inventory available
Order: from suppliers if needed
Verify: received shipments
Log: parts used + costs
```

---

## 📊 Data Flow (Complete)

```
SERVICE WRITER TABLET (SW-01)
├─ QR Auth
├─ Fill Form
├─ Take Photos (camera)
├─ Sign
└─ SUBMIT
     │
     ├─→ Backend: POST /api/work-orders/create
     │        ├─ Validates data
     │        ├─ Generates WO-YYYY-XXXXX
     │        ├─ Creates customer folder
     │        ├─ Saves work_order.json
     │        ├─ Saves photos as PNG
     │        ├─ Creates audit_trail.json
     │        └─ Logs event
     │
     └─→ Local Device Log
             └─ service-writer-2026-02-12.json

MECHANIC TABLET (MECH-01/02)
├─ QR Auth
├─ Search Work Order
├─ Review Intake Notes & Photos
├─ Run Inspection
├─ Find Issues (not in original QC)
├─ Request Authorization
│   └─ Sends Alert to Service Writer
│       (blocks further work)
├─ Receive Approval/Denial
└─ Perform Work + Document
     │
     ├─→ Backend: POST /api/work-orders/update
     │        ├─ Add mechanic_findings
     │        ├─ Add upsells array
     │        ├─ Save issue photos
     │        └─ Update audit_trail
     │
     └─→ Local Device Log

SERVICE WRITER APPROVES/DENIES
├─ Real-time notification (Phase 4)
├─ Reviews mechanic's photos
├─ Approves/denies upsells
└─ Sends back to mechanic
     │
     ├─→ Backend: POST /api/work-orders/update
     │        ├─ Set authorization_status
     │        └─ Log decision
     │
     └─→ Mechanic Tablet Notified
         [Can proceed with approved work]
```

---

## 🛠️ Implementation Roadmap

### Week 1: Flutter Setup
```
├─ Create 5 Flutter projects
├─ Setup dependencies (image_picker, http, etc.)
├─ Configure QR scanning
├─ Setup local storage (SharedPreferences, Hive, etc.)
└─ Test device orientation lock (landscape)
```

### Week 2: UI Implementation
```
├─ Service Writer form UI
├─ Mechanic inspection UI
├─ Body shop assessment UI
├─ Parts inventory UI
├─ Photo gallery styles
└─ Signature canvas styling
```

### Week 3: Camera & Photos
```
├─ Camera integration
├─ Image auto-resizing (1920×1440)
├─ PNG conversion
├─ Photo compression
├─ Thumbnail generation
└─ Local storage (device cache)
```

### Week 4: API Integration
```
├─ Connect QR auth endpoint
├─ Connect form submission endpoint
├─ Connect work order retrieve endpoint
├─ Handle JWT tokens
├─ Error handling & retries
└─ Offline queue (if time)
```

### Week 5: Testing & Refinement
```
├─ Load testing (multiple devices)
├─ Photo quality verification
├─ Form validation testing
├─ API integration testing
├─ VirtualBox VM testing
└─ Bug fixes & optimization
```

---

## ✅ When Complete

**Workers will have:**
- ✅ Authorized QR code lock (SW-001, MECH-001, etc.)
- ✅ Direct camera access (📷 button on form)
- ✅ Automatic photo standardization (1920×1440 PNG)
- ✅ Clean single-purpose interface (only what they need)
- ✅ All data saved to customer file
- ✅ Everything logged with timestamps
- ✅ Real-time blocking notifications (Phase 4)
- ✅ Complete audit trail (who did what, when)

---

## This Replaces

❌ **Old:** HTML5 web simulator (testing only)  
✅ **New:** Native Flutter apps (production tablets)

The backend stays the same (API endpoints don't change), but the frontend becomes professional native mobile apps running on real iPad/Android tablets assigned to each department.

---

**Ready to start Phase 3?** This specification has everything needed for the Flutter development team to build the worker tablet apps.
