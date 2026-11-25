"""
GridCast - Global Building-Aware Zero-Shot Load Forecasting Model
================================================================
Trains a universal LightGBM regressor on multi-building time-series data
using weather, temporal cycles, and building architectural metadata
(floor area, number of floors, space usage type, climate zone).

Zero-Shot Generalization:
- No lag features are used (unseen buildings have no meter history).
- Evaluated via GroupKFold on building_id to simulate inference on unseen buildings.
"""

import json
import os
import time
from typing import Dict, List, Tuple

import joblib
import lightgbm as lgb
import numpy as np
import pandas as pd
from sklearn.model_selection import GroupKFold


def prepare_global_dataset(
    electricity_path: str = "data/meters/raw/electricity.csv",
    metadata_path: str = "data/meters/raw/metadata.csv",
    weather_path: str = "data/meters/raw/weather.csv",
    max_buildings_per_category: int = 15,
) -> Tuple[pd.DataFrame, List[str], Dict[str, List[str]]]:
    """
    Load, merge, and clean the multi-building dataset for global model training.
    """
    print("=" * 75)
    print("STEP 1: Ingesting Metadata and Weather Stores")
    print("=" * 75)

    # 1. Load Metadata
    meta = pd.read_csv(metadata_path)
    meta["primaryspaceusage"] = meta["primaryspaceusage"].fillna("Other")
    
    # Impute missing floors based on floor area (typical floor size ~1500 sqm)
    imputed_floors = meta["numberoffloors"].fillna(
        np.clip(np.round(meta["sqm"] / 1500.0), 1.0, 40.0)
    ).fillna(2.0)
    meta["numberoffloors"] = imputed_floors

    meta_cols = ["building_id", "site_id", "primaryspaceusage", "sqm", "numberoffloors"]
    meta = meta[meta_cols].copy()
    print(f"Loaded {len(meta)} building profiles from {metadata_path}")

    # 2. Stratified selection of diverse buildings across all space usages
    header = pd.read_csv(electricity_path, nrows=0).columns.tolist()
    available_buildings = set(header) - {"timestamp"}

    selected_buildings = []
    for usage, grp in meta.groupby("primaryspaceusage"):
        candidates = [b for b in grp["building_id"] if b in available_buildings]
        if candidates:
            # Deterministic selection for reproducibility
            n = min(len(candidates), max_buildings_per_category)
            selected = sorted(candidates)[:n]
            selected_buildings.extend(selected)

    print(f"Selected {len(selected_buildings)} representative buildings across "
          f"{meta['primaryspaceusage'].nunique()} space usages.")

    # 3. Load Weather Data
    weather = pd.read_csv(weather_path)
    weather["timestamp"] = pd.to_datetime(weather["timestamp"])
    weather["airTemperature"] = weather.groupby("site_id")["airTemperature"].transform(
        lambda s: s.interpolate().bfill().ffill()
    )
    weather["dewTemperature"] = weather.groupby("site_id")["dewTemperature"].transform(
        lambda s: s.interpolate().bfill().ffill()
    )
    weather_cols = ["timestamp", "site_id", "airTemperature", "dewTemperature"]
    weather = weather[weather_cols].drop_duplicates(["timestamp", "site_id"])
    print(f"Loaded weather records for {weather['site_id'].nunique()} climate sites")

    # 4. Ingest selected building load streams
    print("\nReading electricity consumption streams...")
    t0 = time.time()
    df_wide = pd.read_csv(
        electricity_path,
        usecols=["timestamp"] + selected_buildings,
        dtype={b: "float32" for b in selected_buildings},
    )
    df_wide["timestamp"] = pd.to_datetime(df_wide["timestamp"])
    print(f"Loaded {len(df_wide)} hourly records across {len(selected_buildings)} buildings in {time.time()-t0:.2f}s")

    # 5. Melt Wide to Long format
    print("Reshaping wide to long format...")
    df_long = pd.melt(
        df_wide,
        id_vars=["timestamp"],
        value_vars=selected_buildings,
        var_name="building_id",
        value_name="meter_reading",
    )
    del df_wide

    # Filter invalid and missing meter readings
    df_long = df_long[df_long["meter_reading"].notna() & (df_long["meter_reading"] >= 0)].copy()
    print(f"Long dataset contains {len(df_long):,} valid hourly observations")

    # 6. Merge building metadata & weather
    print("Merging metadata and weather streams...")
    df_merged = df_long.merge(meta, on="building_id", how="left")
    del df_long

    df_merged = df_merged.merge(weather, on=["site_id", "timestamp"], how="left")
    df_merged["airTemperature"] = df_merged["airTemperature"].fillna(20.0)
    df_merged["dewTemperature"] = df_merged["dewTemperature"].fillna(12.0)

    # 7. Feature Engineering (Strictly NO lags for zero-shot capability)
    print("Engineering universal temporal features...")
    hours = df_merged["timestamp"].dt.hour
    df_merged["hour"] = hours.astype("int8")
    df_merged["hour_sin"] = np.sin(2.0 * np.pi * hours / 24.0).astype("float32")
    df_merged["hour_cos"] = np.cos(2.0 * np.pi * hours / 24.0).astype("float32")
    df_merged["dayofweek"] = df_merged["timestamp"].dt.dayofweek.astype("int8")
    df_merged["is_weekend"] = (df_merged["dayofweek"] >= 5).astype("int8")
    df_merged["month"] = df_merged["timestamp"].dt.month.astype("int8")

    # Set categorical types
    df_merged["primaryspaceusage"] = df_merged["primaryspaceusage"].astype("category")
    df_merged["site_id"] = df_merged["site_id"].astype("category")
    df_merged["sqm"] = df_merged["sqm"].astype("float32")
    df_merged["numberoffloors"] = df_merged["numberoffloors"].astype("float32")
    df_merged["meter_reading"] = df_merged["meter_reading"].astype("float32")

    features = [
        "hour",
        "hour_sin",
        "hour_cos",
        "dayofweek",
        "is_weekend",
        "month",
        "airTemperature",
        "dewTemperature",
        "sqm",
        "numberoffloors",
        "primaryspaceusage",
        "site_id",
    ]

    category_maps = {
        "primaryspaceusage": sorted(df_merged["primaryspaceusage"].cat.categories.tolist()),
        "site_id": sorted(df_merged["site_id"].cat.categories.tolist()),
    }

    print(f"Global dataset prepared: {df_merged.shape[0]:,} rows, {len(features)} features")
    return df_merged, features, category_maps


