import { Hono } from "hono";
import { protectGuestWrite } from "./protection.js";

/** @typedef {import("./identity.js").GuestEnv} GuestEnv */
/** @typedef {GuestEnv["Bindings"]["DB"]} Database */
/** @typedef {{ id: string, name: string }} Collection */
/** @typedef {{ name: string } & ({ arxivId: string, title: string } | { arxivId: null, title: null })} CollectionRow */

/** @type {Hono<GuestEnv>} */
export const collectionRoutes = new Hono();

/** @param {Database} db @param {string} guestId @param {string | null} [paper] */
export async function readCollections(db, guestId, paper = null) {
  const { results } = await db.prepare(`
    SELECT id, name, EXISTS (
      SELECT 1 FROM collection_saves WHERE collection_id = collections.id AND arxiv_id = ?
    ) AS saved
    FROM collections WHERE guest_id = ? ORDER BY name
  `).bind(paper, guestId).all();
  return (/** @type {(Collection & { saved: number })[]} */ (results)).map(({ id, name, saved }) => (
    paper === null ? { id, name } : { id, name, saved: Boolean(saved) }
  ));
}

/**
 * Return four recent published decks per mosaic and count every published paper in the collection.
 * @param {Database} db @param {string} guestId
 */
export async function readCollectionTiles(db, guestId) {
  const { results } = await db.prepare(`
    WITH labels AS (
      SELECT NULL AS id, 'Reading List' AS name
      UNION ALL SELECT id, name FROM collections WHERE guest_id = ?1
    ), saved AS (
      SELECT NULL AS id, arxiv_id, saved_at FROM reading_list_saves WHERE guest_id = ?1
      UNION ALL
      SELECT saves.collection_id, saves.arxiv_id, saves.saved_at FROM collection_saves AS saves
      JOIN labels ON labels.id = saves.collection_id
    ), ranked AS (
      SELECT saved.id, saved.arxiv_id,
        count(*) OVER (PARTITION BY saved.id) AS count,
        row_number() OVER (PARTITION BY saved.id ORDER BY saved.saved_at DESC, saved.arxiv_id DESC) AS position
      FROM saved JOIN published_decks USING (arxiv_id)
    )
    SELECT labels.id, labels.name, coalesce(ranked.count, 0) AS count, deck.content
    FROM labels LEFT JOIN ranked ON ranked.id IS labels.id AND ranked.position <= 4
    LEFT JOIN published_decks AS deck ON deck.arxiv_id = ranked.arxiv_id
    ORDER BY labels.id IS NOT NULL, labels.name COLLATE NOCASE, ranked.position
  `).bind(guestId).all();
  /** @type {Map<string | null, { id: string | null, name: string, count: number, decks: import("./deck.js").Deck[] }>} */
  const tiles = new Map();
  for (const { id, name, count, content } of /** @type {{ id: string | null, name: string, count: number, content: string | null }[]} */ (results)) {
    const tile = tiles.get(id) ?? { id, name, count, decks: [] };
    if (content !== null) tile.decks.push(JSON.parse(content));
    tiles.set(id, tile);
  }
  return [...tiles.values()];
}

/** @param {Database} db @param {string} guestId @param {string} id */
export async function readCollection(db, guestId, id) {
  const { results } = await db.prepare(`
    SELECT collection.name, deck.arxiv_id AS arxivId,
           json_extract(deck.content, '$.slides[0].originalTitle') AS title
    FROM collections AS collection
    LEFT JOIN (collection_saves AS saves JOIN published_decks AS deck USING (arxiv_id))
      ON saves.collection_id = collection.id
    WHERE collection.guest_id = ? AND collection.id = ?
    ORDER BY saves.saved_at DESC, deck.arxiv_id DESC
  `).bind(guestId, id).all();
  const rows = /** @type {CollectionRow[]} */ (results);
  if (!rows.length) return null;
  return {
    id, name: rows[0].name,
    items: rows.flatMap(({ arxivId, title }) => arxivId === null ? [] : [{ arxivId, title }]),
  };
}

collectionRoutes.get("/", async (c) => {
  c.header("Cache-Control", "private, no-store");
  const guest = c.get("guest");
  if (!guest.account) return c.json({ error: "Sign in with Google to use collections." }, 401);
  return c.json({ items: await readCollections(c.env.DB, guest.id, c.req.query("paper")) });
});

collectionRoutes.post("/", protectGuestWrite("collections", 20), async (c) => {
  const guest = c.get("guest");
  if (!guest.account) return c.json({ error: "Sign in with Google to use collections." }, 401);
  const body = await c.req.json().catch(() => null);
  const name = typeof body?.name === "string" ? body.name.trim() : "";
  if (!name || name.length > 80) return c.json({ error: "Enter a collection name from 1 to 80 characters." }, 400);
  if (name.toLowerCase() === "reading list") return c.json({ error: "Reading List is your default collection." }, 400);

  const id = globalThis.crypto.randomUUID();
  const created = await c.env.DB.prepare(`
    INSERT INTO collections (id, guest_id, name)
    SELECT ?, guest_id, ? FROM google_accounts WHERE guest_id = ?
    ON CONFLICT (guest_id, name) DO NOTHING
    RETURNING id, name
  `).bind(id, name, guest.id).first();
  if (!created) return c.json({ error: "That collection name is already in use." }, 409);
  return c.json(created, 201);
});

collectionRoutes.get("/:id", async (c) => {
  c.header("Cache-Control", "private, no-store");
  const guest = c.get("guest");
  if (!guest.account) return c.json({ error: "Sign in with Google to use collections." }, 401);
  const collection = await readCollection(c.env.DB, guest.id, c.req.param("id"));
  if (!collection) return c.json({ error: "Collection not found." }, 404);
  return c.json(collection);
});

collectionRoutes.on(["PUT", "DELETE"], "/:id/papers/:arxivId", protectGuestWrite("saves", 20), async (c) => {
  const guest = c.get("guest");
  if (!guest.account) return c.json({ error: "Sign in with Google to save papers." }, 401);
  const { id, arxivId } = c.req.param();
  const db = c.env.DB;
  const target = `
    SELECT collection.id, deck.arxiv_id FROM collections AS collection
    CROSS JOIN published_decks AS deck
    WHERE collection.guest_id = ? AND collection.id = ? AND deck.arxiv_id = ?
  `;
  const mutation = c.req.method === "PUT" ? `
    INSERT INTO collection_saves (collection_id, arxiv_id) ${target}
    ON CONFLICT (collection_id, arxiv_id) DO NOTHING
  ` : `
    DELETE FROM collection_saves WHERE (collection_id, arxiv_id) IN (${target})
  `;
  const [available] = await db.batch([
    db.prepare(target).bind(guest.id, id, arxivId),
    db.prepare(mutation).bind(guest.id, id, arxivId),
  ]);
  if (!available.results.length) return c.json({ error: "Collection or paper not found." }, 404);
  return c.body(null, 204);
});
