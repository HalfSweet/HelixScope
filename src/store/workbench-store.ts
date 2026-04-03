import { create } from "zustand";
import type { IJsonModel } from "flexlayout-react";

import {
  applyLineEnding,
  getTransportLabel,
  normalizeRecord,
  type ScriptLogEntry,
  type SerialPortInfo,
  type WorkspaceConnectionSettings,
  type WorkspaceEvent,
  type WorkspaceRecord,
  type WorkspaceTransportState,
} from "@/lib/helixscope";
import {
  addPanelToLayout,
  createDefaultLayout,
  type PanelKind,
  updatePanelConfigInLayout,
} from "@/lib/workbench-layout";
import { helixscopeBridge } from "@/services/helixscope-bridge";

const MAX_RECORDS = 320;
const MAX_SCRIPT_LOGS = 80;

const defaultScriptSource = `function transform(packet, api) {
  // packet.rawBytes
  // api.annotate("label", value)
  // api.emitSample("signal", 42)
  return packet
}`;

let workspaceSubscription:
  | undefined
  | (() => void);

export interface WorkspaceState {
  id: string;
  name: string;
  layoutJson: IJsonModel;
  connectionSettings: WorkspaceConnectionSettings;
  transportState: WorkspaceTransportState;
  transportMessage?: string;
  scriptSource: string;
  records: WorkspaceRecord[];
  scriptLogs: ScriptLogEntry[];
  sendDraft: string;
}

interface WorkbenchState {
  initialized: boolean;
  isBootstrapping: boolean;
  bootError?: string;
  serialPorts: SerialPortInfo[];
  workspaces: WorkspaceState[];
  activeWorkspaceId: string;
  initialize: () => Promise<void>;
  addWorkspace: () => void;
  closeWorkspace: (workspaceId: string) => Promise<void>;
  setActiveWorkspace: (workspaceId: string) => void;
  refreshSerialPorts: () => Promise<void>;
  updateConnectionSettings: (
    workspaceId: string,
    patch: Partial<WorkspaceConnectionSettings>,
  ) => void;
  setSendDraft: (workspaceId: string, sendDraft: string) => void;
  connectWorkspace: (workspaceId: string) => Promise<void>;
  disconnectWorkspace: (workspaceId: string) => Promise<void>;
  sendWorkspaceData: (workspaceId: string) => Promise<void>;
  updateScriptSource: (workspaceId: string, scriptSource: string) => void;
  pushScriptSource: (workspaceId: string) => Promise<void>;
  clearScriptLogs: (workspaceId: string) => void;
  syncLayout: (workspaceId: string, layoutJson: IJsonModel) => void;
  addPanel: (
    workspaceId: string,
    kind: PanelKind,
    targetTabsetId?: string,
  ) => void;
  updatePanelConfig: (
    workspaceId: string,
    panelId: string,
    nextConfig: Record<string, unknown>,
  ) => void;
  handleWorkspaceEvent: (event: WorkspaceEvent) => void;
}

function createWorkspace(
  name: string,
  serialPorts: SerialPortInfo[],
): WorkspaceState {
  return {
    id: crypto.randomUUID(),
    name,
    layoutJson: createDefaultLayout(),
    connectionSettings: {
      portPath: serialPorts[0]?.path ?? "",
      baudRate: 115200,
      dataBits: 8,
      stopBits: 1,
      parity: "none",
      sendLineEnding: "lf",
    },
    transportState: "disconnected",
    transportMessage: "No active transport.",
    scriptSource: defaultScriptSource,
    records: [],
    scriptLogs: [],
    sendDraft: "",
  };
}

function nextWorkspaceName(workspaces: WorkspaceState[]) {
  return `Workspace ${workspaces.length + 1}`;
}

function updateWorkspaceById(
  workspaces: WorkspaceState[],
  workspaceId: string,
  updater: (workspace: WorkspaceState) => WorkspaceState,
) {
  return workspaces.map((workspace) =>
    workspace.id === workspaceId ? updater(workspace) : workspace,
  );
}

