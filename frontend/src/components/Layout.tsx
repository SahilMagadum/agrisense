import {
  BarChart3,
  BookOpen,
  ChevronRight,
  FlaskConical,
  Home,
  Leaf,
  Menu,
  ShieldCheck,
  SlidersHorizontal,
  X,
} from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";
import { NavLink, useLocation } from "react-router-dom";
import { useHealth } from "../hooks/useApi";
import { useTechnicalView } from "./TechnicalViewContext";

const NAV_ITEMS = [
  {
    to: "/",
    label: "Home",
    description: "A quick summary of your field checks",
    icon: Home,
    preload: () => import("../pages/Home"),
  },
  {
    to: "/prediction",
    label: "Get advice",
    description: "Crop suggestion and a separate leaf photo check",
    icon: SlidersHorizontal,
    preload: () => import("../pages/Prediction"),
  },
  {
    to: "/experiments",
    label: "Check results",
    description: "See how advice holds up when readings are missing",
    icon: FlaskConical,
    preload: () => import("../pages/Experiments"),
  },
  {
    to: "/analytics",
    label: "Field insights",
    description: "What the numbers mean for your field",
    icon: BarChart3,
    preload: () => import("../pages/Analytics"),
  },
  {
    to: "/about",
    label: "How it works",
    description: "A simple guide and important limits",
    icon: BookOpen,
    preload: () => import("../pages/About"),
  },
];

function HealthPill() {
  const { data, isLoading, isError } = useHealth();

  if (isLoading) {
    return (
      <div className="rounded-md border border-[#E5EAE5] bg-[#F5F7F5] px-3 py-2 text-xs text-[#737B73]">
        Checking connection…
      </div>
    );
  }
  if (isError || !data) {
    return (
      <div className="rounded-md border border-[#D99A9A]/60 bg-[#FBEDED] px-3 py-2 text-xs text-[#A33A3A]">
        Connection lost · please try again shortly
      </div>
    );
  }

  const ready = data.status === "ok" && data.db_ready && data.models_ready;
  const dot = ready ? "bg-[#245C40]" : data.status === "ok" ? "bg-[#9A6B18]" : "bg-[#A33A3A]";
  return (
    <div className="rounded-md border border-[#E5EAE5] bg-white px-3 py-2">
      <div className="flex items-center gap-2 text-xs font-medium text-[#202820]">
        <span className={`h-2 w-2 shrink-0 rounded-full ${dot}`} />
        {ready ? "System ready" : `Status: ${data.status}`}
      </div>
      <div className="mt-1.5 flex gap-2 text-[11px] text-[#737B73]">
        <span>Data {data.db_ready ? "ready" : "down"}</span>
        <span>·</span>
        <span>Advice {data.models_ready ? "ready" : "pending"}</span>
      </div>
    </div>
  );
}

