use std::sync::Arc;

use tokio::io::{AsyncReadExt, AsyncWriteExt};
use tokio::sync::{mpsc, watch, RwLock};
use tokio::task::JoinHandle;
use tokio_serial::{
    available_ports, DataBits, FlowControl, Parity, SerialPortBuilderExt, SerialPortType, StopBits,
};

use crate::error::AppError;
use crate::events::emit_workspace_event_lossy;
use crate::models::{
    now_timestamp_ms, RecordDirection, ScriptLogLevel, ScriptLogPayload, SerialDataBits,
    SerialFlowControl, SerialParity, SerialPortDescriptor, SerialStopBits, SerialTransportConfig,
    TransportConfig, TransportConnectionState, TransportKind, TransportStatePayload,
    WorkspaceEventPayload,
};
use crate::scripting::ScriptHost;
use crate::transport::TransportHandle;

const READ_BUFFER_SIZE: usize = 4096;

pub fn list_ports() -> Result<Vec<SerialPortDescriptor>, AppError> {
    let ports = available_ports()?;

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
                    SerialPortType::BluetoothPort => {
                        ("bluetooth".to_string(), None, None, None, None, None)
                    }
                    SerialPortType::PciPort => ("pci".to_string(), None, None, None, None, None),
                    SerialPortType::Unknown => {
                        ("unknown".to_string(), None, None, None, None, None)
                    }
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

pub async fn connect(
    app: tauri::AppHandle,
    workspace_id: String,
    script_host: Arc<ScriptHost>,
    config: SerialTransportConfig,
) -> Result<TransportHandle, AppError> {
    emit_workspace_event_lossy(
        &app,
        &WorkspaceEventPayload::TransportState(TransportStatePayload {
            workspace_id: workspace_id.clone(),
            transport: Some(TransportKind::Serial),
            state: TransportConnectionState::Connecting,
            message: Some(format!("Opening serial port {}", config.port_name)),
        }),
    );

    let builder = tokio_serial::new(config.port_name.clone(), config.baud_rate)
        .data_bits(map_data_bits(config.data_bits))
        .parity(map_parity(config.parity))
        .stop_bits(map_stop_bits(config.stop_bits))
        .flow_control(map_flow_control(config.flow_control));

    let mut stream = builder.open_native_async()?;
    let (write_tx, mut write_rx) = mpsc::channel::<Vec<u8>>(128);
    let (shutdown_tx, mut shutdown_rx) = watch::channel(false);
    let state = Arc::new(RwLock::new(TransportConnectionState::Connected));
    let task_state = state.clone();
    let task_app = app.clone();
    let task_workspace_id = workspace_id.clone();
    let task_script_host = script_host.clone();

    emit_workspace_event_lossy(
        &app,
        &WorkspaceEventPayload::TransportState(TransportStatePayload {
            workspace_id: workspace_id.clone(),
            transport: Some(TransportKind::Serial),
            state: TransportConnectionState::Connected,
            message: Some(format!("Connected to serial port {}", config.port_name)),
        }),
    );

    let task: JoinHandle<()> = tokio::spawn(async move {
        let mut read_buffer = [0_u8; READ_BUFFER_SIZE];

        loop {
            tokio::select! {
                changed = shutdown_rx.changed() => {
                    if changed.is_err() || *shutdown_rx.borrow() {
                        break;
                    }
                }
                maybe_data = write_rx.recv() => {
                    let Some(data) = maybe_data else {
                        break;
                    };

                    if let Err(error) = stream.write_all(&data).await {
                        emit_transport_error(&task_app, &task_workspace_id, error.to_string());
                        break;
                    }

                    let timestamp = now_timestamp_ms();
                    match task_script_host
                        .process_record(&task_workspace_id, TransportKind::Serial, RecordDirection::Outgoing, data, timestamp)
                        .await
                    {
                        Ok(Some(record)) => emit_workspace_event_lossy(
                            &task_app,
                            &WorkspaceEventPayload::Record(record),
                        ),
                        Ok(None) => {}
                        Err(error) => emit_script_error(&task_app, &task_workspace_id, error.to_string()),
                    }
                }
                read_result = stream.read(&mut read_buffer) => {
                    match read_result {
                        Ok(0) => break,
                        Ok(size) => {
                            let timestamp = now_timestamp_ms();
                            let data = read_buffer[..size].to_vec();

                            match task_script_host
                                .process_record(&task_workspace_id, TransportKind::Serial, RecordDirection::Incoming, data, timestamp)
                                .await
                            {
                                Ok(Some(record)) => emit_workspace_event_lossy(
                                    &task_app,
                                    &WorkspaceEventPayload::Record(record),
                                ),
                                Ok(None) => {}
                                Err(error) => emit_script_error(&task_app, &task_workspace_id, error.to_string()),
                            }
                        }
                        Err(error) => {
                            emit_transport_error(&task_app, &task_workspace_id, error.to_string());
                            break;
                        }
                    }
                }
            }
        }

        *task_state.write().await = TransportConnectionState::Disconnected;
        emit_workspace_event_lossy(
            &task_app,
            &WorkspaceEventPayload::TransportState(TransportStatePayload {
                workspace_id: task_workspace_id,
                transport: Some(TransportKind::Serial),
                state: TransportConnectionState::Disconnected,
                message: Some("Serial transport disconnected".to_string()),
            }),
        );
    });

    Ok(TransportHandle::new(write_tx, shutdown_tx, state, task))
}

fn emit_transport_error(app: &tauri::AppHandle, workspace_id: &str, message: String) {
    emit_workspace_event_lossy(
        app,
        &WorkspaceEventPayload::TransportState(TransportStatePayload {
            workspace_id: workspace_id.to_string(),
            transport: Some(TransportKind::Serial),
            state: TransportConnectionState::Error,
            message: Some(message),
        }),
    );
}

fn emit_script_error(app: &tauri::AppHandle, workspace_id: &str, message: String) {
    emit_workspace_event_lossy(
        app,
        &WorkspaceEventPayload::ScriptLog(ScriptLogPayload {
            workspace_id: workspace_id.to_string(),
            timestamp: now_timestamp_ms(),
            level: ScriptLogLevel::Error,
            message,
        }),
    );
}

fn map_data_bits(value: SerialDataBits) -> DataBits {
    match value {
        SerialDataBits::Five => DataBits::Five,
        SerialDataBits::Six => DataBits::Six,
        SerialDataBits::Seven => DataBits::Seven,
        SerialDataBits::Eight => DataBits::Eight,
    }
}

fn map_parity(value: SerialParity) -> Parity {
    match value {
        SerialParity::None => Parity::None,
        SerialParity::Odd => Parity::Odd,
        SerialParity::Even => Parity::Even,
    }
}

fn map_stop_bits(value: SerialStopBits) -> StopBits {
    match value {
        SerialStopBits::One => StopBits::One,
        SerialStopBits::Two => StopBits::Two,
    }
}

fn map_flow_control(value: SerialFlowControl) -> FlowControl {
    match value {
        SerialFlowControl::None => FlowControl::None,
        SerialFlowControl::Software => FlowControl::Software,
        SerialFlowControl::Hardware => FlowControl::Hardware,
    }
}

#[allow(dead_code)]
fn _transport_config(config: SerialTransportConfig) -> TransportConfig {
    TransportConfig::Serial(config)
}
