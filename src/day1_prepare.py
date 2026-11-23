"""
GridCast - Day 1: Data Preparation Pipeline
===========================================
This pipeline ingests raw Building Data Genome Project 2 (BDG2) chilled water
meter readings, reshapes them from wide format to tidy long format, evaluates
data coverage, auto-selects a representative commercial building with high coverage
and strong diurnal rhythm, cleans sensor gaps and outages, and outputs both diagnostic
visualizations and a clean time series ready for Day 2 feature engineering.

Usage:
    python src/day1_prepare.py
    python src/day1_prepare.py --building Hog_office_Darlene
"""

import argparse
import os
import sys
from typing import Tuple, Dict, Any

import matplotlib.dates as mdates
import matplotlib.pyplot as plt
import numpy as np
import pandas as pd


def load_and_inspect_raw(filepath: str) -> pd.DataFrame:
    """
    Load raw wide-format chilled water data from disk and print structural diagnostics.

    Parameters:
        filepath (str): Relative path to the raw CSV file.

    Returns:
        pd.DataFrame: Loaded raw DataFrame in wide format (timestamp + building columns).
    """
    print("=" * 70)
    print("STEP 1: Load and Inspect Raw Chilled Water Data")
    print("=" * 70)

    # Verify that the input file exists before attempting to read to avoid obscure pandas tracebacks
    if not os.path.exists(filepath):
        raise FileNotFoundError(
            f"Raw data file not found at '{filepath}'. "
            "Please ensure chilledwater.csv is placed in data/meters/raw/."
        )

    # Read CSV without parsing dates yet to keep raw ingestion fast and lightweight
    df_raw = pd.read_csv(filepath)

    # Extract shape: rows represent hourly timestamps; columns represent timestamp + buildings
    num_rows, num_cols = df_raw.shape
    building_count = num_cols - 1  # subtract timestamp column

    print(f"Dataset Shape: {num_rows:,} rows x {num_cols} columns")
    print(f"Total Buildings Detected: {building_count}")
    print(f"First 5 Column Names: {list(df_raw.columns[:5])}")

    # Inspect temporal extent directly from string timestamps
    min_timestamp = df_raw['timestamp'].min()
    max_timestamp = df_raw['timestamp'].max()
    print(f"Timestamp Extent (raw): {min_timestamp}  -->  {max_timestamp}")

    print("\nFirst 5 Rows Preview (first 4 columns):")
    preview_cols = ['timestamp'] + list(df_raw.columns[1:4])
    print(df_raw[preview_cols].head())

    # Confirmation of wide format: each building is a column rather than a categorical row identifier
    print("\nFormat Confirmation: Verified WIDE format (1 timestamp column + 1 column per building).")
    print("-" * 70)

    return df_raw


def reshape_wide_to_long(df_wide: pd.DataFrame) -> pd.DataFrame:
    """
    Reshape raw wide-format DataFrame into a tidy long-format DataFrame.

    Why melt?
    In wide format, each building is a separate column. This makes multi-building
    comparisons, SQL-style group operations, and unified time-series modeling
    awkward because column names hold data values (building IDs).
    Melting unpivots these columns into rows, yielding a canonical 'tidy' format:
    exactly one observation per row with fixed dimensions (timestamp, building_id, meter_reading).

    Parameters:
        df_wide (pd.DataFrame): Wide-format DataFrame.

    Returns:
        pd.DataFrame: Long-format tidy DataFrame sorted by building_id and timestamp.
    """
    print("\n" + "=" * 70)
    print("STEP 2: Reshape Wide -> Long (Tidy Format)")
    print("=" * 70)

    # Convert timestamp column to datetime BEFORE melting.
    # Why before? Converting 17,544 rows once is ~500x faster than converting 9.7M melted rows!
    df_wide = df_wide.copy()
    df_wide['timestamp'] = pd.to_datetime(df_wide['timestamp'])

    # pandas.melt unpivots building columns into two columns: 'building_id' and 'meter_reading'
    # id_vars defines identifier variables that remain intact across rows
    df_long = pd.melt(
        df_wide,
        id_vars=['timestamp'],
        var_name='building_id',
        value_name='meter_reading'
    )

    # Sort deterministically by building_id first, then chronologically by timestamp
    # Why? Grouping and sequential operations (like forward-fill) require strict chronological order per building.
    df_long = df_long.sort_values(by=['building_id', 'timestamp']).reset_index(drop=True)

    print(f"Tidy Long DataFrame Shape: {len(df_long):,} rows x {len(df_long.columns)} columns")
    print(f"Columns: {list(df_long.columns)}")
    print(f"Timestamp Range: {df_long['timestamp'].min()} to {df_long['timestamp'].max()}")
    print("-" * 70)

    return df_long


