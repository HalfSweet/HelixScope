pub mod serial;

use std::sync::mpsc::Receiver;

pub enum SessionCommand {
    Stop,
    Write(Vec<u8>),
    UpdateScript(Option<String>),
}

pub type SessionCommandReceiver = Receiver<SessionCommand>;
