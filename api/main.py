"""
GridCast FastAPI Application.
=============================
Serves building load forecasts and ToU chiller optimization schedules.
Endpoints:
  - GET  /health
  - GET  /api/tariff
  - GET  /api/forecast/{date}
  - POST /api/optimize
  - GET  /api/portfolio
"""

import json
import os
import threading
from typing import Any, Dict, List

import joblib
import numpy as np
import pandas as pd
from fastapi import FastAPI, HTTPException, status
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, JSONResponse
from fastapi.staticfiles import StaticFiles

from api.database import (
    create_building,
    delete_building,
    get_all_buildings,
    get_building_by_id,
    get_portfolio_summary,
    init_db,
    update_building,
)
from api.optimizer import solve_schedule
from api.weather import get_hourly_weather
from api.schemas import (
    BuildingCreate,
    BuildingMetadata,
    BuildingResponse,
    BuildingUpdate,
    ForecastResponse,
    ForecastSummary,
    HealthResponse,
    HourlyWeather,
    MetadataOptionsResponse,
    OptimizeRequest,
    OptimizeResponse,
    PeriodDetail,
    PortfolioResponse,
    PortfolioSummary,
    PredictUnseenRequest,
    PredictUnseenResponse,
    TariffResponse,
    WeatherForecastItem,
)

app = FastAPI(
    title="GridCast API",
    description="Building Load Forecasting & Time-of-Use Chiller Optimization API",
    version="1.0.0",
)

# CORS middleware allowing all local development origins (Vite, React, curl, IPv4 and IPv6)
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=False,
    allow_methods=["*"],
    allow_headers=["*"],
)


_artifacts_lock = threading.Lock()


def load_application_artifacts(app_instance: FastAPI) -> None:
    """
    Load model, schema, tariff table, and feature store into app.state.
    Thread-safe and idempotent so concurrent requests or background warmup
    never duplicate ML model memory.
    """
    if getattr(app_instance.state, "artifacts_loaded", False):
        return

    with _artifacts_lock:
        if getattr(app_instance.state, "artifacts_loaded", False):
            return

        model_path = os.path.join("models", "lightgbm_forecaster.pkl")
        schema_path = os.path.join("models", "feature_columns.json")
        tariff_path = os.path.join("data", "tariff_india_toU.csv")
        parquet_path = os.path.join("data", "processed", "features_Hog_office_Bryan.parquet")

        # Load frozen Day 2 LightGBM model
        app_instance.state.model = joblib.load(model_path)

        # Load 17-feature schema
        with open(schema_path, "r") as f:
            app_instance.state.feature_columns = json.load(f)

        # Load 24-hour ToU tariff
        app_instance.state.tariff = pd.read_csv(tariff_path)

        # Load feature store
        df_features = pd.read_parquet(parquet_path)
        df_features["timestamp"] = pd.to_datetime(df_features["timestamp"])
        app_instance.state.features_df = df_features

        # Load Global Building-Aware Zero-Shot Model & Schema if available
        global_model_path = os.path.join("models", "global_lightgbm_model.pkl")
        global_schema_path = os.path.join("models", "global_feature_columns.json")
        metadata_ref_path = os.path.join("models", "metadata_reference.json")

        if os.path.exists(global_model_path):
            app_instance.state.global_model = joblib.load(global_model_path)
        if os.path.exists(global_schema_path):
            with open(global_schema_path, "r") as f:
                app_instance.state.global_schema = json.load(f)
        if os.path.exists(metadata_ref_path):
            with open(metadata_ref_path, "r") as f:
                app_instance.state.metadata_ref = json.load(f)

        app_instance.state.artifacts_loaded = True


@app.on_event("startup")
def startup_event() -> None:
    """FastAPI startup lifecycle hook: initialize DB immediately and warm ML models in background."""
    init_db()
    # Warm models in a background thread so Uvicorn binds $PORT immediately without
    # triggering Render 502 proxy timeouts during cold starts.
    threading.Thread(
        target=load_application_artifacts,
        args=(app,),
        daemon=True,
    ).start()


