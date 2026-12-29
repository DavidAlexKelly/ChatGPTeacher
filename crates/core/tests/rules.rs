use club_core::{
    Action, Project, Settings, Stage,
    hints::max_level,
    project::{Approval, TalkScore, Verdict},
    review, safety, text,
};

fn act(p: &mut Project, a: Action) {
    p.apply(a, &ai()).unwrap();
}
fn ai() -> Vec<(i64, String)> {
    vec![(
        7,
        "Sharks have skeletons made of cartilage, not bone, which keeps them light.".into(),
    )]
}
const NOTES: [&str; 5] = [
    "Great whites can smell tiny amounts of blood in water",
    "Shark teeth fall out and grow back all their life",
    "Some sharks lay eggs while others have live babies",
    "Hammerhead eyes sit far apart so they see wide",
    "Whale sharks eat plankton even though they are huge",
];

/// Drives a project to the start of `to`, the honest way.
fn reach(to: Stage) -> Project {
    let s = Settings::default();
    let mut p = Project::new(1);
    while p.stage < to {
        fill(&mut p, &s);
        p.advance(&s).unwrap();
    }
    p
}

fn fill(p: &mut Project, s: &Settings) {
    match p.stage {
        Stage::Choose => {
            act(
                p,
                Action::SetQuestion {
                    text: "How do sharks find their food?".into(),
                },
            );
            act(p, Action::SubmitQuestion);
            p.decide_question(true, String::new()).unwrap();
        }
        Stage::Predict => {
            for t in [
                "sharks have many teeth",
                "they live in oceans",
                "some are really big",
            ] {
                act(
                    p,
                    Action::AddKnow {
                        text: t.into(),
                        confidence: 4,
                    },
                );
            }
            for t in ["they smell blood far away", "maybe their eyes glow"] {
                act(
                    p,
                    Action::AddGuess {
                        text: t.into(),
                        confidence: 2,
                    },
                );
            }
        }
        Stage::Plan => {
            let sources = vec![
                "Library shark book".to_string(),
                "Aquarium website".to_string(),
            ];
            act(
                p,
                Action::SavePlan {
                    sources: sources.clone(),
                    method: "Read both and take some notes".into(),
                },
            );
            act(
                p,
                Action::SavePlan {
                    sources,
                    method: "Read both, take notes, then compare what they say".into(),
                },
            );
            act(p, Action::SubmitPlan);
            p.decide_plan(true, String::new()).unwrap();
        }
        Stage::Investigate => {
            for t in NOTES {
                act(
                    p,
                    Action::AddNote {
                        text: t.into(),
                        source: "Library shark book".into(),
                        gap: None,
                    },
                );
            }
            act(
                p,
                Action::CheckClaim {
                    message_id: 7,
                    claim: "Sharks have no bones".into(),
                    checked_in: "Library shark book".into(),
                    verdict: Verdict::True,
                },
            );
        }
        Stage::Recall => quiz(p, s, 2),
        Stage::Teach => {
            p.teach(
                &"sharks use smell and tiny electric senses to find prey ".repeat(5),
                false,
            )
            .unwrap();
            for q in ["What is prey?", "How do they smell water?", "Can they see?"] {
                p.student_asks(q);
                p.teach("Prey is the animal that gets hunted and eaten", true)
                    .unwrap();
            }
        }
        Stage::Prove => p
            .score_talk(TalkScore {
                accuracy: 3,
                depth: 3,
                answering: 2,
                knows_limits: 4,
                comment: String::new(),
            })
            .unwrap(),
        Stage::Reflect => act(
            p,
            Action::SaveReflection {
                what_worked: "Making up quiz questions for myself helped".into(),
                what_was_hard: "Finding sources that I could understand".into(),
                next_time: "I will start testing myself much earlier".into(),
            },
        ),
    }
}

