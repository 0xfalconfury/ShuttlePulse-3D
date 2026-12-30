import { Client, type Room } from "colyseus.js";
import type {
  MatchRecordDto,
  PlayerInputMessage,
  PlayerProfileDto,
  PlayerSide,
  ServerEvent,
  ServerSnapshot
} from "@shuttlepulse/shared";
import { clientConfig } from "../config/env";

export interface WelcomePayload {
  sessionId: string;
  playerId: string;
  side: PlayerSide;
  roomId: string;
}

export interface MultiplayerCallbacks {
  onWelcome: (welcome: WelcomePayload) => void;
  onSnapshot: (snapshot: ServerSnapshot) => void;
  onEvent: (event: ServerEvent) => void;
  onDisconnected: (code: number) => void;
}

const PLAYER_ID_KEY = "shuttlepulse_player_id";
const DISPLAY_NAME_KEY = "shuttlepulse_display_name";

export function getOrCreateLocalPlayerId(): string {
  const existing = window.localStorage.getItem(PLAYER_ID_KEY);
  if (existing && existing.length >= 6) return existing;
  const generated =
    typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
      ? crypto.randomUUID()
      : `player-${Math.random().toString(36).slice(2, 10)}`;
  window.localStorage.setItem(PLAYER_ID_KEY, generated);
  return generated;
}

export function getSavedDisplayName(): string {
  return window.localStorage.getItem(DISPLAY_NAME_KEY) || "Player";
}

export function saveDisplayName(name: string): string {
  const clean = name.trim().slice(0, 24) || "Player";
  window.localStorage.setItem(DISPLAY_NAME_KEY, clean);
  return clean;
}

export class MultiplayerClient {
  private readonly colyseus = new Client(clientConfig.serverUrl);
  private room: Room | null = null;

  get isConnected(): boolean {
    return this.room !== null;
  }

  get roomId(): string | null {
    return this.room?.roomId ?? null;
  }

  async joinMatch(
    options: {
      playerId: string;
      displayName: string;
      elo: number;
      roomCode?: string;
    },
    callbacks: MultiplayerCallbacks
  ): Promise<Room> {
    await this.leave();

    const normalizedCode = (options.roomCode ?? "").trim().toUpperCase();
    // ELO-banded matchmaking: players within the same 250-ELO bracket match first
    const eloBand = normalizedCode ? 0 : Math.round(options.elo / 250);

    const room = await this.colyseus.joinOrCreate("badminton", {
      playerId: options.playerId,
      displayName: options.displayName,
      elo: options.elo,
      roomCode: normalizedCode,
      eloBand
    });

    this.room = room;

    room.onMessage("welcome", (payload: WelcomePayload) => {
      callbacks.onWelcome(payload);
    });
    room.onMessage("snapshot", (snapshot: ServerSnapshot) => {
      callbacks.onSnapshot(snapshot);
    });
    room.onMessage("event", (event: ServerEvent) => {
      callbacks.onEvent(event);
    });
    room.onLeave((code: number) => {
      if (this.room === room) {
        this.room = null;
      }
      callbacks.onDisconnected(code);
    });

    return room;
  }

  sendInput(input: PlayerInputMessage): void {
    this.room?.send("input", input);
  }

  requestRematch(): void {
    this.room?.send("rematch");
  }

  async leave(): Promise<void> {
    if (!this.room) return;
    const activeRoom = this.room;
    this.room = null;
    try {
      await activeRoom.leave(true);
    } catch {
      // Ignore already-closed socket errors
    }
  }
}

export async function fetchLeaderboard(limit = 25): Promise<PlayerProfileDto[]> {
  const res = await fetch(`${clientConfig.apiBaseUrl}/api/leaderboard?limit=${limit}`);
  if (!res.ok) throw new Error(`Leaderboard request failed (${res.status})`);
  const data = (await res.json()) as { players: PlayerProfileDto[] };
  return data.players;
}

export async function fetchRecentMatches(
  limit = 20,
  playerId?: string
): Promise<MatchRecordDto[]> {
  const params = new URLSearchParams({ limit: String(limit) });
  if (playerId) params.set("playerId", playerId);
  const res = await fetch(`${clientConfig.apiBaseUrl}/api/matches?${params.toString()}`);
  if (!res.ok) throw new Error(`Match history request failed (${res.status})`);
  const data = (await res.json()) as { matches: MatchRecordDto[] };
  return data.matches;
}

export async function upsertPlayerProfile(
  id: string,
  displayName: string
): Promise<PlayerProfileDto> {
  const res = await fetch(`${clientConfig.apiBaseUrl}/api/players`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ id, displayName })
  });
  if (!res.ok) throw new Error(`Profile update failed (${res.status})`);
  const data = (await res.json()) as { profile: PlayerProfileDto };
  return data.profile;
}
