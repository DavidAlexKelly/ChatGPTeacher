use club_core::{maker::*, tools::*};
use std::collections::BTreeSet;

const KITS: &[(&str, &[&str])] = &[
    (
        include_str!("../../server/src/kits/kart/kit.json"),
        &[
            include_str!("../../server/src/kits/kart/kart.part"),
            include_str!("../../server/src/kits/kart/track.part"),
            include_str!("../../server/src/kits/kart/cone.part"),
            include_str!("../../server/src/kits/kart/finish.part"),
        ],
    ),
    (
        include_str!("../../server/src/kits/jumper/kit.json"),
        &[
            include_str!("../../server/src/kits/jumper/hero.part"),
            include_str!("../../server/src/kits/jumper/platform.part"),
            include_str!("../../server/src/kits/jumper/coin.part"),
            include_str!("../../server/src/kits/jumper/slime.part"),
        ],
    ),
    (
        include_str!("../../server/src/kits/clicker/kit.json"),
        &[
            include_str!("../../server/src/kits/clicker/cookie.part"),
            include_str!("../../server/src/kits/clicker/oven.part"),
        ],
    ),
];
const HERO: &str = include_str!("../../server/src/kits/jumper/hero.part");
const CONE: &str = include_str!("../../server/src/kits/kart/cone.part");

fn why<T: std::fmt::Debug>(r: Result<T, club_core::RuleError>) -> String {
    r.unwrap_err().0
}

#[test]
fn ready_made_kits_follow_the_rules() {
    for (kit, parts) in KITS {
        let kit: Kit = serde_json::from_str(kit).unwrap();
        kit.check().unwrap();
        assert_eq!(kit.parts.len(), parts.len());
        for p in *parts {
            read_part(p).unwrap().0.starts_small().unwrap();
        }
    }
    let all: Vec<Tool> = by_hand();
    assert!(all.len() > 20);
    for t in &all {
        t.check(&NOTHING).unwrap();
    }
}

#[test]
fn a_move_does_one_thing_and_never_decides_when() {
    let says =
        |s: &str| read_part(&CONE.replace("\"says\": \"wobble\"", &format!("\"says\": \"{s}\"")));
    assert!(says("wobble a lot").is_ok());
    for s in [
        "wobble when space is pressed",
        "drive with WASD",
        "add 1 to the score",
        "count a lap",
    ] {
        assert!(why(says(s)).contains("for the child to make"), "{s}");
    }
    assert!(why(says("wobble by [much]")).contains("each input"));
    assert!(
        why(read_part(
            &CONE.replace("\"id\": \"fall\"", "\"id\": \"wobble\"")
        ))
        .contains("id of its own")
    );
}

const REACHES: &[&str] = &[
    "addEventListener('keydown', go)",
    "window.score = 1",
    "document.title = 'x'",
    "setTimeout(() => {}, 5)",
    "globalThis['x'] = 1",
    "[].constructor.constructor('return 1')()",
    "import('three')",
    "me.rise = `${window.x}`",
];

#[test]
fn a_part_can_only_feel_like_something_the_engine_knows() {
    let with = |m: &str| {
        read_part(&HERO.replace("\"blocks\"", &format!("\"moves\": \"{m}\", \"blocks\"")))
    };
    assert_eq!(with("hoverboat").unwrap().0.moves, "hoverboat");
    assert!(why(with("teleport")).contains("hoverboat"));
    // Most have none, and then it isn't written down, so older parts stay the same.
    let plain = read_part(HERO).unwrap().0;
    assert!(!serde_json::to_string(&plain).unwrap().contains("moves"));
}

