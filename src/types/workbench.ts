import type { IJsonModel, Model } from "flexlayout-react";

export type TransportKind = "serial";
export type TransportState = "connecting" | "connected" | "disconnected" | "error";
export type RecordDirection = "rx" | "tx";
export type ScriptLogLevel = "info" | "warn" | "error";
export type DecoderMode = "utf-8" | "ascii" | "hex-string";
export type PanelKind =
  | "session-inspector"
  | "text-viewer"
  | "hex-viewer"
  | "plot-viewer"
  | "script-editor";
export type BackendMode = "unknown" | "tauri" | "mock";

export interface PlotSample {
  x: number;
  y: number;
}

export interface RecordAnnotation {
  label: string;
  value: string;
}

export interface RecordMetrics {
  byteLength: number;
}

export interface WorkspaceRecord {
  id: string;
  timestamp: number;
  direction: RecordDirection;
  rawBytes: number[];
  textPreview: string;
  annotations: RecordAnnotation[];
  samples: PlotSample[];
  metrics: RecordMetrics;
}

export interface WorkspaceLogEntry {
  level: ScriptLogLevel;
  message: string;
  timestamp: number;
}

export interface SerialPortDescriptor {
  portName: string;
  portType: string;
  manufacturer?: string | null;
  product?: string | null;
  serialNumber?: string | null;
  vendorId?: number | null;
  productId?: number | null;
}

export interface SerialSettings {
  portName: string;
  baudRate: number;
  dataBits: string;
  parity: string;
  stopBits: string;
  flowControl: string;
  timeoutMs: number;
  readChunkSize: number;
}

export interface WorkspaceStats {
  rxCount: number;
  txCount: number;
  totalBytes: number;
}

export interface Workspace {
  id: string;
  name: string;
  transportKind: TransportKind;
  transportState: TransportState;
  transportMessage: string | null;
  textDecoder: DecoderMode;
  serialSettings: SerialSettings;
  availablePorts: SerialPortDescriptor[];
  isRefreshingPorts: boolean;
  records: WorkspaceRecord[];
  logs: WorkspaceLogEntry[];
  scriptSource: string;
  sendText: string;
  layoutModel: Model;
  layoutSnapshot: IJsonModel;
  stats: WorkspaceStats;
}

export interface TransportCatalogEntry {
  id: string;
  label: string;
  description: string;
}

export interface AppBootstrap {
  transports: TransportCatalogEntry[];
  sampleScript: string;
}

export interface ConnectWorkspaceRequest {
  workspaceId: string;
  transportKind: TransportKind;
  serial: SerialSettings;
  scriptSource?: string;
}

export interface SendWorkspaceDataRequest {
  workspaceId: string;
  payload: number[];
}

export interface UpdateWorkspaceScriptRequest {
  workspaceId: string;
  scriptSource?: string;
}

export interface ScriptValidationResult {
  ok: boolean;
  message: string;
}

export type WorkspaceEventPayload =
  | {
      type: "transport-state";
      workspaceId: string;
      state: TransportState;
      message?: string;
    }
  | {
      type: "record";
      workspaceId: string;
      record: WorkspaceRecord;
    }
  | {
      type: "script-log";
      workspaceId: string;
      level: ScriptLogLevel;
      message: string;
      timestamp: number;
    };
