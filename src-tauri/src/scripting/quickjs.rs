use crate::models::{
    normalize_script_source, NumericSample, RecordAnnotation, RecordDirection, ScriptLogLevel,
    ScriptStatusSummary,
};
use rquickjs::{Context, Runtime};
use serde::{Deserialize, Serialize};
use std::sync::RwLock;

#[derive(Default)]
pub struct ScriptHost {
    state: RwLock<ScriptState>,
}

#[derive(Clone, Default)]
struct ScriptState {
    source: Option<String>,
    validation_error: Option<String>,
}

#[derive(Debug, Clone)]
pub struct ScriptProcessResult {
    pub dropped: bool,
    pub raw_bytes: Option<Vec<u8>>,
    pub text_preview: Option<String>,
    pub annotations: Vec<RecordAnnotation>,
    pub numeric_samples: Vec<NumericSample>,
    pub logs: Vec<ScriptDiagnostic>,
}

impl ScriptProcessResult {
    pub fn passthrough() -> Self {
        Self {
            dropped: false,
            raw_bytes: None,
            text_preview: None,
            annotations: Vec::new(),
            numeric_samples: Vec::new(),
            logs: Vec::new(),
        }
    }
}

#[derive(Debug, Clone)]
pub struct ScriptDiagnostic {
    pub level: ScriptLogLevel,
    pub message: String,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ScriptInput {
    pub workspace_id: String,
    pub timestamp: u64,
    pub direction: RecordDirection,
    pub raw_bytes: Vec<u8>,
    pub text_preview: String,
    pub byte_count: usize,
}

#[derive(Debug, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
struct ScriptOutput {
    drop: Option<bool>,
    emit: Option<bool>,
    raw_bytes: Option<Vec<u8>>,
    text_preview: Option<String>,
    annotations: Option<Vec<RecordAnnotation>>,
    #[serde(alias = "sampleValues")]
    numeric_samples: Option<Vec<NumericSample>>,
}

impl ScriptHost {
    pub fn update_source(&self, script_source: Option<String>) -> ScriptStatusSummary {
        let source = normalize_script_source(script_source);
        let validation_error = source
            .as_ref()
            .and_then(|value| validate_source(value).err());
        let valid = source.is_none() || validation_error.is_none();

        let mut state = self
            .state
            .write()
            .unwrap_or_else(|poisoned| poisoned.into_inner());
        *state = ScriptState {
            source,
            validation_error: validation_error.clone(),
        };

        ScriptStatusSummary {
            enabled: state.source.is_some(),
            valid,
            message: validation_error,
        }
    }

    pub fn status(&self) -> ScriptStatusSummary {
        let state = self
            .state
            .read()
            .unwrap_or_else(|poisoned| poisoned.into_inner());

        ScriptStatusSummary {
            enabled: state.source.is_some(),
            valid: state.source.is_none() || state.validation_error.is_none(),
            message: state.validation_error.clone(),
        }
    }

    pub fn process_incoming(&self, input: ScriptInput) -> ScriptProcessResult {
        let state = self
            .state
            .read()
            .unwrap_or_else(|poisoned| poisoned.into_inner())
            .clone();
        let Some(source) = state.source else {
            return ScriptProcessResult::passthrough();
        };

        if state.validation_error.is_some() {
            return ScriptProcessResult::passthrough();
        }

        match evaluate_script(&source, &input) {
            Ok(output) => ScriptProcessResult {
                dropped: output.drop.unwrap_or(false) || matches!(output.emit, Some(false)),
                raw_bytes: output.raw_bytes,
                text_preview: output.text_preview,
                annotations: output.annotations.unwrap_or_default(),
                numeric_samples: output.numeric_samples.unwrap_or_default(),
                logs: Vec::new(),
            },
            Err(error) => ScriptProcessResult {
                logs: vec![ScriptDiagnostic {
                    level: ScriptLogLevel::Error,
                    message: format!("script runtime error: {error}"),
                }],
                ..ScriptProcessResult::passthrough()
            },
        }
    }
}

fn validate_source(source: &str) -> Result<(), String> {
    let runtime = Runtime::new().map_err(|error| error.to_string())?;
    let context = Context::full(&runtime).map_err(|error| error.to_string())?;
    context
        .with(|ctx| ctx.eval::<(), _>(source))
        .map_err(|error| error.to_string())
}

fn evaluate_script(source: &str, input: &ScriptInput) -> Result<ScriptOutput, String> {
    let runtime = Runtime::new().map_err(|error| error.to_string())?;
    let context = Context::full(&runtime).map_err(|error| error.to_string())?;
    let input_json = serde_json::to_string(input).map_err(|error| error.to_string())?;
    let wrapper = format!(
        r#"
        (() => {{
          const packet = {input_json};
          {source}
          let result = packet;
          if (typeof transformPacket === "function") {{
            result = transformPacket(packet);
          }} else if (typeof transform === "function") {{
            result = transform(packet);
          }}
          return JSON.stringify(result === undefined ? null : result);
        }})()
        "#
    );
    let output = context
        .with(|ctx| ctx.eval::<String, _>(wrapper.as_str()))
        .map_err(|error| error.to_string())?;

    if output == "null" {
        return Ok(ScriptOutput::default());
    }

    serde_json::from_str(&output).map_err(|error| error.to_string())
}
