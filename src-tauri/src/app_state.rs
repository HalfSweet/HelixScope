use crate::{
    error::{AppResult, HelixScopeError},
    models::{
        build_record_metrics, encode_hex_spaced, make_text_preview, normalize_workspace_id,
        now_timestamp_ms, supported_transports, BootstrapAppStateResponse, ConnectWorkspaceRequest,
        ConnectionState, DisconnectWorkspaceResponse, RecordDirection, ScriptLogLevel,
        ScriptLogPayload, SendWorkspaceDataRequest, SendWorkspaceDataResponse, TransportConfig,
        TransportStatePayload, UpdateWorkspaceScriptRequest, WorkspaceEvent,
        WorkspaceRecordPayload, WorkspaceScriptStatus, WorkspaceSessionSummary, SAMPLE_SCRIPT,
        WORKSPACE_EVENT_CHANNEL,
    },
    scripting::{ScriptHost, ScriptInput, ScriptProcessResult},
    transport::{connect_transport, TransportEvent, TransportEventReceiver, WorkspaceTransport},
};
use std::{
    collections::HashMap,
    sync::{
        atomic::{AtomicU64, Ordering},
        Arc,
    },
};
use tauri::{AppHandle, Emitter};
use tokio::sync::RwLock;

#[derive(Default)]
pub struct AppState {
    sessions: RwLock<HashMap<String, Arc<WorkspaceSession>>>,
}

pub struct WorkspaceSession {
    workspace_id: String,
    transport_config: TransportConfig,
    transport: Arc<dyn WorkspaceTransport>,
    script_host: ScriptHost,
    state: RwLock<ConnectionState>,
    sequence: AtomicU64,
}

impl AppState {
    pub async fn bootstrap_app_state(&self) -> AppResult<BootstrapAppStateResponse> {
        let sessions = self.sessions.read().await;
        let mut active_workspaces = Vec::with_capacity(sessions.len());

        for session in sessions.values() {
            active_workspaces.push(session.summary().await);
        }

        Ok(BootstrapAppStateResponse {
            workspace_event_channel: WORKSPACE_EVENT_CHANNEL.to_string(),
            supported_transports: supported_transports(),
            active_workspaces,
            sample_script: SAMPLE_SCRIPT.to_string(),
        })
    }

    pub async fn connect_workspace(
        &self,
        app_handle: AppHandle,
        request: ConnectWorkspaceRequest,
    ) -> AppResult<WorkspaceSessionSummary> {
        let workspace_id = normalize_workspace_id(&request.workspace_id)?;
        let transport_kind = request.transport.kind();
        let script_source = request.script_source.clone();

        if let Some(existing) = self.sessions.write().await.remove(&workspace_id) {
            let _ = existing.disconnect().await;
        }

        emit_workspace_event(
            &app_handle,
            WorkspaceEvent::TransportState(TransportStatePayload {
                workspace_id: workspace_id.clone(),
                transport_kind,
                state: ConnectionState::Connecting,
                message: Some("Opening transport".to_string()),
                timestamp: now_timestamp_ms(),
            }),
        )?;

        let (sender, receiver) = tokio::sync::mpsc::unbounded_channel();
        let transport =
            match connect_transport(&workspace_id, request.transport.clone(), sender).await {
                Ok(transport) => transport,
                Err(error) => {
                    let _ = emit_workspace_event(
                        &app_handle,
                        WorkspaceEvent::TransportState(TransportStatePayload {
                            workspace_id: workspace_id.clone(),
                            transport_kind,
                            state: ConnectionState::Error,
                            message: Some(error.to_string()),
                            timestamp: now_timestamp_ms(),
                        }),
                    );
                    return Err(error);
                }
            };

        let session = Arc::new(WorkspaceSession::new(
            workspace_id.clone(),
            request.transport,
            transport,
        ));
        session.start_pipeline(app_handle.clone(), receiver);

        if script_source.is_some() {
            let _ = session
                .update_script_source(&app_handle, script_source)
                .await?;
        }

        self.sessions
            .write()
            .await
            .insert(workspace_id, Arc::clone(&session));

        Ok(session.summary().await)
    }

