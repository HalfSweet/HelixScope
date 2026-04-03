import { startTransition, useMemo } from "react";
import { Plus, X } from "lucide-react";

import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { getTransportTone } from "@/lib/helixscope";
import { useWorkbenchStore } from "@/store/workbench-store";

export function WorkspaceTabs() {
  const workspaces = useWorkbenchStore((state) => state.workspaces);
  const activeWorkspaceId = useWorkbenchStore((state) => state.activeWorkspaceId);
  const addWorkspace = useWorkbenchStore((state) => state.addWorkspace);
  const setActiveWorkspace = useWorkbenchStore((state) => state.setActiveWorkspace);
  const closeWorkspace = useWorkbenchStore((state) => state.closeWorkspace);

  const orderedWorkspaces = useMemo(() => workspaces, [workspaces]);

  return (
    <div className="flex items-center gap-3 overflow-hidden rounded-[18px] border border-black/6 bg-white/58 px-2 py-2 shadow-[0_16px_40px_rgba(15,23,42,0.05)] backdrop-blur-xl">
      <div className="flex min-w-0 flex-1 items-center gap-2 overflow-x-auto">
        {orderedWorkspaces.map((workspace) => {
          const isActive = workspace.id === activeWorkspaceId;

          return (
            <div
              key={workspace.id}
              className={cn(
                "group flex shrink-0 items-center gap-1 rounded-xl border px-1 py-1 text-left transition-colors",
                isActive
                  ? "border-slate-900/8 bg-white text-slate-900 shadow-[0_10px_30px_rgba(15,23,42,0.08)]"
                  : "border-transparent bg-transparent text-slate-500 hover:border-black/6 hover:bg-white/70 hover:text-slate-900",
              )}
            >
              <button
                type="button"
                className="flex items-center gap-2 rounded-lg px-2 py-1.5"
                onClick={() =>
                  startTransition(() => {
                    setActiveWorkspace(workspace.id);
                  })
                }
              >
                <span
                  className={`size-2 rounded-full ${getTransportTone(
                    workspace.transportState,
                  )}`}
                />
                <span className="max-w-36 truncate text-sm font-medium">
                  {workspace.name}
                </span>
              </button>
              <button
                type="button"
                className="rounded-lg p-1 text-slate-400 transition-colors hover:bg-black/5 hover:text-slate-700"
                onClick={() => {
                  void closeWorkspace(workspace.id);
                }}
              >
                <X className="size-3.5" />
              </button>
            </div>
          );
        })}
      </div>
      <Button size="sm" variant="outline" className="bg-white/80" onClick={addWorkspace}>
        <Plus className="size-3.5" />
        Workspace
      </Button>
    </div>
  );
}
