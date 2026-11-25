import React, { useState, useMemo } from "react";

export default function PortfolioOverview({ setActiveTab, portfolioData }) {
  const [searchQuery, setSearchQuery] = useState("");
  const [filterStatus, setFilterStatus] = useState("all");

  const initialBuildings = [
    {
      id: "horizon",
      name: "Horizon Tech Park · Tower B",
      type: "Office · 140,000 sq ft",
      location: "Bengaluru · BESCOM",
      monthlySavings: "₹12,167",
      status: "Optimized",
    },
    {
      id: "apex",
      name: "Apex Cold Logistics · Plant 2",
      type: "Factory · 210,000 sq ft",
      location: "Pune · MSEDCL",
      monthlySavings: "₹24,800",
      status: "Optimized",
    },
    {
      id: "meridian",
      name: "Meridian Retail Galleria",
      type: "Retail · 95,000 sq ft",
      location: "Mumbai · MSEDCL",
      monthlySavings: "₹9,855",
      status: "Baseline",
    },
    {
      id: "stjude",
      name: "St. Jude Medical Center",
      type: "Healthcare · 165,000 sq ft",
      location: "Bengaluru · BESCOM",
      monthlySavings: "₹19,200",
      status: "Optimized",
    },
    {
      id: "cybergate",
      name: "CyberGateway IT Complex",
      type: "Office · 320,000 sq ft",
      location: "Hyderabad · TSSPDCL",
      monthlySavings: "₹38,400",
      status: "Optimized",
    },
    {
      id: "grandhyatt",
      name: "Grand Hyatt Convention",
      type: "Hospitality · 180,000 sq ft",
      location: "Delhi · BRPL",
      monthlySavings: "₹16,900",
      status: "Baseline",
    },
    {
      id: "biotech",
      name: "BioTech Innovation Hub",
      type: "Research / Lab · 110,000 sq ft",
      location: "Bengaluru · BESCOM",
      monthlySavings: "₹14,500",
      status: "Optimized",
    },
    {
      id: "metroplaza",
      name: "Metro Plaza Commercial",
      type: "Retail · 85,000 sq ft",
      location: "Chennai · TANGEDCO",
      monthlySavings: "₹9,450",
      status: "Optimized",
    },
  ];

  const filteredBuildings = useMemo(() => {
    return initialBuildings.filter((b) => {
      const matchesSearch =
        b.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
        b.location.toLowerCase().includes(searchQuery.toLowerCase()) ||
        b.type.toLowerCase().includes(searchQuery.toLowerCase());
      const matchesFilter =
        filterStatus === "all" || b.status.toLowerCase() === filterStatus.toLowerCase();
      return matchesSearch && matchesFilter;
    });
  }, [searchQuery, filterStatus]);

  const countOptimized = initialBuildings.filter((b) => b.status === "Optimized").length;
  const countBaseline = initialBuildings.filter((b) => b.status === "Baseline").length;

  return (
    <main className="flex-1 p-gutter-lg lg:p-gutter-xl max-w-[1440px] w-full mx-auto flex flex-col gap-gutter-lg">
      {/* Enterprise Summary Strip */}
      <section className="grid grid-cols-1 md:grid-cols-3 gap-gutter-lg items-stretch">
        <article className="h-full bg-light-surface-container-lowest border border-light-outline-variant rounded-md p-gutter-lg flex flex-col justify-between gap-gutter-sm shadow-sm">
          <span className="font-label text-label-md text-light-on-surface-variant font-medium">
            Total Est. Monthly Savings
          </span>
          <span className="font-display text-display-lg-mobile lg:text-display-lg text-light-primary tabular-nums font-bold">
            ₹108,450
          </span>
          <span className="font-body text-body-sm text-light-on-surface-variant">
            ₹1,301,400 annualized across 8 properties
          </span>
        </article>

        <article className="h-full bg-light-surface-container-lowest border border-light-outline-variant rounded-md p-gutter-lg flex flex-col justify-between gap-gutter-sm shadow-sm">
          <span className="font-label text-label-md text-light-on-surface-variant font-medium">
            Buildings Optimized
          </span>
          <span className="font-display text-display-lg-mobile lg:text-display-lg text-light-on-surface tabular-nums font-bold">
            {countOptimized} of {initialBuildings.length}
          </span>
          <span className="font-body text-body-sm text-light-on-surface-variant">
            {countBaseline} properties still running on Baseline
          </span>
        </article>

        <article className="h-full bg-light-surface-container-lowest border border-light-outline-variant rounded-md p-gutter-lg flex flex-col justify-between gap-gutter-sm shadow-sm">
          <span className="font-label text-label-md text-light-on-surface-variant font-medium">
            Portfolio Bill Reduction
          </span>
          <span className="font-display text-display-lg-mobile lg:text-display-lg text-light-primary tabular-nums font-bold">
            21.4%
          </span>
          <span className="font-body text-body-sm text-light-on-surface-variant">
            Average ToU tariff savings across fleet
          </span>
        </article>
      </section>

      {/* Filter Bar */}
      <section className="flex flex-wrap items-center justify-between gap-gutter-md">
        <div className="relative flex items-center w-full sm:w-80">
          <span className="material-symbols-outlined absolute left-3 text-light-on-surface-variant text-title-lg pointer-events-none" aria-hidden="true">
            search
          </span>
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Filter buildings by name or city..."
            className="w-full rounded border border-light-outline-variant bg-light-surface-container-lowest pl-10 pr-gutter-md py-gutter-sm font-body text-body-md text-light-on-surface placeholder:text-light-outline focus:border-light-primary focus:ring-1 focus:ring-light-primary focus:outline-none shadow-sm"
          />
        </div>
        <div className="flex items-center gap-gutter-sm">
          <button
            type="button"
            onClick={() => setFilterStatus("all")}
            className={`px-gutter-md py-gutter-xs rounded-full font-label text-label-md transition-colors ${
              filterStatus === "all"
                ? "bg-light-primary text-light-on-primary font-semibold"
                : "bg-light-surface-container-lowest border border-light-outline-variant text-light-on-surface hover:bg-light-surface-container-low"
            }`}
          >
            All ({initialBuildings.length})
          </button>
          <button
            type="button"
            onClick={() => setFilterStatus("Optimized")}
            className={`px-gutter-md py-gutter-xs rounded-full font-label text-label-md transition-colors ${
              filterStatus === "Optimized"
                ? "bg-light-primary text-light-on-primary font-semibold"
                : "bg-light-surface-container-lowest border border-light-outline-variant text-light-on-surface hover:bg-light-surface-container-low"
            }`}
          >
            Optimized ({countOptimized})
          </button>
          <button
            type="button"
            onClick={() => setFilterStatus("Baseline")}
            className={`px-gutter-md py-gutter-xs rounded-full font-label text-label-md transition-colors ${
              filterStatus === "Baseline"
                ? "bg-light-primary text-light-on-primary font-semibold"
                : "bg-light-surface-container-lowest border border-light-outline-variant text-light-on-surface hover:bg-light-surface-container-low"
            }`}
          >
            Baseline ({countBaseline})
          </button>
        </div>
      </section>

      {/* Portfolio Table */}
      <div className="bg-light-surface-container-lowest border border-light-outline-variant rounded-md overflow-hidden shadow-sm">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead className="bg-light-surface-container-low border-b border-light-outline-variant">
              <tr>
                <th scope="col" className="px-gutter-md py-gutter-sm font-label text-label-md text-light-on-surface-variant font-semibold">
                  Building Name
                </th>
                <th scope="col" className="px-gutter-md py-gutter-sm font-label text-label-md text-light-on-surface-variant font-semibold">
                  Type &amp; Area
                </th>
                <th scope="col" className="px-gutter-md py-gutter-sm font-label text-label-md text-light-on-surface-variant font-semibold">
                  City / Tariff
                </th>
                <th scope="col" className="px-gutter-md py-gutter-sm font-label text-label-md text-light-on-surface-variant text-right font-semibold">
                  Est. Monthly Savings
                </th>
                <th scope="col" className="px-gutter-md py-gutter-sm font-label text-label-md text-light-on-surface-variant font-semibold">
                  Schedule Status
                </th>
                <th scope="col" className="px-gutter-md py-gutter-sm font-label text-label-md text-light-on-surface-variant text-right font-semibold">
                  Action
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-light-outline-variant font-body">
              {filteredBuildings.map((b) => (
                <tr key={b.id} className="hover:bg-light-surface-container-low transition-colors duration-state-change">
                  <td className="px-gutter-md py-gutter-md font-title text-title-md text-light-on-surface font-medium">
                    {b.name}
                  </td>
                  <td className="px-gutter-md py-gutter-md font-body text-body-sm text-light-on-surface-variant">
                    {b.type}
                  </td>
                  <td className="px-gutter-md py-gutter-md font-mono text-mono-sm text-light-on-surface">
                    {b.location}
                  </td>
                  <td className="px-gutter-md py-gutter-md font-mono text-mono-md text-light-primary text-right tabular-nums font-semibold">
                    {b.monthlySavings}
                  </td>
                  <td className="px-gutter-md py-gutter-md">
                    {b.status === "Optimized" ? (
                      <span className="inline-flex items-center gap-gutter-xs px-gutter-sm py-gutter-xs rounded-full bg-success-container text-on-success-container font-label text-label-md font-semibold border border-emerald-200">
                        <span className="w-2 h-2 rounded-full bg-success" aria-hidden="true" />
                        Optimized
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-gutter-xs px-gutter-sm py-gutter-xs rounded-full bg-warning-container text-on-warning-container font-label text-label-md font-semibold border border-amber-200">
                        <span className="w-2 h-2 rounded-full bg-warning" aria-hidden="true" />
                        Baseline
                      </span>
                    )}
                  </td>
                  <td className="px-gutter-md py-gutter-md text-right">
                    <button
                      type="button"
                      onClick={() => setActiveTab("building")}
                      className="font-label text-label-md text-light-primary hover:underline font-semibold"
                    >
                      {b.status === "Optimized" ? "Inspect" : "Optimize"}
                    </button>
                  </td>
                </tr>
              ))}
              {filteredBuildings.length === 0 && (
                <tr>
                  <td colSpan="6" className="px-gutter-md py-gutter-lg text-center text-slate-500 text-sm">
                    No buildings match your search query.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </main>
  );
}
