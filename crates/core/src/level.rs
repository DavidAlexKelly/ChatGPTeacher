//! A level: the lay of the land, what's painted on it, solid pieces, scenery,
//! and where the child's own things go. The AI plans one from a description.
//! It's plain data, and `app/kits/maker-level.js` draws it and makes it solid.
//! Nothing in it ever does anything: what happens is the child's to make.

use crate::maker::{FARTHEST, MAX_PLACES, Place, Rule, View, is_colour, no};
use schemars::JsonSchema;
use serde::{Deserialize, Serialize};
use std::{collections::BTreeSet, sync::LazyLock};

const MOST_LAND: usize = 40;
const MOST_SURFACES: usize = 40;
const MOST_WATER: usize = 20;
/// With every repeat counted.
const MOST_PIECES: usize = 300;
const MOST_SCENERY: usize = 400;
const MOST_OBJECTS: usize = 200;
const MOST_CUSTOM: usize = 12;
const MOST_CUSTOM_SHAPES: usize = 40;
/// Every little shape of every object and bit of scenery. More would be slow.
const MOST_SHAPES: usize = 9000;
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

/// A kind of thing our library makes. The functions are in
/// app/kits/maker-assets.js, and so is how to write the list again.
#[derive(Debug, Deserialize)]
pub struct Asset {
    pub kind: String,
    pub group: String,
    /// The table it's in, such as "leafy trees", if it's one of many.
    pub family: String,
    /// What its whole family is.
    pub about: String,
    pub says: String,
    pub wide: f64,
    pub long: f64,
    pub tall: f64,
    pub styles: Vec<String>,
    pub solid: bool,
    /// Whether it builds itself to the size asked for, and isn't only stretched.
    pub fits: bool,
    pub sky: bool,
    pub away: bool,
    pub along: bool,
    pub shapes: usize,
}

static ASSETS: LazyLock<Vec<Asset>> = LazyLock::new(|| {
    serde_json::from_str(include_str!("assets.json")).expect("assets.json is made by a test")
});

pub fn assets() -> &'static [Asset] {
    &ASSETS
}

/// The marks after a kind's size, which skills/levels.md explains.
fn marks(a: &Asset) -> Vec<&'static str> {
    [
        (a.fits, "fits"),
        (a.along, "along"),
        (a.sky, "sky"),
        (a.away && !a.sky, "far"),
        (!a.solid && !a.sky && !a.away, "soft"),
    ]
    .into_iter()
    .filter_map(|(is, mark)| is.then_some(mark))
    .collect()
}

fn in_brackets(marks: &[&str]) -> String {
    if marks.is_empty() {
        String::new()
    } else {
        format!(" [{}]", marks.join(", "))
    }
}

/// About how big one of a family is, in as few letters as will do. Two numbers
/// are how wide and tall it is, when it's about as long as it's wide.
fn about_how_big(a: &Asset) -> String {
    let n = |v: f64| {
        if v < 2.0 {
            ((v * 10.0).round() / 10.0).to_string()
        } else {
            v.round().to_string()
        }
    };
    if (a.wide - a.long).abs() <= a.wide.max(a.long) * 0.15 {
        format!("{}×{}", n(a.wide.max(a.long)), n(a.tall))
    } else {
        format!("{}×{}×{}", n(a.wide), n(a.long), n(a.tall))
    }
}

/// Whether two are near enough the same size to say it once.
fn alike(a: &Asset, b: &Asset) -> bool {
    [(a.wide, b.wide), (a.long, b.long), (a.tall, b.tall)]
        .into_iter()
        .all(|(p, q)| (p - q).abs() <= (p.max(q) * 0.3).max(0.35))
}

/// The one whose size says it for the most of its family.
fn usual_size<'a>(all: &[&'a Asset]) -> Option<&'a Asset> {
    let like = |a: &Asset| all.iter().filter(|b| alike(a, b)).count();
    let best = all.iter().rev().max_by_key(|a| like(a))?;
    (like(best) > 1).then_some(*best)
}

