CREATE TABLE guests (
    id TEXT PRIMARY KEY NOT NULL,
    cookie_token TEXT NOT NULL UNIQUE,
    display_name TEXT NOT NULL,
    default_tab TEXT NOT NULL DEFAULT 'for-you',
    default_sort TEXT NOT NULL DEFAULT 'newest'
);
