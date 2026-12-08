# Installation, Local Development & Production Deployment Guide

## 1. Local Development Setup

### Prerequisites
- Node.js >= 20
- MongoDB (local community server or MongoDB Atlas free M0 cluster)

### Steps
1. Install dependencies from the repository root:
   ```bash
   npm install
   ```
2. Configure environment variables:
   - Copy `server/.env.example` to `server/.env` and update `MONGODB_URI`, `JWT_SECRET`, and `QR_ENCRYPTION_KEY`.
   - Copy `client/.env.example` to `client/.env`.
3. Seed the initial Admin account:
   ```bash
   npm run seed
   ```
4. Run both backend and frontend concurrently:
   ```bash
   npm run dev
   ```
   - Frontend: `http://localhost:5173`
   - Backend API: `http://localhost:5000`
   - Health check: `http://localhost:5000/api/health`

---

## 2. Production Deployment

### A. MongoDB Atlas Setup
1. Create a MongoDB Atlas cluster (M0 or higher).
2. Create a database user with read/write privileges on your database (`smart_food_qr`).
3. Configure Network Access (add Render outbound IPs or `0.0.0.0/0` with strong credentials + TLS).
4. Copy your Atlas SRV connection string with the database name appended (`smart_food_qr`):
   `mongodb+srv://yogeshwera1996_db_user:<db_password>@clusterqr.b7x2dv5.mongodb.net/smart_food_qr?retryWrites=true&w=majority`
   *(Replace `<db_password>` only in your Render environment variables / local `.env` — never commit real passwords to Git.)*

### B. Render Web Service (Express Backend)
1. Push this repository to `https://github.com/yogeshwera96/Food-QR-Application.git`.
2. In Render, create a **Blueprint** using `render.yaml` or create a new **Web Service** pointing to your repo root:
   - **Build Command**: `npm install --workspace=shared --workspace=server`
   - **Start Command**: `npm run start --workspace=server`
   - **Health Check Path**: `/api/health`
3. Set environment variables in Render Dashboard:
   - `NODE_ENV=production`
   - `MONGODB_URI=<your Atlas SRV URI>`
   - `JWT_SECRET=<64-char random hex>`
   - `QR_ENCRYPTION_KEY=<64-char random hex>`
   - `CLIENT_URL=https://your-vercel-app.vercel.app`
   - `PUBLIC_PASS_BASE_URL=https://your-vercel-app.vercel.app/pass`
   - `SEED_ADMIN_EMAIL`, `SEED_ADMIN_PASSWORD` (for initial bootstrap if no admin exists)
   - `BREVO_API_KEY` (recommended HTTPS transactional email via Brevo) or `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASS`, and `SMTP_FROM` (must be a verified sender in Brevo/SMTP)
   - `SMS_PROVIDER=twilio` (or `webhook` / `mock`) and provider keys.
4. Verify `https://<your-render-service>.onrender.com/api/health` returns `{ "status": "ok", "database": "connected" }`.

### C. Vercel (React Frontend)
1. Import the GitHub repository in Vercel.
2. Either deploy from repo root (using root `vercel.json`) or set **Root Directory** to `client` (using `client/vercel.json` for SPA rewrites).
3. Add environment variable in Vercel:
   - `VITE_API_BASE_URL=https://<your-render-service>.onrender.com/api/v1`
4. Deploy and update `CLIENT_URL` on Render if your Vercel URL changed.

---

## 3. Production Verification & Testing Scenarios

1. **Admin Login & Event Setup**: Log in at `/login`, create an event with capacity `100` and valid Lunch/Dinner windows.
2. **Attendee Registration & Bulk CSV Import**: Add a single attendee and test CSV bulk upload containing valid, duplicate, and invalid rows. Confirm capacity prevents over-registration.
3. **Notification & Mobile Pass**: Check `/admin/notifications` for sent Email/SMS records; open `/pass/:passToken` to verify QR renders on mobile without PII.
4. **Staff Scanner Flow**: Create a staff account assigned to the event, log in at `/login`, scan the attendee QR for **Lunch** (`SUCCESS`), scan again for **Lunch** (`FOOD ALREADY COLLECTED` with timestamp & staff name), then scan for **Dinner** (`SUCCESS`).
5. **QR Revocation**: In `/admin/qr-codes`, click **Revoke & Regenerate**; verify the old QR and old `/pass/...` URL are immediately rejected.
6. **Concurrent Scan Safety**: Execute `npm test` to verify 10 simultaneous scan requests produce exactly 1 success and 9 `409 Conflict` duplicate rejections.
7. **Reports & Exports**: Export CSV, Excel (`.xlsx`), and PDF reports from `/admin/reports`.
