export const serverConfig = {
    port: Number(process.env.PORT ?? 2567),
    host: process.env.HOST ?? "0.0.0.0",
    databaseUrl: process.env.DATABASE_URL?.trim() || undefined,
    corsOrigin: process.env.CORS_ORIGIN ?? "*",
    eloMatchmakingBand: Number(process.env.ELO_MATCHMAKING_BAND ?? 250)
};
//# sourceMappingURL=env.js.map