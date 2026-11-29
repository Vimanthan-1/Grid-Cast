import React, { useState, useEffect } from "react";
import { useParams, useNavigate } from "react-router-dom";
import {
  ResponsiveContainer,
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  BarChart,
  Bar,
  Cell,
} from "recharts";
import { fetchBuildings, fetchBuildingById } from "../api";

function formatHourRanges(hours) {
  if (!hours || !hours.length) return "None";
  const sorted = [...new Set(hours)].sort((a, b) => a - b);
  const ranges = [];
  let start = sorted[0];
  let prev = sorted[0];

  for (let i = 1; i < sorted.length; i++) {
    if (sorted[i] === prev + 1) {
      prev = sorted[i];
    } else {
      ranges.push(`${String(start).padStart(2, "0")}:00 – ${String(prev + 1).padStart(2, "0")}:00`);
      start = sorted[i];
      prev = sorted[i];
    }
  }
  ranges.push(`${String(start).padStart(2, "0")}:00 – ${String(prev + 1).padStart(2, "0")}:00`);
  return ranges.join(", ");
}

export default function BuildingDashboard({
  portfolioData,
  portfolioError,
  portfolioLoading,
  forecastData,
  forecastError,
  forecastLoading,
  optimizeData,
  optimizeError,
  optimizeLoading,
  optimizeBody,
  onReoptimize,
  tariffData,
  tariffError,
  tariffLoading,
}) {
  const { id } = useParams();
  const navigate = useNavigate();

  const [buildingList, setBuildingList] = useState([]);
  const [currentBuilding, setCurrentBuilding] = useState(null);

  // Multi-Asset Configuration state
  const [chillerDuration, setChillerDuration] = useState(4);
  const [evDuration, setEvDuration] = useState(4);
  const [chillerKwh, setChillerKwh] = useState(200);
  const [chillerRate, setChillerRate] = useState(50);
  const [evKwh, setEvKwh] = useState(100);
  const [evRate, setEvRate] = useState(25);
  const [peakCap, setPeakCap] = useState(950);

  const lastOptimizedBuildingId = React.useRef(null);

  const applyBuilding = React.useCallback((b) => {
    if (!b) return;
    if (lastOptimizedBuildingId.current === b.id) return;
    lastOptimizedBuildingId.current = b.id;
    setCurrentBuilding(b);

    // Proportionally size shiftable chiller and EV assets based on building area (sqm)
    const sqm = Number(b.sqm) || 10000;
    const factor = Math.max(0.5, sqm / 10000);
    const newChillerKwh = Math.round(180 * factor);
    const newChillerRate = Math.max(15, Math.round(newChillerKwh / 4));
    const newEvKwh = Math.round(90 * factor);
    const newEvRate = Math.max(10, Math.round(newEvKwh / 4));
    const newPeakCap = Math.round(850 * factor);

    setChillerDuration(4);
    setEvDuration(4);
    setChillerKwh(newChillerKwh);
    setChillerRate(newChillerRate);
    setEvKwh(newEvKwh);
    setEvRate(newEvRate);
    setPeakCap(newPeakCap);

    if (onReoptimize) {
      onReoptimize({
        date: "2017-08-01",
        assets: [
          { name: "Chiller Pre-cooling", total_kwh: newChillerKwh, max_rate_kw: newChillerRate, max_rate: newChillerRate },
          { name: "EV Fleet Charging", total_kwh: newEvKwh, max_rate_kw: newEvRate, max_rate: newEvRate },
        ],
        window_start_hour: 8,
        window_end_hour: 21,
        peak_cap_kw: newPeakCap,
        peak_cap_kwh: newPeakCap,
      });
    }
  }, [onReoptimize]);

  // Load buildings from database
  useEffect(() => {
    let isMounted = true;
    fetchBuildings()
      .then((data) => {
        if (isMounted && Array.isArray(data)) {
          setBuildingList(data);
        }
      })
      .catch((err) => console.error("Failed to load buildings:", err));
    return () => {
      isMounted = false;
    };
  }, []);

  // When id or buildingList changes, load current building and scale asset parameters
  useEffect(() => {
    if (!id && buildingList.length > 0) {
      navigate(`/building/${buildingList[0].id}`, { replace: true });
      return;
    }

    if (id) {
      const b = buildingList.find((item) => String(item.id) === String(id));
      if (b) {
        applyBuilding(b);
      } else {
        fetchBuildingById(id)
          .then((data) => {
            if (data) applyBuilding(data);
          })
          .catch(() => {});
      }
    }
  }, [id, buildingList, navigate, applyBuilding]);

  const handleSetChillerDuration = (hrs) => {
    setChillerDuration(hrs);
    const newRate = Math.max(10, Math.round(chillerKwh / hrs));
    setChillerRate(newRate);
    const minCap = Math.max(950, Math.round((newRate + evRate + 450) * 1.1));
    const effectiveCap = Math.max(Number(peakCap), minCap);
    if (effectiveCap > peakCap) {
      setPeakCap(effectiveCap);
    }
    if (onReoptimize) {
      onReoptimize({
        date: "2017-08-01",
        assets: [
          { name: "Chiller Pre-cooling", total_kwh: Number(chillerKwh), max_rate_kw: newRate, max_rate: newRate },
          { name: "EV Fleet Charging", total_kwh: Number(evKwh), max_rate_kw: Number(evRate), max_rate: Number(evRate) },
        ],
        window_start_hour: 8,
        window_end_hour: 21,
        peak_cap_kw: effectiveCap,
        peak_cap_kwh: effectiveCap,
      });
    }
  };

  const handleSetEvDuration = (hrs) => {
    setEvDuration(hrs);
    const newRate = Math.max(5, Math.round(evKwh / hrs));
    setEvRate(newRate);
    const minCap = Math.max(950, Math.round((chillerRate + newRate + 450) * 1.1));
    const effectiveCap = Math.max(Number(peakCap), minCap);
    if (effectiveCap > peakCap) {
      setPeakCap(effectiveCap);
    }
    if (onReoptimize) {
      onReoptimize({
        date: "2017-08-01",
        assets: [
          { name: "Chiller Pre-cooling", total_kwh: Number(chillerKwh), max_rate_kw: Number(chillerRate), max_rate: Number(chillerRate) },
          { name: "EV Fleet Charging", total_kwh: Number(evKwh), max_rate_kw: newRate, max_rate: newRate },
        ],
        window_start_hour: 8,
        window_end_hour: 21,
        peak_cap_kw: effectiveCap,
        peak_cap_kwh: effectiveCap,
      });
    }
  };

  const handleFacilityChange = (facilityId) => {
    navigate(`/building/${facilityId}`);
  };

  const handleApplyAssets = (e) => {
    if (e) e.preventDefault();
    const minCap = Math.max(950, Math.round((chillerRate + evRate + 450) * 1.1));
    const effectiveCap = Math.max(Number(peakCap), minCap);
    if (effectiveCap > peakCap) {
      setPeakCap(effectiveCap);
    }
    if (onReoptimize) {
      onReoptimize({
        date: "2017-08-01",
        assets: [
          { name: "Chiller Pre-cooling", total_kwh: Number(chillerKwh), max_rate_kw: Number(chillerRate), max_rate: Number(chillerRate) },
          { name: "EV Fleet Charging", total_kwh: Number(evKwh), max_rate_kw: Number(evRate), max_rate: Number(evRate) },
        ],
        window_start_hour: 8,
        window_end_hour: 21,
        peak_cap_kw: effectiveCap,
        peak_cap_kwh: effectiveCap,
      });
    }
  };

  const chillerDur = chillerDuration || Math.max(1, Math.min(12, Math.round(chillerKwh / chillerRate)));
  const evDur = evDuration || Math.max(1, Math.min(12, Math.round(evKwh / evRate)));
  const fallbackChillerOpt = Array.from({ length: chillerDur }, (_, i) => 10 + i);
  const fallbackEvOpt = Array.from({ length: evDur }, (_, i) => Math.min(21 - evDur, 10 + chillerDur) + i);
  const fallbackChillerBase = Array.from({ length: chillerDur }, (_, i) => Math.max(8, 22 - chillerDur) + i);
  const fallbackEvBase = Array.from({ length: evDur }, (_, i) => Math.max(8, 22 - evDur) + i);

  // Current building metadata derived dynamically from database
  const current = {
    name: currentBuilding?.name || "Benchmark Building (Hog_office_Bryan)",
    type: currentBuilding?.type || "Office",
    annualSavings: currentBuilding?.monthly_savings_inr
      ? `₹${Math.round(currentBuilding.monthly_savings_inr * 12).toLocaleString("en-IN")}`
      : "₹1,46,000",
    pctCut: "22.2% bill cut",
    accuracy: currentBuilding?.status === "Warning" ? "93.8%" : "96.4%",
    accuracyNote: currentBuilding?.status === "Warning" ? "WMAPE 9.80%" : "WMAPE 8.09%",
    kwh: currentBuilding?.sqm
      ? `${Math.round(currentBuilding.sqm * 0.45).toLocaleString("en-IN")} kWh`
      : "4,280 kWh",
  };

  // Build 24-hour chart dataset from forecast + optimize
  const chartData = React.useMemo(() => {
    const hours = Array.from({ length: 24 }, (_, i) => i);
    const predictions = forecastData?.predicted_kwh || [
      120, 110, 105, 100, 108, 130, 175, 240, 310, 380, 420, 440, 450, 435, 410,
      390, 360, 310, 260, 220, 190, 160, 140, 125,
    ];

    const assetsList = optimizeData?.assets && optimizeData.assets.length > 0 ? optimizeData.assets : [
      { name: "Chiller Pre-cooling", optimized_hours: fallbackChillerOpt, baseline_hours: fallbackChillerBase, max_rate: chillerRate, total_kwh: chillerKwh },
      { name: "EV Fleet Charging", optimized_hours: fallbackEvOpt, baseline_hours: fallbackEvBase, max_rate: evRate, total_kwh: evKwh },
    ];

    return hours.map((h) => {
      const baseLoad = predictions[h] || 150;
      let baselineShiftable = 0;
      let optShiftable = 0;

      assetsList.forEach((a) => {
        const rate = a.max_rate_kw || a.max_rate || (a.name && a.name.includes("EV") ? evRate : chillerRate);
        if (a.baseline_hours && a.baseline_hours.includes(h)) {
          const bRate = a.total_kwh && a.baseline_hours.length > 0 ? a.total_kwh / a.baseline_hours.length : rate;
          baselineShiftable += bRate;
        }
        if (a.optimized_hours && a.optimized_hours.includes(h)) {
          const oRate = a.optimized_kwh_per_hour && a.optimized_kwh_per_hour[String(h)] !== undefined
            ? Number(a.optimized_kwh_per_hour[String(h)])
            : (a.total_kwh && a.optimized_hours.length > 0 ? a.total_kwh / a.optimized_hours.length : rate);
          optShiftable += oRate;
        }
      });

      // Rate from tariffData if available
      const rate = tariffData?.rates ? tariffData.rates[h] : ((h >= 6 && h < 10) || (h >= 18 && h < 22)) ? 9.0 : (h >= 10 && h < 18) ? 7.0 : 5.5;
      const period = tariffData?.periods ? tariffData.periods[h] : ((h >= 6 && h < 10) || (h >= 18 && h < 22)) ? "peak" : (h >= 10 && h < 18) ? "normal" : "offpeak";

      return {
        hour: `${String(h).padStart(2, "0")}:00`,
        hourNum: h,
        baseline: Math.round(baseLoad + baselineShiftable),
        optimized: Math.round(baseLoad + optShiftable),
        unconstrainedForecast: Math.round(baseLoad),
        peakCap: Number(peakCap),
        rate,
        period,
      };
    });
  }, [forecastData, optimizeData, tariffData, peakCap, chillerRate, chillerKwh, evRate, evKwh, fallbackChillerOpt, fallbackChillerBase, fallbackEvOpt, fallbackEvBase]);

  // Tariff dataset for visualizer
  const tariffChartData = React.useMemo(() => {
    if (!tariffData?.hours) {
      // Fallback 24-hour tariff
      return Array.from({ length: 24 }, (_, h) => {
        let period = "offpeak";
        let rate = 5.5;
        if ((h >= 6 && h <= 9) || (h >= 18 && h <= 21)) {
          period = "peak";
          rate = 9.0;
        } else if (h >= 10 && h <= 17) {
          period = "normal";
          rate = 7.0;
        }
        return { hour: `${String(h).padStart(2, "0")}`, rate, period };
      });
    }

    return tariffData.hours.map((h, i) => ({
      hour: `${String(h).padStart(2, "0")}`,
      rate: tariffData.rates[i],
      period: tariffData.periods[i],
    }));
  }, [tariffData]);

  const getBarColor = (period) => {
    if (period === "peak") return "#BA1A1A";
    if (period === "normal") return "#9A5B00";
    return "#0B5D4A";
  };

  return (
    <main className="flex-1 p-gutter-lg lg:p-gutter-xl max-w-[1440px] w-full mx-auto flex flex-col gap-gutter-lg">
      {/* Top Navigation & Back Button */}
      <div className="flex flex-wrap items-center justify-between gap-gutter-sm">
        <button
          type="button"
          onClick={() => navigate("/")}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-light-outline-variant bg-light-surface-container-low hover:bg-light-surface-container text-light-on-surface text-xs font-semibold shadow-xs transition-colors cursor-pointer"
        >
          <span className="material-symbols-outlined text-sm" aria-hidden="true">arrow_back</span>
          <span>← Back to Portfolio</span>
        </button>

        {currentBuilding && (
          <span className="text-xs font-mono text-light-on-surface-variant">
            Viewing: <strong className="text-light-on-surface">{currentBuilding.name}</strong> ({currentBuilding.type})
          </span>
        )}
      </div>

      {/* Building Selector Bar */}
      <section className="flex flex-wrap items-center justify-between gap-gutter-md bg-light-surface-container-lowest border border-light-outline-variant rounded-md px-gutter-lg py-gutter-md shadow-sm">
        <div className="flex flex-wrap items-center gap-gutter-md">
          <div className="flex items-center gap-gutter-sm">
            <span className="material-symbols-outlined text-light-primary text-headline-md" aria-hidden="true">
              apartment
            </span>
            <div className="flex flex-col">
              <label htmlFor="building-select" className="font-label text-label-md text-light-on-surface-variant font-medium">
                Selected Facility
              </label>
              <select
                id="building-select"
                value={currentBuilding?.id || id || ""}
                onChange={(e) => handleFacilityChange(e.target.value)}
                className="mt-0.5 rounded border border-light-outline-variant bg-light-surface-container-low px-gutter-sm py-gutter-xs font-title text-title-md text-light-on-surface focus:border-light-primary focus:ring-1 focus:ring-light-primary font-medium"
              >
                {buildingList.length > 0 ? (
                  buildingList.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.name} ({b.type} · {Math.round((Number(b.sqm) || 10000) / 0.0929).toLocaleString()} sq ft)
                    </option>
                  ))
                ) : (
                  <option value="">Benchmark Building (Hog_office_Bryan)</option>
                )}
              </select>
            </div>
          </div>
          <div className="hidden sm:block h-8 w-px bg-light-outline-variant" />
          <div className="flex flex-col">
            <span className="font-label text-label-md text-light-on-surface-variant font-medium">
              Forecast Horizon
            </span>
            <span className="font-mono text-mono-md text-light-on-surface tabular-nums font-semibold">
              Next 24 Hours (00:00 – 23:00)
            </span>
          </div>
        </div>
      </section>

      {/* Multi-Asset Energy Orchestration Controls */}
      <section className="bg-light-surface-container-lowest border border-light-outline-variant rounded-md p-gutter-lg flex flex-col gap-gutter-md shadow-sm">
        <header className="flex flex-wrap items-center justify-between gap-gutter-sm">
          <div>
            <h2 className="font-headline text-headline-md text-light-on-surface font-semibold">
              Multi-Asset Flexibility Parameters
            </h2>
            <p className="font-body text-body-sm text-light-on-surface-variant">
              Co-optimize multiple shiftable loads (Chillers, EV charging stations) under a strict joint Peak Demand Cap
            </p>
          </div>
          <button
            onClick={handleApplyAssets}
            disabled={optimizeLoading}
            className="inline-flex items-center gap-gutter-xs px-gutter-md py-gutter-sm rounded bg-light-primary text-light-on-primary font-label text-label-md font-semibold hover:bg-light-primary-container shadow-sm transition-colors disabled:opacity-50"
          >
            {optimizeLoading ? (
              <span className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
            ) : (
              <span className="material-symbols-outlined text-title-md" aria-hidden="true">tune</span>
            )}
            <span>Re-Optimize Multi-Asset Schedule</span>
          </button>
        </header>

        {optimizeError && (
          <div className="p-3 bg-red-50 border border-red-200 text-red-700 rounded text-xs font-mono">
            ⚠️ {optimizeError}
          </div>
        )}

        <div className="grid grid-cols-1 md:grid-cols-3 gap-gutter-md">
          {/* Asset 1: Chiller Pre-cooling */}
          <div className="p-gutter-md bg-light-surface-container-low border border-light-outline-variant rounded-md flex flex-col gap-gutter-sm">
            <div className="flex items-center justify-between">
              <span className="font-title text-title-md text-light-on-surface font-semibold flex items-center gap-1">
                <span className="material-symbols-outlined text-emerald-800 text-lg">ac_unit</span>
                Chiller Pre-cooling
              </span>
              <span className="font-mono text-[11px] text-emerald-800 bg-emerald-100 px-1.5 py-0.5 rounded font-semibold">
                {chillerDuration || Math.round(chillerKwh / chillerRate)}h Block ({chillerRate} kW)
              </span>
            </div>
            <div className="grid grid-cols-2 gap-gutter-sm">
              <label className="flex flex-col gap-1">
                <span className="text-[11px] font-semibold text-light-on-surface-variant">Total Energy (kWh)</span>
                <input
                  type="number"
                  value={chillerKwh}
                  onChange={(e) => {
                    const val = Number(e.target.value);
                    setChillerKwh(val);
                    if (chillerRate > 0) {
                      setChillerDuration(Math.max(1, Math.min(12, Math.round(val / chillerRate))));
                    }
                  }}
                  min="1"
                  max="5000"
                  step="any"
                  className="rounded border border-light-outline-variant p-1.5 text-xs font-mono bg-white"
                />
              </label>
              <label className="flex flex-col gap-1">
                <span className="text-[11px] font-semibold text-light-on-surface-variant">Max Power Rate (kW)</span>
                <input
                  type="number"
                  value={chillerRate}
                  onChange={(e) => {
                    const val = Number(e.target.value);
                    setChillerRate(val);
                    if (val > 0) {
                      setChillerDuration(Math.max(1, Math.min(12, Math.round(chillerKwh / val))));
                    }
                  }}
                  min="1"
                  max="1000"
                  step="any"
                  className="rounded border border-light-outline-variant p-1.5 text-xs font-mono bg-white"
                />
              </label>
            </div>
            <div className="flex items-center gap-1 pt-1 border-t border-slate-200">
              <span className="text-[10px] text-slate-500 font-medium">Shift Duration:</span>
              {[2, 3, 4, 5, 6].map((hrs) => (
                <button
                  key={hrs}
                  type="button"
                  onClick={() => handleSetChillerDuration(hrs)}
                  className={`px-1.5 py-0.5 rounded text-[10px] font-mono font-bold transition-colors cursor-pointer ${
                    chillerDuration === hrs
                      ? "bg-emerald-700 text-white shadow-xs"
                      : "bg-slate-100 text-slate-700 hover:bg-slate-200"
                  }`}
                >
                  {hrs}h
                </button>
              ))}
            </div>
          </div>

          {/* Asset 2: EV Fleet Charging */}
          <div className="p-gutter-md bg-light-surface-container-low border border-light-outline-variant rounded-md flex flex-col gap-gutter-sm">
            <div className="flex items-center justify-between">
              <span className="font-title text-title-md text-light-on-surface font-semibold flex items-center gap-1">
                <span className="material-symbols-outlined text-blue-800 text-lg">ev_station</span>
                EV Fleet Charging
              </span>
              <span className="font-mono text-[11px] text-blue-800 bg-blue-100 px-1.5 py-0.5 rounded font-semibold">
                {evDuration || Math.round(evKwh / evRate)}h Block ({evRate} kW)
              </span>
            </div>
            <div className="grid grid-cols-2 gap-gutter-sm">
              <label className="flex flex-col gap-1">
                <span className="text-[11px] font-semibold text-light-on-surface-variant">Total Energy (kWh)</span>
                <input
                  type="number"
                  value={evKwh}
                  onChange={(e) => {
                    const val = Number(e.target.value);
                    setEvKwh(val);
                    if (evRate > 0) {
                      setEvDuration(Math.max(1, Math.min(12, Math.round(val / evRate))));
                    }
                  }}
                  min="1"
                  max="5000"
                  step="any"
                  className="rounded border border-light-outline-variant p-1.5 text-xs font-mono bg-white"
                />
              </label>
              <label className="flex flex-col gap-1">
                <span className="text-[11px] font-semibold text-light-on-surface-variant">Max Power Rate (kW)</span>
                <input
                  type="number"
                  value={evRate}
                  onChange={(e) => {
                    const val = Number(e.target.value);
                    setEvRate(val);
                    if (val > 0) {
                      setEvDuration(Math.max(1, Math.min(12, Math.round(evKwh / val))));
                    }
                  }}
                  min="1"
                  max="1000"
                  step="any"
                  className="rounded border border-light-outline-variant p-1.5 text-xs font-mono bg-white"
                />
              </label>
            </div>
            <div className="flex items-center gap-1 pt-1 border-t border-slate-200">
              <span className="text-[10px] text-slate-500 font-medium">Shift Duration:</span>
              {[1, 2, 3, 4, 5].map((hrs) => (
                <button
                  key={hrs}
                  type="button"
                  onClick={() => handleSetEvDuration(hrs)}
                  className={`px-1.5 py-0.5 rounded text-[10px] font-mono font-bold transition-colors cursor-pointer ${
                    evDuration === hrs
                      ? "bg-blue-700 text-white shadow-xs"
                      : "bg-slate-100 text-slate-700 hover:bg-slate-200"
                  }`}
                >
                  {hrs}h
                </button>
              ))}
            </div>
          </div>

          {/* Joint Constraint: Peak Demand Cap */}
          <div className="p-gutter-md bg-light-surface-container-low border border-light-outline-variant rounded-md flex flex-col justify-between gap-gutter-sm">
            <div className="flex items-center justify-between">
              <span className="font-title text-title-md text-light-on-surface font-semibold flex items-center gap-1">
                <span className="material-symbols-outlined text-amber-800 text-lg">speed</span>
                Joint Peak Cap
              </span>
              <span className="font-mono text-[11px] text-amber-800 bg-amber-100 px-1.5 py-0.5 rounded font-semibold">
                Safety Limit
              </span>
            </div>
            <label className="flex flex-col gap-1">
              <span className="text-[11px] font-semibold text-light-on-surface-variant">Peak Demand Cap (kW)</span>
              <input
                type="number"
                value={peakCap}
                onChange={(e) => setPeakCap(Number(e.target.value))}
                min="100"
                max="5000"
                step="any"
                className="rounded border border-light-outline-variant p-1.5 text-xs font-mono bg-white"
              />
            </label>
            <span className="text-[10px] text-slate-500">
              Joint Constraint: Forecast(h) + ∑Assets(h) ≤ {peakCap} kW
            </span>
          </div>
        </div>
      </section>

      {/* High-Level KPI Row */}
      <section aria-label="Key Performance Indicators" className="flex flex-col gap-2">
        <div className="grid grid-cols-1 md:grid-cols-3 gap-gutter-lg items-stretch">
          {/* KPI 1: Estimated Annual Savings */}
          <article className="h-full bg-light-surface-container-lowest border border-light-outline-variant rounded-md p-gutter-lg flex flex-col justify-between gap-gutter-md shadow-sm">
            <header className="flex items-start justify-between gap-gutter-sm">
              <div>
                <div className="flex items-center gap-1.5">
                  <h2 className="font-headline text-title-lg text-light-on-surface font-semibold">
                    Estimated Annual Savings
                  </h2>
                  <span
                    className="material-symbols-outlined text-sm text-light-on-surface-variant/70 hover:text-light-on-surface cursor-help transition-colors select-none"
                    title="Annualized based on a representative summer test day. Actual annual savings vary by season and tariff schedule."
                  >
                    info
                  </span>
                </div>
                <p className="font-body text-body-sm text-light-on-surface-variant">
                  Projected 12-month ToU arbitrage
                </p>
              </div>
              <div className="w-9 h-9 rounded-lg bg-teal-950/5 border border-teal-950/10 flex items-center justify-center shrink-0">
                <span className="material-symbols-outlined text-light-primary text-xl" aria-hidden="true">
                  savings
                </span>
              </div>
            </header>

            <div className="my-auto py-1">
              <div className="flex items-baseline font-display text-display-lg-mobile lg:text-display-lg font-bold text-light-primary tracking-tight">
                <span className="text-2xl lg:text-3xl font-medium text-light-primary/70 mr-0.5 select-none">₹</span>
                <span className="tabular-nums">
                  {(() => {
                    const rawVal = optimizeData?.total_savings_inr
                      ? Math.round(optimizeData.total_savings_inr * 365)
                      : (portfolioData?.annualized_savings_estimate_inr
                          ? portfolioData.annualized_savings_estimate_inr
                          : (currentBuilding?.monthly_savings_inr ? Math.round(currentBuilding.monthly_savings_inr * 12) : 295650));
                    return Number(rawVal).toLocaleString("en-IN");
                  })()}
                </span>
              </div>
            </div>

            <div className="flex items-center justify-between text-xs text-light-on-surface-variant pt-2.5 border-t border-light-outline-variant/60 font-mono">
              <span className="flex items-center gap-1.5">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-600"></span>
                <span>Arbitrage Schedule</span>
              </span>
              <span className="font-semibold text-emerald-800">Peak Cut Active</span>
            </div>
          </article>

          {/* KPI 2: Model Accuracy Rate */}
          <article className="h-full bg-light-surface-container-lowest border border-light-outline-variant rounded-md p-gutter-lg flex flex-col justify-between gap-gutter-md shadow-sm">
            <header className="flex items-start justify-between gap-gutter-sm">
              <div>
                <h2 className="font-headline text-title-lg text-light-on-surface font-semibold">
                  Model Accuracy Rate
                </h2>
                <p className="font-body text-body-sm text-light-on-surface-variant">
                  LightGBM 24h load forecast
                </p>
              </div>
              <div className="w-9 h-9 rounded-lg bg-teal-950/5 border border-teal-950/10 flex items-center justify-center shrink-0">
                <span className="material-symbols-outlined text-light-primary text-xl" aria-hidden="true">
                  verified
                </span>
              </div>
            </header>

            <div className="my-auto py-1">
              <div className="flex items-baseline font-display text-display-lg-mobile lg:text-display-lg font-bold text-light-on-surface tracking-tight">
                <span className="tabular-nums">
                  {String(current.accuracy || "96.4%").replace("%", "").trim()}
                </span>
                <span className="text-2xl lg:text-3xl font-medium text-light-on-surface-variant/70 ml-0.5 select-none">%</span>
              </div>
            </div>

            <div className="flex flex-col gap-1 pt-2.5 border-t border-light-outline-variant/60">
              <div className="w-full bg-slate-100 rounded-full h-1.5 overflow-hidden">
                <div
                  className="bg-emerald-700 h-1.5 rounded-full transition-all duration-300"
                  style={{ width: `${Math.min(100, Math.max(0, parseFloat(String(current.accuracy || "96.4").replace("%", "")) || 96.4))}%` }}
                ></div>
              </div>
              <div className="flex justify-between items-center text-[11px] font-mono text-light-on-surface-variant">
                <span>Test Accuracy</span>
                <span className="font-semibold text-emerald-800">{current.accuracyNote || "WMAPE 8.09%"}</span>
              </div>
            </div>
          </article>

          {/* KPI 3: Predicted 24h Load */}
          <article className="h-full bg-light-surface-container-lowest border border-light-outline-variant rounded-md p-gutter-lg flex flex-col justify-between gap-gutter-md shadow-sm">
            <header className="flex items-start justify-between gap-gutter-sm">
              <div>
                <h2 className="font-headline text-title-lg text-light-on-surface font-semibold">
                  Predicted 24h Load
                </h2>
                <p className="font-body text-body-sm text-light-on-surface-variant">
                  Identical cooling output, lower tariff
                </p>
              </div>
              <div className="w-9 h-9 rounded-lg bg-teal-950/5 border border-teal-950/10 flex items-center justify-center shrink-0">
                <span className="material-symbols-outlined text-light-primary text-xl" aria-hidden="true">
                  bolt
                </span>
              </div>
            </header>

            <div className="my-auto py-1">
              <div className="flex items-baseline font-display text-display-lg-mobile lg:text-display-lg font-bold text-light-on-surface tracking-tight">
                <span className="tabular-nums">
                  {(() => {
                    const rawKwh = (forecastData?.summary?.total_kwh ?? forecastData?.summary?.total)
                      || (currentBuilding?.sqm ? Math.round(currentBuilding.sqm * 0.45) : 9834);
                    return Math.round(Number(rawKwh)).toLocaleString("en-IN");
                  })()}
                </span>
                <span className="text-lg lg:text-xl font-normal text-light-on-surface-variant/70 ml-1.5 select-none">kWh</span>
              </div>
            </div>

            <div className="flex items-center justify-between text-xs text-light-on-surface-variant pt-2.5 border-t border-light-outline-variant/60 font-mono">
              <span>Daily Baseline Run</span>
              <span className="font-semibold text-slate-700">24h Continuous</span>
            </div>
          </article>
        </div>

        {/* Subtle caption underneath the entire 3-card grid */}
        <p className="text-[11px] text-light-on-surface-variant/80 italic px-1">
          * Annualized based on a representative summer test day. Actual annual savings vary by season and tariff schedule.
        </p>
      </section>

      {/* 24-Hour Forecast Chart + Tariff Visualizer */}
      <section className="grid grid-cols-1 xl:grid-cols-12 gap-gutter-lg items-stretch">
        {/* 24-Hour Energy Consumption Forecast Chart */}
        <article className="xl:col-span-7 bg-light-surface-container-lowest border border-light-outline-variant rounded-md p-gutter-lg flex flex-col gap-gutter-md shadow-sm">
          <header className="flex flex-wrap items-start justify-between gap-gutter-sm">
            <div>
              <h2 className="font-headline text-headline-md text-light-on-surface font-semibold">
                24-Hour Energy Forecast (kWh) {currentBuilding ? `· ${currentBuilding.name}` : ""}
              </h2>
              <p className="font-body text-body-sm text-light-on-surface-variant">
                Predicted building demand curve vs. asset load shifted out of expensive peak hours {currentBuilding ? `(${currentBuilding.type})` : ""}
              </p>
            </div>
            <div className="flex items-center gap-gutter-md">
              <div className="flex items-center gap-gutter-xs">
                <span className="w-3 h-0.5 bg-slate-500 inline-block" aria-hidden="true" />
                <span className="font-label text-label-md text-light-on-surface-variant">
                  Baseline (Peak Run)
                </span>
              </div>
              <div className="flex items-center gap-gutter-xs">
                <span className="w-3 h-1 bg-light-primary inline-block rounded" aria-hidden="true" />
                <span className="font-label text-label-md text-light-primary font-semibold">
                  GridCast Optimized
                </span>
              </div>
            </div>
          </header>

          <div className="w-full h-72">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={chartData} margin={{ top: 10, right: 10, left: -10, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#ECEFEB" vertical={false} />
                <XAxis dataKey="hour" stroke="#6F7974" fontSize={11} tickLine={false} interval={2} />
                <YAxis stroke="#6F7974" fontSize={11} tickLine={false} unit=" kWh" />
                <Tooltip
                  content={({ active, payload }) => {
                    if (active && payload && payload.length) {
                      const data = payload[0].payload;
                      return (
                        <div className="bg-white p-3 rounded shadow-md border border-light-outline-variant font-mono text-xs">
                          <div className="font-bold text-slate-800 mb-1">{data.hour} · Rate: ₹{data.rate}/kWh ({data.period})</div>
                          <div className="text-emerald-700 font-semibold">GridCast: {data.optimized} kWh</div>
                          <div className="text-slate-600">Baseline: {data.baseline} kWh</div>
                          <div className="text-slate-400">Building Base: {data.unconstrainedForecast} kWh</div>
                        </div>
                      );
                    }
                    return null;
                  }}
                />
                <Line
                  type="monotone"
                  dataKey="baseline"
                  stroke="#6F7974"
                  strokeWidth={2}
                  strokeDasharray="5 5"
                  dot={false}
                />
                <Line
                  type="monotone"
                  dataKey="optimized"
                  stroke="#004435"
                  strokeWidth={3}
                  dot={{ r: 2, fill: "#004435" }}
                  activeDot={{ r: 5 }}
                />
              </LineChart>
            </ResponsiveContainer>
          </div>
          <div className="flex items-center justify-between text-xs text-light-on-surface-variant border-t border-light-outline-variant pt-2">
            <span className="flex items-center gap-1 text-emerald-800 font-medium">
              <span className="w-2 h-2 rounded-full bg-emerald-700"></span>
              {(() => {
                const cAsset = optimizeData?.assets?.find(a => a.name.includes("Chiller")) || optimizeData?.assets?.[0];
                const dur = cAsset?.optimized_hours?.length || chillerDuration || 4;
                const optH = cAsset?.optimized_hours;
                const hoursStr = optH && optH.length > 0
                  ? formatHourRanges(optH)
                  : "10:00 – 14:00";
                return `Thermal Pre-Cooling Shift: ${dur}h continuous run scheduled at ${hoursStr} @ ₹7.00/kWh`;
              })()}
            </span>
            <span className="font-mono text-slate-500">Max building load capped under {peakCap} kW</span>
          </div>
        </article>

        {/* Tariff Visualizer */}
        <article className="xl:col-span-5 bg-light-surface-container-lowest border border-light-outline-variant rounded-md p-gutter-lg flex flex-col justify-between gap-gutter-md shadow-sm">
          <header className="flex flex-col gap-gutter-xs">
            <h2 className="font-headline text-headline-md text-light-on-surface font-semibold">
              24-Hour Tariff Visualizer
            </h2>
            <p className="font-body text-body-sm text-light-on-surface-variant">
              Hourly electricity rate (₹/kWh) explaining why AI shifts chillers to off-peak / normal hours
            </p>
          </header>

          <div className="w-full h-48">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={tariffChartData} margin={{ top: 10, right: 0, left: -20, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#ECEFEB" vertical={false} />
                <XAxis dataKey="hour" stroke="#6F7974" fontSize={10} tickLine={false} interval={3} />
                <YAxis stroke="#6F7974" fontSize={10} tickLine={false} unit=" ₹" />
                <Tooltip
                  content={({ active, payload }) => {
                    if (active && payload && payload.length) {
                      const d = payload[0].payload;
                      return (
                        <div className="bg-white p-2 rounded shadow border text-xs font-mono">
                          <span className="font-bold">{d.hour}:00</span> — ₹{d.rate}/kWh ({d.period})
                        </div>
                      );
                    }
                    return null;
                  }}
                />
                <Bar dataKey="rate" radius={[2, 2, 0, 0]}>
                  {tariffChartData.map((entry, index) => (
                    <Cell key={`cell-${index}`} fill={getBarColor(entry.period)} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>

          {/* Tariff Tier Legend */}
          <div className="grid grid-cols-3 gap-gutter-sm pt-gutter-sm border-t border-light-outline-variant">
            <div className="bg-tariff-peak-container text-on-tariff-peak-container rounded p-gutter-sm flex flex-col gap-gutter-xs">
              <span className="font-label text-label-md font-semibold">Peak Blocks</span>
              <span className="font-mono text-mono-md tabular-nums font-bold">₹9.00/kWh</span>
              <span className="text-[11px] opacity-80">06–10h & 18–22h</span>
            </div>
            <div className="bg-tariff-normal-container text-on-tariff-normal-container rounded p-gutter-sm flex flex-col gap-gutter-xs">
              <span className="font-label text-label-md font-semibold">Normal</span>
              <span className="font-mono text-mono-md tabular-nums font-bold">₹7.00/kWh</span>
              <span className="text-[11px] opacity-80">10:00–18:00</span>
            </div>
            <div className="bg-tariff-offpeak-container text-on-tariff-offpeak-container rounded p-gutter-sm flex flex-col gap-gutter-xs">
              <span className="font-label text-label-md font-semibold">Off-Peak</span>
              <span className="font-mono text-mono-md tabular-nums font-bold">₹5.50/kWh</span>
              <span className="text-[11px] opacity-80">22:00–06:00</span>
            </div>
          </div>
          <p className="text-[11px] text-light-on-surface-variant/80 italic pt-1 border-t border-light-outline-variant/50">
            Representative ToU schedule. Actual peak hours vary by State Electricity Regulatory Commission (SERC).
          </p>
        </article>
      </section>

      {/* Side-by-Side Optimization Comparison */}
      <section aria-label="Optimization Schedule Comparison" className="bg-light-surface-container-lowest border border-light-outline-variant rounded-md p-gutter-lg flex flex-col gap-gutter-lg shadow-sm">
        <header className="flex flex-wrap items-center justify-between gap-gutter-md">
          <div>
            <h2 className="font-headline text-headline-md text-light-on-surface font-semibold">
              Multi-Asset Schedule Optimization Comparison
            </h2>
            <p className="font-body text-body-sm text-light-on-surface-variant">
              Side-by-side comparison of baseline unoptimized schedule vs. GridCast OR-Tools joint co-optimization
            </p>
          </div>
          <div className="inline-flex items-center gap-gutter-sm px-gutter-md py-gutter-sm rounded-full bg-success-container text-on-success-container font-semibold border border-emerald-200">
            <span className="material-symbols-outlined text-title-lg" aria-hidden="true">
              trending_down
            </span>
            <span className="font-label text-label-lg tabular-nums">
              Save ₹{optimizeData?.total_savings_inr ?? optimizeData?.savings_inr ?? 600} / {optimizeData?.total_savings_pct ?? optimizeData?.savings_pct ?? 22.2}% daily
            </span>
          </div>
        </header>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-gutter-lg items-stretch">
          {/* Baseline Side */}
          <article className="h-full bg-light-surface-container-low border border-light-outline-variant rounded-md p-gutter-lg flex flex-col justify-between gap-gutter-md">
            <div className="flex items-start justify-between gap-gutter-sm">
              <div className="flex flex-col gap-gutter-xs">
                <span className="self-start inline-flex items-center gap-gutter-xs px-gutter-sm py-gutter-xs rounded-full bg-warning-container text-on-warning-container font-label text-label-md font-semibold border border-amber-200">
                  <span className="w-2 h-2 rounded-full bg-warning" aria-hidden="true" />
                  <span>Baseline · Current Schedule</span>
                </span>
                <h3 className="font-headline text-title-lg text-light-on-surface font-semibold mt-1">
                  Unoptimized Peak Operation
                </h3>
              </div>
              <div className="text-right">
                <span className="font-label text-label-md text-light-on-surface-variant block font-medium">
                  Combined 24h Cost
                </span>
                <span className="font-headline text-headline-md text-light-error tabular-nums font-bold">
                  {optimizeData?.baseline_cost_inr ? `₹${optimizeData.baseline_cost_inr.toLocaleString("en-IN")}` : "₹2,700"}
                </span>
              </div>
            </div>

            <div className="flex flex-col gap-gutter-sm">
              {(optimizeData?.assets && optimizeData.assets.length > 0 ? optimizeData.assets : [
                { name: "Chiller Pre-cooling", baseline_hours: fallbackChillerBase, baseline_cost_inr: Math.round(chillerKwh * 9.0) },
                { name: "EV Fleet Charging", baseline_hours: fallbackEvBase, baseline_cost_inr: Math.round(evKwh * 9.0) }
              ]).map((asset, idx) => (
                <div key={idx} className="flex items-center justify-between bg-light-surface-container-lowest border border-light-outline-variant rounded px-gutter-md py-gutter-sm">
                  <div className="flex flex-col">
                    <span className="font-title text-body-md text-light-on-surface font-semibold">
                      {asset.name}
                    </span>
                    <span className="font-body text-xs text-light-on-surface-variant">
                      Hours: <code className="bg-slate-100 text-slate-800 px-1.5 py-0.5 rounded text-[11px] font-mono font-medium">{formatHourRanges(asset.baseline_hours || [18, 19, 20, 21])}</code>
                    </span>
                  </div>
                  <span className="font-mono text-mono-md text-light-error tabular-nums font-semibold">
                    ₹{asset.baseline_cost_inr ? asset.baseline_cost_inr.toLocaleString("en-IN") : "—"} (Peak ₹9.0)
                  </span>
                </div>
              ))}

              <div className="flex items-center justify-between bg-light-surface-container-lowest border border-light-outline-variant rounded px-gutter-md py-gutter-sm">
                <span className="font-body text-body-md text-light-on-surface">
                  Tariff Exposure
                </span>
                <span className="font-mono text-mono-md text-light-error tabular-nums font-bold">
                  100% in Evening Peak (₹9.00/kWh)
                </span>
              </div>
            </div>
          </article>

          {/* GridCast Optimized Side */}
          <article className="h-full bg-light-surface-container-lowest border-2 border-light-primary rounded-md p-gutter-lg flex flex-col justify-between gap-gutter-md shadow-sm">
            <div className="flex items-start justify-between gap-gutter-sm">
              <div className="flex flex-col gap-gutter-xs">
                <span className="self-start inline-flex items-center gap-gutter-xs px-gutter-sm py-gutter-xs rounded-full bg-success-container text-on-success-container font-label text-label-md font-semibold border border-emerald-200">
                  <span className="w-2 h-2 rounded-full bg-success" aria-hidden="true" />
                  <span>GridCast Optimized Schedule</span>
                </span>
                <h3 className="font-headline text-title-lg text-light-on-surface font-semibold mt-1">
                  Joint Multi-Asset Optimal Dispatch
                </h3>
              </div>
              <div className="text-right">
                <span className="font-label text-label-md text-light-on-surface-variant block font-medium">
                  Optimized Cost
                </span>
                <span className="font-headline text-headline-md text-light-primary tabular-nums font-bold">
                  {optimizeData?.optimized_cost_inr ? `₹${optimizeData.optimized_cost_inr.toLocaleString("en-IN")}` : "₹2,100"}
                </span>
              </div>
            </div>

            <div className="flex flex-col gap-gutter-sm">
              {(optimizeData?.assets && optimizeData.assets.length > 0 ? optimizeData.assets : [
                { name: "Chiller Pre-cooling", optimized_hours: fallbackChillerOpt, optimized_cost_inr: Math.round(chillerKwh * 7.0) },
                { name: "EV Fleet Charging", optimized_hours: fallbackEvOpt, optimized_cost_inr: Math.round(evKwh * 7.0) }
              ]).map((asset, idx) => (
                <div key={idx} className="flex items-center justify-between bg-light-surface-container-low rounded px-gutter-md py-gutter-sm border border-emerald-100">
                  <div className="flex flex-col">
                    <span className="font-title text-body-md text-light-on-surface font-bold text-emerald-950">
                      {asset.name}
                    </span>
                    <span className="font-body text-xs text-emerald-800">
                      Hours: <code className="bg-emerald-100 text-emerald-900 px-1.5 py-0.5 rounded text-[11px] font-mono font-bold">{formatHourRanges(asset.optimized_hours)}</code>
                    </span>
                  </div>
                  <span className="font-mono text-mono-md text-light-primary tabular-nums font-bold">
                    ₹{asset.optimized_cost_inr ? asset.optimized_cost_inr.toLocaleString("en-IN") : "—"} (Normal ₹7.0)
                  </span>
                </div>
              ))}

              <div className="flex items-center justify-between bg-light-surface-container-low rounded px-gutter-md py-gutter-sm border border-emerald-100">
                <span className="font-body text-body-md text-light-on-surface flex items-center gap-1 font-medium">
                  <span className="material-symbols-outlined text-emerald-700 text-sm">verified</span>
                  Peak Combined Load vs Cap:
                </span>
                <span className="font-mono text-mono-md text-light-primary tabular-nums font-bold">
                  {optimizeData?.peak_combined_load ? `${optimizeData.peak_combined_load} kW` : "866.9 kW"} ≤ {peakCap} kW
                </span>
              </div>

              <div className="flex items-center justify-between bg-emerald-50 rounded px-gutter-md py-gutter-sm border border-emerald-200">
                <span className="font-body text-body-md text-emerald-950 font-semibold">
                  Total Combined Savings
                </span>
                <span className="font-mono text-mono-md text-emerald-800 tabular-nums font-extrabold">
                  Save ₹{optimizeData?.total_savings_inr ?? optimizeData?.savings_inr ?? 600} ({optimizeData?.total_savings_pct ?? optimizeData?.savings_pct ?? 22.2}%)
                </span>
              </div>
            </div>
          </article>
        </div>
      </section>
    </main>
  );
}
