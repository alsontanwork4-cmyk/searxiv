CREATE TABLE paper_likes (
    guest_id TEXT NOT NULL REFERENCES guests (id) ON DELETE CASCADE,
    arxiv_id TEXT NOT NULL REFERENCES papers (arxiv_id) ON DELETE CASCADE,
    created_at TEXT NOT NULL DEFAULT current_timestamp,
    PRIMARY KEY (guest_id, arxiv_id)
);

CREATE INDEX paper_likes_by_paper ON paper_likes (arxiv_id, created_at);

ALTER TABLE feed_cursors RENAME TO previous_feed_cursors;

CREATE TABLE feed_cursors (
    selection TEXT NOT NULL,
    sort_position TEXT NOT NULL,
    paper_date TEXT NOT NULL,
    arxiv_id TEXT NOT NULL,
    token TEXT NOT NULL UNIQUE,
    PRIMARY KEY (selection, sort_position, paper_date, arxiv_id)
);

INSERT INTO feed_cursors (selection, sort_position, paper_date, arxiv_id, token)
SELECT
    'tab=for-you' AS selection,
    json_quote(-coalesce(unixepoch(paper_date) / 86400, 0)) AS sort_position,
    paper_date,
    arxiv_id,
    token
FROM previous_feed_cursors;

DROP TABLE previous_feed_cursors;
