"""
Live weather fetching service using Open-Meteo public API.
Fetches real-time hourly temperature and dew point forecasts for building optimization.
"""

from typing import Any, Dict, List
import httpx


async def get_hourly_weather(lat: float, lon: float) -> List[Dict[str, Any]]:
    """
    Fetch 24-hour day-ahead weather forecast from Open-Meteo API.

    Parameters:
        lat (float): Latitude coordinate (e.g. 12.9716 for Bengaluru)
        lon (float): Longitude coordinate (e.g. 77.5946 for Bengaluru)

    Returns:
        List[Dict[str, Any]]: 24 hourly records for the next day, each formatted as:
            [{"timestamp": "2024-05-20T00:00:00", "temperature": 28.5, "dewpoint": 19.2}, ...]
    """
    url = (
        f"https://api.open-meteo.com/v1/forecast"
        f"?latitude={lat}&longitude={lon}"
        f"&hourly=temperature_2m,dewpoint_2m"
        f"&forecast_days=2&timezone=auto"
    )

    try:
        async with httpx.AsyncClient(timeout=10.0) as client:
            response = await client.get(url)
            response.raise_for_status()
            data = response.json()
    except httpx.HTTPStatusError as exc:
        raise RuntimeError(
            f"Open-Meteo API returned HTTP {exc.response.status_code}: {exc.response.text}"
        ) from exc
    except httpx.RequestError as exc:
        raise RuntimeError(f"Network error connecting to Open-Meteo API: {str(exc)}") from exc
    except Exception as exc:
        raise RuntimeError(f"Unexpected error processing weather data: {str(exc)}") from exc

    if "hourly" not in data:
        raise ValueError(f"Malformed response from Open-Meteo: missing 'hourly' field: {data}")

    hourly = data["hourly"]
    times = hourly.get("time", [])
    temps = hourly.get("temperature_2m", [])
    dewpoints = hourly.get("dewpoint_2m", [])

    if not times or len(times) < 24:
        raise ValueError(f"Open-Meteo returned insufficient hourly data (found {len(times)} hours)")

    # For forecast_days=2, hours 24..47 represent the full 24-hour cycle of the next day.
    # If fewer than 48 hours are returned, fallback to the available 24 hours.
    start_idx = 24 if len(times) >= 48 else 0
    end_idx = start_idx + 24

    result: List[Dict[str, Any]] = []
    for h_idx, i in enumerate(range(start_idx, end_idx)):
        raw_t = str(times[i])
        # Ensure standard ISO timestamp format YYYY-MM-DDTHH:MM:SS
        iso_t = raw_t if len(raw_t) >= 19 else f"{raw_t}:00"
        temp_val = float(temps[i]) if temps[i] is not None else 25.0
        dew_val = float(dewpoints[i]) if dewpoints[i] is not None else 15.0

        result.append({
            "timestamp": iso_t,
            "temperature": round(temp_val, 1),
            "dewpoint": round(dew_val, 1),
            "hour": h_idx,
            "airTemperature": round(temp_val, 1),
            "dewTemperature": round(dew_val, 1),
        })

    return result
