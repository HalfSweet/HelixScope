import type { IJsonModel } from "flexlayout-react";

export const PANEL_KINDS = [
  "session-inspector",
  "text-viewer",
  "hex-viewer",
  "plot-viewer",
  "script-editor",
] as const;

export type WorkspacePanelKind = (typeof PANEL_KINDS)[number];
export type WorkspaceRuntimeMode = "tauri" | "fallback";
export type WorkspaceTransportStatus =
  | "disconnected"
  | "connecting"
  | "connected"
  | "error";
export type TextDecoderMode = "utf-8" | "ascii" | "latin1";
export type WorkspaceLogLevel = "info" | "warn" | "error";

export interface SerialPortInfo {
  path: string;
  label: string;
  manufacturer?: string;
  serialNumber?: string;
  vendorId?: string;
  productId?: string;
}

export interface NormalizedRecord {
  workspaceId: string;
  timestamp: number;
  direction: "rx" | "tx" | "note";
  rawBytes: number[];
  annotations: string[];
  textPreview?: string;
  metrics: Record<string, number>;
}

export interface WorkspaceLogEntry {
  id: string;
  timestamp: number;
  level: WorkspaceLogLevel;
  message: string;
  source: "script" | "transport" | "system";
}

interface WorkspacePanelPreferenceBase {
  kind: WorkspacePanelKind;
}

export interface SessionInspectorPanelPreferences
  extends WorkspacePanelPreferenceBase {
  kind: "session-inspector";
}

export interface TextViewerPanelPreferences
  extends WorkspacePanelPreferenceBase {
  kind: "text-viewer";
  decoder: TextDecoderMode;
}

export interface HexViewerPanelPreferences extends WorkspacePanelPreferenceBase {
  kind: "hex-viewer";
  bytesPerRow: number;
}

export interface PlotViewerPanelPreferences
  extends WorkspacePanelPreferenceBase {
  kind: "plot-viewer";
  metricKey?: string;
}

export interface ScriptEditorPanelPreferences
  extends WorkspacePanelPreferenceBase {
  kind: "script-editor";
}

export type WorkspacePanelPreferences =
  | SessionInspectorPanelPreferences
  | TextViewerPanelPreferences
  | HexViewerPanelPreferences
  | PlotViewerPanelPreferences
  | ScriptEditorPanelPreferences;

export interface WorkspaceState {
  id: string;
  name: string;
  status: WorkspaceTransportStatus;
  statusDetail: string;
  selectedPortPath?: string;
  baudRate: number;
  layout: IJsonModel;
  panelPreferences: Record<string, WorkspacePanelPreferences>;
  records: NormalizedRecord[];
  logs: WorkspaceLogEntry[];
  scriptSource: string;
  inputDraft: string;
  lastActivityAt?: number;
}

export interface BootstrapWorkspaceSnapshot {
  name?: string;
  serialPortPath?: string;
  scriptSource?: string;
}

export interface BootstrapAppState {
  notes?: string[];
  serialPorts?: SerialPortInfo[];
  workspaces?: BootstrapWorkspaceSnapshot[];
}

export interface CommandEnvelope<T> {
  data: T;
  mode: WorkspaceRuntimeMode;
  warning?: string;
}

export type WorkspaceEvent =
  | {
      kind: "transport-state";
      workspaceId: string;
      state: WorkspaceTransportStatus;
      detail?: string;
      timestamp?: number;
    }
  | {
      kind: "record";
      workspaceId: string;
      record: NormalizedRecord;
    }
  | {
      kind: "script-log";
      workspaceId: string;
      entry: WorkspaceLogEntry;
    };
