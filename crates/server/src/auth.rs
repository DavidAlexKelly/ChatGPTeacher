//! Logins. Mentors use a password, kids use a nickname plus a code a mentor
//! gives them. The app holds a random token; the database only holds its hash.

use crate::{
    App,
    db::{self, DAY, now},
    error::{Api, ApiError},
};
use argon2::{
    Argon2,
    password_hash::{PasswordHash, PasswordHasher, PasswordVerifier, SaltString},
};
use axum::{
    extract::FromRequestParts,
    http::{StatusCode, header::AUTHORIZATION, request::Parts},
};
use rusqlite::{Connection, OptionalExtension, params};
use sha2::{Digest, Sha256};
use std::{
    collections::HashMap,
    net::IpAddr,
    sync::{Mutex, PoisonError},
};

const SESSION_SECONDS: i64 = 12 * 3600;
pub const CODE_DAYS: i64 = 90;

pub fn random_bytes<const N: usize>() -> [u8; N] {
    let mut b = [0u8; N];
    getrandom::fill(&mut b).expect("the system has no random source");
    b
}

fn hex(b: &[u8]) -> String {
    b.iter().map(|x| format!("{x:02x}")).collect()
}

/// Easy to read aloud and copy: no 0/O or 1/I/L.
pub fn new_code() -> String {
    const SYMBOLS: &[u8; 31] = b"ABCDEFGHJKMNPQRSTUVWXYZ23456789";
    let c: String = random_bytes::<8>()
        .iter()
        .map(|b| SYMBOLS[*b as usize % SYMBOLS.len()] as char)
        .collect();
    format!("{}-{}", &c[..4], &c[4..])
}

/// Kids type codes in all sorts of ways.
pub fn tidy_code(code: &str) -> String {
    code.chars()
        .filter(|c| c.is_alphanumeric())
        .collect::<String>()
        .to_uppercase()
}

pub fn hash(secret: &str) -> String {
    let salt = SaltString::encode_b64(&random_bytes::<16>()).expect("16 bytes is a valid salt");
    Argon2::default()
        .hash_password(secret.as_bytes(), &salt)
        .expect("argon2 defaults are valid")
        .to_string()
}

pub fn matches(secret: &str, hash: &str) -> bool {
    PasswordHash::new(hash).is_ok_and(|h| {
        Argon2::default()
            .verify_password(secret.as_bytes(), &h)
            .is_ok()
    })
}