#[test]
fn a_part_cannot_reach_outside_itself() {
    let with = |code: &str| read_part(&HERO.replace("me.data.surprised = 1", code));
    for bad in REACHES {
        assert!(
            why(with(bad)).contains("only gets what the instructions"),
            "{bad}"
        );
    }
    // The same words as names, comments and strings are fine.
    for fine in [
        "me.data.top = 1; me.data.top.toFixed()",
        "const words = 'window.open' // document.write()",
        "me.data.window = { top: 1, parent: 2 }",
    ] {
        with(fine).unwrap_or_else(|e| panic!("{fine}: {}", e.0));
    }
    assert!(why(read_part(HERO.split("</code>").next().unwrap())).contains("cut off"));
    assert!(
        why(read_part("<about>{</about><code>export default {}</code>")).contains("isn't right")
    );
}

#[test]
fn moves_must_survive_a_change() {
    let (old, _) = read_part(CONE).unwrap();
    let used = BTreeSet::from(["fall".to_string(), "stand".to_string()]);
    let mut new = old.clone();
    new.blocks.retain(|b| b.id != "wobble");
    assert!(new.still_has(&old, &used).is_ok());
    new.blocks.retain(|b| b.id != "fall");
    assert!(why(new.still_has(&old, &used)).contains("\"fall\""));
}

const NAMES: &[(&str, &str)] = &[("p1", "Monster"), ("p2", "Player")];
fn known() -> Vec<Known<'static>> {
    NAMES
        .iter()
        .map(|(key, name)| Known {
            key: key.to_string(),
            name,
            about: None,
        })
        .collect()
}
fn by_hand() -> Vec<Tool> {
    serde_json::from_str(include_str!("../../server/src/kits/blocks.json")).unwrap()
}
fn tool(id: &str) -> Tool {
    by_hand().into_iter().find(|t| t.id == id).unwrap()
}
const NOTHING: Around = Around {
    things: &["Monster", "Ice Player"],
    have: &[],
    taken: &[],
};
/// `t1` jumps, and `t2` takes health.
fn made() -> Vec<Made> {
    [("t1", "jump"), ("t2", "takeHealth")]
        .map(|(op, id)| Made {
            op: op.into(),
            tool: tool(id),
        })
        .into()
}
const JUMP: &str = r#"{"id": "j", "op": "t1", "with": {"who": "p1", "power": 11}}"#;
const HURT: &str = r#"{"id": "u", "op": "t2", "with": {"who": "p2", "amount": {"id": "r", "op": "random", "with": {"a": 1, "b": 5}}}}"#;
fn play(board: &str) -> Play {
    serde_json::from_str(&format!(r#"{{
        "places": [{{"id": "a", "part": "p1", "x": 1, "y": 2}}], "placed": ["p1", "p2"],
        "tricks": [{{"id": "t", "name": "boost"}}], "memory": {{"p1.health": {{"start": 5}}, "game.score": {{}}}},
        "board": [{board}]
    }}"#)).unwrap_or_else(|e| panic!("{e}: {board}"))
}
fn stack(blocks: &str) -> String {
    format!(r#"{{"x": 0, "y": 0, "blocks": [{blocks}]}}"#)
}
fn fight() -> Play {
    play(
        &[
            stack(&format!(
                r#"{{"id": "1", "op": "hit", "with": {{"a": "p1", "b": "p2"}}, "sub": {{"do": [{HURT},
                {{"id": "3", "op": "if", "with": {{"test": {{"id": "4", "op": "compare", "with": {{"a": {{"id": "h", "op": "v.health", "with": {{"who": "p2"}}}}, "sign": "<", "b": 1}}}}}}, "sub": {{"do": [{{"id": "5", "op": "lose"}}]}}}},
                {{"id": "6", "op": "else", "sub": {{"do": []}}}}]}}}}"#
            )),
            stack(&format!(
                r#"{{"id": "7", "op": "if", "with": {{"test": {{"id": "8", "op": "down", "with": {{"key": "w"}}}}}}, "sub": {{"do": [{JUMP}]}}}}"#
            )),
            stack(r#"{"id": "10", "op": "p1.stomp"}"#),
            stack(r#"{"id": "11", "op": "effect", "with": {"text": "an old note"}}"#),
        ]
        .join(","),
    )
}

