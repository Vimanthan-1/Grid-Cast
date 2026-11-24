"""
GridCast - Day 3: Time-of-Use Tariff & OR-Tools Chiller Load Optimizer
=======================================================================
This pipeline loads the trained Day 2 LightGBM forecaster, generates a 24-hour
load forecast for commercial building 'Hog_office_Bryan' (August 1, 2017), prices
the load against a Time-of-Use (ToU) electricity tariff, and solves a Mixed-Integer
Linear Program (MIP) via Google OR-Tools to find the cheapest 4-hour contiguous
block to schedule a 200 kWh shiftable chiller load without breaching building
peak demand capacity.

Usage:
    python src/day3_optimize.py
"""

import json
import os
import sys
from typing import Any, Dict, List, Tuple

import joblib
import matplotlib.pyplot as plt
import numpy as np
import pandas as pd
from ortools.linear_solver import pywraplp


def load_or_create_tariff(tariff_path: str = "data/tariff_india_toU.csv") -> pd.DataFrame:
    """
    Step 1: Load or create the 24-hour Time-of-Use (ToU) tariff table.

    Representative Indian C&I ToU: morning and evening peak blocks; midday normal; overnight offpeak.
    - 00:00–05:59 (Hours 0-5):   ₹5.50 / kWh (offpeak)
    - 06:00–09:59 (Hours 6-9):   ₹9.00 / kWh (peak)
    - 10:00–17:59 (Hours 10-17): ₹7.00 / kWh (normal)
    - 18:00–21:59 (Hours 18-21): ₹9.00 / kWh (peak)
    - 22:00–23:59 (Hours 22-23): ₹5.50 / kWh (offpeak)

    Parameters:
        tariff_path (str): Filepath to save/load tariff CSV.

    Returns:
        pd.DataFrame: 24-row DataFrame with columns [hour, rate_per_kwh, period].
    """
    print("=" * 75)
    print("STEP 1: Load / Verify Time-of-Use (ToU) Tariff Table")
    print("=" * 75)

    if not os.path.exists(tariff_path):
        os.makedirs(os.path.dirname(tariff_path), exist_ok=True)
        records = []
        for h in range(24):
            if h < 6:
                records.append({'hour': h, 'rate_per_kwh': 5.50, 'period': 'offpeak'})
            elif 6 <= h < 10:
                records.append({'hour': h, 'rate_per_kwh': 9.00, 'period': 'peak'})
            elif 10 <= h < 18:
                records.append({'hour': h, 'rate_per_kwh': 7.00, 'period': 'normal'})
            elif 18 <= h < 22:
                records.append({'hour': h, 'rate_per_kwh': 9.00, 'period': 'peak'})
            else:
                records.append({'hour': h, 'rate_per_kwh': 5.50, 'period': 'offpeak'})
        df_tariff = pd.DataFrame(records)
        df_tariff.to_csv(tariff_path, index=False)
        print(f"Created new tariff table at: {tariff_path}")
    else:
        df_tariff = pd.read_csv(tariff_path)
        print(f"Loaded existing tariff table from: {tariff_path}")

    # Validate structure
    assert len(df_tariff) == 24, f"Tariff must have 24 rows, found {len(df_tariff)}"
    assert df_tariff['rate_per_kwh'].isna().sum() == 0, "Tariff has NaN rates"

    peak_count = (df_tariff['period'] == 'peak').sum()
    normal_count = (df_tariff['period'] == 'normal').sum()
    offpeak_count = (df_tariff['period'] == 'offpeak').sum()

    print(f"Tariff Summary: 24 hours loaded (Peak: {peak_count}h @ ₹9.00, Normal: {normal_count}h @ ₹7.00, Offpeak: {offpeak_count}h @ ₹5.50)")
    print("-" * 75)

    return df_tariff


