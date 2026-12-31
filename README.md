# ParcelMate – Smart Society Parcel Management System

**Your Parcels, Our Responsibility.**

ParcelMate is a full-stack, multi-tenant, bilingual (English & हिंदी) B2B SaaS platform for gated residential communities across India.

## Features Implemented
- **Startup Landing Page**: Hero with floating status cards, How It Works, Features, Benefits (Residents / Security / Management), dynamic Subscription Plans, FAQs, working Contact Form, EN/हिंदी switcher, Dark/Light theme.
- **Unified Multi-Role Login & Registration**: 5 distinct role portals (`Resident`, `Security`, `Delivery Partner`, `Society Admin`, `Super Admin`) with strict backend role verification, society isolation, Remember Me, Forgot Password OTP, optional 2FA OTP, and clearly separated Demo Quick-Fill accounts.
- **5 Distinct Role-Specific Workspaces**:
  - **Resident Dashboard**: Large visual parcel cards, delivery OTP & expiring QR self-pickup pass, Doorstep vs Self Pickup switcher, Vacation Mode, ratings, receipts, complaints, notification preferences.
  - **Security Gate Desk**: Step-by-step parcel registration, live camera photo capture + gallery upload, printable QR labels, live QR scanner, OTP/QR self-pickup verification, staff handover, unclaimed escalation monitor.
  - **Delivery Partner Workspace**: Mobile-first touch cards + bottom navigation, tower & floor route optimization, pickup confirmation, resident OTP verification, proof-of-delivery capture, failure reporting.
  - **Society Admin SaaS**: Comprehensive KPIs, searchable parcel & photo inspection center, resident registration approvals, tower/rack setup, staff provisioning, parcel eligibility & COD policy engine, interactive analytics charts, CSV export, GST PDF invoice generation.
  - **Super Admin Command Center**: Platform MRR/ARR & society health, pending society onboarding approvals, live plan pricing configuration, privacy-guarded logged support parcel access, encrypted SMTP & Meta WhatsApp Cloud API integration configuration, audit logs.
- **Database & Security**: SQLite WAL local database (`node:sqlite`) + full PostgreSQL/Supabase migration (`supabase/migrations/001_parcelmate_schema.sql`) with Row-Level Security policies, scrypt password/OTP hashing, HMAC session tokens, and authenticated private photo streaming.

## Running Locally

```bash
npm install
npm run dev
```

- Web UI (Vite): `http://localhost:5173`
- API Server: `http://localhost:4000`
- Production build & serve:
```bash
npm run build
npm start
```

## Demo Credentials (Password: `ParcelMate@2026`)
- **Resident**: `aarav.sharma@demo.parcelmate.in` (Prestige Lakeside Habitat)
- **Security**: `vikram.singh@demo.parcelmate.in`
- **Delivery Partner**: `rajesh.verma@demo.parcelmate.in`
- **Society Admin**: `meera.deshmukh@demo.parcelmate.in`
- **Super Admin**: `superadmin@demo.parcelmate.in`
