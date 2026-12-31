//! A level: the lay of the land, what's painted on it, solid pieces, scenery,
//! and where the child's own things go. The AI plans one from a description.
//! It's plain data, and `app/kits/maker-level.js` draws it and makes it solid.
//! Nothing in it ever does anything: what happens is the child's to make.

use crate::maker::{FARTHEST, MAX_PLACES, Place, Rule, View, is_colour, no};
use schemars::JsonSchema;
use serde::{Deserialize, Serialize};
use std::collections::BTreeSet;

const MOST_LAND: usize = 40;
const MOST_SURFACES: usize = 40;
const MOST_WATER: usize = 20;
/// With every repeat counted.
const MOST_PIECES: usize = 300;
const MOST_SCENERY: usize = 400;
const HIGHEST: f64 = 60.0;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "snake_case")]
pub enum LandShape {
    /// A smooth round hill, or a valley when its height is below 0.
    Hill,
    /// Flat on top with sloping sides, or a pit when its height is below 0.
    Plateau,
    /// Gentle bumps all over an area.
    Rough,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
pub struct Land {
    pub shape: LandShape,
    /// Its middle.
    pub x: f64,
    /// Its middle. 0 in a side view.
    pub y: f64,
    pub wide: f64,
    pub long: f64,
    /// How far up it goes. Below 0 goes down.
    pub height: f64,
    /// How many steps across a plateau's sloping sides are. 0 makes a cliff.
    pub edge: f64,
}

#[derive(Debug, Clone, Copy, PartialEq, Serialize, Deserialize, JsonSchema)]
pub struct Point {
    pub x: f64,
    pub y: f64,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "snake_case")]
pub enum Paint {
    Plain,
    /// With a dashed line along the middle.
    Road,
    Tiles,
    Planks,
    /// Speckled, such as sand, gravel or snow.
    Speckled,
}

/// Painted on the ground. It changes nothing but the look.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
pub struct Surface {
    /// Two or more points make a path through them. One makes an oval patch.
    pub points: Vec<Point>,
    /// How wide the path or the patch is.
    pub wide: f64,
    /// How long the patch is. 0 for a path.
    pub long: f64,
    pub paint: Paint,
    pub colour: String,
}

/// A flat sheet of water, lava or slime. It changes nothing but the look.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
pub struct Water {
    pub x: f64,
    pub y: f64,
    pub wide: f64,
    pub long: f64,
    /// How high its top is. Usually a little below 0, in a valley or a pit.
    pub height: f64,
    pub colour: String,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "snake_case")]
pub enum PieceShape {
    Block,
    /// Goes up towards its direction.
    Ramp,
    /// A round tower or pillar.
    Round,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "snake_case")]
pub enum Pattern {
    Plain,
    Bricks,
    Planks,
    Stone,
    Windows,
    /// Grass on top, earth below.
    Grassy,
    Stripes,
}

/// Copies in a row, for stairs, fences and walls.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
pub struct Repeat {
    /// How many there are altogether. 1 for just the one.
    pub times: u32,
    /// How far each one is from the one before.
    pub x: f64,
    pub y: f64,
    pub height: f64,
}

/// Something solid: things stand on it and bump into it.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
pub struct Piece {
    pub shape: PieceShape,
    pub x: f64,
    /// In a side view, how high its bottom is.
    pub y: f64,
    /// How far its bottom is above the land there. 0 in a side view.
    pub height: f64,
    pub wide: f64,
    pub long: f64,
    pub tall: f64,
    /// Degrees. 0 is away, 90 is right.
    pub direction: f64,
    pub pattern: Pattern,
    pub colour: String,
    pub repeat: Repeat,
}

/// The same list as `SCENERY` in app/kits/maker-level.js.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "snake_case")]
pub enum SceneryKind {
    Tree,
    Pine,
    Palm,
    Bush,
    Rock,
    Flower,
    Grass,
    Mushroom,
    Cactus,
    Crystal,
    Lamp,
    House,
    Tower,
    Fence,
    Crate,
    Barrel,
    Candy,
    Coral,
    Planet,
    Star,
    Cloud,
    Mountain,
}

/// One kind of scenery, scattered over an area.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
pub struct Scenery {
    pub kind: SceneryKind,
    /// The middle of the area.
    pub x: f64,
    /// The middle of the area. In a side view, how high they are.
    pub y: f64,
    /// How big the area is. 0 and 0 puts one exactly there.
    pub wide: f64,
    pub long: f64,
    pub many: u32,
    /// 1 is its usual size.
    pub size: f64,
    /// Its main colour.
    pub colour: String,
    /// Whether things bump into it. Never in a side view.
    pub solid: bool,
}

