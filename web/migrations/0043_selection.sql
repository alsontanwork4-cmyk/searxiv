CREATE TABLE selection_settings (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    daily_limit INTEGER NOT NULL CHECK (daily_limit BETWEEN 0 AND 100)
);

INSERT INTO selection_settings (id, daily_limit) VALUES (1, 10);

CREATE TABLE selection_days (
    day TEXT PRIMARY KEY NOT NULL,
    records TEXT NOT NULL CHECK (json_valid(records))
);
