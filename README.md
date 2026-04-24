# iTravelle Leads Test App

A test application implementing the **Leads (Operations)** section of the iTravelle travel management system.

## Stack
- **Frontend**: React 18 + Vite + Tailwind CSS
- **Backend**: Django 4 + Django REST Framework
- **Database**: PostgreSQL

## Quick Start

### Prerequisites
- Python 3.10+
- Node.js 18+
- PostgreSQL running locally

### 1. Create the database
```sql
CREATE DATABASE itravelle_leads;
```

### 2. Configure environment
Edit `backend/.env` and fill in your API keys:
```
DATABASE_URL=postgresql://postgres:YOUR_PASSWORD@localhost:5432/itravelle_leads
GEMINI_API_KEY=      # aistudio.google.com — AI hotel suggestions + GDS parsing
SIA_API_KEY=         # developer.singaporeair.com — direct airline search
LUFTHANSA_CLIENT_ID= # developer.lufthansa.com — partner fare APIs
LUFTHANSA_CLIENT_SECRET=
```

### 3. Run setup
```bat
setup.bat
```
Or manually:
```bash
cd backend
pip install -r requirements.txt
python manage.py makemigrations leads
python manage.py migrate

cd ../frontend
npm install
```

### 4. Start the app
**Terminal 1 — Backend:**
```bash
cd backend
python manage.py runserver
```

**Terminal 2 — Frontend:**
```bash
cd frontend
npm run dev
```

Open **http://localhost:5173**

## Features

### Leads List
- Create, edit, delete leads
- Filter by status, search by name/client/destination

### Lead Detail
- **Services tab**: Add Flight or Accommodation services
  - **Flight** — 3 quote layers:
    - L1 AI Gemini flight suggestions
    - L2 Direct Airlines: official airline APIs where available (currently Singapore Airlines and Lufthansa)
    - L3 Manual: paste GDS text (AI parsed via Gemini) or enter manually
  - **Accommodation** — 3 quote layers:
    - L1 AI Gemini hotel suggestions
    - L2 TBO B2B API (requires partner credentials)
    - L3 Manual entry
  - **Pricing/Cost Sheet** per service with markup, tax, commission calculations
- **Itinerary tab**: Auto-arrange services by date into day-by-day plan
- **Quotations tab**: Snapshot line items into numbered quotations (Q-YYYY-NNNN), PDF download
- **Payments tab**: Stub (coming soon)
- **Travelers tab**: Stub (coming soon)
