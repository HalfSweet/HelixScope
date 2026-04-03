use crate::error::{AppResult, HelixScopeError};
use serde::{Deserialize, Serialize};
use std::time::{SystemTime, UNIX_EPOCH};

pub const WORKSPACE_EVENT_CHANNEL: &str = "helixscope://workspace-event";
pub const MAX_TEXT_PREVIEW_CHARS: usize = 256;
pub const SAMPLE_SCRIPT: &str = r#"function transformPacket(packet) {
  return {
    annotations: [
      { label: "direction", value: packet.direction },
      { label: "bytes", value: String(packet.rawBytes.length) }
    ],
    numericSamples: packet.rawBytes.slice(0, 32).map((value, index) => ({
      series: "byte",
      value,
      unit: index === 0 ? "index" : null
    }))
  };
}"#;

const DEFAULT_BAUD_RATE: u32 = 115_200;
const DEFAULT_READ_CHUNK_SIZE: usize = 1024;

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct BootstrapAppStateResponse {
    pub workspace_event_channel: String,
    pub supported_transports: Vec<SupportedTransportDescriptor>,
    pub active_workspaces: Vec<WorkspaceSessionSummary>,
    pub sample_script: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SupportedTransportDescriptor {
    pub kind: TransportKind,
    pub display_name: String,
    pub implemented: bool,
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq, Hash)]
#[serde(rename_all = "kebab-case")]
pub enum TransportKind {
    Serial,
    SeggerRtt,
    Tcp,
    UsbBulk,
}

impl TransportKind {
    pub fn as_str(self) -> &'static str {
        match self {
            Self::Serial => "serial",
            Self::SeggerRtt => "segger-rtt",
            Self::Tcp => "tcp",
            Self::UsbBulk => "usb-bulk",
        }
    }

    pub fn display_name(self) -> &'static str {
        match self {
            Self::Serial => "Serial",
            Self::SeggerRtt => "SEGGER RTT",
            Self::Tcp => "TCP",
            Self::UsbBulk => "USB Bulk",
        }
    }

    pub fn implemented(self) -> bool {
        matches!(self, Self::Serial)
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(tag = "kind", rename_all = "kebab-case")]
pub enum TransportConfig {
    Serial(SerialTransportConfig),
    SeggerRtt(FutureTransportConfig),
    Tcp(FutureTransportConfig),
    UsbBulk(FutureTransportConfig),
}

