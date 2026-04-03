import { invoke } from "@tauri-apps/api/core";
import { listen, type UnlistenFn } from "@tauri-apps/api/event";

import {
  normalizeRecord,
  normalizeSerialPorts,
  normalizeWorkspaceEvent,
  type ScriptLogEvent,
  type SerialPortInfo,
  type WorkspaceConnectionSettings,
  type WorkspaceEvent,
  type WorkspaceRecord,
} from "@/lib/helixscope";

interface ConnectWorkspaceInput {
  workspaceId: string;
  settings: WorkspaceConnectionSettings;
  scriptSource: string;
}

interface SendWorkspaceDataInput {
  workspaceId: string;
  data: string;
}

interface UpdateWorkspaceScriptInput {
  workspaceId: string;
  scriptSource: string;
}

const workspaceSubscribers = new Set<(event: WorkspaceEvent) => void>();
const mockSessions = new Map<
  string,
  { intervalId: number; timeoutId: number | undefined }
>();

const mockPorts: SerialPortInfo[] = [
  {
    path: "mock://loopback-a",
    label: "mock://loopback-a • Mock Loopback",
    manufacturer: "HelixScope",
    product: "Loopback A",
  },
  {
    path: "mock://loopback-b",
    label: "mock://loopback-b • Mock Loopback",
    manufacturer: "HelixScope",
    product: "Loopback B",
  },
];

let tauriUnlistenPromise: Promise<UnlistenFn | null> | null = null;

function isTauriRuntime() {
  if (typeof window === "undefined") {
    return false;
  }

  return "__TAURI_INTERNALS__" in window || "__TAURI__" in window;
}

function emitWorkspaceEvent(event: WorkspaceEvent) {
  workspaceSubscribers.forEach((subscriber) => subscriber(event));
}

function createMockRecord(workspaceId: string, tick: number): WorkspaceRecord {
  const sample = 42 + Math.sin(tick / 4.5) * 22 + (tick % 5) * 1.5;
  const bytes = Array.from({ length: 8 }, (_, index) =>
    Math.max(0, Math.min(255, Math.round(sample + index * 3))),
  );
  const payload = `frame ${tick.toString().padStart(4, "0")} • sample ${sample.toFixed(2)}`;

  return normalizeRecord(workspaceId, {
    timestamp: new Date().toISOString(),
    direction: tick % 6 === 0 ? "outgoing" : "incoming",
    rawBytes: bytes,
    textPreview: payload,
    annotations: tick % 7 === 0 ? ["script: marker"] : [],
    metrics: {
      sample,
      byteLength: bytes.length,
      amplitude: Number((sample / 2).toFixed(2)),
    },
  });
}

function emitMockScriptLog(event: Omit<ScriptLogEvent, "type">) {
  emitWorkspaceEvent({
    type: "script-log",
    ...event,
  });
}

function stopMockWorkspace(workspaceId: string) {
  const session = mockSessions.get(workspaceId);

  if (!session) {
    return;
  }

  window.clearInterval(session.intervalId);

  if (session.timeoutId !== undefined) {
    window.clearTimeout(session.timeoutId);
  }

  mockSessions.delete(workspaceId);
}

function startMockWorkspace(
  workspaceId: string,
  settings: WorkspaceConnectionSettings,
  scriptSource: string,
) {
  stopMockWorkspace(workspaceId);

  emitWorkspaceEvent({
    type: "transport-state",
    workspaceId,
    state: "connecting",
    message: `Opening ${settings.portPath || "mock loopback"} at ${settings.baudRate} baud`,
  });

  const timeoutId = window.setTimeout(() => {
    emitWorkspaceEvent({
      type: "transport-state",
      workspaceId,
      state: "connected",
      message: `Mock transport active on ${settings.portPath || "mock://loopback-a"}`,
    });

    emitMockScriptLog({
      workspaceId,
      level: "info",
      message: scriptSource.trim()
        ? "Mock script host accepted the current pipeline source."
        : "Mock script host is running with an empty pipeline.",
      timestamp: new Date().toISOString(),
    });
  }, 220);

  let tick = 0;
  const intervalId = window.setInterval(() => {
    tick += 1;
    emitWorkspaceEvent({
      type: "record",
      workspaceId,
      record: createMockRecord(workspaceId, tick),
    });

    if (tick % 12 === 0) {
      emitMockScriptLog({
        workspaceId,
        level: "debug",
        message: `Mock pipeline emitted ${tick} synthetic frames.`,
        timestamp: new Date().toISOString(),
      });
    }
  }, 700);

  mockSessions.set(workspaceId, { intervalId, timeoutId });
}

