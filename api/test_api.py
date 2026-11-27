"""
Unit and integration tests for GridCast FastAPI service.
Tests all 5 endpoints using fastapi.testclient.TestClient.
"""

import numpy as np
import pytest
from fastapi.testclient import TestClient

from api.main import app


@pytest.fixture(scope="module")
def client():
    """Module-level TestClient ensuring startup event execution."""
    with TestClient(app) as c:
        yield c


def test_health(client: TestClient) -> None:
    """Test 1: /health returns status == 'ok', model_loaded == True, features_count == 17."""
    response = client.get("/health")
    assert response.status_code == 200, f"Expected 200, got {response.status_code}: {response.text}"
    data = response.json()
    assert data["status"] == "ok"
    assert data["model_loaded"] is True
    assert data["features_count"] == 17
    assert data["tariff_rows"] == 24
    print("[PASS] Test 1: /health returned status == 'ok' and features_count == 17")


def test_tariff(client: TestClient) -> None:
    """Test 2: /api/tariff returns 24 hours and correct peak hour counts."""
    response = client.get("/api/tariff")
    assert response.status_code == 200, f"Expected 200, got {response.status_code}: {response.text}"
    data = response.json()
    assert len(data["hours"]) == 24
    assert len(data["rates"]) == 24
    assert len(data["periods"]) == 24

    period_summary = data["period_summary"]
    assert "peak" in period_summary
    assert "offpeak" in period_summary
    assert "normal" in period_summary

    peak_hours = period_summary["peak"]["hours"]
    assert set(peak_hours) == {6, 7, 8, 9, 18, 19, 20, 21}
    assert period_summary["peak"]["rate"] == 9.0
    print("[PASS] Test 2: /api/tariff returned 24 hours and correct peak schedule (morning 6-9, evening 18-21)")


def test_forecast_valid_date(client: TestClient) -> None:
    """Test 3: /api/forecast/2017-08-01 returns 24 predictions and max within 20% of 822.61."""
    response = client.get("/api/forecast/2017-08-01")
    assert response.status_code == 200, f"Expected 200, got {response.status_code}: {response.text}"
    data = response.json()
    assert data["date"] == "2017-08-01"
    assert len(data["hours"]) == 24
    assert len(data["predicted_kwh"]) == 24

    pred_max = data["summary"]["max"]
    actual_peak = 822.61
    diff_pct = abs(pred_max - actual_peak) / actual_peak
    assert diff_pct < 0.20, f"Forecast peak {pred_max} differs from {actual_peak} by {diff_pct*100:.1f}% (>=20%)"
    print(f"[PASS] Test 3: /api/forecast/2017-08-01 returned 24 predictions, peak {pred_max:.2f} within 20% of actual {actual_peak:.2f}")


def test_optimize_default(client: TestClient) -> None:
    """Test 4: POST /api/optimize with multi-asset payload (Chiller + EV) returns OPTIMAL, total_savings > 400, peak <= 950."""
    payload = {
        "date": "2017-08-01",
        "assets": [
            {"name": "Chiller Pre-cooling", "total_kwh": 200.0, "max_rate_kw": 50.0},
            {"name": "EV Fleet Charging", "total_kwh": 100.0, "max_rate_kw": 25.0},
        ],
        "window_start_hour": 8,
        "window_end_hour": 21,
        "peak_cap_kw": 950.0,
    }
    response = client.post("/api/optimize", json=payload)
    assert response.status_code == 200, f"Expected 200, got {response.status_code}: {response.text}"
    data = response.json()
    assert data["status"] == "OPTIMAL"
    assert len(data["assets"]) == 2
    assert data["total_savings_inr"] > 400.0, f"Expected total savings > 400, got {data['total_savings_inr']}"
    assert data["total_savings_inr"] == 600.0
    assert data["baseline_cost_inr"] == 2700.0
    assert data["optimized_cost_inr"] == 2100.0
    assert data["peak_combined_load_kw"] <= 950.0
    assert data["peak_combined_load"] <= 950.0
    print(f"[PASS] Test 4: POST /api/optimize multi-asset returned OPTIMAL, total_savings_inr={data['total_savings_inr']}, peak={data['peak_combined_load_kw']} kW")


def test_forecast_out_of_range(client: TestClient) -> None:
    """Test 5: /api/forecast/2020-01-01 returns 404 (date outside range)."""
    response = client.get("/api/forecast/2020-01-01")
    assert response.status_code == 404, f"Expected 404, got {response.status_code}: {response.text}"
    data = response.json()
    assert data.get("error") == "date not available"
    assert "available_range" in data
    print("[PASS] Test 5: /api/forecast/2020-01-01 returned HTTP 404 with range guidance")


