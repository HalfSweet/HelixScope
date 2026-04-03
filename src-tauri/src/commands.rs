use tauri::{AppHandle, Emitter, State};

use crate::{
    errors::AppError,
    models::{
        supported_transports, AppBootstrapState, ConnectWorkspaceRequest, ConnectionState,
        DisconnectWorkspaceRequest, ScriptLogLevel, SendWorkspaceDataRequest, SerialPortDescriptor,
        UpdateWorkspaceScriptRequest, UpdateWorkspaceScriptResponse, WorkspaceEvent,
        WORKSPACE_EVENT_CHANNEL,
    },
    state::{snapshot_from_session, update_script_source, AppState, SharedSession},
    transport::{self, serial::list_ports, TransportCommand},
};

#[tauri::command]
pub async fn bootstrap_app_state(state: State<'_, AppState>) -> Result<AppBootstrapState, String> {
    Ok(AppBootstrapState {
        transports: supported_transports(),
        workspaces: state.snapshots().await,
    })
}

#[tauri::command]
pub async fn list_serial_ports() -> Result<Vec<SerialPortDescriptor>, String> {
    list_ports().map_err(|error| error.to_string())
}

#[tauri::command]
pub async fn connect_workspace(
    app_handle: AppHandle,
    state: State<'_, AppState>,
    request: ConnectWorkspaceRequest,
) -> Result<crate::models::WorkspaceSnapshot, String> {
    if request.workspace_id.trim().is_empty() {
        return Err(AppError::Validation("workspaceId is required".into()).to_string());
    }

    let session = state.get_or_create_session(&request.workspace_id).await;
    disconnect_existing(&session).await;

    {
        let mut session_guard = session.lock().await;
        session_guard.transport_kind = request.config.kind.clone();
        session_guard.connection_state = ConnectionState::Connecting;
        session_guard.config = Some(request.config.clone());
        session_guard.last_error = None;
    }

    emit_event(
        &app_handle,
        WorkspaceEvent::TransportState {
            workspace_id: request.workspace_id.clone(),
            state: ConnectionState::Connecting,
            message: Some("opening transport".into()),
        },
    );

    let handle = transport::spawn_transport(app_handle.clone(), request, session.clone())
        .await
        .map_err(|error| error.to_string())?;

    {
        let mut session_guard = session.lock().await;
        session_guard.command_tx = Some(handle.command_tx);
        session_guard.task_handle = Some(handle.task_handle);
    }

    Ok(snapshot_from_session(&session).await)
}

#[tauri::command]
pub async fn disconnect_workspace(
    app_handle: AppHandle,
    state: State<'_, AppState>,
    request: DisconnectWorkspaceRequest,
) -> Result<crate::models::WorkspaceSnapshot, String> {
    let session = state.get_or_create_session(&request.workspace_id).await;
    let had_transport = disconnect_existing(&session).await;

    if !had_transport {
        emit_event(
            &app_handle,
            WorkspaceEvent::TransportState {
                workspace_id: request.workspace_id.clone(),
                state: ConnectionState::Disconnected,
                message: Some("transport already idle".into()),
            },
        );
    }

    Ok(snapshot_from_session(&session).await)
}

#[tauri::command]
pub async fn send_workspace_data(
    app_handle: AppHandle,
    state: State<'_, AppState>,
    request: SendWorkspaceDataRequest,
) -> Result<(), String> {
    let session = state.get_or_create_session(&request.workspace_id).await;
    let command_tx = {
        let session_guard = session.lock().await;
        session_guard.command_tx.clone()
    }
    .ok_or_else(|| AppError::WorkspaceNotConnected(request.workspace_id.clone()).to_string())?;

    command_tx
        .send(TransportCommand::Write(request.payload.clone()))
        .map_err(|_| AppError::MissingTransport(request.workspace_id.clone()).to_string())?;

    let outgoing_record = crate::models::NormalizedRecord {
        workspace_id: request.workspace_id.clone(),
        timestamp_ms: current_millis(),
        direction: crate::models::DataDirection::Outgoing,
        raw_bytes: request.payload.clone(),
        annotations: Vec::new(),
        text_preview: Some(String::from_utf8_lossy(&request.payload).to_string()),
        metrics: crate::models::RecordMetrics {
            byte_length: request.payload.len(),
            numeric_sample: request.payload.first().map(|value| *value as f64),
        },
    };
    emit_event(
        &app_handle,
        WorkspaceEvent::Record {
            workspace_id: request.workspace_id,
            record: outgoing_record,
        },
    );

    Ok(())
}

#[tauri::command]
pub async fn update_workspace_script(
    app_handle: AppHandle,
    state: State<'_, AppState>,
    request: UpdateWorkspaceScriptRequest,
) -> Result<UpdateWorkspaceScriptResponse, String> {
    let session = state.get_or_create_session(&request.workspace_id).await;
    let enabled = request.enabled.unwrap_or(true);
    update_script_source(&session, request.source.clone(), enabled).await;

    emit_event(
        &app_handle,
        WorkspaceEvent::ScriptLog {
            workspace_id: request.workspace_id.clone(),
            level: ScriptLogLevel::Info,
            message: if request.source.trim().is_empty() {
                "script cleared".into()
            } else {
                "script updated".into()
            },
            timestamp_ms: current_millis(),
        },
    );

    Ok(UpdateWorkspaceScriptResponse {
        workspace_id: request.workspace_id,
        enabled,
        has_script: !request.source.trim().is_empty(),
    })
}

async fn disconnect_existing(session: &SharedSession) -> bool {
    let (command_tx, task_handle) = {
        let mut session_guard = session.lock().await;
        session_guard.connection_state = ConnectionState::Disconnected;
        (
            session_guard.command_tx.take(),
            session_guard.task_handle.take(),
        )
    };

    let had_transport = command_tx.is_some() || task_handle.is_some();

    if let Some(command_tx) = command_tx {
        let _ = command_tx.send(TransportCommand::Close);
    }

    if let Some(task_handle) = task_handle {
        tauri::async_runtime::spawn(async move {
            let _ = task_handle.await;
        });
    }

    had_transport
}

fn emit_event(app_handle: &AppHandle, event: WorkspaceEvent) {
    let _ = app_handle.emit(WORKSPACE_EVENT_CHANNEL, event);
}

fn current_millis() -> u64 {
    use std::time::{SystemTime, UNIX_EPOCH};

    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|duration| duration.as_millis() as u64)
        .unwrap_or_default()
}
