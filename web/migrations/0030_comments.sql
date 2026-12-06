CREATE TABLE comments (
    id TEXT PRIMARY KEY NOT NULL,
    arxiv_id TEXT NOT NULL REFERENCES papers (arxiv_id),
    guest_id TEXT NOT NULL REFERENCES guests (id),
    body TEXT NOT NULL,
    parent_id TEXT REFERENCES comments (id),
    slide_index INTEGER CHECK (slide_index > 0),
    created_at TEXT NOT NULL DEFAULT current_timestamp,
    deleted_at TEXT
);

CREATE INDEX comments_by_paper ON comments (arxiv_id, created_at, id);
CREATE INDEX comments_by_parent ON comments (parent_id);

CREATE TABLE comment_likes (
    comment_id TEXT NOT NULL REFERENCES comments (id),
    guest_id TEXT NOT NULL REFERENCES guests (id),
    PRIMARY KEY (comment_id, guest_id)
);