def get_day_forecast(target_date: str) -> Dict[str, Any]:
    """
    Generate 24-hour load predictions for a specified date.

    Parameters:
        target_date (str): Date in YYYY-MM-DD format.

    Returns:
        Dict[str, Any]: Forecast dictionary with hours, predictions, and summary statistics.

    Raises:
        HTTPException: 404 if date does not have exactly 24 hourly rows.
    """
    df = getattr(app.state, "features_df", None)
    model = getattr(app.state, "model", None)
    feature_cols = getattr(app.state, "feature_columns", None)

    # Fallback loader if accessed before startup event (e.g. in test fixtures)
    if df is None or model is None or feature_cols is None:
        load_application_artifacts(app)
        df = app.state.features_df
        model = app.state.model
        feature_cols = app.state.feature_columns

    day_rows = df[df["timestamp"].dt.date.astype(str) == target_date].sort_values("timestamp")

    if len(day_rows) != 24:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail={
                "error": "date not available",
                "available_range": "2017-07-01 to 2017-11-14",
            },
        )

    preds = model.predict(day_rows[feature_cols])
    preds_rounded = [float(round(p, 2)) for p in preds]

    total_kwh = float(round(float(np.sum(preds)), 2))
    min_kwh = float(round(float(np.min(preds)), 2))
    max_kwh = float(round(float(np.max(preds)), 2))
    mean_kwh = float(round(float(np.mean(preds)), 2))

    return {
        "date": target_date,
        "hours": list(range(24)),
        "predicted_kwh": preds_rounded,
        "summary": {
            "min": min_kwh,
            "max": max_kwh,
            "mean": mean_kwh,
            "total": total_kwh,
        },
    }


@app.api_route("/ping", methods=["GET", "HEAD"], tags=["Diagnostics"])
def ping() -> Dict[str, str]:
    """Instant lightweight keep-alive probe for uptime monitors (zero ML blocking)."""
    return {"status": "ok"}


@app.api_route("/health", methods=["GET", "HEAD"], response_model=HealthResponse, tags=["Diagnostics"])
def health_check() -> HealthResponse:
    """Return system readiness, cached model status, and tariff metadata."""
    if not hasattr(app.state, "model") or app.state.model is None:
        load_application_artifacts(app)

    return HealthResponse(
        status="ok",
        model_loaded=hasattr(app.state, "model") and app.state.model is not None,
        features_count=len(getattr(app.state, "feature_columns", [])),
        tariff_rows=len(getattr(app.state, "tariff", [])),
    )


@app.get("/api/tariff", response_model=TariffResponse, tags=["Tariff"])
def get_tariff() -> TariffResponse:
    """Retrieve 24-hour Time-of-Use (ToU) electricity tariff schedule."""
    if not hasattr(app.state, "tariff") or app.state.tariff is None:
        load_application_artifacts(app)

    df_tariff = app.state.tariff
    hours = df_tariff["hour"].tolist()
    rates = df_tariff["rate_per_kwh"].tolist()
    periods = df_tariff["period"].tolist()

    period_summary: Dict[str, PeriodDetail] = {}
    for period_name in ["offpeak", "normal", "peak"]:
        p_sub = df_tariff[df_tariff["period"] == period_name]
        if not p_sub.empty:
            period_summary[period_name] = PeriodDetail(
                hours=p_sub["hour"].tolist(),
                rate=float(p_sub["rate_per_kwh"].iloc[0]),
            )

    return TariffResponse(
        hours=hours,
        rates=rates,
        periods=periods,
        period_summary=period_summary,
    )


