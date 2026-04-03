import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { formatTimestamp, levelToBadgeVariant } from "@/lib/record-formatting";
import { useHelixScopeStore } from "@/store/helixscope-store";

interface ScriptEditorPanelProps {
  workspaceId: string;
  panelId: string;
}

export function ScriptEditorPanel({
  workspaceId,
}: ScriptEditorPanelProps) {
  const workspace = useHelixScopeStore((state) =>
    state.workspaces.find((entry) => entry.id === workspaceId),
  );
  const setWorkspaceScriptSource = useHelixScopeStore(
    (state) => state.setWorkspaceScriptSource,
  );
  const pushWorkspaceScript = useHelixScopeStore(
    (state) => state.pushWorkspaceScript,
  );

  if (!workspace) {
    return null;
  }

  const scriptLogs = [...workspace.logs]
    .filter((entry) => entry.source === "script")
    .slice(-8)
    .reverse();

  return (
    <div className="flex h-full min-h-0 flex-col gap-3 overflow-hidden bg-background px-3 py-3">
      <div className="flex items-center justify-between gap-3">
        <div>
          <div className="text-sm font-semibold">QuickJS Script</div>
          <div className="text-xs text-muted-foreground">
            Per-workspace transform and enrichment source.
          </div>
        </div>
        <Button
          className="rounded-xl"
          onClick={() => {
            void pushWorkspaceScript(workspace.id);
          }}
        >
          Push Script
        </Button>
      </div>

      <Textarea
        value={workspace.scriptSource}
        onChange={(event) => {
          setWorkspaceScriptSource(workspace.id, event.currentTarget.value);
        }}
        className="min-h-0 flex-1 resize-none font-mono text-[12px] leading-5"
        spellCheck={false}
      />

      <section className="helixscope-panel-card flex max-h-48 min-h-0 flex-col overflow-hidden">
        <div className="flex items-center justify-between border-b border-border/70 px-3 py-2">
          <div className="text-sm font-semibold">Script Diagnostics</div>
          <Badge variant="outline">{scriptLogs.length} entries</Badge>
        </div>
        <div className="min-h-0 flex-1 overflow-auto p-3">
          <div className="grid gap-2">
            {scriptLogs.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-border/80 p-4 text-sm text-muted-foreground">
                Host diagnostics appear here after script updates and runtime events.
              </div>
            ) : null}
            {scriptLogs.map((entry) => (
              <div
                key={entry.id}
                className="rounded-2xl border border-border/70 bg-white/80 px-3 py-2"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Badge variant={levelToBadgeVariant(entry.level)}>
                      {entry.level}
                    </Badge>
                    <span className="text-xs uppercase tracking-[0.18em] text-muted-foreground">
                      script
                    </span>
                  </div>
                  <span className="text-xs text-muted-foreground">
                    {formatTimestamp(entry.timestamp)}
                  </span>
                </div>
                <div className="mt-2 text-sm">{entry.message}</div>
              </div>
            ))}
          </div>
        </div>
      </section>
    </div>
  );
}
