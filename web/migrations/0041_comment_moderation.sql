CREATE TABLE comment_reports (
    comment_id TEXT NOT NULL REFERENCES comments (id) ON DELETE CASCADE,
    guest_id TEXT NOT NULL REFERENCES guests (id) ON DELETE CASCADE,
    paper_version INTEGER NOT NULL,
    reason TEXT NOT NULL,
    reported_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
    dismissed INTEGER NOT NULL DEFAULT 0 CHECK (dismissed IN (0, 1)),
    PRIMARY KEY (comment_id, guest_id)
);

CREATE INDEX comment_reports_by_guest ON comment_reports (guest_id);

ALTER TABLE review_actions ADD COLUMN comment_id TEXT REFERENCES comments (id);
