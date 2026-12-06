CREATE TABLE paper_shares (
    arxiv_id TEXT PRIMARY KEY NOT NULL REFERENCES papers (arxiv_id),
    share_count INTEGER NOT NULL CHECK (share_count > 0)
);