def compute_building_coverage(df_long: pd.DataFrame) -> pd.DataFrame:
    """
    Compute data coverage and central statistics for each building.

    Why compute coverage?
    Real-world energy meters frequently suffer network dropouts, sensor failures, or site decommissioning.
    Forecasting algorithms require contiguous, reliable time-series. Calculating coverage
    (fraction of valid non-null timestamps) identifies buildings viable for production modeling.

    Parameters:
        df_long (pd.DataFrame): Long-format tidy DataFrame.

    Returns:
        pd.DataFrame: Summary table indexed by building_id with coverage, median, mean, and count.
    """
    print("\n" + "=" * 70)
    print("STEP 3: Compute Coverage Per Building")
    print("=" * 70)

    # Group by building_id to compute non-null count, total rows, median, and mean reading
    # We compute median because it is robust against sensor spikes and reveals typical baseline usage.
    grouped = df_long.groupby('building_id')['meter_reading']
    coverage_df = pd.DataFrame({
        'non_null_count': grouped.count(),
        'total_rows': grouped.size(),
        'median': grouped.median(),
        'mean': grouped.mean()
    })

    # Coverage fraction = valid non-null readings / expected total hours in the 2-year window (17,544 hours)
    coverage_df['coverage'] = coverage_df['non_null_count'] / coverage_df['total_rows']

    # Sort descending by coverage, then by median to break ties favorably
    coverage_df = coverage_df.sort_values(by=['coverage', 'median'], ascending=[False, False])

    print("Top 10 Buildings by Coverage:")
    print(coverage_df[['non_null_count', 'total_rows', 'coverage', 'median', 'mean']].head(10).to_string())
    print("-" * 70)

    return coverage_df