    pub async fn disconnect_workspace(
        &self,
        workspace_id: &str,
    ) -> AppResult<DisconnectWorkspaceResponse> {
        let workspace_id = normalize_workspace_id(workspace_id)?;
        let session = self
            .sessions
            .write()
            .await
            .remove(&workspace_id)
            .ok_or_else(|| HelixScopeError::WorkspaceNotFound(workspace_id.clone()))?;
        let transport_kind = session.transport.kind();
        session.disconnect().await?;

        Ok(DisconnectWorkspaceResponse {
            workspace_id,
            transport_kind,
            state: ConnectionState::Disconnected,
        })
    }

    pub async fn send_workspace_data(
        &self,
        app_handle: AppHandle,
        request: SendWorkspaceDataRequest,
    ) -> AppResult<SendWorkspaceDataResponse> {
        let workspace_id = normalize_workspace_id(&request.workspace_id)?;
        let session = self.get_session(&workspace_id).await?;
        let payload = request.payload.into_bytes()?;
        let timestamp = now_timestamp_ms();
        let bytes_written = session.transport.send(&payload).await?;

        session
            .emit_record(
                &app_handle,
                payload,
                timestamp,
                RecordDirection::Outgoing,
                ScriptProcessResult::passthrough(),
            )
            .await?;

        Ok(SendWorkspaceDataResponse {
            workspace_id,
            bytes_written,
            timestamp,
        })
    }

    pub async fn update_workspace_script(
        &self,
        app_handle: AppHandle,
        request: UpdateWorkspaceScriptRequest,
    ) -> AppResult<WorkspaceScriptStatus> {
        let workspace_id = normalize_workspace_id(&request.workspace_id)?;
        let session = self.get_session(&workspace_id).await?;
        session
            .update_script_source(&app_handle, request.script_source)
            .await
    }

    async fn get_session(&self, workspace_id: &str) -> AppResult<Arc<WorkspaceSession>> {
        self.sessions
            .read()
            .await
            .get(workspace_id)
            .cloned()
            .ok_or_else(|| HelixScopeError::WorkspaceNotFound(workspace_id.to_string()))
    }
}

impl WorkspaceSession {
    fn new(
        workspace_id: String,
        transport_config: TransportConfig,
        transport: Arc<dyn WorkspaceTransport>,
    ) -> Self {
        Self {
            workspace_id,
            transport_config,
            transport,
            script_host: ScriptHost::default(),
            state: RwLock::new(ConnectionState::Connecting),
            sequence: AtomicU64::new(0),
        }
    }

    fn start_pipeline(
        self: &Arc<Self>,
        app_handle: AppHandle,
        mut receiver: TransportEventReceiver,
    ) {
        let session = Arc::clone(self);
        tauri::async_runtime::spawn(async move {
            while let Some(event) = receiver.recv().await {
                if let Err(error) = session.handle_transport_event(&app_handle, event).await {
                    let _ = emit_workspace_event(
                        &app_handle,
                        WorkspaceEvent::ScriptLog(ScriptLogPayload {
                            workspace_id: session.workspace_id.clone(),
                            timestamp: now_timestamp_ms(),
                            level: ScriptLogLevel::Error,
                            message: error.to_string(),
                        }),
                    );
                }
            }
        });
    }

