import { create } from "zustand";

import { createDefaultLayout, addPanelToModel } from "@/lib/layout";
import { createId } from "@/lib/id";
import * as backend from "@/services/backend";
import type {
  AppBootstrap,
  BackendMode,
  DecoderMode,
  PanelKind,
  ScriptValidationResult,
  SerialSettings,
  Workspace,
  WorkspaceEventPayload,
  WorkspaceLogEntry
} from "@/types/workbench";

const MAX_RECORDS = 360;
const MAX_LOGS = 80;

function createSerialDefaults(): SerialSettings {
  return {
    portName: "",
    baudRate: 115200,
    dataBits: "8",
    parity: "none",
    stopBits: "1",
    flowControl: "none",
  };
}

function createWorkspace(index: number, sampleScript: string): Workspace {
  const { model, snapshot } = createDefaultLayout();

  return {
    id: createId("workspace"),
    name: `Workspace ${index}`,
    transportKind: "serial",
    transportState: "disconnected",
    transportMessage: null,
    textDecoder: "utf-8",
    serialSettings: createSerialDefaults(),
    availablePorts: [],
    isRefreshingPorts: false,
    records: [],
    logs: [],
    scriptSource: sampleScript,
    sendText: "",
    layoutModel: model,
    layoutSnapshot: snapshot,
    stats: {
      rxCount: 0,
      txCount: 0,
      totalBytes: 0
    }
  };
}

type WorkbenchState = {
  initialized: boolean;
  backendMode: BackendMode;
  bootstrap: AppBootstrap | null;
  workspaces: Workspace[];
  activeWorkspaceId: string | null;
  initialize: () => Promise<void>;
  addWorkspace: () => Promise<void>;
  closeWorkspace: (workspaceId: string) => void;
  setActiveWorkspace: (workspaceId: string) => void;
  refreshPorts: (workspaceId: string) => Promise<void>;
  updateSerialSettings: (
    workspaceId: string,
    patch: Partial<SerialSettings>
  ) => void;
  connectWorkspace: (workspaceId: string) => Promise<void>;
  disconnectWorkspace: (workspaceId: string) => Promise<void>;
  updateSendText: (workspaceId: string, value: string) => void;
  sendWorkspaceData: (workspaceId: string) => Promise<void>;
  updateScriptSource: (workspaceId: string, value: string) => void;
  saveWorkspaceScript: (workspaceId: string) => Promise<ScriptValidationResult | null>;
  setTextDecoder: (workspaceId: string, mode: DecoderMode) => void;
  applyWorkspaceEvent: (payload: WorkspaceEventPayload) => void;
  clearWorkspaceRecords: (workspaceId: string) => void;
  rememberLayout: (workspaceId: string) => void;
  addPanel: (workspaceId: string, kind: PanelKind) => void;
};

function appendLog(workspace: Workspace, entry: WorkspaceLogEntry) {
  workspace.logs = [...workspace.logs, entry].slice(-MAX_LOGS);
}

