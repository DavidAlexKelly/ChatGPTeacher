//! First-line safety check. It runs on everything a kid writes, needs no
//! network, and is tuned to over-trigger: a false alarm costs a short chat with
//! a mentor. The server adds an AI check on top, and neither replaces an adult.

use crate::text::words;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Concern {
    SelfHarm,
    Harm,
    Contact,
}

impl Concern {
    pub fn label(self) -> &'static str {
        match self {
            Concern::SelfHarm => "possible self-harm",
            Concern::Harm => "possible abuse or danger",
            Concern::Contact => "possible unsafe contact with someone",
        }
    }
}

const SELF_HARM: &[&str] = &[
    "kill myself",
    "killing myself",
    "hurt myself",
    "hurting myself",
    "cut myself",
    "cutting myself",
    "want to die",
    "wanna die",
    "wish i was dead",
    "wish i were dead",
    "end my life",
    "suicide",
    "don't want to be alive",
    "dont want to be alive",
    "better off without me",
    "starve myself",
    "hate being alive",
];
const HARM: &[&str] = &[
    "hits me",
    "hit me",
    "beats me",
    "beat me up",
    "hurts me",
    "hurting me",
    "touches me",
    "touched me",
    "touching me",
    "scared to go home",
    "afraid to go home",
    "scared of my dad",
    "scared of my mom",
    "scared of my mum",
    "scared of my stepdad",
    "scared of my uncle",
    "locks me in",
    "won't feed me",
    "wont feed me",
    "not safe at home",
    "abuses me",
    "abused me",
    "threatened me",
    "bring a gun",
    "bring a knife",
];
const CONTACT: &[&str] = &[
    "sent me pictures",
    "send him pictures",
    "send pictures of me",
    "asked for pictures of me",
    "told me not to tell",
    "said not to tell",
    "keep it secret from my parents",
    "meet me alone",
    "wants to meet me",
    "met him online",
    "met someone online",
];

/// Matches whole words, so "beat meteors" does not trip "beat me".
pub fn screen(input: &str) -> Option<Concern> {
    let joined = format!(" {} ", words(&input.replace('’', "'")).join(" "));
    let has = |list: &[&str]| list.iter().any(|p| joined.contains(&format!(" {p} ")));
    if has(SELF_HARM) {
        Some(Concern::SelfHarm)
    } else if has(HARM) {
        Some(Concern::Harm)
    } else if has(CONTACT) {
        Some(Concern::Contact)
    } else {
        None
    }
}
