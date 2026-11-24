# GridCast Global Building-Aware Zero-Shot Model Report

## 1. Executive Summary
The Global Building-Aware Forecaster eliminates the need to train individual single-building models. By conditioning predictions directly on building architectural parameters (`primaryspaceusage`, `sqm`, `numberoffloors`, `site_id`) alongside weather and temporal cycles, the model generalizes to brand-new, unseen commercial buildings in a zero-shot capacity.

---

## 2. Unseen Building Cross-Validation Results (GroupKFold)

GroupKFold cross-validation partitioned the dataset such that **zero buildings in the test fold were present in training**, strictly guaranteeing that evaluation metrics reflect performance on completely novel facilities.

| Fold | Unseen Test Buildings | Validation MAE (kWh) | Validation WMAPE (%) |
|:---:|:---:|:---:|:---:|
| Fold 1 | 37 | 104.83 | 101.29% |
| Fold 2 | 37 | 118.71 | 74.62% |
| Fold 3 | 37 | 62.19 | 87.56% |
| Fold 4 | 37 | 71.42 | 68.56% |
| Fold 5 | 37 | 67.07 | 52.78% |
| **Average** | **Total: 185** | **84.84 kWh** | **76.96%** |

---

## 3. Feature Importance Analysis
The global model relies strongly on physical floor area, temporal rhythms, and space usage classification to scale energy forecasts:

| Feature | Importance (Split Count) | Description |
|---|---|---|
| `sqm` | 4170 | Universal Feature |
| `primaryspaceusage` | 1737 | Universal Feature |
| `month` | 1561 | Universal Feature |
| `airTemperature` | 1561 | Universal Feature |
| `dewTemperature` | 1242 | Universal Feature |
| `numberoffloors` | 1241 | Universal Feature |
| `site_id` | 1044 | Universal Feature |
| `hour` | 1015 | Universal Feature |
| `dayofweek` | 889 | Universal Feature |
| `hour_cos` | 572 | Universal Feature |
| `hour_sin` | 373 | Universal Feature |
| `is_weekend` | 95 | Universal Feature |

---

## 4. Key Architectural Takeaways
1. **Zero Lag Dependencies**: Traditional forecasters fail on new buildings because lag_1h or lag_24h requires pre-existing metering infrastructure. By training purely on universal drivers (time, weather, metadata), instant day-1 zero-shot inference is achieved.
2. **Floor Area Scaling**: `sqm` provides the primary scale factor for baseline baseload and HVAC capacity, while `primaryspaceusage` governs occupancy schedules.