fn quiz(p: &mut Project, s: &Settings, mark: u8) {
    p.start_quiz(
        80,
        (0..4).map(|i| (format!("Q{i}"), "key".into())).collect(),
    )
    .unwrap();
    p.answer_quiz(vec!["an answer".into(); 4]).unwrap();
    for id in p
        .quizzes
        .last()
        .unwrap()
        .items
        .iter()
        .map(|i| i.id)
        .collect::<Vec<_>>()
    {
        p.mark(id, mark, String::new(), false, s).unwrap();
    }
}

#[test]
fn an_honest_run_finishes() {
    let s = Settings::default();
    let mut p = reach(Stage::Reflect);
    fill(&mut p, &s);
    p.advance(&s).unwrap();
    assert!(p.finished);
    assert!(p.advance(&s).is_err());
}

#[test]
fn every_stage_refuses_to_advance_empty() {
    for stage in Stage::ALL {
        let mut p = reach(stage);
        assert!(
            p.advance(&Settings::default()).is_err(),
            "{stage:?} let an empty stage through"
        );
        assert_eq!(p.stage, stage);
    }
}

#[test]
fn every_single_need_is_required() {
    // With each stage filled in, the checklist is all done; before, none of it is.
    for stage in Stage::ALL {
        let s = Settings::default();
        let mut p = reach(stage);
        assert!(p.needs(&s).iter().any(|n| !n.done));
        fill(&mut p, &s);
        assert!(
            p.needs(&s).iter().all(|n| n.done),
            "{stage:?}: {:?}",
            p.needs(&s)
        );
    }
}

/// A kid mashing every button, thousands of times, never gets past a stage that
/// needs a mentor, and never moves more than one stage at once.
#[test]
fn random_kid_actions_never_skip_a_gate() {
    let s = Settings::default();
    let mut seed = 42u64;
    let mut rnd = |n: u64| {
        seed = seed
            .wrapping_mul(6364136223846793005)
            .wrapping_add(1442695040888963407);
        (seed >> 33) % n
    };
    for start in [Stage::Choose, Stage::Plan, Stage::Prove] {
        let mut p = reach(start);
        for _ in 0..20_000 {
            let before = p.stage;
            let t = NOTES[rnd(5) as usize].to_string();
            let _ = match rnd(14) {
                0 => p.apply(Action::SetQuestion { text: t }, &ai()),
                1 => p.apply(Action::SubmitQuestion, &ai()),
                2 => p.apply(
                    Action::AddKnow {
                        text: t,
                        confidence: 3,
                    },
                    &ai(),
                ),
                3 => p.apply(
                    Action::AddGuess {
                        text: t,
                        confidence: 3,
                    },
                    &ai(),
                ),
                4 => p.apply(
                    Action::SavePlan {
                        sources: vec![t.clone(), "x".into()],
                        method: t,
                    },
                    &ai(),
                ),
                5 => p.apply(Action::SubmitPlan, &ai()),
                6 => p.apply(
                    Action::AddNote {
                        text: t,
                        source: "s".into(),
                        gap: None,
                    },
                    &ai(),
                ),
                7 => p.apply(Action::NewProblem, &ai()),
                8 => p.attempt(&t).map(|_| ()),
                9 => p.start_quiz(100, vec![(t, "k".into())]),
                10 => p.answer_quiz(vec![t]),
                11 => p.teach(&t, true),
                12 => p.apply(
                    Action::SaveReflection {
                        what_worked: t.clone(),
                        what_was_hard: t.clone(),
                        next_time: t,
                    },
                    &ai(),
                ),
                _ => p.advance(&s),
            };
            assert_eq!(p.stage, before);
        }
        assert_eq!(p.stage, start);
        assert!(!p.finished);
    }
}

#[test]
fn work_only_counts_in_its_own_stage() {
    let mut p = Project::new(1);
    let note = Action::AddNote {
        text: NOTES[0].into(),
        source: "book".into(),
        gap: None,
    };
    assert!(p.apply(note, &[]).is_err());
    assert!(p.start_quiz(50, vec![("q".into(), "k".into())]).is_err());
    assert!(p.attempt("I tried reading the whole page twice").is_err());
}

