import type { ReactNode } from "react";

interface GlassCardProps {
  children: ReactNode;
  className?: string;
  title?: string;
  subtitle?: string;
  badge?: ReactNode;
  actions?: ReactNode;
}

export function GlassCard({
  children,
  className = "",
  title,
  subtitle,
  badge,
  actions,
}: GlassCardProps) {
  return (
    <section
      className={`panel panel-pad ${className}`}
    >
      {(title || subtitle || badge || actions) && (
        <header className="mb-4 flex flex-wrap items-start justify-between gap-3 border-b border-[#E5EAE5] pb-3">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2.5">
              {title && (
                <h2 className="text-sm font-semibold text-[#202820]">{title}</h2>
              )}
              {badge}
            </div>
            {subtitle && <p className="subtle">{subtitle}</p>}
          </div>
          {actions && <div className="flex items-center gap-2">{actions}</div>}
        </header>
      )}
      {children}
    </section>
  );
}
