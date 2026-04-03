import { create } from "zustand";
import {
  addPanelToLayout,
  createDefaultWorkspaceLayout,
  createLogId,
  createPanelId,
  createPanelPreferences,
  createWorkspaceId,
  syncPanelPreferencesWithLayout,
} from "@/lib/workspace-layout";
import * as helixscopeTauri from "@/services/helixscope-tauri";
import type {
  BootstrapWorkspaceSnapshot,
  NormalizedRecord,
  SerialPortInfo,
  TextDecoderMode,
  WorkspaceEvent,
  WorkspaceLogEntry,
  WorkspacePanelKind,
  WorkspaceRuntimeMode,
  WorkspaceState,
} from "@/types/helixscope";

const MAX_RECORDS = 480;
const MAX_LOGS = 80;
const DEFAULT_BAUD_RATE = 115200;
const DEFAULT_SCRIPT = `export function transform(record) {
  const signal = record.metrics.signal ?? record.rawBytes.length;

  return {
    ...record,
    annotations: [...(record.annotations ?? []), "frontend"],
    metrics: {
      ...record.metrics,
      signal,
    },
  };
}`;

interface HelixScopeStore {
  initialized: boolean;
  booting: boolean;
  runtimeMode: WorkspaceRuntimeMode;
  notices: string[];
  serialPorts: SerialPortInfo[];
  workspaces: WorkspaceState[];
  activeWorkspaceId: string | null;
  initialize: () => Promise<void>;
  refreshSerialPorts: () => Promise<void>;
  createWorkspace: () => void;
  activateWorkspace: (workspaceId: string) => void;
  closeWorkspace: (workspaceId: string) => void;
  setWorkspacePort: (workspaceId: string, portPath: string) => void;
  setWorkspaceInput: (workspaceId: string, value: string) => void;
  setWorkspaceScriptSource: (workspaceId: string, scriptSource: string) => void;
  connectWorkspace: (workspaceId: string) => Promise<void>;
  disconnectWorkspace: (workspaceId: string) => Promise<void>;
  sendWorkspaceData: (workspaceId: string) => Promise<void>;
  pushWorkspaceScript: (workspaceId: string) => Promise<void>;
  persistLayout: (workspaceId: string, layout: WorkspaceState["layout"]) => void;
  addPanel: (
    workspaceId: string,
    kind: WorkspacePanelKind,
    targetTabsetId?: string,
  ) => void;
  setTextViewerDecoder: (
    workspaceId: string,
    panelId: string,
    decoder: TextDecoderMode,
  ) => void;
  setPlotMetric: (
    workspaceId: string,
    panelId: string,
    metricKey: string,
  ) => void;
  applyWorkspaceEvent: (event: WorkspaceEvent) => void;
}

function appendNotice(existing: string[], nextNotice?: string) {
  if (!nextNotice || existing.includes(nextNotice)) {
    return existing;
  }

  return [...existing, nextNotice];
}

function mergeNotices(existing: string[], nextNotices: string[]) {
  return nextNotices.reduce(appendNotice, existing);
}

function trimList<T>(items: T[], limit: number) {
  return items.length > limit ? items.slice(items.length - limit) : items;
}

function formatPortLabel(portPath: string, serialPorts: SerialPortInfo[]) {
  return serialPorts.find((port) => port.path === portPath)?.label ?? portPath;
}

function createSystemLog(
  message: string,
  source: WorkspaceLogEntry["source"] = "system",
  level: WorkspaceLogEntry["level"] = "info",
): WorkspaceLogEntry {
  return {
    id: createLogId(),
    timestamp: Date.now(),
    level,
    source,
    message,
  };
}

function ensureRecordMetrics(record: NormalizedRecord) {
  return {
    ...record,
    metrics: {
      byteLength: record.rawBytes.length,
      ...record.metrics,
    },
  };
}

function createWorkspaceState(
  name: string,
  serialPorts: SerialPortInfo[],
  snapshot?: BootstrapWorkspaceSnapshot,
): WorkspaceState {
  const { layout, panelPreferences } = createDefaultWorkspaceLayout();
  const selectedPortPath =
    snapshot?.serialPortPath ?? serialPorts[0]?.path ?? undefined;

  return {
    id: createWorkspaceId(),
    name,
    status: "disconnected",
    statusDetail: "Idle",
    selectedPortPath,
    baudRate: DEFAULT_BAUD_RATE,
    layout,
    panelPreferences,
    records: [],
    logs: [],
    scriptSource: snapshot?.scriptSource ?? DEFAULT_SCRIPT,
    inputDraft: "",
  };
}

