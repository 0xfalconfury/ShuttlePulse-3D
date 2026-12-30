import http from "node:http";
import express from "express";
import cors from "cors";
import colyseus from "colyseus";
import wsTransportPkg from "@colyseus/ws-transport";
const { Server } = colyseus;
const { WebSocketTransport } = wsTransportPkg;
import { serverConfig } from "./config/env.js";
import { createMatchRepository } from "./db/repository.js";
import { createApiRouter } from "./api/routes.js";
import { BadmintonRoom } from "./rooms/badminton-room.js";
async function bootstrap() {
    const repository = await createMatchRepository(serverConfig.databaseUrl);
    const app = express();
    app.use(cors({ origin: serverConfig.corsOrigin === "*" ? true : serverConfig.corsOrigin }));
    app.use(express.json());
    app.use(createApiRouter(repository));
    const httpServer = http.createServer(app);
    const gameServer = new Server({
        transport: new WebSocketTransport({ server: httpServer })
    });
    // Register authoritative badminton room with private roomCode & ELO-band matchmaking filters
    gameServer
        .define("badminton", BadmintonRoom, { repository })
        .filterBy(["roomCode", "eloBand"]);
    await gameServer.listen(serverConfig.port, serverConfig.host);
    console.log(`[server] ShuttlePulse 3D Colyseus + API listening on http://${serverConfig.host}:${serverConfig.port}`);
    const shutdown = async (signal) => {
        console.log(`[server] Received ${signal}, shutting down gracefully...`);
        await gameServer.gracefullyShutdown(false);
        await repository.close();
        process.exit(0);
    };
    process.on("SIGINT", () => void shutdown("SIGINT"));
    process.on("SIGTERM", () => void shutdown("SIGTERM"));
}
bootstrap().catch((err) => {
    console.error("[server] Fatal startup error:", err);
    process.exit(1);
});
//# sourceMappingURL=index.js.map