/// The library as the level maker reads it: a line for each kind, or one for a
/// whole family of them. It's read with every level, so it's kept short.
pub fn library() -> String {
    let mut out = String::new();
    let mut groups: Vec<&str> = Vec::new();
    for a in assets() {
        if !groups.contains(&a.group.as_str()) {
            groups.push(&a.group);
        }
    }
    for group in groups {
        out += &format!("\n{group}:\n");
        let mut families: Vec<(&str, Vec<&Asset>)> = Vec::new();
        for a in assets().iter().filter(|a| a.group == group) {
            if a.family.is_empty() {
                let marks = in_brackets(&marks(a));
                out += &format!("- {} {}×{}×{}{marks}", a.kind, a.wide, a.long, a.tall);
                out += &format!(": {}.", a.says);
                if !a.styles.is_empty() {
                    out += &format!(" Styles: {}.", a.styles.join(", "));
                }
                out.push('\n');
            } else if let Some((_, all)) = families.iter_mut().find(|(f, _)| *f == a.family) {
                all.push(a);
            } else {
                families.push((&a.family, vec![a]));
            }
        }
        for (family, all) in families {
            let shared: Vec<_> = marks(all[0])
                .into_iter()
                .filter(|m| all.iter().all(|a| marks(a).contains(m)))
                .collect();
            let about = &all[0].about;
            let about = if about.is_empty() {
                String::new()
            } else {
                format!(" ({about})")
            };
            let usual = usual_size(&all);
            let size = usual.map(|a| format!(" {}", about_how_big(a)));
            let each = all.iter().map(|a| {
                let mut own = marks(a);
                own.retain(|m| !shared.contains(m));
                let says = if a.says.is_empty() {
                    String::new()
                } else {
                    format!(" ({})", a.says)
                };
                let size = match usual {
                    Some(usual) if alike(a, usual) => String::new(),
                    _ => format!(" {}", about_how_big(a)),
                };
                format!("{}{size}{}{says}", a.kind, in_brackets(&own))
            });
            let each = each.collect::<Vec<_>>().join(", ");
            let size = size.unwrap_or_default();
            out += &format!(
                "- **{family}**{size}{}{about}: {each}\n",
                in_brackets(&shared)
            );
        }
    }
    out
}

/// One thing from the library, or from `custom`, in an exact spot.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
pub struct Object {
    /// A kind from the library, or the name of one in `custom`.
    pub kind: String,
    pub x: f64,
    /// In a side view, how high its bottom is.
    pub y: f64,
    /// How far its bottom is above the land there. 0 in a side view.
    pub height: f64,
    /// Where its front faces. 180 is towards you.
    pub direction: f64,
    /// 0 for its usual one, and the same for long and tall.
    pub wide: f64,
    pub long: f64,
    pub tall: f64,
    /// How many times as big, all over. 1 is usual.
    pub size: f64,
    /// Its main colour, or "" for its usual one.
    pub colour: String,
    /// Its second colour, or "" for its usual one.
    pub trim: String,
    /// One of its styles, or "" for the first.
    pub style: String,
    /// Whether things bump into it and stand on it.
    pub solid: bool,
    pub repeat: Repeat,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "snake_case")]
pub enum CustomShape {
    Box,
    Ball,
    Cone,
    /// Round, standing up.
    Post,
    Pyramid,
    /// Like a tent. Its ridge goes from front to back.
    Roof,
    /// A slope that goes up towards the front.
    Wedge,
    /// Half a ball, flat side down.
    Dome,
    /// Standing up, to be seen through from the front. `long` is how thick.
    Ring,
}

/// One shape of something that isn't in the library.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
pub struct Bit {
    pub shape: CustomShape,
    /// Right of the middle.
    pub x: f64,
    /// In front of the middle.
    pub y: f64,
    /// How high the middle of its bottom is.
    pub height: f64,
    pub wide: f64,
    pub long: f64,
    pub tall: f64,
    /// Degrees round, seen from above.
    pub turn: f64,
    /// Degrees tipped forwards.
    pub lean: f64,
    /// Degrees tipped to the right.
    pub roll: f64,
    pub colour: String,
    pub glow: bool,
    /// Whether this shape can be bumped into. When none are, a solid one is a
    /// box round all of it.
    pub solid: bool,
}

/// Something the library doesn't have, made for this level.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
pub struct Custom {
    /// What `objects` and `scenery` call it.
    pub name: String,
    pub shapes: Vec<Bit>,
}

/// One kind of scenery, scattered over an area.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
pub struct Scenery {
    /// A kind from the library, or the name of one in `custom`.
    pub kind: String,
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
    /// Its main colour, or "" for its usual one.
    pub colour: String,
    /// Whether things bump into it. Never in a side view.
    pub solid: bool,
}

