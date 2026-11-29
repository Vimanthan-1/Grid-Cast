# GridCast

**GridCast** is a predictive energy optimization and multi-asset demand flexibility platform for commercial buildings. It forecasts a building's next-day hourly electricity/energy load and co-optimizes shiftable loads (such as chiller cooling plants and EV fleet charging stations) under Time-of-Use (ToU) tariffs and joint peak power caps using Google OR-Tools CBC Mixed-Integer Linear Programming (MILP).

---

## Architecture & Tech Stack

- **Forecasting Engine:** LightGBM Gradient Boosted Regressors trained on BDG2 telemetry, featuring lag features, rolling windows, and temperature sensitivity.
- **Optimization Engine:** Google OR-Tools CBC Mixed-Integer Linear Programming (MILP) solver executing joint co-optimization across multi-asset flexibility loads under non-linear Indian ToU tariff structures and facility transformer demand limits.
- **Backend API:** FastAPI (Python 3.11+) with automated SQLite database migration and Open-Meteo live day-ahead weather ingestion.
- **Frontend Dashboard:** React 19 Single Page App styled with Tailwind CSS, Recharts visual analytics, interactive hour duration selectors, and real-time scenario simulation.

---

## Deployment Quickstart

### 1. Unified Single-Container Deployment (Docker / Cloud Run / Railway)

The repository includes a production multi-stage `Dockerfile` that builds the React frontend with Node 20 and bundles it directly with the FastAPI backend:

```bash
# Build and run with Docker Compose
docker compose up --build
```

The unified app will be live at `http://localhost:8000` serving both the React SPA and the FastAPI endpoints (`/api/*`, `/health`).

### 2. 1-Click Render.com Deployment

A `render.yaml` Blueprint is included in the root directory:
1. Push your repository to GitHub.
2. Log into [Render.com](https://render.com) and click **New > Blueprint**.
3. Select your `Grid-Cast` repository. Render will automatically build the Docker container and deploy the web service with zero manual configuration.

### 3. Split Deployment (Vercel Frontend + Render/Cloud Run Backend)

- **Backend:** Deploy the root directory to Render or Railway with start command:
  ```bash
  uvicorn api.main:app --host 0.0.0.0 --port $PORT
  ```
- **Frontend:** Deploy the `frontend/` directory to Vercel or Netlify. Set the environment variable:
  ```
  VITE_API_URL=https://your-backend-service.onrender.com
  ```

---

## Local Development Quickstart

### Backend:
```bash
pip install -r requirements.txt
uvicorn api.main:app --reload --port 8000
```

### Frontend:
```bash
cd frontend
npm install
npm run dev
```

---

## Repository Structure

```
GridCast/
├── data/
│   ├── meters/raw/
│   │   └── chilledwater.csv                  # Raw BDG2 wide-format meter data (17,544 rows x 556 columns)
│   └── processed/
│       └── chilledwater_Hog_office_Bryan_clean.csv # Cleaned hourly series ready for Day 2 feature engineering
├── notebooks/
│   └── day1_exploration.ipynb                # Companion Jupyter notebook for interactive exploration
├── reports/
│   ├── figures/
│   │   ├── full_series.png                   # Two-year time series visualization (macro seasonality)
│   │   └── one_week.png                      # One-week zoom with programmatic diurnal rhythm calculation
│   └── day1_explained.md                     # Comprehensive step-by-step walkthrough of the pipeline
├── src/
│   └── day1_prepare.py                       # Modular Day 1 data preparation pipeline
└── README.md
```

---

## Day 1 Pipeline Quickstart

### Prerequisites
- Python 3.8+
- Dependencies: `pandas`, `numpy`, `matplotlib`

```bash
pip install pandas numpy matplotlib
```

### Running the Pipeline
To run the automated preparation pipeline:

```bash
python src/day1_prepare.py
```

To run with an optional building override:

```bash
python src/day1_prepare.py --building Hog_office_Bryan
```

---

## Day 1 Results Summary

The automated pipeline ingested 555 commercial buildings from the Building Data Genome Project 2 (BDG2), evaluated data coverage across 17,544 hours (2016–2017), and auto-selected **`Hog_office_Bryan`** as the premier candidate for load forecasting and shifting.

| Metric | Result |
|---|---|
| **Chosen Building** | `Hog_office_Bryan` (Commercial Office) |
| **Original Telemetry Records** | 17,544 hours |
| **Cleaned Records Retained** | 15,243 hours (86.88% retained) |
| **Peak Summer Daytime Mean (09:00–17:00)** | **441.14 kWh** |
| **Peak Summer Nighttime Mean (00:00–05:00)** | **4.35 kWh** |
| **Diurnal Peak Ratio** | **101.36x** |
| **Phase 1 Checkpoint** | **PASSED** (Clear diurnal rhythm and weekday/weekend patterns) |
| **Clean Processed Series** | `data/processed/chilledwater_Hog_office_Bryan_clean.csv` |

### Key Diagnostic Visualizations
- **Annual Seasonality (`reports/figures/full_series.png`):** Demonstrates strong macro summer cooling peaks (May–September) and low winter baselines.
- **Diurnal Load Curve (`reports/figures/one_week.png`):** Visualizes predictable daily bell-shaped cooling demand that peaks during work hours (12:00–16:00), collapses to near zero at night, and remains idle during weekends.

For a full explanation of every step, see [reports/day1_explained.md](reports/day1_explained.md).
