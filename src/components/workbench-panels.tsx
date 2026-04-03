import { useDeferredValue } from "react";
import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip as ChartTooltip,
  XAxis,
  YAxis
} from "recharts";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ScrollArea } from "@/components/ui/scroll-area";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue
} from "@/components/ui/select";
import { Separator } from "@/components/ui/separator";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import { formatHexDump, formatTimestamp, summarizeRecord } from "@/lib/decoders";
import { useWorkbenchStore } from "@/store/use-workbench-store";
import type { DecoderMode, TransportState, Workspace } from "@/types/workbench";

function useWorkspaceState(workspaceId: string): Workspace | undefined {
  return useWorkbenchStore((state) =>
    state.workspaces.find((workspace) => workspace.id === workspaceId)
  );
}

function stateVariant(state: TransportState) {
  switch (state) {
    case "connected":
      return "default";
    case "connecting":
      return "secondary";
    case "error":
      return "destructive";
    case "disconnected":
    default:
      return "outline";
  }
}

function PanelFrame({
  title,
  description,
  toolbar,
  children
}: {
  title: string;
  description: string;
  toolbar?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <Card className="panel-frame h-full gap-0 rounded-none border-0 bg-transparent py-0 ring-0 shadow-none">
      <CardHeader className="border-b border-white/60 px-4 py-3 dark:border-white/10">
        <div className="flex items-start justify-between gap-3">
          <div>
            <CardTitle className="text-sm">{title}</CardTitle>
            <CardDescription className="mt-1 text-xs">{description}</CardDescription>
          </div>
          {toolbar}
        </div>
      </CardHeader>
      <CardContent className="flex min-h-0 flex-1 flex-col px-0">{children}</CardContent>
    </Card>
  );
}

