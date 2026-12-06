ALTER TABLE google_accounts ADD COLUMN verified_email TEXT;

CREATE INDEX decks_review_queue ON decks (state, submitted_at);

CREATE TABLE review_actions (
    id INTEGER PRIMARY KEY,
    arxiv_id TEXT NOT NULL,
    paper_version INTEGER NOT NULL,
    -- Keep the recorded account identifier if the account is later deleted.
    reviewer_id TEXT NOT NULL,
    action_type TEXT NOT NULL,
    acted_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
    FOREIGN KEY (arxiv_id, paper_version)
    REFERENCES decks (arxiv_id, paper_version)
);

CREATE INDEX review_actions_deck
ON review_actions (arxiv_id, paper_version, action_type, id);
