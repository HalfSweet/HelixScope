import { useCallback, useMemo } from "react";
import type { ReactNode } from "react";
import {
  Layout,
  Model,
  type BorderNode,
  type ITabRenderValues,
  type ITabSetRenderValues,
  type Model as FlexModel,
  type TabNode,
  type TabSetNode,
} from "flexlayout-react";

import { createDefaultLayout, PANEL_DEFINITIONS, type PanelKind } from "@/lib/workbench-layout";
import { selectWorkspaceById, useWorkbenchStore } from "@/store/workbench-store";

import { PanelAddMenu } from "./panel-add-menu";
import { HexViewerPanel } from "./panels/hex-viewer-panel";
import { PlotViewerPanel } from "./panels/plot-viewer-panel";
import { ScriptEditorPanel } from "./panels/script-editor-panel";
import { SessionInspectorPanel } from "./panels/session-inspector-panel";
import { TextViewerPanel } from "./panels/text-viewer-panel";

interface WorkspaceCanvasProps {
  workspaceId: string;
}

function renderPanel(workspaceId: string, node: TabNode): ReactNode {
  const component = node.getComponent() as PanelKind | undefined;

  switch (component) {
    case "session-inspector":
      return <SessionInspectorPanel workspaceId={workspaceId} />;
    case "text-viewer":
      return (
        <TextViewerPanel
          workspaceId={workspaceId}
          panelId={node.getId()}
          config={node.getConfig()}
        />
      );
    case "hex-viewer":
      return <HexViewerPanel workspaceId={workspaceId} />;
    case "plot-viewer":
      return (
        <PlotViewerPanel
          workspaceId={workspaceId}
          panelId={node.getId()}
          config={node.getConfig()}
        />
      );
    case "script-editor":
      return <ScriptEditorPanel workspaceId={workspaceId} />;
    default:
      return (
        <div className="flex h-full items-center justify-center text-sm text-slate-500">
          Unknown panel type.
        </div>
      );
  }
}

export function WorkspaceCanvas({ workspaceId }: WorkspaceCanvasProps) {
  const workspace = useWorkbenchStore(selectWorkspaceById(workspaceId));
  const syncLayout = useWorkbenchStore((state) => state.syncLayout);

  const model = useMemo(
    () => Model.fromJson(workspace?.layoutJson ?? createDefaultLayout()),
    [workspace?.layoutJson],
  );

  const factory = useCallback(
    (node: TabNode) => renderPanel(workspaceId, node),
    [workspaceId],
  );

  const handleModelChange = useCallback(
    (nextModel: FlexModel) => {
      syncLayout(workspaceId, nextModel.toJson());
    },
    [syncLayout, workspaceId],
  );

  const handleRenderTab = useCallback(
    (node: TabNode, renderValues: ITabRenderValues) => {
      const component = node.getComponent() as PanelKind | undefined;

      if (!component) {
        return;
      }

      const definition = PANEL_DEFINITIONS[component];
      const Icon = definition.icon;

      renderValues.leading = <Icon className="size-3.5 text-slate-400" />;
      renderValues.content = (
        <span className="max-w-[18ch] truncate text-[12px] font-medium">
          {node.getName()}
        </span>
      );
    },
    [],
  );

  const handleRenderTabSet = useCallback(
    (tabSetNode: TabSetNode | BorderNode, renderValues: ITabSetRenderValues) => {
      renderValues.stickyButtons.push(
        <PanelAddMenu
          key={`add-panel-${tabSetNode.getId()}`}
          workspaceId={workspaceId}
          targetTabsetId={tabSetNode.getId()}
          compact
        />,
      );
    },
    [workspaceId],
  );

  const handleEmptyTabset = useCallback(
    (tabSetNode: TabSetNode) => (
      <div className="flex h-full items-center justify-center p-6">
        <div className="rounded-2xl border border-dashed border-black/8 bg-white/72 px-6 py-5 text-center">
          <p className="text-sm font-medium text-slate-800">Empty tabset</p>
          <p className="mt-1 text-xs text-slate-500">
            Add a predefined panel to keep this workspace pipeline visible.
          </p>
          <div className="mt-4 flex justify-center">
            <PanelAddMenu
              workspaceId={workspaceId}
              targetTabsetId={tabSetNode.getId()}
            />
          </div>
        </div>
      </div>
    ),
    [workspaceId],
  );

  if (!workspace) {
    return null;
  }

  return (
    <div className="helixscope-layout flex h-full min-h-0 overflow-hidden rounded-[22px] border border-black/6 bg-white/62 shadow-[0_28px_80px_rgba(15,23,42,0.08)] backdrop-blur-xl">
      <Layout
        model={model}
        factory={factory}
        onModelChange={handleModelChange}
        onRenderTab={handleRenderTab}
        onRenderTabSet={handleRenderTabSet}
        onTabSetPlaceHolder={handleEmptyTabset}
      />
    </div>
  );
}
