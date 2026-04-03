import type {
  AppBootstrap,
  BackendMode,
  ConnectWorkspaceRequest,
  RecordDirection,
  ScriptValidationResult,
  SendWorkspaceDataRequest,
  SerialPortDescriptor,
  UpdateWorkspaceScriptRequest,
  WorkspaceEventPayload,
  WorkspaceRecord
} from "@/types/workbench";
import { createId } from "@/lib/id";

const WORKSPACE_EVENT_CHANNEL = "helixscope://workspace-event";
const mockListeners = new Set<(payload: WorkspaceEventPayload) => void>();
const mockSessions = new Map<string, number>();
const encoder = new TextEncoder();

let backendMode: BackendMode = "unknown";

const SAMPLE_SCRIPT = `function transform(packet) {
  return {
    textPreview: Helix.utf8(packet.rawBytes),
    annotationText: [
      \`direction=\${packet.direction}\`,
      \`bytes=\${packet.rawBytes.length}\`
    ],
    sampleValues: packet.rawBytes.slice(0, 32)
  };
}`;

function setBackendMode(mode: BackendMode) {
  if (backendMode === "unknown" || mode === "tauri") {
    backendMode = mode;
  }
}

async function invokeTauri<T>(command: string, args?: Record<string, unknown>): Promise<T> {
  const { invoke } = await import("@tauri-apps/api/core");
  const result = await invoke<T>(command, args);
  setBackendMode("tauri");
  return result;
}

function emitMock(payload: WorkspaceEventPayload) {
  mockListeners.forEach((listener) => listener(payload));
}

function createRecord(
  direction: RecordDirection,
  rawBytes: number[]
): WorkspaceRecord {
  const textPreview = new TextDecoder().decode(Uint8Array.from(rawBytes));

  return {
    id: createId("record"),
    timestamp: Date.now(),
    direction,
    rawBytes,
    textPreview,
    annotations: [
      {
        label: "mode",
        value: "mock"
      }
    ],
    samples: rawBytes.slice(0, 24).map((value, index) => ({
      x: index,
      y: value
    })),
    metrics: {
      byteLength: rawBytes.length
    }
  };
}

function startMockSession(request: ConnectWorkspaceRequest) {
  stopMockSession(request.workspaceId);

  emitMock({
    type: "transport-state",
    workspaceId: request.workspaceId,
    state: "connecting"
  });

  window.setTimeout(() => {
    emitMock({
      type: "transport-state",
      workspaceId: request.workspaceId,
      state: "connected"
    });
  }, 120);

  const timer = window.setInterval(() => {
    const stamp = new Date().toISOString().slice(11, 23);
    const payload = encoder.encode(
      `mock:${request.serial.portName || "virtual"} ${stamp} ${(Math.random() * 255).toFixed(0)}`
    );

    emitMock({
      type: "record",
      workspaceId: request.workspaceId,
      record: createRecord("rx", Array.from(payload))
    });
  }, 750);

  mockSessions.set(request.workspaceId, timer);
}

function stopMockSession(workspaceId: string) {
  const timer = mockSessions.get(workspaceId);
  if (timer !== undefined) {
    window.clearInterval(timer);
    mockSessions.delete(workspaceId);
  }
}

export function getBackendMode(): BackendMode {
  return backendMode;
}

export async function bootstrapAppState(): Promise<AppBootstrap> {
  try {
    return await invokeTauri<AppBootstrap>("bootstrap_app_state");
  } catch {
    setBackendMode("mock");
    return {
      transports: [
        {
          id: "serial",
          label: "Serial",
          description: "UART / CDC serial transport"
        }
      ],
      sampleScript: SAMPLE_SCRIPT
    };
  }
}

export async function listSerialPorts(): Promise<SerialPortDescriptor[]> {
  try {
    return await invokeTauri<SerialPortDescriptor[]>("list_serial_ports");
  } catch {
    setBackendMode("mock");
    return [
      {
        portName: "mock://loopback-a",
        portType: "mock",
        manufacturer: "HelixScope",
        product: "Loopback A"
      },
      {
        portName: "mock://loopback-b",
        portType: "mock",
        manufacturer: "HelixScope",
        product: "Loopback B"
      }
    ];
  }
}

export async function connectWorkspace(request: ConnectWorkspaceRequest): Promise<void> {
  try {
    await invokeTauri("connect_workspace", { request });
  } catch {
    setBackendMode("mock");
    startMockSession(request);
  }
}

export async function disconnectWorkspace(workspaceId: string): Promise<void> {
  try {
    await invokeTauri("disconnect_workspace", { workspaceId });
  } catch {
    setBackendMode("mock");
    stopMockSession(workspaceId);
    emitMock({
      type: "transport-state",
      workspaceId,
      state: "disconnected"
    });
  }
}

export async function sendWorkspaceData(
  request: SendWorkspaceDataRequest
): Promise<void> {
  try {
    await invokeTauri("send_workspace_data", { request });
  } catch {
    setBackendMode("mock");
    emitMock({
      type: "record",
      workspaceId: request.workspaceId,
      record: createRecord("tx", request.payload)
    });
  }
}

export async function updateWorkspaceScript(
  request: UpdateWorkspaceScriptRequest
): Promise<ScriptValidationResult> {
  try {
    return await invokeTauri<ScriptValidationResult>("update_workspace_script", {
      request
    });
  } catch {
    setBackendMode("mock");

    if (request.scriptSource && !request.scriptSource.includes("transform(")) {
      return {
        ok: false,
        message: "Mock validation expects a global transform(packet) function."
      };
    }

    emitMock({
      type: "script-log",
      workspaceId: request.workspaceId,
      level: "info",
      message: "Script updated in mock mode.",
      timestamp: Date.now()
    });

    return {
      ok: true,
      message: "Script updated"
    };
  }
}

export async function subscribeWorkspaceEvents(
  listener: (payload: WorkspaceEventPayload) => void
): Promise<() => void> {
  mockListeners.add(listener);

  let unlisten: (() => void) | undefined;

  try {
    const { listen } = await import("@tauri-apps/api/event");
    unlisten = await listen<WorkspaceEventPayload>(WORKSPACE_EVENT_CHANNEL, (event) => {
      setBackendMode("tauri");
      listener(event.payload);
    });
  } catch {
    setBackendMode("mock");
  }

  return () => {
    mockListeners.delete(listener);
    unlisten?.();
  };
}
