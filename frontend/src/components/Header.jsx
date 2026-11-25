import React from "react";

export default function Header({ activeTab, setActiveTab, healthStatus }) {
  const getHeaderInfo = () => {
    switch (activeTab) {
      case "unseen":
        return {
          title: "Unseen Building Prediction",
          subtitle: "Zero-Shot Forecasting for any commercial property not yet in the GridCast database",
        };
      case "portfolio":
        return {
          title: "Building Portfolio Overview",
          subtitle: "Enterprise view across all managed commercial properties, monthly savings, and schedule states",
        };
      case "how-it-works":
        return {
          title: "How It Works — Model Details",
          subtitle: "Plain-English architecture behind GridCast's 15%–25% commercial electricity bill reductions",
        };
      case "building":
      default:
        return {
          title: "Main Dashboard — Building View",
          subtitle: "24-hour AI load forecast, chiller schedule optimization, and Time-of-Use tariff alignment",
        };
    }
  };

  const { title, subtitle } = getHeaderInfo();
  const isConnected = healthStatus === "connected";

  return (
    <header className="sticky top-0 z-20 bg-light-surface border-b border-light-outline-variant px-gutter-lg lg:px-gutter-xl py-gutter-md flex flex-wrap items-center justify-between gap-gutter-md">
      <div className="flex flex-col">
        <h1 className="font-headline text-headline-md text-light-on-surface font-semibold">
          {title}
        </h1>
        <p className="font-body text-body-sm text-light-on-surface-variant">
          {subtitle}
        </p>
      </div>

      <div className="flex items-center gap-gutter-sm">
        {/* Status indicator */}
        <span
          role="status"
          className={`inline-flex items-center gap-gutter-xs px-gutter-sm py-gutter-xs rounded-full font-label text-label-md border ${
            isConnected
              ? "bg-success-container text-on-success-container border-emerald-200"
              : "bg-red-50 text-red-700 border-red-200"
          }`}
        >
          <span
            className={`w-2 h-2 rounded-full ${isConnected ? "bg-success animate-pulse" : "bg-red-600"}`}
            aria-hidden="true"
          />
          <span>{isConnected ? "Live ToU Sync · 24h" : "API Offline · Check Port 8000"}</span>
        </span>

        {/* Quick Action Button */}
        {activeTab !== "unseen" ? (
          <button
            type="button"
            onClick={() => setActiveTab("unseen")}
            className="inline-flex items-center justify-center gap-gutter-sm px-gutter-md py-gutter-sm rounded bg-light-primary text-light-on-primary font-label text-label-lg hover:bg-light-primary-container focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary transition-colors duration-state-change shadow-sm"
          >
            <span className="material-symbols-outlined text-title-lg" aria-hidden="true">
              bolt
            </span>
            <span>Predict Unseen Building</span>
          </button>
        ) : (
          <button
            type="button"
            onClick={() => setActiveTab("building")}
            className="inline-flex items-center justify-center gap-gutter-sm px-gutter-md py-gutter-sm rounded bg-light-primary text-light-on-primary font-label text-label-lg hover:bg-light-primary-container focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary transition-colors duration-state-change shadow-sm"
          >
            <span className="material-symbols-outlined text-title-lg" aria-hidden="true">
              monitoring
            </span>
            <span>View Building Dashboard</span>
          </button>
        )}
      </div>
    </header>
  );
}