@app.get(
    "/api/forecast/{date}",
    response_model=ForecastResponse,
    tags=["Forecasting"],
    responses={
        404: {
            "description": "Date not available in dataset",
            "content": {
                "application/json": {
                    "example": {
                        "error": "date not available",
                        "available_range": "2017-07-01 to 2017-11-14",
                    }
                }
            },
        }
    },
)
def get_forecast(date: str) -> Any:
    """Generate and return 24-hour day-ahead building chilled-water load forecast."""
    try:
        forecast_data = get_day_forecast(date)
    except HTTPException as e:
        return JSONResponse(status_code=e.status_code, content=e.detail)

    return ForecastResponse(
        date=forecast_data["date"],
        hours=forecast_data["hours"],
        predicted_kwh=forecast_data["predicted_kwh"],
        summary=ForecastSummary(**forecast_data["summary"]),
    )


@app.get(
    "/api/weather/forecast",
    response_model=List[WeatherForecastItem],
    tags=["Weather"],
    summary="Fetch real-time 24-hour weather forecast via Open-Meteo",
    responses={
        502: {"description": "Upstream weather service connection failure"}
    },
)
async def get_weather_forecast(latitude: float = 12.9716, longitude: float = 77.5946) -> Any:
    """
    Fetch real-time 24-hour outdoor air and dew point temperatures for the next day
    from Open-Meteo public API without requiring an API key.
    Default coordinates are for Bengaluru, India (12.9716° N, 77.5946° E).
    """
    try:
        weather_data = await get_hourly_weather(lat=latitude, lon=longitude)
        return weather_data
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail=f"Failed to fetch live weather from Open-Meteo: {str(exc)}",
        )


@app.post(
    "/api/optimize",
    response_model=OptimizeResponse,
    tags=["Optimization"],
    responses={
        404: {
            "description": "Date not available in feature store",
            "content": {
                "application/json": {
                    "example": {
                        "error": "date not available",
                        "available_range": "2017-07-01 to 2017-11-14",
                    }
                }
            },
        },
        422: {
            "description": "Optimization problem infeasible under given constraints",
            "content": {
                "application/json": {
                    "example": {
                        "error": "no valid schedule",
                        "reason": "Operating window is shorter than required block duration",
                    }
                }
            },
        },
    },
)
def optimize_schedule(request: OptimizeRequest) -> Any:
    """
    Optimize shiftable cooling load schedule under ToU tariff and peak capacity limit.
    """
    if not hasattr(app.state, "tariff") or app.state.tariff is None:
        load_application_artifacts(app)

    try:
        forecast_data = get_day_forecast(request.date)
    except HTTPException as e:
        return JSONResponse(status_code=e.status_code, content=e.detail)

    assets_list = None
    if request.assets:
        assets_list = [a.model_dump() for a in request.assets]
    elif request.shiftable_total_kwh is not None and (request.max_rate_kw is not None or request.shiftable_max_kwh_per_hour is not None):
        mr = request.max_rate_kw if request.max_rate_kw is not None else request.shiftable_max_kwh_per_hour
        assets_list = [{
            "name": "Chiller Pre-cooling",
            "total_kwh": float(request.shiftable_total_kwh),
            "max_rate_kw": float(mr),
            "max_rate": float(mr),
        }]

    peak_cap = request.peak_cap_kw if request.peak_cap_kw is not None else (request.peak_cap_kwh if request.peak_cap_kwh is not None else 950.0)

    result = solve_schedule(
        forecast_kwh=forecast_data["predicted_kwh"],
        tariff=app.state.tariff,
        assets=assets_list,
        window_start=request.window_start_hour,
        window_end=request.window_end_hour,
        peak_cap_kw=peak_cap,
    )

    if result.get("status") == "INFEASIBLE":
        return JSONResponse(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            content={
                "error": result.get("error", "no valid schedule"),
                "reason": result.get("reason", "unknown constraint violation"),
            },
        )

    return OptimizeResponse(**result)


@app.get("/api/portfolio", response_model=PortfolioResponse, tags=["Portfolio"])
def get_portfolio() -> PortfolioResponse:
    """
    Summary headline statistics and annualized savings projection for the building.
    """
    sample_savings_inr = 400.00
    # 365-day extrapolation is illustrative; real annual savings depend on seasonality and daily shiftable load.
    annualized_savings_estimate_inr = float(sample_savings_inr * 365)

    return PortfolioResponse(
        building="Hog_office_Bryan",
        model_wmape_test=8.09,
        sample_date="2017-08-01",
        sample_forecast_total_kwh=10486.35,
        sample_savings_inr=sample_savings_inr,
        sample_savings_pct=22.2,
        annualized_savings_estimate_inr=annualized_savings_estimate_inr,
    )


