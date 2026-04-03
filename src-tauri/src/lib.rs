mod app_state;
mod commands;
mod error;
mod models;
mod scripting;
mod transport;

use app_state::AppState;
use commands::{
    bootstrap_app_state, connect_workspace, disconnect_workspace, list_serial_ports,
    send_workspace_data, update_workspace_script,
};

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let result = tauri::Builder::default()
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
        .run(tauri::generate_context!());

    if let Err(error) = result {
        eprintln!("error while running tauri application: {error}");
    }
}
