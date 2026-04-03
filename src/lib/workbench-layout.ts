import type { ElementType } from "react";
import {
  Actions,
  DockLocation,
  Model,
  type IJsonModel,
  type IJsonRowNode,
  type IJsonTabSetNode,
  type IJsonTabNode,
  type TabNode,
} from "flexlayout-react";
import {
  Activity,
  AlignLeft,
  Binary,
  ChartNoAxesCombined,
  FileCode,
} from "lucide-react";

import type { RecordTextDecoder } from "@/lib/helixscope";

export type PanelKind =
  | "session-inspector"
  | "text-viewer"
  | "hex-viewer"
  | "plot-viewer"
  | "script-editor";

export interface TextViewerPanelConfig {
  decoder: RecordTextDecoder;
}

export interface PlotViewerPanelConfig {
  windowSize: number;
}

export interface PanelDefinition {
  kind: PanelKind;
  label: string;
  description: string;
  icon: ElementType;
}

export const PANEL_DEFINITIONS: Record<PanelKind, PanelDefinition> = {
  "session-inspector": {
    kind: "session-inspector",
    label: "Session Inspector",
    description: "Transport controls, send box, and live session telemetry.",
    icon: Activity,
  },
  "text-viewer": {
    kind: "text-viewer",
    label: "Text Viewer",
    description: "Decoded text frames with workspace-level record history.",
    icon: AlignLeft,
  },
  "hex-viewer": {
    kind: "hex-viewer",
    label: "Hex Viewer",
    description: "Compact byte-level inspection of normalized records.",
    icon: Binary,
  },
  "plot-viewer": {
    kind: "plot-viewer",
    label: "Plot Viewer",
    description: "Streaming chart derived from normalized record metrics.",
    icon: ChartNoAxesCombined,
  },
  "script-editor": {
    kind: "script-editor",
    label: "Script Editor",
    description: "QuickJS pipeline source and script diagnostics.",
    icon: FileCode,
  },
};

function isTabSetLayoutNode(
  node: IJsonRowNode | IJsonTabSetNode,
): node is IJsonTabSetNode {
  return node.type === "tabset";
}

function countPanelsOfKind(
  layoutNode: IJsonRowNode | IJsonTabSetNode,
  kind: PanelKind,
): number {
  if (isTabSetLayoutNode(layoutNode)) {
    return layoutNode.children.filter((tab) => tab.component === kind).length;
  }

  return layoutNode.children.reduce(
    (total, child) =>
      total + countPanelsOfKind(child as IJsonRowNode | IJsonTabSetNode, kind),
    0,
  );
}

function createPanelConfig(kind: PanelKind) {
  switch (kind) {
    case "text-viewer":
      return { decoder: "utf-8" } satisfies TextViewerPanelConfig;
    case "plot-viewer":
      return { windowSize: 64 } satisfies PlotViewerPanelConfig;
    default:
      return {};
  }
}

export function normalizeTextViewerConfig(
  config: unknown,
): TextViewerPanelConfig {
  const candidate =
    config && typeof config === "object"
      ? (config as Partial<TextViewerPanelConfig>)
      : {};

  return {
    decoder:
      candidate.decoder === "ascii" ||
      candidate.decoder === "hex-string" ||
      candidate.decoder === "utf-8"
        ? candidate.decoder
        : "utf-8",
  };
}

export function normalizePlotViewerConfig(config: unknown): PlotViewerPanelConfig {
  const candidate =
    config && typeof config === "object"
      ? (config as Partial<PlotViewerPanelConfig>)
      : {};
  const nextWindowSize =
    typeof candidate.windowSize === "number" && candidate.windowSize > 0
      ? Math.round(candidate.windowSize)
      : 64;

  return {
    windowSize: Math.max(16, Math.min(256, nextWindowSize)),
  };
}

export function createPanelTab(
  kind: PanelKind,
  layoutJson: IJsonModel,
): IJsonTabNode {
  const existingCount = countPanelsOfKind(layoutJson.layout, kind);
  const definition = PANEL_DEFINITIONS[kind];

  return {
    type: "tab",
    name:
      existingCount > 0
        ? `${definition.label} ${existingCount + 1}`
        : definition.label,
    component: kind,
    enableClose: true,
    config: createPanelConfig(kind),
  };
}

export function createDefaultLayout(): IJsonModel {
  return {
    global: {
      splitterSize: 6,
      splitterEnableHandle: false,
      tabEnableClose: true,
      tabEnableRename: false,
      tabEnablePopout: false,
      tabSetEnableClose: false,
      tabSetEnableDeleteWhenEmpty: false,
    },
    layout: {
      type: "row",
      weight: 100,
      children: [
        {
          type: "tabset",
          weight: 28,
          selected: 0,
          children: [
            {
              type: "tab",
              name: PANEL_DEFINITIONS["session-inspector"].label,
              component: "session-inspector",
              enableClose: true,
            },
            {
              type: "tab",
              name: PANEL_DEFINITIONS["script-editor"].label,
              component: "script-editor",
              enableClose: true,
            },
          ],
        },
        {
          type: "row",
          weight: 72,
          children: [
            {
              type: "tabset",
              weight: 62,
              selected: 0,
              children: [
                {
                  type: "tab",
                  name: PANEL_DEFINITIONS["text-viewer"].label,
                  component: "text-viewer",
                  enableClose: true,
                  config: createPanelConfig("text-viewer"),
                },
                {
                  type: "tab",
                  name: PANEL_DEFINITIONS["hex-viewer"].label,
                  component: "hex-viewer",
                  enableClose: true,
                },
              ],
            },
            {
              type: "tabset",
              weight: 38,
              selected: 0,
              children: [
                {
                  type: "tab",
                  name: PANEL_DEFINITIONS["plot-viewer"].label,
                  component: "plot-viewer",
                  enableClose: true,
                  config: createPanelConfig("plot-viewer"),
                },
              ],
            },
          ],
        },
      ],
    },
  };
}

export function addPanelToLayout(
  layoutJson: IJsonModel,
  kind: PanelKind,
  targetTabsetId?: string,
) {
  const model = Model.fromJson(layoutJson);
  const targetId =
    targetTabsetId ??
    model.getActiveTabset()?.getId() ??
    model.getFirstTabSet().getId();

  model.doAction(
    Actions.addNode(
      createPanelTab(kind, model.toJson()),
      targetId,
      DockLocation.CENTER,
      -1,
      true,
    ),
  );

  return model.toJson();
}

export function updatePanelConfigInLayout(
  layoutJson: IJsonModel,
  panelId: string,
  nextConfig: Record<string, unknown>,
) {
  const model = Model.fromJson(layoutJson);
  const node = model.getNodeById(panelId);

  if (!node || node.getType() !== "tab") {
    return layoutJson;
  }

  const tabNode = node as TabNode;

  model.doAction(
    Actions.updateNodeAttributes(panelId, {
      config: {
        ...(tabNode.getConfig() ?? {}),
        ...nextConfig,
      },
    }),
  );

  return model.toJson();
}
