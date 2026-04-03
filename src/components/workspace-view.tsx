import { Layout, type Model, type TabNode } from "flexlayout-react";
import {
  Activity,
  Binary,
  ChartNoAxesCombined,
  Plus,
  TerminalSquare,
  Trash2
} from "lucide-react";

import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger
} from "@/components/ui/dropdown-menu";
import {
  HexViewerPanel,
  PlotViewerPanel,
  ScriptEditorPanel,
  SessionInspectorPanel,
  TextViewerPanel
} from "@/components/workbench-panels";
import { PANEL_DEFINITIONS, countTabs } from "@/lib/layout";
import { useWorkbenchStore } from "@/store/use-workbench-store";
import type { PanelKind, Workspace } from "@/types/workbench";

const PANEL_ICONS: Record<PanelKind, React.ReactNode> = {
  "session-inspector": <Activity className="size-4" />,
  "text-viewer": <TerminalSquare className="size-4" />,
  "hex-viewer": <Binary className="size-4" />,
  "plot-viewer": <ChartNoAxesCombined className="size-4" />,
  "script-editor": <TerminalSquare className="size-4" />
};

function panelFactory(workspaceId: string) {
  return (node: TabNode) => {
    switch (node.getComponent()) {
      case "session-inspector":
        return <SessionInspectorPanel workspaceId={workspaceId} />;
      case "text-viewer":
        return <TextViewerPanel workspaceId={workspaceId} />;
      case "hex-viewer":
        return <HexViewerPanel workspaceId={workspaceId} />;
      case "plot-viewer":
        return <PlotViewerPanel workspaceId={workspaceId} />;
      case "script-editor":
        return <ScriptEditorPanel workspaceId={workspaceId} />;
      default:
        return null;
    }
  };
}

export function WorkspaceView({ workspace }: { workspace: Workspace }) {
  const rememberLayout = useWorkbenchStore((state) => state.rememberLayout);
  const clearWorkspaceRecords = useWorkbenchStore((state) => state.clearWorkspaceRecords);
  const addPanel = useWorkbenchStore((state) => state.addPanel);

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3">
      <div className="flex items-center justify-between rounded-2xl border border-white/70 bg-white/75 px-4 py-3 shadow-[0_20px_60px_-35px_rgba(15,23,42,0.35)] dark:border-white/10 dark:bg-white/6">
        <div className="flex items-center gap-3">
          <div>
            <div className="text-sm font-semibold text-foreground">{workspace.name}</div>
            <div className="text-[12px] text-muted-foreground">
              {countTabs(workspace.layoutModel)} panels · {workspace.records.length} buffered records
            </div>
          </div>
          <Badge variant="outline">{workspace.transportKind}</Badge>
          <Badge variant="outline">{workspace.transportState}</Badge>
        </div>
        <div className="flex items-center gap-2">
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="secondary" size="sm">
                <Plus className="size-4" />
                Add Panel
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent className="w-56">
              {(Object.keys(PANEL_DEFINITIONS) as PanelKind[]).map((kind) => (
                <DropdownMenuItem key={kind} onSelect={() => addPanel(workspace.id, kind)}>
                  {PANEL_ICONS[kind]}
                  <div className="flex flex-col">
                    <span>{PANEL_DEFINITIONS[kind].title}</span>
                    <span className="text-[11px] text-muted-foreground">
                      {PANEL_DEFINITIONS[kind].description}
                    </span>
                  </div>
                </DropdownMenuItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>
          <Button
            variant="outline"
            size="sm"
            onClick={() => clearWorkspaceRecords(workspace.id)}
          >
            <Trash2 className="size-4" />
            Clear Buffer
          </Button>
        </div>
      </div>

      <div className="workspace-layout-shell min-h-0 flex-1 overflow-hidden rounded-[24px] border border-white/70 bg-white/85 p-2 shadow-[0_28px_90px_-48px_rgba(15,23,42,0.45)] backdrop-blur-xl dark:border-white/10 dark:bg-[#0f172acc]">
        <div className="helixscope-layout h-full">
          <Layout
            model={workspace.layoutModel as Model}
            factory={panelFactory(workspace.id)}
            onModelChange={() => rememberLayout(workspace.id)}
          />
        </div>
      </div>
    </div>
  );
}