@app.get("/api/metadata-options", response_model=MetadataOptionsResponse, tags=["Zero-Shot"])
def get_metadata_options() -> MetadataOptionsResponse:
    """Retrieve available building space usages and climate sites for zero-shot forecasting."""
    ref = getattr(app.state, "metadata_ref", None)
    if not ref:
        ref_path = os.path.join("models", "metadata_reference.json")
        if os.path.exists(ref_path):
            with open(ref_path, "r") as f:
                ref = json.load(f)
                app.state.metadata_ref = ref
        else:
            ref = {
                "primaryspaceusage_options": ["Office", "Education", "Lodging/residential", "Healthcare", "Retail"],
                "site_id_options": ["Hog", "Panther", "Rat", "Bear", "Fox"],
                "default_sqm": 8500.0,
                "default_floors": 3,
            }

    return MetadataOptionsResponse(
        primaryspaceusage_options=ref["primaryspaceusage_options"],
        site_id_options=ref["site_id_options"],
        default_sqm=ref["default_sqm"],
        default_floors=ref["default_floors"],
    )


@app.post(
    "/api/predict-unseen",
    response_model=PredictUnseenResponse,
    tags=["Zero-Shot"],
    responses={
        422: {"description": "Invalid weather inputs or optimization constraint failure"}
    },
)
def predict_unseen_building(request: PredictUnseenRequest) -> Any:
    """
    Zero-shot load forecast and ToU load shifting optimization for a novel unseen building.
    Uses universal global LightGBM regressor conditioned on metadata and weather.
    """
    if not hasattr(app.state, "global_model") or app.state.global_model is None:
        load_application_artifacts(app)

    weather_list = sorted(request.weather_forecast, key=lambda w: w.hour)
    if len(weather_list) != 24:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail={"error": "Weather forecast must contain exactly 24 hourly values (0-23)"},
        )

    # Parse target date
    try:
        dt = pd.to_datetime(request.date)
    except Exception:
        dt = pd.to_datetime("2024-07-15")

    month_val = int(dt.month)
    dayofweek_val = int(dt.dayofweek)
    is_weekend_val = 1 if dayofweek_val >= 5 else 0

    schema_info = getattr(app.state, "global_schema", None)
    if not schema_info:
        schema_path = os.path.join("models", "global_feature_columns.json")
        with open(schema_path, "r") as f:
            schema_info = json.load(f)
            app.state.global_schema = schema_info

    cat_maps = schema_info.get("categories", {})
    valid_usages = cat_maps.get("primaryspaceusage", [])
    valid_sites = cat_maps.get("site_id", [])

    usage = request.building_metadata.primaryspaceusage
    site = request.building_metadata.site_id
    if valid_usages and usage not in valid_usages:
        usage = "Office" if "Office" in valid_usages else valid_usages[0]
    if valid_sites and site not in valid_sites:
        site = "Hog" if "Hog" in valid_sites else valid_sites[0]

    sqm_val = float(request.building_metadata.sqm)
    floors_val = float(request.building_metadata.numberoffloors)

    # Construct feature matrix
    rows = []
    hours = []
    for w in weather_list:
        h = int(w.hour)
        hours.append(h)
        h_sin = float(np.sin(2.0 * np.pi * h / 24.0))
        h_cos = float(np.cos(2.0 * np.pi * h / 24.0))
        rows.append({
            "hour": h,
            "hour_sin": h_sin,
            "hour_cos": h_cos,
            "dayofweek": dayofweek_val,
            "is_weekend": is_weekend_val,
            "month": month_val,
            "airTemperature": float(w.airTemperature),
            "dewTemperature": float(w.dewTemperature),
            "sqm": sqm_val,
            "numberoffloors": floors_val,
            "primaryspaceusage": usage,
            "site_id": site,
        })

    df_inf = pd.DataFrame(rows)
    if valid_usages:
        df_inf["primaryspaceusage"] = pd.Categorical(df_inf["primaryspaceusage"], categories=valid_usages)
    if valid_sites:
        df_inf["site_id"] = pd.Categorical(df_inf["site_id"], categories=valid_sites)

    preds = app.state.global_model.predict(df_inf[schema_info["features"]])
    preds = np.clip(preds, 0.0, None)
    preds_rounded = [float(round(p, 2)) for p in preds]

    total_kwh = float(round(float(np.sum(preds)), 2))
    min_kwh = float(round(float(np.min(preds)), 2))
    max_kwh = float(round(float(np.max(preds)), 2))
    mean_kwh = float(round(float(np.mean(preds)), 2))

    summary = ForecastSummary(min=min_kwh, max=max_kwh, mean=mean_kwh, total=total_kwh)

    # Unpack shiftable load parameters (supporting both top-level and nested shiftable_load)
    total_kwh = float(request.shiftable_total_kwh or 200.0)
    max_rate = float(request.max_rate_kw or request.shiftable_max_kwh_per_hour or 50.0)
    w_start = int(request.window_start_hour if request.window_start_hour is not None else 8)
    w_end = int(request.window_end_hour if request.window_end_hour is not None else 21)

    if request.shiftable_load and isinstance(request.shiftable_load, dict):
        if "shiftable_total_kwh" in request.shiftable_load and request.shiftable_load["shiftable_total_kwh"] is not None:
            total_kwh = float(request.shiftable_load["shiftable_total_kwh"])
        if "max_rate_kw" in request.shiftable_load and request.shiftable_load["max_rate_kw"] is not None:
            max_rate = float(request.shiftable_load["max_rate_kw"])
        elif "shiftable_max_kwh_per_hour" in request.shiftable_load and request.shiftable_load["shiftable_max_kwh_per_hour"] is not None:
            max_rate = float(request.shiftable_load["shiftable_max_kwh_per_hour"])
        if "window_start_hour" in request.shiftable_load and request.shiftable_load["window_start_hour"] is not None:
            w_start = int(request.shiftable_load["window_start_hour"])
        if "window_end_hour" in request.shiftable_load and request.shiftable_load["window_end_hour"] is not None:
            w_end = int(request.shiftable_load["window_end_hour"])

    # Peak capacity cap calculation in kW
    peak_cap = float(request.peak_cap_kw or request.peak_cap_kwh or 0.0)
    if peak_cap <= 0:
        peak_cap = max(float(round(max_kwh + max_rate * 2.5, 2)), 1200.0)

    # Run MIP Chiller Optimization on the zero-shot predicted load
    if not hasattr(app.state, "tariff") or app.state.tariff is None:
        load_application_artifacts(app)

    assets_unseen = None
    if request.assets:
        assets_unseen = [a.model_dump() for a in request.assets]
    else:
        assets_unseen = [{
            "name": "Chiller Pre-cooling",
            "total_kwh": total_kwh,
            "max_rate_kw": max_rate,
            "max_rate": max_rate,
        }]

    opt_result = solve_schedule(
        forecast_kwh=preds_rounded,
        tariff=app.state.tariff,
        assets=assets_unseen,
        window_start=w_start,
        window_end=w_end,
        peak_cap_kw=peak_cap,
    )

    if opt_result.get("status") == "INFEASIBLE":
        return JSONResponse(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            content={
                "error": opt_result.get("error", "no valid schedule"),
                "reason": opt_result.get("reason", "infeasible constraints"),
            },
        )

    optimization = OptimizeResponse(**opt_result)

    return PredictUnseenResponse(
        building_metadata=request.building_metadata,
        hours=hours,
        predicted_kwh=preds_rounded,
        summary=summary,
        optimization=optimization,
    )


