CREATE TABLE paper_metadata (
    arxiv_id TEXT NOT NULL REFERENCES papers (arxiv_id),
    paper_version INTEGER NOT NULL CHECK (paper_version > 0),
    primary_topic TEXT NOT NULL,
    abstract TEXT NOT NULL,
    PRIMARY KEY (arxiv_id, paper_version)
);

CREATE TABLE feed_cursors (
    paper_date TEXT NOT NULL,
    arxiv_id TEXT NOT NULL,
    token TEXT NOT NULL UNIQUE,
    PRIMARY KEY (paper_date, arxiv_id)
);
