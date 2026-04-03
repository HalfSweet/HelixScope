use thiserror::Error;

#[derive(Debug, Error)]
pub enum AppError {
    #[error("invalid request: {0}")]
    InvalidRequest(String),
    #[error("workspace `{0}` was not found")]
    WorkspaceNotFound(String),
    #[error("workspace `{0}` is not connected")]
    WorkspaceNotConnected(String),
    #[error("serial transport error: {0}")]
    Serial(#[from] tokio_serial::Error),
    #[error("i/o error: {0}")]
    Io(#[from] std::io::Error),
    #[error("script error: {0}")]
    Script(String),
    #[error("failed to emit workspace event: {0}")]
    Emit(String),
    #[error("task join error: {0}")]
    Join(String),
}

impl From<rquickjs::Error> for AppError {
    fn from(value: rquickjs::Error) -> Self {
        Self::Script(value.to_string())
    }
}

impl AppError {
    pub fn into_command_error(self) -> String {
        self.to_string()
    }
}
