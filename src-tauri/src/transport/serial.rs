use std::time::{SystemTime, UNIX_EPOCH};

use tauri::{async_runtime, AppHandle, Emitter};
use tokio::{
    io::{AsyncReadExt, AsyncWriteExt},
    sync::mpsc,
};
use tokio_serial::{
    available_ports, DataBits, FlowControl, Parity, SerialPortBuilderExt, SerialPortType, StopBits,
};

use crate::{
    errors::{AppError, AppResult},
    models::{
        ConnectionState, ConnectWorkspaceRequest, DataDirection, ScriptLogLevel, SerialPortDescriptor,
        WorkspaceEvent, WORKSPACE_EVENT_CHANNEL,
    },
    scripting::{process_packet, ScriptPacket},
    state::SharedSession,
    transport::{TransportCommand, TransportHandle},
};

pub fn list_ports() -> AppResult<Vec<SerialPortDescriptor>> {
    let ports = available_ports().map_err(|error| AppError::Transport(error.to_string()))?;
    Ok(ports
        .into_iter()
        .map(|port| {
            let (port_type, manufacturer, product, serial_number, vendor_id, product_id) =
                match port.port_type {
                    SerialPortType::UsbPort(info) => (
                        "usb".to_string(),
                        info.manufacturer,
                        info.product,
                        info.serial_number,
                        Some(info.vid),
                        Some(info.pid),
                    ),
                    SerialPortType::BluetoothPort => (
                        "bluetooth".to_string(),
                        None,
                        None,
                        None,
                        None,
                        None,
                    ),
                    SerialPortType::PciPort => ("pci".to_string(), None, None, None, None, None),
                    SerialPortType::Unknown => ("unknown".to_string(), None, None, None, None, None),
                };

            SerialPortDescriptor {
                port_name: port.port_name,
                port_type,
                manufacturer,
                product,
                serial_number,
                vendor_id,
                product_id,
            }
        })
        .collect())
}

pub async fn spawn_serial_transport(
    app_handle: AppHandle,
    request: ConnectWorkspaceRequest,
    session: SharedSession,
) -> AppResult<TransportHandle> {
    let serial = request
        .config
        .serial
        .clone()
        .ok_or_else(|| AppError::Validation("serial config is required".into()))?;
    let workspace_id = request.workspace_id.clone();

    let mut builder = tokio_serial::new(serial.port_name.clone(), serial.baud_rate);
    builder = builder
        .data_bits(parse_data_bits(serial.data_bits)?)
        .parity(parse_parity(serial.parity.as_deref()))
        .stop_bits(parse_stop_bits(serial.stop_bits.as_deref()))
        .flow_control(parse_flow_control(serial.flow_control.as_deref()));

    let mut port = builder
        .open_native_async()
        .map_err(|error| AppError::Transport(error.to_string()))?;

    #[cfg(unix)]
    {
        let _ = port.set_exclusive(false);
    }

    let (command_tx, mut command_rx) = mpsc::unbounded_channel::<TransportCommand>();

    {
        let mut session = session.lock().await;
        session.connection_state = ConnectionState::Connected;
        session.last_error = None;
    }
    emit_event(
        &app_handle,
        WorkspaceEvent::TransportState {
            workspace_id: workspace_id.clone(),
            state: ConnectionState::Connected,
            message: Some(format!("connected to {}", serial.port_name)),
        },
    );

    let task_handle = async_runtime::spawn(async move {
        let mut buffer = vec![0_u8; 4096];

        loop {
            tokio::select! {
                Some(command) = command_rx.recv() => {
                    match command {
                        TransportCommand::Write(payload) => {
                            if let Err(error) = port.write_all(&payload).await {
                                emit_script_log(
                                    &app_handle,
                                    &workspace_id,
                                    ScriptLogLevel::Error,
                                    format!("serial write failed: {error}"),
                                );
                                update_session_error(&session, error.to_string()).await;
                                emit_event(
                                    &app_handle,
                                    WorkspaceEvent::TransportState {
                                        workspace_id: workspace_id.clone(),
                                        state: ConnectionState::Error,
                                        message: Some(error.to_string()),
                                    },
                                );
                                break;
                            }
                        }
                        TransportCommand::Close => {
                            break;
                        }
                    }
                }
                read_result = port.read(&mut buffer) => {
                    match read_result {
                        Ok(0) => {}
                        Ok(read_size) => {
                            let packet = ScriptPacket {
                                workspace_id: workspace_id.clone(),
                                timestamp_ms: now_millis(),
                                direction: DataDirection::Incoming,
                                raw_bytes: buffer[..read_size].to_vec(),
                            };
                            let script_handle = {
                                let session = session.lock().await;
                                session.script.clone()
                            };
                            let processed = process_packet(&script_handle, packet).await;
                            for message in processed.logs {
                                emit_script_log(&app_handle, &workspace_id, ScriptLogLevel::Info, message);
                            }
                            if let Some(record) = processed.record {
                                emit_event(
                                    &app_handle,
                                    WorkspaceEvent::Record {
                                        workspace_id: workspace_id.clone(),
                                        record,
                                    },
                                );
                            }
                        }
                        Err(error) => {
                            emit_script_log(
                                &app_handle,
                                &workspace_id,
                                ScriptLogLevel::Error,
                                format!("serial read failed: {error}"),
                            );
                            update_session_error(&session, error.to_string()).await;
                            emit_event(
                                &app_handle,
                                WorkspaceEvent::TransportState {
                                    workspace_id: workspace_id.clone(),
                                    state: ConnectionState::Error,
                                    message: Some(error.to_string()),
                                },
                            );
                            break;
                        }
                    }
                }
            }
        }

        {
            let mut session = session.lock().await;
            session.connection_state = ConnectionState::Disconnected;
            session.command_tx = None;
            session.task_handle = None;
        }
        emit_event(
            &app_handle,
            WorkspaceEvent::TransportState {
                workspace_id,
                state: ConnectionState::Disconnected,
                message: Some("transport closed".into()),
            },
        );
    });

    Ok(TransportHandle {
        command_tx,
        task_handle,
    })
}