/// The AI has to send them all, even the ones that old levels may be without.
fn all_of_it(schema: &mut schemars::Schema) {
    if let Some(all) = schema.get("properties").and_then(|p| p.as_object()) {
        let names: Vec<String> = all.keys().cloned().collect();
        schema.insert("required".into(), names.into());
    }
}

/// Everything about a level except where the child's things are.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
#[schemars(transform = all_of_it)]
pub struct Level {
    pub sky: String,
    pub ground: String,
    pub land: Vec<Land>,
    pub surfaces: Vec<Surface>,
    pub water: Vec<Water>,
    pub pieces: Vec<Piece>,
    pub scenery: Vec<Scenery>,
    // Levels from before the library have none of these.
    #[serde(default)]
    pub objects: Vec<Object>,
    #[serde(default)]
    pub custom: Vec<Custom>,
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
/// "" is whatever's usual.
fn usual_or_colour(what: &str, c: &str) -> Rule {
    if c.is_empty() {
        Ok(())
    } else {
        colour(what, c)
    }
}
fn at_most(what: &str, n: usize, most: usize) -> Rule {
    if n <= most {
        return Ok(());
    }
    no(format!("That's {n} {what}. Use at most {most}."))
}

impl Level {
    /// Puts right small slips in names, such as "Oak Trees" for a "tree" or a
    /// style there isn't, which aren't worth asking for the whole level again.
    pub fn tidy(&mut self) {
        // What the AI made itself can have the name of something in the library.
        // It's the one that was meant, so it keeps its look and gets a new name.
        for c in &mut self.custom {
            if !assets().iter().any(|a| a.kind == c.name) {
                continue;
            }
            let (old, new) = (c.name.clone(), format!("own_{}", c.name));
            let kinds = self.objects.iter_mut().map(|o| &mut o.kind);
            for kind in kinds.chain(self.scenery.iter_mut().map(|s| &mut s.kind)) {
                if *kind == old {
                    kind.clone_from(&new);
                }
            }
            c.name = new;
        }
        let own: Vec<String> = self.custom.iter().map(|c| c.name.clone()).collect();
        let kinds = self.objects.iter_mut().map(|o| &mut o.kind);
        for kind in kinds.chain(self.scenery.iter_mut().map(|s| &mut s.kind)) {
            let there = |k: &str| assets().iter().any(|a| a.kind == k);
            if own.contains(kind) || there(kind) {
                continue;
            }
            let plain = kind.trim().to_lowercase().replace([' ', '-'], "_");
            let words: Vec<&str> = plain.split('_').collect();
            // The last words say what it is: an oak_tree is a tree.
            let tries = (0..words.len()).map(|n| words[n..].join("_"));
            let one = |k: String| {
                [k.strip_suffix('s'), k.strip_suffix("es"), Some(k.as_str())]
                    .into_iter()
                    .flatten()
                    .find(|k| there(k))
                    .map(String::from)
            };
            if let Some(k) = tries.filter_map(one).next() {
                *kind = k;
            }
        }
        for o in &mut self.objects {
            let known = assets()
                .iter()
                .any(|a| a.kind == o.kind && a.styles.contains(&o.style));
            if !known {
                o.style.clear();
            }
        }
    }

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
        self.check_custom()?;
        let mut shapes = 0;
        let mut many = 0;
        for s in &self.scenery {
            many += s.many as usize;
            somewhere("some scenery", s.x, s.y)?;
            within("How wide some scenery is", s.wide, 0.0, WIDEST)?;
            within("How long some scenery is", s.long, 0.0, WIDEST)?;
            within("The size of some scenery", s.size, 0.1, 10.0)?;
            within("How many there are", f64::from(s.many), 1.0, 200.0)?;
            usual_or_colour("some scenery", &s.colour)?;
            shapes += s.many as usize * self.shapes_in(&s.kind)?;
        }
        at_most("bits of scenery", many, MOST_SCENERY)?;
        let mut objects = 0;
        for o in &self.objects {
            let what = o.kind.as_str();
            let each = self.shapes_in(what)?;
            let times = o.repeat.times.max(1);
            objects += times as usize;
            shapes += times as usize * each;
            let last = f64::from(times - 1);
            somewhere(what, o.x, o.y)?;
            somewhere(
                &format!("the last copy of {what}"),
                o.x + last * o.repeat.x,
                o.y + last * o.repeat.y,
            )?;
            for h in [o.height, o.height + last * o.repeat.height] {
                within(&format!("The height of {what}"), h, -HIGHEST, HIGHEST)?;
            }
            within(
                &format!("The direction of {what}"),
                o.direction,
                -720.0,
                720.0,
            )?;
            for (side, n) in [("wide", o.wide), ("long", o.long), ("tall", o.tall)] {
                within(&format!("How {side} {what} is"), n, 0.0, WIDEST)?;
            }
            within(&format!("The size of {what}"), o.size, 0.1, 10.0)?;
            usual_or_colour(what, &o.colour)?;
            usual_or_colour(what, &o.trim)?;
            let known = assets()
                .iter()
                .any(|a| a.kind == o.kind && a.styles.contains(&o.style));
            if !o.style.is_empty() && !known {
                return no(format!("{what} has no style {:?}.", o.style));
            }
        }
        at_most(
            "objects, with their repeats counted,",
            objects,
            MOST_OBJECTS,
        )?;
        at_most(
            "little shapes in the objects and scenery",
            shapes,
            MOST_SHAPES,
        )
    }

