CREATE TABLE deck_redesigns (
    charge_id TEXT PRIMARY KEY NOT NULL REFERENCES pipeline_charges (id),
    original_id TEXT NOT NULL UNIQUE REFERENCES pipeline_charges (id),
    content TEXT NOT NULL CHECK (json_valid(content)),
    evidence TEXT NOT NULL CHECK (json_valid(evidence))
);

CREATE TABLE redesign_votes (
    reviewer_id TEXT NOT NULL REFERENCES guests (id) ON DELETE CASCADE,
    charge_id TEXT NOT NULL REFERENCES deck_redesigns (
        charge_id
    ) ON DELETE CASCADE,
    choice TEXT NOT NULL CHECK (choice IN ('Redesign', 'Published', 'Tie')),
    PRIMARY KEY (reviewer_id, charge_id)
);
