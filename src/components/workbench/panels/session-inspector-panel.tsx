import { useMemo } from "react";
import {
  Activity,
  PlugZap,
  RefreshCcw,
  SendHorizontal,
  TerminalSquare,
  Zap,
} from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ScrollArea } from "@/components/ui/scroll-area";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  formatTimestamp,
  getTransportLabel,
  getTransportTone,
  type WorkspaceConnectionSettings,
} from "@/lib/helixscope";
import { selectWorkspaceById, useWorkbenchStore } from "@/store/workbench-store";

import { PanelFrame } from "./panel-frame";

interface SessionInspectorPanelProps {
  workspaceId: string;
}

export function SessionInspectorPanel({
  workspaceId,
}: SessionInspectorPanelProps) {
  const workspace = useWorkbenchStore(selectWorkspaceById(workspaceId));
  const serialPorts = useWorkbenchStore((state) => state.serialPorts);
  const updateConnectionSettings = useWorkbenchStore(
    (state) => state.updateConnectionSettings,
  );
  const setSendDraft = useWorkbenchStore((state) => state.setSendDraft);
  const connectWorkspace = useWorkbenchStore((state) => state.connectWorkspace);
  const disconnectWorkspace = useWorkbenchStore(
    (state) => state.disconnectWorkspace,
  );
  const sendWorkspaceData = useWorkbenchStore((state) => state.sendWorkspaceData);
  const refreshSerialPorts = useWorkbenchStore((state) => state.refreshSerialPorts);

  const sessionStats = useMemo(() => {
    if (!workspace) {
      return {
        recordCount: 0,
        incomingBytes: 0,
        outgoingBytes: 0,
      };
    }

    return workspace.records.reduce(
      (totals, record) => {
        const byteLength = record.rawBytes.length;

        if (record.direction === "outgoing") {
          totals.outgoingBytes += byteLength;
        } else {
          totals.incomingBytes += byteLength;
        }

        totals.recordCount += 1;
        return totals;
      },
      {
        recordCount: 0,
        incomingBytes: 0,
        outgoingBytes: 0,
      },
    );
  }, [workspace]);

  if (!workspace) {
    return null;
  }

  const isConnected = workspace.transportState === "connected";
  const hasPorts = serialPorts.length > 0;

  return (
    <PanelFrame
      title="Session Inspector"
      subtitle="Workspace-owned transport settings and live session controls."
      metric={`${sessionStats.recordCount} frames`}
    >
      <Tabs defaultValue="transport" className="h-full">
        <div className="border-b border-black/6 px-4 py-2">
          <TabsList className="bg-black/4">
            <TabsTrigger value="transport">Transport</TabsTrigger>
            <TabsTrigger value="activity">Activity</TabsTrigger>
          </TabsList>
        </div>
        <TabsContent value="transport" className="h-full min-h-0 px-4 py-4">
          <div className="grid h-full min-h-0 gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
            <Card size="sm" className="border border-black/6 bg-white/70">
              <CardHeader className="border-b border-black/6">
                <CardTitle className="flex items-center gap-2 text-sm">
                  <PlugZap className="size-4 text-slate-500" />
                  Serial Transport
                </CardTitle>
                <CardDescription>
                  Each workspace tracks its own port selection and connection state.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-3 pt-4">
                <div className="grid gap-2">
                  <div className="flex items-center justify-between">
                    <Label htmlFor={`${workspaceId}-port`}>Port</Label>
                    <Button
                      size="icon-xs"
                      variant="ghost"
                      onClick={() => void refreshSerialPorts()}
                    >
                      <RefreshCcw className="size-3.5" />
                    </Button>
                  </div>
                  <Select
                    value={workspace.connectionSettings.portPath}
                    onValueChange={(value) =>
                      updateConnectionSettings(workspaceId, { portPath: value })
                    }
                  >
                    <SelectTrigger id={`${workspaceId}-port`} className="w-full">
                      <SelectValue placeholder="Select serial port" />
                    </SelectTrigger>
                    <SelectContent>
                      {hasPorts ? (
                        serialPorts.map((port) => (
                          <SelectItem key={port.path} value={port.path}>
                            {port.label}
                          </SelectItem>
                        ))
                      ) : (
                        <SelectItem value="no-ports" disabled>
                          No serial ports detected
                        </SelectItem>
                      )}
                    </SelectContent>
                  </Select>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div className="grid gap-2">
                    <Label htmlFor={`${workspaceId}-baud`}>Baud</Label>
                    <Input
                      id={`${workspaceId}-baud`}
                      type="number"
                      min={1200}
                      value={workspace.connectionSettings.baudRate}
                      onChange={(event) =>
                        updateConnectionSettings(workspaceId, {
                          baudRate: Number.parseInt(event.target.value, 10) || 115200,
                        })
                      }
                    />
                  </div>
                  <div className="grid gap-2">
                    <Label>Parity</Label>
                    <Select
                      value={workspace.connectionSettings.parity}
                      onValueChange={(value) =>
                        updateConnectionSettings(workspaceId, {
                          parity: value as WorkspaceConnectionSettings["parity"],
                        })
                      }
                    >
                      <SelectTrigger className="w-full">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="none">None</SelectItem>
                        <SelectItem value="even">Even</SelectItem>
                        <SelectItem value="odd">Odd</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div className="grid gap-2">
                    <Label>Data Bits</Label>
                    <Select
                      value={String(workspace.connectionSettings.dataBits)}
                      onValueChange={(value) =>
                        updateConnectionSettings(workspaceId, {
                          dataBits: value === "7" ? 7 : 8,
                        })
                      }
                    >
                      <SelectTrigger className="w-full">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="8">8</SelectItem>
                        <SelectItem value="7">7</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="grid gap-2">
                    <Label>Stop Bits</Label>
                    <Select
                      value={String(workspace.connectionSettings.stopBits)}
                      onValueChange={(value) =>
                        updateConnectionSettings(workspaceId, {
                          stopBits: value === "2" ? 2 : 1,
                        })
                      }
                    >
                      <SelectTrigger className="w-full">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="1">1</SelectItem>
                        <SelectItem value="2">2</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                </div>

                <div className="flex items-center justify-between rounded-xl border border-black/6 bg-slate-50/90 px-3 py-2">
                  <div className="flex items-center gap-2">
                    <span
                      className={`size-2 rounded-full ${getTransportTone(
                        workspace.transportState,
                      )}`}
                    />
                    <div>
                      <p className="text-sm font-medium">
                        {getTransportLabel(workspace.transportState)}
                      </p>
                      <p className="text-xs text-slate-500">
                        {workspace.transportMessage}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={workspace.transportState === "connecting"}
                      onClick={() => void disconnectWorkspace(workspaceId)}
                    >
                      Disconnect
                    </Button>
                    <Button
                      size="sm"
                      disabled={
                        workspace.transportState === "connecting" ||
                        (!workspace.connectionSettings.portPath && !hasPorts)
                      }
                      onClick={() => void connectWorkspace(workspaceId)}
                    >
                      Connect
                    </Button>
                  </div>
                </div>
              </CardContent>
            </Card>

            <Card size="sm" className="border border-black/6 bg-white/70">
              <CardHeader className="border-b border-black/6">
                <CardTitle className="flex items-center gap-2 text-sm">
                  <SendHorizontal className="size-4 text-slate-500" />
                  Console Write
                </CardTitle>
                <CardDescription>
                  Send bytes through the workspace service layer without coupling the view to the transport.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-3 pt-4">
                <div className="grid gap-2">
                  <Label htmlFor={`${workspaceId}-send`}>Payload</Label>
                  <Input
                    id={`${workspaceId}-send`}
                    value={workspace.sendDraft}
                    onChange={(event) =>
                      setSendDraft(workspaceId, event.target.value)
                    }
                    placeholder="AT+STATUS?"
                  />
                </div>

                <div className="grid gap-2">
                  <Label>Line Ending</Label>
                  <Select
                    value={workspace.connectionSettings.sendLineEnding}
                    onValueChange={(value) =>
                      updateConnectionSettings(workspaceId, {
                        sendLineEnding:
                          value as WorkspaceConnectionSettings["sendLineEnding"],
                      })
                    }
                  >
                    <SelectTrigger className="w-full">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="none">None</SelectItem>
                      <SelectItem value="lf">LF</SelectItem>
                      <SelectItem value="crlf">CRLF</SelectItem>
                    </SelectContent>
                  </Select>
                </div>

                <div className="flex items-center gap-2">
                  <Button
                    className="flex-1"
                    disabled={!workspace.sendDraft.trim() || !isConnected}
                    onClick={() => void sendWorkspaceData(workspaceId)}
                  >
                    Send Frame
                  </Button>
                  <Badge variant="outline">
                    {workspace.sendDraft.length} chars
                  </Badge>
                </div>

                <div className="grid grid-cols-3 gap-3">
                  <div className="rounded-xl border border-black/6 bg-slate-50/90 px-3 py-2">
                    <p className="text-[11px] uppercase tracking-[0.12em] text-slate-500">
                      RX Bytes
                    </p>
                    <p className="mt-1 text-sm font-semibold">
                      {sessionStats.incomingBytes}
                    </p>
                  </div>
                  <div className="rounded-xl border border-black/6 bg-slate-50/90 px-3 py-2">
                    <p className="text-[11px] uppercase tracking-[0.12em] text-slate-500">
                      TX Bytes
                    </p>
                    <p className="mt-1 text-sm font-semibold">
                      {sessionStats.outgoingBytes}
                    </p>
                  </div>
                  <div className="rounded-xl border border-black/6 bg-slate-50/90 px-3 py-2">
                    <p className="text-[11px] uppercase tracking-[0.12em] text-slate-500">
                      Frames
                    </p>
                    <p className="mt-1 text-sm font-semibold">
                      {sessionStats.recordCount}
                    </p>
                  </div>
                </div>
              </CardContent>
            </Card>
          </div>
        </TabsContent>
        <TabsContent value="activity" className="h-full min-h-0 px-4 py-4">
          <div className="grid h-full min-h-0 gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
            <Card size="sm" className="min-h-0 border border-black/6 bg-white/70">
              <CardHeader className="border-b border-black/6">
                <CardTitle className="flex items-center gap-2 text-sm">
                  <TerminalSquare className="size-4 text-slate-500" />
                  Recent Script Logs
                </CardTitle>
                <CardDescription>
                  Logs emitted from the shared workspace script runtime.
                </CardDescription>
              </CardHeader>
              <CardContent className="min-h-0 pt-4">
                <ScrollArea className="h-[320px] rounded-xl border border-black/6 bg-slate-50/80">
                  <div className="space-y-2 p-3">
                    {workspace.scriptLogs.length > 0 ? (
                      [...workspace.scriptLogs]
                        .reverse()
                        .map((entry, index) => (
                          <div
                            key={`${entry.timestamp}-${index}`}
                            className="rounded-lg border border-black/6 bg-white/85 p-2"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <Badge variant="outline">{entry.level}</Badge>
                              <span className="text-[11px] text-slate-500">
                                {formatTimestamp(entry.timestamp)}
                              </span>
                            </div>
                            <p className="mt-2 text-xs text-slate-700">
                              {entry.message}
                            </p>
                          </div>
                        ))
                    ) : (
                      <div className="rounded-lg border border-dashed border-black/8 bg-white/60 p-3 text-xs text-slate-500">
                        Script logs will appear here when the backend or mock runtime emits diagnostics.
                      </div>
                    )}
                  </div>
                </ScrollArea>
              </CardContent>
            </Card>

            <Card size="sm" className="border border-black/6 bg-white/70">
              <CardHeader className="border-b border-black/6">
                <CardTitle className="flex items-center gap-2 text-sm">
                  <Activity className="size-4 text-slate-500" />
                  Workspace Telemetry
                </CardTitle>
                <CardDescription>
                  Derived operator metrics over the canonical normalized buffer.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-3 pt-4">
                <div className="rounded-xl border border-black/6 bg-slate-50/80 p-3">
                  <div className="flex items-center gap-2">
                    <Zap className="size-4 text-slate-500" />
                    <span className="text-sm font-medium">Status Snapshot</span>
                  </div>
                  <div className="mt-3 grid gap-2 text-xs text-slate-600">
                    <div className="flex items-center justify-between">
                      <span>Transport</span>
                      <Badge variant="outline">
                        {getTransportLabel(workspace.transportState)}
                      </Badge>
                    </div>
                    <div className="flex items-center justify-between">
                      <span>Port</span>
                      <span>{workspace.connectionSettings.portPath || "Unselected"}</span>
                    </div>
                    <div className="flex items-center justify-between">
                      <span>Baud</span>
                      <span>{workspace.connectionSettings.baudRate}</span>
                    </div>
                    <div className="flex items-center justify-between">
                      <span>Last Frame</span>
                      <span>
                        {workspace.records[workspace.records.length - 1]
                          ? formatTimestamp(
                              workspace.records[workspace.records.length - 1]!
                                .timestamp,
                            )
                          : "None"}
                      </span>
                    </div>
                  </div>
                </div>

                <div className="grid gap-3 md:grid-cols-2">
                  <div className="rounded-xl border border-black/6 bg-white/85 p-3">
                    <p className="text-[11px] uppercase tracking-[0.14em] text-slate-500">
                      Canonical Buffer
                    </p>
                    <p className="mt-2 text-sm font-semibold text-slate-900">
                      {workspace.records.length} normalized records
                    </p>
                    <p className="mt-1 text-xs text-slate-500">
                      Panels consume the same shared stream without opening transports directly.
                    </p>
                  </div>
                  <div className="rounded-xl border border-black/6 bg-white/85 p-3">
                    <p className="text-[11px] uppercase tracking-[0.14em] text-slate-500">
                      Script Diagnostics
                    </p>
                    <p className="mt-2 text-sm font-semibold text-slate-900">
                      {workspace.scriptLogs.length} recent entries
                    </p>
                    <p className="mt-1 text-xs text-slate-500">
                      Host logs remain scoped to this workspace pipeline.
                    </p>
                  </div>
                </div>
              </CardContent>
            </Card>
          </div>
        </TabsContent>
      </Tabs>
    </PanelFrame>
  );
}
