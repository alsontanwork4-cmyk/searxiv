CREATE TABLE topic_preferences (
    guest_id TEXT NOT NULL REFERENCES guests (id) ON DELETE CASCADE,
    topic TEXT NOT NULL,
    state TEXT NOT NULL CHECK (state IN ('followed', 'muted')),
    PRIMARY KEY (guest_id, topic)
);

CREATE TABLE paper_hides (
    guest_id TEXT NOT NULL REFERENCES guests (id) ON DELETE CASCADE,
    arxiv_id TEXT NOT NULL REFERENCES papers (arxiv_id) ON DELETE CASCADE,
    PRIMARY KEY (guest_id, arxiv_id)
);
