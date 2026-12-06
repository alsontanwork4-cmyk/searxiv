CREATE TABLE reading_progress (
    guest_id TEXT NOT NULL REFERENCES guests (id) ON DELETE CASCADE,
    arxiv_id TEXT NOT NULL REFERENCES papers (arxiv_id) ON DELETE CASCADE,
    furthest_slide INTEGER NOT NULL CHECK (furthest_slide > 0),
    finished INTEGER NOT NULL CHECK (finished IN (0, 1)),
    last_seen_at TEXT NOT NULL,
    last_read_at TEXT,
    PRIMARY KEY (guest_id, arxiv_id)
);

CREATE INDEX reading_progress_by_guest
ON reading_progress (guest_id, last_read_at DESC, arxiv_id DESC);

CREATE INDEX reading_progress_by_paper
ON reading_progress (arxiv_id, last_read_at);
