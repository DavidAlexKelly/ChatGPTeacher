use club_core::{
    level::{Edits, Level, List, Owned, Plan, Thing, Which, assets, library, picked},
    maker::{About, Play, View},
};
use serde_json::{Value, json};

fn plan(change: impl Fn(&mut Value)) -> Plan {
    let mut v = json!({
        "say": "A hill with coins on it.",
        "level": {
            "sky": "#a9dcff", "ground": "#6fb35f",
            "land": [{"shape": "hill", "x": 0, "y": 20, "wide": 30, "long": 30, "height": 4, "edge": 0}],
            "surfaces": [{"points": [{"x": 0, "y": 0}, {"x": 0, "y": 10}], "wide": 3, "long": 0, "paint": "road", "colour": "#888888"}],
            "water": [{"x": 0, "y": 0, "wide": 5, "long": 5, "height": -1, "colour": "#3aa0d8"}],
            "pieces": [{"shape": "block", "x": 3, "y": 3, "height": 0, "wide": 1, "long": 1, "tall": 0.3, "direction": 0, "pattern": "stone", "colour": "#999999",
                "repeat": {"times": 5, "x": 1, "y": 0, "height": 0.3}}],
            "scenery": [{"kind": "tree", "x": 0, "y": 0, "wide": 40, "long": 40, "many": 20, "size": 1, "colour": "#3f8f4f", "solid": true}],
        },
        "things": [
            {"name": "Hero", "x": 0, "y": -5, "height": 0, "direction": 0},
            {"name": " coin", "x": 0, "y": 20, "height": 1, "direction": 0},
            {"name": "Coin", "x": 1, "y": 20, "height": 1, "direction": 0},
        ],
        "left_out": [],
    });
    change(&mut v);
    serde_json::from_value(v).unwrap()
}
fn owned() -> Vec<Owned<'static>> {
    [
        ("p1", "Hero", true),
        ("p2", "Coin", true),
        ("p3", "Slime", false),
    ]
    .map(|(k, name, there)| Owned {
        key: k.into(),
        name,
        there,
    })
    .into()
}

#[test]
fn a_good_level_becomes_places_for_their_own_things() {
    let p = plan(|_| {});
    p.check(View::ThreeD, &owned()).unwrap();
    let at = p.places(7, &owned());
    let got: Vec<_> = at
        .iter()
        .map(|a| (a.id.as_str(), a.part.as_str(), a.height))
        .collect();
    assert_eq!(
        got,
        [
            ("l7-0", "p1", 0.0),
            ("l7-1", "p2", 1.0),
            ("l7-2", "p2", 1.0)
        ]
    );
    assert_eq!(
        p.level.tell(),
        "1 hill or ledge, 1 pool, 5 solid pieces, 20 bits of scenery"
    );
    let mut play = Play::default();
    play.places = at;
    play.level = Some(p.level);
    play.check().unwrap();
    // It's the same after being kept.
    let back: Play = serde_json::from_str(&serde_json::to_string(&play).unwrap()).unwrap();
    assert_eq!(back, play);
}

