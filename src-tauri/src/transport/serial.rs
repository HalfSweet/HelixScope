use crate::models::{
    now_millis, ConnectWorkspaceRequest, NormalizedRecord, PacketDirection, RawPacket,
    SerialConnectOptions, SerialPortDescriptor, TransportState, WorkspaceEvent,
    SERIAL_READ_CHUNK_SIZE, SERIAL_READ_TIMEOUT_MS,
};
use crate::script;
use crate::state::{emit_script_error, emit_workspace_event};
use crate::transport::{SessionCommand, SessionCommandReceiver};
use anyhow::{anyhow, Context as _, Result};
use serialport::{DataBits, FlowControl, Parity, SerialPort, StopBits};
use std::io::{ErrorKind, Read, Write};
use std::sync::mpsc::{self};
use std::thread;
use std::time::Duration;
use tauri::AppHandle;

use crate::state::ManagedSession;

pub fn list_serial_ports() -> Result<Vec<SerialPortDescriptor>> {
    let ports = serialport::available_ports().context("failed to enumerate serial ports")?;

    Ok(ports
        .into_iter()
        .map(|port| {
            let (port_type, manufacturer, product, serial_number, vendor_id, product_id) =
                match port.port_type {
                    serialport::SerialPortType::UsbPort(info) => (
                        "usb".to_string(),
                        info.manufacturer,
                        info.product,
                        info.serial_number,
                        Some(info.vid),
                        Some(info.pid),
                    ),
                    serialport::SerialPortType::BluetoothPort => (
                        "bluetooth".to_string(),
                        None,
                        None,
                        None,
                        None,
                        None,
                    ),
                    serialport::SerialPortType::PciPort => {
                        ("pci".to_string(), None, None, None, None, None)
                    }
                    serialport::SerialPortType::Unknown => {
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

pub fn spawn_serial_session(app: AppHandle, request: ConnectWorkspaceRequest) -> Result<ManagedSession> {
    let port = open_serial_port(&request.serial)?;
    let workspace_id = request.workspace_id.clone();
    let read_chunk_size = SERIAL_READ_CHUNK_SIZE;
    let mut script_source = request.script_source.clone();
    let (sender, receiver) = mpsc::channel();

    let handle = thread::Builder::new()
        .name(format!("helixscope-serial-{workspace_id}"))
        .spawn(move || run_serial_session(app, workspace_id, port, read_chunk_size, receiver, &mut script_source))
        .context("failed to spawn serial worker thread")?;

    Ok(ManagedSession {
        sender,
        join_handle: handle,
    })
}

fn run_serial_session(
    app: AppHandle,
    workspace_id: String,
    mut port: Box<dyn SerialPort>,
    read_chunk_size: usize,
    receiver: SessionCommandReceiver,
    script_source: &mut Option<String>,
) {
    let _ = emit_workspace_event(
        &app,
        WorkspaceEvent::TransportState {
            workspace_id: workspace_id.clone(),
            state: TransportState::Connected,
            message: None,
        },
    );

    let mut buffer = vec![0_u8; read_chunk_size];
    let mut stopping = false;

    while !stopping {
        while let Ok(command) = receiver.try_recv() {
            match command {
                SessionCommand::Stop => {
                    stopping = true;
                    break;
                }
                SessionCommand::Write(payload) => {
                    if let Err(error) = port.write_all(&payload).and_then(|_| port.flush()) {
                        let _ = emit_workspace_event(
                            &app,
                            WorkspaceEvent::TransportState {
                                workspace_id: workspace_id.clone(),
                                state: TransportState::Error,
                                message: Some(format!("serial write error: {error}")),
                            },
                        );
                        stopping = true;
                        break;
                    }

                    emit_record(
                        &app,
                        &workspace_id,
                        PacketDirection::Tx,
                        payload,
                        script_source.as_deref(),
                    );
                }
                SessionCommand::UpdateScript(next_script) => {
                    *script_source = next_script;
                }
            }
        }

        if stopping {
            break;
        }

        match port.read(&mut buffer) {
            Ok(size) if size > 0 => {
                emit_record(
                    &app,
                    &workspace_id,
                    PacketDirection::Rx,
                    buffer[..size].to_vec(),
                    script_source.as_deref(),
                );
            }
            Ok(_) => {}
            Err(error) if error.kind() == ErrorKind::TimedOut => {}
            Err(error) => {
                let _ = emit_workspace_event(
                    &app,
                    WorkspaceEvent::TransportState {
                        workspace_id: workspace_id.clone(),
                        state: TransportState::Error,
                        message: Some(format!("serial read error: {error}")),
                    },
                );
                break;
            }
        }
    }

    let _ = emit_workspace_event(
        &app,
        WorkspaceEvent::TransportState {
            workspace_id,
            state: TransportState::Disconnected,
            message: None,
        },
    );
}

fn emit_record(
    app: &AppHandle,
    workspace_id: &str,
    direction: PacketDirection,
    raw_bytes: Vec<u8>,
    script_source: Option<&str>,
) {
    let packet = RawPacket {
        workspace_id: workspace_id.to_string(),
        timestamp: now_millis(),
        direction,
        raw_bytes,
    };

    let record = if let Some(source) = script_source {
        match script::transform_packet(source, &packet) {
            Ok(transform) => transform.apply(&packet),
            Err(error) => {
                emit_script_error(app, workspace_id, error.to_string());
                Some(NormalizedRecord::from_packet(&packet))
            }
        }
    } else {
        Some(NormalizedRecord::from_packet(&packet))
    };

    if let Some(record) = record {
        let _ = emit_workspace_event(
            app,
            WorkspaceEvent::Record {
                workspace_id: workspace_id.to_string(),
                record,
            },
        );
    }
}

fn open_serial_port(options: &SerialConnectOptions) -> Result<Box<dyn SerialPort>> {
    let builder = serialport::new(&options.port_name, options.baud_rate)
        .data_bits(parse_data_bits(&options.data_bits)?)
        .parity(parse_parity(&options.parity)?)
        .stop_bits(parse_stop_bits(&options.stop_bits)?)
        .flow_control(parse_flow_control(&options.flow_control)?)
        .timeout(Duration::from_millis(SERIAL_READ_TIMEOUT_MS));

    builder
        .open()
        .with_context(|| format!("failed to open serial port '{}'", options.port_name))
}

fn parse_data_bits(value: &str) -> Result<DataBits> {
    match value {
        "5" => Ok(DataBits::Five),
        "6" => Ok(DataBits::Six),
        "7" => Ok(DataBits::Seven),
        "8" => Ok(DataBits::Eight),
        _ => Err(anyhow!("unsupported dataBits value '{value}'")),
    }
}

fn parse_parity(value: &str) -> Result<Parity> {
    match value.to_ascii_lowercase().as_str() {
        "none" => Ok(Parity::None),
        "odd" => Ok(Parity::Odd),
        "even" => Ok(Parity::Even),
        _ => Err(anyhow!("unsupported parity value '{value}'")),
    }
}

fn parse_stop_bits(value: &str) -> Result<StopBits> {
    match value {
        "1" => Ok(StopBits::One),
        "2" => Ok(StopBits::Two),
        _ => Err(anyhow!("unsupported stopBits value '{value}'")),
    }
}

fn parse_flow_control(value: &str) -> Result<FlowControl> {
    match value.to_ascii_lowercase().as_str() {
        "none" => Ok(FlowControl::None),
        "software" => Ok(FlowControl::Software),
        "hardware" => Ok(FlowControl::Hardware),
        _ => Err(anyhow!("unsupported flowControl value '{value}'")),
    }
}
