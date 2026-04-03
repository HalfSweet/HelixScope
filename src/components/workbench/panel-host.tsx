import type { TabNode } from "flexlayout-react";
import { SessionInspectorPanel } from "@/components/workbench/panels/session-inspector-panel";
import { ScriptEditorPanel } from "@/components/workbench/panels/script-editor-panel";
import { TextViewerPanel } from "@/components/workbench/panels/text-viewer-panel";
import { HexViewerPanel } from "@/components/workbench/panels/hex-viewer-panel";
import { PlotViewerPanel } from "@/components/workbench/panels/plot-viewer-panel";
import { isWorkspacePanelKind } from "@/lib/workspace-layout";

interface PanelHostProps {
  workspaceId: string;
  node: TabNode;
}

export function PanelHost({ workspaceId, node }: PanelHostProps) {
  const component = node.getComponent();
  const panelId = node.getId();

  if (!isWorkspacePanelKind(component)) {
    return (
      <div className="flex h-full items-center justify-center bg-background text-sm text-muted-foreground">
        Unknown panel type.
      </div>
    );
  }

  switch (component) {
    case "session-inspector":
      return <SessionInspectorPanel workspaceId={workspaceId} panelId={panelId} />;
    case "text-viewer":
      return <TextViewerPanel workspaceId={workspaceId} panelId={panelId} />;
    case "hex-viewer":
      return <HexViewerPanel workspaceId={workspaceId} panelId={panelId} />;
    case "plot-viewer":
      return <PlotViewerPanel workspaceId={workspaceId} panelId={panelId} />;
    case "script-editor":
      return <ScriptEditorPanel workspaceId={workspaceId} panelId={panelId} />;
  }
}