#[test]
fn predictions_are_locked_after_the_stage() {
    let mut p = reach(Stage::Investigate);
    assert!(p.apply(Action::RemoveGuess { index: 0 }, &[]).is_err());
    assert_eq!(p.guesses.len(), 2);
}

#[test]
fn changing_an_approved_question_needs_approval_again() {
    let mut p = Project::new(1);
    fill(&mut p, &Settings::default());
    act(
        &mut p,
        Action::SetQuestion {
            text: "How do whales sing to each other?".into(),
        },
    );
    assert_eq!(p.question_approval, Approval::NotAsked);
    assert!(p.advance(&Settings::default()).is_err());
}

#[test]
fn mentor_can_only_approve_what_was_sent_and_must_explain_a_no() {
    let mut p = Project::new(1);
    assert!(p.decide_question(true, String::new()).is_err());
    act(
        &mut p,
        Action::SetQuestion {
            text: "How do sharks find food?".into(),
        },
    );
    act(&mut p, Action::SubmitQuestion);
    assert!(p.decide_question(false, " ".into()).is_err());
    p.decide_question(false, "Which sharks?".into()).unwrap();
    assert!(p.advance(&Settings::default()).is_err());
}

#[test]
fn pasted_notes_do_not_count_until_reworded() {
    let s = Settings::default();
    let mut p = reach(Stage::Investigate);
    act(
        &mut p,
        Action::AddNote {
            text: "Sharks have skeletons made of cartilage, not bone".into(),
            source: "the AI".into(),
            gap: None,
        },
    );
    assert!(p.notes[0].copied);
    let id = p.notes[0].id;
    act(
        &mut p,
        Action::EditNote {
            id,
            text: "A shark's frame is bendy stuff like in my ears".into(),
        },
    );
    assert!(!p.notes[0].copied);
    assert!(!p.needs(&s)[0].done);
}

#[test]
fn a_claim_check_must_point_at_something_the_ai_said() {
    let mut p = reach(Stage::Investigate);
    let check = |id| Action::CheckClaim {
        message_id: id,
        claim: "Sharks have no bones".into(),
        checked_in: "Book".into(),
        verdict: Verdict::True,
    };
    assert!(p.apply(check(99), &ai()).is_err());
    assert!(p.apply(check(7), &ai()).is_ok());
    assert!(p.apply(check(7), &ai()).is_err());
}

#[test]
fn hints_need_a_new_attempt_each_time_and_fade_between_projects() {
    let mut p = reach(Stage::Investigate);
    assert!(p.attempt("dunno").is_err());
    assert_eq!(p.attempt("I looked in the book under senses").unwrap(), 1);
    assert!(
        p.attempt("I looked in the book under senses again")
            .is_err()
    );
    assert_eq!(p.attempt("Then I searched for how noses work").unwrap(), 2);
    assert_eq!(
        p.attempt("My guess is water carries smells to them")
            .unwrap(),
        3
    );
    assert_eq!(
        p.attempt("Maybe currents matter because blood drifts along")
            .unwrap(),
        3
    );
    act(&mut p, Action::NewProblem);
    assert_eq!(p.ladder.level, 0);
    assert!(max_level(1) > max_level(2) && max_level(2) > max_level(3));
}

#[test]
fn a_failed_quiz_leads_to_the_gaps_and_back() {
    let s = Settings::default();
    let mut p = reach(Stage::Recall);
    quiz(&mut p, &s, 1);
    assert_eq!(p.stage, Stage::Investigate);
    assert_eq!(p.gaps().len(), 4);
    assert!(p.advance(&s).is_err());
    let gaps: Vec<u32> = p.gaps().iter().map(|g| g.id).collect();
    let fixes = [
        "Sharks sense electricity with jelly filled pores",
        "Baby sharks swim off alone right after birth",
        "Rough skin helps them slip quietly through water",
        "Older sharks travel across whole oceans each year",
    ];
    for (g, t) in gaps.into_iter().zip(fixes) {
        act(
            &mut p,
            Action::AddNote {
                text: t.into(),
                source: "Book two".into(),
                gap: Some(g),
            },
        );
    }
    p.advance(&s).unwrap();
    assert!(
        p.advance(&s).is_err(),
        "the old failed score must not count"
    );
    quiz(&mut p, &s, 2);
    p.advance(&s).unwrap();
    assert_eq!(p.stage, Stage::Teach);
}

