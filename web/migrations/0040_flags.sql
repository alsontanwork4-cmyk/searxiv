ALTER TABLE decks ADD COLUMN flagged_at TEXT;

CREATE TABLE slide_flags (
    arxiv_id TEXT NOT NULL,
    paper_version INTEGER NOT NULL,
    guest_id TEXT NOT NULL REFERENCES guests (id) ON DELETE CASCADE,
    slide_index INTEGER NOT NULL CHECK (slide_index > 0),
    reason TEXT NOT NULL,
    note TEXT,
    reviewed INTEGER NOT NULL DEFAULT 0 CHECK (reviewed IN (0, 1)),
    PRIMARY KEY (arxiv_id, paper_version, guest_id, slide_index),
    FOREIGN KEY (arxiv_id, paper_version)
    REFERENCES decks (arxiv_id, paper_version)
);

CREATE INDEX slide_flags_guest ON slide_flags (guest_id);
