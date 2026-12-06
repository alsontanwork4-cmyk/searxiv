import { Hono } from "hono";
import { catalogueRoutes } from "./catalogue.js";
import { feedRoutes, publicFeedRoutes } from "./feed.js";
import { identifyGuest, profileRoutes } from "./identity.js";
import { ingest } from "./ingest.js";
import { offlineRoutes } from "./offline.js";
import { protectionHeaders } from "./protection.js";
import { notFoundPage, readerRoutes } from "./reader-shell.js";
import { settingsRoutes } from "./settings.js";

/**
 * @typedef {import("./identity.js").GuestEnv & import("./ingest.js").IngestEnv
 *   & import("./offline.js").OfflineVersionEnv} AppEnvironment
 */

/** @type {Hono<AppEnvironment>} */
const app = new Hono();

app.use(protectionHeaders);
// Handle pipeline requests before creating a reader identity.
app.route("/api/ingest", ingest);
app.route("/api/feed", publicFeedRoutes);
app.route("/", offlineRoutes);
app.use(identifyGuest);
app.route("/api/me", profileRoutes);
app.route("/", settingsRoutes);
app.route("/", feedRoutes);
app.route("/", catalogueRoutes);
app.route("/", readerRoutes);
app.notFound(notFoundPage);

export default app;
