import { Layout, type Model, type TabNode } from "flexlayout-react";

import {
  HexViewerPanel,
  PlotViewerPanel,
  ScriptEditorPanel,
  SessionInspectorPanel,
  TextViewerPanel
} from "@/components/workbench-panels";
import { useWorkbenchStore } from "@/store/use-workbench-store";
import type { Workspace } from "@/types/workbench";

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

  return (
    <div className="workspace-layout-shell min-h-0 flex-1 overflow-hidden rounded-[22px] border border-[#d8e0e8] bg-[#eef2f6] p-2">
      <div className="helixscope-layout h-full">
        <Layout
          model={workspace.layoutModel as Model}
          factory={panelFactory(workspace.id)}
          onModelChange={() => rememberLayout(workspace.id)}
        />
      </div>
    </div>
  );
}