/// Everything about a level except where the child's things are.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
pub struct Level {
    pub sky: String,
    pub ground: String,
    pub land: Vec<Land>,
    pub surfaces: Vec<Surface>,
    pub water: Vec<Water>,
    pub pieces: Vec<Piece>,
    pub scenery: Vec<Scenery>,
}

/// One of the child's own things, and where it starts.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
pub struct Thing {
    /// The thing's exact name.
    pub name: String,
    pub x: f64,
    /// In a side view, how high it is.
    pub y: f64,
    /// How far above the land it starts. 0 in a side view.
    pub height: f64,
    pub direction: f64,
}

/// What the level maker sends.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
pub struct Plan {
    /// What the child reads: one or two short sentences.
    pub say: String,
    pub level: Level,
    /// Every one of the child's things, where it starts.
    pub things: Vec<Thing>,
    /// Names of things the child asked not to have in this level.
    pub left_out: Vec<String>,
}

/// How the level and the things were, so it can be put back.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct Before {
    pub level: Option<Level>,
    pub places: Vec<Place>,
}

fn within(what: &str, n: f64, least: f64, most: f64) -> Rule {
    if (least..=most).contains(&n) {
        return Ok(());
    }
    no(format!("{what} is {n}. It must be from {least} to {most}."))
}
fn somewhere(what: &str, x: f64, y: f64) -> Rule {
    within(&format!("The x of {what}"), x, -FARTHEST, FARTHEST)?;
    within(&format!("The y of {what}"), y, -FARTHEST, FARTHEST)
}
fn colour(what: &str, c: &str) -> Rule {
    if is_colour(c) {
        return Ok(());
    }
    no(format!("The colour of {what} must be like #69b862."))
}
fn at_most(what: &str, n: usize, most: usize) -> Rule {
    if n <= most {
        return Ok(());
    }
    no(format!("That's {n} {what}. Use at most {most}."))
}

impl Level {
    pub fn check(&self) -> Rule {
        const WIDEST: f64 = 2.0 * FARTHEST;
        colour("the sky", &self.sky)?;
        colour("the ground", &self.ground)?;
        at_most("shapes of land", self.land.len(), MOST_LAND)?;
        at_most("surfaces", self.surfaces.len(), MOST_SURFACES)?;
        at_most("sheets of water", self.water.len(), MOST_WATER)?;
        for l in &self.land {
            somewhere("some land", l.x, l.y)?;
            within("How wide some land is", l.wide, 0.5, WIDEST)?;
            within("How long some land is", l.long, 0.0, WIDEST)?;
            within("The height of some land", l.height, -HIGHEST, HIGHEST)?;
            within("The edge of some land", l.edge, 0.0, FARTHEST)?;
        }
        for s in &self.surfaces {
            if !(1..=40).contains(&s.points.len()) {
                return no("A surface needs 1 to 40 points.");
            }
            for p in &s.points {
                somewhere("a surface", p.x, p.y)?;
            }
            within("How wide a surface is", s.wide, 0.1, WIDEST)?;
            within("How long a surface is", s.long, 0.0, WIDEST)?;
            colour("a surface", &s.colour)?;
        }
        for w in &self.water {
            somewhere("some water", w.x, w.y)?;
            within("How wide some water is", w.wide, 0.5, WIDEST)?;
            within("How long some water is", w.long, 0.0, WIDEST)?;
            within("The height of some water", w.height, -HIGHEST, HIGHEST)?;
            colour("some water", &w.colour)?;
        }
        let mut pieces = 0;
        for p in &self.pieces {
            let times = p.repeat.times.max(1);
            pieces += times as usize;
            let last = f64::from(times - 1);
            somewhere("a piece", p.x, p.y)?;
            somewhere(
                "the last copy of a piece",
                p.x + last * p.repeat.x,
                p.y + last * p.repeat.y,
            )?;
            within("The height of a piece", p.height, -HIGHEST, HIGHEST)?;
            within(
                "The height of the last copy of a piece",
                p.height + last * p.repeat.height,
                -HIGHEST,
                HIGHEST,
            )?;
            within("How wide a piece is", p.wide, 0.1, WIDEST)?;
            within("How long a piece is", p.long, 0.1, WIDEST)?;
            within("How tall a piece is", p.tall, 0.05, HIGHEST)?;
            within("The direction of a piece", p.direction, -720.0, 720.0)?;
            colour("a piece", &p.colour)?;
        }
        at_most("pieces, with their repeats counted,", pieces, MOST_PIECES)?;
        let mut many = 0;
        for s in &self.scenery {
            many += s.many as usize;
            somewhere("some scenery", s.x, s.y)?;
            within("How wide some scenery is", s.wide, 0.0, WIDEST)?;
            within("How long some scenery is", s.long, 0.0, WIDEST)?;
            within("The size of some scenery", s.size, 0.1, 10.0)?;
            within("How many there are", f64::from(s.many), 1.0, 200.0)?;
            colour("some scenery", &s.colour)?;
        }
        at_most("bits of scenery", many, MOST_SCENERY)
    }