# =============================================================================
# Multi-Building SaaS Platform Endpoints (CRUD & Portfolio Summary)
# =============================================================================

@app.get(
    "/api/portfolio/summary",
    response_model=PortfolioSummary,
    tags=["Multi-Building Platform"],
    summary="Get aggregated portfolio summary metrics",
)
def get_portfolio_summary_endpoint() -> PortfolioSummary:
    """Return aggregated portfolio metrics: total savings, total energy shifted, and building count."""
    return PortfolioSummary(**get_portfolio_summary())


@app.get(
    "/api/buildings",
    response_model=List[BuildingResponse],
    tags=["Multi-Building Platform"],
    summary="List all portfolio buildings",
)
def list_buildings() -> List[BuildingResponse]:
    """Retrieve all buildings stored in the platform database."""
    rows = get_all_buildings()
    return [BuildingResponse(**row) for row in rows]


@app.post(
    "/api/buildings",
    response_model=BuildingResponse,
    status_code=status.HTTP_201_CREATED,
    tags=["Multi-Building Platform"],
    summary="Create a new building in the portfolio",
)
def create_building_endpoint(building: BuildingCreate) -> BuildingResponse:
    """Register a new building with name, space type, square meters, status, and savings."""
    new_record = create_building(
        name=building.name,
        b_type=building.type,
        sqm=building.sqm,
        status=building.status or "Optimized",
        monthly_savings_inr=building.monthly_savings_inr or 0.0,
        energy_shifted_kwh=building.energy_shifted_kwh or 0.0,
    )
    return BuildingResponse(**new_record)


