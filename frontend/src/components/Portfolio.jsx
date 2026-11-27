import React, { useState, useEffect, useMemo } from "react";
import { useNavigate } from "react-router-dom";
import {
  fetchPortfolioSummary,
  fetchBuildings,
  createBuilding,
  updateBuilding,
  deleteBuilding,
} from "../api";

export default function Portfolio() {
  const navigate = useNavigate();

  // Data states
  const [summary, setSummary] = useState(null);
  const [buildings, setBuildings] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  // Search & Filter
  const [searchTerm, setSearchTerm] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");

  // Modal states for Add/Edit
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingBuilding, setEditingBuilding] = useState(null);
  const [formSubmitting, setFormSubmitting] = useState(false);
  const [formError, setFormError] = useState(null);

  // Form values
  const [formName, setFormName] = useState("");
  const [formType, setFormType] = useState("Office");
  const [formSqm, setFormSqm] = useState(10000);
  const [formStatus, setFormStatus] = useState("Optimized");
  const [formSavings, setFormSavings] = useState("");
  const [formEnergy, setFormEnergy] = useState("");

  // Delete confirmation modal state
  const [deletingBuilding, setDeletingBuilding] = useState(null);
  const [isDeleting, setIsDeleting] = useState(false);

  // Load portfolio summary and buildings
  const loadData = async () => {
    setLoading(true);
    setError(null);
    try {
      const [sumRes, bRes] = await Promise.all([
        fetchPortfolioSummary(),
        fetchBuildings(),
      ]);
      setSummary(sumRes);
      setBuildings(bRes);
    } catch (err) {
      setError(err.message || "Failed to load portfolio data");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  // Filtered buildings
  const filteredBuildings = useMemo(() => {
    return buildings.filter((b) => {
      const matchesSearch =
        b.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
        b.type.toLowerCase().includes(searchTerm.toLowerCase());
      const matchesFilter =
        statusFilter === "all" || b.status.toLowerCase() === statusFilter.toLowerCase();
      return matchesSearch && matchesFilter;
    });
  }, [buildings, searchTerm, statusFilter]);

  // Open modal for Create
  const handleOpenAddModal = () => {
    setEditingBuilding(null);
    setFormName("");
    setFormType("Office");
    setFormSqm(10000);
    setFormStatus("Optimized");
    setFormSavings("");
    setFormEnergy("");
    setFormError(null);
    setIsModalOpen(true);
  };

  // Open modal for Edit
  const handleOpenEditModal = (b) => {
    setEditingBuilding(b);
    setFormName(b.name);
    setFormType(b.type);
    setFormSqm(b.sqm);
    setFormStatus(b.status || "Optimized");
    setFormSavings(b.monthly_savings_inr ? String(b.monthly_savings_inr) : "");
    setFormEnergy(b.energy_shifted_kwh ? String(b.energy_shifted_kwh) : "");
    setFormError(null);
    setIsModalOpen(true);
  };

  // Handle Form Submit (POST or PUT)
  const handleFormSubmit = async (e) => {
    e.preventDefault();
    if (!formName.trim()) {
      setFormError("Building name is required");
      return;
    }
    const sqmNum = Number(formSqm);
    if (!sqmNum || sqmNum <= 0) {
      setFormError("Square footage / sqm must be greater than 0");
      return;
    }

    setFormSubmitting(true);
    setFormError(null);
    try {
      const payload = {
        name: formName.trim(),
        type: formType,
        sqm: sqmNum,
        status: formStatus,
        monthly_savings_inr: formSavings ? Number(formSavings) : 0.0,
        energy_shifted_kwh: formEnergy ? Number(formEnergy) : 0.0,
      };

      if (editingBuilding) {
        await updateBuilding(editingBuilding.id, payload);
      } else {
        await createBuilding(payload);
      }
      setIsModalOpen(false);
      await loadData();
    } catch (err) {
      setFormError(err.message || "Failed to save building");
    } finally {
      setFormSubmitting(false);
    }
  };

  // Handle Delete
  const handleDeleteConfirm = async () => {
    if (!deletingBuilding) return;
    setIsDeleting(true);
    try {
      await deleteBuilding(deletingBuilding.id);
      setDeletingBuilding(null);
      await loadData();
    } catch (err) {
      alert("Failed to delete building: " + err.message);
    } finally {
      setIsDeleting(false);
    }
  };

  return (
    <main className="flex-1 p-gutter-lg lg:p-gutter-xl max-w-[1440px] w-full mx-auto flex flex-col gap-gutter-lg">
      {/* Portfolio Title & Subheading */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-gutter-md">
        <div>
          <h1 className="font-headline text-headline-lg lg:text-display-md text-light-on-surface font-bold tracking-tight">
            Portfolio Command Center
          </h1>
          <p className="font-body text-body-md text-light-on-surface-variant">
            Centralized ToU peak demand orchestration, real-time telemetry &amp; asset savings across all managed facilities
          </p>
        </div>
        <button
          type="button"
          onClick={handleOpenAddModal}
          className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-md bg-light-primary text-light-on-primary font-title text-sm font-semibold hover:bg-light-primary-container shadow-sm transition-all duration-150 cursor-pointer self-start sm:self-auto"
        >
          <span className="material-symbols-outlined text-lg" aria-hidden="true">add_circle</span>
          <span>Add New Building</span>
        </button>
      </div>

      {/* Top Row: Aggregated Portfolio KPIs */}
      <section className="grid grid-cols-1 sm:grid-cols-3 gap-gutter-md lg:gap-gutter-lg items-stretch">
        {/* Card 1: Total Portfolio Savings */}
        <article className="h-full bg-light-surface-container-lowest border border-light-outline-variant rounded-md p-gutter-lg flex flex-col justify-between gap-gutter-sm shadow-sm relative overflow-hidden">
          <div className="flex items-center justify-between">
            <span className="font-label text-label-md text-light-on-surface-variant font-medium">
              Total Portfolio Savings
            </span>
            <span className="w-8 h-8 rounded-full bg-emerald-50 text-emerald-700 flex items-center justify-center border border-emerald-200">
              <span className="material-symbols-outlined text-base">payments</span>
            </span>
          </div>
          <span className="font-display text-display-lg-mobile lg:text-display-lg text-light-primary tabular-nums font-bold tracking-tight">
            {summary ? `₹${summary.total_savings_inr.toLocaleString("en-IN")}` : "₹—"}
          </span>
          <span className="font-body text-body-sm text-light-on-surface-variant flex items-center gap-1">
            <span className="font-semibold text-emerald-800">Monthly projected cut</span> across active facilities
          </span>
        </article>

        {/* Card 2: Total Energy Shifted */}
        <article className="h-full bg-light-surface-container-lowest border border-light-outline-variant rounded-md p-gutter-lg flex flex-col justify-between gap-gutter-sm shadow-sm relative overflow-hidden">
          <div className="flex items-center justify-between">
            <span className="font-label text-label-md text-light-on-surface-variant font-medium">
              Total Energy Shifted
            </span>
            <span className="w-8 h-8 rounded-full bg-blue-50 text-blue-700 flex items-center justify-center border border-blue-200">
              <span className="material-symbols-outlined text-base">swap_calls</span>
            </span>
          </div>
          <span className="font-display text-display-lg-mobile lg:text-display-lg text-slate-800 tabular-nums font-bold tracking-tight">
            {summary ? `${summary.total_energy_shifted_kwh.toLocaleString("en-IN")} kWh` : "— kWh"}
          </span>
          <span className="font-body text-body-sm text-light-on-surface-variant">
            Peak hours consumption shifted to solar / off-peak windows
          </span>
        </article>

        {/* Card 3: Total Buildings */}
        <article className="h-full bg-light-surface-container-lowest border border-light-outline-variant rounded-md p-gutter-lg flex flex-col justify-between gap-gutter-sm shadow-sm relative overflow-hidden">
          <div className="flex items-center justify-between">
            <span className="font-label text-label-md text-light-on-surface-variant font-medium">
              Total Managed Facilities
            </span>
            <span className="w-8 h-8 rounded-full bg-amber-50 text-amber-700 flex items-center justify-center border border-amber-200">
              <span className="material-symbols-outlined text-base">domain</span>
            </span>
          </div>
          <span className="font-display text-display-lg-mobile lg:text-display-lg text-light-on-surface tabular-nums font-bold tracking-tight">
            {summary ? summary.buildings_count : "—"}
          </span>
          <span className="font-body text-body-sm text-light-on-surface-variant flex items-center gap-2">
            <span className="inline-block w-2 h-2 rounded-full bg-emerald-600" />
            <span>Active on GridCast Multi-Building SaaS Engine</span>
          </span>
        </article>
      </section>

      {/* Action & Filter Bar */}
      <section className="bg-light-surface-container-lowest border border-light-outline-variant rounded-md p-gutter-md flex flex-wrap items-center justify-between gap-gutter-md shadow-xs">
        <div className="flex flex-wrap items-center gap-gutter-sm flex-1 min-w-[280px]">
          {/* Search Input */}
          <div className="relative flex-1 min-w-[220px]">
            <span className="material-symbols-outlined absolute left-3 top-1/2 -translate-y-1/2 text-light-on-surface-variant text-base pointer-events-none">
              search
            </span>
            <input
              type="text"
              placeholder="Search buildings by name or type..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="w-full pl-9 pr-3 py-1.5 rounded border border-light-outline-variant bg-light-surface-container-low text-xs font-body text-light-on-surface placeholder:text-light-on-surface-variant focus:outline-none focus:border-light-primary focus:bg-white"
            />
          </div>

          {/* Status Filters */}
          <div className="flex items-center gap-1">
            {["all", "optimized", "warning"].map((status) => (
              <button
                key={status}
                type="button"
                onClick={() => setStatusFilter(status)}
                className={`px-3 py-1.5 rounded text-xs font-title font-semibold capitalize transition-colors ${
                  statusFilter === status
                    ? "bg-light-primary text-light-on-primary shadow-xs"
                    : "bg-light-surface-container text-light-on-surface-variant hover:bg-light-surface-container-high hover:text-light-on-surface"
                }`}
              >
                {status}
              </button>
            ))}
          </div>
        </div>

        <div className="text-xs font-mono text-light-on-surface-variant">
          Showing <span className="font-bold text-light-on-surface">{filteredBuildings.length}</span> of {buildings.length} facilities
        </div>
      </section>

      {/* Error / Loading Indicators */}
      {error && (
        <div className="p-4 bg-red-50 border border-red-200 text-red-800 rounded-md text-xs font-mono">
          ⚠️ {error}
        </div>
      )}

      {loading ? (
        <div className="py-16 flex flex-col items-center justify-center gap-3 text-light-on-surface-variant">
          <div className="w-8 h-8 border-3 border-light-primary border-t-transparent rounded-full animate-spin" />
          <span className="font-mono text-xs">Loading portfolio database...</span>
        </div>
      ) : filteredBuildings.length === 0 ? (
        <div className="bg-light-surface-container-lowest border border-dashed border-light-outline-variant rounded-md py-16 px-6 text-center flex flex-col items-center justify-center gap-3">
          <span className="material-symbols-outlined text-4xl text-light-on-surface-variant/60">
            domain_disabled
          </span>
          <h3 className="font-headline text-title-md text-light-on-surface font-semibold">
            No buildings match your criteria
          </h3>
          <p className="text-xs text-light-on-surface-variant max-w-sm">
            Try adjusting your search query, or click "Add New Building" to expand your managed portfolio.
          </p>
          <button
            type="button"
            onClick={handleOpenAddModal}
            className="mt-2 px-4 py-2 rounded bg-light-primary text-light-on-primary text-xs font-semibold cursor-pointer"
          >
            + Register New Facility
          </button>
        </div>
      ) : (
        /* Building Cards Grid */
        <section className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-gutter-md lg:gap-gutter-lg">
          {filteredBuildings.map((b) => {
            const isWarning = b.status?.toLowerCase() === "warning";
            const sqft = Math.round(b.sqm / 0.0929);

            return (
              <article
                key={b.id}
                className="bg-light-surface-container-lowest border border-light-outline-variant rounded-md p-gutter-lg flex flex-col justify-between gap-gutter-md shadow-sm hover:shadow-md transition-shadow duration-150"
              >
                {/* Header & Status */}
                <div className="flex flex-col gap-1.5">
                  <div className="flex items-start justify-between gap-2">
                    <h2 className="font-headline text-title-lg text-light-on-surface font-semibold truncate">
                      {b.name}
                    </h2>
                    <span
                      className={`shrink-0 inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-mono font-bold uppercase tracking-wider ${
                        isWarning
                          ? "bg-amber-100 text-amber-900 border border-amber-300"
                          : "bg-emerald-100 text-emerald-900 border border-emerald-300"
                      }`}
                    >
                      <span
                        className={`w-1.5 h-1.5 rounded-full ${
                          isWarning ? "bg-amber-600 animate-pulse" : "bg-emerald-600"
                        }`}
                      />
                      <span>{b.status || "Optimized"}</span>
                    </span>
                  </div>

                  <div className="flex items-center gap-2 text-xs text-light-on-surface-variant font-medium">
                    <span className="text-emerald-900 font-semibold">{b.type}</span>
                    <span>·</span>
                    <span>{b.sqm.toLocaleString()} m² ({sqft.toLocaleString()} sq ft)</span>
                  </div>
                </div>

                {/* Metrics Breakdown */}
                <div className="grid grid-cols-2 gap-2 p-2.5 rounded bg-light-surface-container-low border border-light-outline-variant/60">
                  <div className="flex flex-col">
                    <span className="text-[10px] font-label text-light-on-surface-variant uppercase tracking-wider font-semibold">
                      Monthly Savings
                    </span>
                    <span className="font-headline text-headline-sm text-light-primary font-bold tabular-nums">
                      ₹{Math.round(b.monthly_savings_inr).toLocaleString("en-IN")}
                    </span>
                    <span className="text-[10px] text-light-on-surface-variant">Estimated</span>
                  </div>

                  <div className="flex flex-col border-l border-light-outline-variant/60 pl-2.5">
                    <span className="text-[10px] font-label text-light-on-surface-variant uppercase tracking-wider font-semibold">
                      Shifted Peak Load
                    </span>
                    <span className="font-headline text-headline-sm text-slate-800 font-bold tabular-nums">
                      {Math.round(b.energy_shifted_kwh).toLocaleString("en-IN")}
                    </span>
                    <span className="text-[10px] text-light-on-surface-variant">kWh / month</span>
                  </div>
                </div>

                {/* Action Buttons */}
                <div className="flex items-center justify-between pt-2 border-t border-light-outline-variant gap-2">
                  <button
                    type="button"
                    onClick={() => navigate(`/building/${b.id}`)}
                    className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded bg-light-primary text-light-on-primary font-title text-xs font-semibold hover:bg-light-primary-container shadow-xs transition-colors cursor-pointer"
                  >
                    <span className="material-symbols-outlined text-sm">monitoring</span>
                    <span>View Dashboard</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => handleOpenEditModal(b)}
                    className="p-1.5 rounded text-light-on-surface-variant hover:text-light-on-surface hover:bg-light-surface-container border border-light-outline-variant transition-colors cursor-pointer"
                    title="Edit facility parameters"
                    aria-label={`Edit ${b.name}`}
                  >
                    <span className="material-symbols-outlined text-base">edit</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setDeletingBuilding(b)}
                    className="p-1.5 rounded text-red-600 hover:text-red-700 hover:bg-red-50 border border-light-outline-variant hover:border-red-200 transition-colors cursor-pointer"
                    title="Delete facility from portfolio"
                    aria-label={`Delete ${b.name}`}
                  >
                    <span className="material-symbols-outlined text-base">delete</span>
                  </button>
                </div>
              </article>
            );
          })}
        </section>
      )}

      {/* Add / Edit CRUD Modal */}
      {isModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-xs p-4">
          <div className="bg-white rounded-lg shadow-xl border border-light-outline-variant max-w-md w-full overflow-hidden animate-in fade-in zoom-in-95 duration-150">
            <header className="px-6 py-4 bg-light-surface-container border-b border-light-outline-variant flex items-center justify-between">
              <h3 className="font-headline text-title-lg text-light-on-surface font-semibold flex items-center gap-2">
                <span className="material-symbols-outlined text-light-primary">
                  {editingBuilding ? "edit" : "add_business"}
                </span>
                <span>{editingBuilding ? "Edit Facility Details" : "Register New Facility"}</span>
              </h3>
              <button
                type="button"
                onClick={() => setIsModalOpen(false)}
                className="text-light-on-surface-variant hover:text-light-on-surface"
              >
                <span className="material-symbols-outlined text-lg">close</span>
              </button>
            </header>

            <form onSubmit={handleFormSubmit} className="p-6 flex flex-col gap-4 text-xs">
              {formError && (
                <div className="p-3 bg-red-50 border border-red-200 text-red-700 rounded font-mono">
                  ⚠️ {formError}
                </div>
              )}

              <label className="flex flex-col gap-1">
                <span className="font-semibold text-slate-700">Building Name *</span>
                <input
                  type="text"
                  required
                  placeholder="e.g. Pune Cyber Park"
                  value={formName}
                  onChange={(e) => setFormName(e.target.value)}
                  className="p-2 rounded border border-light-outline-variant bg-white text-xs font-body focus:outline-none focus:border-light-primary"
                />
              </label>

              <div className="grid grid-cols-2 gap-3">
                <label className="flex flex-col gap-1">
                  <span className="font-semibold text-slate-700">Space Type *</span>
                  <select
                    value={formType}
                    onChange={(e) => setFormType(e.target.value)}
                    className="p-2 rounded border border-light-outline-variant bg-white text-xs font-body focus:outline-none focus:border-light-primary"
                  >
                    <option value="Office">Commercial Office</option>
                    <option value="Retail">Retail Hub / Mall</option>
                    <option value="Healthcare">Hospital / Healthcare</option>
                    <option value="Warehouse/storage">Logistics / Warehouse</option>
                    <option value="Education">Education Campus</option>
                    <option value="Hospitality">Hotel / Convention</option>
                  </select>
                </label>

                <label className="flex flex-col gap-1">
                  <span className="font-semibold text-slate-700">Floor Area (m²) *</span>
                  <input
                    type="number"
                    required
                    min="100"
                    step="any"
                    value={formSqm}
                    onChange={(e) => setFormSqm(e.target.value)}
                    className="p-2 rounded border border-light-outline-variant bg-white text-xs font-mono focus:outline-none focus:border-light-primary"
                  />
                  <span className="text-[10px] text-slate-400">
                    ≈ {Math.round((Number(formSqm) || 0) / 0.0929).toLocaleString()} sq ft
                  </span>
                </label>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <label className="flex flex-col gap-1">
                  <span className="font-semibold text-slate-700">Status</span>
                  <select
                    value={formStatus}
                    onChange={(e) => setFormStatus(e.target.value)}
                    className="p-2 rounded border border-light-outline-variant bg-white text-xs font-body focus:outline-none focus:border-light-primary"
                  >
                    <option value="Optimized">Optimized (Active ToU)</option>
                    <option value="Warning">Warning (Peak Spill)</option>
                    <option value="Baseline">Baseline (Unmanaged)</option>
                  </select>
                </label>

                <label className="flex flex-col gap-1">
                  <span className="font-semibold text-slate-700">Est. Monthly Savings (₹)</span>
                  <input
                    type="number"
                    step="any"
                    placeholder="Auto-calculated if blank"
                    value={formSavings}
                    onChange={(e) => setFormSavings(e.target.value)}
                    className="p-2 rounded border border-light-outline-variant bg-white text-xs font-mono focus:outline-none focus:border-light-primary"
                  />
                </label>
              </div>

              <label className="flex flex-col gap-1">
                <span className="font-semibold text-slate-700">Peak Energy Shifted (kWh / month)</span>
                <input
                  type="number"
                  step="any"
                  placeholder="Auto-calculated if blank"
                  value={formEnergy}
                  onChange={(e) => setFormEnergy(e.target.value)}
                  className="p-2 rounded border border-light-outline-variant bg-white text-xs font-mono focus:outline-none focus:border-light-primary"
                />
              </label>

              <footer className="pt-4 border-t border-light-outline-variant flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setIsModalOpen(false)}
                  className="px-4 py-2 rounded text-slate-700 hover:bg-slate-100 font-semibold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={formSubmitting}
                  className="px-4 py-2 rounded bg-light-primary text-light-on-primary font-semibold hover:bg-light-primary-container shadow-xs transition-colors disabled:opacity-50 cursor-pointer"
                >
                  {formSubmitting
                    ? "Saving..."
                    : editingBuilding
                    ? "Update Facility"
                    : "Add Facility"}
                </button>
              </footer>
            </form>
          </div>
        </div>
      )}

      {/* Delete Confirmation Modal */}
      {deletingBuilding && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-xs p-4">
          <div className="bg-white rounded-lg shadow-xl border border-light-outline-variant max-w-sm w-full p-6 flex flex-col gap-4 animate-in fade-in zoom-in-95 duration-150">
            <div className="w-10 h-10 rounded-full bg-red-100 text-red-600 flex items-center justify-center">
              <span className="material-symbols-outlined text-xl">delete_forever</span>
            </div>
            <div>
              <h3 className="font-headline text-title-md font-semibold text-slate-900">
                Delete {deletingBuilding.name}?
              </h3>
              <p className="text-xs text-slate-600 mt-1">
                Are you sure you want to remove this facility from the portfolio? This will remove all associated telemetry and recalculate portfolio KPIs.
              </p>
            </div>
            <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setDeletingBuilding(null)}
                className="px-3 py-1.5 rounded text-xs font-semibold text-slate-700 hover:bg-slate-100 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={isDeleting}
                onClick={handleDeleteConfirm}
                className="px-3 py-1.5 rounded text-xs font-semibold bg-red-600 text-white hover:bg-red-700 transition-colors disabled:opacity-50 cursor-pointer"
              >
                {isDeleting ? "Deleting..." : "Confirm Delete"}
              </button>
            </div>
          </div>
        </div>
      )}
    </main>
  );
}