#[test]
fn each_mistake_in_a_level_is_said() {
    type Change = fn(&mut Value);
    let cases: [(Change, &str); 12] = [
        (
            |v| v["things"][1]["name"] = json!("Dragon"),
            "nothing called \"Dragon\"",
        ),
        (
            |v| {
                v["things"].as_array_mut().unwrap().truncate(1);
            },
            "Coin is missing",
        ),
        (|v| v["things"][2]["x"] = json!(0), "Two of Coin"),
        (|v| v["things"][0]["y"] = json!(900), "The y of Hero"),
        (|v| v["say"] = json!(""), "say needs"),
        (|v| v["level"]["sky"] = json!("blue"), "the sky"),
        (
            |v| v["level"]["land"][0]["height"] = json!(500),
            "height of some land",
        ),
        (
            |v| v["level"]["surfaces"][0]["points"] = json!([]),
            "1 to 40 points",
        ),
        (
            |v| v["level"]["pieces"][0]["repeat"]["times"] = json!(301),
            "last copy",
        ),
        (
            |v| {
                v["level"]["pieces"][0]["repeat"] =
                    json!({"times": 301, "x": 0.1, "y": 0, "height": 0});
            },
            "301 pieces",
        ),
        (
            |v| v["level"]["scenery"][0]["many"] = json!(201),
            "How many",
        ),
        (
            |v| v["level"]["pieces"][0]["wide"] = json!(0),
            "How wide a piece is",
        ),
    ];
    for (change, why) in cases {
        let e = plan(change).check(View::ThreeD, &owned()).unwrap_err().0;
        assert!(e.contains(why), "{why}: {e}");
    }
    // One they asked to leave out may be missing.
    let p = plan(|v| {
        v["things"].as_array_mut().unwrap().truncate(1);
        v["left_out"] = json!(["coin"]);
    });
    p.check(View::ThreeD, &owned()).unwrap();
    // There are no hills from above.
    let e = plan(|_| {}).check(View::Top, &owned()).unwrap_err().0;
    assert!(e.contains("don't show from above"), "{e}");
}

#[test]
fn a_game_with_a_level_that_isnt_right_isnt_kept() {
    let mut level: Level = plan(|_| {}).level;
    level.land[0].wide = f64::INFINITY;
    let mut play = Play::default();
    play.level = Some(level);
    assert!(play.check().is_err());
}

#[test]
fn a_part_can_have_its_own_shape_to_bump_into() {
    let about = |touch: Value| -> About {
        serde_json::from_value(json!({"summary": "An arch to go under.", "size": {"wide": 6, "long": 1, "tall": 4},
            "colours": {"stone": "#999999"}, "solid": true, "falls": false, "ground": false, "turns": "spin", "touch": touch, "blocks": []})).unwrap()
    };
    let post = |x: f64| json!({"x": x, "wide": 0.6, "long": 0.6, "tall": 4});
    let old = about(json!([]));
    old.check().unwrap();
    about(json!([post(-2.7), post(2.7)])).check().unwrap();
    assert!(
        about(json!([post(90.0)]))
            .check()
            .unwrap_err()
            .0
            .contains("must be on the part")
    );
    assert!(about(json!(vec![post(0.0); 9])).check().is_err());
    // A look keeps every move, and brings none.
    let mut more = old.clone();
    more.blocks = serde_json::from_value(
        json!([{"id": "wave", "says": "wave", "kind": "do", "tip": "Waves"}]),
    )
    .unwrap();
    assert!(
        more.same_moves(&old)
            .unwrap_err()
            .0
            .contains("new move \"wave\"")
    );
    assert!(old.same_moves(&more).is_err());
    assert!(more.same_moves(&more).is_ok());
}

/// A level with one of these objects, and this in `custom`.
fn with(object: Value, custom: Value) -> Plan {
    plan(|v| {
        let mut o = json!({"kind": "bridge", "x": 0, "y": 0, "height": 0, "direction": 0, "wide": 0, "long": 0, "tall": 0, "size": 1,
            "colour": "", "trim": "", "style": "", "solid": true, "repeat": {"times": 1, "x": 0, "y": 0, "height": 0}});
        o.as_object_mut()
            .unwrap()
            .extend(object.as_object().unwrap().clone());
        v["level"]["objects"] = json!([o]);
        v["level"]["custom"] = custom.clone();
    })
}
fn teapot(name: &str) -> Value {
    json!([{"name": name, "shapes": [{"shape": "ball", "x": 0, "y": 0, "height": 0, "wide": 2, "long": 2, "tall": 2,
        "turn": 0, "lean": 0, "roll": 0, "colour": "#3a86ff", "glow": false, "solid": false}]}])
}

