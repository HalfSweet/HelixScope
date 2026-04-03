use std::{collections::HashMap, sync::Arc};

use tauri::async_runtime::{JoinHandle, Mutex};
use tokio::sync::{mpsc, RwLock};

use crate::{
    models::{ConnectionState, TransportKind, WorkspaceSnapshot, WorkspaceTransportConfig},
    scripting::{ScriptHost, SharedScriptHost},
    transport::TransportCommand,
};

pub type SharedSession = Arc<Mutex<WorkspaceSession>>;

#[derive(Default)]
pub struct AppState {
    sessions: Mutex<HashMap<String, SharedSession>>,
}

pub struct WorkspaceSession {
    pub workspace_id: String,
    pub transport_kind: TransportKind,
    pub connection_state: ConnectionState,
    pub config: Option<WorkspaceTransportConfig>,
    pub script: SharedScriptHost,
    pub command_tx: Option<mpsc::UnboundedSender<TransportCommand>>,
    pub task_handle: Option<JoinHandle<()>>,
    pub last_error: Option<String>,
}

impl AppState {
    pub async fn get_or_create_session(&self, workspace_id: &str) -> SharedSession {
        let mut sessions = self.sessions.lock().await;
        sessions
            .entry(workspace_id.to_string())
            .or_insert_with(|| Arc::new(Mutex::new(WorkspaceSession::new(workspace_id))))
            .clone()
    }

    pub async fn snapshots(&self) -> Vec<WorkspaceSnapshot> {
        let sessions = self.sessions.lock().await;
        let session_handles: Vec<SharedSession> = sessions.values().cloned().collect();
        drop(sessions);

        let mut snapshots = Vec::with_capacity(session_handles.len());
        for session in session_handles {
            let session = session.lock().await;
            let script = session.script.read().await;
            snapshots.push(WorkspaceSnapshot {
                workspace_id: session.workspace_id.clone(),
                transport_kind: session.transport_kind.clone(),
                connection_state: session.connection_state.clone(),
                config: session.config.clone(),
                script_enabled: script.enabled(),
                has_script: script.has_script(),
                last_error: session.last_error.clone(),
            });
        }

        snapshots
    }
}

impl WorkspaceSession {
    fn new(workspace_id: &str) -> Self {
        Self {
            workspace_id: workspace_id.to_string(),
            transport_kind: TransportKind::Serial,
            connection_state: ConnectionState::Disconnected,
            config: None,
            script: ScriptHost::shared(),
            command_tx: None,
            task_handle: None,
            last_error: None,
        }
    }
}

pub async fn snapshot_from_session(session: &SharedSession) -> WorkspaceSnapshot {
    let session = session.lock().await;
    let script = session.script.read().await;
    WorkspaceSnapshot {
        workspace_id: session.workspace_id.clone(),
        transport_kind: session.transport_kind.clone(),
        connection_state: session.connection_state.clone(),
        config: session.config.clone(),
        script_enabled: script.enabled(),
        has_script: script.has_script(),
        last_error: session.last_error.clone(),
    }
}

pub async fn update_script_source(session: &SharedSession, source: String, enabled: bool) {
    let script_handle: Arc<RwLock<ScriptHost>> = {
        let session = session.lock().await;
        session.script.clone()
    };
    let mut script = script_handle.write().await;
    script.update(source, enabled);
}

