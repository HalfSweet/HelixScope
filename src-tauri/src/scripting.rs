use std::sync::Arc;

use tokio::sync::RwLock;

use crate::errors::{AppError, AppResult};
use crate::models::{DataDirection, NormalizedRecord, RecordMetrics};

pub type SharedScriptHost = Arc<RwLock<ScriptHost>>;

#[derive(Debug, Default)]
pub struct ScriptHost {
    source: String,
    enabled: bool,
}

#[derive(Debug, Clone, serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ScriptPacket {
    pub workspace_id: String,
    pub timestamp_ms: u64,
    pub direction: DataDirection,
    pub raw_bytes: Vec<u8>,
}

#[derive(Debug, Default)]
pub struct ScriptProcessResult {
    pub record: Option<NormalizedRecord>,
    pub logs: Vec<String>,
}

#[derive(Debug, Default, serde::Deserialize)]
#[serde(rename_all = "camelCase")]
struct ScriptOutput {
    drop: Option<bool>,
    raw_bytes: Option<Vec<u8>>,
    annotations: Option<Vec<String>>,
    text_preview: Option<String>,
    logs: Option<Vec<String>>,
    metrics: Option<ScriptOutputMetrics>,
}

#[derive(Debug, Default, serde::Deserialize)]
#[serde(rename_all = "camelCase")]
struct ScriptOutputMetrics {
    numeric_sample: Option<f64>,
}

impl ScriptHost {
    pub fn shared() -> SharedScriptHost {
        Arc::new(RwLock::new(Self::default()))
    }

    pub fn update(&mut self, source: String, enabled: bool) {
        self.source = source;
        self.enabled = enabled;
    }

    pub fn enabled(&self) -> bool {
        self.enabled
    }

    pub fn has_script(&self) -> bool {
        !self.source.trim().is_empty()
    }
}

pub async fn process_packet(
    script_host: &SharedScriptHost,
    packet: ScriptPacket,
) -> ScriptProcessResult {
    let host = script_host.read().await;
    let fallback = fallback_record(&packet, &[]);

    if !host.enabled() || !host.has_script() {
        return ScriptProcessResult {
            record: Some(fallback),
            logs: Vec::new(),
        };
    }

    match execute_script(&host.source, &packet) {
        Ok(output) => {
            if output.drop.unwrap_or(false) {
                return ScriptProcessResult {
                    record: None,
                    logs: output.logs.unwrap_or_default(),
                };
            }

            let raw_bytes = output.raw_bytes.unwrap_or_else(|| packet.raw_bytes.clone());
            let annotations = output.annotations.unwrap_or_default();
            let record = NormalizedRecord {
                workspace_id: packet.workspace_id.clone(),
                timestamp_ms: packet.timestamp_ms,
                direction: packet.direction.clone(),
                text_preview: output
                    .text_preview
                    .or_else(|| Some(lossy_preview(&raw_bytes))),
                metrics: RecordMetrics {
                    byte_length: raw_bytes.len(),
                    numeric_sample: output
                        .metrics
                        .and_then(|metrics| metrics.numeric_sample)
                        .or_else(|| raw_bytes.first().map(|value| *value as f64)),
                },
                raw_bytes,
                annotations,
            };

            ScriptProcessResult {
                record: Some(record),
                logs: output.logs.unwrap_or_default(),
            }
        }
        Err(error) => {
            let mut record = fallback;
            record
                .annotations
                .push(format!("script-error: {}", error.to_string()));
            ScriptProcessResult {
                record: Some(record),
                logs: vec![error.to_string()],
            }
        }
    }
}

fn execute_script(source: &str, packet: &ScriptPacket) -> AppResult<ScriptOutput> {
    let packet_json = serde_json::to_string(packet)?;
    let runtime = rquickjs::Runtime::new()?;
    let context = rquickjs::Context::full(&runtime)?;

    let result_json = context.with(|ctx| -> Result<String, rquickjs::Error> {
        ctx.eval::<(), _>(
            r#"
globalThis.helixscope = {
  hex(bytes) {
    return Array.from(bytes ?? [], (value) =>
      Number(value).toString(16).padStart(2, "0")
    ).join(" ");
  },
  utf8(bytes) {
    return Array.from(bytes ?? [], (value) =>
      value >= 32 && value <= 126 ? String.fromCharCode(value) : "\uFFFD"
    ).join("");
  },
  ascii(bytes) {
    return Array.from(bytes ?? [], (value) =>
      value >= 32 && value <= 126 ? String.fromCharCode(value) : "."
    ).join("");
  }
};
"#,
        )?;
        ctx.eval::<(), _>(source)?;
        let globals = ctx.globals();
        globals.set("__packetJson", packet_json.clone())?;
        ctx.eval::<String, _>(
            r#"
(() => {
  const packet = JSON.parse(globalThis.__packetJson);
  const transform =
    typeof globalThis.transform === "function"
      ? globalThis.transform
      : (value) => value;
  const result = transform(packet);
  return JSON.stringify(result ?? packet);
})()
"#,
        )
    })?;

    serde_json::from_str(&result_json).map_err(AppError::from)
}

fn fallback_record(packet: &ScriptPacket, annotations: &[String]) -> NormalizedRecord {
    NormalizedRecord {
        workspace_id: packet.workspace_id.clone(),
        timestamp_ms: packet.timestamp_ms,
        direction: packet.direction.clone(),
        raw_bytes: packet.raw_bytes.clone(),
        annotations: annotations.to_vec(),
        text_preview: Some(lossy_preview(&packet.raw_bytes)),
        metrics: RecordMetrics {
            byte_length: packet.raw_bytes.len(),
            numeric_sample: packet.raw_bytes.first().map(|value| *value as f64),
        },
    }
}

fn lossy_preview(bytes: &[u8]) -> String {
    let preview = String::from_utf8_lossy(bytes).to_string();
    preview.chars().take(120).collect()
}

