import { useDeferredValue, useMemo } from "react";
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip as RechartsTooltip,
  XAxis,
  YAxis,
} from "recharts";

import {
  derivePlotValue,
  formatTimestamp,
} from "@/lib/helixscope";
import { normalizePlotViewerConfig } from "@/lib/workbench-layout";
import { selectWorkspaceById, useWorkbenchStore } from "@/store/workbench-store";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

import { PanelFrame } from "./panel-frame";

interface PlotViewerPanelProps {
  workspaceId: string;
  panelId: string;
  config: unknown;
}

export function PlotViewerPanel({
  workspaceId,
  panelId,
  config,
}: PlotViewerPanelProps) {
  const workspace = useWorkbenchStore(selectWorkspaceById(workspaceId));
  const updatePanelConfig = useWorkbenchStore((state) => state.updatePanelConfig);
  const panelConfig = normalizePlotViewerConfig(config);
  const deferredRecords = useDeferredValue(workspace?.records ?? []);

  const chartData = useMemo(
    () =>
      deferredRecords.slice(-panelConfig.windowSize).map((record, index) => ({
        index,
        label: formatTimestamp(record.timestamp),
        value: derivePlotValue(record),
      })),
    [deferredRecords, panelConfig.windowSize],
  );

  const latestValue = chartData[chartData.length - 1]?.value;

  if (!workspace) {
    return null;
  }

  return (
    <PanelFrame
      title="Plot Viewer"
      subtitle="Streaming points derived from normalized workspace records."
      metric={
        latestValue !== undefined
          ? `${latestValue.toFixed(2)} latest`
          : "Idle"
      }
      headerActions={
        <Select
          value={String(panelConfig.windowSize)}
          onValueChange={(value) =>
            updatePanelConfig(workspaceId, panelId, {
              windowSize: Number.parseInt(value, 10),
            })
          }
        >
          <SelectTrigger size="sm" className="min-w-28 bg-white/80">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="32">32 pts</SelectItem>
            <SelectItem value="64">64 pts</SelectItem>
            <SelectItem value="128">128 pts</SelectItem>
            <SelectItem value="256">256 pts</SelectItem>
          </SelectContent>
        </Select>
      }
    >
      <div className="h-full min-h-0 p-4">
        <div className="h-full rounded-2xl border border-black/6 bg-white/82 p-3">
          {chartData.length > 1 ? (
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={chartData} margin={{ top: 12, right: 12, bottom: 6, left: -24 }}>
                <defs>
                  <linearGradient id={`plot-fill-${panelId}`} x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#6d8fe5" stopOpacity={0.35} />
                    <stop offset="100%" stopColor="#6d8fe5" stopOpacity={0.02} />
                  </linearGradient>
                </defs>
                <CartesianGrid stroke="rgba(15,23,42,0.08)" vertical={false} />
                <XAxis
                  dataKey="label"
                  tick={{ fill: "#64748b", fontSize: 11 }}
                  tickLine={false}
                  axisLine={false}
                  minTickGap={24}
                />
                <YAxis
                  tick={{ fill: "#64748b", fontSize: 11 }}
                  tickLine={false}
                  axisLine={false}
                  width={42}
                />
                <RechartsTooltip
                  cursor={{ stroke: "rgba(79,112,216,0.35)", strokeWidth: 1 }}
                  contentStyle={{
                    borderRadius: 14,
                    border: "1px solid rgba(15,23,42,0.08)",
                    background: "rgba(255,255,255,0.96)",
                    boxShadow: "0 18px 32px rgba(15,23,42,0.08)",
                  }}
                />
                <Area
                  type="monotone"
                  dataKey="value"
                  stroke="#4f70d8"
                  strokeWidth={2}
                  fill={`url(#plot-fill-${panelId})`}
                  dot={false}
                  isAnimationActive={false}
                />
              </AreaChart>
            </ResponsiveContainer>
          ) : (
            <div className="flex h-full items-center justify-center rounded-xl border border-dashed border-black/8 bg-slate-50/70 text-sm text-slate-500">
              Stream at least two records to render the plot.
            </div>
          )}
        </div>
      </div>
    </PanelFrame>
  );
}