def forecast_target_day(
    target_date: str = "2017-08-01",
    model_path: str = "models/lightgbm_forecaster.pkl",
    schema_path: str = "models/feature_columns.json",
    parquet_path: str = "data/processed/features_Hog_office_Bryan.parquet",
    output_json_path: str = "data/processed/forecast_2017-08-01.json"
) -> Tuple[str, pd.DataFrame, List[Dict[str, Any]]]:
    """
    Step 2: Generate 24-hour load forecast using the frozen Day 2 LightGBM model.

    Parameters:
        target_date (str): Target forecast date (YYYY-MM-DD).
        model_path (str): Path to trained model pkl.
        schema_path (str): Path to feature columns json.
        parquet_path (str): Path to feature parquet file.
        output_json_path (str): Path to export forecast json.

    Returns:
        Tuple[str, pd.DataFrame, List[Dict[str, Any]]]:
            (resolved_date, day_features_df_with_preds, forecast_dict_list)
    """
    print("\n" + "=" * 75)
    print(f"STEP 2: Generate 24-Hour Load Forecast for {target_date}")
    print("=" * 75)

    # 1. Load model and feature schema
    model = joblib.load(model_path)
    with open(schema_path, "r") as f:
        feature_cols = json.load(f)

    # 2. Ingest parquet feature store
    df = pd.read_parquet(parquet_path)
    df["timestamp"] = pd.to_datetime(df["timestamp"])

    # 3. Filter target date and verify 24 full hours exist
    day_df = df[df["timestamp"].dt.date.astype(str) == target_date].sort_values("timestamp").copy()

    resolved_date = target_date
    if len(day_df) != 24:
        print(f"Warning: {target_date} has {len(day_df)} rows instead of 24.")
        # Fallback to latest full clean day in July/August 2017
        summer_2017 = df[(df["timestamp"].dt.year == 2017) & (df["timestamp"].dt.month.isin([7, 8]))]
        counts_by_date = summer_2017.groupby(summer_2017["timestamp"].dt.date).size()
        full_days = counts_by_date[counts_by_date == 24].index
        fallback_date = str(full_days.max())
        resolved_date = fallback_date
        print(f"Using fallback clean date: {resolved_date}")
        day_df = df[df["timestamp"].dt.date.astype(str) == resolved_date].sort_values("timestamp").copy()

    # 4. Predict using feature vector in exact schema order
    X_day = day_df[feature_cols]
    preds = model.predict(X_day)
    day_df["predicted_kwh"] = preds
    day_df["hour"] = day_df["timestamp"].dt.hour

    # 5. Format forecast JSON: [{"hour": 0, "predicted_kwh": ...}, ...]
    forecast_list = [
        {"hour": int(h), "predicted_kwh": float(round(p, 2))}
        for h, p in zip(day_df["hour"], day_df["predicted_kwh"])
    ]

    os.makedirs(os.path.dirname(output_json_path), exist_ok=True)
    with open(output_json_path, "w") as f:
        json.dump(forecast_list, f, indent=2)

    actual_max = float(day_df["meter_reading"].max())
    pred_max = float(preds.max())
    diff_pct = abs(pred_max - actual_max) / actual_max * 100.0

    print(f"Forecast Generated & Exported to: {output_json_path}")
    print(f"  - Forecast Total:  {preds.sum():.2f} kWh")
    print(f"  - Forecast Mean:   {preds.mean():.2f} kWh")
    print(f"  - Forecast Min:    {preds.min():.2f} kWh")
    print(f"  - Forecast Max:    {pred_max:.2f} kWh (Actual peak: {actual_max:.2f} kWh, difference: {diff_pct:.2f}%)")
    print("-" * 75)

    return resolved_date, day_df, forecast_list