function parseBootstrapWorkspaces(
  bootstrapState: unknown,
  serialPorts: SerialPortInfo[],
): WorkspaceState[] {
  const payload =
    bootstrapState && typeof bootstrapState === "object"
      ? (bootstrapState as Record<string, unknown>)
      : {};
  const rawWorkspaces = Array.isArray(payload.workspaces)
    ? payload.workspaces
    : [];

  return rawWorkspaces
    .map((entry, index) => {
      const candidate =
        entry && typeof entry === "object"
          ? (entry as Record<string, unknown>)
          : {};

      if (typeof candidate.id !== "string") {
        return null;
      }

      const settings =
        candidate.connectionSettings &&
        typeof candidate.connectionSettings === "object"
          ? (candidate.connectionSettings as Partial<WorkspaceConnectionSettings>)
          : {};

      return {
        ...createWorkspace(
          typeof candidate.name === "string"
            ? candidate.name
            : `Workspace ${index + 1}`,
          serialPorts,
        ),
        id: candidate.id,
        layoutJson:
          candidate.layoutJson &&
          typeof candidate.layoutJson === "object" &&
          "layout" in candidate.layoutJson
            ? (candidate.layoutJson as IJsonModel)
            : createDefaultLayout(),
        connectionSettings: {
          portPath:
            typeof settings.portPath === "string"
              ? settings.portPath
              : serialPorts[0]?.path ?? "",
          baudRate:
            typeof settings.baudRate === "number"
              ? settings.baudRate
              : 115200,
          dataBits: settings.dataBits === 7 ? 7 : 8,
          stopBits: settings.stopBits === 2 ? 2 : 1,
          parity:
            settings.parity === "odd" || settings.parity === "even"
              ? settings.parity
              : "none",
          sendLineEnding:
            settings.sendLineEnding === "crlf" ||
            settings.sendLineEnding === "none"
              ? settings.sendLineEnding
              : "lf",
        },
        scriptSource:
          typeof candidate.scriptSource === "string"
            ? candidate.scriptSource
            : defaultScriptSource,
      } satisfies WorkspaceState;
    })
    .filter((workspace): workspace is WorkspaceState => workspace !== null);
}

function isStarterWorkspace(workspaces: WorkspaceState[]) {
  if (workspaces.length !== 1) {
    return false;
  }

  const [workspace] = workspaces;

  return (
    workspace.name === "Workspace 1" &&
    workspace.records.length === 0 &&
    workspace.scriptLogs.length === 0 &&
    workspace.scriptSource === defaultScriptSource &&
    workspace.transportState === "disconnected"
  );
}

