//! Kits that come with the app. They start at once and cost nothing. The AI
//! also sees one as an example of good work.

use club_core::{
    maker::{Kit, View},
    tools::Tool,
};
use std::sync::OnceLock;

pub struct Ready {
    pub id: &'static str,
    kit: &'static str,
    /// In the same order as the kit's parts.
    pub parts: &'static [&'static str],
    /// The ids of the blocks it starts with, from kits/blocks.json.
    blocks: &'static [&'static str],
}

pub const READY: &[Ready] = &[
    Ready {
        id: "kart",
        kit: include_str!("kits/kart/kit.json"),
        parts: &[
            include_str!("kits/kart/kart.part"),
            include_str!("kits/kart/track.part"),
            include_str!("kits/kart/cone.part"),
            include_str!("kits/kart/finish.part"),
        ],
        blocks: &[
            "forward", "turn", "slowDown", "push", "spin", "home", "addScore",
        ],
    },
    Ready {
        id: "jumper",
        kit: include_str!("kits/jumper/kit.json"),
        parts: &[
            include_str!("kits/jumper/hero.part"),
            include_str!("kits/jumper/platform.part"),
            include_str!("kits/jumper/coin.part"),
            include_str!("kits/jumper/slime.part"),
        ],
        blocks: &[
            "walk",
            "jump",
            "onGround",
            "towards",
            "remove",
            "takeHealth",
            "addScore",
        ],
    },
    Ready {
        id: "clicker",
        kit: include_str!("kits/clicker/kit.json"),
        parts: &[
            include_str!("kits/clicker/cookie.part"),
            include_str!("kits/clicker/oven.part"),
        ],
        blocks: &["addScore", "appear", "hide", "grow", "sparkle", "sound"],
    },
];

pub fn find(id: &str) -> Option<&'static Ready> {
    READY.iter().find(|r| r.id == id)
}

impl Ready {
    pub fn kit(&self) -> Result<Kit, serde_json::Error> {
        serde_json::from_str(self.kit)
    }
    pub fn tools(&self) -> Vec<&'static Tool> {
        self.blocks.iter().filter_map(|id| tool(id)).collect()
    }
}

/// Every block written by hand. They're all tried in app/e2e.
pub fn tools() -> &'static [Tool] {
    static ALL: OnceLock<Vec<Tool>> = OnceLock::new();
    ALL.get_or_init(|| serde_json::from_str(include_str!("kits/blocks.json")).unwrap_or_default())
}
pub fn tool(id: &str) -> Option<&'static Tool> {
    tools().iter().find(|t| t.id == id)
}

/// Finished parts for a view, to learn from.
pub fn examples(view: View) -> [&'static str; 2] {
    let (kit, a, b) = match view {
        View::ThreeD => (&READY[0], 0, 1),
        View::Side | View::Top => (&READY[1], 0, 2),
    };
    [kit.parts[a], kit.parts[b]]
}