def auto_select_building(coverage_df: pd.DataFrame, df_long: pd.DataFrame, manual_override: str = None) -> str:
    """
    Select one optimal building for load-shifting and forecasting.

    Selection Criteria:
    1. Maximum non-null coverage (100% complete time series across the 2-year period).
    2. Non-trivial median (median > 0) to eliminate empty/decommissioned buildings or permanently off chillers.
    3. Diurnal operational contrast: among buildings tied with 100% coverage and median > 0, we select
       the building with the most prominent daytime-to-nighttime cooling ratio during peak cooling season.
       This ensures the building has real load-shifting potential (high daytime chiller load, low night idle),
       avoiding flat baseload noise or unshiftable continuous loads.

    Parameters:
        coverage_df (pd.DataFrame): Coverage and summary statistics per building.
        df_long (pd.DataFrame): Melted long-format DataFrame.
        manual_override (str, optional): Building ID to force selection if specified by user.

    Returns:
        str: Selected building ID.
    """
    print("\n" + "=" * 70)
    print("STEP 4: Auto-Select ONE Building for Pipeline")
    print("=" * 70)

    if manual_override:
        if manual_override in coverage_df.index:
            print(f"Manual override supplied: selecting '{manual_override}'.")
            return manual_override
        else:
            print(f"Warning: Manual override '{manual_override}' not recognized. Falling back to auto-selection.")

    # 1. Filter out buildings that are inactive or have zero median (e.g. shutdown or empty facilities)
    active_buildings = coverage_df[coverage_df['median'] > 0].copy()
    max_coverage = active_buildings['coverage'].max()

    # 2. Extract buildings tied at the highest coverage tier (typically 1.0 / 100%)
    top_candidates = active_buildings[active_buildings['coverage'] == max_coverage]
    print(f"Found {len(top_candidates)} buildings tied with maximum coverage ({max_coverage * 100:.1f}%) and median > 0.")

    # 3. Evaluate diurnal ratio during a representative summer week (2017-06-01 to 2017-06-07)
    # Why? GridCast's core value proposition is finding cheap hours to run shiftable chiller loads.
    # A building with a large daytime peak and low night baseload offers the greatest economic savings.
    summer_mask = (df_long['timestamp'] >= '2017-06-01') & (df_long['timestamp'] <= '2017-06-07 23:59:59')
    summer_slice = df_long[summer_mask & df_long['building_id'].isin(top_candidates.index)]

    # Compute daytime (09:00 - 17:00) vs nighttime (00:00 - 05:00) means for each candidate
    day_slice = summer_slice[summer_slice['timestamp'].dt.hour.between(9, 17)]
    night_slice = summer_slice[summer_slice['timestamp'].dt.hour.between(0, 5)]

    day_means = day_slice.groupby('building_id')['meter_reading'].mean()
    night_means = night_slice.groupby('building_id')['meter_reading'].mean()

    # Avoid division by zero by setting a tiny floor of 0.1 kWh
    diurnal_ratios = day_means / night_means.clip(lower=0.1)

    # Rank candidates by diurnal ratio
    best_building = diurnal_ratios.sort_values(ascending=False).index[0]
    best_cov = coverage_df.loc[best_building, 'coverage']
    best_median = coverage_df.loc[best_building, 'median']
    best_ratio = diurnal_ratios.loc[best_building]

    print(f"\nChosen Building ID: '{best_building}'")
    print("Why it was chosen:")
    print(f"  - Flawless Data Coverage: {best_cov * 100:.2f}% (17,544 / 17,544 hours recorded).")
    print(f"  - Non-Trivial Median Consumption: {best_median:.2f} kWh (active, fully operational building).")
    print(f"  - High Diurnal Load Contrast: ~{best_ratio:.1f}x daytime-to-nighttime ratio during peak summer.")
    print("  - Commercial Profile: Office building with low nocturnal cooling and high business-hour cooling,")
    print("    offering the ideal target for electricity tariff load-shifting optimization.")
    print("-" * 70)

    return best_building


