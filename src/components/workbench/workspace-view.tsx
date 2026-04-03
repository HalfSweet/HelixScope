import { useMemo } from "react";
import { Layout, Model, type TabNode } from "flexlayout-react";
import { Activity, FileCode2, FileText, Hexagon, PanelLeft, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { PanelHost } from "@/components/workbench/panel-host";
import { PANEL_TITLES, isWorkspacePanelKind } from "@/lib/workspace-layout";
import { useHelixScopeStore } from "@/store/helixscope-store";
import type { WorkspacePanelKind } from "@/types/helixscope";

interface WorkspaceViewProps {
  workspaceId: string;
}

const PANEL_ACTIONS: Array<{
  kind: WorkspacePanelKind;
  label: string;
  icon: typeof PanelLeft;
}> = [
  {
    kind: "session-inspector",
    label: "Inspector",
    icon: PanelLeft,
  },
  {
    kind: "text-viewer",
    label: "Text",
    icon: FileText,
  },
  {
    kind: "hex-viewer",
    label: "Hex",
    icon: Hexagon,
  },
  {
    kind: "plot-viewer",
    label: "Plot",
    icon: Activity,
  },
  {
    kind: "script-editor",
    label: "Script",
    icon: FileCode2,
  },
];

export function WorkspaceView({ workspaceId }: WorkspaceViewProps) {
  const workspace = useHelixScopeStore((state) =>
    state.workspaces.find((entry) => entry.id === workspaceId),
  );
  const persistLayout = useHelixScopeStore((state) => state.persistLayout);
  const addPanel = useHelixScopeStore((state) => state.addPanel);

  const model = useMemo(() => Model.fromJson(workspace?.layout ?? { layout: { type: "row", children: [] } }), [workspace?.layout]);

  if (!workspace) {
    return null;
  }

  const activeTabsetId = model.getActiveTabset()?.getId() ?? model.getFirstTabSet().getId();

  return (
    <div className="helixscope-workspace flex min-h-0 flex-1 flex-col bg-white/45">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border/70 px-4 py-3">
        <div>
          <div className="text-sm font-semibold">{workspace.name}</div>
          <div className="text-xs text-muted-foreground">
            {workspace.statusDetail}
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Badge variant="outline">{workspace.records.length} buffered records</Badge>
          {PANEL_ACTIONS.map((panelAction) => {
            const Icon = panelAction.icon;

            return (
              <Button
                key={panelAction.kind}
                variant="outline"
                size="sm"
                className="rounded-xl bg-white/75"
                onClick={() => {
                  addPanel(workspace.id, panelAction.kind, activeTabsetId);
                }}
              >
                <Plus className="size-3.5" />
                <Icon className="size-3.5" />
                {panelAction.label}
              </Button>
            );
          })}
        </div>
      </div>

      <div className="min-h-0 flex-1 p-3">
        <div className="h-full overflow-hidden rounded-[22px] border border-white/70 bg-white/70 shadow-[0_24px_40px_rgba(15,23,42,0.08)]">
          <Layout
            model={model}
            factory={(node: TabNode) => (
              <PanelHost workspaceId={workspace.id} node={node} />
            )}
            onRenderTab={(node, renderValues) => {
              const panelName = node.getComponent();

              renderValues.content = (
                <div className="flex items-center gap-1.5">
                  <span className="text-[12px] font-medium">
                    {isWorkspacePanelKind(panelName)
                      ? PANEL_TITLES[panelName]
                      : node.getName()}
                  </span>
                </div>
              );
            }}
            onModelChange={(nextModel) => {
              persistLayout(workspace.id, nextModel.toJson());
            }}
          />
        </div>
      </div>
    </div>
  );
}
