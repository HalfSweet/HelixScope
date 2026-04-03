import { startTransition } from "react";
import { Plus, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import type { WorkspaceState } from "@/types/helixscope";

interface WorkspaceTabsProps {
  workspaces: WorkspaceState[];
  activeWorkspaceId: string | null;
  onCreateWorkspace: () => void;
  onActivateWorkspace: (workspaceId: string) => void;
  onCloseWorkspace: (workspaceId: string) => void;
}

function statusTone(status: WorkspaceState["status"]) {
  switch (status) {
    case "connected":
      return "bg-emerald-500";
    case "connecting":
      return "bg-amber-500";
    case "error":
      return "bg-rose-500";
    default:
      return "bg-slate-300";
  }
}

export function WorkspaceTabs({
  workspaces,
  activeWorkspaceId,
  onCreateWorkspace,
  onActivateWorkspace,
  onCloseWorkspace,
}: WorkspaceTabsProps) {
  return (
    <div className="border-b border-border/70 bg-white/65 px-3 py-2">
      <div className="flex items-center gap-2 overflow-x-auto pb-1">
        {workspaces.map((workspace) => {
          const active = workspace.id === activeWorkspaceId;

          return (
            <div
              key={workspace.id}
              className={cn(
                "group flex shrink-0 items-center gap-2 rounded-2xl border px-3 py-1.5 text-sm transition",
                active
                  ? "border-slate-200 bg-white text-foreground shadow-[0_8px_20px_rgba(15,23,42,0.08)]"
                  : "border-transparent bg-slate-100/80 text-muted-foreground hover:border-slate-200 hover:bg-white/90 hover:text-foreground",
              )}
            >
              <button
                type="button"
                className="flex items-center gap-2"
                onClick={() => {
                  startTransition(() => {
                    onActivateWorkspace(workspace.id);
                  });
                }}
              >
                <span
                  className={cn("size-2 rounded-full", statusTone(workspace.status))}
                />
                <span className="max-w-40 truncate font-medium">
                  {workspace.name}
                </span>
              </button>
              <button
                type="button"
                className="rounded-full p-0.5 text-muted-foreground transition hover:bg-slate-100 hover:text-foreground"
                onClick={() => {
                  onCloseWorkspace(workspace.id);
                }}
                aria-label={`Close ${workspace.name}`}
              >
                <X className="size-3.5" />
              </button>
            </div>
          );
        })}
        <Button
          variant="outline"
          size="sm"
          className="shrink-0 rounded-2xl bg-white/80"
          onClick={onCreateWorkspace}
        >
          <Plus className="size-4" />
          New Workspace
        </Button>
      </div>
    </div>
  );
}
