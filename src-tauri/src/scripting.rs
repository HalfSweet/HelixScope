use std::collections::BTreeMap;

use rquickjs::{Context, Runtime};
use serde::{Deserialize, Serialize};
use tokio::sync::RwLock;

use crate::error::AppError;
use crate::models::{RecordAnnotation, RecordDirection, RecordPayload, TransportKind};

pub struct ScriptHost {
    source: RwLock<Option<String>>,
}

impl Default for ScriptHost {
    fn default() -> Self {
        Self {
            source: RwLock::new(None),
        }
    }
}

impl ScriptHost {
    pub async fn has_script(&self) -> bool {
        self.source.read().await.is_some()
    }

    pub async fn update_source(
        &self,
        script_source: String,
    ) -> Result<ScriptUpdateResult, AppError> {
        let normalized = script_source.trim().to_string();

        if normalized.is_empty() {
            *self.source.write().await = None;
            return Ok(ScriptUpdateResult::Cleared);
        }

        Self::validate_source(&normalized)?;
        *self.source.write().await = Some(normalized);
        Ok(ScriptUpdateResult::Updated)
    }

    pub async fn process_record(
        &self,
        workspace_id: &str,
        transport: TransportKind,
        direction: RecordDirection,
        raw_bytes: Vec<u8>,
        timestamp: u64,
    ) -> Result<Option<RecordPayload>, AppError> {
        let script = self.source.read().await.clone();

        match script {
            Some(source) => Self::apply_script(
                &source,
                workspace_id,
                transport,
                direction,
                raw_bytes,
                timestamp,
            ),
            None => Ok(Some(default_record(
                workspace_id,
                transport,
                direction,
                raw_bytes,
                timestamp,
            ))),
        }
    }

    fn validate_source(source: &str) -> Result<(), AppError> {
        let runtime = Runtime::new()?;
        let context = Context::full(&runtime)?;

        context.with(|ctx| {
            ctx.eval::<(), _>(source)?;
            let has_transform =
                ctx.eval::<bool, _>("typeof globalThis.transform === 'function'")?;

            if has_transform {
                Ok(())
            } else {
                Err(AppError::Script(
                    "workspace script must define a global transform(packet) function".to_string(),
                ))
            }
        })
    }

    fn apply_script(
        source: &str,
        workspace_id: &str,
        transport: TransportKind,
        direction: RecordDirection,
        raw_bytes: Vec<u8>,
        timestamp: u64,
    ) -> Result<Option<RecordPayload>, AppError> {
        let runtime = Runtime::new()?;
        let context = Context::full(&runtime)?;
        let packet = ScriptPacket {
            workspace_id: workspace_id.to_string(),
            transport,
            direction,
            raw_bytes: raw_bytes.clone(),
            timestamp,
        };
        let packet_json =
            serde_json::to_string(&packet).map_err(|error| AppError::Script(error.to_string()))?;

        context.with(|ctx| {
            let globals = ctx.globals();
            globals.set("__helixscope_packet_json", packet_json)?;
            ctx.eval::<(), _>(source)?;

            let result_json = ctx.eval::<String, _>(
                r#"
                (() => {
                  const packet = JSON.parse(globalThis.__helixscope_packet_json);
                  const result = globalThis.transform(packet);
                  return JSON.stringify(result === undefined ? {} : result);
                })()
                "#,
            )?;

            let output: Option<ScriptTransformOutput> = serde_json::from_str(&result_json)
                .map_err(|error| AppError::Script(error.to_string()))?;

            match output {
                None => Ok(None),
                Some(output) if output.drop.unwrap_or(false) => Ok(None),
                Some(output) => {
                    let transformed_bytes = output.raw_bytes.unwrap_or(raw_bytes);
                    let text_preview = output
                        .text_preview
                        .unwrap_or_else(|| default_text_preview(&transformed_bytes));

                    Ok(Some(RecordPayload {
                        workspace_id: workspace_id.to_string(),
                        timestamp,
                        transport,
                        direction: output.direction.unwrap_or(direction),
                        raw_bytes: transformed_bytes,
                        annotations: output.annotations.unwrap_or_default(),
                        text_preview,
                        metrics: output.metrics.unwrap_or_default(),
                    }))
                }
            }
        })
    }
}

#[derive(Debug, Clone, Copy)]
pub enum ScriptUpdateResult {
    Updated,
    Cleared,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
struct ScriptPacket {
    workspace_id: String,
    timestamp: u64,
    transport: TransportKind,
    direction: RecordDirection,
    raw_bytes: Vec<u8>,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct ScriptTransformOutput {
    drop: Option<bool>,
    direction: Option<RecordDirection>,
    raw_bytes: Option<Vec<u8>>,
    annotations: Option<Vec<RecordAnnotation>>,
    text_preview: Option<String>,
    metrics: Option<BTreeMap<String, f64>>,
}

fn default_record(
    workspace_id: &str,
    transport: TransportKind,
    direction: RecordDirection,
    raw_bytes: Vec<u8>,
    timestamp: u64,
) -> RecordPayload {
    RecordPayload {
        workspace_id: workspace_id.to_string(),
        timestamp,
        transport,
        direction,
        text_preview: default_text_preview(&raw_bytes),
        raw_bytes,
        annotations: Vec::new(),
        metrics: BTreeMap::new(),
    }
}

fn default_text_preview(bytes: &[u8]) -> String {
    String::from_utf8_lossy(bytes).into_owned()
}
