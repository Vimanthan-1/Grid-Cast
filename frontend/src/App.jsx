import React, { useState, useEffect, useCallback } from "react";
import {
  BrowserRouter,
  Routes,
  Route,
  Navigate,
  useLocation,
  useNavigate,
} from "react-router-dom";
import Sidebar from "./components/Sidebar";
import Header from "./components/Header";
import BuildingDashboard from "./components/BuildingDashboard";
import Portfolio from "./components/Portfolio";
import ZeroShotPrediction from "./components/ZeroShotPrediction";
import {
  fetchHealth,
  fetchPortfolio,
  fetchForecast,
  fetchOptimize,
  fetchTariff,
  fetchMetadataOptions,
} from "./api";
import { useApi } from "./useApi";

const OPTIMIZE_DEFAULT_BODY = {
  date: "2017-08-01",
  assets: [
    { name: "Chiller Pre-cooling", total_kwh: 200.0, max_rate_kw: 50.0, max_rate: 50.0 },
    { name: "EV Fleet Charging", total_kwh: 100.0, max_rate_kw: 25.0, max_rate: 25.0 },
  ],
  window_start_hour: 8,
  window_end_hour: 21,
  peak_cap_kw: 950.0,
  peak_cap_kwh: 950.0,
};

function AppContent() {
  const location = useLocation();
  const navigate = useNavigate();

  // Determine active section from pathname
  const getActiveTab = () => {
    const p = location.pathname;
    if (p.startsWith("/building")) return "building";
    if (p === "/unseen") return "unseen";
    return "portfolio";
  };

  const activeTab = getActiveTab();

  const handleTabChange = (tab) => {
    if (tab === "portfolio") navigate("/");
    else if (tab === "building") navigate("/building/1");
    else if (tab === "unseen") navigate("/unseen");
  };

  // System Health state for Header status badge
  const [healthStatus, setHealthStatus] = useState("checking");

  useEffect(() => {
    let isMounted = true;
    const checkApiHealth = () => {
      fetchHealth()
        .then((res) => {
          if (isMounted) {
            setHealthStatus(res?.status === "ok" ? "connected" : "offline");
          }
        })
        .catch(() => {
          if (isMounted) {
            setHealthStatus("offline");
          }
        });
    };

    checkApiHealth();
    const interval = setInterval(checkApiHealth, 10000);
    return () => {
      isMounted = false;
      clearInterval(interval);
    };
  }, []);

  // Shared API Data Hooks
  const {
    data: portfolioData,
    error: portfolioError,
    loading: portfolioLoading,
  } = useApi(fetchPortfolio, []);

  const {
    data: forecastData,
    error: forecastError,
    loading: forecastLoading,
  } = useApi(() => fetchForecast("2017-08-01"), []);

  // Dynamic Optimization State & Trigger
  const [optimizeBody, setOptimizeBody] = useState(OPTIMIZE_DEFAULT_BODY);
  const [optimizeData, setOptimizeData] = useState(null);
  const [optimizeLoading, setOptimizeLoading] = useState(false);
  const [optimizeError, setOptimizeError] = useState(null);

  const handleRunOptimize = useCallback(async (customBody) => {
    setOptimizeLoading(true);
    setOptimizeError(null);
    try {
      const payload = customBody || OPTIMIZE_DEFAULT_BODY;
      const res = await fetchOptimize(payload);
      setOptimizeData(res);
      setOptimizeBody(payload);
    } catch (err) {
      setOptimizeError(err.message || "Optimization failed");
    } finally {
      setOptimizeLoading(false);
    }
  }, []);

  useEffect(() => {
    handleRunOptimize(OPTIMIZE_DEFAULT_BODY);
  }, []);

  const {
    data: tariffData,
    error: tariffError,
    loading: tariffLoading,
  } = useApi(fetchTariff, []);

  const {
    data: metadataOptions,
    error: metadataError,
    loading: metadataLoading,
  } = useApi(fetchMetadataOptions, []);

  return (
    <div className="h-screen flex flex-col lg:flex-row bg-light-surface text-light-on-surface font-body antialiased overflow-hidden">
      {/* Persistent Left Navigation Rail */}
      <Sidebar activeTab={activeTab} setActiveTab={handleTabChange} />

      {/* Main Workspace */}
      <div className="flex-1 min-w-0 flex flex-col h-screen overflow-hidden">
        {/* Sticky/Fixed Top Header */}
        <Header
          activeTab={activeTab}
          setActiveTab={handleTabChange}
          healthStatus={healthStatus}
        />

        {/* Scrollable Page Content */}
        <div className="flex-1 overflow-y-auto">
          <Routes>
            {/* Default Route: Portfolio Dashboard */}
            <Route path="/" element={<Portfolio />} />

            {/* Building View with dynamic building :id parameter */}
            <Route
              path="/building/:id"
              element={
                <BuildingDashboard
                  portfolioData={portfolioData}
                  portfolioError={portfolioError}
                  portfolioLoading={portfolioLoading}
                  forecastData={forecastData}
                  forecastError={forecastError}
                  forecastLoading={forecastLoading}
                  optimizeData={optimizeData}
                  optimizeError={optimizeError}
                  optimizeLoading={optimizeLoading}
                  optimizeBody={optimizeBody}
                  onReoptimize={handleRunOptimize}
                  tariffData={tariffData}
                  tariffError={tariffError}
                  tariffLoading={tariffLoading}
                />
              }
            />

            {/* Fallback building route without ID -> redirects to building 1 */}
            <Route path="/building" element={<Navigate to="/building/1" replace />} />

            {/* Zero-Shot Simulator */}
            <Route
              path="/unseen"
              element={
                <ZeroShotPrediction
                  metadataOptions={metadataOptions}
                  tariffData={tariffData}
                />
              }
            />

            {/* Catch-all redirect to Portfolio */}
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </div>
      </div>
    </div>
  );
}

export default function App() {
  return (
    <BrowserRouter>
      <AppContent />
    </BrowserRouter>
  );
}