export const useWorkbenchStore = create<WorkbenchState>((set, get) => ({
  initialized: false,
  isBootstrapping: false,
  bootError: undefined,
  serialPorts: [],
  workspaces: [createWorkspace("Workspace 1", [])],
  activeWorkspaceId: "",

  async initialize() {
    if (get().initialized || get().isBootstrapping) {
      return;
    }

    if (!workspaceSubscription) {
      workspaceSubscription = helixscopeBridge.subscribe((event) =>
        get().handleWorkspaceEvent(event),
      );
    }

    set((state) => ({
      ...state,
      isBootstrapping: true,
      activeWorkspaceId:
        state.activeWorkspaceId || state.workspaces[0]?.id || "",
      bootError: undefined,
    }));

    try {
      const [bootstrapState, serialPorts] = await Promise.all([
        helixscopeBridge.bootstrapAppState(),
        helixscopeBridge.listSerialPorts(),
      ]);

      set((state) => {
        const bootstrappedWorkspaces = parseBootstrapWorkspaces(
          bootstrapState,
          serialPorts,
        );
        const workspaces =
          isStarterWorkspace(state.workspaces) && bootstrappedWorkspaces.length > 0
            ? bootstrappedWorkspaces
            : state.workspaces.map((workspace) =>
                workspace.connectionSettings.portPath
                  ? workspace
                  : {
                      ...workspace,
                      connectionSettings: {
                        ...workspace.connectionSettings,
                        portPath: serialPorts[0]?.path ?? "",
                      },
                    },
              );

        return {
          ...state,
          initialized: true,
          isBootstrapping: false,
          serialPorts,
          workspaces,
          activeWorkspaceId:
            state.activeWorkspaceId || workspaces[0]?.id || "",
        };
      });
    } catch (error) {
      set((state) => ({
        ...state,
        initialized: true,
        isBootstrapping: false,
        bootError:
          error instanceof Error
            ? error.message
            : "Unable to bootstrap HelixScope workbench state.",
      }));
    }
  },

  addWorkspace() {
    set((state) => {
      const workspace = createWorkspace(
        nextWorkspaceName(state.workspaces),
        state.serialPorts,
      );

      return {
        ...state,
        workspaces: [...state.workspaces, workspace],
        activeWorkspaceId: workspace.id,
      };
    });
  },

  async closeWorkspace(workspaceId) {
    await get().disconnectWorkspace(workspaceId);

    set((state) => {
      const remainingWorkspaces = state.workspaces.filter(
        (workspace) => workspace.id !== workspaceId,
      );

      if (remainingWorkspaces.length === 0) {
        const replacement = createWorkspace("Workspace 1", state.serialPorts);

        return {
          ...state,
          workspaces: [replacement],
          activeWorkspaceId: replacement.id,
        };
      }

      const activeWorkspaceId =
        state.activeWorkspaceId === workspaceId
          ? remainingWorkspaces[Math.max(0, remainingWorkspaces.length - 1)]?.id
          : state.activeWorkspaceId;

      return {
        ...state,
        workspaces: remainingWorkspaces,
        activeWorkspaceId,
      };
    });
  },

  setActiveWorkspace(workspaceId) {
    set((state) => ({
      ...state,
      activeWorkspaceId: workspaceId,
    }));
  },

  async refreshSerialPorts() {
    const serialPorts = await helixscopeBridge.listSerialPorts();

    set((state) => ({
      ...state,
      serialPorts,
      workspaces: state.workspaces.map((workspace) =>
        workspace.connectionSettings.portPath
          ? workspace
          : {
              ...workspace,
              connectionSettings: {
                ...workspace.connectionSettings,
                portPath: serialPorts[0]?.path ?? "",
              },
            },
      ),
    }));
  },

  updateConnectionSettings(workspaceId, patch) {
    set((state) => ({
      ...state,
      workspaces: updateWorkspaceById(
        state.workspaces,
        workspaceId,
        (workspace) => ({
          ...workspace,
          connectionSettings: {
            ...workspace.connectionSettings,
            ...patch,
          },
        }),
      ),
    }));
  },

  setSendDraft(workspaceId, sendDraft) {
    set((state) => ({
      ...state,
      workspaces: updateWorkspaceById(
        state.workspaces,
        workspaceId,
        (workspace) => ({
          ...workspace,
          sendDraft,
        }),
      ),
    }));
  },

  async connectWorkspace(workspaceId) {
    const workspace = get().workspaces.find((entry) => entry.id === workspaceId);

    if (!workspace) {
      return;
    }

    set((state) => ({
      ...state,
      workspaces: updateWorkspaceById(
        state.workspaces,
        workspaceId,
        (currentWorkspace) => ({
          ...currentWorkspace,
          transportState: "connecting",
          transportMessage: `Opening ${
            currentWorkspace.connectionSettings.portPath || "selected port"
          }...`,
        }),
      ),
    }));

    await helixscopeBridge.connectWorkspace({
      workspaceId,
      settings: workspace.connectionSettings,
      scriptSource: workspace.scriptSource,
    });
  },

  async disconnectWorkspace(workspaceId) {
    await helixscopeBridge.disconnectWorkspace(workspaceId);
  },

  async sendWorkspaceData(workspaceId) {
    const workspace = get().workspaces.find((entry) => entry.id === workspaceId);

    if (!workspace || workspace.sendDraft.length === 0) {
      return;
    }

    const payload = applyLineEnding(
      workspace.sendDraft,
      workspace.connectionSettings.sendLineEnding,
    );

    await helixscopeBridge.sendWorkspaceData({
      workspaceId,
      data: payload,
    });

    set((state) => ({
      ...state,
      workspaces: updateWorkspaceById(
        state.workspaces,
        workspaceId,
        (currentWorkspace) => ({
          ...currentWorkspace,
          sendDraft: "",
        }),
      ),
    }));
  },

  updateScriptSource(workspaceId, scriptSource) {
    set((state) => ({
      ...state,
      workspaces: updateWorkspaceById(
        state.workspaces,
        workspaceId,
        (workspace) => ({
          ...workspace,
          scriptSource,
        }),
      ),
    }));
  },

  async pushScriptSource(workspaceId) {
    const workspace = get().workspaces.find((entry) => entry.id === workspaceId);

    if (!workspace) {
      return;
    }

    await helixscopeBridge.updateWorkspaceScript({
      workspaceId,
      scriptSource: workspace.scriptSource,
    });
  },

  clearScriptLogs(workspaceId) {
    set((state) => ({
      ...state,
      workspaces: updateWorkspaceById(
        state.workspaces,
        workspaceId,
        (workspace) => ({
          ...workspace,
          scriptLogs: [],
        }),
      ),
    }));
  },

  syncLayout(workspaceId, layoutJson) {
    set((state) => ({
      ...state,
      workspaces: updateWorkspaceById(
        state.workspaces,
        workspaceId,
        (workspace) => ({
          ...workspace,
          layoutJson,
        }),
      ),
    }));
  },

  addPanel(workspaceId, kind, targetTabsetId) {
    set((state) => ({
      ...state,
      workspaces: updateWorkspaceById(
        state.workspaces,
        workspaceId,
        (workspace) => ({
          ...workspace,
          layoutJson: addPanelToLayout(
            workspace.layoutJson,
            kind,
            targetTabsetId,
          ),
        }),
      ),
    }));
  },

  updatePanelConfig(workspaceId, panelId, nextConfig) {
    set((state) => ({
      ...state,
      workspaces: updateWorkspaceById(
        state.workspaces,
        workspaceId,
        (workspace) => ({
          ...workspace,
          layoutJson: updatePanelConfigInLayout(
            workspace.layoutJson,
            panelId,
            nextConfig,
          ),
        }),
      ),
    }));
  },

  handleWorkspaceEvent(event) {
    set((state) => ({
      ...state,
      workspaces: updateWorkspaceById(
        state.workspaces,
        event.workspaceId,
        (workspace) => {
          switch (event.type) {
            case "transport-state":
              return {
                ...workspace,
                transportState: event.state,
                transportMessage:
                  event.message ?? getTransportLabel(event.state),
              };
            case "record": {
              const record = normalizeRecord(event.workspaceId, event.record);

              return {
                ...workspace,
                records: [...workspace.records, record].slice(-MAX_RECORDS),
              };
            }
            case "script-log":
              return {
                ...workspace,
                scriptLogs: [
                  ...workspace.scriptLogs,
                  {
                    workspaceId: event.workspaceId,
                    level: event.level,
                    message: event.message,
                    timestamp: event.timestamp,
                  },
                ].slice(-MAX_SCRIPT_LOGS),
              };
          }
        },
      ),
    }));
  },
}));

export const selectWorkspaceById =
  (workspaceId: string) => (state: WorkbenchState) =>
    state.workspaces.find((workspace) => workspace.id === workspaceId);

export const selectActiveWorkspace = (state: WorkbenchState) =>
  state.workspaces.find(
    (workspace) => workspace.id === state.activeWorkspaceId,
  );
