"""
Pydantic schemas and data validation models for GridCast FastAPI service.
"""

from typing import Any, Dict, List, Optional
from pydantic import BaseModel, Field


class HealthResponse(BaseModel):
    """System health and model readiness response schema."""
    status: str = Field(..., description="API operational status ('ok')")
    model_loaded: bool = Field(..., description="Flag indicating if LightGBM model is cached in memory")
    features_count: int = Field(..., description="Number of model feature columns (17)")
    tariff_rows: int = Field(..., description="Number of rows in the loaded ToU tariff table (24)")


class PeriodDetail(BaseModel):
    """Breakdown of hours and tariff rate for a specific billing period."""
    hours: List[int] = Field(..., description="List of hour indices belonging to this period")
    rate: float = Field(..., description="Tariff rate in ₹ per kWh")


class TariffResponse(BaseModel):
    """Complete 24-hour Time-of-Use (ToU) tariff schedule schema."""
    hours: List[int] = Field(..., description="Hourly index from 0 to 23")
    rates: List[float] = Field(..., description="Electricity rate in ₹ per kWh for each hour")
    periods: List[str] = Field(..., description="Period classification ('offpeak', 'normal', 'peak')")
    period_summary: Dict[str, PeriodDetail] = Field(..., description="Aggregated period blocks with hour lists and rates")


class ForecastSummary(BaseModel):
    """Statistical summary of 24-hour load predictions."""
    min: float = Field(..., description="Minimum hourly predicted load in kWh")
    max: float = Field(..., description="Maximum hourly predicted load in kWh")
    mean: float = Field(..., description="Mean hourly predicted load in kWh")
    total: float = Field(..., description="Total 24-hour forecasted consumption in kWh")


class ForecastResponse(BaseModel):
    """24-hour day-ahead load forecast response schema."""
    date: str = Field(..., description="Target forecast date in YYYY-MM-DD format")
    hours: List[int] = Field(..., description="List of hours (0-23)")
    predicted_kwh: List[float] = Field(..., description="Predicted hourly consumption in kWh")
    summary: ForecastSummary = Field(..., description="Statistical metrics of the forecast")


class ShiftableAsset(BaseModel):
    """Configuration for an individual shiftable energy asset."""
    name: str = Field(..., description="Asset identifier, e.g. 'Chiller Pre-cooling' or 'EV Fleet Charging'")
    total_kwh: float = Field(..., description="Total energy requirement in kWh")
    max_rate: float = Field(..., description="Maximum power rate in kW or kWh/h")


class AssetScheduleResult(BaseModel):
    """Optimized schedule and cost metrics for a single shiftable asset."""
    name: str = Field(..., description="Asset identifier")
    optimized_hours: List[int] = Field(..., description="Active hours selected by optimizer")
    optimized_cost_inr: float = Field(..., description="Optimal operating cost in ₹")
    optimized_kwh_per_hour: Optional[Dict[str, float]] = Field(default=None, description="Energy allocated per active hour in kWh")
    baseline_hours: Optional[List[int]] = Field(default=None, description="Active hours in naive peak baseline schedule")
    baseline_cost_inr: Optional[float] = Field(default=None, description="Cost under naive peak baseline schedule in ₹")
    savings_inr: Optional[float] = Field(default=None, description="Cost savings for this asset in ₹")
    savings_pct: Optional[float] = Field(default=None, description="Percentage cost reduction for this asset")


class OptimizeRequest(BaseModel):
    """Request payload for multi-asset load shifting optimization."""
    date: str = Field(default="2017-08-01", description="Target forecast date (YYYY-MM-DD)")
    assets: Optional[List[ShiftableAsset]] = Field(default=None, description="List of shiftable assets to co-optimize")
    window_start_hour: int = Field(default=8, description="Earliest permissible operating hour (inclusive, 0-23)")
    window_end_hour: int = Field(default=21, description="Latest permissible operating hour (inclusive, 0-23)")
    peak_cap_kwh: float = Field(default=950.0, description="Maximum allowable combined building load to avoid demand spikes (kWh)")
    shiftable_total_kwh: Optional[float] = Field(default=None, description="Legacy single-asset total energy (kWh)")
    shiftable_max_kwh_per_hour: Optional[float] = Field(default=None, description="Legacy single-asset max rate (kWh/h)")