export function Layout({ children }: { children: ReactNode }) {
  const [mobileOpen, setMobileOpen] = useState(false);
  const { technicalView, toggleTechnicalView } = useTechnicalView();
  const location = useLocation();
  const current = NAV_ITEMS.find((item) => item.to === location.pathname) ?? NAV_ITEMS[0];

  useEffect(() => setMobileOpen(false), [location.pathname]);

  useEffect(() => {
    if (!mobileOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setMobileOpen(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [mobileOpen]);

  const renderSidebar = (showCloseButton: boolean) => (
    <div className="flex h-full flex-col justify-between bg-white p-5">
      <div>
        <div className="flex items-center justify-between px-1 py-2">
          <NavLink to="/" className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 items-center justify-center rounded-md bg-[#245C40] text-white">
              <Leaf className="h-5 w-5" />
            </span>
            <span>
              <span className="block text-sm font-semibold text-[#202820]">AgriSense</span>
              <span className="block text-[11px] text-[#737B73]">Agricultural Intelligence</span>
            </span>
          </NavLink>
          {showCloseButton && (
            <button
              type="button"
              onClick={() => setMobileOpen(false)}
              aria-label="Close navigation menu"
              className="rounded-md p-1.5 text-[#737B73] hover:bg-[#F5F7F5] lg:hidden"
            >
              <X className="h-5 w-5" />
            </button>
          )}
        </div>

        <nav aria-label="Main navigation" className="mt-8 space-y-1">
          {NAV_ITEMS.map(({ to, label, icon: Icon, preload }) => (
            <NavLink
              key={to}
              to={to}
              end={to === "/"}
              onMouseEnter={() => void preload()}
              onFocus={() => void preload()}
              className={({ isActive }) =>
                `flex items-center gap-3 rounded-md px-3 py-2 text-sm transition-colors ${
                  isActive
                    ? "border-l-2 border-[#245C40] bg-[#DCEFE2]/70 font-medium text-[#245C40]"
                    : "border-l-2 border-transparent text-[#737B73] hover:bg-[#F5F7F5] hover:text-[#202820]"
                }`
              }
            >
              <Icon className="h-4 w-4 shrink-0" />
              {label}
            </NavLink>
          ))}
        </nav>
      </div>

      <div className="space-y-3 border-t border-[#E5EAE5] pt-4">
        <HealthPill />
        <div className="flex items-start gap-2 text-[11px] leading-relaxed text-[#737B73]">
          <ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#245C40]" />
          <span>Leaf photos and crop advice are separate. We never guess when data is missing.</span>
        </div>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-white text-[#202820]">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 focus:rounded-md focus:bg-[#245C40] focus:px-3 focus:py-2 focus:text-sm focus:font-semibold focus:text-[#202820]"
      >
        Skip to content
      </a>

      <aside className="fixed inset-y-0 left-0 z-30 hidden w-64 border-r border-[#E5EAE5] bg-white lg:block">
        {renderSidebar(false)}
      </aside>

      <header className="sticky top-0 z-30 flex items-center justify-between border-b border-[#E5EAE5] bg-white px-4 py-3 lg:hidden">
        <NavLink to="/" className="flex items-center gap-2">
          <span className="flex h-8 w-8 items-center justify-center rounded-md bg-[#245C40] text-white">
            <Leaf className="h-4 w-4" />
          </span>
          <span className="text-sm font-semibold text-[#202820]">AgriSense</span>
        </NavLink>
        <button
          type="button"
          onClick={() => setMobileOpen(true)}
          aria-label="Open navigation menu"
          aria-expanded={mobileOpen}
          className="rounded-md border border-[#E5EAE5] p-2 text-[#202820] hover:bg-[#F5F7F5]"
        >
          <Menu className="h-5 w-5" />
        </button>
      </header>

      {mobileOpen && (
        <div className="fixed inset-0 z-40 lg:hidden" role="dialog" aria-modal="true" aria-label="Navigation menu">
          <div className="fixed inset-0 bg-black/30" onClick={() => setMobileOpen(false)} />
          <aside className="fixed inset-y-0 left-0 z-50 w-72 border-r border-[#E5EAE5] bg-white">
            {renderSidebar(true)}
          </aside>
        </div>
      )}

      <div className="lg:pl-64">
        <header className="sticky top-0 z-20 hidden h-14 items-center justify-between border-b border-[#E5EAE5] bg-white px-6 lg:flex">
          <div className="flex items-center gap-2 text-sm">
            <span className="text-[#737B73]">Workspace</span>
            <ChevronRight className="h-4 w-4 text-[#A8B0A8]" />
            <span className="font-medium text-[#202820]">{current.label}</span>
          </div>
          <div className="flex items-center gap-3">
            <span className="chip">Agricultural Intelligence Platform</span>
            <div className="h-7 w-7 rounded-full bg-[#DCEFE2] text-center text-[11px] font-semibold leading-7 text-[#245C40]">
              AS
            </div>
          </div>
        </header>
        <main id="main-content" className="page-shell">
          <div className="mb-7 flex flex-wrap items-end justify-between gap-3 border-b border-[#E5EAE5] pb-4">
            <div>
              <p className="eyebrow">{current.label}</p>
              <p className="mt-1 text-sm text-[#737B73]">{current.description}</p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                role="switch"
                aria-checked={technicalView}
                onClick={toggleTechnicalView}
                className={`inline-flex items-center gap-2 rounded-full border px-3 py-1 text-xs font-medium transition-colors ${
                  technicalView
                    ? "border-[#245C40]/30 bg-[#DCEFE2] text-[#245C40]"
                    : "border-[#E5EAE5] bg-white text-[#737B73] hover:bg-[#F5F7F5] hover:text-[#202820]"
                }`}
              >
                <span
                  className={`h-2 w-2 rounded-full ${
                    technicalView ? "bg-[#245C40]" : "bg-[#A8B0A8]"
                  }`}
                />
                Technical view
              </button>
              <span className="chip">Live data</span>
            </div>
          </div>
          {children}
        </main>
      </div>
    </div>
  );
}
