import { useDeferredValue } from "react";
import { FileCode, Play, Trash2 } from "lucide-react";

import { Button } from "@/components/ui/button";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Textarea } from "@/components/ui/textarea";
import { formatTimestamp } from "@/lib/helixscope";
import { selectWorkspaceById, useWorkbenchStore } from "@/store/workbench-store";

import { PanelFrame } from "./panel-frame";

interface ScriptEditorPanelProps {
  workspaceId: string;
}

export function ScriptEditorPanel({ workspaceId }: ScriptEditorPanelProps) {
  const workspace = useWorkbenchStore(selectWorkspaceById(workspaceId));
  const updateScriptSource = useWorkbenchStore((state) => state.updateScriptSource);
  const pushScriptSource = useWorkbenchStore((state) => state.pushScriptSource);
  const clearScriptLogs = useWorkbenchStore((state) => state.clearScriptLogs);
  const deferredLogs = useDeferredValue(workspace?.scriptLogs ?? []);

  if (!workspace) {
    return null;
  }

  return (
    <PanelFrame
      title="Script Editor"
      subtitle="QuickJS pipeline source with workspace-scoped diagnostics."
      metric={`${workspace.scriptSource.split("\n").length} lines`}
      headerActions={
        <>
          <Button
            size="sm"
            variant="outline"
            onClick={() => clearScriptLogs(workspaceId)}
          >
            <Trash2 className="size-3.5" />
            Clear Logs
          </Button>
          <Button size="sm" onClick={() => void pushScriptSource(workspaceId)}>
            <Play className="size-3.5" />
            Apply Script
          </Button>
        </>
      }
    >
      <div className="grid h-full min-h-0 gap-4 p-4 lg:grid-cols-[minmax(0,1.4fr)_minmax(280px,0.8fr)]">
        <div className="flex min-h-0 flex-col rounded-2xl border border-black/6 bg-white/82">
          <div className="flex items-center gap-2 border-b border-black/6 px-4 py-3 text-sm font-medium text-slate-700">
            <FileCode className="size-4 text-slate-500" />
            Pipeline Source
          </div>
          <div className="min-h-0 flex-1 p-3">
            <Textarea
              value={workspace.scriptSource}
              onChange={(event) =>
                updateScriptSource(workspaceId, event.target.value)
              }
              className="h-full min-h-[300px] resize-none rounded-xl border-black/8 bg-slate-50/80 font-mono text-[12px] leading-relaxed shadow-none"
            />
          </div>
        </div>

        <div className="flex min-h-0 flex-col rounded-2xl border border-black/6 bg-white/82">
          <div className="border-b border-black/6 px-4 py-3">
            <p className="text-sm font-medium text-slate-700">Diagnostics</p>
            <p className="mt-1 text-xs text-slate-500">
              Script logs emitted by the backend bridge or mock runtime.
            </p>
          </div>
          <ScrollArea className="min-h-0 flex-1">
            <div className="space-y-2 p-3">
              {deferredLogs.length > 0 ? (
                [...deferredLogs].reverse().map((entry, index) => (
                  <div
                    key={`${entry.timestamp}-${index}`}
                    className="rounded-xl border border-black/6 bg-slate-50/85 p-3"
                  >
                    <div className="flex items-center justify-between gap-2 text-[11px] text-slate-500">
                      <span className="font-medium uppercase tracking-[0.12em]">
                        {entry.level}
                      </span>
                      <span>{formatTimestamp(entry.timestamp)}</span>
                    </div>
                    <p className="mt-2 text-xs leading-relaxed text-slate-700">
                      {entry.message}
                    </p>
                  </div>
                ))
              ) : (
                <div className="rounded-xl border border-dashed border-black/8 bg-slate-50/70 p-3 text-sm text-slate-500">
                  Apply a script or connect a workspace to inspect runtime logs.
                </div>
              )}
            </div>
          </ScrollArea>
        </div>
      </div>
    </PanelFrame>
  );
}
