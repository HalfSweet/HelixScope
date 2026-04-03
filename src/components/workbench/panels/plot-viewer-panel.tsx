import { useDeferredValue } from "react";
import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { Badge } from "@/components/ui/badge";
import { Select } from "@/components/ui/select";
import { deriveMetricKeys, formatShortTime } from "@/lib/record-formatting";
import { useHelixScopeStore } from "@/store/helixscope-store";

interface PlotViewerPanelProps {
  workspaceId: string;
  panelId: string;
}

export function PlotViewerPanel({
  workspaceId,
  panelId,
}: PlotViewerPanelProps) {
  const workspace = useHelixScopeStore((state) =>
    state.workspaces.find((entry) => entry.id === workspaceId),
  );
  const setPlotMetric = useHelixScopeStore((state) => state.setPlotMetric);

  if (!workspace) {
    return null;
  }

  const deferredRecords = useDeferredValue(workspace.records.slice(-160));
  const metricKeys = deriveMetricKeys(deferredRecords);
  const preference = workspace.panelPreferences[panelId];
  const selectedMetric =
    preference?.kind === "plot-viewer" &&
    preference.metricKey &&
    metricKeys.includes(preference.metricKey)
      ? preference.metricKey
      : metricKeys[0];
  const plotData = deferredRecords.map((record, index) => ({
    index,
    time: formatShortTime(record.timestamp),
    byteLength: record.rawBytes.length,
    ...record.metrics,
  }));
  const latestRecord =
    deferredRecords.length > 0
      ? deferredRecords[deferredRecords.length - 1]
      : undefined;
  const latestValue =
    selectedMetric === "byteLength"
      ? latestRecord?.rawBytes.length
      : latestRecord?.metrics[selectedMetric];

  return (
    <div className="flex h-full min-h-0 flex-col bg-background">
      <div className="flex items-center justify-between gap-3 border-b border-border/70 px-3 py-2">
        <div>
          <div className="text-sm font-semibold">Metric Plot</div>
          <div className="text-xs text-muted-foreground">
            Streaming numeric samples extracted from normalized records.
          </div>
        </div>
        <div className="flex items-center gap-2">
          <Badge variant="outline">
            {selectedMetric}
            {typeof latestValue === "number" ? `: ${latestValue.toFixed(2)}` : ""}
          </Badge>
          <Select
            value={selectedMetric}
            className="w-36"
            onChange={(event) => {
              setPlotMetric(workspace.id, panelId, event.currentTarget.value);
            }}
          >
            {metricKeys.map((metricKey) => (
              <option key={metricKey} value={metricKey}>
                {metricKey}
              </option>
            ))}
          </Select>
        </div>
      </div>
      <div className="min-h-0 flex-1 px-2 py-2">
        {plotData.length === 0 ? (
          <div className="flex h-full items-center justify-center text-sm text-muted-foreground">
            Metrics appear here once records are streaming.
          </div>
        ) : (
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={plotData} margin={{ top: 10, right: 18, left: 4, bottom: 0 }}>
              <CartesianGrid stroke="rgba(148,163,184,0.28)" strokeDasharray="2 6" />
              <XAxis
                dataKey="time"
                tickLine={false}
                axisLine={false}
                minTickGap={24}
                tick={{ fill: "rgba(71,85,105,0.8)", fontSize: 11 }}
              />
              <YAxis
                tickLine={false}
                axisLine={false}
                width={42}
                tick={{ fill: "rgba(71,85,105,0.8)", fontSize: 11 }}
              />
              <Tooltip
                cursor={{ stroke: "rgba(15,23,42,0.14)", strokeWidth: 1 }}
                contentStyle={{
                  borderRadius: 16,
                  border: "1px solid rgba(203,213,225,0.8)",
                  background: "rgba(255,255,255,0.94)",
                  boxShadow: "0 20px 40px rgba(15,23,42,0.08)",
                }}
              />
              <Line
                type="monotone"
                dataKey={selectedMetric}
                stroke="#0f172a"
                strokeWidth={2}
                dot={false}
                activeDot={{ r: 4, strokeWidth: 0, fill: "#0f172a" }}
              />
            </LineChart>
          </ResponsiveContainer>
        )}
      </div>
    </div>
  );
}
