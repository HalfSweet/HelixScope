use std::collections::HashMap;
use std::sync::Arc;

use tokio::sync::RwLock;

use crate::error::AppError;
use crate::models::{TransportConfig, TransportConnectionState, WorkspaceSnapshot};
use crate::scripting::ScriptHost;
use crate::transport::{connect_transport, TransportHandle};

#[derive(Default)]
pub struct SessionRegistry {
    sessions: RwLock<HashMap<String, Arc<WorkspaceSession>>>,
}

impl SessionRegistry {
    pub async fn get_or_create(&self, workspace_id: &str) -> Arc<WorkspaceSession> {
        if let Some(session) = self.sessions.read().await.get(workspace_id).cloned() {
            return session;
        }

        let session = Arc::new(WorkspaceSession::new(workspace_id.to_string()));
        let mut sessions = self.sessions.write().await;
        sessions
            .entry(workspace_id.to_string())
            .or_insert_with(|| session.clone())
            .clone()
    }

    pub async fn get(&self, workspace_id: &str) -> Result<Arc<WorkspaceSession>, AppError> {
        self.sessions
            .read()
            .await
            .get(workspace_id)
            .cloned()
            .ok_or_else(|| AppError::WorkspaceNotFound(workspace_id.to_string()))
    }

    pub async fn snapshots(&self) -> Vec<WorkspaceSnapshot> {
        let sessions: Vec<Arc<WorkspaceSession>> =
            self.sessions.read().await.values().cloned().collect();
        let mut snapshots = Vec::with_capacity(sessions.len());

        for session in sessions {
            snapshots.push(session.snapshot().await);
        }

        snapshots.sort_by(|left, right| left.workspace_id.cmp(&right.workspace_id));
        snapshots
    }
}

pub struct WorkspaceSession {
    workspace_id: String,
    script_host: Arc<ScriptHost>,
    inner: RwLock<WorkspaceSessionInner>,
}

struct WorkspaceSessionInner {
    transport_config: Option<TransportConfig>,
    transport: Option<TransportHandle>,
}

impl WorkspaceSession {
    fn new(workspace_id: String) -> Self {
        Self {
            workspace_id,
            script_host: Arc::new(ScriptHost::default()),
            inner: RwLock::new(WorkspaceSessionInner {
                transport_config: None,
                transport: None,
            }),
        }
    }

    pub fn script_host(&self) -> Arc<ScriptHost> {
        self.script_host.clone()
    }

    pub async fn transport_handle(&self) -> Option<TransportHandle> {
        self.inner.read().await.transport.clone()
    }

    pub async fn connect(
        self: &Arc<Self>,
        app: tauri::AppHandle,
        transport_config: TransportConfig,
    ) -> Result<WorkspaceSnapshot, AppError> {
        self.disconnect().await?;

        let handle = connect_transport(
            app,
            self.workspace_id.clone(),
            self.script_host.clone(),
            transport_config.clone(),
        )
        .await?;

        let mut inner = self.inner.write().await;
        inner.transport_config = Some(transport_config);
        inner.transport = Some(handle);
        drop(inner);

        Ok(self.snapshot().await)
    }

    pub async fn disconnect(&self) -> Result<(), AppError> {
        let transport = {
            let mut inner = self.inner.write().await;
            inner.transport.take()
        };

        if let Some(transport) = transport {
            transport.close().await?;
        }

        Ok(())
    }

    pub async fn snapshot(&self) -> WorkspaceSnapshot {
        let (transport, transport_state) = {
            let inner = self.inner.read().await;
            let transport_state = match &inner.transport {
                Some(handle) => handle.current_state().await,
                None => TransportConnectionState::Disconnected,
            };
            (inner.transport_config.clone(), transport_state)
        };

        WorkspaceSnapshot {
            workspace_id: self.workspace_id.clone(),
            transport,
            transport_state,
            has_script: self.script_host.has_script().await,
        }
    }
}