#[test]
fn blocks_can_be_told_in_words() {
    let p = fight();
    p.check().unwrap();
    assert_eq!(
        p.tell(&known(), &made()),
        "(runs once, each time they start to touch)\nwhen Monster touches Player\n  take (random from 1 to 5) health from Player\n  \
         if ((health of Player) < 1)\n    lose the game\n  or else\n    (nothing in here)\n\n\
         (an if by itself: runs once each time it becomes true, or again and again while a key in it is held)\n\
         if (W is held)\n  Monster jumps with power 11\n\n\
         (not inside anything, so it never runs)\na block that's gone\n\n\
         (not inside anything, so it never runs)\n“an old note” (from before)\n\n"
    );
    assert!(p.texts().contains("an old note") && p.texts().contains("boost"));
    let ideas = p.ideas(&made());
    for i in [
        "events",
        "if",
        "if and else",
        "inputs",
        "comparing",
        "chance",
        "variables",
    ] {
        assert!(ideas.contains(&i), "{i}: {ideas:?}");
    }
    assert!(!play(&stack(JUMP)).ideas(&made()).contains(&"variables"));
}

#[test]
fn made_up_blocks_are_turned_down_and_gone_ones_go_quietly() {
    for op in [
        "explode",
        "t",
        "tx",
        "p.hop",
        "x1.hop",
        "t1.2",
        "v.",
        "__proto__",
    ] {
        let p = play(&stack(&format!(r#"{{"id": "1", "op": "{op}"}}"#)));
        assert!(why(p.check()).contains("doesn't belong"), "{op}");
    }
    let long = format!(
        r#"{{"id": "1", "op": "show", "with": {{"text": "{}"}}}}"#,
        "x".repeat(161)
    );
    assert!(play(&stack(&long)).check().is_err());
    let mut p = fight();
    p.tricks[0].name = "x".repeat(25);
    assert!(p.check().is_err());
    let mut p = fight();
    p.forget("p1");
    assert!(p.places.is_empty() && !p.placed.contains("p1") && p.memory.len() == 1);
    // What they built stays, for them to change. Only the part's own moves go.
    let told = p.tell(&known()[1..], &made());
    assert!(told.contains("when something that's gone touches Player"));
    assert!(told.contains("something that's gone jumps with power 11"));
    assert!(!p.uses("p1.stomp") && p.uses("t1") && p.uses("random"));
    p.prune(&|op| op != "t2" && op != "v.health");
    assert!(!p.uses("t2") && !p.uses("random") && p.uses("compare"));
    p.check().unwrap();
}

#[test]
fn a_block_is_one_small_thing_for_anything_at_all() {
    let says = |s: &str| {
        let mut t = tool("jump");
        t.says = s.into();
        why(t.check(&NOTHING))
    };
    for s in [
        "[who] jumps with power [power] when it lands",
        "[who] jumps [power] and explodes",
        "if touching [who] jumps [power]",
        "press space so [who] jumps [power]",
    ] {
        assert!(says(s).contains("one thing"), "{s}");
    }
    assert!(says("monster jumps on [who] by [power]").contains("only works for that"));
    assert!(says("ice player jumps on [who] by [power]").contains("only works for that"));
    // Part of a name is only a word.
    let mut t = tool("jump");
    t.says = "[who] jumps on ice with [power]".into();
    t.check(&NOTHING).unwrap();
    assert!(says("[who] jumps").contains("each slot"));
    assert!(says("[who] jumps ever so very high up with power [power]").contains("1 to 9"));

    let mut t = tool("takeHealth");
    t.remembers.clear();
    assert!(why(t.check(&NOTHING)).contains("vars.health"));
    let mut t = tool("takeHealth");
    t.remembers[0].of = "Monster".into();
    assert!(why(t.check(&NOTHING)).contains("a slot for a thing"));
    for bad in REACHES {
        let mut t = tool("jump");
        t.code = bad.to_string();
        assert!(why(t.check(&NOTHING)).contains("only gets what"), "{bad}");
    }
    let mut t = tool("jump");
    t.slots[1].start = "high".into();
    assert!(why(t.check(&NOTHING)).contains("start at a number"));
}

#[test]
fn a_feature_brings_a_few_new_blocks_and_never_the_same_twice() {
    let kit = |ids: &[&str], already: &[&str]| Toolkit {
        say: "Here you go.".into(),
        blocks: ids.iter().map(|i| tool(i)).collect(),
        already: already.iter().map(|a| a.to_string()).collect(),
    };
    let have = [(
        "t1".to_string(),
        "[thing] jumps with power [much]".to_string(),
    )];
    let around = Around {
        have: &have,
        ..NOTHING
    };
    kit(&["explosion", "takeHealth"], &["t1"])
        .check(&around, FEATURE_TOOLS)
        .unwrap();
    kit(&[], &[]).check(&around, FEATURE_TOOLS).unwrap();
    let no = |ids: &[&str], already: &[&str]| why(kit(ids, already).check(&around, FEATURE_TOOLS));
    assert!(no(&["jump"], &[]).contains("already"));
    assert!(no(&["spin", "spin"], &[]).contains("Two blocks"));
    assert!(no(&["spin"], &["t9"]).contains("\"t9\""));
    assert!(
        no(
            &["spin", "stop", "home", "hide", "grow", "glow", "shake"],
            &[]
        )
        .contains("6 at most")
    );
    // One being used can be mended, but not turned into something else.
    let mut new = tool("jump");
    new.code = "who.rise = power".into();
    new.fits(&tool("jump")).unwrap();
    new.slots.remove(1);
    assert!(new.fits(&tool("jump")).is_err());
}

#[test]
fn older_games_become_one_board_and_lose_nothing() {
    let old: Play = serde_json::from_str(r#"{
        "places": [{"id": "a", "part": "p1", "x": 1, "y": 2}], "vars": [{"id": "v1", "name": "laps"}], "tricks": [],
        "scripts": {
            "p1": [
                {"x": 0, "y": 0, "blocks": [
                    {"id": "1", "op": "always"},
                    {"id": "2", "op": "ifelse", "with": {"test": {"id": "3", "op": "held", "with": {"key": "w"}}},
                     "sub": {"then": [{"id": "4", "op": "forward", "with": {"steps": 2}}], "else": []}}
                ]},
                {"x": 0, "y": 9, "blocks": [{"id": "5", "op": "touch", "with": {"part": "p2"}}, {"id": "6", "op": "change", "with": {"var": "v1", "amount": 1}}]},
                {"x": 0, "y": 9, "blocks": [{"id": "7", "op": "p1.stomp"}]},
                {"x": 0, "y": 9, "blocks": [{"id": "8", "op": "key", "with": {"key": "s"}}, {"id": "9", "op": "p1.surprise"},
                    {"id": "b", "op": "if", "with": {"test": {"id": "c", "op": "compare", "with": {"a": {"id": "d", "op": "timer"}, "sign": ">", "b": 5}}}, "sub": {"then": []}},
                    {"id": "e", "op": "if", "with": {"test": {"id": "f", "op": "compare", "with": {"a": {"id": "g", "op": "get", "with": {"var": "v1"}}, "sign": ">", "b": 5}}}, "sub": {"then": []}}]}
            ],
            "p2": []
        }
    }"#).unwrap();
    let hero = read_part(HERO).unwrap().0;
    let known = || {
        let mut k = known();
        k[0].about = Some(&hero);
        k
    };
    let new = old.renew(&known());
    new.check().unwrap();
    assert_eq!(new.placed, BTreeSet::from(["p1".into(), "p2".into()]));
    assert_eq!(new.places.len(), 1);
    let told = new.tell(&known(), &[]);
    for line in [
        "all the time\n  if (W is held)\n    “Monster: go forward by 2”",
        "  or else\n",
        "when Monster touches Player\n  “change laps by 1”",
        "never runs)\n“Monster: something”",
        // A part's own moves still work, and so does a check that can be worked out.
        "when S is pressed\n  Monster: look surprised\n  if ((seconds since the start) > 5)",
        "if (“Monster: (laps) > 5” (from before))",
    ] {
        assert!(told.contains(line), "{line}\n---\n{told}");
    }
    // Once is enough.
    assert_eq!(new.clone().renew(&known()), new);
}

#[test]
fn help_only_makes_what_fits() {
    let help = |what, part: &str| Help {
        say: "Have a look at your else.".into(),
        example: vec![],
        make: Order {
            what,
            part: part.into(),
            icon: "🍌".into(),
            looks: "a banana".into(),
            does: "spins".into(),
        },
    };
    assert!(help(New::Nothing, "").check(&["Kart"]).is_ok());
    assert!(help(New::Move, "kart").check(&["Kart"]).is_ok());
    assert!(help(New::Move, "Boat").check(&["Kart"]).is_err());
    assert!(help(New::Blocks, "").check(&["Kart"]).is_ok());
    assert!(help(New::Part, "Banana").check(&["Kart"]).is_ok());
    assert!(help(New::Part, "Kart").check(&["Kart"]).is_err());
    assert!(help(New::Part, "Banana").check(&["x"; 12]).is_err());
}

fn with_variables(variables: &str, board: &str) -> Play {
    let mut p = play(board);
    p.variables = serde_json::from_str(variables).unwrap_or_else(|e| panic!("{e}: {variables}"));
    p
}
const LEVEL: &str =
    r#"{"id": "level", "name": "Level", "type": "number", "of": "game", "start": 2, "show": true}"#;
const DANGER: &str = r#"{"id": "danger", "name": "Danger", "type": "number", "of": "game", "start": 0, "show": true, "steps": [
    {"id": "s1", "op": "count", "in": {"thing": "p1"}},
    {"id": "s2", "op": "multiply", "in": {"a": {"step": "s1"}, "b": {"var": "game.level"}}},
    {"id": "s3", "op": "compare", "in": {"a": {"var": "p2.health"}, "sign": "<", "b": 20}},
    {"id": "s4", "op": "if", "as": "number", "in": {"test": {"step": "s3"}, "then": 14, "else": {"step": "s2"}}}]}"#;

#[test]
fn a_child_makes_variables_and_works_them_out() {
    let anger = r#"{"id": "anger", "name": "Anger", "type": "words", "of": "p1", "start": "calm", "show": false}"#;
    let all = format!("[{LEVEL}, {DANGER}, {anger}]");
    let board = stack(
        r#"{"id": "1", "op": "start", "sub": {"do": [
        {"id": "2", "op": "change", "with": {"var": "game.level", "by": 1}},
        {"id": "3", "op": "setwords", "with": {"var": "p1.anger", "to": "furious"}},
        {"id": "4", "op": "show", "with": {"text": {"id": "5", "op": "join", "with": {"a": "Danger ", "b": {"id": "6", "op": "g.danger"}}}}},
        {"id": "7", "op": "say", "with": {"who": "p1", "text": {"id": "8", "op": "v.anger", "with": {"who": "p1"}}}}]}}"#,
    );
    let mut p = with_variables(&all, &board);
    p.check().unwrap();
    // It comes back from being saved just as it was.
    assert_eq!(
        serde_json::from_str::<Play>(&serde_json::to_string(&p).unwrap()).unwrap(),
        p
    );
    assert_eq!(
        p.tell(&known(), &made()),
        "(variables the child made)\nLevel (number) starts at 2\nDanger (number) is worked out:\n  \
         step 1: how many Monster\n  step 2: (step 1) × (Level)\n  step 3: (health of Player) is less than 20\n  \
         step 4: if (step 3) then 14 or else (step 2)\nAnger (text, each Monster has its own) starts at “calm”\n\n\
         (runs once, when the game starts)\nwhen the game starts\n  change Level by 1\n  set Anger of Monster to furious\n  \
         show (join Danger  (Danger)) on screen\n  Monster says (Anger of Monster)\n\n"
    );
    // All that they typed is checked, however deep it is.
    for t in ["Level", "Anger", "calm", "furious", "Danger"] {
        assert!(p.texts().contains(t), "{t}: {:?}", p.texts());
    }
    assert!(!p.texts().contains("game.level") && !p.texts().contains("p1"));
    let ideas = p.ideas(&made());
    for i in ["variables", "sums", "if and else", "comparing"] {
        assert!(ideas.contains(&i), "{i}: {ideas:?}");
    }
    // The AI may use a plain number, and nothing else.
    assert_eq!(p.taken(), ["danger", "anger"]);
    let mut t = tool("addScore");
    t.remembers[0].name = "danger".into();
    t.code = "game.vars.danger += amount".into();
    let around = Around {
        taken: &p.taken(),
        ..NOTHING
    };
    assert!(why(t.check(&around)).contains("can't change it"));
    // A sum takes as many as they like, up to six, and older rounding still opens.
    let sum = r#"[{"id": "sum", "name": "Sum", "type": "number", "of": "game", "start": 0, "show": true, "steps": [
        {"id": "s1", "op": "round", "in": {"a": 1.5, "way": "up"}},
        {"id": "s2", "op": "add", "in": {"a": {"step": "s1"}, "b": 2, "c": 3, "d": 4}}]}]"#;
    let q = with_variables(sum, "");
    q.check().unwrap();
    assert!(q.tell(&known(), &made()).contains("(step 1) + 2 + 3 + 4"));
    assert!(
        with_variables(&sum.replace("\"d\"", "\"g\""), "")
            .check()
            .is_err()
    );
    // With the monster go its own variables, and what read them.
    p.forget("p1");
    p.check().unwrap();
    assert!(p.variables.len() == 2 && !p.uses("v.anger") && p.uses("g.danger"));
    assert!(
        p.tell(&known()[1..], &made())
            .contains("how many something that's gone")
    );
}

