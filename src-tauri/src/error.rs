use thiserror::Error;

pub type AppResult<T> = Result<T, HelixScopeError>;
pub type CommandResult<T> = Result<T, String>;

#[derive(Debug, Error)]
pub enum HelixScopeError {
    #[error("workspace `{0}` is not connected")]
    WorkspaceNotFound(String),
    #[error("transport `{0}` is not implemented in this milestone")]
    UnsupportedTransport(String),
    #[error("invalid request: {0}")]
    InvalidRequest(String),
    #[error("serial error: {0}")]
    Serial(String),
    #[error("event emission failed: {0}")]
    Event(String),
    #[error("internal error: {0}")]
    Internal(String),
}

impl HelixScopeError {
    pub fn into_command(self) -> String {
        self.to_string()
    }
}

impl From<std::io::Error> for HelixScopeError {
    fn from(value: std::io::Error) -> Self {
        Self::Serial(value.to_string())
    }
}

impl From<tokio_serial::Error> for HelixScopeError {
    fn from(value: tokio_serial::Error) -> Self {
        Self::Serial(value.to_string())
    }
}

impl From<serde_json::Error> for HelixScopeError {
    fn from(value: serde_json::Error) -> Self {
        Self::Internal(value.to_string())
    }
}

impl From<tauri::Error> for HelixScopeError {
    fn from(value: tauri::Error) -> Self {
        Self::Event(value.to_string())
    }
}
