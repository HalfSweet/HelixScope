use serde::Serialize;
use tauri::{AppHandle, Emitter};

use crate::error::AppError;

pub const WORKSPACE_EVENT_CHANNEL: &str = "helixscope://workspace-event";

pub fn emit_workspace_event<S>(app: &AppHandle, payload: &S) -> Result<(), AppError>
where
    S: Serialize + Clone,
{
    app.emit(WORKSPACE_EVENT_CHANNEL, payload)
        .map_err(|error| AppError::Emit(error.to_string()))
}

pub fn emit_workspace_event_lossy<S>(app: &AppHandle, payload: &S)
where
    S: Serialize + Clone,
{
    if let Err(error) = emit_workspace_event(app, payload) {
        eprintln!("failed to emit workspace event: {error}");
    }
}
