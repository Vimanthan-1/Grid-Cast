// Triple-tier fallback client:
// - If VITE_API_URL is provided (split deployment), use it directly.
// - In dev mode: Direct IPv4 -> Localhost -> Relative path (proxied by Vite)
// - In production: Relative path "" (unified deployment) with standalone fallback
const rawEnvApiUrl = import.meta.env.VITE_API_URL;
const envApiUrl = rawEnvApiUrl ? rawEnvApiUrl.replace(/\/+$/, "") : "";
const isDev = import.meta.env.DEV;

const CANDIDATE_BASES = envApiUrl
  ? [envApiUrl]
  : isDev
  ? ["http://127.0.0.1:8000", "http://localhost:8000", ""]
  : ["https://grid-cast.onrender.com", "", "http://127.0.0.1:8000", "http://localhost:8000"];

async function request(path, options = {}) {
  let lastError = null;
  for (const base of CANDIDATE_BASES) {
    try {
      const res = await fetch(`${base}${path}`, options);
      if (res.ok) {
        return await res.json();
      }
      let errMessage = `${path} failed (${res.status})`;
      try {
        const body = await res.json();
        if (body.reason) {
          errMessage = `${body.error ? body.error + ': ' : ''}${body.reason}`;
        } else if (body.detail) {
          errMessage = Array.isArray(body.detail)
            ? body.detail.map((d) => d.msg || JSON.stringify(d)).join(", ")
            : typeof body.detail === "string" ? body.detail : JSON.stringify(body.detail);
        } else if (body.error) {
          errMessage = body.error;
        }
      } catch {}
      lastError = new Error(errMessage);
    } catch (err) {
      lastError = err;
    }
  }
  throw lastError || new Error(`Failed to fetch ${path}`);
}

export async function fetchHealth() {
  return request("/health");
}

export async function fetchTariff() {
  return request("/api/tariff");
}

export async function fetchForecast(date) {
  return request(`/api/forecast/${date}`);
}

export async function fetchOptimize(body) {
  return request("/api/optimize", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

export async function fetchPortfolio() {
  return request("/api/portfolio");
}

export async function fetchPortfolioSummary() {
  return request("/api/portfolio/summary");
}

export async function fetchBuildings() {
  return request("/api/buildings");
}

export async function fetchBuildingById(id) {
  return request(`/api/buildings/${id}`);
}

export async function createBuilding(payload) {
  return request("/api/buildings", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
}

export async function updateBuilding(id, payload) {
  return request(`/api/buildings/${id}`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
}

export async function deleteBuilding(id) {
  return request(`/api/buildings/${id}`, {
    method: "DELETE",
  });
}

export async function fetchMetadataOptions() {
  return request("/api/metadata-options");
}

export async function fetchPredictUnseen(body) {
  return request("/api/predict-unseen", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

export async function fetchLiveWeather(lat = 12.9716, lon = 77.5946) {
  return request(`/api/weather/forecast?latitude=${lat}&longitude=${lon}`);
}

