import { LoaderCircle } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { WorkspaceTabs } from "@/components/workbench/workspace-tabs";
import { WorkspaceView } from "@/components/workbench/workspace-view";
import { useHelixScopeStore } from "@/store/helixscope-store";

function connectedCount(statuses: string[]) {
  return statuses.filter((status) => status === "connected").length;
}

export function WorkbenchApp() {
  const initialized = useHelixScopeStore((state) => state.initialized);
  const booting = useHelixScopeStore((state) => state.booting);
  const runtimeMode = useHelixScopeStore((state) => state.runtimeMode);
  const notices = useHelixScopeStore((state) => state.notices);
  const serialPorts = useHelixScopeStore((state) => state.serialPorts);
  const workspaces = useHelixScopeStore((state) => state.workspaces);
  const activeWorkspaceId = useHelixScopeStore((state) => state.activeWorkspaceId);
  const createWorkspace = useHelixScopeStore((state) => state.createWorkspace);
  const activateWorkspace = useHelixScopeStore((state) => state.activateWorkspace);
  const closeWorkspace = useHelixScopeStore((state) => state.closeWorkspace);

  const activeWorkspace =
    workspaces.find((workspace) => workspace.id === activeWorkspaceId) ??
    workspaces[0];

  return (
    <div className="min-h-screen bg-[radial-gradient(circle_at_top_left,rgba(255,255,255,0.95),rgba(248,250,252,0.72)_38%,rgba(226,232,240,0.84)_100%)] px-3 py-3 text-foreground">
      <div className="mx-auto flex h-[calc(100vh-1.5rem)] max-w-[1680px] flex-col overflow-hidden rounded-[30px] border border-white/70 bg-[linear-gradient(180deg,rgba(255,255,255,0.94),rgba(241,245,249,0.92))] shadow-[0_32px_80px_rgba(15,23,42,0.16)] backdrop-blur-xl">
        <header className="border-b border-border/70 px-4 py-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="flex items-center gap-1.5">
                <span className="size-3 rounded-full bg-rose-400" />
                <span className="size-3 rounded-full bg-amber-400" />
                <span className="size-3 rounded-full bg-emerald-400" />
              </div>
              <div>
                <div className="text-sm font-semibold tracking-tight">
                  HelixScope Workbench
                </div>
                <div className="text-xs text-muted-foreground">
                  Compact operator shell for normalized transport traces.
                </div>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant={runtimeMode === "fallback" ? "outline" : "secondary"}>
                {runtimeMode === "fallback" ? "Frontend fallback" : "Tauri live"}
              </Badge>
              <Badge variant="outline">{serialPorts.length} ports</Badge>
              <Badge variant="outline">
                {connectedCount(workspaces.map((workspace) => workspace.status))} live
              </Badge>
            </div>
          </div>
        </header>

        <WorkspaceTabs
          workspaces={workspaces}
          activeWorkspaceId={activeWorkspaceId}
          onCreateWorkspace={createWorkspace}
          onActivateWorkspace={activateWorkspace}
          onCloseWorkspace={closeWorkspace}
        />

        {!initialized || booting ? (
          <div className="flex flex-1 items-center justify-center">
            <div className="helixscope-panel-card flex items-center gap-3 px-4 py-3 text-sm text-muted-foreground">
              <LoaderCircle className="size-4 animate-spin" />
              Bootstrapping workbench state
            </div>
          </div>
        ) : activeWorkspace ? (
          <WorkspaceView workspaceId={activeWorkspace.id} />
        ) : null}

        {notices.length > 0 ? (
          <footer className="border-t border-border/70 bg-white/55 px-4 py-2">
            <div className="flex flex-wrap gap-2">
              {notices.slice(-3).map((notice) => (
                <Badge key={notice} variant="outline" className="max-w-full truncate">
                  {notice}
                </Badge>
              ))}
            </div>
          </footer>
        ) : null}
      </div>
    </div>
  );
}