function updateWorkspaceCollection(
  workspaces: WorkspaceState[],
  workspaceId: string,
  updater: (workspace: WorkspaceState) => WorkspaceState,
) {
  return workspaces.map((workspace) =>
    workspace.id === workspaceId ? updater(workspace) : workspace,
  );
}

function ensureWorkspaceSelection(
  workspaces: WorkspaceState[],
  activeWorkspaceId: string | null,
) {
  if (workspaces.length === 0) {
    return null;
  }

  if (activeWorkspaceId && workspaces.some((workspace) => workspace.id === activeWorkspaceId)) {
    return activeWorkspaceId;
  }

  return workspaces[0].id;
}

function workspaceName(index: number) {
  return `Workspace ${index}`;
}

function updateRuntimeMode(
  currentMode: WorkspaceRuntimeMode,
  nextMode: WorkspaceRuntimeMode,
) {
  return currentMode === "fallback" || nextMode === "fallback"
    ? "fallback"
    : "tauri";
}

function normalizeBootstrappedWorkspaces(
  snapshots: BootstrapWorkspaceSnapshot[] | undefined,
  serialPorts: SerialPortInfo[],
) {
  if (!snapshots || snapshots.length === 0) {
    return [createWorkspaceState(workspaceName(1), serialPorts)];
  }

  return snapshots.map((snapshot, index) =>
    createWorkspaceState(
      snapshot.name ?? workspaceName(index + 1),
      serialPorts,
      snapshot,
    ),
  );
}