def test_metadata_options(client: TestClient) -> None:
    """Test 6: GET /api/metadata-options returns building space usages and sites."""
    response = client.get("/api/metadata-options")
    assert response.status_code == 200, f"Expected 200, got {response.status_code}: {response.text}"
    data = response.json()
    assert "primaryspaceusage_options" in data
    assert "site_id_options" in data
    assert "Office" in data["primaryspaceusage_options"]
    assert "Hog" in data["site_id_options"]
    print("[PASS] Test 6: /api/metadata-options returned valid space usages and climate zones")


def test_predict_unseen(client: TestClient) -> None:
    """Test 7: POST /api/predict-unseen performs zero-shot forecast & optimization for novel building."""
    weather = [
        {"hour": h, "airTemperature": 22.0 + 8.0 * np.sin(np.pi * (h - 6) / 12), "dewTemperature": 14.0}
        for h in range(24)
    ]
    payload = {
        "building_metadata": {
            "primaryspaceusage": "Office",
            "sqm": 8500.0,
            "site_id": "Hog",
            "numberoffloors": 3.0,
        },
        "weather_forecast": weather,
        "date": "2024-07-15",
        "shiftable_total_kwh": 200.0,
        "shiftable_max_kwh_per_hour": 50.0,
        "window_start_hour": 8,
        "window_end_hour": 21,
    }
    response = client.post("/api/predict-unseen", json=payload)
    assert response.status_code == 200, f"Expected 200, got {response.status_code}: {response.text}"
    data = response.json()
    assert len(data["predicted_kwh"]) == 24
    assert data["summary"]["max"] > 0
    assert "optimization" in data
    assert data["optimization"]["status"] == "OPTIMAL"
    assert data["optimization"]["savings_inr"] > 0
    print(f"[PASS] Test 7: POST /api/predict-unseen succeeded (Predicted peak: {data['summary']['max']:.1f} kWh, Savings: ₹{data['optimization']['savings_inr']:.2f})")


def test_weather_forecast(client: TestClient, monkeypatch: pytest.MonkeyPatch) -> None:
    """Test 8: GET /api/weather/forecast returns 24 hours of weather data."""
    # Mock get_hourly_weather to ensure unit test operates independently of sandbox network
    mock_weather = [
        {"timestamp": f"2026-11-26T{h:02d}:00:00", "temperature": 24.0 + h * 0.4, "dewpoint": 16.0, "hour": h, "airTemperature": 24.0 + h * 0.4, "dewTemperature": 16.0}
        for h in range(24)
    ]
    from api import main
    async def mock_get_weather(lat: float, lon: float):
        return mock_weather

    monkeypatch.setattr(main, "get_hourly_weather", mock_get_weather)
    response = client.get("/api/weather/forecast?latitude=12.9716&longitude=77.5946")
    assert response.status_code == 200, f"Expected 200, got {response.status_code}: {response.text}"
    data = response.json()
    assert len(data) == 24
    assert "timestamp" in data[0]
    assert "temperature" in data[0]
    assert "dewpoint" in data[0]
    assert data[0]["temperature"] == 24.0
    print("[PASS] Test 8: GET /api/weather/forecast succeeded with 24 hours of weather data")


def test_weather_forecast_error(client: TestClient, monkeypatch: pytest.MonkeyPatch) -> None:
    """Test 9: GET /api/weather/forecast returns 502 on upstream connection error."""
    from api import main
    async def mock_failing_weather(lat: float, lon: float):
        raise RuntimeError("Open-Meteo connection timeout")

    monkeypatch.setattr(main, "get_hourly_weather", mock_failing_weather)
    response = client.get("/api/weather/forecast?latitude=12.9716&longitude=77.5946")
    assert response.status_code == 502
    assert "Failed to fetch live weather" in response.json()["detail"]
    print("[PASS] Test 9: GET /api/weather/forecast correctly returns 502 on upstream failure")


def test_portfolio_summary(client: TestClient) -> None:
    """Test 10: GET /api/portfolio/summary returns aggregated metrics."""
    response = client.get("/api/portfolio/summary")
    assert response.status_code == 200, f"Expected 200, got {response.status_code}: {response.text}"
    data = response.json()
    assert "total_savings_inr" in data
    assert "total_energy_shifted_kwh" in data
    assert "buildings_count" in data
    assert data["buildings_count"] >= 4
    assert data["total_savings_inr"] > 0
    print(f"[PASS] Test 10: /api/portfolio/summary returned count={data['buildings_count']}, savings=Rs {data['total_savings_inr']}")


