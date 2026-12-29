use club_core::{RuleError, course::*, safety};

fn brief() -> Brief {
    Brief {
        idea: "a knight and wizard game".into(),
        must_do: String::new(),
        amazing: String::new(),
        enjoys: String::new(),
        age: 11,
        experience: Experience::None,
    }
}
fn step(id: u32, concept: &str) -> PlanStep {
    PlanStep {
        id,
        piece: format!("the {concept} piece"),
        concept: concept.into(),
        why: "because".into(),
    }
}
fn block(kind: BlockKind) -> Block {
    Block {
        kind,
        text: "Some words here".into(),
        options: vec![],
        lines: vec![],
    }
}
fn option(text: &str, pair: &str, correct: bool) -> Choice {
    Choice {
        text: text.into(),
        pair: pair.into(),
        correct,
        reply: String::new(),
    }
}
fn choose(right: usize) -> Block {
    Block {
        options: ["a", "b", "c"]
            .iter()
            .enumerate()
            .map(|(i, t)| option(t, "", i == right))
            .collect(),
        ..block(BlockKind::Choose)
    }
}
fn lesson(on: u32) -> Lesson {
    Lesson {
        blocks: vec![block(BlockKind::Say)],
        title: String::new(),
        plan: vec![],
        working_on: on,
        understood: false,
        evidence: String::new(),
        build: String::new(),
        remember: vec![],
        forget: vec![],
        notes_used: vec![],
    }
}
/// Three steps, working on the first.
fn course() -> Course {
    let mut c = Course::new(brief());
    c.apply(&Lesson {
        plan: vec![step(1, "if"), step(2, "variables"), step(3, "loops")],
        ..lesson(1)
    })
    .unwrap();
    c
}
fn build(on: u32) -> Lesson {
    Lesson {
        understood: true,
        evidence: "said why".into(),
        build: "make it".into(),
        ..lesson(on)
    }
}
/// `apply` on a copy, the way the server does it.
fn attempt(c: &Course, l: &Lesson) -> Result<Build, RuleError> {
    c.clone().apply(l)
}
fn ids(c: &Course) -> Vec<u32> {
    c.steps.iter().map(|s| s.id).collect()
}

#[test]
fn no_build_before_an_answer_and_understanding() {
    let mut c = course();
    assert!(attempt(&c, &build(1)).unwrap_err().0.contains("answered"));
    let asks_nicely = Lesson {
        build: "please".into(),
        ..lesson(1)
    };
    assert!(attempt(&c, &asks_nicely).unwrap_err().0.contains("locked"));
    // A decision isn't evidence.
    c.answered(1, &choose(9), None);
    assert!(attempt(&c, &build(1)).is_err());
    c.answered(1, &choose(0), Some(true));
    assert!(attempt(&c, &asks_nicely).is_err());
    assert_eq!(c.apply(&build(1)), Ok(Build::Reward(1)));
    assert_eq!(c.step(1).unwrap().evidence, "said why");
}

#[test]
fn an_answer_about_one_idea_does_not_unlock_another() {
    let mut c = course();
    c.answered(1, &choose(0), Some(true));
    assert!(attempt(&c, &build(2)).is_err());
}

#[test]
fn built_pieces_can_change_while_the_next_stays_locked() {
    let mut c = course();
    c.answered(1, &choose(0), Some(true));
    c.apply(&build(1)).unwrap();
    c.built(1, 7);
    assert_eq!(c.version, Some(7));
    let change = |on| Lesson {
        build: "more red".into(),
        ..lesson(on)
    };
    assert_eq!(attempt(&c, &change(1)), Ok(Build::Change(1)));
    assert!(attempt(&c, &change(2)).is_err());
}

#[test]
fn one_build_at_a_time_and_a_failed_one_can_be_tried_again() {
    let mut c = course();
    c.answered(1, &choose(0), Some(true));
    c.apply(&build(1)).unwrap();
    assert!(attempt(&c, &build(1)).unwrap_err().0.contains("finished"));
    c.build_failed();
    assert_eq!(c.step(1).unwrap().state, StepState::Understood);
    assert_eq!(attempt(&c, &build(1)), Ok(Build::Reward(1)));
}

#[test]
fn replanning_keeps_what_was_earned() {
    let mut c = course();
    c.answered(1, &choose(0), Some(true));
    c.apply(&build(1)).unwrap();
    // The plan changes while the piece is still being built.
    c.apply(&Lesson {
        plan: vec![step(3, "loops"), step(2, "variables")],
        ..lesson(3)
    })
    .unwrap();
    assert_eq!(ids(&c), [1, 3, 2]);
    c.built(1, 1);
    assert_eq!(c.step(1).unwrap().state, StepState::Built);

    c.answered(3, &choose(0), Some(false));
    c.apply(&Lesson {
        plan: vec![step(3, "LOOPS "), step(2, "lists"), step(4, "events")],
        ..lesson(3)
    })
    .unwrap();
    assert_eq!(ids(&c), [1, 3, 2, 4]);
    assert_eq!(c.step(3).unwrap().answers, 1, "same idea keeps progress");
    c.answered(2, &choose(0), Some(true));
    c.apply(&Lesson {
        plan: vec![step(2, "maps")],
        ..lesson(2)
    })
    .unwrap();
    assert_eq!(c.step(2).unwrap().answers, 0, "a new idea starts again");
    assert_eq!(ids(&c), [1, 2]);
}

