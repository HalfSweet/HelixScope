use crate::error::AppError;
use crate::events::emit_workspace_event_lossy;
use crate::models::{
    now_timestamp_ms, BootstrapAppStateResponse, ConnectWorkspaceRequest,
    DisconnectWorkspaceRequest, ScriptLogLevel, ScriptLogPayload, SendWorkspaceDataRequest,
    UpdateWorkspaceScriptRequest, WorkspaceEventPayload, WorkspaceSnapshot,
};
use crate::scripting::ScriptUpdateResult;
use crate::state::SessionRegistry;
use crate::transport::serial;

type CommandResult<T> = Result<T, String>;

#[tauri::command]
pub async fn bootstrap_app_state(
    state: tauri::State<'_, SessionRegistry>,
) -> CommandResult<BootstrapAppStateResponse> {
    Ok(BootstrapAppStateResponse::new(state.snapshots().await))
}

#[tauri::command]
pub async fn list_serial_ports() -> CommandResult<Vec<crate::models::SerialPortDescriptor>> {
    serial::list_ports().map_err(AppError::into_command_error)
}

#[tauri::command]
pub async fn connect_workspace(
    app: tauri::AppHandle,
    state: tauri::State<'_, SessionRegistry>,
    request: ConnectWorkspaceRequest,
) -> CommandResult<WorkspaceSnapshot> {
    let workspace_id = request.workspace_id.trim();
    if workspace_id.is_empty() {
        return Err(
            AppError::InvalidRequest("workspaceId must not be empty".to_string())
                .into_command_error(),
        );
    }

    let session = state.get_or_create(workspace_id).await;
    session
        .connect(app, request.transport)
        .await
        .map_err(AppError::into_command_error)
}

#[tauri::command]
pub async fn disconnect_workspace(
    state: tauri::State<'_, SessionRegistry>,
    request: DisconnectWorkspaceRequest,
) -> CommandResult<WorkspaceSnapshot> {
    let session = state.get_or_create(request.workspace_id.trim()).await;
    session
        .disconnect()
        .await
        .map_err(AppError::into_command_error)?;
    Ok(session.snapshot().await)
}

#[tauri::command]
pub async fn send_workspace_data(
    state: tauri::State<'_, SessionRegistry>,
    request: SendWorkspaceDataRequest,
) -> CommandResult<()> {
    let session = state
        .get(request.workspace_id.trim())
        .await
        .map_err(AppError::into_command_error)?;
    let Some(handle) = session.transport_handle().await else {
        return Err(AppError::WorkspaceNotConnected(request.workspace_id).into_command_error());
    };

    handle
        .send(request.data)
        .await
        .map_err(AppError::into_command_error)
}

#[tauri::command]
pub async fn update_workspace_script(
    app: tauri::AppHandle,
    state: tauri::State<'_, SessionRegistry>,
    request: UpdateWorkspaceScriptRequest,
) -> CommandResult<WorkspaceSnapshot> {
    let workspace_id = request.workspace_id.trim();
    if workspace_id.is_empty() {
        return Err(
            AppError::InvalidRequest("workspaceId must not be empty".to_string())
                .into_command_error(),
        );
    }

    let session = state.get_or_create(workspace_id).await;
    match session
        .script_host()
        .update_source(request.script_source)
        .await
    {
        Ok(result) => {
            let message = match result {
                ScriptUpdateResult::Updated => "Workspace script updated",
                ScriptUpdateResult::Cleared => "Workspace script cleared",
            };

            emit_workspace_event_lossy(
                &app,
                &WorkspaceEventPayload::ScriptLog(ScriptLogPayload {
                    workspace_id: workspace_id.to_string(),
                    timestamp: now_timestamp_ms(),
                    level: ScriptLogLevel::Info,
                    message: message.to_string(),
                }),
            );

            Ok(session.snapshot().await)
        }
        Err(error) => {
            emit_workspace_event_lossy(
                &app,
                &WorkspaceEventPayload::ScriptLog(ScriptLogPayload {
                    workspace_id: workspace_id.to_string(),
                    timestamp: now_timestamp_ms(),
                    level: ScriptLogLevel::Error,
                    message: error.to_string(),
                }),
            );
            Err(error.into_command_error())
        }
    }
}
