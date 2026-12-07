# Smart QR-Based Food Distribution Management System

A production-ready MERN monorepo application for managing conference and large-scale event meal distribution (Lunch & Dinner) with cryptographic QR codes, atomic double-redemption prevention, role-based portals, background Email/SMS notifications, and Excel/CSV/PDF analytics.

## Tech Stack
- **Frontend**: React 18, Vite, Material UI (MUI), React Router, Axios, Recharts, `html5-qrcode`
- **Backend**: Node.js, Express.js (MVC + Service Layer), Mongoose, JWT, `bcrypt`, `qrcode`, Nodemailer, configurable SMS (`mock` / `twilio` / `webhook`), `exceljs`, `pdfkit`, `pino`, `helmet`, `express-rate-limit`, `zod`
- **Database**: MongoDB / MongoDB Atlas
- **Testing**: Vitest, Supertest, `mongodb-memory-server`, React Testing Library

## Quick Start

```bash
npm install
cp server/.env.example server/.env
cp client/.env.example client/.env
npm run seed
npm run dev
```

Run automated test suites:
```bash
npm test
```

Build frontend for production:
```bash
npm run build
```

## Documentation
- [Architecture & Security Strategy](./docs/ARCHITECTURE.md)
- [REST API Documentation](./docs/API.md)
- [Installation & Deployment Guide](./docs/DEPLOYMENT.md)
