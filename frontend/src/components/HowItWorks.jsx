import React from "react";

export default function HowItWorks({ setActiveTab }) {
  const featureGains = [
    { feature: "lag_1h", gain: "82.70%", desc: "Direct previous hour load (immediate thermal inertia)" },
    { feature: "lag_168h", gain: "9.41%", desc: "Same hour previous week (weekly schedule recurrence)" },
    { feature: "hour", gain: "2.80%", desc: "Hour of day (diurnal business operating cycle)" },
    { feature: "lag_24h", gain: "2.25%", desc: "Same hour previous day (daily seasonality)" },
    { feature: "airTemperature", gain: "0.69%", desc: "Outdoor ambient dry-bulb temperature (°C)" },
    { feature: "primaryspaceusage", gain: "0.55%", desc: "Commercial occupancy category (Office, Healthcare, etc.)" },
    { feature: "sqm", gain: "0.42%", desc: "Gross building conditioned area" },
  ];

  return (
    <main className="flex-1 p-gutter-lg lg:p-gutter-xl max-w-[1440px] w-full mx-auto flex flex-col gap-gutter-xl">
      {/* Core Premise Banner */}
      <section className="bg-light-surface-container-lowest border border-light-outline-variant rounded-md p-gutter-lg flex flex-col md:flex-row items-start md:items-center justify-between gap-gutter-lg shadow-sm">
        <div className="flex flex-col gap-gutter-xs max-w-prose">
          <h2 className="font-headline text-headline-lg text-light-on-surface font-semibold">
            Same cooling comfort. Lower electricity rate.
          </h2>
          <p className="font-body text-body-lg text-light-on-surface-variant text-pretty">
            Commercial buildings pay up to 2.5× more per kWh during daytime Peak hours. GridCast does not ask you to turn off cooling—it uses AI forecasting and mathematical optimization to run heavy chillers when power is cheapest.
          </p>
        </div>
        <div className="shrink-0 bg-light-surface-container-low border border-light-outline-variant rounded-md px-gutter-lg py-gutter-md flex flex-col gap-gutter-xs shadow-sm">
          <span className="font-label text-label-md text-light-on-surface-variant font-medium">
            Verified Savings Range
          </span>
          <span className="font-headline text-headline-lg text-light-primary tabular-nums font-bold">
            15% – 25%
          </span>
          <span className="font-body text-body-sm text-light-on-surface-variant">
            Without reducing total kWh
          </span>
        </div>
      </section>

      {/* 3-Step Pipeline */}
      <section aria-label="Three-step optimization pipeline" className="grid grid-cols-1 lg:grid-cols-3 gap-gutter-lg items-stretch">
        {/* Step 1: LightGBM */}
        <article className="h-full bg-light-surface-container-lowest border border-light-outline-variant rounded-md p-gutter-lg flex flex-col justify-between gap-gutter-md shadow-sm">
          <div className="flex flex-col gap-gutter-md">
            <div className="flex items-center justify-between">
              <span className="w-10 h-10 rounded bg-light-secondary-container text-light-on-secondary-container flex items-center justify-center">
                <span className="material-symbols-outlined text-headline-md" aria-hidden="true">
                  query_stats
                </span>
              </span>
              <span className="font-mono text-mono-sm text-light-on-surface-variant bg-light-surface-container-low px-gutter-sm py-gutter-xs rounded border border-light-outline-variant font-medium">
                Step 1 · LightGBM
              </span>
            </div>
            <div className="flex flex-col gap-gutter-xs">
              <h3 className="font-headline text-title-lg text-light-on-surface font-semibold">
                Load Forecasting
              </h3>
              <p className="font-body text-body-md text-light-on-surface-variant text-pretty">
                LightGBM forecasts tomorrow&#39;s 24-hour energy load (kWh) based on local weather, hour of day, occupancy patterns, and building metadata—both for historical facilities and unseen buildings.
              </p>
            </div>
          </div>
          <div className="pt-gutter-md border-t border-light-outline-variant flex flex-col gap-gutter-xs">
            <span className="font-label text-label-md text-light-on-surface font-semibold">
              Key Model Inputs
            </span>
            <div className="flex flex-wrap gap-gutter-xs">
              <span className="font-mono text-mono-sm bg-light-surface-container-low px-gutter-sm py-gutter-xs rounded text-light-on-surface border border-light-outline-variant">
                Ambient Temp
              </span>
              <span className="font-mono text-mono-sm bg-light-surface-container-low px-gutter-sm py-gutter-xs rounded text-light-on-surface border border-light-outline-variant">
                Sq Ft &amp; Type
              </span>
              <span className="font-mono text-mono-sm bg-light-surface-container-low px-gutter-sm py-gutter-xs rounded text-light-on-surface border border-light-outline-variant">
                Hour / Weekday
              </span>
            </div>
          </div>
        </article>

        {/* Step 2: OR-Tools */}
        <article className="h-full bg-light-surface-container-lowest border border-light-outline-variant rounded-md p-gutter-lg flex flex-col justify-between gap-gutter-md shadow-sm">
          <div className="flex flex-col gap-gutter-md">
            <div className="flex items-center justify-between">
              <span className="w-10 h-10 rounded bg-light-secondary-container text-light-on-secondary-container flex items-center justify-center">
                <span className="material-symbols-outlined text-headline-md" aria-hidden="true">
                  calculate
                </span>
              </span>
              <span className="font-mono text-mono-sm text-light-on-surface-variant bg-light-surface-container-low px-gutter-sm py-gutter-xs rounded border border-light-outline-variant font-medium">
                Step 2 · OR-Tools
              </span>
            </div>
            <div className="flex flex-col gap-gutter-xs">
              <h3 className="font-headline text-title-lg text-light-on-surface font-semibold">
                Schedule Optimization
              </h3>
              <p className="font-body text-body-md text-light-on-surface-variant text-pretty">
                Google OR-Tools solves a mixed-integer linear program (MILP) against your utility&#39;s Time-of-Use tariff to find the mathematically cheapest valid contiguous chiller schedule.
              </p>
            </div>
          </div>
          <div className="pt-gutter-md border-t border-light-outline-variant flex flex-col gap-gutter-xs">
            <span className="font-label text-label-md text-light-on-surface font-semibold">
              Hard Constraints Honored
            </span>
            <div className="flex flex-wrap gap-gutter-xs">
              <span className="font-mono text-mono-sm bg-light-surface-container-low px-gutter-sm py-gutter-xs rounded text-light-on-surface border border-light-outline-variant">
                4-Hour Contiguous Block
              </span>
              <span className="font-mono text-mono-sm bg-light-surface-container-low px-gutter-sm py-gutter-xs rounded text-light-on-surface border border-light-outline-variant">
                950 kW Peak Demand Cap
              </span>
            </div>
          </div>
        </article>

        {/* Step 3: Automated Load Shifting */}
        <article className="h-full bg-light-surface-container-lowest border border-light-outline-variant rounded-md p-gutter-lg flex flex-col justify-between gap-gutter-md shadow-sm">
          <div className="flex flex-col gap-gutter-md">
            <div className="flex items-center justify-between">
              <span className="w-10 h-10 rounded bg-success-container text-on-success-container flex items-center justify-center">
                <span className="material-symbols-outlined text-headline-md" aria-hidden="true">
                  savings
                </span>
              </span>
              <span className="font-mono text-mono-sm text-on-success-container bg-success-container px-gutter-sm py-gutter-xs rounded font-semibold border border-emerald-200">
                Step 3 · Dispatch
              </span>
            </div>
            <div className="flex flex-col gap-gutter-xs">
              <h3 className="font-headline text-title-lg text-light-on-surface font-semibold">
                Off-Peak Load Shifting
              </h3>
              <p className="font-body text-body-md text-light-on-surface-variant text-pretty">
                The building pre-cools during cheaper hours (₹5.50 or ₹7.00/kWh) and avoids expensive Peak hours (₹9.00/kWh), automatically cutting energy bills by over 20%.
              </p>
            </div>
          </div>
          <div className="pt-gutter-md border-t border-light-outline-variant flex flex-col gap-gutter-xs">
            <span className="font-label text-label-md text-light-on-surface font-semibold">
              Operational Outcome
            </span>
            <div className="flex flex-wrap gap-gutter-xs">
              <span className="font-mono text-mono-sm bg-success-container px-gutter-sm py-gutter-xs rounded text-on-success-container font-semibold">
                15%–25% Cost Cut
              </span>
              <span className="font-mono text-mono-sm bg-light-surface-container-low px-gutter-sm py-gutter-xs rounded text-light-on-surface border border-light-outline-variant">
                Zero Comfort Loss
              </span>
            </div>
          </div>
        </article>
      </section>

      {/* Model Performance & Feature Importance Section */}
      <section className="bg-light-surface-container-lowest border border-light-outline-variant rounded-md p-gutter-lg flex flex-col gap-gutter-md shadow-sm">
        <header className="flex flex-wrap items-center justify-between gap-gutter-sm border-b border-light-outline-variant pb-gutter-sm">
          <div>
            <h2 className="font-headline text-title-lg text-light-on-surface font-semibold">
              LightGBM Forecaster Performance &amp; Feature Importance
            </h2>
            <p className="font-body text-body-sm text-light-on-surface-variant">
              Trained on ASHRAE BDG2 chilled water meter dataset (11,366 samples, 8,255 train / 3,111 test). Test WMAPE: 8.09%, Test MAE: 16.94 kWh (vs baseline MAE 228.52 kWh).
            </p>
          </div>
          <span className="font-mono text-mono-sm bg-light-secondary-container text-light-on-secondary-container px-gutter-sm py-gutter-xs rounded font-semibold">
            17 Verified Features
          </span>
        </header>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-sm">
            <thead className="bg-light-surface-container-low border-b border-light-outline-variant">
              <tr>
                <th className="px-4 py-2 font-semibold text-slate-700">Feature Name</th>
                <th className="px-4 py-2 font-semibold text-slate-700">Feature Importance Gain</th>
                <th className="px-4 py-2 font-semibold text-slate-700">Physical Interpretation</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-light-outline-variant font-mono">
              {featureGains.map((f) => (
                <tr key={f.feature} className="hover:bg-light-surface-container-low">
                  <td className="px-4 py-2 font-semibold text-emerald-800">{f.feature}</td>
                  <td className="px-4 py-2 text-slate-900 font-bold">{f.gain}</td>
                  <td className="px-4 py-2 font-body text-slate-600 text-xs">{f.desc}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Call to Action Footer Strip */}
      <section className="bg-light-surface-container-low border border-light-outline-variant rounded-md p-gutter-lg flex flex-wrap items-center justify-between gap-gutter-md shadow-sm">
        <div className="flex flex-col gap-gutter-xs">
          <h3 className="font-headline text-title-lg text-light-on-surface font-semibold">
            Want to test the model on a new property?
          </h3>
          <p className="font-body text-body-sm text-light-on-surface-variant">
            Run a Zero-Shot Forecast using only building type, square footage, climate zone, and weather.
          </p>
        </div>
        <div className="flex items-center gap-gutter-sm">
          <button
            type="button"
            onClick={() => setActiveTab("building")}
            className="px-gutter-md py-gutter-sm rounded border border-light-outline-variant bg-light-surface-container-lowest text-light-on-surface font-label text-label-lg hover:bg-light-surface-container transition-colors duration-state-change font-semibold"
          >
            View Live Building
          </button>
          <button
            type="button"
            onClick={() => setActiveTab("unseen")}
            className="px-gutter-md py-gutter-sm rounded bg-light-primary text-light-on-primary font-label text-label-lg hover:bg-light-primary-container transition-colors duration-state-change font-semibold shadow-sm"
          >
            Try Zero-Shot Predictor
          </button>
        </div>
      </section>
    </main>
  );
}
