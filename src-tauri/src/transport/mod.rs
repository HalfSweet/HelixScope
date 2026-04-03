pub mod serial;

use tauri::{async_runtime::JoinHandle, AppHandle};
use tokio::sync::mpsc;

use crate::{
    errors::{AppError, AppResult},
    models::{ConnectWorkspaceRequest, TransportKind},
    state::SharedSession,
};

#[derive(Debug)]
pub enum TransportCommand {
    Write(Vec<u8>),
    Close,
}

pub struct TransportHandle {
    pub command_tx: mpsc::UnboundedSender<TransportCommand>,
    pub task_handle: JoinHandle<()>,
}

pub async fn spawn_transport(
    app_handle: AppHandle,
    request: ConnectWorkspaceRequest,
    session: SharedSession,
) -> AppResult<TransportHandle> {
    match request.config.kind {
        TransportKind::Serial => serial::spawn_serial_transport(app_handle, request, session).await,
        unsupported => Err(AppError::UnsupportedTransport(unsupported)),
    }
}

