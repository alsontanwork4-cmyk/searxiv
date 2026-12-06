CREATE TABLE likes (
    guest_id TEXT NOT NULL REFERENCES guests (id),
    arxiv_id TEXT NOT NULL REFERENCES papers (arxiv_id),
    liked_at TEXT NOT NULL DEFAULT current_timestamp,
    PRIMARY KEY (guest_id, arxiv_id)
);

CREATE INDEX likes_by_paper ON likes (arxiv_id);
