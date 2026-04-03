import { useEffect } from "react";
import { AlertCircle, Layers2, RefreshCcw } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { TooltipProvider } from "@/components/ui/tooltip";
import { getTransportLabel } from "@/lib/helixscope";
import { selectActiveWorkspace, useWorkbenchStore } from "@/store/workbench-store";

import { PanelAddMenu } from "./panel-add-menu";
import { WorkspaceCanvas } from "./workspace-canvas";
import { WorkspaceTabs } from "./workspace-tabs";

export function WorkbenchShell() {
  const initialize = useWorkbenchStore((state) => state.initialize);
  const refreshSerialPorts = useWorkbenchStore((state) => state.refreshSerialPorts);
  const workspaces = useWorkbenchStore((state) => state.workspaces);
  const activeWorkspace = useWorkbenchStore(selectActiveWorkspace);
  const isBootstrapping = useWorkbenchStore((state) => state.isBootstrapping);
  const bootError = useWorkbenchStore((state) => state.bootError);

  useEffect(() => {
    void initialize();
  }, [initialize]);

  if (!activeWorkspace) {
    return null;
  }

  return (
    <TooltipProvider delayDuration={150}>
      <div className="flex min-h-screen flex-col bg-[radial-gradient(circle_at_top_left,rgba(129,148,201,0.26),transparent_24%),radial-gradient(circle_at_bottom_right,rgba(175,184,201,0.22),transparent_32%),linear-gradient(180deg,#eef2f8_0%,#e8edf4_48%,#edf1f7_100%)] text-slate-900">
        <header className="px-4 pt-4">
          <div className="rounded-[24px] border border-black/6 bg-white/58 px-4 py-4 shadow-[0_20px_60px_rgba(15,23,42,0.05)] backdrop-blur-xl">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div className="flex min-w-0 items-center gap-3">
                <div className="flex size-11 items-center justify-center rounded-2xl border border-black/8 bg-[linear-gradient(180deg,rgba(255,255,255,0.95),rgba(232,237,247,0.92))] shadow-[inset_0_1px_0_rgba(255,255,255,0.75)]">
                  <Layers2 className="size-5 text-slate-700" />
                </div>
                <div className="min-w-0">
                  <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-slate-500">
                    HelixScope
                  </p>
                  <div className="flex flex-wrap items-center gap-2">
                    <h1 className="truncate text-lg font-semibold tracking-tight">
                      Frontend Workbench Shell
                    </h1>
                    <Badge variant="outline" className="bg-white/75">
                      {workspaces.length} workspaces
                    </Badge>
                    <Badge variant="outline" className="bg-white/75">
                      {activeWorkspace.records.length} buffered records
                    </Badge>
                  </div>
                  <p className="mt-1 truncate text-sm text-slate-500">
                    Compact macOS-flat workspace shell with independent layouts, shared normalized streams, and Tauri bridge fallback behavior.
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <Badge variant="outline" className="bg-white/75">
                  {getTransportLabel(activeWorkspace.transportState)}
                </Badge>
                <Button
                  size="sm"
                  variant="outline"
                  className="bg-white/80"
                  onClick={() => void refreshSerialPorts()}
                >
                  <RefreshCcw className="size-3.5" />
                  Refresh Ports
                </Button>
                <PanelAddMenu workspaceId={activeWorkspace.id} />
              </div>
            </div>

            <div className="mt-4 flex flex-wrap items-center gap-3 rounded-2xl border border-black/6 bg-white/60 px-3 py-3 text-sm text-slate-600">
              <span className="font-medium text-slate-900">
                {activeWorkspace.name}
              </span>
              <span className="text-slate-400">•</span>
              <span>
                {activeWorkspace.connectionSettings.portPath || "No port selected"}
              </span>
              <span className="text-slate-400">•</span>
              <span>{activeWorkspace.connectionSettings.baudRate} baud</span>
              {bootError ? (
                <>
                  <span className="text-slate-400">•</span>
                  <span className="flex items-center gap-1 text-amber-700">
                    <AlertCircle className="size-3.5" />
                    {bootError}
                  </span>
                </>
              ) : null}
              {isBootstrapping ? (
                <>
                  <span className="text-slate-400">•</span>
                  <span className="text-slate-500">Bootstrapping workspace bridge…</span>
                </>
              ) : null}
            </div>
          </div>
        </header>

        <div className="px-4 pt-3">
          <WorkspaceTabs />
        </div>

        <main className="flex min-h-0 flex-1 flex-col px-4 pb-4 pt-3">
          <div className="min-h-0 flex-1">
            <WorkspaceCanvas workspaceId={activeWorkspace.id} />
          </div>
        </main>
      </div>
    </TooltipProvider>
  );
}
