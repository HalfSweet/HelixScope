pub mod serial;

use std::sync::Arc;

use tokio::sync::{mpsc, watch, Mutex, RwLock};
use tokio::task::JoinHandle;

use crate::error::AppError;
use crate::models::{TransportConfig, TransportConnectionState};
use crate::scripting::ScriptHost;

#[derive(Clone)]
pub struct TransportHandle {
    write_tx: mpsc::Sender<Vec<u8>>,
    shutdown_tx: watch::Sender<bool>,
    state: Arc<RwLock<TransportConnectionState>>,
    task: Arc<Mutex<Option<JoinHandle<()>>>>,
}

impl TransportHandle {
    pub fn new(
        write_tx: mpsc::Sender<Vec<u8>>,
        shutdown_tx: watch::Sender<bool>,
        state: Arc<RwLock<TransportConnectionState>>,
        task: JoinHandle<()>,
    ) -> Self {
        Self {
            write_tx,
            shutdown_tx,
            state,
            task: Arc::new(Mutex::new(Some(task))),
        }
    }

    pub async fn send(&self, data: Vec<u8>) -> Result<(), AppError> {
        self.write_tx.send(data).await.map_err(|_| {
            AppError::WorkspaceNotConnected("transport worker is not running".to_string())
        })
    }

    pub async fn close(&self) -> Result<(), AppError> {
        let _ = self.shutdown_tx.send(true);

        if let Some(task) = self.task.lock().await.take() {
            task.await
                .map_err(|error| AppError::Join(error.to_string()))?;
        }

        Ok(())
    }

    pub async fn current_state(&self) -> TransportConnectionState {
        *self.state.read().await
    }
}

pub async fn connect_transport(
    app: tauri::AppHandle,
    workspace_id: String,
    script_host: Arc<ScriptHost>,
    transport_config: TransportConfig,
) -> Result<TransportHandle, AppError> {
    match transport_config {
        TransportConfig::Serial(config) => {
            serial::connect(app, workspace_id, script_host, config).await
        }
    }
}
