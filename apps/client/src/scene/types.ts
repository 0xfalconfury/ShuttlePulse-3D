import type { ShotType } from "@shuttlepulse/shared";

export type GraphicsQuality = "low" | "medium" | "high";
export type CameraMode = "dynamic" | "broadcast" | "close";

export interface GameSettings {
  quality: GraphicsQuality;
  cameraMode: CameraMode;
  cameraTracking: number; // 0.25 to 1.0
  cameraFov: number; // 38 to 54
  showLandingIndicator: boolean;
  showFlightTrail: boolean;
}

export const DEFAULT_GAME_SETTINGS: GameSettings = {
  quality: "high",
  cameraMode: "dynamic",
  cameraTracking: 0.72,
  cameraFov: 44,
  showLandingIndicator: true,
  showFlightTrail: true
};

export interface GameHudState {
  score: { player: number; opponent: number };
  rally: number;
  stamina: number;
  isSprinting: boolean;
  shotName: string;
  selectedShot: ShotType;
  chargePower: number; // 0..1 while charging LMB, 0 otherwise
  serving: "player" | "opponent";
  matchSeconds: number;
  isPaused: boolean;
  matchWinner: "player" | "opponent" | null;
  message: string;
  lastScoreEvent: { side: "player" | "opponent"; id: number } | null;
  /** Remaining seconds in the between-point reset pause (0 while rally is live). */
  pointResetSeconds: number;
  /** Short broadcast banner shown during the between-point reset pause. */
  pointResetBanner: string | null;
  /** Local bot practice vs authoritative Colyseus multiplayer */
  mode: "local" | "online";
  onlineStatus: "offline" | "waiting" | "playing";
  roomId: string | null;
  localSide: "left" | "right";
  playerLabel: string;
  opponentLabel: string;
  playerElo: number | null;
  opponentElo: number | null;
  eloDeltaSummary: string | null;
}