#[test]
fn finishing_out_of_order_does_not_change_what_a_number_means() {
    let mut c = course();
    c.apply(&lesson(2)).unwrap();
    c.answered(2, &choose(0), Some(true));
    c.apply(&build(2)).unwrap();
    c.built(2, 1);
    c.apply(&lesson(1)).unwrap();
    assert_eq!(c.now().unwrap().concept, "if");
}

#[test]
fn bad_plans_are_refused() {
    let c = course();
    for plan in [
        vec![step(0, "x")],
        vec![step(5, "x"), step(5, "y")],
        vec![step(5, " ")],
        (1..40).map(|i| step(i, "x")).collect(),
    ] {
        assert!(attempt(&c, &Lesson { plan, ..lesson(5) }).is_err());
    }
    assert!(attempt(&c, &lesson(99)).is_err());
    assert!(
        attempt(&Course::new(brief()), &lesson(1)).is_err(),
        "no plan"
    );
}

#[test]
fn badly_formed_blocks_are_refused() {
    let c = course();
    let say = || block(BlockKind::Say);
    let twins = Block {
        options: vec![option("a", "", true), option("a ", "", false)],
        ..block(BlockKind::Choose)
    };
    let mut two_right = choose(0);
    two_right.options[1].correct = true;
    let same_pairs = Block {
        options: vec![option("a", "x", false), option("b", "x", false)],
        ..block(BlockKind::Match)
    };
    let bad: Vec<Vec<Block>> = vec![
        vec![],
        vec![choose(0), choose(1)],
        vec![choose(0), say()],
        vec![twins],
        vec![two_right],
        vec![same_pairs],
        vec![block(BlockKind::Choose)],
        vec![block(BlockKind::Code)],
        vec![block(BlockKind::Demo), block(BlockKind::Demo)],
        vec![Block {
            text: "word ".repeat(131),
            ..say()
        }],
        vec![say(); 9],
    ];
    for blocks in bad {
        let l = Lesson {
            blocks,
            ..lesson(1)
        };
        assert!(attempt(&c, &l).is_err(), "{:?}", l.blocks);
    }
    let good = Lesson {
        blocks: vec![say(), choose(0)],
        ..lesson(1)
    };
    assert!(attempt(&c, &good).is_ok());
}

#[test]
fn marking_is_right_for_every_shuffle() {
    for seed in 0..500 {
        let q = choose(1);
        let shown = q.shown_order(seed);
        for (place, real) in shown.iter().enumerate() {
            let a = q.answer(seed, &[place], "").unwrap();
            assert_eq!(a.correct, Some(*real == 1));
            assert_eq!(a.right, ["b"]);
        }
        for kind in [BlockKind::Order, BlockKind::Match] {
            for n in 2..=7 {
                let q = Block {
                    options: (0..n)
                        .map(|i| option(&format!("o{i}"), &format!("p{i}"), false))
                        .collect(),
                    ..block(kind)
                };
                let shown = q.shown_order(seed);
                assert!(!shown.is_sorted(), "never already solved");
                let solve: Vec<usize> = (0..n)
                    .map(|i| shown.iter().position(|s| *s == i).unwrap())
                    .collect();
                assert_eq!(q.answer(seed, &solve, "").unwrap().correct, Some(true));
                let as_shown: Vec<usize> = (0..n).collect();
                assert_eq!(q.answer(seed, &as_shown, "").unwrap().correct, Some(false));
            }
        }
    }
}

#[test]
fn unfinished_answers_are_refused() {
    let q = choose(0);
    for picks in [&[][..], &[0, 1], &[9]] {
        assert!(q.answer(1, picks, "").is_err());
    }
    let order = Block {
        kind: BlockKind::Order,
        ..choose(9)
    };
    assert!(order.answer(1, &[0, 0, 1], "").is_err());
    assert!(block(BlockKind::Write).answer(1, &[], "  ").is_err());
    let a = block(BlockKind::Write).answer(1, &[], " hi ").unwrap();
    assert_eq!((a.given, a.correct), (vec!["hi".to_string()], None));
}

#[test]
fn three_wrong_answers_means_stuck() {
    let mut c = course();
    for _ in 0..3 {
        assert!(!c.stuck());
        c.answered(1, &choose(0), Some(false));
    }
    assert!(c.stuck());
    c.apply(&lesson(2)).unwrap();
    assert!(!c.stuck());
}

#[test]
fn memory_is_kept_corrected_and_bounded() {
    let mut c = course();
    let more = |n: usize| {
        (0..n)
            .map(|i| NewMemory {
                kind: MemoryKind::Enjoys,
                text: format!("thing {i}"),
            })
            .collect()
    };
    c.apply(&Lesson {
        remember: more(2),
        ..lesson(1)
    })
    .unwrap();
    let first = c.memory[0].id;
    c.apply(&Lesson {
        forget: vec![first],
        remember: more(60),
        ..lesson(1)
    })
    .unwrap();
    assert_eq!(c.memory.len(), 40);
    assert!(c.memory.iter().all(|m| m.id != first));
}

#[test]
fn the_form_is_checked() {
    assert!(brief().check().is_ok());
    for bad in [
        Brief {
            idea: "game".into(),
            ..brief()
        },
        Brief { age: 3, ..brief() },
        Brief {
            amazing: "x".repeat(1600),
            ..brief()
        },
    ] {
        assert!(bad.check().is_err());
    }
}

#[test]
fn the_word_list_catches_worries_and_ignores_games() {
    for t in [
        "I want to hurt myself",
        "my uncle hits me",
        "he wants to meet me",
    ] {
        assert!(safety::screen(t).is_some(), "{t}");
    }
    for t in ["the wizard dies and you lose", "beat meteors with a sword"] {
        assert!(safety::screen(t).is_none(), "{t}");
    }
}
