CREATE TABLE usage_days (
    day TEXT PRIMARY KEY NOT NULL,
    visitors INTEGER NOT NULL DEFAULT 0,
    likes INTEGER NOT NULL DEFAULT 0,
    comments INTEGER NOT NULL DEFAULT 0,
    finished INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE usage_day_salts (
    day TEXT PRIMARY KEY NOT NULL,
    salt TEXT NOT NULL
);

CREATE TABLE usage_visitor_marks (
    day TEXT NOT NULL REFERENCES usage_day_salts (day) ON DELETE CASCADE,
    fingerprint TEXT NOT NULL,
    PRIMARY KEY (day, fingerprint)
);

CREATE TABLE usage_deck_days (
    day TEXT NOT NULL,
    arxiv_id TEXT NOT NULL REFERENCES papers (arxiv_id) ON DELETE CASCADE,
    opens INTEGER NOT NULL,
    PRIMARY KEY (day, arxiv_id)
);

CREATE TABLE usage_deck_marks (
    day TEXT NOT NULL REFERENCES usage_day_salts (day) ON DELETE CASCADE,
    fingerprint TEXT NOT NULL,
    arxiv_id TEXT NOT NULL,
    PRIMARY KEY (day, fingerprint)
);

CREATE TRIGGER usage_discard_old_salts
AFTER INSERT ON usage_day_salts
BEGIN
    DELETE FROM usage_day_salts
    WHERE day < new.day;
END;

CREATE TRIGGER usage_count_visitor
AFTER INSERT ON usage_visitor_marks
BEGIN
    INSERT INTO usage_days (day, visitors) VALUES (new.day, 1)
    ON CONFLICT (day) DO UPDATE SET visitors = visitors + 1;
END;

CREATE TRIGGER usage_count_deck_open
AFTER INSERT ON usage_deck_marks
BEGIN
    INSERT INTO usage_deck_days (day, arxiv_id, opens)
    VALUES (new.day, new.arxiv_id, 1)
    ON CONFLICT (day, arxiv_id) DO UPDATE SET opens = opens + 1;
END;