#[test]
fn the_library_is_there_to_choose_from() {
    assert!(assets().len() > 2000);
    let told = library();
    assert!(told.contains("- castle 18×18×9 [fits]: a whole castle"));
    assert!(told.contains("Styles: wood, stone, rope, steel."));
    // A family is one line, with what's the same for all of them said once.
    let trees = told.lines().find(|l| l.starts_with("- **leafy trees**"));
    assert!(trees.unwrap().contains(" oak_tree") && trees.unwrap().contains(", maple_tree"));
    let pets = told.lines().find(|l| l.starts_with("- **pets**")).unwrap();
    assert!(
        pets.contains(" [along] (") && pets.contains(": dog") && pets.matches("along").count() == 1
    );
    let names: std::collections::HashSet<&str> = told
        .split(|c: char| !c.is_ascii_lowercase() && c != '_')
        .collect();
    for a in assets() {
        assert!(names.contains(a.kind.as_str()), "{}", a.kind);
    }
    // It's read with every level, so it mustn't grow without anyone noticing.
    assert!(told.len() < 62_000, "{} letters", told.len());
    // Each of them can be used, in each of its styles.
    for a in assets() {
        for style in a.styles.iter().map(String::as_str).chain([""]) {
            with(json!({"kind": a.kind, "style": style}), json!([]))
                .check(View::ThreeD, &owned())
                .unwrap();
        }
    }
    let p = with(
        json!({"kind": "ferris_wheel", "repeat": {"times": 3, "x": 12, "y": 0, "height": 0}}),
        json!([]),
    );
    assert!(p.level.tell().ends_with(", ferris wheel (3)"));
}

#[test]
fn what_isnt_in_the_library_is_made_for_the_level() {
    let good = with(json!({"kind": "moon_teapot"}), teapot("moon_teapot"));
    good.check(View::ThreeD, &owned()).unwrap();
    let bad = [
        (
            json!({"kind": "moon_teapot"}),
            json!([]),
            "build it in custom",
        ),
        (json!({}), teapot("bridge"), "already in the library"),
        (
            json!({}),
            json!([{"name": "x", "shapes": []}]),
            "needs some shapes",
        ),
        (json!({"style": "lego"}), json!([]), "no style"),
        (json!({"colour": "red"}), json!([]), "colour of bridge"),
        (json!({"size": 40}), json!([]), "size of bridge"),
        (json!({"long": 900}), json!([]), "How long bridge"),
        (
            json!({"repeat": {"times": 201, "x": 0.1, "y": 0, "height": 0}}),
            json!([]),
            "201 objects",
        ),
        (
            json!({"kind": "castle", "repeat": {"times": 90, "x": 1, "y": 0, "height": 0}}),
            json!([]),
            "little shapes",
        ),
    ];
    for (object, custom, why) in bad {
        let e = with(object, custom)
            .check(View::ThreeD, &owned())
            .unwrap_err()
            .0;
        assert!(e.contains(why), "{why}: {e}");
    }
}

#[test]
fn small_slips_in_a_name_are_put_right() {
    for (said, meant) in [
        ("Oak Trees", "oak_tree"),
        ("Lumpy Trees", "tree"),
        ("hot-air balloon", "hot_air_balloon"),
        ("wooden_benches", "bench"),
        ("Moon Teapot", "Moon Teapot"),
        ("gloopasaurus", "gloopasaurus"),
    ] {
        let mut p = with(json!({"kind": said, "style": "odd"}), teapot("Moon Teapot"));
        p.level.tidy();
        assert_eq!(p.level.objects[0].kind, meant);
        assert_eq!(p.level.objects[0].style, "");
    }
}

#[test]
fn something_made_with_a_name_from_the_library_gets_its_own() {
    let mut p = with(json!({"kind": "teapot"}), teapot("teapot"));
    p.level.tidy();
    assert_eq!(p.level.custom[0].name, "own_teapot");
    assert_eq!(p.level.objects[0].kind, "own_teapot");
    p.check(View::ThreeD, &owned()).unwrap();
}

#[test]
fn a_level_from_before_the_library_still_opens() {
    // `plan` has no objects and no custom.
    let l = plan(|_| {}).level;
    assert!(l.objects.is_empty() && l.custom.is_empty());
}