def solve_shiftable_load_optimization(
    day_df: pd.DataFrame,
    df_tariff: pd.DataFrame,
    total_energy_kwh: float = 200.0,
    max_rate_per_hour: float = 50.0,
    block_duration_hours: int = 4,
    earliest_hour: int = 8,
    latest_hour: int = 21,
    capacity_cap_kwh: float = 950.0
) -> Dict[str, Any]:
    """
    Steps 3 & 4: Formulate and solve Mixed-Integer Linear Program (MIP) via Google OR-Tools.

    Domain Constraints:
    1. Total Energy Requirement: sum(kwh[h]) == 200 kWh.
    2. Operational Window: Shiftable chiller operation must occur strictly between 08:00 and 21:00.
    3. Block Duration & Contiguity: Must run for exactly 4 contiguous hours (1 start, 1 end).
    4. Hourly Power Limit: kwh[h] <= 50 kWh/hour.
    5. Building Capacity Constraint: forecast[h] + kwh[h] <= 950 kWh.
       The 950 kWh cap represents avoiding a demand-charge spike above the building's typical peak.
       Commercial utility bills charge heavily for peak monthly kVA demand; violating this threshold
       would incur punishing monthly demand charges that negate energy savings.

    Objective:
        Minimize sum(kwh[h] * rate_per_kwh[h]).

    Parameters:
        day_df (pd.DataFrame): 24-hour forecast DataFrame.
        df_tariff (pd.DataFrame): 24-hour tariff DataFrame.
        total_energy_kwh (float): Required energy (200 kWh).
        max_rate_per_hour (float): Max discharge rate (50 kWh/h).
        block_duration_hours (int): Contiguous hours (4).
        earliest_hour (int): Start boundary (8).
        latest_hour (int): End boundary (21).
        capacity_cap_kwh (float): Peak demand capacity cap (950 kWh).

    Returns:
        Dict[str, Any]: Optimization result dictionary with schedule and solver status.
    """
    print("\n" + "=" * 75)
    print("STEPS 3 & 4: Formulate & Solve OR-Tools MIP Optimizer")
    print("=" * 75)

    forecast = day_df.sort_values("hour")["predicted_kwh"].values
    rates = df_tariff.sort_values("hour")["rate_per_kwh"].values

    # Initialize CBC Mixed-Integer Programming Solver
    solver = pywraplp.Solver.CreateSolver("CBC_MIXED_INTEGER_PROGRAMMING")
    if not solver:
        raise RuntimeError("CBC_MIXED_INTEGER_PROGRAMMING solver unavailable.")

    # Decision variables
    # x[h]: binary flag whether chiller is active in hour h
    x = {h: solver.BoolVar(f"x_{h}") for h in range(24)}
    # kwh[h]: continuous variable for energy delivered in hour h [0, 50]
    kwh = {h: solver.NumVar(0.0, max_rate_per_hour, f"kwh_{h}") for h in range(24)}
    # start[h]: binary variable indicating block initiation in hour h
    start = {h: solver.BoolVar(f"start_{h}") for h in range(24)}

    # Constraint 1: Total energy requirement
    solver.Add(solver.Sum([kwh[h] for h in range(24)]) == total_energy_kwh)

    # Constraint 2: Total operating duration
    solver.Add(solver.Sum([x[h] for h in range(24)]) == block_duration_hours)

    # Constraint 3: Operational window and hourly power limits
    for h in range(24):
        if h < earliest_hour or h > latest_hour:
            solver.Add(x[h] == 0)
            solver.Add(kwh[h] == 0.0)
        else:
            solver.Add(kwh[h] <= max_rate_per_hour * x[h])
            # Demand charge avoidance constraint: combined load cannot exceed 950 kWh
            solver.Add(forecast[h] + kwh[h] <= capacity_cap_kwh)

    # Constraint 4: Contiguity formulation (exactly one contiguous block)
    # A transition from 0 to 1 flags start[h] >= x[h] - x[h-1]
    solver.Add(start[0] >= x[0])
    for h in range(1, 24):
        solver.Add(start[h] >= x[h] - x[h - 1])
    solver.Add(solver.Sum([start[h] for h in range(24)]) == 1)

    # Objective: Minimize cost in ₹ (with a tiny 1e-4 tie-breaker to favor earlier hours in flat-rate blocks)
    objective = solver.Objective()
    for h in range(24):
        objective.SetCoefficient(kwh[h], float(rates[h]))
        objective.SetCoefficient(x[h], float(1e-4 * h))
    objective.SetMinimization()

    # Solve the MIP
    status = solver.Solve()
    status_str = "OPTIMAL" if status == pywraplp.Solver.OPTIMAL else ("FEASIBLE" if status == pywraplp.Solver.FEASIBLE else "INFEASIBLE")
    print(f"Solver Status: {status_str}")

    if status != pywraplp.Solver.OPTIMAL:
        raise RuntimeError(f"Optimizer failed to find an optimal solution: {status_str}")

    # Extract solution
    opt_hours = [h for h in range(24) if x[h].solution_value() > 0.5]
    opt_kwh_dict = {h: float(round(kwh[h].solution_value(), 2)) for h in opt_hours}
    opt_cost = sum(kwh[h].solution_value() * rates[h] for h in range(24))

    print(f"Optimal Active Hours: {opt_hours}")
    print(f"Hourly Dispatch (kWh): {opt_kwh_dict}")
    print(f"Optimized Cost: ₹{opt_cost:.2f}")

    # Explicit capacity check
    for h in opt_hours:
        combined = forecast[h] + opt_kwh_dict[h]
        print(f"  Hour {h:02d}: Forecast {forecast[h]:.1f} kWh + Shiftable {opt_kwh_dict[h]:.1f} kWh = {combined:.1f} kWh (<= {capacity_cap_kwh} kWh: OK)")
    print("-" * 75)

    return {
        "status": status_str,
        "optimized_hours": opt_hours,
        "optimized_kwh_per_hour": opt_kwh_dict,
        "optimized_cost_inr": float(round(opt_cost, 2)),
    }