async function ensureTauriWorkspaceListener() {
  if (!isTauriRuntime() || tauriUnlistenPromise) {
    return;
  }

  tauriUnlistenPromise = listen<unknown>(
    "helixscope://workspace-event",
    ({ payload }) => {
      const event = normalizeWorkspaceEvent(payload);

      if (event) {
        emitWorkspaceEvent(event);
      }
    },
  )
    .then((unlisten) => unlisten)
    .catch((error) => {
      console.warn("[helixscope] failed to attach workspace listener", error);
      return null;
    });
}

async function invokeWithVariants<T>(
  commandName: string,
  variants: Array<Record<string, unknown> | undefined>,
) {
  if (!isTauriRuntime()) {
    throw new Error(`Tauri runtime unavailable for ${commandName}`);
  }

  let lastError: unknown;

  for (const variant of variants) {
    try {
      return await invoke<T>(commandName, variant);
    } catch (error) {
      lastError = error;
    }
  }

  throw lastError;
}

export const helixscopeBridge = {
  async bootstrapAppState() {
    try {
      return await invokeWithVariants<unknown>("bootstrap_app_state", [
        undefined,
        {},
      ]);
    } catch (error) {
      console.warn("[helixscope] bootstrap_app_state unavailable", error);
      return { mock: true };
    }
  },

  async listSerialPorts() {
    try {
      const result = await invokeWithVariants<unknown>("list_serial_ports", [
        undefined,
        {},
      ]);
      const ports = normalizeSerialPorts(result);
      return ports.length > 0 ? ports : mockPorts;
    } catch (error) {
      console.warn("[helixscope] list_serial_ports unavailable", error);
      return mockPorts;
    }
  },

  async connectWorkspace({ workspaceId, settings, scriptSource }: ConnectWorkspaceInput) {
    try {
      await ensureTauriWorkspaceListener();
      await invokeWithVariants("connect_workspace", [
        { workspaceId, settings, scriptSource },
        { workspaceId, transport: settings, script: scriptSource },
        { workspaceId, config: settings, scriptSource },
      ]);
    } catch (error) {
      console.warn("[helixscope] connect_workspace falling back to mock mode", error);
      startMockWorkspace(workspaceId, settings, scriptSource);
    }
  },

  async disconnectWorkspace(workspaceId: string) {
    try {
      await invokeWithVariants("disconnect_workspace", [{ workspaceId }]);
    } catch (error) {
      console.warn(
        "[helixscope] disconnect_workspace unavailable, clearing mock transport",
        error,
      );
    } finally {
      stopMockWorkspace(workspaceId);
      emitWorkspaceEvent({
        type: "transport-state",
        workspaceId,
        state: "disconnected",
        message: "Workspace disconnected.",
      });
    }
  },

  async sendWorkspaceData({ workspaceId, data }: SendWorkspaceDataInput) {
    try {
      await invokeWithVariants("send_workspace_data", [
        { workspaceId, payload: data },
        { workspaceId, data },
        { workspaceId, bytes: data },
      ]);
    } catch (error) {
      console.warn("[helixscope] send_workspace_data unavailable", error);
      emitWorkspaceEvent({
        type: "record",
        workspaceId,
        record: normalizeRecord(workspaceId, {
          timestamp: new Date().toISOString(),
          direction: "outgoing",
          rawBytes: data,
          textPreview: data.trim() || "<empty frame>",
          metrics: {
            byteLength: data.length,
          },
        }),
      });
    }
  },

  async updateWorkspaceScript({
    workspaceId,
    scriptSource,
  }: UpdateWorkspaceScriptInput) {
    try {
      await invokeWithVariants("update_workspace_script", [
        { workspaceId, scriptSource },
        { workspaceId, script: scriptSource },
      ]);
    } catch (error) {
      console.warn("[helixscope] update_workspace_script unavailable", error);
      emitMockScriptLog({
        workspaceId,
        level: "info",
        message: `Mock runtime accepted ${scriptSource.split("\n").length} script lines.`,
        timestamp: new Date().toISOString(),
      });
    }
  },

  subscribe(handler: (event: WorkspaceEvent) => void) {
    workspaceSubscribers.add(handler);
    void ensureTauriWorkspaceListener();

    return () => {
      workspaceSubscribers.delete(handler);
    };
  },
};