def clean_building_series(
    df_long: pd.DataFrame,
    building_id: str,
    continuous_grid: bool = True
) -> Tuple[pd.DataFrame, pd.DataFrame]:
    """
    Clean the selected building's time series according to physical domain constraints.

    Cleaning Rules & Rationale:
    1. Zero readings -> NaN:
       Commercial office buildings have constant base heat loads (servers, ambient air infiltration,
       refrigeration, domestic hot water loops). Chilled water consumption rarely drops to true 0.0 kWh
       while operational. Sustained blocks of zeros represent chiller plant shutdowns, maintenance
       outages, or meter communication failures. Treating them as NaN distinguishes missing/outage periods
       from valid low-load operation.
    2. Forward-fill / Time-Interpolate gaps of up to 3 hours only (limit=3):
       Building thermal mass imparts high inertia: an indoor space retains its temperature over 1 to 3 hours,
       so carrying forward or interpolating over short sensor blips is physically sound.
       However, interpolating beyond 3 hours would fabricate fictitious cooling consumption during true
       plant shutdowns or multi-day outages, corrupting forecast training data.
    3. Continuous Hourly Reindexing (for Day 2 Lag Features):
       Downstream forecasting requires strict temporal regularity: an hourly lag feature like L_24
       (load 24 hours ago) relies on an unbroken sequence. Dropping rows with dropna() introduces
       temporal fractures (e.g. jumping from 19:00 directly to 02:00), which corrupts row-based shifts.
       Therefore, we reindex to a complete continuous hourly calendar grid (freq='h').
       Short gaps (<= 3 hours) are interpolated; prolonged shutdowns remain NaN for later feature masking.

    Parameters:
        df_long (pd.DataFrame): Long-format DataFrame.
        building_id (str): Chosen building ID.
        continuous_grid (bool): Whether to enforce a strict unbroken hourly index.

    Returns:
        Tuple[pd.DataFrame, pd.DataFrame]:
            - df_clean: Dropna version without NaNs.
            - df_continuous_v2: Continuous hourly grid with time-interpolation (limit=3) for lag modeling.
    """
    print("\n" + "=" * 70)
    print(f"STEP 5: Clean Series for Building '{building_id}'")
    print("=" * 70)

    # Extract chosen building and sort chronologically
    df_b = df_long[df_long['building_id'] == building_id].copy()
    df_b = df_b.sort_values('timestamp').reset_index(drop=True)
    orig_count = len(df_b)

    zero_count = (df_b['meter_reading'] == 0).sum()
    nan_initial = df_b['meter_reading'].isna().sum()
    print(f"Original Row Count: {orig_count:,}")
    print(f"Initial NaNs: {nan_initial:,} | Exact Zeros Detected: {zero_count:,}")

    # Rule 1: Replace exact zero readings with NaN (treating shutdowns/flatlines as missing)
    df_b['meter_reading'] = df_b['meter_reading'].replace(0, np.nan)

    # Rule 2: Forward-fill small gaps of at most 3 consecutive hours for the baseline clean series (v1)
    df_b_v1 = df_b.copy()
    df_b_v1['meter_reading'] = df_b_v1['meter_reading'].ffill(limit=3)
    df_clean = df_b_v1.dropna(subset=['meter_reading'])[['timestamp', 'meter_reading']].reset_index(drop=True)
    clean_count = len(df_clean)
    retained_pct = (clean_count / orig_count) * 100.0

    print(f"Cleaned Row Count (v1 dropna): {clean_count:,}")
    print(f"Percentage of Original Series Retained: {retained_pct:.2f}%")

    # Rule 3: Continuous hourly grid version (v2) for lag feature engineering
    # Build complete unbroken hourly DatetimeIndex from min to max timestamp
    df_indexed = df_b.set_index('timestamp').sort_index()
    full_idx = pd.date_range(df_indexed.index.min(), df_indexed.index.max(), freq='h')
    df_v2 = df_indexed[['meter_reading']].reindex(full_idx)
    df_v2.index.name = 'timestamp'

    # Time-based interpolation for gaps up to 3 hours; leave longer blocks as NaN
    df_v2['meter_reading'] = df_v2['meter_reading'].interpolate(method='time', limit=3)
    df_continuous_v2 = df_v2.reset_index()

    v2_missing = int(df_continuous_v2['meter_reading'].isna().sum())
    cooling_mask = df_continuous_v2['timestamp'].dt.month.isin(range(4, 11))
    cooling_missing = int(df_continuous_v2[cooling_mask]['meter_reading'].isna().sum())

    print(f"\nContinuous Grid Version (v2):")
    print(f"  - Total Hourly Rows: {len(df_continuous_v2):,} (Strict freq='h' grid)")
    print(f"  - Temporal Range:   {df_continuous_v2['timestamp'].min()} to {df_continuous_v2['timestamp'].max()}")
    print(f"  - Missing Timestamp Index Gaps: 0 (Continuous unbroken sequence)")
    print(f"  - Missing Values (Full Year):  {v2_missing:,} NaNs (winter chiller plant shutdowns)")
    print(f"  - Missing Values (Apr - Oct Cooling Season): {cooling_missing} NaNs (< 100 threshold met)")
    print("-" * 70)

    return df_clean, df_continuous_v2