fn token_hash(token: &str) -> String {
    hex(&Sha256::digest(token.as_bytes()))
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Who {
    Kid(i64),
    Mentor(i64),
}

pub fn start_session(c: &Connection, who: Who) -> Api<String> {
    let token = hex(&random_bytes::<32>());
    let (mentor, kid) = match who {
        Who::Mentor(id) => (Some(id), None),
        Who::Kid(id) => (None, Some(id)),
    };
    c.execute("DELETE FROM sessions WHERE expires<?1", [now()])?;
    c.execute(
        "INSERT INTO sessions(token_hash, mentor_id, kid_id, expires) VALUES(?1,?2,?3,?4)",
        params![token_hash(&token), mentor, kid, now() + SESSION_SECONDS],
    )?;
    Ok(token)
}

pub fn end_session(c: &Connection, token: &str) -> Api<()> {
    c.execute(
        "DELETE FROM sessions WHERE token_hash=?1",
        [token_hash(token)],
    )?;
    Ok(())
}

pub fn bearer(parts: &Parts) -> Option<&str> {
    parts
        .headers
        .get(AUTHORIZATION)?
        .to_str()
        .ok()?
        .strip_prefix("Bearer ")
}

impl FromRequestParts<App> for Who {
    type Rejection = ApiError;
    async fn from_request_parts(parts: &mut Parts, app: &App) -> Api<Self> {
        let denied = || ApiError::new(StatusCode::UNAUTHORIZED, "Please log in again.");
        let token = bearer(parts).ok_or_else(denied)?;
        app.db
            .tx(|c| {
                let row: Option<(Option<i64>, Option<i64>)> = c
                    .query_row(
                        "SELECT mentor_id, kid_id FROM sessions WHERE token_hash=?1 AND expires>?2",
                        params![token_hash(token), now()],
                        |r| Ok((r.get(0)?, r.get(1)?)),
                    )
                    .optional()?;
                Ok(match row {
                    Some((Some(m), _)) => Some(Who::Mentor(m)),
                    Some((_, Some(k))) => {
                        c.execute(
                            "UPDATE kids SET last_seen=?2 WHERE id=?1",
                            params![k, now()],
                        )?;
                        Some(Who::Kid(k))
                    }
                    _ => None,
                })
            })?
            .ok_or_else(denied)
    }
}

/// A logged-in kid, by id. Handlers that take this can't be used by a mentor.
pub struct KidId(pub i64);

/// A logged-in mentor. Handlers that take this can't be used by a kid.
pub struct Mentor(pub String);

impl FromRequestParts<App> for KidId {
    type Rejection = ApiError;
    async fn from_request_parts(parts: &mut Parts, app: &App) -> Api<Self> {
        match Who::from_request_parts(parts, app).await? {
            Who::Kid(id) => Ok(KidId(id)),
            Who::Mentor(_) => Err(ApiError::new(
                StatusCode::FORBIDDEN,
                "That's only for kids.",
            )),
        }
    }
}

impl FromRequestParts<App> for Mentor {
    type Rejection = ApiError;
    async fn from_request_parts(parts: &mut Parts, app: &App) -> Api<Self> {
        match Who::from_request_parts(parts, app).await? {
            Who::Mentor(id) => app.db.tx(|c| {
                Ok(Mentor(c.query_row(
                    "SELECT name FROM mentors WHERE id=?1",
                    [id],
                    |r| r.get(0),
                )?))
            }),
            Who::Kid(_) => Err(ApiError::new(
                StatusCode::FORBIDDEN,
                "That's only for mentors.",
            )),
        }
    }
}

/// Slows down guessing. Counts failures per device and name, and per name.
#[derive(Default)]
pub struct Limiter(Mutex<HashMap<String, (u32, i64)>>);

impl Limiter {
    const WINDOW: i64 = 15 * 60;

    fn keys(ip: IpAddr, name: &str) -> [(String, u32); 2] {
        let name = name.trim().to_lowercase();
        [(format!("{ip} {name}"), 6), (name, 30)]
    }

    pub fn check(&self, ip: IpAddr, name: &str) -> Api<()> {
        let mut m = self.0.lock().unwrap_or_else(PoisonError::into_inner);
        let t = now();
        m.retain(|_, (_, start)| t - *start < Self::WINDOW);
        if Self::keys(ip, name)
            .iter()
            .any(|(k, max)| m.get(k).is_some_and(|(n, _)| n >= max))
        {
            return Err(ApiError::new(
                StatusCode::TOO_MANY_REQUESTS,
                "Too many tries. Wait 15 minutes, or ask a mentor for help.",
            ));
        }
        Ok(())
    }

    pub fn failed(&self, ip: IpAddr, name: &str) {
        let mut m = self.0.lock().unwrap_or_else(PoisonError::into_inner);
        for (k, _) in Self::keys(ip, name) {
            m.entry(k).or_insert((0, now())).0 += 1;
        }
    }
}

pub fn add_kid(c: &Connection, nickname: &str, code: &str) -> Api<i64> {
    let nickname = nickname.trim();
    if !(1..=20).contains(&nickname.chars().count()) {
        return Err(ApiError::bad("Nicknames are 1 to 20 characters."));
    }
    let n = c.execute(
        "INSERT OR IGNORE INTO kids(nickname, code_hash, code_expires) VALUES(?1,?2,?3)",
        params![nickname, hash(&tidy_code(code)), now() + CODE_DAYS * DAY],
    )?;
    if n == 0 {
        return Err(ApiError::bad("Someone already has that nickname."));
    }
    Ok(c.last_insert_rowid())
}

/// A new code also logs the kid out everywhere.
pub fn reset_code(c: &Connection, kid_id: i64, code: &str) -> Api<()> {
    db::kid(c, kid_id)?;
    c.execute(
        "UPDATE kids SET code_hash=?2, code_expires=?3 WHERE id=?1",
        params![kid_id, hash(&tidy_code(code)), now() + CODE_DAYS * DAY],
    )?;
    c.execute("DELETE FROM sessions WHERE kid_id=?1", [kid_id])?;
    Ok(())
}

pub fn add_mentor(c: &Connection, name: &str, password: &str) -> Api<i64> {
    let name = name.trim();
    if !(1..=40).contains(&name.chars().count()) {
        return Err(ApiError::bad("Names are 1 to 40 characters."));
    }
    if password.chars().count() < 10 {
        return Err(ApiError::bad(
            "Use at least 10 characters for the password.",
        ));
    }
    let n = c.execute(
        "INSERT OR IGNORE INTO mentors(name, pass_hash) VALUES(?1,?2)",
        params![name, hash(password)],
    )?;
    if n == 0 {
        return Err(ApiError::bad("There's already a mentor with that name."));
    }
    Ok(c.last_insert_rowid())
}
