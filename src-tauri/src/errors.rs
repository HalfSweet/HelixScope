use crate::models::TransportKind;

pub type AppResult<T> = Result<T, AppError>;

#[derive(Debug, thiserror::Error)]
pub enum AppError {
    #[error("workspace `{0}` is not connected")]
    WorkspaceNotConnected(String),
    #[error("workspace `{0}` has no active transport task")]
    MissingTransport(String),
    #[error("transport `{0:?}` is not implemented yet")]
    UnsupportedTransport(TransportKind),
    #[error("invalid request: {0}")]
    Validation(String),
    #[error("transport error: {0}")]
    Transport(String),
    #[error("script error: {0}")]
    Script(String),
    #[error("application error: {0}")]
    Internal(String),
}

impl From<serde_json::Error> for AppError {
    fn from(value: serde_json::Error) -> Self {
        Self::Internal(value.to_string())
    }
}

impl From<rquickjs::Error> for AppError {
    fn from(value: rquickjs::Error) -> Self {
        Self::Script(value.to_string())
    }
}

impl From<std::io::Error> for AppError {
    fn from(value: std::io::Error) -> Self {
        Self::Transport(value.to_string())
    }
}
