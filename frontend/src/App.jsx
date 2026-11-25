import React, { useState, useEffect } from "react";
import Sidebar from "./components/Sidebar";
import Header from "./components/Header";
import BuildingDashboard from "./components/BuildingDashboard";
import ZeroShotPrediction from "./components/ZeroShotPrediction";
import PortfolioOverview from "./components/PortfolioOverview";
import HowItWorks from "./components/HowItWorks";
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

export default function App() {
  // Read initial tab from URL hash/param, defaulting to 'unseen' if requested or 'building'
  const getInitialTab = () => {
    if (typeof window !== "undefined") {
      const hash = window.location.hash.replace("#", "").toLowerCase();
      if (["building", "unseen", "portfolio", "how-it-works"].includes(hash)) {
        return hash;
      }
      const params = new URLSearchParams(window.location.search);
      const tab = params.get("tab")?.toLowerCase();
      if (["building", "unseen", "portfolio", "how-it-works"].includes(tab)) {
        return tab;
      }
    }
    return "unseen"; // Default directly to unseen so user lands right on the Unseen Simulator!
  };

  // Navigation active tab: 'building' | 'unseen' | 'portfolio' | 'how-it-works'
  const [activeTab, setActiveTabState] = useState(getInitialTab);

  const setActiveTab = (tab) => {
    setActiveTabState(tab);
    if (typeof window !== "undefined") {
      window.location.hash = tab;
    }
  };

  useEffect(() => {
    const handleHashChange = () => {
      const hash = window.location.hash.replace("#", "").toLowerCase();
      if (["building", "unseen", "portfolio", "how-it-works"].includes(hash)) {
        setActiveTabState(hash);
      }
    };
    window.addEventListener("hashchange", handleHashChange);
    return () => window.removeEventListener("hashchange", handleHashChange);
  }, []);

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

  const handleRunOptimize = async (customBody) => {
    const payload = customBody || optimizeBody;
    setOptimizeLoading(true);
    setOptimizeError(null);
    try {
      const res = await fetchOptimize(payload);
      setOptimizeData(res);
      setOptimizeBody(payload);
    } catch (err) {
      setOptimizeError(err.message || "Optimization failed");
    } finally {
      setOptimizeLoading(false);
    }
  };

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
    <div className="min-h-screen flex flex-col lg:flex-row bg-light-surface text-light-on-surface font-body antialiased">
      {/* Persistent Left Navigation Rail */}
      <Sidebar activeTab={activeTab} setActiveTab={setActiveTab} />

      {/* Main Workspace */}
      <div className="flex-1 min-w-0 flex flex-col min-h-screen">
        {/* Sticky Top Header */}
        <Header
          activeTab={activeTab}
          setActiveTab={setActiveTab}
          healthStatus={healthStatus}
        />

        {/* Prominent View Switcher Pills */}
        <nav aria-label="Quick View Switcher" className="bg-light-surface-container-low border-b border-light-outline-variant px-gutter-lg lg:px-gutter-xl py-2.5 flex items-center justify-center gap-3 shadow-xs">
          <button
            type="button"
            onClick={() => setActiveTab("building")}
            className={`inline-flex items-center gap-2 px-4 py-2 rounded-full font-title text-sm transition-all duration-150 font-semibold cursor-pointer ${
              activeTab === "building"
                ? "bg-light-primary text-light-on-primary shadow-sm ring-2 ring-emerald-800"
                : "bg-white text-light-on-surface-variant hover:bg-light-surface-container hover:text-light-on-surface border border-light-outline-variant"
            }`}
          >
            <span className="material-symbols-outlined text-base" aria-hidden="true">domain</span>
            <span>Benchmark Building (Hog_office_Bryan)</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab("unseen")}
            className={`inline-flex items-center gap-2 px-4 py-2 rounded-full font-title text-sm transition-all duration-150 font-semibold cursor-pointer ${
              activeTab === "unseen"
                ? "bg-light-primary text-light-on-primary shadow-sm ring-2 ring-emerald-500/50"
                : "bg-white text-light-on-surface-variant hover:bg-light-surface-container hover:text-light-on-surface border border-light-outline-variant"
            }`}
          >
            <span className="material-symbols-outlined text-base" aria-hidden="true">psychology</span>
            <span>New Building Simulator (Zero-Shot)</span>
            <span className={`text-[10px] font-mono px-1.5 py-0.5 rounded-full font-bold uppercase tracking-wider ${
              activeTab === "unseen" ? "bg-emerald-300 text-emerald-950" : "bg-emerald-100 text-emerald-800"
            }`}>
              Universal ML
            </span>
          </button>
        </nav>

        {/* View Router */}
        {activeTab === "building" && (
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
        )}

        {activeTab === "unseen" && (
          <ZeroShotPrediction
            metadataOptions={metadataOptions}
            tariffData={tariffData}
          />
        )}

        {activeTab === "portfolio" && (
          <PortfolioOverview
            setActiveTab={setActiveTab}
            portfolioData={portfolioData}
          />
        )}

        {activeTab === "how-it-works" && (
          <HowItWorks setActiveTab={setActiveTab} />
        )}
      </div>
    </div>
  );
}
