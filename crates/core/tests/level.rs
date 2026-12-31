use club_core::{
    level::{Level, Owned, Plan},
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