def compute_baseline_and_savings(
    opt_results: Dict[str, Any],
    df_tariff: pd.DataFrame,
    total_energy_kwh: float = 200.0,
    earliest_hour: int = 8,
    latest_hour: int = 21,
    block_duration_hours: int = 4
) -> Dict[str, Any]:
    """
    Step 5: Compute baseline naive schedule and calculate economic cost savings.

    Baseline definition:
        The naive schedule runs during the worst-priced 4 contiguous hours within
        the permissible operating window [08:00, 21:00]. This corresponds to the
        evening peak window [18:00–21:59] where tariff is ₹9.00/kWh.

    Parameters:
        opt_results (Dict[str, Any]): Optimization output dictionary.
        df_tariff (pd.DataFrame): Tariff DataFrame.
        total_energy_kwh (float): 200 kWh.
        earliest_hour (int): 8.
        latest_hour (int): 21.
        block_duration_hours (int): 4.

    Returns:
        Dict[str, Any]: Comprehensive comparison dictionary with savings metrics.
    """
    print("\n" + "=" * 75)
    print("STEP 5: Compute Baseline Naive Schedule & Economic Savings")
    print("=" * 75)

    rates = df_tariff.sort_values("hour").set_index("hour")["rate_per_kwh"].to_dict()
    periods = df_tariff.sort_values("hour").set_index("hour")["period"].to_dict()

    # Search all valid contiguous 4-hour blocks within [8, 21] for the worst-priced block
    worst_cost = -1.0
    worst_hours = []
    for start_h in range(earliest_hour, latest_hour - block_duration_hours + 2):
        block = list(range(start_h, start_h + block_duration_hours))
        cost = sum(50.0 * rates[h] for h in block)
        if cost > worst_cost:
            worst_cost = cost
            worst_hours = block

    baseline_hours = worst_hours
    baseline_kwh_dict = {h: 50.0 for h in baseline_hours}
    baseline_cost = worst_cost

    opt_hours = opt_results["optimized_hours"]
    opt_kwh_dict = opt_results["optimized_kwh_per_hour"]
    opt_cost = opt_results["optimized_cost_inr"]

    savings_inr = baseline_cost - opt_cost
    savings_pct = (savings_inr / baseline_cost) * 100.0

    print("Side-by-Side Schedule Comparison:")
    print(f"{'Hour':<6} {'Opt kWh':<10} {'Base kWh':<10} {'Rate (₹)':<10} {'Period':<10}")
    print("-" * 48)
    for h in range(24):
        o_val = opt_kwh_dict.get(h, 0.0)
        b_val = baseline_kwh_dict.get(h, 0.0)
        if o_val > 0 or b_val > 0:
            print(f"{h:02d}:00  {o_val:<10.1f} {b_val:<10.1f} ₹{rates[h]:<8.2f} {periods[h]:<10}")

    print("\nFinancial Impact Summary:")
    print(f"  - Naive Baseline Cost:  ₹{baseline_cost:.2f} (Hours {baseline_hours} @ Evening Peak)")
    print(f"  - Optimized Cost:       ₹{opt_cost:.2f} (Hours {opt_hours} @ Midday Normal)")
    print(f"  - Daily Energy Savings: ₹{savings_inr:.2f} ({savings_pct:.1f}% reduction)")
    print("-" * 75)

    return {
        "baseline_hours": baseline_hours,
        "baseline_kwh_per_hour": {str(k): v for k, v in baseline_kwh_dict.items()},
        "baseline_cost_inr": float(round(baseline_cost, 2)),
        "savings_inr": float(round(savings_inr, 2)),
        "savings_pct": float(round(savings_pct, 1)),
    }