class OptimizeResponse(BaseModel):
    """Response schema for multi-asset load shifting schedule and cost savings."""
    status: str = Field(..., description="Solver termination status ('OPTIMAL')")
    total_savings_inr: float = Field(..., description="Total direct electricity cost savings across all assets (₹)")
    total_savings_pct: float = Field(..., description="Total percentage cost reduction across all assets")
    assets: List[AssetScheduleResult] = Field(default_factory=list, description="Schedule and cost breakdown per asset")
    baseline_cost_inr: float = Field(..., description="Total cost under unoptimized baseline schedule across all assets (₹)")
    optimized_cost_inr: float = Field(..., description="Total cost under optimal schedule across all assets (₹)")
    peak_combined_load: float = Field(..., description="Maximum combined hourly load (forecast + all active assets) in kWh")
    # Backwards compatibility fields for single-asset consumers
    savings_inr: Optional[float] = Field(default=None, description="Alias for total_savings_inr")
    savings_pct: Optional[float] = Field(default=None, description="Alias for total_savings_pct")
    optimized_hours: Optional[List[int]] = Field(default=None, description="Optimized hours for primary asset")
    optimized_kwh_per_hour: Optional[Dict[str, float]] = Field(default=None, description="Energy per hour for primary asset")
    baseline_hours: Optional[List[int]] = Field(default=None, description="Baseline hours for primary asset")


class PortfolioResponse(BaseModel):
    """Dashboard headline and annualized portfolio impact response schema."""
    building: str = Field(..., description="Building identifier")
    model_wmape_test: float = Field(..., description="Test set WMAPE (%) of the forecaster")
    sample_date: str = Field(..., description="Representative benchmark date")
    sample_forecast_total_kwh: float = Field(..., description="Total forecasted load on benchmark date in kWh")
    sample_savings_inr: float = Field(..., description="Daily cost savings on benchmark date in ₹")
    sample_savings_pct: float = Field(..., description="Daily percentage savings on benchmark date")
    annualized_savings_estimate_inr: float = Field(..., description="Illustrative 365-day annualized cost savings in ₹")


class BuildingMetadata(BaseModel):
    """Architectural metadata for an unseen building."""
    primaryspaceusage: str = Field(default="Office", description="Primary space usage type (e.g. Office, Education)")
    sqm: float = Field(default=8500.0, description="Total floor area in square meters")
    site_id: str = Field(default="Hog", description="Climate site / region identifier")
    numberoffloors: Optional[float] = Field(default=3.0, description="Number of building floors")


class HourlyWeather(BaseModel):
    """Hourly weather inputs for zero-shot forecasting."""
    hour: int = Field(..., ge=0, le=23, description="Hour index from 0 to 23")
    airTemperature: float = Field(..., description="Outdoor air temperature in °C")
    dewTemperature: Optional[float] = Field(default=12.0, description="Outdoor dew point temperature in °C")


class PredictUnseenRequest(BaseModel):
    """Zero-shot load forecasting and optimization request for a novel building."""
    building_metadata: BuildingMetadata = Field(..., description="Building architectural parameters")
    weather_forecast: List[HourlyWeather] = Field(..., description="24 hourly weather predictions")
    date: Optional[str] = Field(default="2024-07-15", description="Target calendar date (YYYY-MM-DD)")
    shiftable_total_kwh: Optional[float] = Field(default=200.0, description="Total shiftable energy in kWh")
    shiftable_max_kwh_per_hour: Optional[float] = Field(default=50.0, description="Maximum power per hour in kWh/h")
    window_start_hour: Optional[int] = Field(default=8, description="Earliest hour of shiftable window (0-23)")
    window_end_hour: Optional[int] = Field(default=21, description="Latest hour of shiftable window (0-23)")
    peak_cap_kwh: Optional[float] = Field(default=0.0, description="Optional peak demand cap (kWh). If <= 0, automatically computed.")
    assets: Optional[List[ShiftableAsset]] = Field(default=None, description="Optional list of shiftable assets")
    shiftable_load: Optional[Dict[str, Any]] = Field(default=None, description="Optional nested shiftable load parameters")


class PredictUnseenResponse(BaseModel):
    """Response containing zero-shot forecast and optimal load shifting schedule."""
    building_metadata: BuildingMetadata
    hours: List[int]
    predicted_kwh: List[float]
    summary: ForecastSummary
    optimization: OptimizeResponse


class MetadataOptionsResponse(BaseModel):
    """Available building metadata and site choices for user interfaces."""
    primaryspaceusage_options: List[str]
    site_id_options: List[str]
    default_sqm: float
    default_floors: int

