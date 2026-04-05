import {
  Actions,
  DockLocation,
  Model,
  type IJsonModel,
  type Node
} from "flexlayout-react";

import { createId } from "@/lib/id";
import type { PanelKind } from "@/types/workbench";

export const PANEL_DEFINITIONS: Record<
  PanelKind,
  {
    title: string;
    targetTabset: string;
    description: string;
    duplicateDock: DockLocation;
  }
> = {
  "session-inspector": {
    title: "Session",
    targetTabset: "session-set",
    description: "Connection controls and serial settings",
    duplicateDock: DockLocation.BOTTOM
  },
  "text-viewer": {
    title: "Stream",
    targetTabset: "stream-set",
    description: "Decoded stream output",
    duplicateDock: DockLocation.RIGHT
  },
  "hex-viewer": {
    title: "Hex",
    targetTabset: "stream-set",
    description: "Raw byte inspection",
    duplicateDock: DockLocation.BOTTOM
  },
  "plot-viewer": {
    title: "Plot",
    targetTabset: "analysis-set",
    description: "Streaming numeric samples",
    duplicateDock: DockLocation.BOTTOM
  },
  "script-editor": {
    title: "Script",
    targetTabset: "analysis-set",
    description: "QuickJS transform editor",
    duplicateDock: DockLocation.RIGHT
  }
};

export function createDefaultLayout(): { model: Model; snapshot: IJsonModel } {
  const snapshot: IJsonModel = {
    global: {
      splitterSize: 5,
      enableEdgeDock: false,
      tabEnableClose: true,
      tabEnableRename: false,
      tabSetEnableTabStrip: true,
      tabSetMinWidth: 180,
      tabSetMinHeight: 120
    },
    borders: [],
    layout: {
      type: "row",
      weight: 100,
      children: [
        {
          type: "tabset",
          id: "session-set",
          weight: 24,
          children: [createPanelNode("session-inspector", false)]
        },
        {
          type: "row",
          weight: 76,
          children: [
            {
              type: "tabset",
              id: "stream-set",
              weight: 58,
              children: [
                createPanelNode("text-viewer", false),
                createPanelNode("hex-viewer", true)
              ]
            },
            {
              type: "tabset",
              id: "analysis-set",
              weight: 42,
              children: [
                createPanelNode("plot-viewer", false),
                createPanelNode("script-editor", true)
              ]
            }
          ]
        }
      ]
    }
  };

  return {
    model: Model.fromJson(snapshot),
    snapshot
  };
}

export function createPanelNode(
  kind: PanelKind,
  closeable = true,
  instanceIndex = 1
) {
  const title = PANEL_DEFINITIONS[kind].title;

  return {
    type: "tab",
    id: createId(kind),
    component: kind,
    name: instanceIndex > 1 ? `${title} ${instanceIndex}` : title,
    enableClose: closeable,
    config: {
      kind
    }
  };
}

export function addPanelToModel(model: Model, kind: PanelKind) {
  const preferredTarget = PANEL_DEFINITIONS[kind].targetTabset;
  const targetNode = model.getNodeById(preferredTarget) ?? model.getFirstTabSet();
  if (!targetNode) {
    return;
  }

  const targetId = targetNode.getId();
  const instanceIndex = countPanelsOfKind(model, kind) + 1;
  const location =
    instanceIndex === 1
      ? DockLocation.CENTER
      : PANEL_DEFINITIONS[kind].duplicateDock;

  model.doAction(
    Actions.addNode(
      createPanelNode(kind, true, instanceIndex),
      targetId,
      location,
      -1,
      true
    )
  );
}

function countPanelsOfKind(model: Model, kind: PanelKind): number {
  let total = 0;

  model.visitNodes((node: Node) => {
    if (node.getType() === "tab" && node.getId().startsWith(`${kind}-`)) {
      total += 1;
    }
  });

  return total;
}

export function countTabs(model: Model): number {
  let total = 0;

  model.visitNodes((node: Node) => {
    if (node.getType() === "tab") {
      total += 1;
    }
  });

  return total;
}
