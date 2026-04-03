use crate::models::{
    now_millis, ConnectWorkspaceRequest, ScriptLogLevel, ScriptValidationResult,
    SendWorkspaceDataRequest, TransportState, UpdateWorkspaceScriptRequest, WorkspaceEvent,
    WORKSPACE_EVENT_CHANNEL,
};
use crate::script;
use crate::transport::serial::spawn_serial_session;
use crate::transport::SessionCommand;
use anyhow::{anyhow, Context as _, Result};
use std::collections::HashMap;
use std::sync::mpsc::Sender;
use std::sync::Mutex;
use std::thread::JoinHandle;
use tauri::{AppHandle, Emitter};

#[derive(Default)]
pub struct AppState {
    sessions: Mutex<HashMap<String, ManagedSession>>,
}

pub(crate) struct ManagedSession {
    pub(crate) sender: Sender<SessionCommand>,
    pub(crate) join_handle: JoinHandle<()>,
}

impl AppState {
    pub fn connect_workspace(&self, app: &AppHandle, request: ConnectWorkspaceRequest) -> Result<()> {
        if request.transport_kind != "serial" {
            return Err(anyhow!(
                "unsupported transport kind '{}'; only serial is implemented",
                request.transport_kind
            ));
        }

        if request.serial.port_name.trim().is_empty() {
            return Err(anyhow!("serial.portName is required"));
        }

        if let Some(script_source) = request.script_source.as_deref() {
            script::validate_script(script_source)?;
        }

        self.disconnect_workspace(&request.workspace_id).ok();

        emit_workspace_event(
            app,
            WorkspaceEvent::TransportState {
                workspace_id: request.workspace_id.clone(),
                state: TransportState::Connecting,
                message: None,
            },
        )?;

        let workspace_id = request.workspace_id.clone();
        let managed_session = spawn_serial_session(app.clone(), request).with_context(|| {
            format!("failed to connect workspace '{workspace_id}'")
        })?;

        self.sessions
            .lock()
            .map_err(|_| anyhow!("session registry lock poisoned"))?
            .insert(workspace_id, managed_session);

        Ok(())
    }

    pub fn disconnect_workspace(&self, workspace_id: &str) -> Result<()> {
        let session = self
            .sessions
            .lock()
            .map_err(|_| anyhow!("session registry lock poisoned"))?
            .remove(workspace_id);

        if let Some(session) = session {
            let _ = session.sender.send(SessionCommand::Stop);
            let _ = session.join_handle.join();
        }

        Ok(())
    }

    pub fn send_workspace_data(&self, request: SendWorkspaceDataRequest) -> Result<()> {
        let sender = self
            .sessions
            .lock()
            .map_err(|_| anyhow!("session registry lock poisoned"))?
            .get(&request.workspace_id)
            .map(|session| session.sender.clone())
            .ok_or_else(|| anyhow!("workspace '{}' is not connected", request.workspace_id))?;

        sender
            .send(SessionCommand::Write(request.payload))
            .map_err(|_| anyhow!("workspace session is no longer active"))?;

        Ok(())
    }

    pub fn update_workspace_script(
        &self,
        request: UpdateWorkspaceScriptRequest,
    ) -> Result<ScriptValidationResult> {
        if let Some(script_source) = request.script_source.as_deref() {
            script::validate_script(script_source)?;
        }

        if let Some(sender) = self
            .sessions
            .lock()
            .map_err(|_| anyhow!("session registry lock poisoned"))?
            .get(&request.workspace_id)
            .map(|session| session.sender.clone())
        {
            sender
                .send(SessionCommand::UpdateScript(request.script_source.clone()))
                .map_err(|_| anyhow!("workspace session is no longer active"))?;
        }

        Ok(ScriptValidationResult {
            ok: true,
            message: "script updated".to_string(),
        })
    }
}

pub fn emit_workspace_event(app: &AppHandle, event: WorkspaceEvent) -> Result<()> {
    app.emit(WORKSPACE_EVENT_CHANNEL, event)
        .context("failed to emit workspace event")
}

pub fn emit_script_error(app: &AppHandle, workspace_id: &str, message: String) {
    let _ = emit_workspace_event(
        app,
        WorkspaceEvent::ScriptLog {
            workspace_id: workspace_id.to_string(),
            level: ScriptLogLevel::Error,
            message,
            timestamp: now_millis(),
        },
    );
}
