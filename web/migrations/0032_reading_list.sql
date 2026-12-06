CREATE TABLE reading_list_saves (
    guest_id TEXT NOT NULL
    REFERENCES google_accounts (guest_id) ON DELETE CASCADE,
    arxiv_id TEXT NOT NULL REFERENCES papers (arxiv_id) ON DELETE CASCADE,
    saved_at TEXT NOT NULL DEFAULT current_timestamp,
    PRIMARY KEY (guest_id, arxiv_id)
);

ALTER TABLE google_sign_ins
ADD COLUMN save_arxiv_id TEXT REFERENCES papers (arxiv_id) ON DELETE SET NULL;