    fn check_custom(&self) -> Rule {
        at_most("things in custom", self.custom.len(), MOST_CUSTOM)?;
        let mut names = BTreeSet::new();
        for c in &self.custom {
            let name = c.name.as_str();
            if name.trim().is_empty() || name.chars().count() > 40 {
                return no("Each thing in custom needs a short name.");
            }
            if assets().iter().any(|a| a.kind == name) {
                return no(format!(
                    "{name:?} is already in the library. Use that, or give yours another name."
                ));
            }
            if !names.insert(name) {
                return no(format!("Two things in custom are called {name:?}."));
            }
            if c.shapes.is_empty() {
                return no(format!("{name} needs some shapes."));
            }
            at_most(
                &format!("shapes in {name}"),
                c.shapes.len(),
                MOST_CUSTOM_SHAPES,
            )?;
            for b in &c.shapes {
                for (side, n) in [("x", b.x), ("y", b.y), ("height", b.height)] {
                    within(
                        &format!("The {side} of a shape in {name}"),
                        n,
                        -HIGHEST,
                        HIGHEST,
                    )?;
                }
                for (side, n) in [("wide", b.wide), ("long", b.long), ("tall", b.tall)] {
                    within(
                        &format!("How {side} a shape in {name} is"),
                        n,
                        0.01,
                        2.0 * HIGHEST,
                    )?;
                }
                for (side, n) in [("turn", b.turn), ("lean", b.lean), ("roll", b.roll)] {
                    within(
                        &format!("The {side} of a shape in {name}"),
                        n,
                        -720.0,
                        720.0,
                    )?;
                }
                colour(&format!("a shape in {name}"), &b.colour)?;
            }
        }
        Ok(())
    }

    /// How many shapes one of a kind has, if there is such a kind.
    fn shapes_in(&self, kind: &str) -> Rule<usize> {
        let library = assets().iter().find(|a| a.kind == kind).map(|a| a.shapes);
        let own = || {
            self.custom
                .iter()
                .find(|c| c.name == kind)
                .map(|c| c.shapes.len())
        };
        match library.or_else(own) {
            Some(n) => Ok(n),
            None => no(format!(
                "There's no {kind:?} in the library. Use a kind that's there, by its exact name, or build it in custom."
            )),
        }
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
        // What there is to walk to, by name.
        let mut named: Vec<(&str, usize)> = vec![];
        for o in &self.objects {
            let times = o.repeat.times.max(1) as usize;
            match named.iter_mut().find(|(k, _)| *k == o.kind) {
                Some((_, n)) => *n += times,
                None => named.push((&o.kind, times)),
            }
        }
        for (kind, n) in named.iter().take(12) {
            let kind = kind.replace('_', " ");
            out.push(if *n == 1 {
                kind
            } else {
                format!("{kind} ({n})")
            });
        }
        if named.len() > 12 {
            out.push("and more".into());
        }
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
                    "The child has nothing called {:?}. Use only their own things, by their exact names. Anything else is an object, a piece or scenery.",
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
