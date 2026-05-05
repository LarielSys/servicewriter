# Service Writer System - Work Order Workflow & Data Structure

## 📋 Table of Contents
1. [Complete Work Order Lifecycle](#complete-work-order-lifecycle)
2. [Data Structure by Department](#data-structure-by-department)
3. [File Organization](#file-organization)
4. [API Endpoints Reference](#api-endpoints-reference)
5. [Example Work Order](#example-work-order)
6. [Status Tracking](#status-tracking)

---

## 🔄 Complete Work Order Lifecycle

### STAGE 1: CHECK-IN (Service Writer - Tablet SW-01)

**User:** Maria García (SW-001) - Service Writer  
**Device:** tablet-sw-01 (locked to Service Writer role)  
**Location:** Front desk/Service counter  

**Process:**
1. **QR Code Scanned** → `POST /api/auth/qr`
   - Device ID: `tablet-sw-01`
   - Generates JWT token for this session
   - User authenticated as "Service Writer"

2. **Form Loaded** → `GET /api/forms/service-writer-intake`
   - Loads complete intake form template
   - Form sections ready for customer interview

3. **Customer Interview**
   - Customer Name
   - Vehicle Information (Year, Make, Model, VIN, Mileage)
   - Observations (Professional notes + Customer concerns)
   
4. **Quality Control Checklist**
   - Engine/Motor condition check
   - Body/Exterior inspection
   - Suspension/Brakes evaluation
   - Tires/Wheels condition
   - Trunk contents
   - Front compartment
   
5. **Photos Captured** 📸
   - Vehicle exterior (multiple angles)
   - Dashboard/odometer
   - Interior condition
   - Any damage or issues
   - Max 20 photos per intake
   
6. **Digital Signature**
   - Customer acknowledges intake
   - Signature canvas captured
   
7. **Department Routing** 🎯
   - **To Mechanic?** ✓ Check if mechanical work needed
   - **To Body Shop?** ✓ Check if body/paint work needed
   - **To Parts?** ✓ Check if parts ordering needed

8. **SUBMIT WORK ORDER** → `POST /api/work-orders/create`

**Output Files Created:**
```
database/customers/
└── [Customer Name]/
    └── WO-2026-XXXXX/
        ├── work_order.json          ← All form data + metadata
        ├── photos/
        │   ├── photo_001.png        ← Vehicle exterior
        │   ├── photo_002.png        ← Dashboard
        │   └── photo_003.png        ← Issues/damage
        └── audit_trail.json         ← Timestamp: intake_submitted
```

**Data Saved in work_order.json:**
```json
{
  "woNumber": "WO-2026-85705",
  "customerId": "CUST-8B82A114",
  "createdBy": "SW-001",
  "createdAt": "2026-02-12T18:45:26.072Z",
  "customerName": "John Smith",
  "status": "intake_complete",
  "sections": {
    "vehicle_info": {
      "year": "2020",
      "make": "Toyota",
      "model": "Camry",
      "vin": "4T1B11HK5LU123456",
      "mileage": "45000"
    },
    "qc_checklist": {
      "engine": true,
      "body_exterior": true,
      "suspension_brakes": false,
      "tires_wheels": true,
      "trunk": true,
      "front_compartment": true
    },
    "observations": {
      "professional_notes": "Car appears well-maintained...",
      "customer_notes": "Strange noise when accelerating"
    },
    "photos_count": 12,
    "signature": true,
    "routing": {
      "to_mechanic": true,
      "to_body_shop": false,
      "to_parts": true
    }
  },
  "auditTrail": [
    {
      "timestamp": "2026-02-12T18:45:26.072Z",
      "action": "intake_submitted",
      "user": "Maria García",
      "role": "service_writer"
    }
  ]
}
```

**Status After Stage 1:** `intake_complete` ✅

---

### STAGE 2: MECHANIC INSPECTION (Mechanic Tablets - MECH-01 or MECH-02)

**Users:** 
- Juan Rodriguez (MECH-001) - Tablet MECH-01
- Carlos Mendoza (MECH-002) - Tablet MECH-02

**Location:** Service bay / Lift area

**Trigger:** Work order routed to mechanic (`routing.to_mechanic: true`)

**Process:**

1. **QR Code Scanned** → `POST /api/auth/qr`
   - Device ID: `tablet-mech-01` or `tablet-mech-02`
   - Authenticated as "Mechanic"
   - Can only access mechanic forms

2. **Work Order Retrieved** → `GET /api/work-orders/:woNumber`
   - Loads previous intake data
   - Reviews customer observations
   - Sees vehicle photos and QC checklist
   - Reads routing notes

3. **Detailed Mechanical Inspection**
   - Engine diagnostic results
   - Transmission condition
   - Brake system check
   - Suspension alignment
   - Fluid levels (oil, coolant, brake fluid)
   - Belt/hose condition
   - Battery health
   - Electrical systems

4. **UPSELL DETECTION** 🚨 (Real-time Notification System)
   - Mechanic finds additional issues
   - System checks against original QC checklist
   - **IF** mechanic found something not in intake
   - **THEN** blocking notification sent to Service Writer tablet
   - Service Writer must acknowledge before work proceeds

5. **Photos of Issues** 📸
   - Close-ups of problems found
   - System shows date/time stamps
   - Linked to specific findings

6. **Work Authorization Request**
   - Estimated cost
   - Parts needed
   - Labor hours required

7. **UPDATE WORK ORDER** → `POST /api/work-orders/update`

**Output Files Updated:**
```
database/customers/
└── [Customer Name]/
    └── WO-2026-XXXXX/
        ├── work_order.json          ← UPDATED with mechanic findings
        ├── photos/
        │   ├── photo_001-012.png    ← Original intake photos
        │   ├── photo_013.png        ← Issue: transmission oil brown
        │   ├── photo_014.png        ← Issue: brake pads worn
        │   └── photo_015.png        ← Issue: coolant low
        └── audit_trail.json         ← NEW ENTRY: inspection_submitted
```

**Data Added to work_order.json:**
```json
{
  "status": "inspection_complete",
  "mechanic_findings": {
    "engine": "Clean, running smoothly",
    "transmission": "Oil appears dark, may need service",
    "brakes": "Front pads below safe limit - NEEDS REPLACEMENT",
    "coolant": "Level low, needs top-up",
    "battery": "Age ~4 years, acceptable condition"
  },
  "upsells": [
    {
      "issue": "brake_pads_worn",
      "severity": "critical",
      "recommended_action": "Replace front brake pads",
      "estimated_cost": "$250-350",
      "photo_reference": "photo_014.png",
      "timestamp": "2026-02-12T19:15:00Z"
    },
    {
      "issue": "transmission_oil_needs_service",
      "severity": "medium",
      "photo_reference": "photo_013.png"
    }
  ],
  "authorization_requested": {
    "additional_labor_hours": 1.5,
    "additional_parts": ["Brake Pads Front", "Coolant Concentrate"],
    "estimated_additional_cost": "$425",
    "requested_at": "2026-02-12T19:20:00Z"
  },
  "auditTrail": [
    {...intake entry...},
    {
      "timestamp": "2026-02-12T19:20:00.072Z",
      "action": "inspection_submitted",
      "user": "Juan Rodriguez",
      "role": "mechanic",
      "changes": "Added 3 upsell items, requested authorization"
    }
  ]
}
```

**BLOCKING NOTIFICATION** 🚨 (Sent to Service Writer Tablet):
```
⚠️ UPSELL ALERT - WO-2026-85705
Customer: John Smith

Mechanic (Juan Rodriguez) found:
❌ Brake pads worn (critical) - $250-350
⚠️  Transmission oil needs service - $150

Photos attached. 
[ACCEPT] [REJECT] [MODIFY SCOPE]

This work order is BLOCKED until you respond.
```

**Status After Stage 2:** `inspection_complete` (waiting for SW approval)

---

### STAGE 2B: SERVICE WRITER REVIEWS UPSELLS ⚠️

**User:** Maria García (SW-001) - Service Writer  
**Back at:** Front desk

**Process:**

1. Receives blocking notification on tablet
2. Reviews mechanic's findings and photos
3. Contacts customer with updated estimate
4. Customer approves or denies additional work

**Decision Options:**

**Option A: APPROVE** ✅
```
Status: authorization_approved
Mechanic proceeds with additional work
```

**Option B: DENY** ❌
```
Status: authorization_denied
Mechanic performs only original scope
```

**Option C: MODIFY** 🔄
```
Status: authorization_modified
Mechanic requests clarification
Service Writer provides revised scope
```

**Update to work_order.json:**
```json
{
  "authorization_status": "approved",
  "authorization_approved_by": "Maria García",
  "authorization_approved_at": "2026-02-12T19:30:00Z",
  "scope_changes": [
    {
      "action": "approved",
      "item": "brake_pads_replacement",
      "approved_cost": "$300"
    },
    {
      "action": "denied",
      "item": "transmission_service",
      "reason": "Customer budget constraint"
    }
  ],
  "auditTrail": [
    {...previous entries...},
    {
      "timestamp": "2026-02-12T19:30:00.072Z",
      "action": "authorization_reviewed",
      "user": "Maria García",
      "role": "service_writer",
      "decision": "approved_brake_pads_only"
    }
  ]
}
```

**Status After Stage 2B:** `authorized_for_work` ✅

---

### STAGE 3: MECHANIC PERFORMS WORK

**User:** Juan Rodriguez (MECH-001)  
**Location:** Service bay

**Process:**

1. Receives approval notification
2. Performs approved work
3. Documents completion with photos
4. Tests vehicle after repairs
5. Takes before/after photos

**Updates to work_order.json:**
```json
{
  "work_performed": [
    {
      "task": "Replace front brake pads",
      "started_at": "2026-02-12T19:45:00Z",
      "completed_at": "2026-02-12T20:15:00Z",
      "labor_hours": 0.5,
      "parts_used": ["Brake Pad Set - Front (OEM Toyota)"],
      "photos": ["photo_016.png", "photo_017.png"],
      "notes": "All measurements within spec, road tested",
      "technician": "Juan Rodriguez"
    }
  ],
  "status": "work_complete",
  "completion_timestamp": "2026-02-12T20:15:00Z",
  "auditTrail": [
    {...previous entries...},
    {
      "timestamp": "2026-02-12T20:15:00.072Z",
      "action": "work_completed",
      "user": "Juan Rodriguez",
      "role": "mechanic"
    }
  ]
}
```

**Status After Stage 3:** `work_complete` ✅

---

### STAGE 4: BODY SHOP (OPTIONAL - If routing.to_body_shop: true)

**User:** Diego Torres (BODY-001) - Tablet BODY-01  
**Location:** Body shop area

**Trigger:** Work order routed to body shop

**Process:**

1. **QR Authentication** → Authenticated as Body Shop
2. **Review intake notes** → Any reported damage?
3. **Inspect vehicle** → Check for dings, scratches, paint issues
4. **Estimate damage** → Get customer approval for body work
5. **Document with photos** → Before and after
6. **Perform work** → Paint, dent removal, alignment
7. **Quality check** → Verify finish

**Output Files:**
```
database/customers/
└── [Customer Name]/
    └── WO-2026-XXXXX/
        ├── work_order.json          ← UPDATED with body work
        └── photos/
            ├── photo_001-017.png    ← Previous photos
            ├── photo_018.png        ← Body damage discovered
            ├── photo_019.png        ← During repair
            └── photo_020.png        ← After completion
```

**Status After Stage 4:** `body_work_complete` ✅

---

### STAGE 5: PARTS & SUPPLIES (OPTIONAL - If routing.to_parts: true)

**User:** Angela Ruiz (PARTS-001) - Tablet PARTS-01  
**Location:** Parts counter/Inventory

**Process:**

1. **QR Authentication** → Authenticated as Parts & Supplies
2. **Check inventory** → Parts needed by mechanics
3. **Order parts** → Source from suppliers if needed
4. **Verify delivery** → Track received parts
5. **Update cost tracking** → Log parts costs

**Data Updated:**
```json
{
  "parts_ordered": [
    {
      "part_name": "Brake Pad Set - Front (OEM Toyota)",
      "part_number": "04465-02060",
      "quantity": 1,
      "cost": "$125",
      "ordered_by": "Juan Rodriguez (MECH-001)",
      "ordered_at": "2026-02-12T19:15:00Z",
      "received_at": "2026-02-12T19:30:00Z",
      "supplier": "Toyota Parts Direct",
      "in_stock": true
    }
  ],
  "total_parts_cost": "$125"
}
```

**Status After Stage 5:** `parts_provisioned` ✅

---

### STAGE 6: QUALITY CONTROL & CUSTOMER PICKUP

**User:** Maria García (SW-001) - Service Writer  
**Location:** Front desk / Service bay

**Final Process:**

1. **Quality Inspection** → Final check of all work
2. **Customer Notification** → Vehicle ready for pickup
3. **Final Cost Summary** → Present complete invoice
4. **Customer Inspection** → Customer reviews vehicle
5. **test drive** → Customer test drives if desired
6. **Sign-off** → Customer signs completion form
7. **Generate Invoice** → Print or email receipt
8. **Archive Work Order** → Mark as complete

**Final work_order.json:**
```json
{
  "status": "complete",
  "completion_date": "2026-02-12T21:30:00Z",
  "final_summary": {
    "total_labor_hours": 1.5,
    "total_labor_cost": "$225",
    "total_parts_cost": "$125",
    "total_cost": "$350",
    "quality_check_passed": true,
    "customer_satisfied": true
  },
  "auditTrail": [
    {...all previous entries...},
    {
      "timestamp": "2026-02-12T21:30:00.072Z",
      "action": "work_order_closed",
      "user": "Maria García",
      "role": "service_writer",
      "notes": "Customer satisfied, payment received"
    }
  ]
}
```

**Status Final:** `complete` ✅

---

## 📊 Data Structure by Department

### Service Writer (SW-001)
```
intake_form
├── customer_name
├── vehicle_info (year, make, model, vin, mileage)
├── observations (professional + customer notes)
├── qc_checklist (engine, body, suspension, tires, trunk, front)
├── photos (up to 20)
├── signature (digital)
└── routing (mechanic?, body_shop?, parts?)

CREATES: work_order.json, photos/

RECEIVES: blocking notifications from mechanic if upsells found
DECISION: approve/deny/modify additional work
```

### Mechanic (MECH-001, MECH-002)
```
inspection_form
├── engine diagnostic
├── transmission condition
├── brake system
├── suspension
├── fluid levels
├── belt/hose condition
├── battery health
├── electrical systems
├── issues_found (if any)
├── upsell_detection (comparison with intake)
└── photos (issues, damage)

CREATES: upsells array, photos/additional_issues/
UPDATES: work_order.json with findings
SIGNALS: blocking notification to Service Writer (if issues found)
WAITS: for Service Writer approval/denial
PERFORMS: all approved work
```

### Body Shop (BODY-001)
```
body_assessment_form
├── damage_found (dings, scratches, paint issues)
├── estimated_repair_cost
├── photos (damage documentation)
├── work_performed (paint, dent removal, etc.)
├── before_after_photos
└── quality_check

UPDATES: work_order.json with body work details
CREATES: photos/body_work/
```

### Parts & Supplies (PARTS-001)
```
parts_tracking
├── parts_ordered (list)
├── part_numbers
├── quantities
├── costs
├── supplier_info
├── delivery_status
└── inventory_updates

UPDATES: work_order.json with parts_ordered array
TRACKS: total_parts_cost
```

---

## 📁 File Organization

```
database/
├── customers/
│   ├── John_Smith/                           ← Customer Name (folder)
│   │   ├── WO-2026-85705/                   ← Work Order Number (folder)
│   │   │   ├── work_order.json              ← ALL data (master file)
│   │   │   ├── audit_trail.json             ← History of all changes
│   │   │   └── photos/
│   │   │       ├── photo_001.png            ← Intake photos
│   │   │       ├── photo_002.png
│   │   │       ├── photo_013.png            ← Mechanic issue photos
│   │   │       └── photo_020.png            ← Body shop completion
│   │   │
│   │   └── WO-2026-85706/                   ← Previous work order
│   │       ├── work_order.json
│   │       └── photos/
│   │
│   ├── Torres,_Marco/
│   │   └── WO-2026-93166/
│   │
│   └── [More Customers...]
│
├── templates/
│   ├── service-writer-intake.json           ← Service Writer form
│   ├── mechanic-inspection.json             ← Mechanic form
│   ├── body-shop-assessment.json            ← Body shop form
│   └── parts-inventory.json                 ← Parts form
│
├── qr_codes/
│   ├── test_qr_codes.json                   ← 6 test users
│   └── search_index.json                    ← Quick lookup
│
├── logs/
│   ├── service-writer-audit-2026-02-12.json ← Daily logs
│   ├── auth-log-2026-02-12.json             ← Auth events
│   └── api-log-2026-02-12.json              ← API calls
│
└── inventory/
    └── parts-catalog.json                   ← Parts database
```

---

## 🔌 API Endpoints Reference

### Authentication
```
POST /api/auth/qr
  Input: { qrCode: "SW-001", deviceId: "tablet-sw-01" }
  Output: { token: "JWT...", user: {...} }
  Used by: All tablets on startup
```

### Forms
```
GET /api/forms/service-writer-intake
  Output: Complete form template
  Used by: Service Writer tablet

GET /api/forms/mechanic-inspection
  Output: Mechanic form template
  Used by: Mechanic tablet

GET /api/forms/body-shop-assessment
  Output: Body shop form template
  Used by: Body shop tablet

GET /api/forms/list/all
  Output: List of all available forms
```

### Work Orders
```
POST /api/work-orders/create
  Input: { customerName, vehicleInfo, qcChecklist, photos, routing }
  Output: { woNumber: "WO-2026-XXXXX" }
  Used by: Service Writer (creates new work order)

GET /api/work-orders/:woNumber
  Output: Complete work order data
  Used by: Any department viewing existing work order

POST /api/work-orders/update
  Input: { woNumber, updates: {...} }
  Output: { success: true }
  Used by: Mechanic (adds findings), Body shop, Parts

POST /api/work-orders/status/:woNumber
  Input: { status: "intake_complete", "inspection_complete", etc. }
  Used by: Departments updating status
```

### Notifications (Future Implementation)
```
POST /api/notifications/send
  Input: { woNumber, type: "upsell_alert", recipient: "service_writer" }
  Output: { notificationId: "..." }
  Used by: Mechanic to alert Service Writer of issues

GET /api/notifications/pending
  Output: [ { woNumber, type, timestamp } ]
  Used by: Service Writer to see pending decisions

POST /api/notifications/acknowledge
  Input: { notificationId, decision: "approve", "deny", "modify" }
  Used by: Service Writer to respond to alerts
```

---

## 📋 Example Work Order

### Complete Work Order Lifecycle Example

**PHASE 1: INTAKE (SW-001)**
```json
{
  "woNumber": "WO-2026-85705",
  "customerId": "CUST-8B82A114",
  "customerName": "John Smith",
  "createdBy": "SW-001",
  "createdAt": "2026-02-12T18:45:00Z",
  "status": "intake_complete",
  
  "sections": {
    "vehicle_info": {
      "year": "2020", "make": "Toyota", "model": "Camry",
      "vin": "4T1B11HK5LU123456", "mileage": "45000 miles"
    },
    "observations": {
      "professional_notes": "Vehicle appears well-maintained...",
      "customer_concerns": "Strange noise when accelerating"
    },
    "qc_checklist": {
      "engine": true, "body_exterior": true, "brakes": false,
      "tires": true, "trunk": true, "front": true
    },
    "routing": {
      "to_mechanic": true,
      "to_body_shop": false,
      "to_parts": true
    }
  },
  
  "photos_count": 12,
  "signature_captured": true
}
```

**PHASE 2: MECHANIC INSPECTION (MECH-001)**
```json
{
  "...previous data...",
  "status": "inspection_complete",
  "inspected_by": "MECH-001",
  "inspected_at": "2026-02-12T19:15:00Z",
  
  "mechanic_findings": {
    "engine": "Clean, all systems normal",
    "transmission": "Oil appears dark - needs service",
    "brakes": "Front pads below safe limit",
    "battery": "Age 4 years, acceptable"
  },
  
  "upsells": [
    {
      "id": "upsell_001",
      "issue": "brake_pads_worn",
      "severity": "critical",
      "recommended_action": "Replace front pads",
      "estimated_cost": "$300",
      "photo": "photo_014.png"
    }
  ],
  
  "authorization_requested": {
    "at": "2026-02-12T19:20:00Z",
    "additional_hours": 1.5,
    "additional_cost": "$425"
  },
  
  "authorization_status": "pending"
}
```

**PHASE 3: SERVICE WRITER REVIEW (SW-001)**
```json
{
  "...previous data...",
  "authorization_status": "approved",
  "authorized_by": "SW-001",
  "authorized_at": "2026-02-12T19:30:00Z",
  
  "scope_changes": [
    {
      "item": "brake_pads_replacement",
      "decision": "approved",
      "approved_cost": "$300"
    },
    {
      "item": "transmission_service",
      "decision": "denied",
      "reason": "Cost constraint"
    }
  ]
}
```

**PHASE 4: WORK PERFORMED (MECH-001)**
```json
{
  "...previous data...",
  "status": "work_complete",
  "work_performed": [
    {
      "task": "Replace front brake pads",
      "started": "2026-02-12T19:45:00Z",
      "completed": "2026-02-12T20:15:00Z",
      "labor_hours": 0.5,
      "parts_used": ["Brake Pad Set Front (OEM)"],
      "photos": ["photo_016.png", "photo_017.png"],
      "notes": "Measurements within spec, road tested"
    }
  ],
  
  "total_work_hours": 0.5,
  "total_work_cost": "$225"
}
```

**PHASE 5: COMPLETION (SW-001)**
```json
{
  "...all previous data...",
  "status": "complete",
  "completed_at": "2026-02-12T21:30:00Z",
  "quality_check_passed": true,
  "customer_signed_off": true,
  
  "final_summary": {
    "total_labor": "$225",
    "total_parts": "$300",
    "total": "$525"
  }
}
```

---

## 🚦 Status Tracking

### Work Order Status Flow

```
START
  ↓
intake_submitted (SW-001 submitted form)
  ↓
inspection_started (Mechanic begins inspection)
  ↓
upsells_found? ──YES──→ authorization_requested ──→ pending_sw_review
                         ↓
                    (SW-001 decides)
                    ├──APPROVE──→ authorized_for_work
                    ├───DENY────→ scope_denied
                    └──MODIFY───→ scope_modified
  │
  └──NO──→ auth_approved (no additional work)
            ↓
inspection_complete
  ↓
body_shop_needed? ──YES──→ body_work_in_progress
                           ↓
                      body_work_complete
  │
  └──NO──→ skip body shop
            ↓
            ↓
parts_needed? ──YES──→ parts_ordered ──→ parts_received
              │                            ↓
              └───NO────────────────────────┘
                                  ↓
                        work_complete
                                  ↓
                        quality_check
                                  ↓
                        ready_for_pickup
                                  ↓
                        COMPLETE ✅
```

### Status Codes Used

| Status | Meaning | Department |
|--------|---------|------------|
| `intake_complete` | Initial form submitted | Service Writer |
| `inspection_in_progress` | Mechanic reviewing | Mechanic |
| `inspection_complete` | Mechanic done checking | Mechanic |
| `upsells_found` | Additional issues discovered | System |
| `authorization_requested` | Waiting for approval | Service Writer |
| `authorized_for_work` | Approved to proceed | Service Writer |
| `scope_denied` | No approval for extras | Service Writer |
| `scope_modified` | Partial approval | Service Writer |
| `work_in_progress` | Mechanic performing work | Mechanic |
| `work_complete` | Mechanic finished | Mechanic |
| `body_work_in_progress` | Body shop working | Body Shop |
| `body_work_complete` | Body shop done | Body Shop |
| `parts_ordered` | Parts requested | Parts |
| `parts_received` | Parts in stock | Parts |
| `quality_check_pending` | Final inspection | Service Writer |
| `ready_for_pickup` | Customer can pick up | Service Writer |
| `complete` | Work order closed | System |

---

## 📊 Summary

**One Complete Work Order = Timeline of Decisions & Actions**

1. **Intake** → Customer details + vehicle inspection + photos + signature
2. **Detection** → Mechanic finds additional issues
3. **Approval** → Service Writer reviews + decides + communicates
4. **Execution** → Mechanic performs approved work
5. **Quality** → Final check + customer pickup
6. **Archive** → Complete record with full audit trail

**All this data lives in:**
```
database/customers/[Customer Name]/[Work Order Number]/work_order.json
```

**With supporting:**
- Photos in `photos/` subfolder
- Audit trail in `audit_trail.json`
- Search index in `database/search_index.json`

---

## 🎯 Next Steps

1. ✅ Backend structure: **COMPLETE**
2. ✅ Data saving: **WORKING**
3. ✅ Photo upload: **FIXED**
4. ⏳ Mechanic form (for Stage 2)
5. ⏳ Upsell notification system
6. ⏳ Flutter tablet UI
7. ⏳ Real-time blocking alerts

This format ties together your entire workflow:
- Chronological order (Intake → Mechanic → Body → Parts → Completion)
- Department responsibilities at each stage
- Data saved at each checkpoint
- Status tracking throughout
