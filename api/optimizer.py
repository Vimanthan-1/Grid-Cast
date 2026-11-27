"""
OR-Tools Mixed-Integer Programming (MIP) Multi-Asset Load Shifting Optimizer.

Refactored to support simultaneous multi-asset scheduling (e.g. Chillers, EV Fleet,
Water Pumps) while honoring individual operational windows, power constraints,
contiguity, and joint building peak demand capacity limits.
"""

from typing import Any, Dict, List, Optional
import math
import numpy as np
import pandas as pd
from ortools.linear_solver import pywraplp


def solve_schedule(
    forecast_kwh: List[float],
    tariff: pd.DataFrame,
    assets: Optional[List[Dict[str, Any]]] = None,
    window_start: int = 8,
    window_end: int = 21,
    peak_cap_kw: float = 950.0,
    total_kwh: Optional[float] = None,
    max_rate_kw: Optional[float] = None,
    peak_cap: Optional[float] = None,
    max_rate: Optional[float] = None,
) -> Dict[str, Any]:
    """
    Formulate and solve a Mixed-Integer Linear Program (MIP) via Google OR-Tools CBC
    to find the cheapest schedule for multiple shiftable loads (Chillers, EV Chargers,
    Pumps) under a Time-of-Use tariff, simultaneously ensuring the joint combined load
    (forecast + all active assets) never breaches the building peak demand cap.

    Parameters:
        forecast_kwh (List[float]): 24 hourly building load forecast values.
        tariff (pd.DataFrame): 24-row DataFrame with columns ['hour', 'rate_per_kwh', 'period'].
        assets (List[Dict[str, Any]]): List of shiftable assets with 'name', 'total_kwh', and 'max_rate_kw'.
        window_start (int): Earliest permissible hour of operation (e.g. 8 for 08:00).
        window_end (int): Latest permissible hour of operation (e.g. 21 for 21:00).
        peak_cap_kw (float): Maximum allowable combined hourly load (forecast + all assets) in kW.
        total_kwh (Optional[float]): Legacy single-asset total energy fallback.
        max_rate_kw (Optional[float]): Legacy single-asset max rate fallback (kW).

    Returns:
        Dict[str, Any]: Multi-asset optimization result containing asset breakdown,
                        total costs, savings, and peak combined load.
    """
    if peak_cap is not None:
        peak_cap_kw = peak_cap
    if max_rate is not None and max_rate_kw is None:
        max_rate_kw = max_rate

    if len(forecast_kwh) != 24:
        return {
            "status": "INFEASIBLE",
            "error": "no valid schedule",
            "reason": f"Expected 24 hourly forecast values, got {len(forecast_kwh)}"
        }

    # Normalize assets list (support backward-compatibility with single asset kwargs)
    if not assets:
        tk = total_kwh if total_kwh is not None else 200.0
        mr = max_rate_kw if max_rate_kw is not None else 50.0
        assets = [{"name": "Chiller Pre-cooling", "total_kwh": tk, "max_rate_kw": mr, "max_rate": mr}]

    rates = tariff.sort_values("hour")["rate_per_kwh"].values
    rates_dict = tariff.sort_values("hour").set_index("hour")["rate_per_kwh"].to_dict()
    window_length = window_end - window_start + 1

    # Validate asset definitions and pre-solve feasibility
    for a in assets:
        t_kwh = float(a.get("total_kwh", 0.0))
        m_rate = float(a.get("max_rate_kw") if a.get("max_rate_kw") is not None else a.get("max_rate", 0.0))
        if m_rate <= 0 or t_kwh <= 0:
            return {
                "status": "INFEASIBLE",
                "error": "no valid schedule",
                "reason": f"Asset '{a.get('name', 'Unknown')}' has invalid total_kwh ({t_kwh}) or max_rate_kw ({m_rate})"
            }
        a_w_start = int(a.get("window_start") if a.get("window_start") is not None else window_start)
        a_w_end = int(a.get("window_end") if a.get("window_end") is not None else window_end)
        a_w_len = max(1, a_w_end - a_w_start + 1)
        dur = max(1, int(math.ceil(round(t_kwh / m_rate, 6))))
        if dur > a_w_len:
            return {
                "status": "INFEASIBLE",
                "error": "no valid schedule",
                "reason": f"Asset '{a.get('name')}' duration ({dur}h) exceeds operating window length ({a_w_len}h)"
            }

    # Initialize CBC Mixed-Integer Programming Solver
    solver = pywraplp.Solver.CreateSolver("CBC_MIXED_INTEGER_PROGRAMMING")
    if not solver:
        return {
            "status": "INFEASIBLE",
            "error": "no valid schedule",
            "reason": "CBC_MIXED_INTEGER_PROGRAMMING solver unavailable"
        }

    num_assets = len(assets)
    # Decision variables per asset:
    # x[i][h]: binary flag whether asset i is active in hour h
    # kwh[i][h]: continuous energy delivered by asset i in hour h [0, max_rate_kw]
    # start[i][h]: binary flag indicating contiguous block start for asset i in hour h
    x = {}
    kwh = {}
    start = {}

    durations = []
    asset_windows = []
    for i, a in enumerate(assets):
        t_kwh = float(a["total_kwh"])
        m_rate = float(a.get("max_rate_kw") if a.get("max_rate_kw") is not None else a.get("max_rate", 50.0))
        a_w_start = int(a.get("window_start") if a.get("window_start") is not None else window_start)
        a_w_end = int(a.get("window_end") if a.get("window_end") is not None else window_end)
        dur = max(1, int(math.ceil(round(t_kwh / m_rate, 6))))
        durations.append(dur)
        asset_windows.append((a_w_start, a_w_end))

        x[i] = {h: solver.BoolVar(f"x_{i}_{h}") for h in range(24)}
        kwh[i] = {h: solver.NumVar(0.0, m_rate, f"kwh_{i}_{h}") for h in range(24)}
        start[i] = {h: solver.BoolVar(f"start_{i}_{h}") for h in range(24)}

        # Constraint 1: Total energy requirement for asset i
        solver.Add(solver.Sum([kwh[i][h] for h in range(24)]) == t_kwh)

        # Constraint 2: Operating duration for asset i
        solver.Add(solver.Sum([x[i][h] for h in range(24)]) == dur)

        # Constraint 3: Operational window and asset power rating
        for h in range(24):
            if h < a_w_start or h > a_w_end:
                solver.Add(x[i][h] == 0)
                solver.Add(kwh[i][h] == 0.0)
            else:
                solver.Add(kwh[i][h] <= m_rate * x[i][h])

        # Constraint 4: Contiguity formulation per asset (single contiguous block)
        solver.Add(start[i][0] >= x[i][0])
        for h in range(1, 24):
            solver.Add(start[i][h] >= x[i][h] - x[i][h - 1])
        solver.Add(solver.Sum([start[i][h] for h in range(24)]) == 1)

    # Crucial Joint Constraint: Combined load cannot exceed peak_cap_kw at any hour h
    for h in range(24):
        solver.Add(
            forecast_kwh[h] + solver.Sum([kwh[i][h] for i in range(num_assets)]) <= peak_cap_kw
        )

    # Objective: Minimize total energy cost of all assets combined
    # with tiny tie-breaker to favor earlier hours in flat-rate blocks
    objective = solver.Objective()
    for i in range(num_assets):
        for h in range(24):
            objective.SetCoefficient(kwh[i][h], float(rates[h]))
            objective.SetCoefficient(x[i][h], float(1e-4 * h + 1e-5 * i))
    objective.SetMinimization()

    status = solver.Solve()
    if status != pywraplp.Solver.OPTIMAL:
        return {
            "status": "INFEASIBLE",
            "error": "no valid schedule",
            "reason": f"Operating constraints (window, power limits, peak cap {peak_cap_kw:.1f} kW) cannot be simultaneously satisfied across all assets"
        }

    # Extract optimal schedule and compute baseline for each asset
    asset_results = []
    total_opt_cost = 0.0
    total_baseline_cost = 0.0

    for i, a in enumerate(assets):
        dur = durations[i]
        t_kwh = float(a["total_kwh"])
        m_rate = float(a.get("max_rate_kw") if a.get("max_rate_kw") is not None else a.get("max_rate", 50.0))
        name = str(a.get("name", f"Asset {i+1}"))

        opt_hours = [h for h in range(24) if x[i][h].solution_value() > 0.5]
        opt_kwh_dict = {str(h): float(round(kwh[i][h].solution_value(), 2)) for h in opt_hours}
        opt_cost = sum(kwh[i][h].solution_value() * rates[h] for h in range(24))

        # Baseline: worst-priced contiguous block of length dur within operating window
        worst_cost = -1.0
        worst_hours: List[int] = []
        nominal_hourly_kwh = t_kwh / dur

        a_w_start, a_w_end = asset_windows[i]
        for start_h in range(a_w_start, a_w_end - dur + 2):
            block = list(range(start_h, start_h + dur))
            cost = sum(nominal_hourly_kwh * rates_dict[h] for h in block)
            if cost >= worst_cost:
                worst_cost = cost
                worst_hours = block

        baseline_hours = worst_hours
        baseline_cost = worst_cost
        savings_inr = baseline_cost - opt_cost
        savings_pct = (savings_inr / baseline_cost) * 100.0 if baseline_cost > 0 else 0.0

        total_opt_cost += opt_cost
        total_baseline_cost += baseline_cost

        asset_results.append({
            "name": name,
            "optimized_hours": opt_hours,
            "optimized_cost_inr": float(round(opt_cost, 2)),
            "max_rate_kw": float(round(m_rate, 2)),
            "max_rate": float(round(m_rate, 2)),
            "total_kwh": float(round(t_kwh, 2)),
            "duration_hours": dur,
            "optimized_kwh_per_hour": opt_kwh_dict,
            "baseline_hours": baseline_hours,
            "baseline_cost_inr": float(round(baseline_cost, 2)),
            "savings_inr": float(round(savings_inr, 2)),
            "savings_pct": float(round(savings_pct, 1)),
        })

    total_savings_inr = total_baseline_cost - total_opt_cost
    total_savings_pct = (total_savings_inr / total_baseline_cost) * 100.0 if total_baseline_cost > 0 else 0.0

    # Peak combined load across the entire 24-hour horizon in kW
    peak_combined = max(
        forecast_kwh[h] + sum(kwh[i][h].solution_value() for i in range(num_assets))
        for h in range(24)
    )

    # Primary asset outputs for backwards compatibility
    primary_asset = asset_results[0] if asset_results else {}

    return {
        "status": "OPTIMAL",
        "total_savings_inr": float(round(total_savings_inr, 2)),
        "total_savings_pct": float(round(total_savings_pct, 1)),
        "assets": asset_results,
        "baseline_cost_inr": float(round(total_baseline_cost, 2)),
        "optimized_cost_inr": float(round(total_opt_cost, 2)),
        "peak_combined_load_kw": float(round(peak_combined, 2)),
        "peak_combined_load": float(round(peak_combined, 2)),
        # Backwards compatibility fields
        "savings_inr": float(round(total_savings_inr, 2)),
        "savings_pct": float(round(total_savings_pct, 1)),
        "optimized_hours": primary_asset.get("optimized_hours", []),
        "optimized_kwh_per_hour": primary_asset.get("optimized_kwh_per_hour", {}),
        "baseline_hours": primary_asset.get("baseline_hours", []),
    }
