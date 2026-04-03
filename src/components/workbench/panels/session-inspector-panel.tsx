import { ArrowUpToLine, Cable, Plug, RefreshCcw, Unplug } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { formatTimestamp, levelToBadgeVariant } from "@/lib/record-formatting";
import { useHelixScopeStore } from "@/store/helixscope-store";

interface SessionInspectorPanelProps {
  workspaceId: string;
  panelId: string;
}

function statusBadgeVariant(status: string) {
  if (status === "connected") {
    return "default" as const;
  }

  if (status === "error") {
    return "destructive" as const;
  }

  return "outline" as const;
}

export function SessionInspectorPanel({
  workspaceId,
}: SessionInspectorPanelProps) {
  const workspace = useHelixScopeStore((state) =>
    state.workspaces.find((entry) => entry.id === workspaceId),
  );
  const serialPorts = useHelixScopeStore((state) => state.serialPorts);
  const runtimeMode = useHelixScopeStore((state) => state.runtimeMode);
  const refreshSerialPorts = useHelixScopeStore((state) => state.refreshSerialPorts);
  const setWorkspacePort = useHelixScopeStore((state) => state.setWorkspacePort);
  const setWorkspaceInput = useHelixScopeStore((state) => state.setWorkspaceInput);
  const connectWorkspace = useHelixScopeStore((state) => state.connectWorkspace);
  const disconnectWorkspace = useHelixScopeStore(
    (state) => state.disconnectWorkspace,
  );
  const sendWorkspaceData = useHelixScopeStore((state) => state.sendWorkspaceData);

  if (!workspace) {
    return null;
  }

  const latestMetrics =
    workspace.records.length > 0
      ? workspace.records[workspace.records.length - 1].metrics
      : undefined;
  const recentLogs = [...workspace.logs].slice(-14).reverse();

  return (
    <div className="flex h-full min-h-0 flex-col gap-3 overflow-hidden bg-background px-3 py-3">
      <div className="grid gap-3 xl:grid-cols-[1.2fr_0.8fr]">
        <section className="helixscope-panel-card p-3">
          <div className="mb-3 flex items-start justify-between gap-3">
            <div>
              <div className="text-xs font-medium uppercase tracking-[0.22em] text-muted-foreground">
                Transport
              </div>
              <div className="mt-1 text-base font-semibold">
                {workspace.selectedPortPath ?? "No endpoint selected"}
              </div>
              <div className="mt-1 text-sm text-muted-foreground">
                {workspace.statusDetail}
              </div>
            </div>
            <Badge variant={statusBadgeVariant(workspace.status)}>
              {workspace.status}
            </Badge>
          </div>

          <div className="grid gap-3 md:grid-cols-[1fr_auto]">
            <div className="grid gap-3">
              <label className="grid gap-1.5 text-sm">
                <span className="text-xs font-medium uppercase tracking-[0.2em] text-muted-foreground">
                  Serial endpoint
                </span>
                <Select
                  value={workspace.selectedPortPath ?? ""}
                  onChange={(event) => {
                    setWorkspacePort(workspace.id, event.currentTarget.value);
                  }}
                >
                  {serialPorts.length === 0 ? (
                    <option value="">No ports detected</option>
                  ) : null}
                  {serialPorts.map((port) => (
                    <option key={port.path} value={port.path}>
                      {port.label}
                    </option>
                  ))}
                </Select>
              </label>

              <label className="grid gap-1.5 text-sm">
                <span className="text-xs font-medium uppercase tracking-[0.2em] text-muted-foreground">
                  Write bytes
                </span>
                <div className="flex gap-2">
                  <Input
                    value={workspace.inputDraft}
                    onChange={(event) => {
                      setWorkspaceInput(workspace.id, event.currentTarget.value);
                    }}
                    placeholder="AT+RST or payload bytes"
                    className="font-mono text-[13px]"
                  />
                  <Button
                    variant="outline"
                    className="rounded-xl"
                    onClick={() => {
                      void sendWorkspaceData(workspace.id);
                    }}
                  >
                    <ArrowUpToLine className="size-4" />
                    Send
                  </Button>
                </div>
              </label>
            </div>

            <div className="flex flex-col gap-2">
              <Button
                variant={workspace.status === "connected" ? "secondary" : "default"}
                className="justify-start rounded-xl"
                onClick={() => {
                  if (workspace.status === "connected") {
                    void disconnectWorkspace(workspace.id);
                    return;
                  }

                  void connectWorkspace(workspace.id);
                }}
              >
                {workspace.status === "connected" ? (
                  <Unplug className="size-4" />
                ) : (
                  <Plug className="size-4" />
                )}
                {workspace.status === "connected" ? "Disconnect" : "Connect"}
              </Button>
              <Button
                variant="outline"
                className="justify-start rounded-xl"
                onClick={() => {
                  void refreshSerialPorts();
                }}
              >
                <RefreshCcw className="size-4" />
                Refresh Ports
              </Button>
              <Badge variant="outline" className="justify-center py-1">
                {runtimeMode === "fallback" ? "Frontend fallback" : "Tauri live"}
              </Badge>
            </div>
          </div>
        </section>

        <section className="helixscope-panel-card p-3">
          <div className="mb-3 flex items-center gap-2">
            <Cable className="size-4 text-muted-foreground" />
            <div className="text-sm font-semibold">Session Summary</div>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div className="rounded-2xl bg-slate-100/80 p-3">
              <div className="text-xs uppercase tracking-[0.18em] text-muted-foreground">
                Records
              </div>
              <div className="mt-2 text-2xl font-semibold">
                {workspace.records.length}
              </div>
            </div>
            <div className="rounded-2xl bg-slate-100/80 p-3">
              <div className="text-xs uppercase tracking-[0.18em] text-muted-foreground">
                Baud
              </div>
              <div className="mt-2 text-2xl font-semibold">
                {workspace.baudRate.toLocaleString()}
              </div>
            </div>
            <div className="col-span-2 rounded-2xl bg-slate-100/80 p-3">
              <div className="text-xs uppercase tracking-[0.18em] text-muted-foreground">
                Latest metrics
              </div>
              {latestMetrics ? (
                <div className="mt-2 flex flex-wrap gap-2">
                  {Object.entries(latestMetrics).map(([key, value]) => (
                    <Badge key={key} variant="secondary">
                      {key}: {value.toFixed(2)}
                    </Badge>
                  ))}
                </div>
              ) : (
                <div className="mt-2 text-sm text-muted-foreground">
                  Waiting for normalized records.
                </div>
              )}
            </div>
          </div>
        </section>
      </div>

      <section className="helixscope-panel-card flex min-h-0 flex-1 flex-col overflow-hidden">
        <div className="flex items-center justify-between border-b border-border/70 px-3 py-2">
          <div className="text-sm font-semibold">Event Log</div>
          <div className="text-xs text-muted-foreground">
            {recentLogs.length} recent entries
          </div>
        </div>
        <div className="min-h-0 flex-1 overflow-auto p-3">
          <div className="grid gap-2">
            {recentLogs.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-border/80 p-4 text-sm text-muted-foreground">
                Connection activity, script diagnostics, and fallback notices appear here.
              </div>
            ) : null}
            {recentLogs.map((entry) => (
              <div
                key={entry.id}
                className="grid gap-2 rounded-2xl border border-border/70 bg-white/75 px-3 py-2"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Badge variant={levelToBadgeVariant(entry.level)}>
                      {entry.level}
                    </Badge>
                    <span className="text-xs uppercase tracking-[0.18em] text-muted-foreground">
                      {entry.source}
                    </span>
                  </div>
                  <span className="text-xs text-muted-foreground">
                    {formatTimestamp(entry.timestamp)}
                  </span>
                </div>
                <div className="text-sm">{entry.message}</div>
              </div>
            ))}
          </div>
        </div>
      </section>
    </div>
  );
}