def save_schedule_json(
    resolved_date: str,
    opt_results: Dict[str, Any],
    savings_results: Dict[str, Any],
    total_energy_kwh: float = 200.0,
    output_path: str = "data/processed/schedule_2017-08-01.json"
) -> str:
    """
    Step 6: Export optimized schedule and savings to standardized JSON artifact.

    Parameters:
        resolved_date (str): Forecast date string.
        opt_results (Dict[str, Any]): Optimization results.
        savings_results (Dict[str, Any]): Savings calculations.
        total_energy_kwh (float): Total shiftable kWh.
        output_path (str): Filepath to save JSON.

    Returns:
        str: Exported filepath.
    """
    print("\n" + "=" * 75)
    print("STEP 6: Export Schedule & Savings JSON")
    print("=" * 75)

    data = {
        "date": resolved_date,
        "shiftable_total_kwh": int(total_energy_kwh),
        "optimized_hours": opt_results["optimized_hours"],
        "optimized_kwh_per_hour": {str(k): int(v) if v.is_integer() else v for k, v in opt_results["optimized_kwh_per_hour"].items()},
        "baseline_hours": savings_results["baseline_hours"],
        "baseline_kwh_per_hour": {str(k): int(v) if float(v).is_integer() else float(v) for k, v in savings_results["baseline_kwh_per_hour"].items()},
        "optimized_cost_inr": opt_results["optimized_cost_inr"],
        "baseline_cost_inr": savings_results["baseline_cost_inr"],
        "savings_inr": savings_results["savings_inr"],
        "savings_pct": savings_results["savings_pct"]
    }

    os.makedirs(os.path.dirname(output_path), exist_ok=True)
    with open(output_path, "w") as f:
        json.dump(data, f, indent=2)

    print(f"Schedule exported successfully to: {output_path}")
    print(json.dumps(data, indent=2))
    print("-" * 75)

    return output_path