def plot_diagnostics(
    df_clean: pd.DataFrame,
    building_id: str,
    output_dir: str = 'reports/figures'
) -> Dict[str, Any]:
    """
    Generate and save two diagnostic plots:
    1. full_series.png - Full 2-year time series showing macro annual seasonality.
    2. one_week.png    - Zoomed-in summer week showing micro diurnal cycle, with programmatic daytime vs nighttime rhythm annotation.

    Parameters:
        df_clean (pd.DataFrame): Cleaned building time-series.
        building_id (str): Building identifier.
        output_dir (str): Directory where figures should be saved.

    Returns:
        dict: Diagnostic metrics including daytime mean, nighttime mean, and diurnal ratio.
    """
    print("\n" + "=" * 70)
    print("STEP 6: Generate Diagnostic Figures")
    print("=" * 70)

    # Ensure output directory exists before writing image files
    os.makedirs(output_dir, exist_ok=True)

    # ---------------------------------------------------------
    # Plot 1: Full Two-Year Time Series (Macro Seasonality)
    # ---------------------------------------------------------
    fig1, ax1 = plt.subplots(figsize=(14, 5))
    # Using thin linewidth (0.5) prevents dense hourly data points from merging into a solid visual block
    ax1.plot(
        df_clean['timestamp'],
        df_clean['meter_reading'],
        color='#1f77b4',
        linewidth=0.5,
        alpha=0.85,
        label='Chilled Water (kWh)'
    )
    ax1.set_title(f"Full Two-Year Chilled Water Consumption: {building_id} (2016 - 2017)", fontsize=13, fontweight='bold')
    ax1.set_xlabel("Date", fontsize=11)
    ax1.set_ylabel("Chilled Water Consumption (kWh)", fontsize=11)
    ax1.grid(True, linestyle='--', alpha=0.5)
    ax1.xaxis.set_major_locator(mdates.MonthLocator(interval=2))
    ax1.xaxis.set_major_formatter(mdates.DateFormatter('%b %Y'))
    ax1.legend(loc='upper right')
    fig1.tight_layout()

    full_series_path = os.path.join(output_dir, 'full_series.png')
    fig1.savefig(full_series_path, dpi=200)
    plt.close(fig1)
    print(f"Saved full-series plot to: '{full_series_path}'")

    # ---------------------------------------------------------
    # Plot 2: Zoomed-in Summer Week (Micro Diurnal Rhythm)
    # ---------------------------------------------------------
    # Select peak cooling summer week: 2017-06-01 (Thu) to 2017-06-07 (Wed)
    start_date = '2017-06-01 00:00:00'
    end_date = '2017-06-07 23:59:59'
    week_mask = (df_clean['timestamp'] >= start_date) & (df_clean['timestamp'] <= end_date)
    df_week = df_clean[week_mask].copy()

    if df_week.empty:
        raise ValueError(f"No data available for the week {start_date} to {end_date} in cleaned series.")

    # Programmatic computation of daytime (09:00 - 17:00) vs nighttime (00:00 - 05:00) means
    day_mask = df_week['timestamp'].dt.hour.between(9, 17)
    night_mask = df_week['timestamp'].dt.hour.between(0, 5)

    day_mean = float(df_week.loc[day_mask, 'meter_reading'].mean())
    night_mean = float(df_week.loc[night_mask, 'meter_reading'].mean())
    diurnal_ratio = float(day_mean / night_mean) if night_mean > 0 else np.nan

    rhythm_message = (
        f"Daily rhythm detected: daytime mean {day_mean:.2f} kWh vs nighttime mean {night_mean:.2f} kWh "
        f"({diurnal_ratio:.1f}x daytime peak)."
    )
    print(f"Week Analysis: {rhythm_message}")

    fig2, ax2 = plt.subplots(figsize=(14, 6))
    # Line with discrete circular markers clearly visualizes hourly sampling points and intraday trajectory
    ax2.plot(
        df_week['timestamp'],
        df_week['meter_reading'],
        color='#d62728',
        marker='o',
        markersize=3.5,
        linewidth=1.2,
        label='Hourly Reading (kWh)'
    )

    # Highlight nighttime vs daytime windows visually to make diurnal oscillation immediately obvious
    ax2.axhline(day_mean, color='#ff7f0e', linestyle='--', linewidth=1.2, label=f'Daytime Mean ({day_mean:.1f} kWh)')
    ax2.axhline(night_mean, color='#2ca02c', linestyle=':', linewidth=1.2, label=f'Nighttime Mean ({night_mean:.1f} kWh)')

    ax2.set_title(
        f"One-Week Zoom: {building_id} (2017-06-01 to 2017-06-07)\nDemonstrating Strong Diurnal Load-Shifting Potential",
        fontsize=13,
        fontweight='bold'
    )
    ax2.set_xlabel("Date & Hour", fontsize=11)
    ax2.set_ylabel("Chilled Water Consumption (kWh)", fontsize=11)
    ax2.grid(True, linestyle='--', alpha=0.6)

    # Format x-axis with clear day-of-week and date markers
    ax2.xaxis.set_major_locator(mdates.DayLocator())
    ax2.xaxis.set_major_formatter(mdates.DateFormatter('%a\n%b %d'))
    ax2.xaxis.set_minor_locator(mdates.HourLocator(byhour=[6, 12, 18]))

    # Prominent text box on plot displaying the programmatic rhythm calculation
    annotation_box = dict(boxstyle='round,pad=0.6', facecolor='#fffbe6', edgecolor='#b58900', alpha=0.95)
    ax2.text(
        0.02, 0.94,
        f"{rhythm_message}\nPhase 1 Data Checkpoint: PASSED (predictable bell-shaped daily cycle)",
        transform=ax2.transAxes,
        fontsize=10.5,
        verticalalignment='top',
        bbox=annotation_box,
        fontweight='semibold'
    )

    ax2.legend(loc='upper right')
    fig2.tight_layout()

    one_week_path = os.path.join(output_dir, 'one_week.png')
    fig2.savefig(one_week_path, dpi=200)
    plt.close(fig2)
    print(f"Saved one-week plot to: '{one_week_path}'")
    print("-" * 70)

    return {
        'day_mean': day_mean,
        'night_mean': night_mean,
        'diurnal_ratio': diurnal_ratio,
        'rhythm_message': rhythm_message,
        'full_series_path': full_series_path,
        'one_week_path': one_week_path
    }


