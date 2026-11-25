# GridCast API Backend

FastAPI backend serving machine learning day-ahead chilled-water load forecasts and mixed-integer linear programming (MIP) Time-of-Use (ToU) chiller load shifting optimizations for commercial buildings.

---

## 1. Quick Start

### Installation
From the repository root (`gridcast/`):
```bash
pip install -r requirements.txt
```

### Run Server
Launch the development server on `localhost:8000`:
```bash
uvicorn api.main:app --reload --port 8000
```

Interactive OpenAPI documentation (Swagger UI) is available at:
- **Interactive Docs:** [http://localhost:8000/docs](http://localhost:8000/docs)
- **ReDoc:** [http://localhost:8000/redoc](http://localhost:8000/redoc)

---

## 2. API Endpoints & `curl` Examples

### 1. System Health Check
Verifies model and tariff tables are cached in memory.
```bash
curl http://localhost:8000/health
```
**Expected Response:**
```json
{
  "status": "ok",
  "model_loaded": true,
  "features_count": 17,
  "tariff_rows": 24
}
```

### 2. Time-of-Use Tariff Schedule
Retrieves the 24-hour tariff rates and period definitions.
```bash
curl http://localhost:8000/api/tariff
```
**Expected Response:**
```json
{
  "hours": [0, 1, 2, ..., 23],
  "rates": [5.5, 5.5, 5.5, ..., 5.5],
  "periods": ["offpeak", ..., "offpeak"],
  "period_summary": {
    "offpeak": { "hours": [0, 1, 2, 3, 4, 5, 22, 23], "rate": 5.5 },
    "normal": { "hours": [10, 11, 12, 13, 14, 15, 16, 17], "rate": 7.0 },
    "peak": { "hours": [6, 7, 8, 9, 18, 19, 20, 21], "rate": 9.0 }
  }
}
```

### 3. Day-Ahead Load Forecast
Generates 24-hour hourly load predictions for a specified date (YYYY-MM-DD).
```bash
curl http://localhost:8000/api/forecast/2017-08-01
```
**Expected Response:**
```json
{
  "date": "2017-08-01",
  "hours": [0, 1, 2, ..., 23],
  "predicted_kwh": [1.89, 1.89, 2.12, ..., 780.2],
  "summary": {
    "min": 1.89,
    "max": 791.86,
    "mean": 436.93,
    "total": 10486.35
  }
}
```

### 4. Chiller Load Shifting Optimizer
Runs Google OR-Tools CBC Mixed-Integer Programming solver to find the optimal contiguous window.
```bash
curl -X POST http://localhost:8000/api/optimize \
  -H "Content-Type: application/json" \
  -d '{"date":"2017-08-01","shiftable_total_kwh":200,"shiftable_max_kwh_per_hour":50,"window_start_hour":8,"window_end_hour":21,"peak_cap_kwh":950}'
```
**Expected Response:**
```json
{
  "status": "OPTIMAL",
  "optimized_hours": [10, 11, 12, 13],
  "optimized_kwh_per_hour": {
    "10": 50.0,
    "11": 50.0,
    "12": 50.0,
    "13": 50.0
  },
  "optimized_cost_inr": 1400.0,
  "baseline_hours": [18, 19, 20, 21],
  "baseline_cost_inr": 1800.0,
  "savings_inr": 400.0,
  "savings_pct": 22.2,
  "peak_combined_load": 838.41
}
```

### 5. Portfolio Benchmark Summary
Retrieves building headline metrics and annualized economic impact estimates.
```bash
curl http://localhost:8000/api/portfolio
```
**Expected Response:**
```json
{
  "building": "Hog_office_Bryan",
  "model_wmape_test": 8.09,
  "sample_date": "2017-08-01",
  "sample_forecast_total_kwh": 10486.35,
  "sample_savings_inr": 400.0,
  "sample_savings_pct": 22.2,
  "annualized_savings_estimate_inr": 146000.0
}
```

---

## 3. Running Unit Tests

Run test suite using `pytest`:
```bash
pytest api/test_api.py -v -s
```
All 5 automated tests verify endpoints, schema contracts, LightGBM model predictions, OR-Tools optimization results, and error handling.
