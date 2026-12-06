import { Hono } from "hono";
import { deleteCookie, getCookie, setCookie } from "hono/cookie";
import { createMiddleware } from "hono/factory";
import { findAccount } from "./account.js";

/** @typedef {{ defaultTab: string, defaultSort: string }} Preferences */
/** @typedef {{ id: string, displayName: string, account?: true, theme?: string, hideRead: 0 | 1 } & Preferences} Guest */
/** @typedef {{
 *   Bindings: { DB: import("@cloudflare/workers-types").D1Database } & import("./google-oauth.js").GoogleBindings,
 *   Variables: { guest: Guest, hasValidGuestCookie: boolean }
 * }} GuestEnv */

export const guestCookieName = "__Host-searxiv-guest";
const cookieLifetime = 365 * 24 * 60 * 60;
const guestCookieOptions = /** @type {const} */ ({ httpOnly: true, secure: true, sameSite: "Lax", path: "/" });
const guestColumns = "id, display_name AS displayName, default_tab AS defaultTab, default_sort AS defaultSort, hide_read AS hideRead";
export const displayNameMaxLength = 30;

export const tabOptions = {
  "for-you": "For you",
  trending: "Trending",
  fresh: "Fresh",
  topics: "Topics",
};

export const sortOptions = {
  default: "Tab order",
  newest: "Newest",
  trending: "Most trending",
  shortest: "Shortest",
  longest: "Longest",
};

/** @param {import("hono").Context<GuestEnv>} c @returns {Promise<Guest | null>} */
export async function findGuest(c) {
  const account = await findAccount(c);
  if (account) return { ...account, account: true };
  const token = getCookie(c, guestCookieName);
  return token ? c.env.DB.prepare(
    `SELECT ${guestColumns} FROM guests WHERE cookie_token = ?
     AND NOT EXISTS (SELECT 1 FROM google_accounts WHERE guest_id = guests.id)`,
  ).bind(token).first() : null;
}

/** @param {import("hono").Context<GuestEnv>} c */
export function clearGuestCookie(c) {
  deleteCookie(c, guestCookieName, guestCookieOptions);
}

/** @type {import("hono").MiddlewareHandler<GuestEnv>} */
export const identifyGuest = createMiddleware(async (c, next) => {
  let guest = await findGuest(c);
  c.set("hasValidGuestCookie", guest !== null);

  if (!guest) {
    const id = globalThis.crypto.randomUUID();
    const cookieToken = globalThis.crypto.randomUUID();
    const displayName = `Guest ${id.slice(0, 8)}`;
    guest = await c.env.DB.prepare(`
      INSERT INTO guests (id, cookie_token, display_name, default_sort) VALUES (?, ?, ?, 'default')
      RETURNING ${guestColumns}
    `).bind(id, cookieToken, displayName).first();
    if (!guest) throw new Error("The guest could not be created.");

    setCookie(c, guestCookieName, cookieToken, { ...guestCookieOptions, maxAge: cookieLifetime });
    c.header("Cache-Control", "private, no-store");
  }

  c.set("guest", guest);
  await next();
});

/** @param {Guest} guest */
export function guestProfile({ id, displayName, defaultTab, defaultSort, account }) {
  return { id, displayName, preferences: { defaultTab, defaultSort }, ...(account ? { account } : {}) };
}

/**
 * @param {unknown} value
 * @returns {value is Record<string, unknown>}
 */
function isRecord(value) {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/**
 * @param {unknown} value
 * @returns {Partial<Preferences> | null}
 */
function parsePreferences(value) {
  if (!isRecord(value)) return null;
  const { defaultTab, defaultSort } = value;
  if (defaultTab === undefined && defaultSort === undefined) return null;
  if (defaultTab !== undefined && (typeof defaultTab !== "string" || !Object.hasOwn(tabOptions, defaultTab))) return null;
  if (defaultSort !== undefined && (typeof defaultSort !== "string" || !Object.hasOwn(sortOptions, defaultSort))) return null;
  return { defaultTab, defaultSort };
}

/** @param {unknown} value */
export function parseGuestUpdate(value) {
  if (!isRecord(value)) return { error: "Expected a profile update." };
  const { displayName, preferences } = value;
  if (displayName === undefined && preferences === undefined) return { error: "Expected a profile update." };

  const name = typeof displayName === "string" ? displayName.trim() : "";
  if (displayName !== undefined && (!name || name.length > displayNameMaxLength)) {
    return { error: `Enter a display name between 1 and ${displayNameMaxLength} characters.` };
  }

  const choices = preferences === undefined ? {} : parsePreferences(preferences);
  if (!choices) return { error: "The default tab or order is invalid." };
  return { update: { displayName: name || undefined, ...choices } };
}

/**
 * @param {GuestEnv["Bindings"]["DB"]} db
 * @param {string} id
 * @param {Partial<Omit<Guest, "id">>} update
 * @returns {Promise<Guest | null>}
 */
export function updateGuest(db, id, { displayName, defaultTab, defaultSort }) {
  return db.prepare(`
    UPDATE guests
    SET display_name = COALESCE(?, display_name),
        default_tab = COALESCE(?, default_tab),
        default_sort = COALESCE(?, default_sort)
    WHERE id = ?
    RETURNING ${guestColumns}
  `).bind(displayName ?? null, defaultTab ?? null, defaultSort ?? null, id).first();
}

/** @type {Hono<GuestEnv>} */
export const profileRoutes = new Hono();

profileRoutes.get("/", (c) => {
  c.header("Cache-Control", "private, no-store");
  return c.json(guestProfile(c.get("guest")));
});

profileRoutes.patch("/", async (c) => {
  c.header("Cache-Control", "private, no-store");
  const contentType = c.req.header("content-type")?.split(";")[0].trim().toLowerCase();
  if (contentType !== "application/json") return c.json({ error: "Expected JSON." }, 415);
  const { update, error } = parseGuestUpdate(await c.req.json().catch(() => null));
  if (!update) return c.json({ error }, 400);

  const guest = await updateGuest(c.env.DB, c.get("guest").id, update);
  if (!guest) return c.json({ error: "Guest profile not found." }, 404);
  return c.json(guestProfile({ ...guest, account: c.get("guest").account }));
});