export const useHelixScopeStore = create<HelixScopeStore>((set, get) => ({
  initialized: false,
  booting: false,
  runtimeMode: "tauri",
  notices: [],
  serialPorts: [],
  workspaces: [],
  activeWorkspaceId: null,

  initialize: async () => {
    set({ booting: true });

    try {
      const [bootstrapResult, portResult] = await Promise.all([
        helixscopeTauri.bootstrapAppState(),
        helixscopeTauri.listSerialPorts(),
      ]);

      const serialPorts = [
        ...(bootstrapResult.data.serialPorts ?? []),
        ...portResult.data,
      ].filter(
        (port, index, allPorts) =>
          allPorts.findIndex((candidate) => candidate.path === port.path) === index,
      );
      const workspaces = normalizeBootstrappedWorkspaces(
        bootstrapResult.data.workspaces,
        serialPorts,
      );
      const notices = mergeNotices(
        [],
        [
          bootstrapResult.warning,
          portResult.warning,
          ...(bootstrapResult.data.notes ?? []),
        ].filter((value): value is string => Boolean(value)),
      );

      set((state) => ({
        initialized: true,
        booting: false,
        runtimeMode: updateRuntimeMode(
          updateRuntimeMode(state.runtimeMode, bootstrapResult.mode),
          portResult.mode,
        ),
        serialPorts,
        workspaces: state.workspaces.length > 0 ? state.workspaces : workspaces,
        activeWorkspaceId:
          state.activeWorkspaceId ??
          workspaces[0]?.id ??
          null,
        notices: mergeNotices(state.notices, notices),
      }));
    } catch (error) {
      const fallbackWorkspace = createWorkspaceState(workspaceName(1), []);

      set((state) => ({
        initialized: true,
        booting: false,
        runtimeMode: "fallback",
        notices: appendNotice(
          state.notices,
          `Failed to bootstrap backend state: ${error instanceof Error ? error.message : String(error)}`,
        ),
        workspaces: state.workspaces.length > 0 ? state.workspaces : [fallbackWorkspace],
        activeWorkspaceId:
          state.activeWorkspaceId ?? state.workspaces[0]?.id ?? fallbackWorkspace.id,
      }));
    }
  },

  refreshSerialPorts: async () => {
    try {
      const result = await helixscopeTauri.listSerialPorts();

      set((state) => ({
        serialPorts: result.data,
        runtimeMode: updateRuntimeMode(state.runtimeMode, result.mode),
        notices: appendNotice(state.notices, result.warning),
      }));
    } catch (error) {
      set((state) => ({
        notices: appendNotice(
          state.notices,
          `Failed to list serial ports: ${error instanceof Error ? error.message : String(error)}`,
        ),
      }));
    }
  },

  createWorkspace: () => {
    set((state) => {
      const workspace = createWorkspaceState(
        workspaceName(state.workspaces.length + 1),
        state.serialPorts,
      );

      return {
        workspaces: [...state.workspaces, workspace],
        activeWorkspaceId: workspace.id,
      };
    });
  },

  activateWorkspace: (workspaceId) => {
    set({ activeWorkspaceId: workspaceId });
  },

  closeWorkspace: (workspaceId) => {
    const closingWorkspace = get().workspaces.find(
      (workspace) => workspace.id === workspaceId,
    );

    if (
      closingWorkspace &&
      (closingWorkspace.status === "connected" ||
        closingWorkspace.status === "connecting")
    ) {
      void helixscopeTauri.disconnectWorkspace(workspaceId).catch(() => undefined);
    }

    set((state) => {
      const nextWorkspaces = state.workspaces.filter(
        (workspace) => workspace.id !== workspaceId,
      );

      if (nextWorkspaces.length === 0) {
        const replacementWorkspace = createWorkspaceState(
          workspaceName(1),
          state.serialPorts,
        );

        return {
          workspaces: [replacementWorkspace],
          activeWorkspaceId: replacementWorkspace.id,
        };
      }

      return {
        workspaces: nextWorkspaces,
        activeWorkspaceId: ensureWorkspaceSelection(
          nextWorkspaces,
          state.activeWorkspaceId === workspaceId ? null : state.activeWorkspaceId,
        ),
      };
    });
  },

  setWorkspacePort: (workspaceId, portPath) => {
    set((state) => ({
      workspaces: updateWorkspaceCollection(
        state.workspaces,
        workspaceId,
        (workspace) => ({
          ...workspace,
          selectedPortPath: portPath,
        }),
      ),
    }));
  },

  setWorkspaceInput: (workspaceId, value) => {
    set((state) => ({
      workspaces: updateWorkspaceCollection(
        state.workspaces,
        workspaceId,
        (workspace) => ({
          ...workspace,
          inputDraft: value,
        }),
      ),
    }));
  },

  setWorkspaceScriptSource: (workspaceId, scriptSource) => {
    set((state) => ({
      workspaces: updateWorkspaceCollection(
        state.workspaces,
        workspaceId,
        (workspace) => ({
          ...workspace,
          scriptSource,
        }),
      ),
    }));
  },

  connectWorkspace: async (workspaceId) => {
    const workspace = get().workspaces.find((entry) => entry.id === workspaceId);

    if (!workspace) {
      return;
    }

    set((state) => ({
      workspaces: updateWorkspaceCollection(
        state.workspaces,
        workspaceId,
        (currentWorkspace) => ({
          ...currentWorkspace,
          status: "connecting",
          statusDetail: currentWorkspace.selectedPortPath
            ? `Opening ${formatPortLabel(
                currentWorkspace.selectedPortPath,
                state.serialPorts,
              )}`
            : "Opening transport",
          logs: trimList(
            [
              ...currentWorkspace.logs,
              createSystemLog("Connection requested.", "transport"),
            ],
            MAX_LOGS,
          ),
        }),
      ),
    }));

    try {
      const result = await helixscopeTauri.connectWorkspace({
        workspaceId,
        portPath: workspace.selectedPortPath,
        baudRate: workspace.baudRate,
      });

      set((state) => ({
        runtimeMode: updateRuntimeMode(state.runtimeMode, result.mode),
        notices: appendNotice(state.notices, result.warning),
        workspaces: updateWorkspaceCollection(
          state.workspaces,
          workspaceId,
          (currentWorkspace) => ({
            ...currentWorkspace,
            status: "connected",
            statusDetail: currentWorkspace.selectedPortPath
              ? `Connected to ${formatPortLabel(
                  currentWorkspace.selectedPortPath,
                  state.serialPorts,
                )}`
              : "Connected",
          }),
        ),
      }));
    } catch (error) {
      set((state) => ({
        workspaces: updateWorkspaceCollection(
          state.workspaces,
          workspaceId,
          (currentWorkspace) => ({
            ...currentWorkspace,
            status: "error",
            statusDetail: "Failed to connect",
            logs: trimList(
              [
                ...currentWorkspace.logs,
                createSystemLog(
                  `Connect failed: ${error instanceof Error ? error.message : String(error)}`,
                  "transport",
                  "error",
                ),
              ],
              MAX_LOGS,
            ),
          }),
        ),
      }));
    }
  },

  disconnectWorkspace: async (workspaceId) => {
    try {
      const result = await helixscopeTauri.disconnectWorkspace(workspaceId);

      set((state) => ({
        runtimeMode: updateRuntimeMode(state.runtimeMode, result.mode),
        notices: appendNotice(state.notices, result.warning),
        workspaces: updateWorkspaceCollection(
          state.workspaces,
          workspaceId,
          (workspace) => ({
            ...workspace,
            status: "disconnected",
            statusDetail: "Idle",
            logs: trimList(
              [
                ...workspace.logs,
                createSystemLog("Transport closed.", "transport"),
              ],
              MAX_LOGS,
            ),
          }),
        ),
      }));
    } catch (error) {
      set((state) => ({
        workspaces: updateWorkspaceCollection(
          state.workspaces,
          workspaceId,
          (workspace) => ({
            ...workspace,
            status: "error",
            statusDetail: "Failed to disconnect",
            logs: trimList(
              [
                ...workspace.logs,
                createSystemLog(
                  `Disconnect failed: ${error instanceof Error ? error.message : String(error)}`,
                  "transport",
                  "error",
                ),
              ],
              MAX_LOGS,
            ),
          }),
        ),
      }));
    }
  },

  sendWorkspaceData: async (workspaceId) => {
    const workspace = get().workspaces.find((entry) => entry.id === workspaceId);

    if (!workspace || workspace.inputDraft.trim().length === 0) {
      return;
    }

    try {
      const result = await helixscopeTauri.sendWorkspaceData({
        workspaceId,
        data: workspace.inputDraft,
      });

      set((state) => ({
        runtimeMode: updateRuntimeMode(state.runtimeMode, result.mode),
        notices: appendNotice(state.notices, result.warning),
        workspaces: updateWorkspaceCollection(
          state.workspaces,
          workspaceId,
          (currentWorkspace) => ({
            ...currentWorkspace,
            inputDraft: "",
            logs: trimList(
              [
                ...currentWorkspace.logs,
                createSystemLog("Transmission queued.", "transport"),
              ],
              MAX_LOGS,
            ),
          }),
        ),
      }));
    } catch (error) {
      set((state) => ({
        workspaces: updateWorkspaceCollection(
          state.workspaces,
          workspaceId,
          (currentWorkspace) => ({
            ...currentWorkspace,
            logs: trimList(
              [
                ...currentWorkspace.logs,
                createSystemLog(
                  `Send failed: ${error instanceof Error ? error.message : String(error)}`,
                  "transport",
                  "error",
                ),
              ],
              MAX_LOGS,
            ),
          }),
        ),
      }));
    }
  },

  pushWorkspaceScript: async (workspaceId) => {
    const workspace = get().workspaces.find((entry) => entry.id === workspaceId);

    if (!workspace) {
      return;
    }

    try {
      const result = await helixscopeTauri.updateWorkspaceScript({
        workspaceId,
        script: workspace.scriptSource,
      });

      set((state) => ({
        runtimeMode: updateRuntimeMode(state.runtimeMode, result.mode),
        notices: appendNotice(state.notices, result.warning),
        workspaces: updateWorkspaceCollection(
          state.workspaces,
          workspaceId,
          (currentWorkspace) => ({
            ...currentWorkspace,
            logs: trimList(
              [
                ...currentWorkspace.logs,
                createSystemLog("Script pushed to host.", "script"),
              ],
              MAX_LOGS,
            ),
          }),
        ),
      }));
    } catch (error) {
      set((state) => ({
        workspaces: updateWorkspaceCollection(
          state.workspaces,
          workspaceId,
          (currentWorkspace) => ({
            ...currentWorkspace,
            logs: trimList(
              [
                ...currentWorkspace.logs,
                createSystemLog(
                  `Script update failed: ${error instanceof Error ? error.message : String(error)}`,
                  "script",
                  "error",
                ),
              ],
              MAX_LOGS,
            ),
          }),
        ),
      }));
    }
  },

  persistLayout: (workspaceId, layout) => {
    set((state) => ({
      workspaces: updateWorkspaceCollection(
        state.workspaces,
        workspaceId,
        (workspace) => ({
          ...workspace,
          layout,
          panelPreferences: syncPanelPreferencesWithLayout(
            layout,
            workspace.panelPreferences,
          ),
        }),
      ),
    }));
  },

  addPanel: (workspaceId, kind, targetTabsetId) => {
    set((state) => ({
      workspaces: updateWorkspaceCollection(
        state.workspaces,
        workspaceId,
        (workspace) => {
          const panelId = createPanelId(kind);
          const layout = addPanelToLayout(
            workspace.layout,
            kind,
            panelId,
            targetTabsetId,
          );

          return {
            ...workspace,
            layout,
            panelPreferences: {
              ...syncPanelPreferencesWithLayout(
                layout,
                workspace.panelPreferences,
              ),
              [panelId]: createPanelPreferences(kind),
            },
          };
        },
      ),
    }));
  },

  setTextViewerDecoder: (workspaceId, panelId, decoder) => {
    set((state) => ({
      workspaces: updateWorkspaceCollection(
        state.workspaces,
        workspaceId,
        (workspace) => ({
          ...workspace,
          panelPreferences: {
            ...workspace.panelPreferences,
            [panelId]: {
              kind: "text-viewer",
              decoder,
            },
          },
        }),
      ),
    }));
  },

  setPlotMetric: (workspaceId, panelId, metricKey) => {
    set((state) => ({
      workspaces: updateWorkspaceCollection(
        state.workspaces,
        workspaceId,
        (workspace) => ({
          ...workspace,
          panelPreferences: {
            ...workspace.panelPreferences,
            [panelId]: {
              kind: "plot-viewer",
              metricKey,
            },
          },
        }),
      ),
    }));
  },

  applyWorkspaceEvent: (event) => {
    set((state) => {
      let workspaces = state.workspaces;
      let targetWorkspace = workspaces.find(
        (workspace) => workspace.id === event.workspaceId,
      );

      if (!targetWorkspace) {
        const createdWorkspace = createWorkspaceState(
          workspaceName(workspaces.length + 1),
          state.serialPorts,
        );
        createdWorkspace.id = event.workspaceId;
        workspaces = [...workspaces, createdWorkspace];
        targetWorkspace = createdWorkspace;
      }

      if (event.kind === "transport-state") {
        return {
          workspaces: updateWorkspaceCollection(
            workspaces,
            event.workspaceId,
            (workspace) => ({
              ...workspace,
              status: event.state,
              statusDetail: event.detail ?? workspace.statusDetail,
              lastActivityAt: event.timestamp ?? Date.now(),
              logs: trimList(
                [
                  ...workspace.logs,
                  createSystemLog(
                    event.detail ?? `Transport state: ${event.state}`,
                    "transport",
                    event.state === "error" ? "error" : "info",
                  ),
                ],
                MAX_LOGS,
              ),
            }),
          ),
          activeWorkspaceId:
            state.activeWorkspaceId ?? targetWorkspace.id,
        };
      }

      if (event.kind === "record") {
        return {
          workspaces: updateWorkspaceCollection(
            workspaces,
            event.workspaceId,
            (workspace) => ({
              ...workspace,
              records: trimList(
                [...workspace.records, ensureRecordMetrics(event.record)],
                MAX_RECORDS,
              ),
              lastActivityAt: event.record.timestamp,
            }),
          ),
          activeWorkspaceId:
            state.activeWorkspaceId ?? targetWorkspace.id,
        };
      }

      return {
        workspaces: updateWorkspaceCollection(
          workspaces,
          event.workspaceId,
          (workspace) => ({
            ...workspace,
            logs: trimList([...workspace.logs, event.entry], MAX_LOGS),
            lastActivityAt: event.entry.timestamp,
          }),
        ),
        activeWorkspaceId:
          state.activeWorkspaceId ?? targetWorkspace.id,
      };
    });
  },
}));
