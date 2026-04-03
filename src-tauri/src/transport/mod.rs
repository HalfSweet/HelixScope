pub mod serial;

use crate::{
    error::{AppResult, HelixScopeError},
    models::{ConnectionState, TransportConfig, TransportKind},
};
use async_trait::async_trait;
use std::sync::Arc;
use tokio::sync::mpsc;

pub type TransportEventSender = mpsc::UnboundedSender<TransportEvent>;
pub type TransportEventReceiver = mpsc::UnboundedReceiver<TransportEvent>;

#[derive(Debug)]
pub enum TransportEvent {
    State {
        state: ConnectionState,
        message: Option<String>,
    },
    Frame {
        bytes: Vec<u8>,
        timestamp: u64,
    },
}

#[async_trait]
pub trait WorkspaceTransport: Send + Sync {
    fn kind(&self) -> TransportKind;
    async fn send(&self, bytes: &[u8]) -> AppResult<usize>;
    async fn disconnect(&self) -> AppResult<()>;
}

pub async fn connect_transport(
    workspace_id: &str,
    config: TransportConfig,
    events: TransportEventSender,
) -> AppResult<Arc<dyn WorkspaceTransport>> {
    match config {
        TransportConfig::Serial(serial) => {
            serial::SerialTransport::connect(workspace_id.to_string(), serial, events)
                .await
                .map(|transport| transport as Arc<dyn WorkspaceTransport>)
        }
        other => Err(HelixScopeError::UnsupportedTransport(
            other.kind().as_str().to_string(),
        )),
    }
}