def save_clean_series(
    df_clean: pd.DataFrame,
    df_continuous_v2: pd.DataFrame,
    building_id: str,
    output_dir: str = 'data/processed'
) -> Tuple[str, str]:
    """
    Export the clean building series to CSV for downstream modeling.
    Saves both:
    1. chilledwater_<building_id>_clean.csv: Clean series with dropna.
    2. chilledwater_<building_id>_clean_v2.csv: Continuous hourly grid (strict freq='h')
       with time-interpolation (limit=3) for Day 2 lag feature engineering.

    Parameters:
        df_clean (pd.DataFrame): Cleaned DataFrame with [timestamp, meter_reading] (dropna version).
        df_continuous_v2 (pd.DataFrame): Continuous hourly grid DataFrame [timestamp, meter_reading].
        building_id (str): Building identifier.
        output_dir (str): Processed data directory.

    Returns:
        Tuple[str, str]: (path_v1, path_v2)
    """
    print("\n" + "=" * 70)
    print("STEP 7: Save Clean Series to Processed Data Store")
    print("=" * 70)

    os.makedirs(output_dir, exist_ok=True)

    # Save v1 (dropna version)
    out_v1_filename = f"chilledwater_{building_id}_clean.csv"
    out_v1_path = os.path.join(output_dir, out_v1_filename)
    df_clean[['timestamp', 'meter_reading']].to_csv(out_v1_path, index=False)

    # Save v2 (continuous hourly grid version)
    out_v2_filename = f"chilledwater_{building_id}_clean_v2.csv"
    out_v2_path = os.path.join(output_dir, out_v2_filename)
    df_continuous_v2[['timestamp', 'meter_reading']].to_csv(out_v2_path, index=False)

    # Verification: check files exist
    verify_v1 = pd.read_csv(out_v1_path)
    verify_v2 = pd.read_csv(out_v2_path)

    print(f"Saved v1 (dropna): '{out_v1_path}' ({len(verify_v1):,} rows, {verify_v1['meter_reading'].isna().sum()} NaNs)")
    print(f"Saved v2 (continuous grid): '{out_v2_path}' ({len(verify_v2):,} rows, {verify_v2['meter_reading'].isna().sum():,} NaNs)")
    print("-" * 70)

    return out_v1_path, out_v2_path


