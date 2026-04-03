import { invoke } from "@tauri-apps/api/core";
import { listen, type UnlistenFn } from "@tauri-apps/api/event";
import { createLogId } from "@/lib/workspace-layout";
import type {
  BootstrapAppState,
  CommandEnvelope,
  NormalizedRecord,
  SerialPortInfo,
  WorkspaceEvent,
  WorkspaceLogEntry,
  WorkspaceTransportStatus,
} from "@/types/helixscope";

type UnknownRecord = Record<string, unknown>;

interface ConnectWorkspaceInput {
  workspaceId: string;
  portPath?: string;
  baudRate: number;
}

interface SendWorkspaceDataInput {
  workspaceId: string;
  data: string;
}

interface UpdateWorkspaceScriptInput {
  workspaceId: string;
  script: string;
}

const WORKSPACE_EVENT_CHANNEL = "helixscope://workspace-event";
const textEncoder = new TextEncoder();
const fallbackListeners = new Set<(event: WorkspaceEvent) => void>();
const fallbackIntervals = new Map<string, number>();
const fallbackCounters = new Map<string, number>();

const FALLBACK_PORTS: SerialPortInfo[] = [
  {
    path: "loop://debug-alpha",
    label: "Loopback Alpha",
    manufacturer: "HelixScope Mock",
  },
  {
    path: "tcp://127.0.0.1:9001",
    label: "TCP Bridge 9001",
    manufacturer: "HelixScope Mock",
  },
  {
    path: "/dev/cu.mock-sensor",
    label: "Mock Sensor",
    manufacturer: "HelixScope Mock",
  },
];

function isObject(value: unknown): value is UnknownRecord {
  return typeof value === "object" && value !== null;
}

function stringValue(value: unknown) {
  return typeof value === "string" ? value : undefined;
}

function numberValue(value: unknown, fallback: number) {
  if (typeof value === "number" && Number.isFinite(value)) {
    return value;
  }

  if (typeof value === "string") {
    const parsed = Number(value);

    if (Number.isFinite(parsed)) {
      return parsed;
    }
  }

  return fallback;
}

function arrayValue(value: unknown) {
  return Array.isArray(value) ? value : [];
}

function isBackendUnavailable(error: unknown) {
  const message = error instanceof Error ? error.message : String(error);
  const normalized = message.toLowerCase();

  return (
    normalized.includes("unknown command") ||
    normalized.includes("command") && normalized.includes("not found") ||
    normalized.includes("unknown ipc message") ||
    normalized.includes("__tauri_internal") ||
    normalized.includes("__tauri") && normalized.includes("undefined") ||
    normalized.includes("ipc") && normalized.includes("not available") ||
    normalized.includes("cannot read properties") && normalized.includes("__tauri") ||
    normalized.includes("webview") && normalized.includes("not available")
  );
}

async function invokeWithFallback<T>(
  command: string,
  args: UnknownRecord | undefined,
  fallback: () => Promise<T> | T,
): Promise<CommandEnvelope<T>> {
  try {
    const data = await invoke<T>(command, args);

    return { data, mode: "tauri" };
  } catch (error) {
    if (!isBackendUnavailable(error)) {
      throw error;
    }

    return {
      data: await fallback(),
      mode: "fallback",
      warning: `Backend command \`${command}\` is unavailable. Frontend fallback is active.`,
    };
  }
}

function emitFallback(event: WorkspaceEvent) {
  fallbackListeners.forEach((listener) => {
    listener(event);
  });
}

function createMockRecord(
  workspaceId: string,
  counter: number,
  portPath?: string,
): NormalizedRecord {
  const signal = 58 + Math.sin(counter / 3) * 22 + Math.cos(counter / 6) * 8;
  const jitter = ((counter % 7) - 3) * 0.6;
  const frameRate = 12 + Math.sin(counter / 9) * 2;
  const text = [
    `ts=${counter.toString().padStart(4, "0")}`,
    `port=${portPath ?? "mock://frontend"}`,
    `signal=${(signal + jitter).toFixed(2)}`,
    `fps=${frameRate.toFixed(2)}`,
  ].join(" ");

  return {
    workspaceId,
    timestamp: Date.now(),
    direction: "rx",
    rawBytes: Array.from(textEncoder.encode(`${text}\n`)),
    annotations: counter % 6 === 0 ? ["frame-sync"] : [],
    textPreview: text,
    metrics: {
      signal: Number((signal + jitter).toFixed(2)),
      fps: Number(frameRate.toFixed(2)),
      drift: Number((Math.cos(counter / 4) * 5).toFixed(2)),
    },
  };
}

