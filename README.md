# GridCast

**GridCast** is a predictive energy optimization platform for commercial buildings. It forecasts a building's next-day hourly electricity/energy load and identifies the most cost-effective hours to run shiftable loads (such as chiller cooling plants and thermal storage systems), saving building operators money on Time-of-Use (TOU) tariffs without reducing overall energy comfort.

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
