CREATE TABLE blind_votes (
    reviewer_id TEXT NOT NULL REFERENCES guests (id) ON DELETE CASCADE,
    attempt_id INTEGER NOT NULL REFERENCES deck_attempts (request_id),
    choice TEXT NOT NULL CHECK (choice IN ('A', 'B', 'tie')),
    PRIMARY KEY (reviewer_id, attempt_id)
);