def evaluate_and_train_model(
    df: pd.DataFrame,
    features: List[str],
    category_maps: Dict[str, List[str]],
    model_output_path: str = "models/global_lightgbm_model.pkl",
    schema_output_path: str = "models/global_feature_columns.json",
    ref_output_path: str = "models/metadata_reference.json",
    report_output_path: str = "reports/global_model_report.md",
) -> None:
    """
    Perform GroupKFold cross-validation on building_id to evaluate generalization
    to unseen buildings, then train and serialize the final global production model.
    """
    print("\n" + "=" * 75)
    print("STEP 2: GroupKFold Cross-Validation on Unseen Buildings")
    print("=" * 75)

    gkf = GroupKFold(n_splits=5)
    groups = df["building_id"]
    X = df[features]
    y = df["meter_reading"]

    fold_metrics = []
    print(f"Running 5-fold cross-validation across {groups.nunique()} buildings...")

    for fold, (train_idx, val_idx) in enumerate(gkf.split(X, y, groups=groups), 1):
        X_train, y_train = X.iloc[train_idx], y.iloc[train_idx]
        X_val, y_val = X.iloc[val_idx], y.iloc[val_idx]
        val_buildings = groups.iloc[val_idx].nunique()

        model_cv = lgb.LGBMRegressor(
            n_estimators=150,
            learning_rate=0.08,
            num_leaves=63,
            min_child_samples=50,
            subsample=0.8,
            colsample_bytree=0.8,
            random_state=42 + fold,
            n_jobs=-1,
            verbosity=-1,
        )
        model_cv.fit(X_train, y_train)

        preds = np.clip(model_cv.predict(X_val), 0.0, None)
        mae = float(np.mean(np.abs(y_val - preds)))
        total_actual = float(np.sum(y_val))
        wmape = float(np.sum(np.abs(y_val - preds)) / (total_actual + 1e-6) * 100.0)

        fold_metrics.append({"fold": fold, "mae": mae, "wmape": wmape, "val_buildings": val_buildings})
        print(f"  Fold {fold}: Tested on {val_buildings} unseen buildings | MAE: {mae:.2f} kWh | WMAPE: {wmape:.2f}%")

    avg_mae = np.mean([m["mae"] for m in fold_metrics])
    avg_wmape = np.mean([m["wmape"] for m in fold_metrics])
    print("-" * 75)
    print(f"Unseen Building Generalization: Average MAE = {avg_mae:.2f} kWh, Average WMAPE = {avg_wmape:.2f}%")
    print("=" * 75)

    # Train final model on complete dataset
    print("\nSTEP 3: Training Final Global Production Regressor...")
    final_model = lgb.LGBMRegressor(
        n_estimators=250,
        learning_rate=0.06,
        num_leaves=63,
        min_child_samples=50,
        subsample=0.8,
        colsample_bytree=0.8,
        random_state=42,
        n_jobs=-1,
        verbosity=-1,
    )
    final_model.fit(X, y)
    print("Global LightGBM model trained successfully!")

    # Feature Importance
    importances = final_model.feature_importances_
    feat_imp = sorted(zip(features, importances), key=lambda x: x[1], reverse=True)
    print("\nFeature Importances:")
    for feat, imp in feat_imp:
        print(f"  {feat:<22} : {imp:>6}")

    # Serialize Model & Configuration
    os.makedirs(os.path.dirname(model_output_path), exist_ok=True)
    joblib.dump(final_model, model_output_path)
    print(f"\nSaved global model to: {model_output_path}")

    with open(schema_output_path, "w") as f:
        json.dump(
            {
                "features": features,
                "categories": category_maps,
                "avg_unseen_wmape": float(round(avg_wmape, 2)),
                "avg_unseen_mae": float(round(avg_mae, 2)),
            },
            f,
            indent=2,
        )
    print(f"Saved feature schema to: {schema_output_path}")

    # Metadata Reference for API and Frontend
    meta_df = pd.read_csv("data/meters/raw/metadata.csv")
    space_usages = sorted([str(x) for x in meta_df["primaryspaceusage"].dropna().unique()])
    site_ids = sorted([str(x) for x in meta_df["site_id"].dropna().unique()])

    reference_info = {
        "primaryspaceusage_options": space_usages,
        "site_id_options": site_ids,
        "default_sqm": 8500.0,
        "default_floors": 3,
        "features": features,
    }
    with open(ref_output_path, "w") as f:
        json.dump(reference_info, f, indent=2)
    print(f"Saved metadata reference to: {ref_output_path}")

    # Write Markdown Evaluation Report
    report = f"""# GridCast Global Building-Aware Zero-Shot Model Report

## 1. Executive Summary
The Global Building-Aware Forecaster eliminates the need to train individual single-building models. By conditioning predictions directly on building architectural parameters (`primaryspaceusage`, `sqm`, `numberoffloors`, `site_id`) alongside weather and temporal cycles, the model generalizes to brand-new, unseen commercial buildings in a zero-shot capacity.

---

## 2. Unseen Building Cross-Validation Results (GroupKFold)

GroupKFold cross-validation partitioned the dataset such that **zero buildings in the test fold were present in training**, strictly guaranteeing that evaluation metrics reflect performance on completely novel facilities.

| Fold | Unseen Test Buildings | Validation MAE (kWh) | Validation WMAPE (%) |
|:---:|:---:|:---:|:---:|
{chr(10).join([f"| Fold {m['fold']} | {m['val_buildings']} | {m['mae']:.2f} | {m['wmape']:.2f}% |" for m in fold_metrics])}
| **Average** | **Total: {groups.nunique()}** | **{avg_mae:.2f} kWh** | **{avg_wmape:.2f}%** |

---

## 3. Feature Importance Analysis
The global model relies strongly on physical floor area, temporal rhythms, and space usage classification to scale energy forecasts:

| Feature | Importance (Split Count) | Description |
|---|---|---|
{chr(10).join([f"| `{feat}` | {imp} | Universal Feature |" for feat, imp in feat_imp])}

---

## 4. Key Architectural Takeaways
1. **Zero Lag Dependencies**: Traditional forecasters fail on new buildings because lag_1h or lag_24h requires pre-existing metering infrastructure. By training purely on universal drivers (time, weather, metadata), instant day-1 zero-shot inference is achieved.
2. **Floor Area Scaling**: `sqm` provides the primary scale factor for baseline baseload and HVAC capacity, while `primaryspaceusage` governs occupancy schedules.
"""
    os.makedirs(os.path.dirname(report_output_path), exist_ok=True)
    with open(report_output_path, "w") as f:
        f.write(report)
    print(f"Saved evaluation report to: {report_output_path}")
    print("=" * 75)


def main():
    df, features, category_maps = prepare_global_dataset()
    evaluate_and_train_model(df, features, category_maps)


if __name__ == "__main__":
    main()
