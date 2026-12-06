import { Hono } from "hono";
import { catalogueRoutes } from "./catalogue.js";
import { exploreRoutes } from "./explore.js";
import { feedRoutes, publicFeedRoutes } from "./feed.js";
import { identifyGuest, profileRoutes } from "./identity.js";
import { ingest } from "./ingest.js";
import { libraryRoutes } from "./library.js";
import { offlineRoutes } from "./offline.js";
import { protectionHeaders } from "./protection.js";
import { reactionRoutes } from "./reactions.js";
import { notFoundPage, readerRoutes } from "./reader-shell.js";
import { settingsRoutes } from "./settings.js";
import { sharingRoutes } from "./sharing.js";
import { telemetryRoutes } from "./telemetry.js";

export { PreviewRenderer } from "./sharing.js";

/**
 * @typedef {import("./identity.js").GuestEnv & import("./ingest.js").IngestEnv
 *   & import("./offline.js").OfflineVersionEnv & import("./sharing.js").SharingEnv} AppEnvironment
 */

/** @type {Hono<AppEnvironment>} */
const app = new Hono();

app.use(protectionHeaders);
// Handle pipeline requests before creating a reader identity.
app.route("/api/ingest", ingest);
app.route("/api/feed", publicFeedRoutes);
app.route("/api/og", sharingRoutes);
app.route("/", offlineRoutes);
app.use(identifyGuest);
app.route("/api/me", profileRoutes);
app.route("/api/reactions/likes", reactionRoutes);
app.route("/api/telemetry/reading", telemetryRoutes);
app.route("/", settingsRoutes);
app.route("/", feedRoutes);
app.route("/", exploreRoutes);
app.route("/", catalogueRoutes);
app.route("/", libraryRoutes);
app.route("/", readerRoutes);
app.notFound(notFoundPage);

export default app;