    /// What suits one view may do nothing in another.
    fn suits(&self, view: View) -> Rule {
        if view == View::Top
            && (!self.land.is_empty() || self.pieces.iter().any(|p| p.shape == PieceShape::Ramp))
        {
            return no(
                "Hills and ramps don't show from above. Leave land empty and use blocks and surfaces.",
            );
        }
        Ok(())
    }

    /// In words, for the helper and the mentor.
    pub fn tell(&self) -> String {
        let mut out = vec![];
        let mut add = |n: usize, one: &str, many: &str| match n {
            0 => {}
            1 => out.push(format!("1 {one}")),
            n => out.push(format!("{n} {many}")),
        };
        let land = |f: &dyn Fn(&Land) -> bool| self.land.iter().filter(|l| f(l)).count();
        add(
            land(&|l| l.shape != LandShape::Rough && l.height > 0.0),
            "hill or ledge",
            "hills and ledges",
        );
        add(
            land(&|l| l.shape != LandShape::Rough && l.height < 0.0),
            "valley or pit",
            "valleys and pits",
        );
        add(self.water.len(), "pool", "pools");
        add(
            self.pieces
                .iter()
                .map(|p| p.repeat.times.max(1) as usize)
                .sum(),
            "solid piece",
            "solid pieces",
        );
        add(
            self.scenery.iter().map(|s| s.many as usize).sum(),
            "bit of scenery",
            "bits of scenery",
        );
        if out.is_empty() {
            return "flat ground".into();
        }
        out.join(", ")
    }
}

/// One of the child's things: its key, its name, and whether it's in the game.
pub struct Owned<'a> {
    pub key: String,
    pub name: &'a str,
    pub there: bool,
}

impl Plan {
    /// Whether it can be used, with these things.
    pub fn check(&self, view: View, owned: &[Owned]) -> Rule {
        if self.say.trim().is_empty() || self.say.chars().count() > 300 {
            return no("say needs one or two short sentences.");
        }
        self.level.check()?;
        self.level.suits(view)?;
        at_most("things", self.things.len(), MAX_PLACES)?;
        let same = |a: &str, b: &str| a.trim().eq_ignore_ascii_case(b.trim());
        for t in &self.things {
            if !owned.iter().any(|o| same(o.name, &t.name)) {
                return no(format!(
                    "The child has nothing called {:?}. Use only their own things, by their exact names. Anything else is a piece or scenery.",
                    t.name
                ));
            }
            somewhere(&t.name, t.x, t.y)?;
            within(
                &format!("The height of {}", t.name),
                t.height,
                -HIGHEST,
                HIGHEST,
            )?;
            within(
                &format!("The direction of {}", t.name),
                t.direction,
                -720.0,
                720.0,
            )?;
        }
        for o in owned.iter().filter(|o| o.there) {
            let used = self.things.iter().any(|t| same(o.name, &t.name))
                || self.left_out.iter().any(|n| same(o.name, n));
            if !used {
                return no(format!(
                    "{} is missing from things. Say where it goes.",
                    o.name
                ));
            }
        }
        // Two in the same spot look like one.
        let mut spots = BTreeSet::new();
        for t in &self.things {
            let at = |n: f64| (n * 10.0).round() as i64;
            if !spots.insert((t.name.trim().to_lowercase(), at(t.x), at(t.y), at(t.height))) {
                return no(format!("Two of {} are in the same place.", t.name));
            }
        }
        Ok(())
    }

    /// Where the things go, as the game keeps it. `id` is a number of its own.
    pub fn places(&self, id: i64, owned: &[Owned]) -> Vec<Place> {
        self.things
            .iter()
            .enumerate()
            .filter_map(|(n, t)| {
                let own = owned
                    .iter()
                    .find(|o| o.name.trim().eq_ignore_ascii_case(t.name.trim()))?;
                Some(Place {
                    id: format!("l{id}-{n}"),
                    part: own.key.clone(),
                    x: t.x,
                    y: t.y,
                    height: t.height,
                    direction: t.direction,
                })
            })
            .collect()
    }
}