def test_buildings_crud(client: TestClient) -> None:
    """Test 11: Full CRUD on /api/buildings."""
    # 1. List buildings (seeded 4)
    response = client.get("/api/buildings")
    assert response.status_code == 200
    initial_list = response.json()
    assert len(initial_list) >= 4
    initial_count = len(initial_list)

    # 2. Create building
    payload = {
        "name": "Kolkata Commercial Center",
        "type": "Office",
        "sqm": 18000,
        "status": "Optimized",
        "monthly_savings_inr": 510000.0,
        "energy_shifted_kwh": 16000.0,
    }
    create_res = client.post("/api/buildings", json=payload)
    assert create_res.status_code == 201
    created_b = create_res.json()
    assert created_b["name"] == "Kolkata Commercial Center"
    b_id = created_b["id"]

    # 3. Get single building
    get_res = client.get(f"/api/buildings/{b_id}")
    assert get_res.status_code == 200
    assert get_res.json()["name"] == "Kolkata Commercial Center"

    # 4. Update building
    update_payload = {"name": "Kolkata Tech Hub", "status": "Warning", "monthly_savings_inr": 540000.0}
    put_res = client.put(f"/api/buildings/{b_id}", json=update_payload)
    assert put_res.status_code == 200
    updated_b = put_res.json()
    assert updated_b["name"] == "Kolkata Tech Hub"
    assert updated_b["status"] == "Warning"
    assert updated_b["monthly_savings_inr"] == 540000.0

    # 5. Delete building
    del_res = client.delete(f"/api/buildings/{b_id}")
    assert del_res.status_code == 200
    assert del_res.json()["status"] == "deleted"

    # 6. Verify 404 after deletion
    get_after_del = client.get(f"/api/buildings/{b_id}")
    assert get_after_del.status_code == 404

    # 7. Verify count is restored
    final_list = client.get("/api/buildings").json()
    assert len(final_list) == initial_count
    print(f"[PASS] Test 11: /api/buildings CRUD lifecycle verified successfully")



def test_portfolio_summary_and_buildings_crud(client: TestClient) -> None:
    """Test 10: Multi-Building SaaS CRUD operations and Portfolio summary endpoint."""
    # 1. GET /api/buildings -> initial seeded buildings
    res_list = client.get("/api/buildings")
    assert res_list.status_code == 200
    buildings = res_list.json()
    assert len(buildings) >= 4, f"Expected at least 4 seeded buildings, got {len(buildings)}"
    names = [b["name"] for b in buildings]
    assert "Bengaluru Tech Park" in names

    # 2. GET /api/portfolio/summary -> aggregated metrics
    res_summary = client.get("/api/portfolio/summary")
    assert res_summary.status_code == 200
    summary = res_summary.json()
    assert "total_savings_inr" in summary
    assert "total_energy_shifted_kwh" in summary
    assert summary["buildings_count"] >= 4

    # 3. POST /api/buildings -> create new building
    new_building_payload = {
        "name": "Kolkata Fintech Center",
        "type": "Office",
        "sqm": 11000,
        "status": "Optimized",
        "monthly_savings_inr": 313500.0,
        "energy_shifted_kwh": 10450.0,
    }
    res_create = client.post("/api/buildings", json=new_building_payload)
    assert res_create.status_code == 201
    created_b = res_create.json()
    b_id = created_b["id"]
    assert created_b["name"] == "Kolkata Fintech Center"

    # 4. GET /api/buildings/{id} -> fetch single building
    res_get = client.get(f"/api/buildings/{b_id}")
    assert res_get.status_code == 200
    assert res_get.json()["name"] == "Kolkata Fintech Center"

    # 5. PUT /api/buildings/{id} -> update building
    update_payload = {"status": "Warning", "monthly_savings_inr": 290000.0}
    res_put = client.put(f"/api/buildings/{b_id}", json=update_payload)
    assert res_put.status_code == 200
    assert res_put.json()["status"] == "Warning"
    assert res_put.json()["monthly_savings_inr"] == 290000.0

    # 6. DELETE /api/buildings/{id} -> delete building
    res_del = client.delete(f"/api/buildings/{b_id}")
    assert res_del.status_code == 200
    assert res_del.json()["status"] == "deleted"

    # Verify deleted
    res_404 = client.get(f"/api/buildings/{b_id}")
    assert res_404.status_code == 404
    print("[PASS] Test 10: Multi-Building SaaS CRUD operations and Portfolio summary verified")



