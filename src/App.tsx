import "flexlayout-react/style/light.css";

import {
  startTransition,
  useEffect,
  useEffectEvent,
  useMemo
} from "react";
import { CirclePlus, Gauge, X } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { WorkspaceView } from "@/components/workspace-view";
import { cn } from "@/lib/utils";
import * as backend from "@/services/backend";
import { useWorkbenchStore } from "@/store/use-workbench-store";

function App() {
  const initialize = useWorkbenchStore((state) => state.initialize);
  const workspaces = useWorkbenchStore((state) => state.workspaces);
  const activeWorkspaceId = useWorkbenchStore((state) => state.activeWorkspaceId);
  const backendMode = useWorkbenchStore((state) => state.backendMode);
  const addWorkspace = useWorkbenchStore((state) => state.addWorkspace);
  const closeWorkspace = useWorkbenchStore((state) => state.closeWorkspace);
  const setActiveWorkspace = useWorkbenchStore((state) => state.setActiveWorkspace);
  const applyWorkspaceEvent = useWorkbenchStore((state) => state.applyWorkspaceEvent);

  const onWorkspaceEvent = useEffectEvent((payload: Parameters<typeof applyWorkspaceEvent>[0]) => {
    applyWorkspaceEvent(payload);
  });

  useEffect(() => {
    void initialize();

    let cleanup: () => void = () => {};
    void backend.subscribeWorkspaceEvents(onWorkspaceEvent).then((unlisten) => {
      cleanup = unlisten;
    });

    return () => {
      cleanup();
    };
  }, [initialize, onWorkspaceEvent]);

  const activeWorkspace = useMemo(
    () => workspaces.find((workspace) => workspace.id === activeWorkspaceId) ?? null,
    [activeWorkspaceId, workspaces]
  );

  return (
    <div className="app-shell min-h-screen bg-[radial-gradient(circle_at_top_left,_rgba(255,255,255,0.85),_rgba(226,232,240,0.95)_36%,_rgba(226,232,240,1)_100%)] p-4 text-foreground dark:bg-[radial-gradient(circle_at_top_left,_rgba(15,23,42,0.96),_rgba(2,6,23,1)_55%,_rgba(2,6,23,1)_100%)]">
      <div className="mx-auto flex h-[calc(100vh-2rem)] max-w-[1680px] flex-col gap-3">
        <header className="flex items-center justify-between rounded-[28px] border border-white/75 bg-white/75 px-5 py-4 shadow-[0_28px_90px_-52px_rgba(15,23,42,0.45)] backdrop-blur-xl dark:border-white/10 dark:bg-white/6">
          <div className="flex items-center gap-4">
            <div className="flex size-11 items-center justify-center rounded-2xl bg-[linear-gradient(135deg,#0f172a,#334155)] text-white shadow-[0_18px_40px_-24px_rgba(15,23,42,0.85)]">
              <Gauge className="size-5" />
            </div>
            <div>
              <div className="text-lg font-semibold tracking-tight">HelixScope</div>
              <div className="text-[12px] text-muted-foreground">
                Compact multi-workspace data inspection workbench
              </div>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <Badge variant="outline">{backendMode}</Badge>
            <Button
              size="sm"
              onClick={() =>
                startTransition(() => {
                  void addWorkspace();
                })
              }
            >
              <CirclePlus className="size-4" />
              New Workspace
            </Button>
          </div>
        </header>

        <div className="flex items-center gap-2 overflow-x-auto rounded-2xl border border-white/70 bg-white/70 px-3 py-2 shadow-[0_24px_70px_-50px_rgba(15,23,42,0.35)] dark:border-white/10 dark:bg-white/6">
          {workspaces.map((workspace) => {
            const isActive = workspace.id === activeWorkspaceId;
            const closeDisabled = workspaces.length <= 1;

            return (
              <button
                key={workspace.id}
                type="button"
                className={cn(
                  "group/tab flex items-center gap-2 rounded-2xl border px-3 py-2 text-left transition-all",
                  isActive
                    ? "border-slate-900/10 bg-slate-900 text-white shadow-[0_18px_36px_-24px_rgba(15,23,42,0.9)]"
                    : "border-white/70 bg-white/80 text-slate-700 hover:border-slate-300 hover:bg-white dark:border-white/10 dark:bg-white/4 dark:text-slate-200 dark:hover:bg-white/8"
                )}
                onClick={() =>
                  startTransition(() => {
                    setActiveWorkspace(workspace.id);
                  })
                }
              >
                <div className="min-w-0">
                  <div className="truncate text-sm font-medium">{workspace.name}</div>
                  <div
                    className={cn(
                      "text-[11px]",
                      isActive ? "text-white/70" : "text-muted-foreground"
                    )}
                  >
                    {workspace.transportState}
                  </div>
                </div>
                <span
                  className={cn(
                    "rounded-full px-2 py-0.5 text-[10px]",
                    isActive ? "bg-white/12 text-white/80" : "bg-muted text-muted-foreground"
                  )}
                >
                  {workspace.records.length}
                </span>
                <span
                  role="button"
                  aria-label={`Close ${workspace.name}`}
                  className={cn(
                    "rounded-full p-1 transition-opacity",
                    closeDisabled
                      ? "pointer-events-none opacity-20"
                      : isActive
                        ? "opacity-70 hover:bg-white/12 hover:opacity-100"
                        : "opacity-0 hover:bg-black/5 group-hover/tab:opacity-100 dark:hover:bg-white/10"
                  )}
                  onClick={(event) => {
                    event.stopPropagation();
                    if (!closeDisabled) {
                      closeWorkspace(workspace.id);
                    }
                  }}
                >
                  <X className="size-3.5" />
                </span>
              </button>
            );
          })}
        </div>

        <main className="flex min-h-0 flex-1">
          {activeWorkspace ? (
            <WorkspaceView workspace={activeWorkspace} />
          ) : (
            <div className="flex h-full items-center justify-center rounded-[28px] border border-dashed border-border bg-white/55 text-sm text-muted-foreground dark:bg-white/4">
              Initializing workbench...
            </div>
          )}
        </main>
      </div>
    </div>
  );
}

export default App;
