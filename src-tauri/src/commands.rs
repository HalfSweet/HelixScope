use crate::{
    app_state::AppState,
    error::CommandResult,
    models::{
        BootstrapAppStateResponse, ConnectWorkspaceRequest, DisconnectWorkspaceRequest,
        DisconnectWorkspaceResponse, SendWorkspaceDataRequest, SendWorkspaceDataResponse,
        SerialPortDescriptor, UpdateWorkspaceScriptRequest, WorkspaceScriptStatus,
        WorkspaceSessionSummary,
    },
    transport::serial,
};
use tauri::{AppHandle, State};

#[tauri::command]
pub async fn bootstrap_app_state(
    state: State<'_, AppState>,
) -> CommandResult<BootstrapAppStateResponse> {
    state
        .bootstrap_app_state()
        .await
        .map_err(|error| error.into_command())
}

#[tauri::command]
pub async fn list_serial_ports() -> CommandResult<Vec<SerialPortDescriptor>> {
    serial::list_serial_ports().map_err(|error| error.into_command())
}

#[tauri::command]
pub async fn connect_workspace(
    app_handle: AppHandle,
    state: State<'_, AppState>,
    request: ConnectWorkspaceRequest,
) -> CommandResult<WorkspaceSessionSummary> {
    state
        .connect_workspace(app_handle, request)
        .await
        .map_err(|error| error.into_command())
}

#[tauri::command]
pub async fn disconnect_workspace(
    state: State<'_, AppState>,
    request: DisconnectWorkspaceRequest,
) -> CommandResult<DisconnectWorkspaceResponse> {
    state
        .disconnect_workspace(&request.workspace_id)
        .await
        .map_err(|error| error.into_command())
}

#[tauri::command]
pub async fn send_workspace_data(
    app_handle: AppHandle,
    state: State<'_, AppState>,
    request: SendWorkspaceDataRequest,
) -> CommandResult<SendWorkspaceDataResponse> {
    state
        .send_workspace_data(app_handle, request)
        .await
        .map_err(|error| error.into_command())
}

#[tauri::command]
pub async fn update_workspace_script(
    app_handle: AppHandle,
    state: State<'_, AppState>,
    request: UpdateWorkspaceScriptRequest,
) -> CommandResult<WorkspaceScriptStatus> {
    state
        .update_workspace_script(app_handle, request)
        .await
        .map_err(|error| error.into_command())
}