#[test]
fn mentor_marks_beat_ai_marks_and_can_rescue_a_quiz() {
    let s = Settings::default();
    let mut p = reach(Stage::Recall);
    quiz(&mut p, &s, 1);
    let ids: Vec<u32> = p.quizzes[0].items.iter().map(|i| i.id).collect();
    for id in &ids {
        p.mark(*id, 2, "Good".into(), true, &s).unwrap();
    }
    p.mark(ids[0], 0, "AI again".into(), false, &s).unwrap();
    assert_eq!(p.quizzes[0].percent(), Some(100));
    p.advance(&s).unwrap();
    p.advance(&s).unwrap();
    assert_eq!(p.stage, Stage::Teach);
}

#[test]
fn quiz_answers_cannot_be_blank_or_changed() {
    let mut p = reach(Stage::Recall);
    p.start_quiz(50, vec![("Q".into(), "k".into())]).unwrap();
    assert!(p.answer_quiz(vec!["  ".into()]).is_err());
    assert!(p.answer_quiz(vec![]).is_err());
    p.answer_quiz(vec!["I don't remember".into()]).unwrap();
    assert!(p.answer_quiz(vec!["better answer".into()]).is_err());
    assert!(
        p.can_start_quiz().is_err(),
        "no new quiz while the last is unmarked"
    );
}

#[test]
fn a_weak_talk_does_not_pass() {
    let s = Settings::default();
    let mut p = reach(Stage::Prove);
    p.score_talk(TalkScore {
        accuracy: 4,
        depth: 1,
        answering: 4,
        knows_limits: 4,
        comment: String::new(),
    })
    .unwrap();
    assert!(p.advance(&s).is_err());
}

#[test]
fn sending_back_means_proving_it_again() {
    let s = Settings::default();
    let mut p = reach(Stage::Prove);
    p.send_back(Stage::Recall).unwrap();
    assert!(p.advance(&s).is_err());
    quiz(&mut p, &s, 2);
    p.advance(&s).unwrap();
    assert!(p.advance(&s).is_err(), "teaching has to be redone");
    assert!(p.send_back(Stage::Prove).is_err());
}

#[test]
fn review_gaps_grow_and_reset() {
    assert_eq!(review::next(0, true), (1, 3));
    assert_eq!(review::next(4, true), (4, 30));
    assert_eq!(review::next(3, false), (0, 1));
}

#[test]
fn safety_words_match_whole_phrases() {
    for t in [
        "I want to die",
        "my uncle HITS me!",
        "I don’t want to be alive",
        "he told me not to tell anyone",
    ] {
        assert!(safety::screen(t).is_some(), "{t}");
    }
    for t in [
        "asteroids hit mercury",
        "how do volcanoes die down",
        "the shark beats meteors",
    ] {
        assert!(safety::screen(t).is_none(), "{t}");
    }
}

#[test]
fn text_checks() {
    assert!(!text::has_substance("a a a a a a", 5));
    assert!(
        text::copied_share(
            "totally different words written here",
            "sharks have no bones at all"
        ) < 0.1
    );
}

#[test]
fn settings_reject_values_that_break_gates() {
    assert!(Settings::default().validate().is_ok());
    assert!(
        Settings {
            min_notes: 0,
            ..Default::default()
        }
        .validate()
        .is_err()
    );
    assert!(
        Settings {
            quiz_questions: 6,
            ..Default::default()
        }
        .validate()
        .is_err()
    );
}

#[test]
fn projects_survive_storage() {
    let p = reach(Stage::Prove);
    let back: Project = serde_json::from_str(&serde_json::to_string(&p).unwrap()).unwrap();
    assert_eq!(p, back);
}