export function SessionInspectorPanel({ workspaceId }: { workspaceId: string }) {
  const workspace = useWorkspaceState(workspaceId);
  const backendMode = useWorkbenchStore((state) => state.backendMode);
  const refreshPorts = useWorkbenchStore((state) => state.refreshPorts);
  const updateSerialSettings = useWorkbenchStore((state) => state.updateSerialSettings);
  const connectWorkspace = useWorkbenchStore((state) => state.connectWorkspace);
  const disconnectWorkspace = useWorkbenchStore((state) => state.disconnectWorkspace);
  const updateSendText = useWorkbenchStore((state) => state.updateSendText);
  const sendWorkspaceData = useWorkbenchStore((state) => state.sendWorkspaceData);

  if (!workspace) {
    return null;
  }

  return (
    <PanelFrame
      title="Session Inspector"
      description="Serial transport controls, live stats, and transmit utilities."
      toolbar={
        <div className="flex items-center gap-2">
          <Badge variant={stateVariant(workspace.transportState)}>
            {workspace.transportState}
          </Badge>
          <Badge variant="outline">{backendMode}</Badge>
        </div>
      }
    >
      <div className="grid min-h-0 flex-1 grid-rows-[auto_auto_1fr] gap-4 px-4 py-4">
        <div className="grid gap-3 rounded-xl border border-white/60 bg-white/70 p-3 shadow-[inset_0_1px_0_rgba(255,255,255,0.7)] dark:border-white/10 dark:bg-white/5">
          <div className="grid gap-2">
            <Label htmlFor={`port-${workspaceId}`}>Port</Label>
            <div className="flex gap-2">
              <Select
                value={workspace.serialSettings.portName || "__none__"}
                onValueChange={(value) =>
                  updateSerialSettings(workspaceId, {
                    portName: value === "__none__" ? "" : value
                  })
                }
              >
                <SelectTrigger className="w-full" size="sm" id={`port-${workspaceId}`}>
                  <SelectValue placeholder="Select a serial port" />
                </SelectTrigger>
                <SelectContent>
                  {workspace.availablePorts.length === 0 ? (
                    <SelectItem value="__none__">No ports detected</SelectItem>
                  ) : null}
                  {workspace.availablePorts.map((port) => (
                    <SelectItem key={port.portName} value={port.portName}>
                      {port.portName}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <Button
                variant="outline"
                size="sm"
                onClick={() => void refreshPorts(workspaceId)}
              >
                Refresh
              </Button>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="grid gap-2">
              <Label htmlFor={`baud-${workspaceId}`}>Baud</Label>
              <Input
                id={`baud-${workspaceId}`}
                value={workspace.serialSettings.baudRate}
                onChange={(event) =>
                  updateSerialSettings(workspaceId, {
                    baudRate: Number(event.currentTarget.value) || 115200
                  })
                }
              />
            </div>
            <div className="grid gap-2">
              <Label htmlFor={`timeout-${workspaceId}`}>Timeout ms</Label>
              <Input
                id={`timeout-${workspaceId}`}
                value={workspace.serialSettings.timeoutMs}
                onChange={(event) =>
                  updateSerialSettings(workspaceId, {
                    timeoutMs: Number(event.currentTarget.value) || 50
                  })
                }
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="grid gap-2">
              <Label>Data Bits</Label>
              <Select
                value={workspace.serialSettings.dataBits}
                onValueChange={(value) =>
                  updateSerialSettings(workspaceId, { dataBits: value })
                }
              >
                <SelectTrigger className="w-full" size="sm">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {["5", "6", "7", "8"].map((value) => (
                    <SelectItem key={value} value={value}>
                      {value}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="grid gap-2">
              <Label>Parity</Label>
              <Select
                value={workspace.serialSettings.parity}
                onValueChange={(value) =>
                  updateSerialSettings(workspaceId, { parity: value })
                }
              >
                <SelectTrigger className="w-full" size="sm">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {["none", "odd", "even"].map((value) => (
                    <SelectItem key={value} value={value}>
                      {value}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="grid gap-2">
              <Label>Stop Bits</Label>
              <Select
                value={workspace.serialSettings.stopBits}
                onValueChange={(value) =>
                  updateSerialSettings(workspaceId, { stopBits: value })
                }
              >
                <SelectTrigger className="w-full" size="sm">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {["1", "2"].map((value) => (
                    <SelectItem key={value} value={value}>
                      {value}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="grid gap-2">
              <Label>Flow Control</Label>
              <Select
                value={workspace.serialSettings.flowControl}
                onValueChange={(value) =>
                  updateSerialSettings(workspaceId, { flowControl: value })
                }
              >
                <SelectTrigger className="w-full" size="sm">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {["none", "software", "hardware"].map((value) => (
                    <SelectItem key={value} value={value}>
                      {value}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          <div className="flex gap-2">
            <Button
              className="flex-1"
              onClick={() => void connectWorkspace(workspaceId)}
              disabled={workspace.transportState === "connected"}
            >
              Connect
            </Button>
            <Button
              variant="outline"
              className="flex-1"
              onClick={() => void disconnectWorkspace(workspaceId)}
            >
              Disconnect
            </Button>
          </div>
        </div>

        <div className="grid grid-cols-3 gap-3 rounded-xl border border-white/60 bg-white/70 p-3 text-xs shadow-[inset_0_1px_0_rgba(255,255,255,0.7)] dark:border-white/10 dark:bg-white/5">
          <Stat label="RX Frames" value={workspace.stats.rxCount} />
          <Stat label="TX Frames" value={workspace.stats.txCount} />
          <Stat label="Bytes" value={workspace.stats.totalBytes} />
        </div>

        <div className="grid min-h-0 gap-3 rounded-xl border border-white/60 bg-white/70 p-3 shadow-[inset_0_1px_0_rgba(255,255,255,0.7)] dark:border-white/10 dark:bg-white/5">
          <div className="flex items-center justify-between">
            <div>
              <div className="text-xs font-medium text-foreground">Transmit</div>
              <div className="text-[11px] text-muted-foreground">
                Send UTF-8 payloads into the active workspace link.
              </div>
            </div>
            {workspace.transportMessage ? (
              <Badge variant="outline" className="max-w-44 truncate">
                {workspace.transportMessage}
              </Badge>
            ) : null}
          </div>
          <Textarea
            value={workspace.sendText}
            className="min-h-28 resize-none bg-white/70 dark:bg-black/20"
            onChange={(event) => updateSendText(workspaceId, event.currentTarget.value)}
            placeholder="Type the payload to send..."
          />
          <Button variant="secondary" onClick={() => void sendWorkspaceData(workspaceId)}>
            Send Payload
          </Button>
        </div>
      </div>
    </PanelFrame>
  );
}

function Stat({ label, value }: { label: string; value: number }) {
  return (
    <div className="rounded-lg border border-border/60 bg-background/70 px-3 py-2">
      <div className="text-[11px] uppercase tracking-[0.18em] text-muted-foreground">
        {label}
      </div>
      <div className="mt-1 text-lg font-semibold text-foreground">{value}</div>
    </div>
  );
}

export function TextViewerPanel({ workspaceId }: { workspaceId: string }) {
  const workspace = useWorkspaceState(workspaceId);
  const setTextDecoder = useWorkbenchStore((state) => state.setTextDecoder);

  if (!workspace) {
    return null;
  }

  const deferredRecords = useDeferredValue(workspace.records.slice(-180));

  return (
    <PanelFrame
      title="Text Viewer"
      description="Decoded stream output with switchable decoding modes."
      toolbar={
        <Select
          value={workspace.textDecoder}
          onValueChange={(value) =>
            setTextDecoder(workspaceId, value as DecoderMode)
          }
        >
          <SelectTrigger className="w-36" size="sm">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="utf-8">UTF-8</SelectItem>
            <SelectItem value="ascii">ASCII</SelectItem>
            <SelectItem value="hex-string">HEX String</SelectItem>
          </SelectContent>
        </Select>
      }
    >
      <ScrollArea className="h-full px-4 py-3">
        <div className="space-y-2 font-mono text-[12px] leading-5">
          {deferredRecords.length === 0 ? (
            <div className="rounded-xl border border-dashed border-border p-4 text-sm text-muted-foreground">
              No records yet. Open a serial link or use mock mode to generate traffic.
            </div>
          ) : null}
          {deferredRecords.map((record) => (
            <div
              key={record.id}
              className={cn(
                "rounded-xl border px-3 py-2 shadow-[inset_0_1px_0_rgba(255,255,255,0.55)]",
                record.direction === "rx"
                  ? "border-emerald-500/20 bg-emerald-500/6"
                  : "border-sky-500/20 bg-sky-500/6"
              )}
            >
              <div className="mb-1 flex items-center gap-2 text-[10px] uppercase tracking-[0.18em] text-muted-foreground">
                <span>{record.direction}</span>
                <span>{formatTimestamp(record.timestamp)}</span>
                <span>{record.rawBytes.length}B</span>
              </div>
              <div className="whitespace-pre-wrap break-all text-foreground">
                {summarizeRecord(record, workspace.textDecoder)}
              </div>
            </div>
          ))}
        </div>
      </ScrollArea>
    </PanelFrame>
  );
}

export function HexViewerPanel({ workspaceId }: { workspaceId: string }) {
  const workspace = useWorkspaceState(workspaceId);

  if (!workspace) {
    return null;
  }

  const deferredRecords = useDeferredValue(workspace.records.slice(-60));

  return (
    <PanelFrame
      title="HEX Viewer"
      description="Raw bytes rendered as a compact offset/hex/ascii dump."
    >
      <ScrollArea className="h-full px-4 py-3">
        <div className="space-y-3 font-mono text-[11px] leading-5">
          {deferredRecords.length === 0 ? (
            <div className="rounded-xl border border-dashed border-border p-4 text-sm text-muted-foreground">
              No raw frames available.
            </div>
          ) : null}
          {deferredRecords.map((record) => (
            <div key={record.id} className="rounded-xl border border-border/70 bg-background/75 p-3">
              <div className="mb-2 flex items-center gap-2 text-[10px] uppercase tracking-[0.18em] text-muted-foreground">
                <Badge variant="outline">{record.direction}</Badge>
                <span>{formatTimestamp(record.timestamp)}</span>
              </div>
              <pre className="overflow-x-auto whitespace-pre text-[11px] text-foreground">
                {formatHexDump(record.rawBytes).join("\n")}
              </pre>
            </div>
          ))}
        </div>
      </ScrollArea>
    </PanelFrame>
  );
}

export function PlotViewerPanel({ workspaceId }: { workspaceId: string }) {
  const workspace = useWorkspaceState(workspaceId);

  if (!workspace) {
    return null;
  }

  const deferredRecords = useDeferredValue(workspace.records.slice(-48));
  const points = deferredRecords.flatMap((record, recordIndex) =>
    (record.samples.length > 0 ? record.samples : record.rawBytes.map((value, index) => ({ x: index, y: value }))).map(
      (sample, sampleIndex) => ({
        index: recordIndex * 32 + sampleIndex,
        value: sample.y,
        direction: record.direction
      })
    )
  );

  return (
    <PanelFrame
      title="Plot Viewer"
      description="Streaming numeric series extracted from the normalized record stream."
      toolbar={<Badge variant="outline">{points.length} pts</Badge>}
    >
      <div className="h-full min-h-0 px-4 py-3">
        {points.length === 0 ? (
          <div className="flex h-full items-center justify-center rounded-xl border border-dashed border-border text-sm text-muted-foreground">
            No numeric samples yet.
          </div>
        ) : (
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={points} margin={{ top: 10, right: 10, bottom: 0, left: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.25)" />
              <XAxis dataKey="index" tickLine={false} axisLine={false} tick={{ fontSize: 11 }} />
              <YAxis tickLine={false} axisLine={false} tick={{ fontSize: 11 }} width={34} />
              <ChartTooltip
                contentStyle={{
                  borderRadius: 12,
                  border: "1px solid rgba(148,163,184,0.3)",
                  background: "rgba(255,255,255,0.92)"
                }}
              />
              <Line
                type="monotone"
                dataKey="value"
                stroke="#111827"
                strokeWidth={1.75}
                dot={false}
                isAnimationActive={false}
              />
            </LineChart>
          </ResponsiveContainer>
        )}
      </div>
    </PanelFrame>
  );
}

export function ScriptEditorPanel({ workspaceId }: { workspaceId: string }) {
  const workspace = useWorkspaceState(workspaceId);
  const updateScriptSource = useWorkbenchStore((state) => state.updateScriptSource);
  const saveWorkspaceScript = useWorkbenchStore((state) => state.saveWorkspaceScript);

  if (!workspace) {
    return null;
  }

  const deferredLogs = useDeferredValue(workspace.logs.slice(-20));

  return (
    <PanelFrame
      title="Script Editor"
      description="QuickJS filter/decoder pipeline bound to this workspace."
      toolbar={
        <Button variant="secondary" size="sm" onClick={() => void saveWorkspaceScript(workspaceId)}>
          Save Script
        </Button>
      }
    >
      <div className="grid h-full min-h-0 grid-rows-[1fr_auto_180px] gap-3 px-4 py-3">
        <Textarea
          value={workspace.scriptSource}
          onChange={(event) => updateScriptSource(workspaceId, event.currentTarget.value)}
          className="h-full min-h-[240px] resize-none bg-white/70 font-mono text-[12px] leading-5 dark:bg-black/20"
        />
        <Separator />
        <div className="min-h-0 rounded-xl border border-border/70 bg-background/75">
          <div className="border-b border-border/70 px-3 py-2 text-[11px] font-medium uppercase tracking-[0.18em] text-muted-foreground">
            Script Logs
          </div>
          <ScrollArea className="h-[calc(100%-41px)] px-3 py-2">
            <div className="space-y-2 font-mono text-[11px] leading-5">
              {deferredLogs.length === 0 ? (
                <div className="text-muted-foreground">No script diagnostics yet.</div>
              ) : null}
              {deferredLogs.map((entry, index) => (
                <div
                  key={`${entry.timestamp}-${index}`}
                  className={cn(
                    "rounded-lg border px-3 py-2",
                    entry.level === "error"
                      ? "border-rose-500/25 bg-rose-500/8"
                      : entry.level === "warn"
                        ? "border-amber-500/25 bg-amber-500/8"
                        : "border-border/70 bg-background/60"
                  )}
                >
                  <div className="mb-1 flex items-center gap-2 text-[10px] uppercase tracking-[0.18em] text-muted-foreground">
                    <span>{entry.level}</span>
                    <span>{formatTimestamp(entry.timestamp)}</span>
                  </div>
                  <div>{entry.message}</div>
                </div>
              ))}
            </div>
          </ScrollArea>
        </div>
      </div>
    </PanelFrame>
  );
}
