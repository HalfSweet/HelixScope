mod commands;
mod error;
mod events;
mod models;
mod scripting;
mod state;
mod transport;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let app = tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .manage(state::SessionRegistry::default())
        .invoke_handler(tauri::generate_handler![
            commands::bootstrap_app_state,
            commands::list_serial_ports,
            commands::connect_workspace,
            commands::disconnect_workspace,
            commands::send_workspace_data,
            commands::update_workspace_script
        ]);

    if let Err(error) = app.run(tauri::generate_context!()) {
        eprintln!("failed to run HelixScope backend: {error}");
    }
}