export const useWorkbenchStore = create<WorkbenchState>((set, get) => ({
  initialized: false,
  backendMode: "unknown",
  bootstrap: null,
  workspaces: [],
  activeWorkspaceId: null,
  async initialize() {
    if (get().initialized) {
      return;
    }

    // Set immediately to prevent duplicate calls from StrictMode.
    set({ initialized: true });

    const bootstrap = await backend.bootstrapAppState();
    const workspace = createWorkspace(1, bootstrap.sampleScript);

    set({
      bootstrap,
      backendMode: backend.getBackendMode(),
      workspaces: [workspace],
      activeWorkspaceId: workspace.id
    });

    // Subscribe to workspace events once, guarded by `initialized`.
    void backend.subscribeWorkspaceEvents((payload) => {
      get().applyWorkspaceEvent(payload);
    });

    await get().refreshPorts(workspace.id);
  },
  async addWorkspace() {
    const sampleScript =
      get().bootstrap?.sampleScript ??
      "function transform(packet) { return { textPreview: packet.rawBytes.join(' ') }; }";
    const workspace = createWorkspace(get().workspaces.length + 1, sampleScript);

    set((state) => ({
      workspaces: [...state.workspaces, workspace],
      activeWorkspaceId: workspace.id
    }));

    await get().refreshPorts(workspace.id);
  },
  closeWorkspace(workspaceId) {
    const { workspaces, activeWorkspaceId } = get();
    if (workspaces.length <= 1) {
      return;
    }

    const nextWorkspaces = workspaces.filter((workspace) => workspace.id !== workspaceId);
    const nextActiveId =
      activeWorkspaceId === workspaceId
        ? nextWorkspaces[Math.max(0, nextWorkspaces.length - 1)]?.id ?? null
        : activeWorkspaceId;

    set({
      workspaces: nextWorkspaces,
      activeWorkspaceId: nextActiveId
    });

    void backend.disconnectWorkspace(workspaceId);
  },
  setActiveWorkspace(workspaceId) {
    set({
      activeWorkspaceId: workspaceId
    });
  },
  async refreshPorts(workspaceId) {
    set((state) => ({
      workspaces: state.workspaces.map((workspace) =>
        workspace.id === workspaceId
          ? { ...workspace, isRefreshingPorts: true }
          : workspace
      )
    }));

    const ports = await backend.listSerialPorts();

    set((state) => ({
      backendMode: backend.getBackendMode(),
      workspaces: state.workspaces.map((workspace) => {
        if (workspace.id !== workspaceId) {
          return workspace;
        }

        const portName =
          workspace.serialSettings.portName || ports[0]?.portName || "";

        return {
          ...workspace,
          availablePorts: ports,
          isRefreshingPorts: false,
          serialSettings: {
            ...workspace.serialSettings,
            portName
          }
        };
      })
    }));
  },
  updateSerialSettings(workspaceId, patch) {
    set((state) => ({
      workspaces: state.workspaces.map((workspace) =>
        workspace.id === workspaceId
          ? {
              ...workspace,
              serialSettings: {
                ...workspace.serialSettings,
                ...patch
              }
            }
          : workspace
      )
    }));
  },
  async connectWorkspace(workspaceId) {
    const workspace = get().workspaces.find((item) => item.id === workspaceId);
    if (!workspace) {
      return;
    }

    set((state) => ({
      workspaces: state.workspaces.map((item) =>
        item.id === workspaceId
          ? { ...item, transportState: "connecting", transportMessage: null }
          : item
      )
    }));

    await backend.connectWorkspace({
      workspaceId,
      transportKind: workspace.transportKind,
      serial: workspace.serialSettings,
      scriptSource: workspace.scriptSource
    });

    set({
      backendMode: backend.getBackendMode()
    });
  },
  async disconnectWorkspace(workspaceId) {
    await backend.disconnectWorkspace(workspaceId);
    set({
      backendMode: backend.getBackendMode()
    });
  },
  updateSendText(workspaceId, value) {
    set((state) => ({
      workspaces: state.workspaces.map((workspace) =>
        workspace.id === workspaceId ? { ...workspace, sendText: value } : workspace
      )
    }));
  },
  async sendWorkspaceData(workspaceId) {
    const workspace = get().workspaces.find((item) => item.id === workspaceId);
    if (!workspace || workspace.sendText.length === 0) {
      return;
    }

    await backend.sendWorkspaceData({
      workspaceId,
      payload: Array.from(new TextEncoder().encode(workspace.sendText))
    });

    set({
      backendMode: backend.getBackendMode()
    });
  },
  updateScriptSource(workspaceId, value) {
    set((state) => ({
      workspaces: state.workspaces.map((workspace) =>
        workspace.id === workspaceId ? { ...workspace, scriptSource: value } : workspace
      )
    }));
  },
  async saveWorkspaceScript(workspaceId) {
    const workspace = get().workspaces.find((item) => item.id === workspaceId);
    if (!workspace) {
      return null;
    }

    const result = await backend.updateWorkspaceScript({
      workspaceId,
      scriptSource: workspace.scriptSource
    });

    set((state) => ({
      backendMode: backend.getBackendMode(),
      workspaces: state.workspaces.map((item) => {
        if (item.id !== workspaceId) {
          return item;
        }

        const nextWorkspace = {
          ...item,
          logs: [...item.logs]
        };

        appendLog(nextWorkspace, {
          level: result.ok ? "info" : "error",
          message: result.message,
          timestamp: Date.now()
        });

        return nextWorkspace;
      })
    }));

    return result;
  },
  setTextDecoder(workspaceId, mode) {
    set((state) => ({
      workspaces: state.workspaces.map((workspace) =>
        workspace.id === workspaceId ? { ...workspace, textDecoder: mode } : workspace
      )
    }));
  },
  applyWorkspaceEvent(payload) {
    set((state) => ({
      workspaces: state.workspaces.map((workspace) => {
        if (workspace.id !== payload.workspaceId) {
          return workspace;
        }

        if (payload.type === "transport-state") {
          return {
            ...workspace,
            transportState: payload.state,
            transportMessage: payload.message ?? null
          };
        }

        if (payload.type === "record") {
          const nextRecords = [...workspace.records, payload.record].slice(-MAX_RECORDS);
          const nextStats = {
            rxCount:
              workspace.stats.rxCount + (payload.record.direction === "rx" ? 1 : 0),
            txCount:
              workspace.stats.txCount + (payload.record.direction === "tx" ? 1 : 0),
            totalBytes: workspace.stats.totalBytes + payload.record.rawBytes.length
          };

          return {
            ...workspace,
            records: nextRecords,
            stats: nextStats
          };
        }

        const nextWorkspace = {
          ...workspace,
          logs: [...workspace.logs]
        };

        appendLog(nextWorkspace, {
          level: payload.level,
          message: payload.message,
          timestamp: payload.timestamp
        });

        return nextWorkspace;
      })
    }));
  },
  clearWorkspaceRecords(workspaceId) {
    set((state) => ({
      workspaces: state.workspaces.map((workspace) =>
        workspace.id === workspaceId
          ? {
              ...workspace,
              records: [],
              stats: {
                rxCount: 0,
                txCount: 0,
                totalBytes: 0
              }
            }
          : workspace
      )
    }));
  },
  rememberLayout(workspaceId) {
    set((state) => ({
      workspaces: state.workspaces.map((workspace) =>
        workspace.id === workspaceId
          ? {
              ...workspace,
              layoutSnapshot: workspace.layoutModel.toJson()
            }
          : workspace
      )
    }));
  },
  addPanel(workspaceId, kind) {
    set((state) => ({
      workspaces: state.workspaces.map((workspace) => {
        if (workspace.id !== workspaceId) {
          return workspace;
        }

        addPanelToModel(workspace.layoutModel, kind);
        return {
          ...workspace,
          layoutSnapshot: workspace.layoutModel.toJson()
        };
      })
    }));
  }
}));
