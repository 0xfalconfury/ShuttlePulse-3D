import colyseus from "colyseus";
const { Room } = colyseus;
import { COURT, DEFAULT_PLAYER_PHYSICS, ELO_CONFIG, PHYSICS, awardRallyPoint, classifyLanding, computeRacketImpact, createInitialMatchState, createPlayerPhysicsState, createShuttleState, simulateShuttleStep, stepPlayerPhysics } from "@shuttlepulse/shared";
const SNAPSHOT_EVERY_N_TICKS = 3; // 20 Hz state snapshots over 60 Hz physics
const POINT_RESET_DURATION_SECONDS = 2.2;
const HIT_REACH_METERS = 1.48;
const LEFT_PLAYER_PHYSICS = {
    ...DEFAULT_PLAYER_PHYSICS,
    minZ: 0.95,
    maxZ: COURT.halfLength - 0.4
};
const RIGHT_PLAYER_PHYSICS = {
    ...DEFAULT_PLAYER_PHYSICS,
    minZ: -(COURT.halfLength - 0.4),
    maxZ: -0.95
};
export class BadmintonRoom extends Room {
    maxClients = 2;
    repository;
    playersBySession = new Map();
    matchState = createInitialMatchState("left");
    shuttleState = createShuttleState({ x: 0.9, y: 1.35, z: 3.1 }, { x: 0, y: 0, z: -1 });
    serverTick = 0;
    matchStartedAtMs = null;
    lastHitterSide = "left";
    pointResetTimer = 0;
    pendingServer = null;
    pointResetBanner = null;
    matchPersisted = false;
    onCreate(options) {
        this.repository = options.repository;
        this.shuttleState.isActive = false;
        this.setMetadata({
            roomCode: options.roomCode ?? "",
            eloBand: options.eloBand ?? 0
        });
        this.onMessage("input", (client, message) => {
            const player = this.playersBySession.get(client.sessionId);
            if (!player)
                return;
            if (player.pendingInputs.length < 12) {
                player.pendingInputs.push(message);
            }
        });
        this.onMessage("rematch", () => {
            if (!this.matchState.isComplete || this.playersBySession.size < 2)
                return;
            this.startFreshMatch();
        });
        this.setSimulationInterval(() => {
            this.stepSimulation(PHYSICS.fixedDeltaSeconds);
        }, PHYSICS.fixedDeltaSeconds * 1000);
    }
    async onJoin(client, options) {
        const takenSides = new Set([...this.playersBySession.values()].map((p) => p.side));
        const side = takenSides.has("left") ? "right" : "left";
        const playerId = (options?.playerId || client.sessionId).slice(0, 64);
        const displayName = (options?.displayName || `Player ${side === "left" ? "1" : "2"}`).slice(0, 32);
        const profile = await this.repository.upsertPlayer(playerId, displayName).catch(() => ({
            id: playerId,
            displayName,
            elo: options?.elo ?? ELO_CONFIG.initialRating,
            wins: 0,
            losses: 0,
            matchesPlayed: 0,
            winRate: 0
        }));
        const startZ = side === "left" ? 3.45 : -3.45;
        const startX = side === "left" ? 0.9 : -0.9;
        const connected = {
            sessionId: client.sessionId,
            playerId: profile.id,
            displayName: profile.displayName,
            elo: profile.elo,
            side,
            physics: createPlayerPhysicsState(startX, startZ),
            lastProcessedInputSequence: 0,
            latestInput: null,
            pendingInputs: []
        };
        this.playersBySession.set(client.sessionId, connected);
        // Notify joining client of its assigned side & room metadata
        client.send("welcome", {
            sessionId: client.sessionId,
            playerId: connected.playerId,
            side,
            roomId: this.roomId
        });
        this.broadcastEvent({
            type: "player-joined",
            playerId: connected.playerId,
            displayName: connected.displayName,
            elo: connected.elo,
            side
        });
        if (this.playersBySession.size === 2) {
            await this.lock();
            this.startFreshMatch();
        }
        else {
            this.broadcastSnapshot();
        }
    }
    async onLeave(client, consented) {
        const player = this.playersBySession.get(client.sessionId);
        if (!player)
            return;
        if (!consented && !this.matchState.isComplete) {
            try {
                await this.allowReconnection(client, 15);
                return;
            }
            catch {
                // Player timed out — proceed with leave
            }
        }
        this.playersBySession.delete(client.sessionId);
        this.broadcastEvent({ type: "player-left", playerId: player.playerId });
        // If match was active and one player remains, award forfeit win
        if (!this.matchState.isComplete &&
            this.matchStartedAtMs !== null &&
            this.playersBySession.size === 1) {
            const remaining = [...this.playersBySession.values()][0];
            if (remaining) {
                this.matchState = {
                    ...this.matchState,
                    isComplete: true,
                    winner: remaining.side
                };
                await this.finalizeAndPersistMatch(player, remaining);
            }
        }
    }
    startFreshMatch() {
        this.matchState = createInitialMatchState("left");
        this.matchStartedAtMs = Date.now();
        this.matchPersisted = false;
        this.lastHitterSide = "left";
        this.beginPointReset("left", "MATCH LIVE · GET READY");
        this.broadcastSnapshot();
    }
    getPlayerBySide(side) {
        for (const p of this.playersBySession.values()) {
            if (p.side === side)
                return p;
        }
        return undefined;
    }
    getServicePositions(server) {
        const serverScore = this.matchState.scores[server];
        const isEven = serverScore % 2 === 0;
        const serverRightX = server === "left" ? 0.9 : -0.9;
        const serverX = isEven ? serverRightX : -serverRightX;
        const receiverX = -serverX;
        if (server === "left") {
            return { leftX: serverX, leftZ: 3.45, rightX: receiverX, rightZ: -3.75 };
        }
        return { leftX: receiverX, leftZ: 3.75, rightX: serverX, rightZ: -3.45 };
    }
    resetPlayersForServe(server, fullStamina = false) {
        const pos = this.getServicePositions(server);
        const left = this.getPlayerBySide("left");
        const right = this.getPlayerBySide("right");
        if (left) {
            const stamina = fullStamina ? 100 : Math.min(100, left.physics.stamina + 25);
            left.physics = { ...createPlayerPhysicsState(pos.leftX, pos.leftZ), stamina };
        }
        if (right) {
            const stamina = fullStamina ? 100 : Math.min(100, right.physics.stamina + 25);
            right.physics = { ...createPlayerPhysicsState(pos.rightX, pos.rightZ), stamina };
        }
    }
    beginPointReset(nextServer, banner) {
        this.pointResetTimer = POINT_RESET_DURATION_SECONDS;
        this.pendingServer = nextServer;
        this.pointResetBanner = banner;
        this.resetPlayersForServe(nextServer, this.matchState.rallyCount === 0);
        const serverPlayer = this.getPlayerBySide(nextServer);
        const sx = serverPlayer?.physics.position.x ?? (nextServer === "left" ? 0.9 : -0.9);
        const sz = serverPlayer?.physics.position.z ?? (nextServer === "left" ? 3.45 : -3.45);
        this.shuttleState = {
            ...createShuttleState({
                x: sx + (nextServer === "left" ? 0.28 : -0.28),
                y: 1.35,
                z: sz + (nextServer === "left" ? -0.35 : 0.35)
            }, { x: 0, y: 0, z: nextServer === "left" ? -1 : 1 }),
            isActive: false
        };
    }
    serveShuttle(server) {
        const serverPlayer = this.getPlayerBySide(server);
        const receiverPlayer = this.getPlayerBySide(server === "left" ? "right" : "left");
        const sx = serverPlayer?.physics.position.x ?? (server === "left" ? 0.9 : -0.9);
        const sz = serverPlayer?.physics.position.z ?? (server === "left" ? 3.45 : -3.45);
        const rx = receiverPlayer?.physics.position.x ?? -sx;
        const lateralAim = Math.max(-1.6, Math.min(1.6, (rx - sx) * 0.52));
        this.lastHitterSide = server;
        if (server === "left") {
            this.shuttleState = createShuttleState({ x: sx + 0.25, y: 1.95, z: sz - 0.35 }, { x: lateralAim, y: 3.75, z: -9.4 });
        }
        else {
            this.shuttleState = createShuttleState({ x: sx - 0.25, y: 1.95, z: sz + 0.35 }, { x: lateralAim, y: 3.85, z: 9.2 });
        }
        if (serverPlayer) {
            this.broadcastEvent({
                type: "shot-accepted",
                playerId: serverPlayer.playerId,
                side: server,
                shot: "clear",
                contactQuality: "clean",
                speedKmh: 38,
                isBackhand: false,
                isLongReach: false,
                contactPoint: { ...this.shuttleState.position },
                tick: this.serverTick
            });
        }
    }
    stepSimulation(deltaSeconds) {
        if (this.playersBySession.size < 2 || this.matchState.isComplete) {
            return;
        }
        this.serverTick += 1;
        // 1. Handle between-point reset timer
        if (this.pointResetTimer > 0) {
            this.pointResetTimer = Math.max(0, this.pointResetTimer - deltaSeconds);
            // Drain stale inputs so players don't accidentally swing during reset
            for (const p of this.playersBySession.values()) {
                while (p.pendingInputs.length > 0) {
                    const inp = p.pendingInputs.shift();
                    p.lastProcessedInputSequence = inp.sequence;
                }
            }
            if (this.pointResetTimer === 0 && this.pendingServer) {
                const nextServer = this.pendingServer;
                this.pendingServer = null;
                this.pointResetBanner = null;
                this.serveShuttle(nextServer);
            }
            if (this.serverTick % SNAPSHOT_EVERY_N_TICKS === 0) {
                this.broadcastSnapshot();
            }
            return;
        }
        // 2. Process queued player inputs and step authoritative player physics
        for (const player of this.playersBySession.values()) {
            const nextMsg = player.pendingInputs.shift() ?? null;
            if (nextMsg) {
                player.latestInput = nextMsg;
                player.lastProcessedInputSequence = nextMsg.sequence;
            }
            const input = nextMsg ?? player.latestInput;
            // Local forward/right mapped into world X/Z per court side:
            // Left (near, +Z) faces -Z: forward => -Z, right => +X
            // Right (far, -Z) faces +Z: forward => +Z, right => -X
            const sideSign = player.side === "left" ? 1 : -1;
            const moveX = (input?.movement.right ?? 0) * sideSign;
            const moveZ = -(input?.movement.forward ?? 0) * sideSign;
            const config = player.side === "left" ? LEFT_PLAYER_PHYSICS : RIGHT_PLAYER_PHYSICS;
            const stepped = stepPlayerPhysics(player.physics, {
                moveX,
                moveZ,
                sprint: input?.sprint ?? false,
                jumpPressed: nextMsg?.jumpPressed ?? false,
                lungePressed: nextMsg?.lungePressed ?? false
            }, config, deltaSeconds);
            player.physics = stepped.state;
            if (nextMsg?.shot) {
                this.handlePlayerShot(player, nextMsg);
            }
        }
        // 3. Step authoritative deterministic shuttle physics
        const shuttleStep = simulateShuttleStep(this.shuttleState);
        this.shuttleState = shuttleStep.state;
        const firstEvent = shuttleStep.events[0];
        if (firstEvent) {
            this.handleCollisionEvent(firstEvent);
        }
        // 4. Broadcast snapshot at 20 Hz
        if (this.serverTick % SNAPSHOT_EVERY_N_TICKS === 0) {
            this.broadcastSnapshot();
        }
    }
    handlePlayerShot(player, input) {
        if (!input.shot || !this.shuttleState.isActive)
            return;
        // Prevent double-hitting your own shot unless opponent touched it
        if (this.lastHitterSide === player.side) {
            return;
        }
        const isLeft = player.side === "left";
        const racketPos = {
            x: player.physics.position.x + (isLeft ? 0.34 : -0.34),
            y: player.physics.position.y + 1.52,
            z: player.physics.position.z + (isLeft ? -0.18 : 0.18)
        };
        const dist = Math.hypot(racketPos.x - this.shuttleState.position.x, racketPos.y - this.shuttleState.position.y, racketPos.z - this.shuttleState.position.z);
        if (dist > HIT_REACH_METERS) {
            this.broadcastEvent({
                type: "shot-rejected",
                playerId: player.playerId,
                reason: "shuttle-out-of-reach"
            });
            return;
        }
        const impact = computeRacketImpact({
            shot: input.shot,
            aimX: input.aimX,
            power: input.power,
            isPlayerShot: isLeft,
            racketPosition: racketPos,
            shuttlePosition: this.shuttleState.position,
            playerVelocity: player.physics.velocity,
            playerJumpHeight: player.physics.position.y,
            maxReachMeters: HIT_REACH_METERS
        });
        this.lastHitterSide = player.side;
        this.shuttleState = createShuttleState(impact.contactPoint, impact.velocity, {
            angularVelocity: impact.spin,
            tumbleRate: impact.tumbleRate
        });
        const relX = this.shuttleState.position.x - player.physics.position.x;
        const isBackhand = isLeft ? relX < -0.12 : relX > 0.12;
        const reachDist = Math.hypot(relX, this.shuttleState.position.z - player.physics.position.z);
        this.broadcastEvent({
            type: "shot-accepted",
            playerId: player.playerId,
            side: player.side,
            shot: input.shot,
            contactQuality: impact.contactQuality,
            speedKmh: Math.round(impact.speedMetersPerSecond * 3.6),
            isBackhand,
            isLongReach: reachDist > 0.68 || player.physics.lungeTimer > 0,
            contactPoint: impact.contactPoint,
            tick: this.serverTick
        });
    }
    handleCollisionEvent(event) {
        if (event.type === "net-cord") {
            this.broadcastEvent({
                type: "net-cord",
                position: event.position,
                crossedOver: event.crossedOver
            });
            return;
        }
        const landing = event.type === "floor" ? classifyLanding(event.position, "singles") : null;
        const leftWon = event.type === "net" || (landing && !landing.isIn)
            ? this.lastHitterSide === "right"
            : event.position.z < 0;
        const winnerSide = leftWon ? "left" : "right";
        this.matchState = awardRallyPoint(this.matchState, winnerSide);
        const reason = event.type === "net"
            ? "Net fault"
            : landing && !landing.isIn
                ? "Shuttle OUT"
                : "Shuttle IN";
        this.broadcastEvent({
            type: "rally-ended",
            winner: winnerSide,
            reason,
            ...(event.type === "floor"
                ? { landingPosition: event.position, isIn: landing?.isIn ?? false }
                : {}),
            match: this.matchState
        });
        if (this.matchState.isComplete) {
            const left = this.getPlayerBySide("left");
            const right = this.getPlayerBySide("right");
            if (left && right) {
                void this.finalizeAndPersistMatch(left, right);
            }
            this.broadcastSnapshot();
            return;
        }
        const winnerPlayer = this.getPlayerBySide(winnerSide);
        const banner = `${reason.toUpperCase()} · POINT TO ${(winnerPlayer?.displayName ?? winnerSide).toUpperCase()}`;
        this.beginPointReset(winnerSide, banner);
        this.broadcastSnapshot();
    }
    async finalizeAndPersistMatch(playerA, playerB) {
        if (this.matchPersisted || !this.matchState.winner)
            return;
        this.matchPersisted = true;
        const left = playerA.side === "left" ? playerA : playerB;
        const right = playerA.side === "right" ? playerA : playerB;
        const durationSeconds = this.matchStartedAtMs
            ? Math.max(1, Math.floor((Date.now() - this.matchStartedAtMs) / 1000))
            : 1;
        try {
            const outcome = await this.repository.recordMatchResult({
                roomId: this.roomId,
                leftPlayerId: left.playerId,
                leftPlayerName: left.displayName,
                rightPlayerId: right.playerId,
                rightPlayerName: right.displayName,
                leftScore: this.matchState.scores.left,
                rightScore: this.matchState.scores.right,
                winnerSide: this.matchState.winner,
                durationSeconds
            });
            left.elo = outcome.eloChanges.left.newRating;
            right.elo = outcome.eloChanges.right.newRating;
            this.broadcastEvent({
                type: "match-ended",
                winner: this.matchState.winner,
                finalScore: this.matchState.scores,
                eloChanges: outcome.eloChanges
            });
        }
        catch (err) {
            console.error("[room] Failed to persist match result:", err);
            this.broadcastEvent({
                type: "match-ended",
                winner: this.matchState.winner,
                finalScore: this.matchState.scores
            });
        }
    }
    broadcastSnapshot() {
        const players = [...this.playersBySession.values()].map((p) => ({
            playerId: p.playerId,
            displayName: p.displayName,
            elo: p.elo,
            side: p.side,
            position: { ...p.physics.position },
            velocity: { ...p.physics.velocity },
            isGrounded: p.physics.isGrounded,
            isSprinting: p.physics.isSprinting,
            lungeTimer: p.physics.lungeTimer,
            stamina: p.physics.stamina,
            lastProcessedInputSequence: p.lastProcessedInputSequence
        }));
        const snapshot = {
            serverTick: this.serverTick,
            players,
            shuttle: this.shuttleState,
            match: this.matchState,
            pointResetSeconds: this.pointResetTimer,
            pointResetBanner: this.pointResetBanner,
            lastHitterSide: this.lastHitterSide
        };
        this.broadcast("snapshot", snapshot);
    }
    broadcastEvent(event) {
        this.broadcast("event", event);
    }
}
//# sourceMappingURL=badminton-room.js.map