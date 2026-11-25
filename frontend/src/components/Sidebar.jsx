import React from "react";

export default function Sidebar({ activeTab, setActiveTab }) {
  const navItems = [
    { id: "building", label: "Building View", icon: "monitoring" },
    { id: "unseen", label: "Unseen Building", icon: "add_chart" },
    { id: "portfolio", label: "Portfolio", icon: "domain" },
    { id: "how-it-works", label: "How It Works", icon: "psychology" },
  ];

  return (
    <aside className="w-full lg:w-60 shrink-0 border-b lg:border-b-0 lg:border-r border-light-outline-variant bg-light-surface-container-low lg:min-h-screen flex flex-col justify-between p-gutter-md gap-gutter-lg">
      <div className="flex flex-col gap-gutter-lg">
        {/* Brand Mark */}
        <div className="flex items-center gap-gutter-sm px-gutter-sm py-gutter-xs cursor-pointer" onClick={() => setActiveTab("building")}>
          <div className="w-9 h-9 rounded bg-light-primary flex items-center justify-center text-light-on-primary shrink-0 shadow-sm">
            <span className="material-symbols-outlined text-title-lg" aria-hidden="true">
              electric_bolt
            </span>
          </div>
          <div className="flex flex-col">
            <span className="font-headline text-title-lg text-light-on-surface font-semibold">
              GridCast
            </span>
            <span className="font-mono text-mono-sm text-light-on-surface-variant">
              ToU Energy AI
            </span>
          </div>
        </div>

        {/* Primary Navigation */}
        <nav aria-label="Primary navigation" className="flex flex-row lg:flex-col gap-gutter-xs overflow-x-auto">
          {navItems.map((item) => {
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`flex items-center gap-gutter-sm px-gutter-sm py-gutter-sm rounded font-label text-label-lg whitespace-nowrap transition-colors duration-state-change text-left ${
                  isActive
                    ? "bg-light-secondary-container text-light-on-secondary-container font-semibold"
                    : "text-light-on-surface-variant hover:bg-light-surface-container hover:text-light-on-surface"
                }`}
              >
                <span
                  className="material-symbols-outlined text-title-lg"
                  style={isActive ? { fontVariationSettings: "'FILL' 1" } : {}}
                  aria-hidden="true"
                >
                  {item.icon}
                </span>
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>
      </div>

      {/* Bottom Utility & Profile */}
      <div className="hidden lg:flex flex-col gap-gutter-sm pt-gutter-md border-t border-light-outline-variant">
        <div className="px-gutter-sm py-gutter-xs rounded bg-light-surface-container border border-light-outline-variant flex flex-col gap-gutter-xs">
          <span className="font-label text-label-md text-light-on-surface-variant font-medium">
            Active Tariff Grid
          </span>
          <span className="font-mono text-mono-sm text-light-on-surface font-semibold">
            BESCOM HT-2a · ToU
          </span>
        </div>
        <div className="flex items-center gap-gutter-sm px-gutter-sm py-gutter-xs">
          <div className="w-8 h-8 rounded-full bg-light-primary-container text-light-on-primary-container flex items-center justify-center font-label text-label-md shrink-0 font-bold">
            AM
          </div>
          <div className="flex flex-col min-w-0">
            <span className="font-label text-label-md text-light-on-surface font-semibold truncate">
              Arjun Mehta
            </span>
            <span className="font-body text-body-sm text-light-on-surface-variant truncate">
              Facility Director
            </span>
          </div>
        </div>
      </div>
    </aside>
  );
}