function startFallbackStream(workspaceId: string, portPath?: string) {
  stopFallbackStream(workspaceId, false);

  emitFallback({
    kind: "transport-state",
    workspaceId,
    state: "connecting",
    detail: `Opening ${portPath ?? "mock frontend stream"}`,
    timestamp: Date.now(),
  });

  window.setTimeout(() => {
    emitFallback({
      kind: "transport-state",
      workspaceId,
      state: "connected",
      detail: `Connected to ${portPath ?? "mock frontend stream"}`,
      timestamp: Date.now(),
    });
  }, 240);

  const intervalId = window.setInterval(() => {
    const counter = (fallbackCounters.get(workspaceId) ?? 0) + 1;
    fallbackCounters.set(workspaceId, counter);

    emitFallback({
      kind: "record",
      workspaceId,
      record: createMockRecord(workspaceId, counter, portPath),
    });

    if (counter % 10 === 0) {
      emitFallback({
        kind: "script-log",
        workspaceId,
        entry: {
          id: createLogId(),
          timestamp: Date.now(),
          level: "info",
          source: "script",
          message: `Fallback script host parsed ${counter} packets.`,
        },
      });
    }
  }, 900);

  fallbackIntervals.set(workspaceId, intervalId);
}

function stopFallbackStream(workspaceId: string, emitDisconnected = true) {
  const intervalId = fallbackIntervals.get(workspaceId);

  if (intervalId !== undefined) {
    window.clearInterval(intervalId);
    fallbackIntervals.delete(workspaceId);
  }

  if (emitDisconnected) {
    emitFallback({
      kind: "transport-state",
      workspaceId,
      state: "disconnected",
      detail: "Transport closed",
      timestamp: Date.now(),
    });
  }
}

function normalizeRecord(payload: unknown, workspaceId?: string) {
  if (!isObject(payload)) {
    return undefined;
  }

  const recordWorkspaceId =
    stringValue(payload.workspaceId) ?? workspaceId ?? "workspace-unknown";
  const rawBytes = arrayValue(payload.rawBytes)
    .map((value) => numberValue(value, 0))
    .filter((value) => Number.isFinite(value));
  const annotations = arrayValue(payload.annotations)
    .map((value) => stringValue(value))
    .filter((value): value is string => Boolean(value));
  const metricsInput = isObject(payload.metrics) ? payload.metrics : {};
  const metrics = Object.fromEntries(
    Object.entries(metricsInput)
      .map(([key, value]) => [key, numberValue(value, Number.NaN)] as const)
      .filter(([, value]) => Number.isFinite(value)),
  );

  return {
    workspaceId: recordWorkspaceId,
    timestamp: numberValue(payload.timestamp, Date.now()),
    direction:
      stringValue(payload.direction) === "tx"
        ? "tx"
        : stringValue(payload.direction) === "note"
          ? "note"
          : "rx",
    rawBytes,
    annotations,
    textPreview: stringValue(payload.textPreview),
    metrics,
  } satisfies NormalizedRecord;
}

function normalizeLogEntry(payload: unknown) {
  if (!isObject(payload)) {
    return undefined;
  }

  const level = stringValue(payload.level);

  return {
    id: stringValue(payload.id) ?? createLogId(),
    timestamp: numberValue(payload.timestamp, Date.now()),
    level:
      level === "warn" || level === "error" || level === "info"
        ? level
        : "info",
    source:
      stringValue(payload.source) === "transport"
        ? "transport"
        : stringValue(payload.source) === "system"
          ? "system"
          : "script",
    message: stringValue(payload.message) ?? "Script event received",
  } satisfies WorkspaceLogEntry;
}

