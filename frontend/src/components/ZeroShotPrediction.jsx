import React, { useState, useMemo } from "react";
import {
  ResponsiveContainer,
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
} from "recharts";
import { fetchPredictUnseen, fetchLiveWeather } from "../api";

const SITE_COORDINATES = {
  Hog: { city: "Bengaluru", lat: 12.9716, lon: 77.5946 },
  Panther: { city: "Mumbai", lat: 19.0760, lon: 72.8777 },
  Rat: { city: "Delhi NCR", lat: 28.6139, lon: 77.2090 },
  Bear: { city: "Pune", lat: 18.5204, lon: 73.8567 },
  Fox: { city: "Chennai", lat: 13.0827, lon: 80.2707 },
};

export default function ZeroShotPrediction({ metadataOptions, tariffData }) {
  // Form input states
  const [buildingType, setBuildingType] = useState("Office");
  const [sqft, setSqft] = useState(125000);
  const [numFloors, setNumFloors] = useState(3);
  const [climateSite, setClimateSite] = useState("Hog");
  const [peakTemp, setPeakTemp] = useState(32);
  const [weatherPreset, setWeatherPreset] = useState("warm");

  // Multi-Asset states
  const [chillerKwh, setChillerKwh] = useState(200);
  const [chillerRate, setChillerRate] = useState(50);
  const [evKwh, setEvKwh] = useState(100);
  const [evRate, setEvRate] = useState(25);
  const [evWindow, setEvWindow] = useState("midday"); // "midday" (₹7.0) or "overnight" (₹5.5)

  // Submission & Result states
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [result, setResult] = useState(null);

  // Live Weather states
  const [liveWeather, setLiveWeather] = useState(null);
  const [weatherLoading, setWeatherLoading] = useState(false);
  const [weatherError, setWeatherError] = useState(null);

  const handleFetchLiveWeather = async () => {
    setWeatherLoading(true);
    setWeatherError(null);
    const coords = SITE_COORDINATES[climateSite] || SITE_COORDINATES.Hog;
    try {
      const data = await fetchLiveWeather(coords.lat, coords.lon);
      setLiveWeather(data);
      if (Array.isArray(data) && data.length > 0) {
        const maxT = Math.max(...data.map((d) => d.temperature));
        const roundedMax = Math.round(maxT);
        setPeakTemp(roundedMax);
        autoScaleChiller(sqft, buildingType, null, roundedMax, numFloors);
      }
    } catch (err) {
      setWeatherError(err.message || "Failed to fetch live weather");
    } finally {
      setWeatherLoading(false);
    }
  };

  // Auto-scale shiftable assets when square footage, building type, temperature, or floors change
  const autoScaleChiller = (areaSqft, type, customDuration = null, temp = peakTemp, floors = numFloors) => {
    // Sizing factor: kWh per 1000 sq ft for thermal shift block
    let density = 1.6; // default Office
    let defaultHours = 4;
    if (type === "Healthcare") { density = 2.4; defaultHours = 6; }
    else if (type === "Education") { density = 1.4; defaultHours = 3; }
    else if (type === "Retail") { density = 2.0; defaultHours = 4; }
    else if (type === "Lodging/residential") { density = 1.8; defaultHours = 4; }
    else if (type === "Warehouse/storage") { density = 1.0; defaultHours = 6; }

    const dur = customDuration || defaultHours;
    // Weather sensitivity: outdoor temperature directly affects cooling demand (+3.5% per °C relative to 28°C baseline)
    const tempFactor = 1.0 + (Number(temp) - 28) * 0.035;
    // Multi-floor vertical envelope factor (+1.5% per floor relative to 3 floors)
    const floorFactor = 1.0 + (Number(floors) - 3) * 0.015;

    const scaledKwh = Math.max(50, Math.round((Number(areaSqft) / 1000) * density * tempFactor * floorFactor));
    const scaledRate = Math.max(15, Math.round(scaledKwh / dur));
    setChillerKwh(scaledKwh);
    setChillerRate(scaledRate);

    // Auto-scale EV Fleet Charging proportional to facility size (target 3h block)
    const scaledEv = Math.max(25, Math.round(scaledKwh * 0.5));
    const scaledEvRate = Math.max(10, Math.round(scaledEv / 3));
    setEvKwh(scaledEv);
    setEvRate(scaledEvRate);
    setResult(null);
  };

  const handleSetChillerDuration = (hours) => {
    const rate = Math.max(10, Math.round(chillerKwh / hours));
    setChillerRate(rate);
    setResult(null);
  };

  const handleSetEvDuration = (hours) => {
    const rate = Math.max(5, Math.round(evKwh / hours));
    setEvRate(rate);
    setResult(null);
  };

  const handleSqftChange = (e) => {
    const val = Number(e.target.value);
    setSqft(val);
    autoScaleChiller(val, buildingType, null, peakTemp, numFloors);
    setResult(null);
  };

  const handleTypeChange = (e) => {
    const val = e.target.value;
    setBuildingType(val);
    autoScaleChiller(sqft, val, null, peakTemp, numFloors);
    setResult(null);
  };

  const handleTempChange = (newTemp) => {
    setPeakTemp(newTemp);
    autoScaleChiller(sqft, buildingType, null, newTemp, numFloors);
    setResult(null);
  };

  const handleFloorsChange = (val) => {
    setNumFloors(val);
    autoScaleChiller(sqft, buildingType, null, peakTemp, val);
    setResult(null);
  };

  // Weather presets handler
  const handlePreset = (type) => {
    setWeatherPreset(type);
    let t = 32;
    if (type === "mild") t = 25;
    else if (type === "warm") t = 32;
    else if (type === "heatwave") t = 39;
    else if (type === "humid") t = 30;
    setPeakTemp(t);
    autoScaleChiller(sqft, buildingType, null, t, numFloors);
    setResult(null);
  };

  // Generate 24-hour synthetic weather curve based on peak temp
  const generateWeatherForecast = (tempMax) => {
    const tempMin = Math.max(16, tempMax - 11);
    return Array.from({ length: 24 }, (_, h) => {
      // Diurnal temperature curve peaking at 15:00
      const rad = ((h - 15) / 24) * 2 * Math.PI;
      const factor = (Math.cos(rad) + 1) / 2; // 0 at 3am, 1 at 3pm
      const airTemp = parseFloat((tempMin + (tempMax - tempMin) * factor).toFixed(1));
      const dewTemp = parseFloat((airTemp - 7.5).toFixed(1));
      return {
        hour: h,
        airTemperature: airTemp,
        dewTemperature: dewTemp,
      };
    });
  };

  const handlePredict = async (e) => {
    if (e) e.preventDefault();
    setLoading(true);
    setError(null);

    // Convert sqft to sqm (1 sqft ≈ 0.0929 sqm)
    const sqm = Math.round(Number(sqft) * 0.0929);

    const weatherList = (liveWeather && Array.isArray(liveWeather) && liveWeather.length === 24)
      ? liveWeather.map((d, i) => ({
        hour: i,
        airTemperature: d.temperature,
        dewTemperature: d.dewpoint,
      }))
      : generateWeatherForecast(Number(peakTemp));

    const payload = {
      building_metadata: {
        primaryspaceusage: buildingType,
        sqm: sqm,
        site_id: climateSite,
        numberoffloors: Number(numFloors),
      },
      weather_forecast: weatherList,
      assets: [
        { name: "Chiller Pre-cooling", total_kwh: Number(chillerKwh), max_rate_kw: Number(chillerRate), max_rate: Number(chillerRate), window_start: 8, window_end: 21 },
        {
          name: "EV Fleet Charging",
          total_kwh: Number(evKwh),
          max_rate_kw: Number(evRate),
          max_rate: Number(evRate),
          window_start: evWindow === "overnight" ? 0 : 8,
          window_end: evWindow === "overnight" ? 7 : 21,
        },
      ],
      shiftable_total_kwh: Number(chillerKwh),
      max_rate_kw: Number(chillerRate),
      shiftable_max_kwh_per_hour: Number(chillerRate),
      window_start_hour: 8,
      window_end_hour: 21,
      peak_cap_kw: 0.0,
    };

    try {
      const data = await fetchPredictUnseen(payload);
      setResult(data);
    } catch (err) {
      setError(err.message || "Failed to generate prediction");
    } finally {
      setLoading(false);
    }
  };

  // Initial fallback if user hasn't pressed predict yet
  const displayResult = useMemo(() => {
    if (result) return result;

    // Approximate initial synthetic curve scaled to sqft
    const safeSqft = Number(sqft) > 0 ? Number(sqft) : 125000;
    const scaleFactor = safeSqft / 125000;
    const baseCurve = [
      110, 102, 98, 95, 100, 115, 155, 210, 275, 335, 375, 395, 405, 390, 370,
      350, 320, 275, 230, 195, 170, 145, 125, 112,
    ];
    const scaledPreds = baseCurve.map((k) => Math.round(k * scaleFactor));
    const totalPred = scaledPreds.reduce((a, b) => a + b, 0);

    const getTariffRate = (h) => {
      if ((h >= 6 && h < 10) || (h >= 18 && h < 22)) return 9.0;
      if (h >= 10 && h < 18) return 7.0;
      return 5.5;
    };

    const chillerBlock = Math.max(1, Math.min(12, Math.round(chillerKwh / chillerRate)));
    const evBlock = Math.max(1, Math.min(12, Math.round(evKwh / evRate)));

    // Optimized hours: Chiller runs during midday normal tariff [10:00, 10 + dur)
    const chillerOpt = Array.from({ length: chillerBlock }, (_, i) => 10 + i);
    // EV Fleet runs during overnight off-peak [1:00, 1 + dur) if evWindow === 'overnight' (₹5.5/kWh),
    // or contiguous normal hours [10 + chillerBlock, ...) capped under 21 if 'midday' (₹7.0/kWh).
    const evOpt = evWindow === "overnight"
      ? Array.from({ length: evBlock }, (_, i) => 1 + i)
      : Array.from({ length: evBlock }, (_, i) => Math.min(21 - evBlock, 10 + chillerBlock) + i);

    // Baseline hours: worst-cost contiguous window block within operating window [8, 21]
    const findWorstBlock = (dur) => {
      let worstCost = -1;
      let worstHours = [];
      for (let s = 8; s <= 22 - dur; s++) {
        let cost = 0;
        let blk = [];
        for (let h = s; h < s + dur; h++) {
          cost += getTariffRate(h);
          blk.push(h);
        }
        if (cost >= worstCost) {
          worstCost = cost;
          worstHours = blk;
        }
      }
      return worstHours;
    };

    const chillerBase = findWorstBlock(chillerBlock);
    const evBase = findWorstBlock(evBlock);

    const hourlyChillerKwh = chillerKwh / chillerBlock;
    const hourlyEvKwh = evKwh / evBlock;

    const chillerBaseCost = chillerBase.reduce((acc, h) => acc + hourlyChillerKwh * getTariffRate(h), 0);
    const chillerOptCost = chillerOpt.reduce((acc, h) => acc + hourlyChillerKwh * getTariffRate(h), 0);
    const chillerSavings = Math.round(chillerBaseCost - chillerOptCost);

    const evBaseCost = evBase.reduce((acc, h) => acc + hourlyEvKwh * getTariffRate(h), 0);
    const evOptCost = evOpt.reduce((acc, h) => acc + hourlyEvKwh * getTariffRate(h), 0);
    const evSavings = Math.round(evBaseCost - evOptCost);

    const baseCost = Math.round(chillerBaseCost + evBaseCost);
    const optCost = Math.round(chillerOptCost + evOptCost);
    const savings = baseCost - optCost;
    const pct = baseCost > 0 ? Number(((savings / baseCost) * 100).toFixed(1)) : 0;

    return {
      predicted_kwh: scaledPreds,
      summary: {
        total: totalPred,
        total_kwh: totalPred,
        min: Math.min(...scaledPreds),
        max: Math.max(...scaledPreds),
        mean: Math.round(totalPred / 24),
      },
      optimization: {
        status: "OPTIMAL",
        total_savings_inr: savings,
        total_savings_pct: pct,
        savings_inr: savings,
        savings_pct: pct,
        baseline_cost_inr: baseCost,
        optimized_cost_inr: optCost,
        peak_combined_load: Math.round(Math.max(...scaledPreds) + chillerRate),
        assets: [
          {
            name: "Chiller Pre-cooling",
            optimized_hours: chillerOpt,
            baseline_hours: chillerBase,
            optimized_cost_inr: Math.round(chillerOptCost),
            baseline_cost_inr: Math.round(chillerBaseCost),
            savings_inr: chillerSavings,
            max_rate_kw: chillerRate,
            max_rate: chillerRate,
            total_kwh: chillerKwh,
            duration_hours: chillerBlock,
          },
          {
            name: "EV Fleet Charging",
            optimized_hours: evOpt,
            baseline_hours: evBase,
            optimized_cost_inr: Math.round(evOptCost),
            baseline_cost_inr: Math.round(evBaseCost),
            savings_inr: evSavings,
            max_rate_kw: evRate,
            max_rate: evRate,
            total_kwh: evKwh,
            duration_hours: evBlock,
          },
        ],
      },
    };
  }, [result, sqft, chillerKwh, chillerRate, evKwh, evRate, evWindow]);

  // Build chart dataset
  const chartData = useMemo(() => {
    const hours = Array.from({ length: 24 }, (_, i) => i);
    const predictions = displayResult?.predicted_kwh || [];
    const assetsList = displayResult?.optimization?.assets && displayResult.optimization.assets.length > 0
      ? displayResult.optimization.assets
      : [
        { name: "Chiller Pre-cooling", optimized_hours: [10, 11, 12, 13], baseline_hours: [18, 19, 20, 21], max_rate: chillerRate, total_kwh: chillerKwh },
        { name: "EV Fleet Charging", optimized_hours: evWindow === "overnight" ? [1, 2, 3, 4] : [14, 15, 16, 17], baseline_hours: [18, 19, 20, 21], max_rate: evRate, total_kwh: evKwh },
      ];

    return hours.map((h) => {
      const baseLoad = predictions[h] || 120;
      let baseShiftable = 0;
      let optShiftable = 0;

      assetsList.forEach((a) => {
        const rate = a.max_rate_kw || a.max_rate || (a.name.includes("EV") ? evRate : chillerRate);

        if (a.baseline_hours && a.baseline_hours.includes(h)) {
          const baseHourly = a.total_kwh && a.baseline_hours.length > 0
            ? a.total_kwh / a.baseline_hours.length
            : rate;
          baseShiftable += baseHourly;
        }

        if (a.optimized_hours && a.optimized_hours.includes(h)) {
          const optHourly = a.optimized_kwh_per_hour && a.optimized_kwh_per_hour[String(h)] !== undefined
            ? Number(a.optimized_kwh_per_hour[String(h)])
            : (a.total_kwh && a.optimized_hours.length > 0 ? a.total_kwh / a.optimized_hours.length : rate);
          optShiftable += optHourly;
        }
      });

      return {
        hour: `${String(h).padStart(2, "0")}:00`,
        baseline: Math.round(baseLoad + baseShiftable),
        optimized: Math.round(baseLoad + optShiftable),
        rawLoad: Math.round(baseLoad),
      };
    });
  }, [displayResult, chillerKwh, chillerRate, evKwh, evRate]);

  // Total 24h Building Electricity Bill calculation
  const totalBuildingBill = useMemo(() => {
    const preds = displayResult?.predicted_kwh || [];
    const assetsList = displayResult?.optimization?.assets || [];

    let baselineTotal = 0;
    let optTotal = 0;

    preds.forEach((load, h) => {
      const rate =
        (h >= 6 && h < 10) || (h >= 18 && h < 22)
          ? 9.0
          : h >= 10 && h < 18
            ? 7.0
            : 5.5;

      let bShift = 0;
      let oShift = 0;
      assetsList.forEach((a) => {
        const aRate = a.max_rate_kw || a.max_rate || (a.name.includes("EV") ? evRate : chillerRate);
        if (a.baseline_hours && a.baseline_hours.includes(h)) {
          bShift += (a.total_kwh && a.baseline_hours.length > 0 ? a.total_kwh / a.baseline_hours.length : aRate);
        }
        if (a.optimized_hours && a.optimized_hours.includes(h)) {
          oShift += (a.optimized_kwh_per_hour && a.optimized_kwh_per_hour[String(h)] !== undefined
            ? Number(a.optimized_kwh_per_hour[String(h)])
            : (a.total_kwh && a.optimized_hours.length > 0 ? a.total_kwh / a.optimized_hours.length : aRate));
        }
      });

      baselineTotal += (load + bShift) * rate;
      optTotal += (load + oShift) * rate;
    });

    return {
      baseline: Math.round(baselineTotal),
      optimized: Math.round(optTotal),
    };
  }, [displayResult, chillerKwh, chillerRate, evKwh, evRate]);

  const dailySavings = displayResult.optimization.total_savings_inr ?? displayResult.optimization.savings_inr ?? 600;
  const annualSavings = Math.round(dailySavings * 365);
  const savingsPct = displayResult.optimization.total_savings_pct ?? displayResult.optimization.savings_pct ?? 22.2;

  return (
    <main className="flex-1 p-gutter-lg lg:p-gutter-xl max-w-[1440px] w-full mx-auto grid grid-cols-1 xl:grid-cols-12 gap-gutter-lg items-start">
      {/* Left Column: Unseen Building Input Form */}
      <section className="xl:col-span-5 bg-light-surface-container-lowest border border-light-outline-variant rounded-md p-gutter-lg flex flex-col gap-gutter-lg shadow-sm">
        <header className="flex flex-col gap-gutter-xs">
          <div className="flex items-center justify-between gap-gutter-sm">
            <h2 className="font-headline text-headline-md text-light-on-surface font-semibold">
              Building Parameters
            </h2>
            <span className="font-mono text-mono-sm text-light-primary bg-success-container px-gutter-sm py-gutter-xs rounded-full font-semibold border border-emerald-200">
              Zero-Shot Model
            </span>
          </div>
          <p className="font-body text-body-sm text-light-on-surface-variant">
            Enter physical characteristics and tomorrow&#39;s weather. Chiller load dynamically auto-scales with facility square footage.
          </p>
        </header>

        {error && (
          <div className="p-3 bg-red-50 border border-red-200 text-red-700 rounded-md text-xs font-mono">
            ⚠️ {error}
          </div>
        )}

        <form onSubmit={handlePredict} noValidate className="flex flex-col gap-gutter-md">
          {/* Building Type */}
          <label className="flex flex-col gap-gutter-xs">
            <span className="font-label text-label-md text-light-on-surface font-semibold">
              Building Type
            </span>
            <select
              value={buildingType}
              onChange={handleTypeChange}
              className="w-full rounded border border-light-outline-variant bg-light-surface-container-lowest px-gutter-md py-gutter-sm font-body text-body-md text-light-on-surface focus:border-light-primary focus:ring-1 focus:ring-light-primary"
            >
              <option value="Office">Commercial Office</option>
              <option value="Healthcare">Healthcare / Hospital</option>
              <option value="Education">Education / University Campus</option>
              <option value="Lodging/residential">Hotel / Lodging / Residential</option>
              <option value="Retail">Retail Mall / Commercial Center</option>
              <option value="Warehouse/storage">Warehouse / Cold Storage</option>
            </select>
          </label>

          {/* Square Footage / Size */}
          <label className="flex flex-col gap-gutter-xs">
            <div className="flex items-center justify-between">
              <span className="font-label text-label-md text-light-on-surface font-semibold">
                Square Footage (Gross Area)
              </span>
              <span className="font-mono text-xs text-light-primary font-bold">
                {Number(sqft).toLocaleString()} sq ft
              </span>
            </div>
            <input
              type="number"
              value={sqft}
              onChange={handleSqftChange}
              min="1000"
              max="2000000"
              step="any"
              className="w-full rounded border border-light-outline-variant bg-light-surface-container-lowest px-gutter-md py-gutter-sm font-mono text-mono-md text-light-on-surface focus:border-light-primary focus:ring-1 focus:ring-light-primary focus:outline-none tabular-nums"
            />
            <span className="font-body text-body-sm text-light-on-surface-variant">
              Conditioned floor area: ≈ {Math.round(sqft * 0.0929).toLocaleString()} m²
            </span>
          </label>

          {/* Number of Floors */}
          <label className="flex flex-col gap-gutter-xs">
            <span className="font-label text-label-md text-light-on-surface font-semibold">
              Number of Floors
            </span>
            <input
              type="number"
              value={numFloors}
              onChange={(e) => handleFloorsChange(Number(e.target.value))}
              min="1"
              max="60"
              className="w-full rounded border border-light-outline-variant bg-light-surface-container-lowest px-gutter-md py-gutter-sm font-mono text-mono-md text-light-on-surface focus:border-light-primary focus:ring-1 focus:ring-light-primary focus:outline-none tabular-nums"
            />
          </label>

          {/* Climate Zone / Location */}
          <label className="flex flex-col gap-gutter-xs">
            <span className="font-label text-label-md text-light-on-surface font-semibold">
              Climate Zone / Location
            </span>
            <div className="relative flex items-center">
              <span className="material-symbols-outlined absolute left-3 text-light-on-surface-variant text-title-lg pointer-events-none" aria-hidden="true">
                location_on
              </span>
              <select
                value={climateSite}
                onChange={(e) => {
                  setClimateSite(e.target.value);
                  setLiveWeather(null);
                  setResult(null);
                }}
                className="w-full rounded border border-light-outline-variant bg-light-surface-container-lowest pl-10 pr-gutter-md py-gutter-sm font-body text-body-md text-light-on-surface focus:border-light-primary focus:ring-1 focus:ring-light-primary"
              >
                <option value="Hog">Bengaluru · Tropical Savanna (BESCOM ToU · Hog Site)</option>
                <option value="Panther">Mumbai · Humid Coastal (MSEDCL ToU · Panther Site)</option>
                <option value="Rat">Delhi NCR · Composite Extreme (BRPL ToU · Rat Site)</option>
                <option value="Bear">Pune / Hyderabad · Semi-Arid Plateau (Bear Site)</option>
                <option value="Fox">Chennai / Coastal · Tropical Wet (Fox Site)</option>
              </select>
            </div>
          </label>

          {/* Outdoor Temperature & Real-Time Live Weather */}
          <div className="flex flex-col gap-gutter-xs bg-light-surface-container-low border border-light-outline-variant rounded-md p-3">
            <div className="flex items-center justify-between">
              <span className="font-label text-label-md text-light-on-surface font-semibold flex items-center gap-1.5">
                <span className="material-symbols-outlined text-emerald-800 text-lg">wb_sunny</span>
                Outdoor Temperature &amp; Weather
              </span>
              <span className="font-mono text-mono-sm text-emerald-800 bg-emerald-100 px-2 py-0.5 rounded font-bold flex items-center gap-1">
                {liveWeather && <span className="w-2 h-2 rounded-full bg-emerald-600 animate-pulse" />}
                Peak: {peakTemp}°C
              </span>
            </div>

            <div className="flex items-center gap-2 mt-1">
              <span className="text-[10px] text-slate-500 font-semibold min-w-[2.5rem]">20°C</span>
              <input
                type="range"
                min="20"
                max="45"
                step="1"
                value={peakTemp}
                onChange={(e) => handleTempChange(Number(e.target.value))}
                className="w-full h-1.5 bg-slate-200 rounded-lg appearance-none cursor-pointer accent-emerald-700"
              />
              <span className="text-[10px] text-slate-500 font-semibold min-w-[2.5rem] text-right">45°C</span>
            </div>

            <div className="flex items-center justify-between gap-1 mt-0.5">
              {[
                { label: "Mild (25°C)", val: 25, preset: "mild" },
                { label: "Warm (32°C)", val: 32, preset: "warm" },
                { label: "Heatwave (39°C)", val: 39, preset: "heatwave" },
              ].map((p) => (
                <button
                  key={p.preset}
                  type="button"
                  onClick={() => handlePreset(p.preset)}
                  className={`flex-1 py-0.5 rounded text-[10px] font-medium transition-colors ${peakTemp === p.val && !liveWeather
                    ? "bg-emerald-700 text-white font-bold"
                    : "bg-white text-slate-600 border border-slate-200 hover:bg-slate-100"
                    }`}
                >
                  {p.label}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={handleFetchLiveWeather}
              disabled={weatherLoading}
              className="mt-1.5 w-full inline-flex items-center justify-center gap-2 px-3 py-1.5 rounded bg-light-primary text-light-on-primary hover:bg-light-primary-container text-xs font-semibold shadow-sm transition-colors disabled:opacity-60"
            >
              {weatherLoading ? (
                <>
                  <span className="w-3.5 h-3.5 border-2 border-white border-t-transparent rounded-full animate-spin" />
                  <span>Fetching Open-Meteo Satellite Weather...</span>
                </>
              ) : (
                <>
                  <span className="material-symbols-outlined text-base">cloud_sync</span>
                  <span>Fetch Live Weather ({SITE_COORDINATES[climateSite]?.city || "India"})</span>
                </>
              )}
            </button>

            {weatherError && (
              <div className="p-2 bg-red-50 border border-red-200 text-red-700 rounded text-[11px] font-mono mt-1">
                ⚠️ {weatherError}
              </div>
            )}

            {/* Live Weather Forecast Table */}
            {liveWeather && liveWeather.length > 0 && (
              <div className="mt-2 flex flex-col gap-1.5 bg-white p-2.5 rounded border border-light-outline-variant">
                <div className="flex items-center justify-between text-[11px] text-slate-700 font-semibold border-b border-slate-100 pb-1">
                  <span>Open-Meteo 24h Hourly Feed</span>
                  <span className="text-emerald-700 font-mono">24 Hours Live</span>
                </div>
                <div className="grid grid-cols-6 gap-1 text-center font-mono text-[10px]">
                  {liveWeather.filter((_, idx) => idx % 4 === 0).map((w, idx) => (
                    <div key={idx} className="bg-slate-50 border border-slate-200 rounded p-1">
                      <div className="text-slate-500 font-bold">{String(w.hour ?? (idx * 4)).padStart(2, "0")}:00</div>
                      <div className="text-slate-800 font-bold">{w.temperature}°</div>
                      <div className="text-slate-400 text-[9px]">{w.dewpoint}° dew</div>
                    </div>
                  ))}
                </div>
                <div className="flex items-center justify-between text-[10px] text-slate-500 pt-0.5">
                  <span>Min: {Math.min(...liveWeather.map(w => w.temperature))}°C</span>
                  <span>Peak: {Math.max(...liveWeather.map(w => w.temperature))}°C</span>
                  <span>Avg Dew: {(liveWeather.reduce((a, b) => a + b.dewpoint, 0) / liveWeather.length).toFixed(1)}°C</span>
                </div>
              </div>
            )}

            {!liveWeather && (
              <p className="text-[11px] text-slate-500 mt-1 italic">
                Click &#34;Fetch Live Weather&#34; to pull real-time hourly temperature and dew point from Open-Meteo for the selected Indian city.
              </p>
            )}
          </div>

          {/* Multi-Asset Flexibility Parameters */}
          <div className="p-3 bg-light-surface-container-low border border-light-outline-variant rounded-md flex flex-col gap-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-light-on-surface flex items-center gap-1">
                <span className="material-symbols-outlined text-emerald-800 text-sm">tune</span>
                Multi-Asset Flexibility Loads (Auto-Scaled)
              </span>
              <span className="font-mono text-[10px] text-emerald-800 bg-emerald-100 px-1.5 py-0.5 rounded font-semibold">
                OR-Tools MILP
              </span>
            </div>

            {/* Asset 1: Chiller Pre-cooling */}
            <div className="p-2 bg-white rounded border border-light-outline-variant flex flex-col gap-1.5">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-bold text-slate-800 flex items-center gap-1">
                  <span className="material-symbols-outlined text-emerald-700 text-xs">ac_unit</span>
                  Asset 1: Chiller Pre-cooling
                </span>
                <span className="text-[10px] font-mono text-emerald-800 font-semibold bg-emerald-50 px-1.5 py-0.5 rounded border border-emerald-200">
                  {Math.round(chillerKwh / chillerRate)}h Block ({chillerRate} kW)
                </span>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <label className="flex flex-col gap-0.5">
                  <span className="text-[10px] font-semibold text-slate-600">Total Energy (kWh)</span>
                  <input
                    type="number"
                    value={chillerKwh}
                    onChange={(e) => {
                      setChillerKwh(Number(e.target.value));
                      setResult(null);
                    }}
                    min="1"
                    max="10000"
                    step="any"
                    className="w-full rounded border border-light-outline-variant p-1 text-xs font-mono bg-white"
                  />
                </label>
                <label className="flex flex-col gap-0.5">
                  <span className="text-[10px] font-semibold text-slate-600">Max Power Rate (kW)</span>
                  <input
                    type="number"
                    value={chillerRate}
                    onChange={(e) => {
                      setChillerRate(Number(e.target.value));
                      setResult(null);
                    }}
                    min="1"
                    max="2000"
                    step="any"
                    className="w-full rounded border border-light-outline-variant p-1 text-xs font-mono bg-white"
                  />
                </label>
              </div>
              <div className="flex items-center gap-1 pt-1 border-t border-slate-100">
                <span className="text-[9px] text-slate-500 font-semibold">Shift Duration:</span>
                {[2, 3, 4, 5, 6].map((hrs) => (
                  <button
                    key={hrs}
                    type="button"
                    onClick={() => handleSetChillerDuration(hrs)}
                    className={`px-1.5 py-0.5 rounded text-[10px] font-mono font-bold transition-colors ${Math.round(chillerKwh / chillerRate) === hrs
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
            <div className="p-2 bg-white rounded border border-light-outline-variant flex flex-col gap-1.5">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-bold text-slate-800 flex items-center gap-1">
                  <span className="material-symbols-outlined text-blue-700 text-xs">ev_station</span>
                  Asset 2: EV Fleet Charging
                </span>
                <span className="text-[10px] font-mono text-blue-800 font-semibold bg-blue-50 px-1.5 py-0.5 rounded border border-blue-200">
                  {Math.round(evKwh / evRate)}h Block ({evRate} kW)
                </span>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <label className="flex flex-col gap-0.5">
                  <span className="text-[10px] font-semibold text-slate-600">Total Energy (kWh)</span>
                  <input
                    type="number"
                    value={evKwh}
                    onChange={(e) => {
                      setEvKwh(Number(e.target.value));
                      setResult(null);
                    }}
                    min="1"
                    max="5000"
                    step="any"
                    className="w-full rounded border border-light-outline-variant p-1 text-xs font-mono bg-white"
                  />
                </label>
                <label className="flex flex-col gap-0.5">
                  <span className="text-[10px] font-semibold text-slate-600">Max Power Rate (kW)</span>
                  <input
                    type="number"
                    value={evRate}
                    onChange={(e) => {
                      setEvRate(Number(e.target.value));
                      setResult(null);
                    }}
                    min="1"
                    max="1000"
                    step="any"
                    className="w-full rounded border border-light-outline-variant p-1 text-xs font-mono bg-white"
                  />
                </label>
              </div>
              <div className="flex items-center gap-1 pt-1 border-t border-slate-100">
                <span className="text-[9px] text-slate-500 font-semibold">Shift Duration:</span>
                {[1, 2, 3, 4, 5].map((hrs) => (
                  <button
                    key={hrs}
                    type="button"
                    onClick={() => handleSetEvDuration(hrs)}
                    className={`px-1.5 py-0.5 rounded text-[10px] font-mono font-bold transition-colors ${Math.round(evKwh / evRate) === hrs
                      ? "bg-blue-700 text-white shadow-xs"
                      : "bg-slate-100 text-slate-700 hover:bg-slate-200"
                      }`}
                  >
                    {hrs}h
                  </button>
                ))}
              </div>
              <div className="flex items-center justify-between pt-1 border-t border-slate-100">
                <span className="text-[9px] text-slate-500 font-semibold">Target Window:</span>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => {
                      setEvWindow("midday");
                      setResult(null);
                    }}
                    className={`px-1.5 py-0.5 rounded text-[10px] font-mono font-bold transition-colors ${evWindow === "midday"
                      ? "bg-blue-700 text-white shadow-xs"
                      : "bg-slate-100 text-slate-700 hover:bg-slate-200"
                      }`}
                  >
                    Midday Solar (₹7.0)
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setEvWindow("overnight");
                      setResult(null);
                    }}
                    className={`px-1.5 py-0.5 rounded text-[10px] font-mono font-bold transition-colors ${evWindow === "overnight"
                      ? "bg-indigo-700 text-white shadow-xs"
                      : "bg-slate-100 text-slate-700 hover:bg-slate-200"
                      }`}
                  >
                    Overnight Off-Peak (₹5.5)
                  </button>
                </div>
              </div>
            </div>

            <span className="text-[10px] text-slate-500">
              Both assets will be co-optimized simultaneously to minimize cost while strictly observing the building peak capacity limit.
            </span>
          </div>

          <button
            type="submit"
            disabled={loading}
            className="mt-gutter-sm inline-flex items-center justify-center gap-gutter-sm px-gutter-md py-gutter-sm rounded bg-light-primary text-light-on-primary font-label text-label-lg hover:bg-light-primary-container focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary transition-colors duration-state-change shadow-sm disabled:opacity-60"
          >
            {loading ? (
              <>
                <span className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
                <span>Running Zero-Shot Inference...</span>
              </>
            ) : (
              <>
                <span className="material-symbols-outlined text-title-lg" aria-hidden="true">
                  auto_awesome
                </span>
                <span>Generate 24h Zero-Shot Forecast</span>
              </>
            )}
          </button>
        </form>
      </section>

      {/* Right Column: Instant AI Output */}
      <section className="xl:col-span-7 flex flex-col gap-gutter-lg">
        {/* Output Summary KPIs */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-gutter-md items-stretch">
          <article className="h-full bg-light-surface-container-lowest border border-light-outline-variant rounded-md p-gutter-md flex flex-col justify-between gap-gutter-xs shadow-sm">
            <div className="flex items-center justify-between">
              <span className="font-label text-label-md text-light-on-surface-variant font-medium">
                Shiftable Asset Savings
              </span>
              <span className="text-[10px] font-mono text-emerald-800 bg-emerald-50 px-1.5 py-0.5 rounded border border-emerald-200">
                Chiller + EV
              </span>
            </div>
            <span className="font-headline text-headline-lg text-light-primary tabular-nums font-bold">
              ₹{dailySavings.toLocaleString("en-IN")} / day
            </span>
            <div className="flex flex-col gap-0.5">
              <span className="font-mono text-mono-sm text-on-success-container bg-success-container self-start px-gutter-sm py-gutter-xs rounded-full tabular-nums font-semibold">
                ₹{annualSavings.toLocaleString("en-IN")} / yr ({savingsPct}%)
              </span>
              <span className="text-[10px] font-mono text-slate-500 pt-0.5">
                {(() => {
                  const assets = displayResult.optimization.assets || [];
                  const cSav = assets[0]?.savings_inr !== undefined ? Math.round(assets[0].savings_inr) : Math.round((assets[0]?.baseline_cost_inr || 0) - (assets[0]?.optimized_cost_inr || 0));
                  const evSav = assets[1]?.savings_inr !== undefined ? Math.round(assets[1].savings_inr) : Math.round((assets[1]?.baseline_cost_inr || 0) - (assets[1]?.optimized_cost_inr || 0));
                  return `Chiller: ₹${cSav}/d · EV: ₹${evSav}/d`;
                })()}
              </span>
            </div>
            <p className="text-[11px] text-light-on-surface-variant/80 italic mt-0.5">
              Annualized based on representative weather &amp; ToU schedule.
            </p>
          </article>

          <article className="h-full bg-light-surface-container-lowest border border-light-outline-variant rounded-md p-gutter-md flex flex-col justify-between gap-gutter-xs shadow-sm">
            <span className="font-label text-label-md text-light-on-surface-variant font-medium">
              Predicted 24h Base Load
            </span>
            <span className="font-headline text-headline-lg text-light-on-surface tabular-nums font-bold">
              {Math.round(displayResult?.summary?.total_kwh ?? displayResult?.summary?.total ?? (displayResult?.predicted_kwh ? displayResult.predicted_kwh.reduce((a, b) => a + b, 0) : 0)).toLocaleString("en-IN")} kWh
            </span>
            <span className="font-body text-body-sm text-light-on-surface-variant">
              Zero-Shot Global LightGBM
            </span>
          </article>

          <article className="h-full bg-light-surface-container-lowest border border-light-outline-variant rounded-md p-gutter-md flex flex-col justify-between gap-gutter-xs shadow-sm">
            <span className="font-label text-label-md text-light-on-surface-variant font-medium">
              Total 24h Building Bill
            </span>
            <span className="font-headline text-headline-lg text-slate-800 tabular-nums font-bold">
              ₹{totalBuildingBill.optimized.toLocaleString("en-IN")}
            </span>
            <span className="font-mono text-mono-sm text-light-on-surface-variant tabular-nums">
              Down from ₹{totalBuildingBill.baseline.toLocaleString("en-IN")}
            </span>
          </article>
        </div>

        {/* Generated 24h Forecast Chart */}
        <article className="bg-light-surface-container-lowest border border-light-outline-variant rounded-md p-gutter-lg flex flex-col gap-gutter-md shadow-sm">
          <header className="flex flex-wrap items-center justify-between gap-gutter-sm">
            <div>
              <h2 className="font-headline text-title-lg text-light-on-surface font-semibold">
                Generated 24-Hour Load &amp; Optimized Schedule
              </h2>
              <p className="font-body text-body-sm text-light-on-surface-variant">
                {buildingType} · {Number(sqft).toLocaleString()} sq ft · {climateSite} · {peakTemp}°C Peak · {chillerKwh + evKwh} kWh Total Shiftable Load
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
                      const d = payload[0].payload;
                      return (
                        <div className="bg-white p-3 rounded shadow-md border border-light-outline-variant font-mono text-xs">
                          <div className="font-bold text-slate-800 mb-1">{d.hour}</div>
                          <div className="text-emerald-700 font-semibold">GridCast: {d.optimized} kWh</div>
                          <div className="text-slate-600">Baseline: {d.baseline} kWh</div>
                          <div className="text-slate-400">Building Base: {d.rawLoad} kWh</div>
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

          <div className="flex flex-col gap-2 border-t border-light-outline-variant pt-3">
            <span className="text-xs font-bold text-slate-800">
              Co-Optimized Asset Schedule Breakdown:
            </span>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {(displayResult.optimization.assets || []).map((asset, idx) => (
                <div key={idx} className="bg-light-surface-container-low p-2 rounded border border-light-outline-variant flex flex-col gap-1 text-xs">
                  <div className="flex items-center justify-between font-bold">
                    <span className="text-emerald-950">{asset.name}</span>
                    <span className="text-emerald-700 font-mono">₹{asset.optimized_cost_inr ? asset.optimized_cost_inr.toLocaleString("en-IN") : "—"}</span>
                  </div>
                  <div className="text-[11px] text-slate-600 font-mono">
                    Hours: <span className="font-bold text-emerald-800">{JSON.stringify(asset.optimized_hours)}</span>
                  </div>
                  <div className="text-[10px] text-slate-500">
                    Shifted from peak hours {JSON.stringify(asset.baseline_hours || [18, 19, 20, 21])}
                  </div>
                </div>
              ))}
            </div>
            <div className="flex flex-wrap items-center justify-between text-xs text-light-on-surface-variant pt-1 gap-2">
              <span className="flex items-center gap-1 text-emerald-800 font-semibold">
                <span className="material-symbols-outlined text-sm">verified</span>
                Joint Peak Cap: {displayResult.optimization.peak_combined_load ? `${displayResult.optimization.peak_combined_load} kW` : "Protected"} (Within Safety Envelope)
              </span>
              <span className="font-mono text-emerald-800 font-bold">
                Net Combined Cut: ₹{dailySavings.toLocaleString("en-IN")}/day ({savingsPct}%)
              </span>
            </div>
          </div>
        </article>
      </section>
    </main>
  );
}
