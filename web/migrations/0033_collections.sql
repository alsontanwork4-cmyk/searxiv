CREATE TABLE collections (
    id TEXT NOT NULL PRIMARY KEY,
    guest_id TEXT NOT NULL
    REFERENCES google_accounts (guest_id) ON DELETE CASCADE,
    name TEXT NOT NULL COLLATE nocase,
    UNIQUE (guest_id, name)
);

CREATE TABLE collection_saves (
    collection_id TEXT NOT NULL
    REFERENCES collections (id) ON DELETE CASCADE,
    arxiv_id TEXT NOT NULL REFERENCES papers (arxiv_id) ON DELETE CASCADE,
    saved_at TEXT NOT NULL DEFAULT current_timestamp,
    PRIMARY KEY (collection_id, arxiv_id)
);
