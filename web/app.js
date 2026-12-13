import { Hono } from "hono";
import { accountDeletionRoutes } from "./account-deletion.js";
import { catalogueRoutes } from "./catalogue.js";
import { commentsRoutes } from "./comments.js";
import { downloadRoutes } from "./downloads.js";
import { exploreRoutes } from "./explore.js";
import { feedRoutes, publicFeedRoutes } from "./feed.js";
import { serveFigure } from "./figures.js";
import { flagsRoutes } from "./flags.js";
import { flowRoutes } from "./flow.js";
import { googleSignInRoutes } from "./google-sign-in.js";
import { identifyGuest, profileRoutes } from "./identity.js";
import { ingest } from "./ingest.js";
import { libraryRoutes } from "./library.js";
import { offlineRoutes } from "./offline.js";
import { pipelineRoutes } from "./pipeline.js";
import { protectionHeaders } from "./protection.js";
import { hideRoutes, reactionRoutes } from "./reactions.js";
import { notFoundPage } from "./reader-shell.js";
import { reviewRoutes } from "./review.js";
import { ownerSelection } from "./selection.js";
import { settingsRoutes } from "./settings.js";
import { previewRoutes, sharingRoutes } from "./sharing.js";
import { telemetryRoutes } from "./telemetry.js";
import { recordUsageVisits, usageRoutes } from "./usage-figures.js";

export { PreviewRenderer } from "./sharing.js";

/**
 * @typedef {import("./identity.js").GuestEnv & import("./ingest.js").IngestEnv
 *   & import("./offline.js").OfflineVersionEnv & import("./sharing.js").SharingEnv
 *   & import("./owner-access.js").OwnerAccessEnv & import("./usage-figures.js").UsageVisitEnv
 *   & import("./review.js").ReviewEnv & import("./flags.js").FlagSettings} AppEnvironment
 */

/** @type {Hono<AppEnvironment>} */
const app = new Hono();

app.use(protectionHeaders);
// Handle pipeline requests before creating a reader identity.
app.route("/api/ingest", ingest);
app.get("/figures/:image", serveFigure);
app.route("/owner", usageRoutes);
app.route("/owner", pipelineRoutes);
app.route("/owner", ownerSelection);
app.route("/api/feed", publicFeedRoutes);
app.route("/api/og", previewRoutes);
app.route("/", offlineRoutes);
app.route("/auth", googleSignInRoutes);
app.route("/api/me", accountDeletionRoutes);
app.use(identifyGuest);
app.route("/", reviewRoutes);
app.use(recordUsageVisits);
app.route("/api/me", profileRoutes);
app.route("/api/papers", sharingRoutes);
app.route("/api/papers", flagsRoutes);
app.route("/api/papers", downloadRoutes);
app.route("/api/reactions/likes", reactionRoutes);
app.route("/api/reactions/hides", hideRoutes);
app.route("/api/telemetry/reading", telemetryRoutes);
app.route("/", settingsRoutes);
app.route("/", feedRoutes);
app.route("/", exploreRoutes);
app.route("/", catalogueRoutes);
app.route("/", commentsRoutes);
app.route("/", libraryRoutes);
app.route("/", flowRoutes);
app.notFound(notFoundPage);

export default app;
