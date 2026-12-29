//! The rules of the learning loop.
//!
//! Nothing in here talks to a network, a database or an AI. The server feeds in
//! what a kid or mentor did, and this crate decides what is allowed next.

pub mod hints;
pub mod project;
pub mod review;
pub mod safety;
pub mod settings;
pub mod stage;
pub mod text;

pub use hints::HintLadder;
pub use project::{Action, Need, Project, RuleError};
pub use settings::Settings;
pub use stage::Stage;
