import type { ReactNode } from "react";

import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";

interface PanelFrameProps {
  title: string;
  subtitle?: string;
  children: ReactNode;
  headerActions?: ReactNode;
  metric?: ReactNode;
  className?: string;
}

export function PanelFrame({
  title,
  subtitle,
  children,
  headerActions,
  metric,
  className,
}: PanelFrameProps) {
  return (
    <section
      className={cn(
        "flex h-full min-h-0 flex-col overflow-hidden bg-white/70",
        className,
      )}
    >
      <header className="flex items-start justify-between gap-3 border-b border-black/6 bg-white/60 px-4 py-3">
        <div className="min-w-0 space-y-1">
          <div className="flex items-center gap-2">
            <h3 className="text-sm font-semibold tracking-tight text-slate-900">
              {title}
            </h3>
            {metric ? <Badge variant="outline">{metric}</Badge> : null}
          </div>
          {subtitle ? (
            <p className="truncate text-xs text-slate-500">{subtitle}</p>
          ) : null}
        </div>
        {headerActions ? (
          <div className="flex shrink-0 items-center gap-2">{headerActions}</div>
        ) : null}
      </header>
      <div className="min-h-0 flex-1">{children}</div>
    </section>
  );
}