    async fn handle_transport_event(
        &self,
        app_handle: &AppHandle,
        event: TransportEvent,
    ) -> AppResult<()> {
        match event {
            TransportEvent::State { state, message } => {
                *self.state.write().await = state;
                emit_workspace_event(
                    app_handle,
                    WorkspaceEvent::TransportState(TransportStatePayload {
                        workspace_id: self.workspace_id.clone(),
                        transport_kind: self.transport.kind(),
                        state,
                        message,
                        timestamp: now_timestamp_ms(),
                    }),
                )
            }
            TransportEvent::Frame { bytes, timestamp } => {
                let script_result = self.script_host.process_incoming(ScriptInput {
                    workspace_id: self.workspace_id.clone(),
                    timestamp,
                    direction: RecordDirection::Incoming,
                    raw_bytes: bytes.clone(),
                    text_preview: make_text_preview(&bytes),
                    byte_count: bytes.len(),
                });

                for diagnostic in &script_result.logs {
                    emit_workspace_event(
                        app_handle,
                        WorkspaceEvent::ScriptLog(ScriptLogPayload {
                            workspace_id: self.workspace_id.clone(),
                            timestamp: now_timestamp_ms(),
                            level: diagnostic.level,
                            message: diagnostic.message.clone(),
                        }),
                    )?;
                }

                if script_result.dropped {
                    return Ok(());
                }

                self.emit_record(
                    app_handle,
                    bytes,
                    timestamp,
                    RecordDirection::Incoming,
                    script_result,
                )
                .await
            }
        }
    }

    async fn emit_record(
        &self,
        app_handle: &AppHandle,
        raw_bytes: Vec<u8>,
        timestamp: u64,
        direction: RecordDirection,
        script_result: ScriptProcessResult,
    ) -> AppResult<()> {
        let sequence = self.sequence.fetch_add(1, Ordering::Relaxed) + 1;
        let bytes = script_result.raw_bytes.unwrap_or(raw_bytes);
        let text_preview = script_result
            .text_preview
            .unwrap_or_else(|| make_text_preview(&bytes));
        let metrics = build_record_metrics(&bytes, script_result.numeric_samples);

        emit_workspace_event(
            app_handle,
            WorkspaceEvent::Record(WorkspaceRecordPayload {
                workspace_id: self.workspace_id.clone(),
                transport_kind: self.transport.kind(),
                timestamp,
                sequence,
                direction,
                raw_bytes: bytes.clone(),
                raw_hex: encode_hex_spaced(&bytes),
                text_preview,
                annotations: script_result.annotations,
                metrics,
            }),
        )
    }

    async fn disconnect(&self) -> AppResult<()> {
        self.transport.disconnect().await?;
        *self.state.write().await = ConnectionState::Disconnected;
        Ok(())
    }

    async fn summary(&self) -> WorkspaceSessionSummary {
        WorkspaceSessionSummary {
            workspace_id: self.workspace_id.clone(),
            transport_kind: self.transport.kind(),
            transport: self.transport_config.clone(),
            state: *self.state.read().await,
            script: self.script_host.status(),
        }
    }

    async fn update_script_source(
        &self,
        app_handle: &AppHandle,
        script_source: Option<String>,
    ) -> AppResult<WorkspaceScriptStatus> {
        let status = self.script_host.update_source(script_source);
        let message = status.message.clone().unwrap_or_else(|| {
            if status.enabled {
                "Workspace script updated".to_string()
            } else {
                "Workspace script cleared".to_string()
            }
        });
        let level = if status.valid {
            ScriptLogLevel::Info
        } else {
            ScriptLogLevel::Error
        };

        emit_workspace_event(
            app_handle,
            WorkspaceEvent::ScriptLog(ScriptLogPayload {
                workspace_id: self.workspace_id.clone(),
                timestamp: now_timestamp_ms(),
                level,
                message,
            }),
        )?;

        Ok(WorkspaceScriptStatus {
            workspace_id: self.workspace_id.clone(),
            status,
        })
    }
}

fn emit_workspace_event(app_handle: &AppHandle, event: WorkspaceEvent) -> AppResult<()> {
    app_handle
        .emit(WORKSPACE_EVENT_CHANNEL, event)
        .map_err(Into::into)
}