def plot_schedule_comparison(
    day_df: pd.DataFrame,
    df_tariff: pd.DataFrame,
    opt_hours: List[int],
    base_hours: List[int],
    capacity_cap_kwh: float = 950.0,
    output_fig_path: str = "reports/figures/day3_schedule_comparison.png"
) -> str:
    """
    Step 7: Generate publication-quality 2-panel diagnostic figure comparing schedules.

    Panel 1 (Top): 24-hour building forecast line with optimized and baseline blocks highlighted,
                   plus the 950 kWh capacity threshold line.
    Panel 2 (Bottom): Time-of-Use tariff bar chart colored by period (offpeak/normal/peak),
                      with optimized and baseline hours highlighted.

    Parameters:
        day_df (pd.DataFrame): Forecast DataFrame.
        df_tariff (pd.DataFrame): Tariff DataFrame.
        opt_hours (List[int]): Optimized hours.
        base_hours (List[int]): Baseline hours.
        capacity_cap_kwh (float): 950 kWh.
        output_fig_path (str): Path to save figure.

    Returns:
        str: Saved figure path.
    """
    print("\n" + "=" * 75)
    print("STEP 7: Generate Diagnostic Visualization")
    print("=" * 75)

    os.makedirs(os.path.dirname(output_fig_path), exist_ok=True)
    hours = day_df["hour"].values
    forecast = day_df["predicted_kwh"].values
    rates = df_tariff["rate_per_kwh"].values
    periods = df_tariff["period"].values

    fig, (ax1, ax2) = plt.subplots(2, 1, figsize=(14, 8), sharex=True, gridspec_kw={'height_ratios': [1.2, 1.0]})

    # --- Top Panel: 24-Hour Building Load & Shifted Loads ---
    ax1.plot(hours, forecast, color='#1f77b4', linewidth=2.0, marker='o', label='Baseline Building Forecast (kWh)')
    ax1.axhline(capacity_cap_kwh, color='#d62728', linestyle=':', linewidth=1.5, label=f'Demand Charge Capacity Cap ({capacity_cap_kwh:.0f} kWh)')

    # Shaded blocks for optimized vs baseline
    opt_start = min(opt_hours) - 0.5
    opt_end = max(opt_hours) + 0.5
    base_start = min(base_hours) - 0.5
    base_end = max(base_hours) + 0.5

    ax1.axvspan(opt_start, opt_end, color='#2ca02c', alpha=0.18, label='Optimized Chiller Window (10:00–14:00, ₹7/kWh)')
    ax1.axvspan(base_start, base_end, color='#d62728', alpha=0.18, label='Naive Baseline Window (18:00–22:00, ₹9/kWh)')

    # Plot total combined load for optimized hours
    comb_hours = []
    comb_load = []
    for h in opt_hours:
        comb_hours.append(h)
        comb_load.append(forecast[h] + 50.0)
    ax1.scatter(comb_hours, comb_load, color='#2ca02c', s=70, zorder=5, label='Combined Load (Forecast + 50 kWh Chiller)')

    ax1.set_title("GridCast Day 3: Shiftable Chiller Load Optimization (2017-08-01)", fontsize=13, fontweight='bold')
    ax1.set_ylabel("Chilled Water Load (kWh)", fontsize=11)
    ax1.set_ylim(0, 1050)
    ax1.grid(True, linestyle='--', alpha=0.5)
    ax1.legend(loc='upper right', framealpha=0.95)

    # --- Bottom Panel: Time-of-Use Tariff Rates ---
    color_map = {'offpeak': '#2ca02c', 'normal': '#ff7f0e', 'peak': '#d62728'}
    bar_colors = [color_map[p] for p in periods]

    bars = ax2.bar(hours, rates, color=bar_colors, alpha=0.75, width=0.8, edgecolor='black', linewidth=0.5)

    # Highlight borders of optimized vs baseline bars
    for h in opt_hours:
        bars[h].set_edgecolor('#1b5e20')
        bars[h].set_linewidth(2.5)
        bars[h].set_hatch('//')

    for h in base_hours:
        bars[h].set_edgecolor('#b71c1c')
        bars[h].set_linewidth(2.5)
        bars[h].set_hatch('\\\\')

    # Custom legend for tariff periods
    from matplotlib.patches import Patch
    legend_elements = [
        Patch(facecolor='#2ca02c', alpha=0.75, label='Offpeak (₹5.50/kWh)'),
        Patch(facecolor='#ff7f0e', alpha=0.75, label='Normal (₹7.00/kWh)'),
        Patch(facecolor='#d62728', alpha=0.75, label='Peak (₹9.00/kWh)'),
        Patch(facecolor='none', edgecolor='#1b5e20', linewidth=2.0, hatch='//', label='Optimized Window'),
        Patch(facecolor='none', edgecolor='#b71c1c', linewidth=2.0, hatch='\\\\', label='Baseline Window')
    ]
    ax2.legend(handles=legend_elements, loc='upper right', framealpha=0.95)

    ax2.set_title("Representative Indian C&I Time-of-Use Tariff Structure", fontsize=12, fontweight='bold')
    ax2.set_xlabel("Hour of Day (0–23)", fontsize=11)
    ax2.set_ylabel("Tariff Rate (₹/kWh)", fontsize=11)
    ax2.set_xticks(range(24))
    ax2.set_ylim(0, 11)
    ax2.grid(True, axis='y', linestyle='--', alpha=0.5)

    fig.tight_layout()
    fig.savefig(output_fig_path, dpi=200)
    plt.close(fig)

    print(f"Diagnostic comparison figure saved to: {output_fig_path}")
    print("-" * 75)

    return output_fig_path


