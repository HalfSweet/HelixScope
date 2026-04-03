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
  }
> = {
  "session-inspector": {
    title: "Session",
    targetTabset: "session-set",
    description: "Connection controls and serial settings"
  },
  "text-viewer": {
    title: "Text",
    targetTabset: "stream-set",
    description: "Decoded stream output"
  },
  "hex-viewer": {
    title: "HEX",
    targetTabset: "stream-set",
    description: "Raw byte inspection"
  },
  "plot-viewer": {
    title: "Plot",
    targetTabset: "analysis-set",
    description: "Streaming numeric samples"
  },
  "script-editor": {
    title: "Script",
    targetTabset: "analysis-set",
    description: "QuickJS transform editor"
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

export function createPanelNode(kind: PanelKind, closeable = true) {
  return {
    type: "tab",
    id: createId(kind),
    component: kind,
    name: PANEL_DEFINITIONS[kind].title,
    enableClose: closeable,
    config: {
      kind
    }
  };
}

export function addPanelToModel(model: Model, kind: PanelKind) {
  const preferredTarget = PANEL_DEFINITIONS[kind].targetTabset;
  const targetNode = model.getNodeById(preferredTarget) ?? model.getFirstTabSet();
  const targetId = targetNode.getId();

  model.doAction(
    Actions.addNode(createPanelNode(kind), targetId, DockLocation.CENTER, -1, true)
  );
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
