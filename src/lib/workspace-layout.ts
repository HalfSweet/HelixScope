import {
  Actions,
  DockLocation,
  Model,
  type IJsonModel,
  type IJsonTabNode,
} from "flexlayout-react";
import {
  PANEL_KINDS,
  type WorkspacePanelKind,
  type WorkspacePanelPreferences,
} from "@/types/helixscope";

export const PANEL_TITLES: Record<WorkspacePanelKind, string> = {
  "session-inspector": "Session",
  "text-viewer": "Text",
  "hex-viewer": "Hex",
  "plot-viewer": "Plot",
  "script-editor": "Script",
};

const DEFAULT_TAB_OPTIONS = {
  type: "tab",
  enableRename: false,
  enableClose: true,
};

function createUniqueId(prefix: string) {
  const generated =
    globalThis.crypto?.randomUUID?.() ??
    Math.random().toString(36).slice(2, 10);

  return `${prefix}-${generated}`;
}

export function createWorkspaceId() {
  return createUniqueId("workspace");
}

export function createLogId() {
  return createUniqueId("log");
}

export function createPanelId(kind: WorkspacePanelKind) {
  return createUniqueId(kind);
}

export function isWorkspacePanelKind(value: unknown): value is WorkspacePanelKind {
  return typeof value === "string" && PANEL_KINDS.includes(value as WorkspacePanelKind);
}

export function createPanelPreferences(
  kind: WorkspacePanelKind,
): WorkspacePanelPreferences {
  switch (kind) {
    case "text-viewer":
      return { kind, decoder: "utf-8" };
    case "hex-viewer":
      return { kind, bytesPerRow: 16 };
    case "plot-viewer":
      return { kind, metricKey: "signal" };
    case "session-inspector":
      return { kind };
    case "script-editor":
      return { kind };
  }
}

export function createPanelNode(
  kind: WorkspacePanelKind,
  panelId: string,
): IJsonTabNode {
  return {
    ...DEFAULT_TAB_OPTIONS,
    id: panelId,
    component: kind,
    name: PANEL_TITLES[kind],
    config: {
      kind,
      panelId,
    },
  };
}

export function createDefaultWorkspaceLayout() {
  const sessionPanelId = createPanelId("session-inspector");
  const scriptPanelId = createPanelId("script-editor");
  const textPanelId = createPanelId("text-viewer");
  const hexPanelId = createPanelId("hex-viewer");
  const plotPanelId = createPanelId("plot-viewer");

  const panelPreferences = {
    [sessionPanelId]: createPanelPreferences("session-inspector"),
    [scriptPanelId]: createPanelPreferences("script-editor"),
    [textPanelId]: createPanelPreferences("text-viewer"),
    [hexPanelId]: createPanelPreferences("hex-viewer"),
    [plotPanelId]: createPanelPreferences("plot-viewer"),
  };

  const layout: IJsonModel = {
    global: {
      splitterSize: 4,
      splitterExtra: 2,
      tabEnableRename: false,
      tabSetEnableClose: false,
      tabSetEnableTabScrollbar: true,
      tabSetTabLocation: "top",
    },
    borders: [],
    layout: {
      type: "row",
      children: [
        {
          type: "tabset",
          id: "workspace-side",
          weight: 29,
          enableDeleteWhenEmpty: false,
          children: [
            createPanelNode("session-inspector", sessionPanelId),
            createPanelNode("script-editor", scriptPanelId),
          ],
        },
        {
          type: "row",
          id: "workspace-main",
          weight: 71,
          children: [
            {
              type: "tabset",
              id: "workspace-streams",
              weight: 58,
              children: [
                createPanelNode("text-viewer", textPanelId),
                createPanelNode("hex-viewer", hexPanelId),
              ],
            },
            {
              type: "tabset",
              id: "workspace-plots",
              weight: 42,
              children: [createPanelNode("plot-viewer", plotPanelId)],
            },
          ],
        },
      ],
    },
  };

  return { layout, panelPreferences };
}

export function addPanelToLayout(
  layout: IJsonModel,
  kind: WorkspacePanelKind,
  panelId: string,
  targetTabsetId?: string,
) {
  const model = Model.fromJson(layout);
  const target =
    (targetTabsetId ? model.getNodeById(targetTabsetId) : undefined) ??
    model.getActiveTabset() ??
    model.getFirstTabSet();

  model.doAction(
    Actions.addNode(createPanelNode(kind, panelId), target.getId(), DockLocation.CENTER, -1, true),
  );

  return model.toJson();
}

export function syncPanelPreferencesWithLayout(
  layout: IJsonModel,
  panelPreferences: Record<string, WorkspacePanelPreferences>,
) {
  const nextPreferences: Record<string, WorkspacePanelPreferences> = {};
  const model = Model.fromJson(layout);

  model.visitNodes((node) => {
    if (node.getType() !== "tab") {
      return;
    }

    const existingPreference = panelPreferences[node.getId()];
    const component =
      existingPreference?.kind ??
      (isWorkspacePanelKind(
        (node as unknown as { getComponent?: () => string | undefined }).getComponent?.(),
      )
        ? (node as unknown as { getComponent: () => WorkspacePanelKind }).getComponent()
        : undefined);

    if (!component) {
      return;
    }

    nextPreferences[node.getId()] =
      existingPreference ?? createPanelPreferences(component);
  });

  return nextPreferences;
}