#[test]
fn variables_that_make_no_sense_are_turned_down() {
    let turned = |all: &str| why(with_variables(all, "").check());
    let two = LEVEL.replace("\"level\"", "\"level2\"");
    assert!(turned(&format!("[{LEVEL}, {two}]")).contains("two variables called Level"));
    let a = r#"{"id": "a", "name": "A", "type": "number", "of": "game", "start": 0, "show": true, "steps": [{"id": "s1", "op": "add", "in": {"a": {"var": "game.b"}, "b": 1}}]}"#;
    let b = a
        .replace("game.b", "game.a")
        .replace("\"id\": \"a\"", "\"id\": \"b\"")
        .replace("\"A\"", "\"B\"");
    with_variables(&format!("[{a}]"), "").check().unwrap();
    assert!(turned(&format!("[{a}, {b}]")).contains("circle"));
    assert!(turned(&format!("[{}]", a.replace("game.b", "game.a"))).contains("circle"));
    let odd = [
        LEVEL.replace("\"level\"", "\"__proto__\""),
        LEVEL.replace("\"game\"", "\"everyone\""),
        LEVEL.replace("\"start\": 2", "\"start\": \"two\""),
        DANGER.replace("\"count\"", "\"explode\""),
        DANGER.replace("{\"step\": \"s1\"}", "{\"step\": \"s4\"}"),
        DANGER.replace("{\"step\": \"s1\"}", "\"lots\""),
        DANGER.replace("\"<\"", "\"<script>\""),
        DANGER.replace(", \"else\": {\"step\": \"s2\"}", ""),
    ];
    for v in odd {
        assert!(turned(&format!("[{v}]")).contains("doesn't belong"), "{v}");
    }
    let ask = DANGER
        .replace(
            "\"name\": \"Danger\", \"type\": \"number\"",
            "\"name\": \"Danger\", \"type\": \"ask\"",
        )
        .replace("\"start\": 0", "\"start\": false");
    assert!(turned(&format!("[{ask}]")).contains("should give yes or no"));
    let empty = LEVEL.replace("\"show\": true", "\"show\": true, \"steps\": []");
    assert!(turned(&format!("[{empty}]")).contains("1 to 20 steps"));
}
