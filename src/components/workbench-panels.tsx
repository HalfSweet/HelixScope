import { useDeferredValue, useEffect, useMemo, useRef, useState } from "react";
import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip as ChartTooltip,
  XAxis,
  YAxis,
} from "recharts";

import { Button } from "@/components/ui/button";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import { formatTimestamp, summarizeRecord } from "@/lib/decoders";
import { useWorkbenchStore } from "@/store/use-workbench-store";
import type { Workspace } from "@/types/workbench";

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function useWorkspaceState(workspaceId: string): Workspace | undefined {
  return useWorkbenchStore((state) =>
    state.workspaces.find((workspace) => workspace.id === workspaceId),
  );
}

function formatByteSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function bytesToHex(bytes: number[]): string {
  return bytes.map((b) => b.toString(16).padStart(2, "0").toUpperCase()).join(" ");
}

function bytesToAscii(bytes: number[]): string {
  return bytes.map((b) => (b >= 32 && b <= 126 ? String.fromCharCode(b) : ".")).join("");
}

// ---------------------------------------------------------------------------
// Collapsible section used in SessionInspectorPanel
// ---------------------------------------------------------------------------

function CollapsibleSection({
  title,
  defaultOpen = true,
  children,
}: {
  title: string;
  defaultOpen?: boolean;
  children: React.ReactNode;
}) {
  const [open, setOpen] = useState(defaultOpen);

  return (
    <div className="rounded-[16px] border border-[#e2e8f0] bg-[#f8fafc] p-3">
      <button
        type="button"
        className="flex w-full items-center justify-between"
        onClick={() => setOpen((prev) => !prev)}
      >
        <span className="text-[13px] font-semibold text-[#0f172a]">{title}</span>
        <svg
          className={cn(
            "h-4 w-4 text-[#64748b] transition-transform duration-200",
            open && "rotate-180",
          )}
          viewBox="0 0 16 16"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <path d="M4 6l4 4 4-4" />
        </svg>
      </button>
      {open && <div className="mt-3">{children}</div>}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Combo input: editable text field with a dropdown list of presets
// ---------------------------------------------------------------------------

function ComboInput({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: string;
  options: string[];
  onChange: (value: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const handler = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, [open]);

  return (
    <div className="relative flex flex-col gap-1" ref={ref}>
      <span className="text-[11px] font-medium text-[#64748b]">{label}</span>
      <div className="flex h-[38px] items-center rounded-[12px] border border-[#d6dee8] bg-white">
        <input
          className="h-full min-w-0 flex-1 rounded-[12px] bg-transparent px-3 text-[13px] text-[#0f172a] outline-none"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          onFocus={() => setOpen(true)}
        />
        <button
          type="button"
          className="flex h-full w-[28px] shrink-0 items-center justify-center text-[#94a3b8]"
          onClick={() => setOpen((v) => !v)}
          tabIndex={-1}
        >
          <svg className="h-3 w-3" viewBox="0 0 12 12" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M3 4.5l3 3 3-3" />
          </svg>
        </button>
      </div>
      {open && (
        <div className="absolute top-full left-0 z-50 mt-1 max-h-[200px] w-full overflow-auto rounded-[12px] border border-[#d6dee8] bg-white py-1 shadow-lg">
          {options.map((opt) => (
            <button
              key={opt}
              type="button"
              className={cn(
                "flex w-full items-center px-3 py-1.5 text-[13px] text-[#0f172a] hover:bg-[#f1f5f9]",
                opt === value && "bg-[#eef2f6] font-medium",
              )}
              onMouseDown={(e) => {
                e.preventDefault();
                onChange(opt);
                setOpen(false);
              }}
            >
              {opt}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Mini select field used in the Serial Link Settings grid
// ---------------------------------------------------------------------------

function MiniSelect({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: string;
  options: { label: string; value: string }[];
  onChange: (value: string) => void;
}) {
  return (
    <div className="flex flex-col gap-1">
      <span className="text-[11px] font-medium text-[#64748b]">{label}</span>
      <select
        className="flex h-[38px] w-full items-center rounded-[12px] border border-[#d6dee8] bg-white px-3 text-[13px] text-[#0f172a] outline-none"
        value={value}
        onChange={(e) => onChange(e.target.value)}
      >
        {options.map((opt) => (
          <option key={opt.value} value={opt.value}>
            {opt.label}
          </option>
        ))}
      </select>
    </div>
  );
}

const BAUD_RATES = [1200, 2400, 4800, 9600, 19200, 38400, 57600, 74800, 115200, 230400, 460800, 500000, 576000, 921600, 1000000, 1152000, 1500000, 2000000, 2500000, 3000000, 3500000, 4000000];
const DATA_BITS = ["5", "6", "7", "8"];
const STOP_BITS = ["1", "1.5", "2"];
const PARITY_OPTIONS = ["none", "odd", "even", "mark", "space"];

// ---------------------------------------------------------------------------
// Panel 1: SessionInspectorPanel (tab title: "Session")
// ---------------------------------------------------------------------------

export function SessionInspectorPanel({ workspaceId }: { workspaceId: string }) {
  const workspace = useWorkspaceState(workspaceId);
  const connectWorkspace = useWorkbenchStore((s) => s.connectWorkspace);
  const disconnectWorkspace = useWorkbenchStore((s) => s.disconnectWorkspace);
  const refreshPorts = useWorkbenchStore((s) => s.refreshPorts);
  const updateSerialSettings = useWorkbenchStore((s) => s.updateSerialSettings);

  const [serialOpen] = useState(true);
  const [signalsOpen] = useState(true);

  if (!workspace) return null;

  const isConnected = workspace.transportState === "connected";
  const settings = workspace.serialSettings;

  const update = (patch: Partial<typeof settings>) =>
    updateSerialSettings(workspaceId, patch);

  return (
    <ScrollArea className="h-full">
      <div className="flex flex-col gap-3 p-4">
        {/* Transport Backend */}
        <div className="flex flex-col gap-1">
          <span className="text-[11px] font-medium text-[#64748b]">
            Transport Backend
          </span>
          <div className="flex h-[38px] items-center rounded-[14px] border border-[#d6dee8] bg-white px-3 text-[13px] text-[#0f172a]">
            Serial
          </div>
        </div>

        {/* Endpoint */}
        <div className="flex flex-col gap-1">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-medium text-[#64748b]">Endpoint</span>
            <button
              type="button"
              className="text-[11px] font-medium text-[#4f70d8] hover:text-[#3b5cc0]"
              onClick={() => void refreshPorts(workspaceId)}
              disabled={workspace.isRefreshingPorts}
            >
              {workspace.isRefreshingPorts ? "Scanning..." : "Refresh"}
            </button>
          </div>
          <select
            className="flex h-[38px] w-full items-center rounded-[14px] border border-[#d6dee8] bg-white px-3 text-[13px] text-[#0f172a] outline-none"
            value={settings.portName}
            onChange={(e) =>
              updateSerialSettings(workspaceId, { portName: e.target.value })
            }
          >
            {!settings.portName && (
              <option value="">No port selected</option>
            )}
            {workspace.availablePorts.map((port) => (
              <option key={port.portName} value={port.portName}>
                {port.portName}
              </option>
            ))}
          </select>
        </div>

        {/* Serial Link Settings */}
        <CollapsibleSection title="Serial Link Settings" defaultOpen={serialOpen}>
          <div className="grid grid-cols-2 gap-3">
            <ComboInput
              label="Baud Rate"
              value={String(settings.baudRate)}
              options={BAUD_RATES.map(String)}
              onChange={(v) => {
                const num = Number(v);
                if (num > 0) update({ baudRate: num });
              }}
            />
            <MiniSelect
              label="Data Bits"
              value={settings.dataBits}
              options={DATA_BITS.map((v) => ({ label: v, value: v }))}
              onChange={(v) => update({ dataBits: v })}
            />
            <MiniSelect
              label="Stop Bits"
              value={settings.stopBits}
              options={STOP_BITS.map((v) => ({ label: v, value: v }))}
              onChange={(v) => update({ stopBits: v })}
            />
            <MiniSelect
              label="Parity"
              value={settings.parity}
              options={PARITY_OPTIONS.map((v) => ({ label: v.charAt(0).toUpperCase() + v.slice(1), value: v }))}
              onChange={(v) => update({ parity: v })}
            />
            <MiniSelect
              label="HW Flow"
              value={settings.flowControl}
              options={[
                { label: "Disabled", value: "none" },
                { label: "Enabled", value: "hardware" },
              ]}
              onChange={(v) => update({ flowControl: v })}
            />
          </div>
        </CollapsibleSection>

        {/* Line Signals */}
        <CollapsibleSection title="Line Signals" defaultOpen={signalsOpen}>
          <div className="flex flex-col gap-3">
            {/* Outputs */}
            <div className="flex flex-col gap-1.5">
              <span className="text-[11px] font-medium text-[#64748b]">Outputs</span>
              <div className="flex gap-2">
                {/* DTR - active */}
                <div className="flex h-[34px] items-center justify-center rounded-[14px] bg-[#0f172a] px-4 text-[12px] font-medium text-white">
                  DTR On
                </div>
                {/* RTS - off */}
                <div className="flex h-[34px] items-center justify-center rounded-[14px] border border-[#d6dee8] bg-white px-4 text-[12px] font-medium text-[#334155]">
                  RTS Off
                </div>
              </div>
            </div>

            {/* Inputs */}
            <div className="flex flex-col gap-1.5">
              <span className="text-[11px] font-medium text-[#64748b]">Inputs</span>
              <div className="flex gap-2">
                <div className="flex h-[24px] items-center rounded-[12px] border border-[#bbf7d0] bg-[#ecfdf5] px-3 text-[11px] font-medium text-[#166534]">
                  CTS High
                </div>
                <div className="flex h-[24px] items-center rounded-[12px] border border-[#d6dee8] bg-[#f8fafc] px-3 text-[11px] font-medium text-[#64748b]">
                  DCD Low
                </div>
                <div className="flex h-[24px] items-center rounded-[12px] border border-[#d6dee8] bg-[#f8fafc] px-3 text-[11px] font-medium text-[#64748b]">
                  RI Idle
                </div>
              </div>
            </div>
          </div>
        </CollapsibleSection>

        {/* RX / TX Bytes */}
        <div className="grid grid-cols-2 gap-3">
          <div className="flex h-[68px] flex-col justify-center rounded-[16px] border border-[#e2e8f0] bg-[#f8fafc] px-3">
            <span className="text-[11px] font-medium text-[#64748b]">RX Bytes</span>
            <span className="text-[22px] font-semibold text-[#0f172a]">
              {formatByteSize(workspace.stats.totalBytes > 0 ? Math.round(workspace.stats.totalBytes * (workspace.stats.rxCount / Math.max(workspace.stats.rxCount + workspace.stats.txCount, 1))) : 0)}
            </span>
          </div>
          <div className="flex h-[68px] flex-col justify-center rounded-[16px] border border-[#e2e8f0] bg-[#f8fafc] px-3">
            <span className="text-[11px] font-medium text-[#64748b]">TX Bytes</span>
            <span className="text-[22px] font-semibold text-[#0f172a]">
              {formatByteSize(workspace.stats.totalBytes > 0 ? Math.round(workspace.stats.totalBytes * (workspace.stats.txCount / Math.max(workspace.stats.rxCount + workspace.stats.txCount, 1))) : 0)}
            </span>
          </div>
        </div>

        {/* Connect / Disconnect button */}
        <Button
          className="h-[42px] w-full rounded-[21px] bg-[#0f172a] font-medium text-white hover:bg-[#1e293b]"
          onClick={() =>
            isConnected
              ? void disconnectWorkspace(workspaceId)
              : void connectWorkspace(workspaceId)
          }
        >
          {isConnected ? "Disconnect Link" : "Connect Link"}
        </Button>
      </div>
    </ScrollArea>
  );
}

// ---------------------------------------------------------------------------
// Panel 2: TextViewerPanel (tab title: "Stream")
// ---------------------------------------------------------------------------

export function TextViewerPanel({ workspaceId }: { workspaceId: string }) {
  const workspace = useWorkspaceState(workspaceId);

  if (!workspace) return null;

  const deferredRecords = useDeferredValue(workspace.records.slice(-180));

  return (
    <ScrollArea className="h-full">
      <div className="flex flex-col gap-[6px] px-[13px] pt-[13px] pb-[13px]">
        {deferredRecords.length === 0 ? (
          <div className="rounded-[14px] border border-dashed border-[#d6dee8] p-4 text-center text-[12px] text-[#64748b]">
            No records yet. Open a serial link to start streaming.
          </div>
        ) : null}
        {deferredRecords.map((record) => (
          <div
            key={record.id}
            className={cn(
              "flex flex-col rounded-[12px] border px-[13px] py-[8px]",
              record.direction === "rx"
                ? "border-[#d7ebdd] bg-[#ecf7f1]"
                : "border-[#d9e4ff] bg-[#eef4ff]",
            )}
            style={{ minHeight: 42 }}
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <span
                  className={cn(
                    "text-[11px] font-medium uppercase",
                    record.direction === "rx"
                      ? "text-[#166534]"
                      : "text-[#1d4ed8]",
                  )}
                >
                  {record.direction}
                </span>
                <span className="text-[10px] text-[#64748b]">
                  {formatTimestamp(record.timestamp)}
                </span>
              </div>
              <span className="text-[10px] font-medium text-[#64748b]">
                {record.rawBytes.length}B
              </span>
            </div>
            <div className="mt-[2px] truncate text-[12px] leading-[16px] text-[#0f172a]">
              {summarizeRecord(record, "utf-8")}
            </div>
          </div>
        ))}
      </div>
    </ScrollArea>
  );
}

// ---------------------------------------------------------------------------
// Panel 3: HexViewerPanel
// ---------------------------------------------------------------------------

export function HexViewerPanel({ workspaceId }: { workspaceId: string }) {
  const workspace = useWorkspaceState(workspaceId);

  if (!workspace) return null;

  const deferredRecords = useDeferredValue(workspace.records.slice(-60));

  return (
    <div className="flex h-full flex-col">
      <div className="mx-4 my-3 flex min-h-0 flex-1 flex-col rounded-[18px] border border-[#e2e8f0] bg-[#f8fafc]">
        {/* Header */}
        <div className="mx-[11px] mt-[11px] flex h-[28px] items-center justify-between rounded-[10px] border border-[#dce3eb] bg-[#eef2f6] px-3">
          <span className="text-[10px] font-medium text-[#64748b]">
            HEX BYTES
          </span>
          <span className="text-[10px] font-medium text-[#64748b]">
            ASCII
          </span>
        </div>

        {/* Records */}
        <ScrollArea className="min-h-0 flex-1">
          <div className="flex flex-col gap-2 px-[11px] py-[8px]">
            {deferredRecords.length === 0 ? (
              <div className="rounded-[14px] border border-dashed border-[#dce3eb] p-4 text-center text-[12px] text-[#64748b]">
                No raw frames available.
              </div>
            ) : null}
            {deferredRecords.map((record) => {
              const isRx = record.direction === "rx";
              return (
                <div
                  key={record.id}
                  className={cn(
                    "flex flex-col rounded-[14px] border px-3 py-2",
                    isRx
                      ? "border-[#d7ebdd] bg-[#ecf7f1]"
                      : "border-[#d9e4ff] bg-[#eef4ff]",
                  )}
                  style={{ minHeight: 70 }}
                >
                  {/* Top row: badge + timestamp + byte count */}
                  <div className="flex items-center gap-2">
                    <span
                      className={cn(
                        "flex h-[20px] w-[32px] items-center justify-center rounded-[12px] bg-white text-[10px] font-medium uppercase",
                        isRx ? "text-[#166534]" : "text-[#1d4ed8]",
                      )}
                    >
                      {record.direction}
                    </span>
                    <span className="text-[10px] text-[#64748b]">
                      {formatTimestamp(record.timestamp)}
                    </span>
                    <span className="ml-auto text-[10px] font-medium text-[#64748b]">
                      {record.rawBytes.length}B
                    </span>
                  </div>

                  {/* Bottom row: hex + ascii */}
                  <div className="mt-1.5 flex items-start gap-2">
                    <div className="min-w-0 flex-1 truncate font-mono text-[11px] text-[#0f172a]">
                      {bytesToHex(record.rawBytes)}
                    </div>
                    <div className="shrink-0 rounded-[12px] border border-[#dce3eb] bg-white px-2 py-1 font-mono text-[11px] text-[#334155]">
                      {bytesToAscii(record.rawBytes)}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </ScrollArea>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Panel 4: PlotViewerPanel
// ---------------------------------------------------------------------------

export function PlotViewerPanel({ workspaceId }: { workspaceId: string }) {
  const workspace = useWorkspaceState(workspaceId);

  if (!workspace) return null;

  const deferredRecords = useDeferredValue(workspace.records.slice(-48));

  const { merged } = useMemo(() => {
    const rx: { index: number; rx: number }[] = [];
    const tx: { index: number; tx: number }[] = [];
    let idx = 0;

    for (const record of deferredRecords) {
      const samples =
        record.samples.length > 0
          ? record.samples
          : record.rawBytes.map((v, i) => ({ x: i, y: v }));

      for (const sample of samples) {
        if (record.direction === "rx") {
          rx.push({ index: idx, rx: sample.y });
        } else {
          tx.push({ index: idx, tx: sample.y });
        }
        idx++;
      }
    }

    // Merge into a single array keyed by index for dual-line chart
    const map = new Map<number, { index: number; rx?: number; tx?: number }>();
    for (const p of rx) {
      map.set(p.index, { ...map.get(p.index), index: p.index, rx: p.rx });
    }
    for (const p of tx) {
      map.set(p.index, { ...map.get(p.index), index: p.index, tx: p.tx });
    }
    const mergedArr = Array.from(map.values()).sort((a, b) => a.index - b.index);

    return { rxPoints: rx, txPoints: tx, merged: mergedArr };
  }, [deferredRecords]);

  const hasData = merged.length > 0;

  return (
    <div className="flex h-full flex-col">
      <div className="mx-4 my-3 flex min-h-0 flex-1 flex-col rounded-[18px] border border-[#e2e8f0] bg-[#f8fafc]">
        {/* Legend badges */}
        <div className="flex justify-end gap-2 px-4 pt-3">
          <span className="flex h-[24px] items-center rounded-[12px] border border-[#d6e4ff] bg-[#eef4ff] px-3 text-[11px] font-medium text-[#1d4ed8]">
            rx signal
          </span>
          <span className="flex h-[24px] items-center rounded-[12px] border border-[#d7f0e0] bg-[#eef8f2] px-3 text-[11px] font-medium text-[#0f9d58]">
            tx control
          </span>
        </div>

        <div className="min-h-0 flex-1 px-2 pb-3">
          {!hasData ? (
            <div className="flex h-full items-center justify-center text-[12px] text-[#64748b]">
              No numeric samples yet.
            </div>
          ) : (
            <ResponsiveContainer width="100%" height="100%">
              <LineChart
                data={merged}
                margin={{ top: 10, right: 10, bottom: 0, left: 0 }}
              >
                <CartesianGrid stroke="#e2e8f0" strokeDasharray="3 3" />
                <XAxis dataKey="index" hide />
                <YAxis
                  tickLine={false}
                  axisLine={false}
                  tick={{ fontSize: 10, fill: "#64748b" }}
                  width={34}
                />
                <ChartTooltip
                  contentStyle={{
                    borderRadius: 12,
                    border: "1px solid #e2e8f0",
                    background: "#fff",
                  }}
                />
                <Line
                  type="monotone"
                  dataKey="rx"
                  stroke="#1d4ed8"
                  strokeWidth={1.75}
                  dot={false}
                  isAnimationActive={false}
                  connectNulls
                />
                <Line
                  type="monotone"
                  dataKey="tx"
                  stroke="#0f9d58"
                  strokeWidth={1.75}
                  dot={false}
                  isAnimationActive={false}
                  connectNulls
                />
              </LineChart>
            </ResponsiveContainer>
          )}
        </div>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Panel 5: ScriptEditorPanel
// ---------------------------------------------------------------------------

export function ScriptEditorPanel({ workspaceId }: { workspaceId: string }) {
  const workspace = useWorkspaceState(workspaceId);
  const updateScriptSource = useWorkbenchStore((s) => s.updateScriptSource);
  const saveWorkspaceScript = useWorkbenchStore((s) => s.saveWorkspaceScript);

  if (!workspace) return null;

  const deferredLogs = useDeferredValue(workspace.logs.slice(-20));

  const lineCount = Math.max(
    (workspace.scriptSource.match(/\n/g) || []).length + 1,
    1,
  );
  const lineNumbers = Array.from({ length: lineCount }, (_, i) => i + 1);

  return (
    <div className="flex h-full flex-col gap-3">
      {/* Editor area */}
      <div className="mx-4 mt-3 flex min-h-0 flex-1 rounded-[18px] border border-[#e2e8f0] bg-[#f8fafc]">
        <div className="flex min-h-0 flex-1">
          {/* Line numbers */}
          <div className="flex w-[28px] shrink-0 flex-col items-end overflow-hidden rounded-l-[18px] border-r border-[#e2e8f0] bg-[#f5f7fa] pt-3 pr-1">
            {lineNumbers.map((n) => (
              <span
                key={n}
                className="block h-5 text-[11px] font-medium leading-5 text-[#94a3b8]"
              >
                {n}
              </span>
            ))}
          </div>
          {/* Code textarea */}
          <Textarea
            value={workspace.scriptSource}
            onChange={(e) => updateScriptSource(workspaceId, e.currentTarget.value)}
            className="min-h-full flex-1 resize-none rounded-none border-0 bg-transparent p-3 font-mono text-[12px] leading-5 text-[#0f172a] shadow-none ring-0 focus-visible:ring-0"
            spellCheck={false}
          />
        </div>
      </div>

      {/* Action bar */}
      <div className="mx-4 flex justify-end">
        <Button
          className="h-[36px] rounded-[14px] bg-[#0f172a] px-5 text-[13px] font-medium text-white hover:bg-[#1e293b]"
          onClick={() => void saveWorkspaceScript(workspaceId)}
        >
          Save Script
        </Button>
      </div>

      {/* Logs section */}
      <div className="mx-4 mb-3 flex h-[80px] flex-col rounded-[16px] border border-[#e2e8f0] bg-white">
        <div className="shrink-0 px-3 pt-2 pb-1">
          <span className="text-[11px] font-medium text-[#64748b]">
            logs
          </span>
        </div>
        <ScrollArea className="min-h-0 flex-1 px-3 pb-2">
          <div className="flex flex-col gap-1">
            {deferredLogs.length === 0 ? (
              <span className="text-[12px] text-[#94a3b8]">
                No script diagnostics yet.
              </span>
            ) : null}
            {deferredLogs.map((entry, index) => (
              <div
                key={`${entry.timestamp}-${index}`}
                className={cn(
                  "rounded-sm py-0.5 pl-2 text-[12px]",
                  entry.level === "error"
                    ? "text-red-600"
                    : entry.level === "warn"
                      ? "text-amber-600"
                      : "text-[#334155]",
                )}
              >
                <span className="text-[10px] text-[#94a3b8]">
                  {formatTimestamp(entry.timestamp)}
                </span>{" "}
                {entry.message}
              </div>
            ))}
          </div>
        </ScrollArea>
      </div>
    </div>
  );
}