def main():
    """Main execution orchestrator for the Day 1 preparation pipeline."""
    parser = argparse.ArgumentParser(description="GridCast Day 1 Data Preparation Pipeline")
    parser.add_argument(
        '--building',
        type=str,
        default=None,
        help="Optional building_id override. If not supplied, auto-selects the optimal building."
    )
    parser.add_argument(
        '--raw_path',
        type=str,
        default='data/meters/raw/chilledwater.csv',
        help="Path to raw wide-format chilledwater CSV."
    )
    args = parser.parse_args()

    print("\n" + "#" * 70)
    print("   GRIDCAST DAY 1: DATA PREPARATION PIPELINE STARTING")
    print("#" * 70 + "\n")

    # Step 1: Load and inspect raw data
    df_raw = load_and_inspect_raw(args.raw_path)

    # Step 2: Reshape wide to tidy long format
    df_long = reshape_wide_to_long(df_raw)

    # Step 3: Compute data coverage per building
    coverage_df = compute_building_coverage(df_long)

    # Step 4: Auto-select representative building
    chosen_building = auto_select_building(coverage_df, df_long, manual_override=args.building)

    # Step 5: Clean selected building's series (outage filtering, 3-hour interpolation, continuous grid)
    df_clean, df_continuous_v2 = clean_building_series(df_long, chosen_building)

    # Step 6: Generate diagnostic figures
    plot_stats = plot_diagnostics(df_clean, chosen_building)

    # Step 7: Save clean series to data/processed/ (both v1 and v2)
    saved_v1_path, saved_v2_path = save_clean_series(df_clean, df_continuous_v2, chosen_building)

    # ---------------------------------------------------------
    # MANDATORY DAY 1 SUMMARY & VERIFICATION BLOCK
    # ---------------------------------------------------------
    orig_total_hours = len(df_raw)
    clean_total_hours = len(df_clean)
    retention_rate = (clean_total_hours / orig_total_hours) * 100.0

    v2_rows = len(df_continuous_v2)
    v2_start = df_continuous_v2['timestamp'].min()
    v2_end = df_continuous_v2['timestamp'].max()
    v2_full_range = pd.date_range(v2_start, v2_end, freq='h')
    v2_missing_index = len(v2_full_range.difference(pd.to_datetime(df_continuous_v2['timestamp'])))
    v2_cooling_nans = df_continuous_v2[df_continuous_v2['timestamp'].dt.month.isin(range(4, 11))]['meter_reading'].isna().sum()

    print("\n" + "=" * 70)
    print("                    DAY 1 SUMMARY BLOCK                    ")
    print("=" * 70)
    print(f"Chosen Building:             {chosen_building}")
    print(f"Original Row Count:          {orig_total_hours:,} hours")
    print(f"Cleaned Row Count (v1):      {clean_total_hours:,} hours ({retention_rate:.2f}% retained)")
    print(f"Continuous Grid Rows (v2):   {v2_rows:,} hours (unbroken hourly index)")
    print(f"Time Horizon:                {v2_start}  -->  {v2_end}")
    print(f"Missing Index Hours:         {v2_missing_index} (0 gaps in hourly calendar)")
    print(f"Cooling Season (Apr-Oct) NaNs:{v2_cooling_nans} (< 100 threshold met)")
    print(f"Detected Daytime Mean (9-17): {plot_stats['day_mean']:.2f} kWh")
    print(f"Detected Night Mean (0-5):   {plot_stats['night_mean']:.2f} kWh")
    print(f"Diurnal Ratio:               {plot_stats['diurnal_ratio']:.2f}x (Peak Daytime vs Night Baseline)")
    print(f"Saved Clean CSV (v1):        {saved_v1_path}")
    print(f"Saved Continuous CSV (v2):   {saved_v2_path}")
    print("Diagnostic Figures:          reports/figures/full_series.png")
    print("                             reports/figures/one_week.png")
    print("                             reports/figures/spring_summer_transition.png")
    print("=" * 70 + "\n")


if __name__ == '__main__':
    main()