#[test]
fn only_what_suits_a_level_is_shown_with_the_basics_and_whats_there() {
    let pick = |names: &[&str], now: Option<&Level>| {
        picked(
            &names.iter().map(|n| n.to_string()).collect::<Vec<_>>(),
            now,
        )
    };
    assert_eq!(pick(&[], None), None);
    assert_eq!(pick(&["", "sandwich with legs"], None), None);
    let one = pick(&["Ferris Wheel"], None).unwrap();
    assert!(one.contains("- ferris_wheel ") && one.contains("- tree "));
    assert!(!one.contains("- igloo "), "{one}");
    // Every basic is real, and nothing is said twice.
    let all = library();
    let lines: Vec<&str> = one.lines().filter(|l| l.starts_with("- ")).collect();
    assert!(lines.len() > 20 && lines.iter().all(|l| all.contains(l)));
    let family = &assets()
        .iter()
        .find(|a| !a.family.is_empty())
        .unwrap()
        .family;
    assert!(pick(&[family.as_str()], None).unwrap().contains(family));

    let text = include_str!("../../server/src/kits/levels/3d.json");
    let level = serde_json::from_str::<Plan>(text).unwrap().level;
    let now = pick(&["igloo"], Some(&level)).unwrap();
    for o in &level.objects {
        assert!(
            now.contains(o.kind.as_str()) || level.custom.iter().any(|c| c.name == o.kind),
            "{}",
            o.kind
        );
    }
    let everything: Vec<String> = assets().iter().map(|a| a.kind.clone()).collect();
    assert!(picked(&everything, None).unwrap().len() < all.len() / 3);
}

#[test]
fn changes_leave_the_rest_of_a_level_alone() {
    let text = include_str!("../../server/src/kits/levels/3d.json");
    let old: Plan = serde_json::from_str(text).unwrap();
    let whole = Edits::from(old.clone());
    assert_eq!(whole.clone().apply(None).unwrap(), old);
    assert_eq!(whole.apply(Some(&old)).unwrap(), old, "starting again");

    let none = || Edits {
        say: old.say.clone(),
        start_again: false,
        take_out: vec![],
        sky: String::new(),
        ground: String::new(),
        land: vec![],
        surfaces: vec![],
        water: vec![],
        pieces: vec![],
        scenery: vec![],
        objects: vec![],
        custom: vec![],
        things: vec![],
        left_out: vec![],
    };
    assert_eq!(none().apply(Some(&old)).unwrap(), old);

    let first = old.things[0].name.clone();
    let mut e = none();
    e.sky = "#000000".into();
    e.objects = vec![old.level.objects[0].clone()];
    e.take_out = vec![Which {
        list: List::Objects,
        n: 0,
    }];
    e.things = vec![Thing {
        x: 1.5,
        ..old.things[0].clone()
    }];
    let new = e.clone().apply(Some(&old)).unwrap();
    assert_eq!(new.level.sky, "#000000");
    assert_eq!(new.level.objects.len(), old.level.objects.len());
    assert_eq!(new.level.objects.last(), old.level.objects.first());
    let of = |p: &Plan, name: &str| p.things.iter().filter(|t| t.name == name).count();
    assert_eq!(of(&new, &first), 1, "all its old places are gone");
    let others = old.things.iter().filter(|t| t.name != first).count();
    assert_eq!(new.things.len(), others + 1);

    // Left out, and then back.
    let mut out = none();
    out.left_out = vec![first.to_uppercase()];
    let out = out.apply(Some(&old)).unwrap();
    assert_eq!((of(&out, &first), out.left_out.len()), (0, 1));
    let back = e.clone().apply(Some(&out)).unwrap();
    assert_eq!((of(&back, &first), back.left_out.len()), (1, 0));

    e.take_out[0].n = 500;
    let no = e.apply(Some(&old)).unwrap_err();
    assert!(no.0.contains("no number 500 in objects"), "{no}");
    assert!(old.level.numbered().contains("\nobjects n 0: {"));
}
