use crate::{
    error::{AppResult, HelixScopeError},
    models::{
        now_timestamp_ms, ConnectionState, SerialDataBits, SerialFlowControl, SerialParity,
        SerialPortDescriptor, SerialPortTypeLabel, SerialStopBits, SerialTransportConfig,
        TransportKind,
    },
    transport::{TransportEvent, TransportEventSender, WorkspaceTransport},
};
use async_trait::async_trait;
use std::sync::Arc;
use tauri::async_runtime::JoinHandle;
use tokio::{
    io::{split, AsyncReadExt, AsyncWriteExt, ReadHalf, WriteHalf},
    sync::Mutex,
};
use tokio_serial::{
    available_ports, DataBits, FlowControl, Parity, SerialPortBuilderExt, SerialPortType,
    SerialStream, StopBits,
};

pub struct SerialTransport {
    config: SerialTransportConfig,
    events: TransportEventSender,
    writer: Mutex<WriteHalf<SerialStream>>,
    read_task: Mutex<Option<JoinHandle<()>>>,
}

impl SerialTransport {
    pub async fn connect(
        workspace_id: String,
        config: SerialTransportConfig,
        events: TransportEventSender,
    ) -> AppResult<Arc<Self>> {
        if config.port_name.trim().is_empty() {
            return Err(HelixScopeError::InvalidRequest(
                "transport.portName must not be empty".to_string(),
            ));
        }

        let builder = tokio_serial::new(config.port_name.clone(), config.baud_rate)
            .data_bits(DataBits::from(config.data_bits))
            .parity(Parity::from(config.parity))
            .stop_bits(StopBits::from(config.stop_bits))
            .flow_control(FlowControl::from(config.flow_control));
        let mut port = builder.open_native_async()?;

        #[cfg(unix)]
        {
            let _ = port.set_exclusive(false);
        }

        let (reader, writer) = split(port);
        let transport = Arc::new(Self {
            config: config.clone(),
            events: events.clone(),
            writer: Mutex::new(writer),
            read_task: Mutex::new(None),
        });

        let read_task = spawn_read_loop(workspace_id, config, events, reader);
        *transport.read_task.lock().await = Some(read_task);

        Ok(transport)
    }
}

#[async_trait]
impl WorkspaceTransport for SerialTransport {
    fn kind(&self) -> TransportKind {
        TransportKind::Serial
    }

    async fn send(&self, bytes: &[u8]) -> AppResult<usize> {
        let mut writer = self.writer.lock().await;
        writer.write_all(bytes).await?;
        writer.flush().await?;
        Ok(bytes.len())
    }

    async fn disconnect(&self) -> AppResult<()> {
        if let Some(read_task) = self.read_task.lock().await.take() {
            read_task.abort();
        }

        let mut writer = self.writer.lock().await;
        let _ = writer.flush().await;
        let _ = writer.shutdown().await;
        drop(writer);

        let _ = self.events.send(TransportEvent::State {
            state: ConnectionState::Disconnected,
            message: Some(format!("Disconnected from {}", self.config.port_name)),
        });

        Ok(())
    }
}

pub fn list_serial_ports() -> AppResult<Vec<SerialPortDescriptor>> {
    let ports = available_ports().map_err(|error| HelixScopeError::Serial(error.to_string()))?;
    Ok(ports
        .into_iter()
        .map(|port| {
            let (port_type, manufacturer, product, serial_number, vendor_id, product_id) =
                match port.port_type {
                    SerialPortType::UsbPort(info) => (
                        SerialPortTypeLabel::Usb,
                        info.manufacturer,
                        info.product,
                        info.serial_number,
                        Some(info.vid),
                        Some(info.pid),
                    ),
                    SerialPortType::BluetoothPort => {
                        (SerialPortTypeLabel::Bluetooth, None, None, None, None, None)
                    }
                    SerialPortType::PciPort => {
                        (SerialPortTypeLabel::Pci, None, None, None, None, None)
                    }
                    SerialPortType::Unknown => {
                        (SerialPortTypeLabel::Unknown, None, None, None, None, None)
                    }
                };

            SerialPortDescriptor {
                display_name: port.port_name.clone(),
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

fn spawn_read_loop(
    workspace_id: String,
    config: SerialTransportConfig,
    events: TransportEventSender,
    mut reader: ReadHalf<SerialStream>,
) -> JoinHandle<()> {
    tauri::async_runtime::spawn(async move {
        let _ = events.send(TransportEvent::State {
            state: ConnectionState::Connected,
            message: Some(format!(
                "Connected workspace `{workspace_id}` to {} at {} baud",
                config.port_name, config.baud_rate
            )),
        });

        let mut buffer = vec![0_u8; config.normalized_chunk_size()];
        loop {
            match reader.read(&mut buffer).await {
                Ok(0) => {
                    let _ = events.send(TransportEvent::State {
                        state: ConnectionState::Disconnected,
                        message: Some(format!("Serial device {} closed", config.port_name)),
                    });
                    break;
                }
                Ok(read_count) => {
                    let _ = events.send(TransportEvent::Frame {
                        bytes: buffer[..read_count].to_vec(),
                        timestamp: now_timestamp_ms(),
                    });
                }
                Err(error) => {
                    let _ = events.send(TransportEvent::State {
                        state: ConnectionState::Error,
                        message: Some(format!(
                            "Serial read error on {}: {error}",
                            config.port_name
                        )),
                    });
                    break;
                }
            }
        }
    })
}

impl From<SerialDataBits> for DataBits {
    fn from(value: SerialDataBits) -> Self {
        match value {
            SerialDataBits::Five => Self::Five,
            SerialDataBits::Six => Self::Six,
            SerialDataBits::Seven => Self::Seven,
            SerialDataBits::Eight => Self::Eight,
        }
    }
}

impl From<SerialParity> for Parity {
    fn from(value: SerialParity) -> Self {
        match value {
            SerialParity::None => Self::None,
            SerialParity::Odd => Self::Odd,
            SerialParity::Even => Self::Even,
        }
    }
}

impl From<SerialStopBits> for StopBits {
    fn from(value: SerialStopBits) -> Self {
        match value {
            SerialStopBits::One => Self::One,
            SerialStopBits::Two => Self::Two,
        }
    }
}

impl From<SerialFlowControl> for FlowControl {
    fn from(value: SerialFlowControl) -> Self {
        match value {
            SerialFlowControl::None => Self::None,
            SerialFlowControl::Software => Self::Software,
            SerialFlowControl::Hardware => Self::Hardware,
        }
    }
}