fn emit_script_log(
    app_handle: &AppHandle,
    workspace_id: &str,
    level: ScriptLogLevel,
    message: String,
) {
    emit_event(
        app_handle,
        WorkspaceEvent::ScriptLog {
            workspace_id: workspace_id.to_string(),
            level,
            message,
            timestamp_ms: now_millis(),
        },
    );
}

fn emit_event(app_handle: &AppHandle, event: WorkspaceEvent) {
    let _ = app_handle.emit(WORKSPACE_EVENT_CHANNEL, event);
}

async fn update_session_error(session: &SharedSession, error: String) {
    let mut session = session.lock().await;
    session.connection_state = ConnectionState::Error;
    session.last_error = Some(error);
}

fn parse_data_bits(data_bits: Option<u8>) -> AppResult<DataBits> {
    match data_bits.unwrap_or(8) {
        5 => Ok(DataBits::Five),
        6 => Ok(DataBits::Six),
        7 => Ok(DataBits::Seven),
        8 => Ok(DataBits::Eight),
        value => Err(AppError::Validation(format!("unsupported data bits: {value}"))),
    }
}

fn parse_parity(value: Option<&str>) -> Parity {
    match value.unwrap_or("none").to_ascii_lowercase().as_str() {
        "odd" => Parity::Odd,
        "even" => Parity::Even,
        _ => Parity::None,
    }
}

fn parse_stop_bits(value: Option<&str>) -> StopBits {
    match value.unwrap_or("one").to_ascii_lowercase().as_str() {
        "two" | "2" => StopBits::Two,
        _ => StopBits::One,
    }
}

fn parse_flow_control(value: Option<&str>) -> FlowControl {
    match value.unwrap_or("none").to_ascii_lowercase().as_str() {
        "hardware" => FlowControl::Hardware,
        "software" => FlowControl::Software,
        _ => FlowControl::None,
    }
}

fn now_millis() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|duration| duration.as_millis() as u64)
        .unwrap_or_default()
}
