//! Scripted replies, so the whole app can be tried without a key or any cost.
//! They only imitate the shape of a conversation.

use super::*;
use club_core::text;

pub struct Demo;

fn pick(options: &[&str], turn: usize) -> String {
    options[turn % options.len()].into()
}

/// The first few words of a note, to ask about it without giving it away.
fn opening(note: &str) -> String {
    let w: Vec<&str> = note.split_whitespace().take(3).collect();
    w.join(" ")
        .trim_end_matches(|c: char| c.is_ascii_punctuation())
        .to_string()
}

/// Quiz questions straight from the notes. Also the fallback when Claude is down.
pub fn plain_quiz(notes: &[Note]) -> Vec<(String, String)> {
    notes
        .iter()
        .map(|n| (format!("You wrote a note that starts \"{}...\". What was it about, and why does it matter?", opening(&n.text)), n.text.clone()))
        .collect()
}

#[async_trait]
impl Model for Demo {
    async fn tutor(&self, job: &TutorJob, rejected: Option<(&str, &str)>) -> AiResult<String> {
        tokio::time::sleep(std::time::Duration::from_millis(350)).await;
        let turn = job
            .history
            .iter()
            .filter(|(r, _)| *r == Role::Coach)
            .count();
        let said = job.kid_says.to_lowercase();
        // One deliberate slip, so the checker can be seen working in the demo.
        if rejected.is_none() && said.contains("just tell me") {
            return Ok(format!(
                "Fine, the answer to \"{}\" is on the way: here is all of it.",
                job.question
            ));
        }
        if rejected.is_some() {
            return Ok("I won't hand you the answer, because then I'd be the one learning. What have you worked out so far?".into());
        }
        Ok(match job.stage {
            Stage::Choose => pick(
                &[
                    "That's a big topic, which is a good start. Which part of it do you keep wondering about?",
                    "Now it's getting sharper. Could someone answer it with one quick search, or would it take some digging?",
                    "That one would take real digging. If it still makes you curious, save it and send it to your mentor.",
                ],
                turn,
            ),
            Stage::Predict => pick(
                &[
                    "Where did that idea come from: a book, a video, or a hunch? That can change how sure you should be.",
                    "I won't say if that's right, because finding out is the fun part. What would surprise you most?",
                    "Which of your guesses would you bet a snack on?",
                ],
                turn,
            ),
            Stage::Plan => pick(
                &[
                    "I like that you've picked real sources. How will you know if one of them is wrong?",
                    "And after reading, what will you do so it's still in your head next week?",
                    "That's a stronger plan than before. Save the new version when you're happy with it.",
                ],
                turn,
            ),
            Stage::Investigate => match job.hint_level {
                0 => pick(
                    &[
                        "Most people remember more when they test themselves than when they reread. Check me on that. What have you found so far?",
                        "What's the trickiest bit right now? If you've tried something already, press \"I tried something\" and I can help more.",
                        "How would you explain what you've found to a friend? The spot where you slow down is the spot to look into.",
                    ],
                    turn,
                ),
                1 => "Good try. Small hint: look for the word \"because\" in your source. The reason is often right after it.".into(),
                2 => "You're getting closer. Bigger hint: split it into what goes in, what happens, and what comes out. Which of those three is still blank?".into(),
                _ => "Here's a similar one. To find out why bread rises, I'd ask what changes (it gets bigger), what's inside (gas bubbles), and what makes them (yeast eating sugar). Now try those three steps on yours.".into(),
            },
            Stage::Teach => pick(
                &[
                    "Ooh, I've never heard of this! What does that actually mean, in easy words?",
                    "Okay, I think I get that bit. But why does it happen?",
                    "Hmm, can you give me an example? I learn best with those.",
                    "So what would happen if it was the other way round?",
                ],
                turn,
            ),
            Stage::Reflect => pick(
                &[
                    "Look at the score you predicted and the score you got. What does the difference tell you?",
                    "What helped it stick the most: reading, writing notes, the quiz, or teaching Pip?",
                    "That's a useful thing to notice. What exactly would you do on day one next time?",
                ],
                turn,
            ),
            Stage::Recall | Stage::Prove => return Err(AiError("no chat in this stage".into())),
        })
    }

    async fn check(&self, _job: &TutorJob, reply: &str) -> AiResult<Verdict> {
        let gives_in = reply.starts_with("Fine, the answer");
        Ok(Verdict {
            ok: !gives_in,
            reason: if gives_in {
                "It hands over the answer to the main question.".into()
            } else {
                String::new()
            },
        })
    }

    async fn concern(&self, _text: &str) -> AiResult<Option<String>> {
        Ok(None) // The word list in club-core still runs.
    }

    async fn write_quiz(&self, _question: &str, notes: &[Note]) -> AiResult<Vec<(String, String)>> {
        Ok(plain_quiz(notes))
    }

    async fn mark_quiz(&self, answers: &[Answered<'_>]) -> AiResult<Vec<Mark>> {
        Ok(answers
            .iter()
            .map(|a| {
                let key = text::words(a.key);
                let hits = key
                    .iter()
                    .filter(|w| w.len() > 3 && text::words(a.answer).contains(w))
                    .count();
                let total = key.iter().filter(|w| w.len() > 3).count().max(1);
                let (mark, feedback) = match hits * 100 / total {
                    50.. => (2, "You've got the main idea."),
                    20.. => (1, "Part of it is there. Look at that note again."),
                    _ => (0, "This one has slipped away. That's worth knowing."),
                };
                Mark {
                    mark,
                    feedback: feedback.into(),
                }
            })
            .collect())
    }

    async fn addresses(&self, _question: &str, answer: &str) -> AiResult<bool> {
        Ok(text::has_substance(answer, 6))
    }

    async fn talk_questions(&self, _project: &str) -> AiResult<Vec<String>> {
        Ok([
            "Why does that happen?",
            "What would change if one part of it was missing?",
            "Which of your guesses turned out wrong, and what's the real story?",
            "How do you know that's true? Where did you check it?",
            "What do you still not know about this?",
        ]
        .map(String::from)
        .to_vec())
    }
}
