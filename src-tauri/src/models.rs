use serde::{Deserialize, Serialize};

pub const WORKSPACE_EVENT_CHANNEL: &str = "helixscope://workspace-event";

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq, Default)]
#[serde(rename_all = "kebab-case")]
pub enum TransportKind {
    #[default]
    Serial,
    SeggerRtt,
    Tcp,
    UsbBulk,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq, Default)]
#[serde(rename_all = "kebab-case")]
pub enum ConnectionState {
    Connecting,
    Connected,
    Error,
    #[default]
    Disconnected,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "kebab-case")]
pub enum DataDirection {
    Incoming,
    Outgoing,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TransportCatalogEntry {
    pub kind: TransportKind,
    pub label: String,
    pub implemented: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AppBootstrapState {
    pub transports: Vec<TransportCatalogEntry>,
    pub workspaces: Vec<WorkspaceSnapshot>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WorkspaceSnapshot {
    pub workspace_id: String,
    pub transport_kind: TransportKind,
    pub connection_state: ConnectionState,
    pub config: Option<WorkspaceTransportConfig>,
    pub script_enabled: bool,
    pub has_script: bool,
    pub last_error: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ConnectWorkspaceRequest {
    pub workspace_id: String,
    pub config: WorkspaceTransportConfig,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WorkspaceTransportConfig {
    pub kind: TransportKind,
    pub serial: Option<SerialTransportConfig>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SerialTransportConfig {
    pub port_name: String,
    pub baud_rate: u32,
    pub data_bits: Option<u8>,
    pub parity: Option<String>,
    pub stop_bits: Option<String>,
    pub flow_control: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DisconnectWorkspaceRequest {
    pub workspace_id: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SendWorkspaceDataRequest {
    pub workspace_id: String,
    pub payload: Vec<u8>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct UpdateWorkspaceScriptRequest {
    pub workspace_id: String,
    pub source: String,
    pub enabled: Option<bool>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct UpdateWorkspaceScriptResponse {
    pub workspace_id: String,
    pub enabled: bool,
    pub has_script: bool,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SerialPortDescriptor {
    pub port_name: String,
    pub port_type: String,
    pub manufacturer: Option<String>,
    pub product: Option<String>,
    pub serial_number: Option<String>,
    pub vendor_id: Option<u16>,
    pub product_id: Option<u16>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RecordMetrics {
    pub byte_length: usize,
    pub numeric_sample: Option<f64>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct NormalizedRecord {
    pub workspace_id: String,
    pub timestamp_ms: u64,
    pub direction: DataDirection,
    pub raw_bytes: Vec<u8>,
    pub annotations: Vec<String>,
    pub text_preview: Option<String>,
    pub metrics: RecordMetrics,
}

#[derive(Debug, Clone, Serialize)]
#[serde(tag = "type", rename_all = "kebab-case")]
pub enum WorkspaceEvent {
    TransportState {
        workspace_id: String,
        state: ConnectionState,
        message: Option<String>,
    },
    Record {
        workspace_id: String,
        record: NormalizedRecord,
    },
    ScriptLog {
        workspace_id: String,
        level: ScriptLogLevel,
        message: String,
        timestamp_ms: u64,
    },
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "kebab-case")]
pub enum ScriptLogLevel {
    Info,
    Error,
}

pub fn supported_transports() -> Vec<TransportCatalogEntry> {
    vec![
        TransportCatalogEntry {
            kind: TransportKind::Serial,
            label: "Serial".into(),
            implemented: true,
        },
        TransportCatalogEntry {
            kind: TransportKind::SeggerRtt,
            label: "SEGGER RTT".into(),
            implemented: false,
        },
        TransportCatalogEntry {
            kind: TransportKind::Tcp,
            label: "TCP".into(),
            implemented: false,
        },
        TransportCatalogEntry {
            kind: TransportKind::UsbBulk,
            label: "USB Bulk".into(),
            implemented: false,
        },
    ]
}
