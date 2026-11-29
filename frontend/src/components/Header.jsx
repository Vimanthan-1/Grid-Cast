import React from "react";
import { useLocation, useNavigate } from "react-router-dom";

export default function Header({ activeTab, setActiveTab, healthStatus }) {
  const location = useLocation();
  const navigate = useNavigate();

  const getHeaderInfo = () => {
    const path = location.pathname;
    if (path === "/unseen" || activeTab === "unseen") {
      return {
        title: "Unseen Building Prediction",
        subtitle: "Zero-Shot Forecasting for any commercial property not yet in the GridCast database",
      };
    }
    if (path === "/" || path === "/portfolio" || activeTab === "portfolio") {
      return {
        title: "Portfolio Command Center",
        subtitle: "Enterprise view across all managed commercial properties, monthly savings, and schedule states",
      };
    }
    return {
      title: "Main Dashboard — Building View",
      subtitle: "24-hour AI load forecast, chiller schedule optimization, and Time-of-Use tariff alignment",
    };
  };

  const { title, subtitle } = getHeaderInfo();
  const isConnected = healthStatus === "connected";
  const isUnseen = location.pathname === "/unseen" || activeTab === "unseen";

  return (
    <header
      className="sticky top-0 z-30 bg-white/95 backdrop-blur-md border-b border-light-outline-variant px-gutter-lg lg:px-gutter-xl py-gutter-md flex flex-wrap items-center justify-between gap-gutter-md shadow-xs transition-shadow duration-150 shrink-0"
    >
      <div className="flex flex-col">
        <h1 className="font-headline text-headline-md text-light-on-surface font-semibold">
          {title}
        </h1>
        <p className="font-body text-body-sm text-light-on-surface-variant">
          {subtitle}
        </p>
      </div>

      <div className="flex items-center gap-gutter-sm">
        {/* Quick Action Button */}
        {!isUnseen ? (
          <button
            type="button"
            onClick={() => {
              if (setActiveTab) setActiveTab("unseen");
              navigate("/unseen");
            }}
            className="inline-flex items-center justify-center gap-gutter-sm px-gutter-md py-gutter-sm rounded bg-light-primary text-light-on-primary font-label text-label-lg hover:bg-light-primary-container focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary transition-colors duration-state-change shadow-sm cursor-pointer"
          >
            <span className="material-symbols-outlined text-title-lg" aria-hidden="true">
              bolt
            </span>
            <span>Predict Unseen Building</span>
          </button>
        ) : (
          <button
            type="button"
            onClick={() => {
              if (setActiveTab) setActiveTab("portfolio");
              navigate("/");
            }}
            className="inline-flex items-center justify-center gap-gutter-sm px-gutter-md py-gutter-sm rounded bg-light-primary text-light-on-primary font-label text-label-lg hover:bg-light-primary-container focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary transition-colors duration-state-change shadow-sm cursor-pointer"
          >
            <span className="material-symbols-outlined text-title-lg" aria-hidden="true">
              domain
            </span>
            <span>View Portfolio</span>
          </button>
        )}
      </div>
    </header>
  );
}