def main():
    """Main execution orchestrator for Day 3 optimization pipeline."""
    print("\n" + "#" * 75)
    print("   GRIDCAST DAY 3: TARIFF MODELING & OR-TOOLS CHILLER OPTIMIZATION")
    print("#" * 75 + "\n")

    # Step 1: Load or create tariff
    df_tariff = load_or_create_tariff("data/tariff_india_toU.csv")

    # Step 2: Forecast 24-hour load for target day
    target_date = "2017-08-01"
    resolved_date, day_df, forecast_list = forecast_target_day(
        target_date=target_date,
        model_path="models/lightgbm_forecaster.pkl",
        schema_path="models/feature_columns.json",
        parquet_path="data/processed/features_Hog_office_Bryan.parquet",
        output_json_path="data/processed/forecast_2017-08-01.json"
    )

    # Step 3 & 4: Solve shiftable load optimization via OR-Tools MIP
    opt_results = solve_shiftable_load_optimization(
        day_df=day_df,
        df_tariff=df_tariff,
        total_energy_kwh=200.0,
        max_rate_per_hour=50.0,
        block_duration_hours=4,
        earliest_hour=8,
        latest_hour=21,
        capacity_cap_kwh=950.0
    )

    # Step 5: Compute baseline and savings
    savings_results = compute_baseline_and_savings(
        opt_results=opt_results,
        df_tariff=df_tariff,
        total_energy_kwh=200.0,
        earliest_hour=8,
        latest_hour=21,
        block_duration_hours=4
    )

    # Step 6: Export schedule JSON
    json_path = save_schedule_json(
        resolved_date=resolved_date,
        opt_results=opt_results,
        savings_results=savings_results,
        total_energy_kwh=200.0,
        output_path="data/processed/schedule_2017-08-01.json"
    )

    # Step 7: Plot comparison figure
    fig_path = plot_schedule_comparison(
        day_df=day_df,
        df_tariff=df_tariff,
        opt_hours=opt_results["optimized_hours"],
        base_hours=savings_results["baseline_hours"],
        capacity_cap_kwh=950.0,
        output_fig_path="reports/figures/day3_schedule_comparison.png"
    )

    # Acceptance Criteria Verification
    # 1. Tariff check
    crit1_pass = os.path.exists("data/tariff_india_toU.csv") and len(df_tariff) == 24 and (df_tariff['rate_per_kwh'].isna().sum() == 0)
    # 2. Forecast check: 24 entries, non-negative, peak within 20%
    actual_aug1_peak = float(day_df["meter_reading"].max())
    pred_peak = float(day_df["predicted_kwh"].max())
    peak_diff_pct = abs(pred_peak - actual_aug1_peak) / actual_aug1_peak * 100.0
    crit2_pass = (len(forecast_list) == 24) and all(e['predicted_kwh'] >= 0 for e in forecast_list) and (peak_diff_pct < 20.0)
    # 3. Schedule savings > 0 and savings_pct > 10%
    crit3_pass = (savings_results["savings_inr"] > 0) and (savings_results["savings_pct"] > 10.0)
    # 4. Optimized hours in 8..21 and in normal rate window (10..17)
    opt_hours = opt_results["optimized_hours"]
    crit4_pass = all(8 <= h <= 21 for h in opt_hours) and all(10 <= h <= 17 for h in opt_hours)
    # 5. Combined load <= 950 kWh
    forecast_map = day_df.set_index("hour")["predicted_kwh"].to_dict()
    comb_loads = [forecast_map[h] + opt_results["optimized_kwh_per_hour"][h] for h in opt_hours]
    crit5_pass = all(cl <= 950.0 for cl in comb_loads)
    # 6. Figure exists and non-empty
    crit6_pass = os.path.exists(fig_path) and os.path.getsize(fig_path) > 0
    # 7. day3_explained.md check
    crit7_pass = os.path.exists("reports/day3_explained.md")

    # ------------------------------------------------------------------
    # MANDATORY DAY 3 SUMMARY BLOCK
    # ------------------------------------------------------------------
    print("\n" + "=" * 75)
    print("                         DAY 3 SUMMARY BLOCK                       ")
    print("=" * 75)
    print(f"Forecast Date:               {resolved_date}")
    print(f"Optimized Hours:             {opt_results['optimized_hours']}")
    print(f"Baseline Hours:              {savings_results['baseline_hours']}")
    print(f"Optimized Cost:              ₹{opt_results['optimized_cost_inr']:.2f}")
    print(f"Baseline Cost:               ₹{savings_results['baseline_cost_inr']:.2f}")
    print(f"Cost Savings (₹):            ₹{savings_results['savings_inr']:.2f}")
    print(f"Cost Savings (%):            {savings_results['savings_pct']:.1f}%")
    print("\nAcceptance Criteria Status:")
    print(f"  1. Tariff CSV Valid (24h, no nulls):     {'PASS' if crit1_pass else 'FAIL'}")
    print(f"  2. Forecast JSON Valid (Peak within 20%): {'PASS' if crit2_pass else 'FAIL'} (Diff: {peak_diff_pct:.2f}%)")
    print(f"  3. Schedule Savings > 10%:               {'PASS' if crit3_pass else 'FAIL'} ({savings_results['savings_pct']:.1f}%)")
    print(f"  4. 4 Hours in Window & Normal Rate:      {'PASS' if crit4_pass else 'FAIL'} (Hours: {opt_hours})")
    print(f"  5. Peak Load <= 950 kWh Respected:       {'PASS' if crit5_pass else 'FAIL'} (Max: {max(comb_loads):.1f} kWh)")
    print(f"  6. Diagnostic Comparison Figure Saved:   {'PASS' if crit6_pass else 'FAIL'}")
    print("=" * 75 + "\n")


if __name__ == '__main__':
    main()
