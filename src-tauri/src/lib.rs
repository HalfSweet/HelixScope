mod models;
mod script;
mod state;
mod transport;

use models::{
    AppBootstrap, ConnectWorkspaceRequest, ScriptValidationResult, SendWorkspaceDataRequest,
    SerialPortDescriptor, UpdateWorkspaceScriptRequest,
};
use state::AppState;
use tauri::State;

#[tauri::command]
fn bootstrap_app_state() -> AppBootstrap {
    AppBootstrap::default()
}

#[tauri::command]
fn list_serial_ports() -> Result<Vec<SerialPortDescriptor>, String> {
    transport::serial::list_serial_ports()
        .map_err(|error| error.to_string())
}

#[tauri::command]
fn connect_workspace(
    app: tauri::AppHandle,
    state: State<'_, AppState>,
    request: ConnectWorkspaceRequest,
) -> Result<(), String> {
    state
        .connect_workspace(&app, request)
        .map_err(|error| error.to_string())
}

#[tauri::command]
fn disconnect_workspace(
    state: State<'_, AppState>,
    workspace_id: String,
) -> Result<(), String> {
    state
        .disconnect_workspace(&workspace_id)
        .map_err(|error| error.to_string())
}

#[tauri::command]
fn send_workspace_data(
    state: State<'_, AppState>,
    request: SendWorkspaceDataRequest,
) -> Result<(), String> {
    state
        .send_workspace_data(request)
        .map_err(|error| error.to_string())
}

#[tauri::command]
fn update_workspace_script(
    state: State<'_, AppState>,
    request: UpdateWorkspaceScriptRequest,
) -> Result<ScriptValidationResult, String> {
    state
        .update_workspace_script(request)
        .map_err(|error| error.to_string())
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .manage(AppState::default())
        .plugin(tauri_plugin_opener::init())
        .invoke_handler(tauri::generate_handler![
            bootstrap_app_state,
            list_serial_ports,
            connect_workspace,
            disconnect_workspace,
            send_workspace_data,
            update_workspace_script
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
