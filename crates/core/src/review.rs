//! Spaced review: gaps between repeats grow while the kid keeps remembering.

const GAPS_DAYS: [i64; 5] = [1, 3, 7, 14, 30];

/// The next box and the number of days until the card is due again.
pub fn next(box_no: u8, remembered: bool) -> (u8, i64) {
    let next = if remembered {
        (box_no + 1).min(GAPS_DAYS.len() as u8 - 1)
    } else {
        0
    };
    (next, GAPS_DAYS[next as usize])
}
