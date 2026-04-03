export type WorkspaceTransportState =
  | "disconnected"
  | "connecting"
  | "connected"
  | "error";

export type RecordDirection = "incoming" | "outgoing";
export type RecordTextDecoder = "utf-8" | "ascii" | "hex-string";
export type ScriptLogLevel = "debug" | "info" | "warn" | "error";

export interface SerialPortInfo {
  path: string;
  label: string;
  manufacturer?: string;
  product?: string;
}

export interface WorkspaceConnectionSettings {
  portPath: string;
  baudRate: number;
  dataBits: 7 | 8;
  stopBits: 1 | 2;
  parity: "none" | "even" | "odd";
  sendLineEnding: "none" | "lf" | "crlf";
}

export interface WorkspaceRecord {
  workspaceId: string;
  timestamp: string;
  direction: RecordDirection;
  rawBytes: number[];
  annotations: string[];
  textPreview?: string;
  metrics: Record<string, number>;
}

export interface ScriptLogEntry {
  workspaceId: string;
  timestamp: string;
  level: ScriptLogLevel;
  message: string;
}

export interface TransportStateEvent {
  type: "transport-state";
  workspaceId: string;
  state: WorkspaceTransportState;
  message?: string;
}

export interface RecordEvent {
  type: "record";
  workspaceId: string;
  record: WorkspaceRecord;
}

export interface ScriptLogEvent {
  type: "script-log";
  workspaceId: string;
  level: ScriptLogLevel;
  message: string;
  timestamp: string;
}

export type WorkspaceEvent = TransportStateEvent | RecordEvent | ScriptLogEvent;

export const RECORD_DECODER_OPTIONS: {
  value: RecordTextDecoder;
  label: string;
}[] = [
  { value: "utf-8", label: "UTF-8" },
  { value: "ascii", label: "ASCII" },
  { value: "hex-string", label: "Hex String" },
];

const outputTimeFormatter = new Intl.DateTimeFormat("en-US", {
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
  hour12: false,
});

const utf8Decoder = new TextDecoder("utf-8");
const utf8Encoder = new TextEncoder();

const clampByte = (value: number) => Math.max(0, Math.min(255, value | 0));

const isRecordDirection = (value: unknown): value is RecordDirection =>
  value === "incoming" || value === "outgoing";

const isTransportState = (value: unknown): value is WorkspaceTransportState =>
  value === "disconnected" ||
  value === "connecting" ||
  value === "connected" ||
  value === "error";

const isScriptLogLevel = (value: unknown): value is ScriptLogLevel =>
  value === "debug" ||
  value === "info" ||
  value === "warn" ||
  value === "error";

const looksLikeHexString = (value: string) =>
  /^[\da-f\s]+$/i.test(value) && value.replace(/\s+/g, "").length >= 2;

export function formatTimestamp(timestamp: string) {
  const date = new Date(timestamp);
  if (Number.isNaN(date.getTime())) {
    return timestamp;
  }

  return `${outputTimeFormatter.format(date)}.${date
    .getMilliseconds()
    .toString()
    .padStart(3, "0")}`;
}

export function normalizeRawBytes(rawBytes: unknown): number[] {
  if (rawBytes instanceof Uint8Array) {
    return Array.from(rawBytes, clampByte);
  }

  if (Array.isArray(rawBytes)) {
    return rawBytes
      .filter((value): value is number => typeof value === "number")
      .map(clampByte);
  }

  if (
    rawBytes &&
    typeof rawBytes === "object" &&
    "data" in rawBytes &&
    Array.isArray((rawBytes as { data: unknown[] }).data)
  ) {
    return (rawBytes as { data: unknown[] }).data
      .filter((value): value is number => typeof value === "number")
      .map(clampByte);
  }

  if (typeof rawBytes === "string") {
    if (looksLikeHexString(rawBytes)) {
      const normalized = rawBytes.replace(/\s+/g, "");
      const pairs = normalized.match(/.{1,2}/g) ?? [];
      return pairs
        .map((pair) => Number.parseInt(pair, 16))
        .filter((value) => Number.isFinite(value))
        .map(clampByte);
    }

    return Array.from(utf8Encoder.encode(rawBytes));
  }

  return [];
}

function normalizeAnnotations(rawAnnotations: unknown): string[] {
  if (Array.isArray(rawAnnotations)) {
    return rawAnnotations.map((item) => String(item));
  }

  if (rawAnnotations && typeof rawAnnotations === "object") {
    return Object.entries(rawAnnotations as Record<string, unknown>).map(
      ([key, value]) => `${key}: ${String(value)}`,
    );
  }

  if (typeof rawAnnotations === "string") {
    return [rawAnnotations];
  }

  return [];
}

function normalizeMetrics(rawMetrics: unknown, rawBytes: number[]) {
  const metrics = Object.entries(
    rawMetrics && typeof rawMetrics === "object"
      ? (rawMetrics as Record<string, unknown>)
      : {},
  ).reduce<Record<string, number>>((accumulator, [key, value]) => {
    if (typeof value === "number" && Number.isFinite(value)) {
      accumulator[key] = value;
    }

    return accumulator;
  }, {});

  if (!("byteLength" in metrics)) {
    metrics.byteLength = rawBytes.length;
  }

  return metrics;
}