@app.get(
    "/api/buildings/{building_id}",
    response_model=BuildingResponse,
    tags=["Multi-Building Platform"],
    summary="Retrieve details for a single building",
)
def get_single_building(building_id: int) -> BuildingResponse:
    """Fetch a building by its primary key ID."""
    record = get_building_by_id(building_id)
    if not record:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Building with id {building_id} not found",
        )
    return BuildingResponse(**record)


@app.put(
    "/api/buildings/{building_id}",
    response_model=BuildingResponse,
    tags=["Multi-Building Platform"],
    summary="Update an existing building's details",
)
def update_building_endpoint(
    building_id: int, building: BuildingUpdate
) -> BuildingResponse:
    """Update building attributes (name, type, sqm, status, savings)."""
    updated = update_building(building_id, **building.model_dump(exclude_unset=True))
    if not updated:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Building with id {building_id} not found",
        )
    return BuildingResponse(**updated)


@app.delete(
    "/api/buildings/{building_id}",
    tags=["Multi-Building Platform"],
    summary="Delete a building from the portfolio",
)
def delete_building_endpoint(building_id: int) -> Dict[str, Any]:
    """Delete a building by ID and return confirmation."""
    success = delete_building(building_id)
    if not success:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Building with id {building_id} not found",
        )
    return {"status": "deleted", "id": building_id}


# ==============================================================================
# Production Static SPA Hosting (Unified Frontend + Backend)
# ==============================================================================
frontend_dist_path = os.getenv(
    "STATIC_DIR",
    os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "frontend", "dist"),
)

if os.path.exists(frontend_dist_path) and os.path.isfile(os.path.join(frontend_dist_path, "index.html")):
    assets_path = os.path.join(frontend_dist_path, "assets")
    if os.path.exists(assets_path):
        app.mount("/assets", StaticFiles(directory=assets_path), name="frontend-assets")

    @app.get("/{full_path:path}", include_in_schema=False)
    async def serve_spa_frontend(full_path: str):
        # Exclude API, docs, and health endpoints so 404s on API aren't masked
        if full_path.startswith("api/") or full_path in ("api", "health", "ping", "docs", "redoc", "openapi.json"):
            raise HTTPException(status_code=404, detail="Endpoint not found")

        target_file = os.path.join(frontend_dist_path, full_path)
        if full_path and os.path.isfile(target_file):
            return FileResponse(target_file)
        return FileResponse(os.path.join(frontend_dist_path, "index.html"))

