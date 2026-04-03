use serde::{Deserialize, Serialize};

pub const WORKSPACE_EVENT_CHANNEL: &str = "helixscope://workspace-event";

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AppBootstrap {
    pub transports: Vec<TransportCatalogEntry>,
    pub sample_script: String,
}

impl Default for AppBootstrap {
    fn default() -> Self {
        Self {
            transports: vec![TransportCatalogEntry {
                id: "serial".to_string(),
                label: "Serial".to_string(),
                description: "UART / CDC serial transport".to_string(),
            }],
            sample_script: SAMPLE_SCRIPT.to_string(),
        }
    }
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct TransportCatalogEntry {
    pub id: String,
    pub label: String,
    pub description: String,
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

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ConnectWorkspaceRequest {
    pub workspace_id: String,
    #[serde(default = "default_transport_kind")]
    pub transport_kind: String,
    #[serde(default)]
    pub serial: SerialConnectOptions,
    pub script_source: Option<String>,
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
    pub payload: Vec<u8>,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SerialConnectOptions {
    #[serde(default)]
    pub port_name: String,
    #[serde(default = "default_baud_rate")]
    pub baud_rate: u32,
    #[serde(default = "default_data_bits")]
    pub data_bits: String,
    #[serde(default = "default_parity")]
    pub parity: String,
    #[serde(default = "default_stop_bits")]
    pub stop_bits: String,
    #[serde(default = "default_flow_control")]
    pub flow_control: String,
    #[serde(default = "default_timeout_ms")]
    pub timeout_ms: u64,
    #[serde(default = "default_read_chunk_size")]
    pub read_chunk_size: usize,
}

impl Default for SerialConnectOptions {
    fn default() -> Self {
        Self {
            port_name: String::new(),
            baud_rate: default_baud_rate(),
            data_bits: default_data_bits(),
            parity: default_parity(),
            stop_bits: default_stop_bits(),
            flow_control: default_flow_control(),
            timeout_ms: default_timeout_ms(),
            read_chunk_size: default_read_chunk_size(),
        }
    }
}

#[derive(Debug, Clone)]
pub struct RawPacket {
    pub workspace_id: String,
    pub timestamp: i64,
    pub direction: PacketDirection,
    pub raw_bytes: Vec<u8>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct NormalizedRecord {
    pub id: String,
    pub timestamp: i64,
    pub direction: PacketDirection,
    pub raw_bytes: Vec<u8>,
    pub text_preview: String,
    pub annotations: Vec<RecordAnnotation>,
    pub samples: Vec<PlotSample>,
    pub metrics: RecordMetrics,
}

impl NormalizedRecord {
    pub fn from_packet(packet: &RawPacket) -> Self {
        Self {
            id: uuid::Uuid::new_v4().to_string(),
            timestamp: packet.timestamp,
            direction: packet.direction,
            raw_bytes: packet.raw_bytes.clone(),
            text_preview: decode_utf8_lossy(&packet.raw_bytes),
            annotations: Vec::new(),
            samples: packet
                .raw_bytes
                .iter()
                .take(64)
                .enumerate()
                .map(|(index, value)| PlotSample {
                    x: index as f64,
                    y: f64::from(*value),
                })
                .collect(),
            metrics: RecordMetrics {
                byte_length: packet.raw_bytes.len(),
            },
        }
    }
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RecordAnnotation {
    pub label: String,
    pub value: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PlotSample {
    pub x: f64,
    pub y: f64,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RecordMetrics {
    pub byte_length: usize,
}

#[derive(Debug, Clone, Copy, Serialize)]
#[serde(rename_all = "kebab-case")]
pub enum PacketDirection {
    Rx,
    Tx,
}

impl PacketDirection {
    pub fn as_str(self) -> &'static str {
        match self {
            Self::Rx => "rx",
            Self::Tx => "tx",
        }
    }
}

#[derive(Debug, Clone, Copy, Serialize)]
#[serde(rename_all = "kebab-case")]
pub enum TransportState {
    Disconnected,
    Connecting,
    Connected,
    Error,
}

#[derive(Debug, Clone, Copy, Serialize)]
#[allow(dead_code)]
#[serde(rename_all = "kebab-case")]
pub enum ScriptLogLevel {
    Info,
    Warn,
    Error,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ScriptValidationResult {
    pub ok: bool,
    pub message: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(tag = "type", rename_all = "kebab-case", rename_all_fields = "camelCase")]
pub enum WorkspaceEvent {
    TransportState {
        workspace_id: String,
        state: TransportState,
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
        timestamp: i64,
    },
}

#[derive(Debug, Clone)]
pub struct ScriptTransform {
    pub drop: bool,
    pub raw_bytes: Option<Vec<u8>>,
    pub text_preview: Option<String>,
    pub annotations: Vec<RecordAnnotation>,
    pub sample_values: Vec<f64>,
}

impl Default for ScriptTransform {
    fn default() -> Self {
        Self {
            drop: false,
            raw_bytes: None,
            text_preview: None,
            annotations: Vec::new(),
            sample_values: Vec::new(),
        }
    }
}

impl ScriptTransform {
    pub fn apply(self, packet: &RawPacket) -> Option<NormalizedRecord> {
        if self.drop {
            return None;
        }

        let raw_bytes = self.raw_bytes.unwrap_or_else(|| packet.raw_bytes.clone());
        let samples = if self.sample_values.is_empty() {
            raw_bytes
                .iter()
                .take(64)
                .enumerate()
                .map(|(index, value)| PlotSample {
                    x: index as f64,
                    y: f64::from(*value),
                })
                .collect()
        } else {
            self.sample_values
                .iter()
                .enumerate()
                .map(|(index, value)| PlotSample {
                    x: index as f64,
                    y: *value,
                })
                .collect()
        };

        Some(NormalizedRecord {
            id: uuid::Uuid::new_v4().to_string(),
            timestamp: packet.timestamp,
            direction: packet.direction,
            raw_bytes: raw_bytes.clone(),
            text_preview: self
                .text_preview
                .unwrap_or_else(|| decode_utf8_lossy(&raw_bytes)),
            annotations: self.annotations,
            samples,
            metrics: RecordMetrics {
                byte_length: raw_bytes.len(),
            },
        })
    }
}

pub fn decode_utf8_lossy(bytes: &[u8]) -> String {
    String::from_utf8_lossy(bytes).into_owned()
}

pub fn decode_ascii(bytes: &[u8]) -> String {
    bytes.iter()
        .map(|byte| {
            if byte.is_ascii_graphic() || *byte == b' ' {
                char::from(*byte)
            } else {
                '.'
            }
        })
        .collect()
}

pub fn encode_hex(bytes: &[u8]) -> String {
    bytes
        .iter()
        .map(|byte| format!("{byte:02X}"))
        .collect::<Vec<_>>()
        .join(" ")
}

pub fn now_millis() -> i64 {
    let now = std::time::SystemTime::now();
    now.duration_since(std::time::UNIX_EPOCH)
        .map(|duration| duration.as_millis() as i64)
        .unwrap_or_default()
}

fn default_transport_kind() -> String {
    "serial".to_string()
}

fn default_baud_rate() -> u32 {
    115_200
}

fn default_data_bits() -> String {
    "8".to_string()
}

fn default_parity() -> String {
    "none".to_string()
}

fn default_stop_bits() -> String {
    "1".to_string()
}

fn default_flow_control() -> String {
    "none".to_string()
}

fn default_timeout_ms() -> u64 {
    50
}

fn default_read_chunk_size() -> usize {
    512
}

const SAMPLE_SCRIPT: &str = r#"function transform(packet) {
  return {
    textPreview: Helix.utf8(packet.rawBytes),
    annotationText: [
      `direction=${packet.direction}`,
      `bytes=${packet.rawBytes.length}`
    ],
    sampleValues: packet.rawBytes.slice(0, 32)
  };
}"#;
