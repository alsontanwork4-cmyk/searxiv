CREATE TABLE papers (
    arxiv_id TEXT PRIMARY KEY NOT NULL,
    title TEXT NOT NULL
);

CREATE TABLE decks (
    arxiv_id TEXT PRIMARY KEY NOT NULL REFERENCES papers (arxiv_id),
    content TEXT NOT NULL CHECK (json_valid(content))
);
