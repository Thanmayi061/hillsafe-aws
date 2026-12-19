# HillSafe — Global GPS & Ghat Road Risk Monitor

HillSafe combines meteorological fog indicators (temperature–dew-point spread and humidity from Open-Meteo) with **confidence-weighted, time-decayed crowdsourced driver reports** on AWS. It works both for **preloaded winter ghat corridors** (e.g., S.Kota → Ananthagiri → Araku Ghat, Paderu → Lambasingi, Narsipatnam → Lambasingi) and **anywhere globally via GPS** (`cell_id` coordinate bucketing).

## Project Structure

```text
hillsafe-aws/
├── backend/
│   ├── security_utils.py          # Coordinate validation, cell_id bucketing, CORS, safe JSON parsing
│   ├── seed_routes.py             # One-time DynamoDB seed script for HillSafe_Routes
│   ├── submit_report.py           # POST /report (90m TTL, GPS cell_id + legacy route_id support)
│   ├── confirm_report.py          # POST /report/confirm (atomic conditional update, +45m TTL cap 4h)
│   ├── get_local_status.py        # GET /local-status?lat=...&lng=... (3x3 grid query + Open-Meteo)
│   ├── get_route_status.py        # GET /route-status?route_id=... (preset corridor + GSI_RouteReports)
│   └── weather_sync.py            # EventBridge 30-min scheduled baseline weather refresh
├── infra/
│   ├── hillsafe-lambda-dynamodb-policy.json  # Least-privilege IAM policy
│   ├── deploy.sh                  # Automated AWS CLI deployment (DynamoDB, IAM, Lambda, HTTP API, EventBridge)
│   └── smoke_test.sh              # End-to-end curl & AWS CLI verification script
└── frontend/
    ├── package.json
    ├── index.html
    ├── vite.config.js
    ├── .env.example
    └── src/
        ├── main.jsx
        ├── index.css
        ├── useGpsLocation.js      # Browser Geolocation API hook
        ├── data/mockRoutes.js     # Offline/fallback corridor presets
        └── App.jsx                # Full mobile-first React + Tailwind dashboard
```

## Quick Start (Local Frontend)

```bash
cd frontend
npm install
npm run dev
```

Open `http://localhost:5173` (or `http://localhost:5173/?demo=1` to enable the **Fog Surge** demo simulator button).

## AWS Deployment (Backend)

1. Configure your AWS credentials (`aws configure`) with `ap-south-1` (Mumbai) or your preferred region.
2. Replace `ACCOUNT_ID` and `ALLOWED_ORIGIN` in `infra/deploy.sh` if needed, then run:
   ```bash
   chmod +x infra/deploy.sh infra/smoke_test.sh
   ./infra/deploy.sh
   ```
3. Copy the printed `VITE_API_BASE_URL` into `frontend/.env` and rebuild/deploy to AWS Amplify.
4. Run `python3 backend/seed_routes.py` once to populate `HillSafe_Routes`.
5. Run `./infra/smoke_test.sh <API_ID>` to verify `POST /report`, `POST /report/confirm`, `GET /local-status`, validation (`400`), missing confirm (`404`), and CORS preflight.

## Key Security & Engineering Features

- **Dynamic GPS Clustering (`cell_id`):** Rounds coordinates to ~110m for privacy and buckets into ~5.5 km grid cells so DynamoDB stays a fast single-partition `Query`.
- **Automatic Expiration (`expires_at` TTL):** Reports auto-expire after 90 minutes. Confirmations extend TTL by +45 minutes (capped at 4 hours from now). Reads always filter `expires_at > now`.
- **Hardened API & Validation:** Strict hazard allowlists, numeric range guards, payload size cap (4 KB), atomic conditional updates (`attribute_exists`), restricted CORS, and HTTP API stage throttling (`RateLimit: 20/s`, `BurstLimit: 40`).
- **Demo Mode Gating:** The 1-click **Fog Surge** simulator only appears when `?demo=1` is appended to the URL.