impl TransportConfig {
    pub fn kind(&self) -> TransportKind {
        match self {
            Self::Serial(_) => TransportKind::Serial,
            Self::SeggerRtt(_) => TransportKind::SeggerRtt,
            Self::Tcp(_) => TransportKind::Tcp,
            Self::UsbBulk(_) => TransportKind::UsbBulk,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct FutureTransportConfig {
    pub label: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SerialTransportConfig {
    pub port_name: String,
    #[serde(default = "default_baud_rate")]
    pub baud_rate: u32,
    #[serde(default)]
    pub data_bits: SerialDataBits,
    #[serde(default)]
    pub parity: SerialParity,
    #[serde(default)]
    pub stop_bits: SerialStopBits,
    #[serde(default)]
    pub flow_control: SerialFlowControl,
    #[serde(default = "default_read_chunk_size")]
    pub read_chunk_size: usize,
}

impl SerialTransportConfig {
    pub fn normalized_chunk_size(&self) -> usize {
        self.read_chunk_size.max(1)
    }
}

fn default_baud_rate() -> u32 {
    DEFAULT_BAUD_RATE
}

fn default_read_chunk_size() -> usize {
    DEFAULT_READ_CHUNK_SIZE
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize, Default)]
#[serde(rename_all = "kebab-case")]
pub enum SerialDataBits {
    Five,
    Six,
    Seven,
    #[default]
    Eight,
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize, Default)]
#[serde(rename_all = "kebab-case")]
pub enum SerialParity {
    #[default]
    None,
    Odd,
    Even,
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize, Default)]
#[serde(rename_all = "kebab-case")]
pub enum SerialStopBits {
    #[default]
    One,
    Two,
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize, Default)]
#[serde(rename_all = "kebab-case")]
pub enum SerialFlowControl {
    #[default]
    None,
    Software,
    Hardware,
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "kebab-case")]
pub enum ConnectionState {
    Connecting,
    Connected,
    Disconnected,
    Error,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct WorkspaceSessionSummary {
    pub workspace_id: String,
    pub transport_kind: TransportKind,
    pub transport: TransportConfig,
    pub state: ConnectionState,
    pub script: ScriptStatusSummary,
}

#[derive(Debug, Clone, Serialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct ScriptStatusSummary {
    pub enabled: bool,
    pub valid: bool,
    pub message: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct WorkspaceScriptStatus {
    pub workspace_id: String,
    #[serde(flatten)]
    pub status: ScriptStatusSummary,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DisconnectWorkspaceResponse {
    pub workspace_id: String,
    pub transport_kind: TransportKind,
    pub state: ConnectionState,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SendWorkspaceDataResponse {
    pub workspace_id: String,
    pub bytes_written: usize,
    pub timestamp: u64,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ConnectWorkspaceRequest {
    pub workspace_id: String,
    pub transport: TransportConfig,
    pub script_source: Option<String>,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DisconnectWorkspaceRequest {
    pub workspace_id: String,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct UpdateWorkspaceScriptRequest {
    pub workspace_id: String,
    pub script_source: Option<String>,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SendWorkspaceDataRequest {
    pub workspace_id: String,
    pub payload: WorkspaceOutboundPayload,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(tag = "encoding", rename_all = "kebab-case")]
pub enum WorkspaceOutboundPayload {
    Bytes { bytes: Vec<u8> },
    Text { text: String },
    Hex { hex: String },
}

impl WorkspaceOutboundPayload {
    pub fn into_bytes(self) -> AppResult<Vec<u8>> {
        match self {
            Self::Bytes { bytes } => Ok(bytes),
            Self::Text { text } => Ok(text.into_bytes()),
            Self::Hex { hex } => decode_hex_string(&hex),
        }
    }
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SerialPortDescriptor {
    pub port_name: String,
    pub display_name: String,
    pub port_type: SerialPortTypeLabel,
    pub manufacturer: Option<String>,
    pub product: Option<String>,
    pub serial_number: Option<String>,
    pub vendor_id: Option<u16>,
    pub product_id: Option<u16>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "kebab-case")]
pub enum SerialPortTypeLabel {
    Usb,
    Bluetooth,
    Pci,
    Unknown,
}

#[derive(Debug, Clone, Serialize)]
#[serde(tag = "type", rename_all = "kebab-case")]
pub enum WorkspaceEvent {
    TransportState(TransportStatePayload),
    Record(WorkspaceRecordPayload),
    ScriptLog(ScriptLogPayload),
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct TransportStatePayload {
    pub workspace_id: String,
    pub transport_kind: TransportKind,
    pub state: ConnectionState,
    pub message: Option<String>,
    pub timestamp: u64,
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum RecordDirection {
    Incoming,
    Outgoing,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct WorkspaceRecordPayload {
    pub workspace_id: String,
    pub transport_kind: TransportKind,
    pub timestamp: u64,
    pub sequence: u64,
    pub direction: RecordDirection,
    pub raw_bytes: Vec<u8>,
    pub raw_hex: String,
    pub text_preview: String,
    pub annotations: Vec<RecordAnnotation>,
    pub metrics: RecordMetrics,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RecordAnnotation {
    pub label: String,
    pub value: Option<String>,
    #[serde(default)]
    pub level: AnnotationLevel,
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize, Default)]
#[serde(rename_all = "kebab-case")]
pub enum AnnotationLevel {
    #[default]
    Info,
    Warning,
    Error,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RecordMetrics {
    pub byte_count: usize,
    pub printable_ratio: f32,
    pub contains_binary: bool,
    pub line_count: usize,
    pub numeric_samples: Vec<NumericSample>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct NumericSample {
    pub series: String,
    pub value: f64,
    pub unit: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ScriptLogPayload {
    pub workspace_id: String,
    pub timestamp: u64,
    pub level: ScriptLogLevel,
    pub message: String,
}

#[derive(Debug, Clone, Copy, Serialize)]
#[serde(rename_all = "kebab-case")]
pub enum ScriptLogLevel {
    Info,
    Error,
}

pub fn supported_transports() -> Vec<SupportedTransportDescriptor> {
    [
        TransportKind::Serial,
        TransportKind::SeggerRtt,
        TransportKind::Tcp,
        TransportKind::UsbBulk,
    ]
    .into_iter()
    .map(|kind| SupportedTransportDescriptor {
        kind,
        display_name: kind.display_name().to_string(),
        implemented: kind.implemented(),
    })
    .collect()
}

pub fn normalize_workspace_id(workspace_id: &str) -> AppResult<String> {
    let trimmed = workspace_id.trim();
    if trimmed.is_empty() {
        return Err(HelixScopeError::InvalidRequest(
            "workspaceId must not be empty".to_string(),
        ));
    }

    Ok(trimmed.to_string())
}

pub fn normalize_script_source(script_source: Option<String>) -> Option<String> {
    script_source.and_then(|value| {
        let trimmed = value.trim().to_string();
        if trimmed.is_empty() {
            None
        } else {
            Some(trimmed)
        }
    })
}

pub fn now_timestamp_ms() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|duration| duration.as_millis() as u64)
        .unwrap_or_default()
}

pub fn encode_hex_spaced(bytes: &[u8]) -> String {
    let mut output = String::with_capacity(bytes.len().saturating_mul(3));
    for (index, byte) in bytes.iter().enumerate() {
        if index > 0 {
            output.push(' ');
        }
        output.push(hex_char(byte >> 4));
        output.push(hex_char(byte & 0x0f));
    }
    output
}

pub fn make_text_preview(bytes: &[u8]) -> String {
    let mut output = String::new();

    for byte in bytes.iter().copied() {
        if output.len() >= MAX_TEXT_PREVIEW_CHARS {
            output.push_str("...");
            break;
        }

        match byte {
            b'\n' | b'\r' | b'\t' => output.push(byte as char),
            0x20..=0x7e => output.push(byte as char),
            _ => output.push('.'),
        }
    }

    output
}

pub fn build_record_metrics(bytes: &[u8], numeric_samples: Vec<NumericSample>) -> RecordMetrics {
    let printable_count = bytes
        .iter()
        .filter(|byte| matches!(byte, b'\n' | b'\r' | b'\t' | 0x20..=0x7e))
        .count();
    let contains_binary = printable_count < bytes.len();
    let printable_ratio = if bytes.is_empty() {
        1.0
    } else {
        printable_count as f32 / bytes.len() as f32
    };
    let line_count = bytes.iter().filter(|byte| **byte == b'\n').count() + 1;

    RecordMetrics {
        byte_count: bytes.len(),
        printable_ratio,
        contains_binary,
        line_count,
        numeric_samples,
    }
}

fn decode_hex_string(input: &str) -> AppResult<Vec<u8>> {
    let normalized: String = input
        .chars()
        .filter(|character| {
            !character.is_ascii_whitespace() && *character != ':' && *character != '_'
        })
        .collect();

    if normalized.len() % 2 != 0 {
        return Err(HelixScopeError::InvalidRequest(
            "hex payload must have an even number of digits".to_string(),
        ));
    }

    let mut output = Vec::with_capacity(normalized.len() / 2);
    let bytes = normalized.as_bytes();
    for pair in bytes.chunks(2) {
        let pair = std::str::from_utf8(pair).map_err(|error| {
            HelixScopeError::InvalidRequest(format!("invalid hex payload: {error}"))
        })?;
        let value = u8::from_str_radix(pair, 16).map_err(|error| {
            HelixScopeError::InvalidRequest(format!("invalid hex payload: {error}"))
        })?;
        output.push(value);
    }

    Ok(output)
}

fn hex_char(nibble: u8) -> char {
    match nibble {
        0..=9 => (b'0' + nibble) as char,
        10..=15 => (b'A' + (nibble - 10)) as char,
        _ => '0',
    }
}