export function normalizeRecord(
  workspaceId: string,
  rawRecord: unknown,
): WorkspaceRecord {
  const record =
    rawRecord && typeof rawRecord === "object"
      ? (rawRecord as Record<string, unknown>)
      : {};
  const rawBytes = normalizeRawBytes(record.rawBytes);
  const direction = isRecordDirection(record.direction)
    ? record.direction
    : "incoming";
  const timestamp =
    typeof record.timestamp === "string"
      ? record.timestamp
      : new Date().toISOString();
  const textPreview =
    typeof record.textPreview === "string" ? record.textPreview : undefined;

  return {
    workspaceId,
    timestamp,
    direction,
    rawBytes,
    annotations: normalizeAnnotations(record.annotations),
    textPreview,
    metrics: normalizeMetrics(record.metrics, rawBytes),
  };
}

export function normalizeWorkspaceEvent(payload: unknown): WorkspaceEvent | null {
  const event =
    payload && typeof payload === "object"
      ? (payload as Record<string, unknown>)
      : null;

  if (!event || typeof event.workspaceId !== "string") {
    return null;
  }

  switch (event.type) {
    case "transport-state":
      return {
        type: "transport-state",
        workspaceId: event.workspaceId,
        state: isTransportState(event.state) ? event.state : "disconnected",
        message: typeof event.message === "string" ? event.message : undefined,
      };
    case "record":
      return {
        type: "record",
        workspaceId: event.workspaceId,
        record: normalizeRecord(event.workspaceId, event.record),
      };
    case "script-log":
      return {
        type: "script-log",
        workspaceId: event.workspaceId,
        level: isScriptLogLevel(event.level) ? event.level : "info",
        message:
          typeof event.message === "string"
            ? event.message
            : "Script emitted a log entry.",
        timestamp:
          typeof event.timestamp === "string"
            ? event.timestamp
            : new Date().toISOString(),
      };
    default:
      return null;
  }
}

export function normalizeSerialPorts(rawPorts: unknown): SerialPortInfo[] {
  const list = Array.isArray(rawPorts)
    ? rawPorts
    : rawPorts &&
        typeof rawPorts === "object" &&
        Array.isArray((rawPorts as { ports?: unknown[] }).ports)
      ? (rawPorts as { ports: unknown[] }).ports
      : [];

  return list.reduce<SerialPortInfo[]>((ports, entry) => {
      const port =
        entry && typeof entry === "object"
          ? (entry as Record<string, unknown>)
          : {};
      const path =
        typeof port.path === "string"
          ? port.path
          : typeof port.name === "string"
            ? port.name
            : null;

      if (!path) {
        return ports;
      }

      const manufacturer =
        typeof port.manufacturer === "string" ? port.manufacturer : undefined;
      const product =
        typeof port.product === "string"
          ? port.product
          : typeof port.productName === "string"
            ? port.productName
            : undefined;

      ports.push({
        path,
        label:
          typeof port.label === "string"
            ? port.label
            : [path, manufacturer ?? product].filter(Boolean).join(" • "),
        manufacturer,
        product,
      });

      return ports;
    }, []);
}

export function applyLineEnding(
  payload: string,
  lineEnding: WorkspaceConnectionSettings["sendLineEnding"],
) {
  switch (lineEnding) {
    case "lf":
      return `${payload}\n`;
    case "crlf":
      return `${payload}\r\n`;
    default:
      return payload;
  }
}

export function bytesToHexString(rawBytes: number[]) {
  return rawBytes.map((value) => value.toString(16).padStart(2, "0")).join(" ");
}

export function bytesToAscii(rawBytes: number[]) {
  return rawBytes
    .map((value) => {
      if (value === 9) return "\t";
      if (value === 10) return "\n";
      if (value === 13) return "\r";
      if (value >= 32 && value <= 126) {
        return String.fromCharCode(value);
      }

      return ".";
    })
    .join("");
}

export function decodeRecordBytes(
  rawBytes: number[],
  decoder: RecordTextDecoder,
  fallbackPreview?: string,
) {
  if (decoder === "hex-string") {
    return bytesToHexString(rawBytes);
  }

  if (decoder === "ascii") {
    return bytesToAscii(rawBytes);
  }

  if (fallbackPreview) {
    return fallbackPreview;
  }

  try {
    return utf8Decoder.decode(new Uint8Array(rawBytes));
  } catch {
    return bytesToAscii(rawBytes);
  }
}

export function derivePlotValue(record: WorkspaceRecord) {
  const numericMetric = Object.values(record.metrics).find(
    (value) => typeof value === "number" && Number.isFinite(value),
  );

  if (typeof numericMetric === "number") {
    return numericMetric;
  }

  if (record.rawBytes.length === 0) {
    return 0;
  }

  const total = record.rawBytes.reduce((sum, value) => sum + value, 0);
  return Number((total / record.rawBytes.length).toFixed(2));
}

export function getTransportTone(state: WorkspaceTransportState) {
  switch (state) {
    case "connected":
      return "bg-emerald-500";
    case "connecting":
      return "bg-amber-500";
    case "error":
      return "bg-rose-500";
    default:
      return "bg-slate-400";
  }
}

export function getTransportLabel(state: WorkspaceTransportState) {
  switch (state) {
    case "connected":
      return "Connected";
    case "connecting":
      return "Connecting";
    case "error":
      return "Error";
    default:
      return "Disconnected";
  }
}