function normalizeWorkspaceEvent(payload: unknown): WorkspaceEvent | undefined {
  if (!isObject(payload)) {
    return undefined;
  }

  const workspaceId = stringValue(payload.workspaceId);
  const kind = stringValue(payload.kind) ?? stringValue(payload.type) ?? stringValue(payload.event);

  if (kind === "record") {
    const record = normalizeRecord(
      isObject(payload.record) ? payload.record : payload,
      workspaceId,
    );

    if (!record) {
      return undefined;
    }

    return {
      kind: "record",
      workspaceId: record.workspaceId,
      record,
    };
  }

  if (kind === "transport-state" || kind === "state") {
    const state = stringValue(payload.state) as WorkspaceTransportStatus | undefined;

    if (!workspaceId || !state) {
      return undefined;
    }

    return {
      kind: "transport-state",
      workspaceId,
      state,
      detail: stringValue(payload.detail) ?? stringValue(payload.message),
      timestamp: numberValue(payload.timestamp, Date.now()),
    };
  }

  if (kind === "script-log" || kind === "log") {
    const entry = normalizeLogEntry(isObject(payload.entry) ? payload.entry : payload);

    if (!workspaceId || !entry) {
      return undefined;
    }

    return {
      kind: "script-log",
      workspaceId,
      entry,
    };
  }

  if (workspaceId && arrayValue(payload.rawBytes).length > 0) {
    const record = normalizeRecord(payload, workspaceId);

    if (!record) {
      return undefined;
    }

    return {
      kind: "record",
      workspaceId,
      record,
    };
  }

  return undefined;
}

export async function bootstrapAppState() {
  return invokeWithFallback<BootstrapAppState>(
    "bootstrap_app_state",
    undefined,
    async () => ({
      notes: [
        "Running in frontend fallback mode until the workspace backend commands exist.",
      ],
      serialPorts: FALLBACK_PORTS,
    }),
  );
}

export async function listSerialPorts() {
  return invokeWithFallback<SerialPortInfo[]>(
    "list_serial_ports",
    undefined,
    async () => FALLBACK_PORTS,
  );
}

export async function connectWorkspace(input: ConnectWorkspaceInput) {
  return invokeWithFallback<Record<string, never>>(
    "connect_workspace",
    {
      workspaceId: input.workspaceId,
      portPath: input.portPath,
      baudRate: input.baudRate,
    },
    async () => {
      startFallbackStream(input.workspaceId, input.portPath);
      return {};
    },
  );
}

export async function disconnectWorkspace(workspaceId: string) {
  return invokeWithFallback<Record<string, never>>(
    "disconnect_workspace",
    { workspaceId },
    async () => {
      stopFallbackStream(workspaceId);
      return {};
    },
  );
}

export async function sendWorkspaceData(input: SendWorkspaceDataInput) {
  return invokeWithFallback<Record<string, never>>(
    "send_workspace_data",
    {
      workspaceId: input.workspaceId,
      data: input.data,
    },
    async () => {
      emitFallback({
        kind: "record",
        workspaceId: input.workspaceId,
        record: {
          workspaceId: input.workspaceId,
          timestamp: Date.now(),
          direction: "tx",
          rawBytes: Array.from(textEncoder.encode(input.data)),
          annotations: ["tx"],
          textPreview: input.data,
          metrics: {
            byteLength: input.data.length,
          },
        },
      });

      return {};
    },
  );
}

export async function updateWorkspaceScript(input: UpdateWorkspaceScriptInput) {
  return invokeWithFallback<Record<string, never>>(
    "update_workspace_script",
    {
      workspaceId: input.workspaceId,
      script: input.script,
    },
    async () => {
      emitFallback({
        kind: "script-log",
        workspaceId: input.workspaceId,
        entry: {
          id: createLogId(),
          timestamp: Date.now(),
          level: input.script.includes("throw") ? "warn" : "info",
          source: "script",
          message: input.script.includes("throw")
            ? "Fallback host accepted the script, but it may throw at runtime."
            : "Fallback script updated for this workspace.",
        },
      });

      return {};
    },
  );
}

export async function subscribeWorkspaceEvents(
  handler: (event: WorkspaceEvent) => void,
) {
  fallbackListeners.add(handler);

  let unlisten: UnlistenFn | undefined;

  try {
    unlisten = await listen<unknown>(WORKSPACE_EVENT_CHANNEL, (event) => {
      const normalized = normalizeWorkspaceEvent(event.payload);

      if (normalized) {
        handler(normalized);
      }
    });
  } catch (error) {
    if (!isBackendUnavailable(error)) {
      console.warn("Failed to subscribe to workspace events.", error);
    }
  }

  return () => {
    fallbackListeners.delete(handler);
    unlisten?.();
  };
}
