import { useCallback, useEffect, useRef, useState } from "react";
import {
  Activity,
  Award,
  Camera,
  CircleHelp,
  Clock,
  Flame,
  Globe,
  History,
  LogOut,
  MousePointer2,
  Pause,
  Play,
  RotateCcw,
  Settings,
  Sliders,
  Trophy,
  Users,
  Wifi,
  X,
  Zap
} from "lucide-react";
import type { MatchRecordDto, PlayerProfileDto, ShotType } from "@shuttlepulse/shared";
import {
  LocalGameScene,
  type GameHudState,
  type GameSettings,
  type GraphicsQuality
} from "../scene/game-scene";
import { DEFAULT_GAME_SETTINGS, type CameraMode } from "../scene/types";
import {
  MultiplayerClient,
  fetchLeaderboard,
  fetchRecentMatches,
  getOrCreateLocalPlayerId,
  getSavedDisplayName,
  saveDisplayName,
  upsertPlayerProfile
} from "../network/multiplayer-client";

const INITIAL_HUD: GameHudState = {
  score: { player: 0, opponent: 0 },
  rally: 1,
  stamina: 100,
  isSprinting: false,
  shotName: "READY",
  selectedShot: "clear",
  chargePower: 0,
  serving: "player",
  matchSeconds: 0,
  isPaused: false,
  matchWinner: null,
  message: "Rally live — read the shuttle and move into position",
  lastScoreEvent: null,
  pointResetSeconds: 0,
  pointResetBanner: null,
  mode: "local",
  onlineStatus: "offline",
  roomId: null,
  localSide: "left",
  playerLabel: "YOU",
  opponentLabel: "RIVAL",
  playerElo: null,
  opponentElo: null,
  eloDeltaSummary: null
};

const SHOT_ITEMS: { key: string; id: ShotType; label: string }[] = [
  { key: "1", id: "clear", label: "CLEAR" },
  { key: "2", id: "drop", label: "DROP" },
  { key: "3", id: "smash", label: "SMASH" },
  { key: "4", id: "drive", label: "DRIVE" },
  { key: "5", id: "netLift", label: "NET LIFT" }
];

function formatTimer(totalSeconds: number): string {
  const mins = Math.floor(totalSeconds / 60);
  const secs = totalSeconds % 60;
  return `${mins.toString().padStart(2, "0")}:${secs.toString().padStart(2, "0")}`;
}

export default function App() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const gameRef = useRef<LocalGameScene | null>(null);
  const mpRef = useRef<MultiplayerClient | null>(null);

  const [hud, setHud] = useState<GameHudState>(INITIAL_HUD);
  const [settings, setSettings] = useState<GameSettings>(DEFAULT_GAME_SETTINGS);
  const [showHelp, setShowHelp] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const [showPause, setShowPause] = useState(false);
  const [showLobby, setShowLobby] = useState(false);
  const [showRanks, setShowRanks] = useState(false);
  const [ranksTab, setRanksTab] = useState<"leaderboard" | "history">("leaderboard");
  const [scorePopSide, setScorePopSide] = useState<"player" | "opponent" | null>(null);

  const [playerId] = useState<string>(() => getOrCreateLocalPlayerId());
  const [displayName, setDisplayName] = useState<string>(() => getSavedDisplayName());
  const [myElo, setMyElo] = useState<number>(1200);
  const [roomCodeInput, setRoomCodeInput] = useState<string>("");
  const [lobbyError, setLobbyError] = useState<string | null>(null);
  const [connecting, setConnecting] = useState<boolean>(false);

  const [leaderboard, setLeaderboard] = useState<PlayerProfileDto[]>([]);
  const [recentMatches, setRecentMatches] = useState<MatchRecordDto[]>([]);
  const [ranksLoading, setRanksLoading] = useState<boolean>(false);
  const [ranksError, setRanksError] = useState<string | null>(null);

  // Mount Three.js LocalGameScene once
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const game = new LocalGameScene(canvas, setHud, DEFAULT_GAME_SETTINGS);
    const mp = new MultiplayerClient();
    gameRef.current = game;
    mpRef.current = mp;
    return () => {
      void mp.leave();
      game.dispose();
      gameRef.current = null;
      mpRef.current = null;
    };
  }, []);

  // Sync settings to Three.js scene
  useEffect(() => {
    gameRef.current?.applySettings(settings);
  }, [settings]);

  // Trigger brief score pop animation whenever a point is scored
  useEffect(() => {
    if (!hud.lastScoreEvent) return;
    setScorePopSide(hud.lastScoreEvent.side);
    const timer = window.setTimeout(() => setScorePopSide(null), 480);
    return () => window.clearTimeout(timer);
  }, [hud.lastScoreEvent?.id]);

  // Keyboard shortcuts for Pause (Escape / P) and Help (H)
  const togglePause = useCallback(() => {
    setShowSettings(false);
    setShowPause((prev) => {
      const next = !prev;
      gameRef.current?.setPaused(next);
      return next;
    });
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const key = e.key.toLowerCase();
      if (key === "escape" || key === "p") {
        e.preventDefault();
        if (showSettings) {
          setShowSettings(false);
          if (!showPause) gameRef.current?.setPaused(false);
        } else {
          togglePause();
        }
      } else if (key === "h" && !showPause && !showSettings) {
        setShowHelp((v) => !v);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [showPause, showSettings, togglePause]);

  const openSettings = () => {
    setShowSettings(true);
    setShowPause(false);
    gameRef.current?.setPaused(true);
  };

  const closeSettings = () => {
    setShowSettings(false);
    gameRef.current?.setPaused(false);
  };

  const handleResume = () => {
    setShowPause(false);
    setShowSettings(false);
    gameRef.current?.setPaused(false);
  };

  const handleRestart = () => {
    setShowPause(false);
    setShowSettings(false);
    if (hud.mode === "online") {
      gameRef.current?.requestOnlineRematch();
    } else {
      gameRef.current?.restartMatch();
    }
  };

  const openLobby = () => {
    setShowPause(false);
    setShowSettings(false);
    setShowHelp(false);
    setShowRanks(false);
    setLobbyError(null);
    setShowLobby(true);
    gameRef.current?.setPaused(true);
  };

  const closeLobby = () => {
    setShowLobby(false);
    gameRef.current?.setPaused(false);
  };

  const openRanks = async () => {
    setShowPause(false);
    setShowSettings(false);
    setShowHelp(false);
    setShowLobby(false);
    setShowRanks(true);
    setRanksLoading(true);
    setRanksError(null);
    gameRef.current?.setPaused(true);
    try {
      const [lb, matches] = await Promise.all([
        fetchLeaderboard(25),
        fetchRecentMatches(20)
      ]);
      setLeaderboard(lb);
      setRecentMatches(matches);
    } catch (err) {
      setRanksError(
        err instanceof Error
          ? err.message
          : "Could not reach game server. Start @shuttlepulse/server on port 2567."
      );
    } finally {
      setRanksLoading(false);
    }
  };

  const closeRanks = () => {
    setShowRanks(false);
    gameRef.current?.setPaused(false);
  };

  const handleJoinOnline = async (usePrivateCode: boolean) => {
    const mp = mpRef.current;
    const game = gameRef.current;
    if (!mp || !game || connecting) return;

    const cleanName = saveDisplayName(displayName);
    setDisplayName(cleanName);
    setLobbyError(null);
    setConnecting(true);

    try {
      let currentElo = myElo;
      try {
        const profile = await upsertPlayerProfile(playerId, cleanName);
        currentElo = profile.elo;
        setMyElo(profile.elo);
      } catch {
        // Proceed even if profile pre-sync fails; room onJoin upserts too
      }

      await mp.joinMatch(
        {
          playerId,
          displayName: cleanName,
          elo: currentElo,
          roomCode: usePrivateCode ? roomCodeInput : ""
        },
        {
          onWelcome: (welcome) => {
            game.enterOnlineMatch(mp, welcome);
            setShowLobby(false);
          },
          onSnapshot: (snapshot) => {
            game.applyServerSnapshot(snapshot);
          },
          onEvent: (event) => {
            game.applyServerEvent(event);
          },
          onDisconnected: () => {
            game.exitOnlineMatch("Disconnected from multiplayer server — back to local practice");
          }
        }
      );
    } catch (err) {
      setLobbyError(
        err instanceof Error
          ? `Connection failed: ${err.message}. Make sure the server is running (npm run dev:server).`
          : "Could not connect to multiplayer server."
      );
    } finally {
      setConnecting(false);
    }
  };

  const handleLeaveOnline = async () => {
    await mpRef.current?.leave();
    gameRef.current?.exitOnlineMatch("Returned to Local Practice mode");
    setShowLobby(false);
  };

  const handleResetCamera = () => {
    gameRef.current?.resetCamera();
  };

  const updateSetting = <K extends keyof GameSettings>(key: K, value: GameSettings[K]) => {
    setSettings((prev) => ({ ...prev, [key]: value }));
  };

  const staminaLow = hud.stamina < 25;

  return (
    <main className="game-shell">
      <canvas ref={canvasRef} className="game-canvas" aria-label="3D badminton court game" />

      {/* Top Broadcast Bar */}
      <header className="topbar">
        <div className="brand-lockup">
          <div className="brand-mark">
            S<span>·</span>
          </div>
          <div>
            <p className="brand-name">
              SHUTTLE<span>PULSE</span>
            </p>
            <p className="brand-subtitle">3D BADMINTON · REMASTERED</p>
          </div>
        </div>

        {/* Modern Broadcast Scoreboard */}
        <section className="score-panel glass-panel" aria-label="Match scoreboard">
          <div className={`score-side home-side ${scorePopSide === "player" ? "score-pop" : ""}`}>
            <div className="player-tag">
              <span className="team-dot home-dot" />
              <span className="score-label">{hud.playerLabel}</span>
              {hud.serving === "player" && (
                <span className="serve-badge" title="Serving">
                  SRV
                </span>
              )}
            </div>
            <strong>{hud.score.player.toString().padStart(2, "0")}</strong>
            <span className="score-role">
              {hud.playerElo !== null ? `ELO ${hud.playerElo}` : "HOME · NEAR"}
            </span>
          </div>

          <div className="score-middle">
            <div className="timer-row">
              <Clock size={11} />
              <span>{formatTimer(hud.matchSeconds)}</span>
            </div>
            <div className="rally-row">
              <span>RALLY</span>
              <strong>{hud.rally.toString().padStart(2, "0")}</strong>
            </div>
            <span className={`live-pill ${hud.isPaused ? "paused-pill" : ""}`}>
              <i /> {hud.isPaused ? "PAUSED" : "LIVE"}
            </span>
          </div>

          <div className={`score-side away-side ${scorePopSide === "opponent" ? "score-pop" : ""}`}>
            <div className="player-tag">
              {hud.serving === "opponent" && (
                <span className="serve-badge away-serve" title="Serving">
                  SRV
                </span>
              )}
              <span className="score-label">{hud.opponentLabel}</span>
              <span className="team-dot away-dot" />
            </div>
            <strong>{hud.score.opponent.toString().padStart(2, "0")}</strong>
            <span className="score-role">
              {hud.opponentElo !== null ? `ELO ${hud.opponentElo}` : "BOT · FAR"}
            </span>
          </div>
        </section>

        {/* Top-Right Status & Quick Action Controls */}
        <div className="topbar-actions">
          <div className="topbar-status glass-panel">
            <span className={`status-dot ${hud.mode === "online" ? "status-online" : ""}`} />
            <span>
              {hud.mode === "online"
                ? hud.onlineStatus === "playing"
                  ? `ONLINE · ${hud.roomId ?? "LIVE"}`
                  : `WAITING · ${hud.roomId ?? "ROOM"}`
                : "LOCAL PRACTICE"}
            </span>
            <span className="status-divider" />
            <Wifi size={13} />
            <span>{hud.mode === "online" ? "60Hz AUTH" : "OFFLINE"}</span>
          </div>
          <div className="action-buttons">
            <button
              className={`nav-pill-btn glass-panel ${hud.mode === "online" ? "active-btn" : ""}`}
              onClick={openLobby}
              title="Online Multiplayer & Matchmaking"
              aria-label="Open multiplayer lobby"
            >
              <Globe size={15} />
              <span>{hud.mode === "online" ? "LOBBY" : "ONLINE"}</span>
            </button>
            <button
              className="nav-pill-btn glass-panel"
              onClick={() => void openRanks()}
              title="ELO Leaderboard & Match History"
              aria-label="Open leaderboard and match history"
            >
              <Award size={15} />
              <span>RANKS</span>
            </button>
            <button
              className="icon-button glass-panel"
              onClick={handleResetCamera}
              title="Reset Camera (R)"
              aria-label="Reset camera"
            >
              <Camera size={16} />
            </button>
            <button
              className="icon-button glass-panel"
              onClick={openSettings}
              title="Settings"
              aria-label="Open settings"
            >
              <Settings size={16} />
            </button>
            <button
              className={`icon-button glass-panel ${showHelp ? "active-btn" : ""}`}
              onClick={() => setShowHelp((v) => !v)}
              title="Controls Guide (H)"
              aria-label="Toggle controls guide"
            >
              <CircleHelp size={16} />
            </button>
            <button
              className="icon-button glass-panel"
              onClick={togglePause}
              title="Pause Match (Esc)"
              aria-label="Pause match"
            >
              {hud.isPaused ? <Play size={16} /> : <Pause size={16} />}
            </button>
          </div>
        </div>
      </header>

      {/* Between-Point Reset & Serve Countdown Banner */}
      {hud.pointResetSeconds > 0 && !hud.matchWinner && !hud.isPaused && (
        <section className="point-reset-banner glass-panel" aria-live="polite">
          <span className="point-reset-title">{hud.pointResetBanner ?? "POINT SCORED"}</span>
          <span className="point-reset-sub">
            Players reset · {hud.serving === "player" ? "Your serve" : "Rival serves"} in{" "}
            <strong>{Math.ceil(hud.pointResetSeconds)}s</strong>
          </span>
        </section>
      )}

      {/* Bottom-Left Shot Selector + Power Gauge + Event Toast */}
      <section className="bottom-left-hud">
        <div className="shot-toast glass-panel">
          <div className="toast-header">
            <span className="toast-kicker">LAST SHOT</span>
            <strong>{hud.shotName}</strong>
          </div>
          <span className="toast-message">{hud.message}</span>
        </div>

        {hud.chargePower > 0 && (
          <div className="power-meter glass-panel">
            <div className="power-header">
              <span>
                <Flame size={12} /> DRIVE POWER
              </span>
              <strong>{Math.round(hud.chargePower * 100)}%</strong>
            </div>
            <div className="power-track">
              <span style={{ width: `${Math.round(hud.chargePower * 100)}%` }} />
            </div>
          </div>
        )}

        <div className="shot-bar glass-panel" role="group" aria-label="Shot selection">
          {SHOT_ITEMS.map((item) => {
            const isSelected = hud.selectedShot === item.id;
            return (
              <div
                key={item.id}
                className={`shot-chip ${isSelected ? "shot-chip-active" : ""}`}
              >
                <kbd>{item.key}</kbd>
                <span>{item.label}</span>
              </div>
            );
          })}
        </div>
      </section>

      {/* Bottom-Right Stamina Gauge */}
      <aside className="bottom-right-hud">
        <div className={`stat-card glass-panel ${staminaLow ? "stamina-low" : ""}`}>
          <div className="stat-heading">
            <span>
              <Zap size={13} /> STAMINA
            </span>
            <strong>{hud.stamina}%</strong>
          </div>
          <div className="stamina-track">
            <span
              style={{ width: `${hud.stamina}%` }}
              className={hud.isSprinting ? "sprinting-fill" : ""}
            />
          </div>
          <span className="stat-sub">
            {hud.isSprinting ? "SPRINTING" : staminaLow ? "LOW ENERGY" : "READY"}
          </span>
        </div>
      </aside>

      {/* Subtle Bottom Hint */}
      <footer className="bottom-hint">
        <Activity size={13} />
        <span>WASD MOVE · SHIFT SPRINT · SPACE JUMP / SMASH · Q / RMB LUNGE · 1-5 SHOTS · ESC PAUSE</span>
      </footer>

      {/* Controls Quick Guide Panel */}
      {showHelp && !showPause && !showSettings && (
        <section className="controls-panel glass-panel">
          <div className="panel-heading">
            <div>
              <span className="eyebrow">QUICK GUIDE</span>
              <h2>Controls</h2>
            </div>
            <button
              className="close-button"
              onClick={() => setShowHelp(false)}
              aria-label="Close controls"
            >
              <X size={18} />
            </button>
          </div>
          <div className="control-row">
            <span className="key-group">
              <kbd>W</kbd>
              <kbd>A</kbd>
              <kbd>S</kbd>
              <kbd>D</kbd>
            </span>
            <span>Move around court</span>
          </div>
          <div className="control-row">
            <span className="key-group">
              <kbd>↑</kbd>
              <kbd>←</kbd>
              <kbd>↓</kbd>
              <kbd>→</kbd>
            </span>
            <span>Alternative movement</span>
          </div>
          <div className="control-row">
            <span className="key-group">
              <kbd>SHIFT</kbd>
            </span>
            <span>Sprint (uses stamina)</span>
          </div>
          <div className="control-row">
            <span className="key-group">
              <kbd>1</kbd>–<kbd>5</kbd>
            </span>
            <span>Select &amp; hit shot type</span>
          </div>
          <div className="control-row">
            <span className="key-group">
              <kbd>SPACE</kbd>
            </span>
            <span>Jump / Jump Smash</span>
          </div>
          <div className="control-row">
            <span className="key-group">
              <kbd>Q</kbd> / <kbd>RMB</kbd>
            </span>
            <span>Explosive court lunge</span>
          </div>
          <div className="control-row">
            <span className="key-group">
              <MousePointer2 size={14} />
            </span>
            <span>Aim horizontally, hold LMB for power drive</span>
          </div>
          <div className="control-row">
            <span className="key-group">
              <kbd>R</kbd> / <kbd>ESC</kbd>
            </span>
            <span>Reset camera / Pause</span>
          </div>
        </section>
      )}

      {/* Pause Menu Overlay */}
      {showPause && (
        <div className="modal-backdrop">
          <section className="modal-card glass-panel" role="dialog" aria-label="Pause menu">
            <span className="eyebrow">MATCH PAUSED</span>
            <h2 className="modal-title">Practice Match</h2>
            <p className="modal-subtitle">
              Score {hud.score.player} – {hud.score.opponent} · Rally {hud.rally} ·{" "}
              {formatTimer(hud.matchSeconds)}
            </p>
            <div className="modal-actions">
              <button className="primary-btn" onClick={handleResume}>
                <Play size={16} /> Resume Match
              </button>
              <button className="secondary-btn" onClick={handleRestart}>
                <RotateCcw size={16} /> Restart Practice Match
              </button>
              <button className="secondary-btn" onClick={openSettings}>
                <Sliders size={16} /> Graphics &amp; Camera Settings
              </button>
              <button
                className="secondary-btn"
                onClick={() => {
                  handleResume();
                  setShowHelp(true);
                }}
              >
                <CircleHelp size={16} /> Controls Guide
              </button>
            </div>
          </section>
        </div>
      )}

      {/* Settings Menu Overlay */}
      {showSettings && (
        <div className="modal-backdrop">
          <section className="modal-card settings-card glass-panel" role="dialog" aria-label="Settings">
            <div className="panel-heading">
              <div>
                <span className="eyebrow">CONFIGURATION</span>
                <h2 className="modal-title">Settings</h2>
              </div>
              <button className="close-button" onClick={closeSettings} aria-label="Close settings">
                <X size={20} />
              </button>
            </div>

            <div className="setting-group">
              <label>Graphics Quality</label>
              <div className="segmented-control">
                {(["low", "medium", "high"] as GraphicsQuality[]).map((q) => (
                  <button
                    key={q}
                    className={settings.quality === q ? "seg-active" : ""}
                    onClick={() => updateSetting("quality", q)}
                  >
                    {q.toUpperCase()}
                  </button>
                ))}
              </div>
            </div>

            <div className="setting-group">
              <label>Camera Preset</label>
              <div className="segmented-control">
                {(["dynamic", "broadcast", "close"] as CameraMode[]).map((mode) => (
                  <button
                    key={mode}
                    className={settings.cameraMode === mode ? "seg-active" : ""}
                    onClick={() => updateSetting("cameraMode", mode)}
                  >
                    {mode.toUpperCase()}
                  </button>
                ))}
              </div>
            </div>

            <div className="setting-group">
              <div className="setting-row-label">
                <label htmlFor="cam-track">Shuttle Tracking</label>
                <span>{Math.round(settings.cameraTracking * 100)}%</span>
              </div>
              <input
                id="cam-track"
                type="range"
                min={0.25}
                max={1}
                step={0.05}
                value={settings.cameraTracking}
                onChange={(e) => updateSetting("cameraTracking", Number(e.target.value))}
              />
            </div>

            <div className="setting-group">
              <div className="setting-row-label">
                <label htmlFor="cam-fov">Field of View</label>
                <span>{settings.cameraFov}°</span>
              </div>
              <input
                id="cam-fov"
                type="range"
                min={38}
                max={54}
                step={1}
                value={settings.cameraFov}
                onChange={(e) => updateSetting("cameraFov", Number(e.target.value))}
              />
            </div>

            <div className="toggle-row">
              <span>Court Landing Indicator</span>
              <button
                className={`toggle-pill ${settings.showLandingIndicator ? "toggle-on" : ""}`}
                onClick={() => updateSetting("showLandingIndicator", !settings.showLandingIndicator)}
              >
                {settings.showLandingIndicator ? "ON" : "OFF"}
              </button>
            </div>

            <div className="toggle-row">
              <span>Shuttle Flight Trail</span>
              <button
                className={`toggle-pill ${settings.showFlightTrail ? "toggle-on" : ""}`}
                onClick={() => updateSetting("showFlightTrail", !settings.showFlightTrail)}
              >
                {settings.showFlightTrail ? "ON" : "OFF"}
              </button>
            </div>

            <div className="settings-footer">
              <button className="secondary-btn" onClick={handleResetCamera}>
                <Camera size={15} /> Reset Camera
              </button>
              <button className="primary-btn" onClick={closeSettings}>
                Done
              </button>
            </div>
          </section>
        </div>
      )}

      {/* Multiplayer Lobby & ELO Matchmaking Modal */}
      {showLobby && (
        <div className="modal-backdrop">
          <section className="modal-card lobby-modal glass-panel" role="dialog" aria-label="Multiplayer lobby">
            <div className="panel-heading">
              <div>
                <span className="eyebrow">PHASE 3 &amp; 5 · COLYSEUS MULTIPLAYER</span>
                <h2>Online Matchmaking</h2>
              </div>
              <button className="close-button" onClick={closeLobby} aria-label="Close lobby">
                <X size={18} />
              </button>
            </div>

            <div className="lobby-field">
              <label htmlFor="display-name-input">PLAYER NAME · ELO {hud.playerElo ?? myElo}</label>
              <input
                id="display-name-input"
                className="lobby-input"
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                maxLength={24}
                placeholder="Enter your name"
              />
            </div>

            <div className="lobby-actions-stack">
              <button
                className="primary-btn"
                disabled={connecting}
                onClick={() => void handleJoinOnline(false)}
              >
                <Users size={16} />
                {connecting ? "Connecting..." : "Quick Match (ELO Ranked)"}
              </button>

              <div className="lobby-room-row">
                <input
                  className="lobby-input"
                  value={roomCodeInput}
                  onChange={(e) => setRoomCodeInput(e.target.value.toUpperCase())}
                  maxLength={12}
                  placeholder="Private room code (e.g. COURT7)"
                />
                <button
                  className="secondary-btn"
                  disabled={connecting || !roomCodeInput.trim()}
                  onClick={() => void handleJoinOnline(true)}
                >
                  Join / Host
                </button>
              </div>

              {hud.mode === "online" && (
                <button className="secondary-btn" onClick={() => void handleLeaveOnline()}>
                  <LogOut size={15} /> Leave Room &amp; Return to Practice
                </button>
              )}
            </div>

            {lobbyError && <p className="lobby-error">{lobbyError}</p>}
          </section>
        </div>
      )}

      {/* ELO Leaderboard & Match History Modal */}
      {showRanks && (
        <div className="modal-backdrop">
          <section className="modal-card ranks-modal glass-panel" role="dialog" aria-label="Leaderboard and match history">
            <div className="panel-heading">
              <div>
                <span className="eyebrow">PHASE 4 · POSTGRESQL &amp; ELO</span>
                <h2>Rankings &amp; History</h2>
              </div>
              <button className="close-button" onClick={closeRanks} aria-label="Close rankings">
                <X size={18} />
              </button>
            </div>

            <div className="ranks-tabs">
              <button
                className={`ranks-tab ${ranksTab === "leaderboard" ? "ranks-tab-active" : ""}`}
                onClick={() => setRanksTab("leaderboard")}
              >
                <Trophy size={14} /> ELO Leaderboard
              </button>
              <button
                className={`ranks-tab ${ranksTab === "history" ? "ranks-tab-active" : ""}`}
                onClick={() => setRanksTab("history")}
              >
                <History size={14} /> Recent Matches
              </button>
            </div>

            {ranksLoading ? (
              <p className="modal-subtitle">Loading rankings...</p>
            ) : ranksError ? (
              <p className="lobby-error">{ranksError}</p>
            ) : ranksTab === "leaderboard" ? (
              <div className="ranks-list">
                {leaderboard.length === 0 ? (
                  <p className="modal-subtitle">No ranked matches recorded yet. Play an online match!</p>
                ) : (
                  leaderboard.map((p, idx) => (
                    <div key={p.id} className="ranks-row">
                      <span className="rank-num">#{idx + 1}</span>
                      <span className="rank-name">{p.displayName}</span>
                      <span className="rank-elo">{p.elo} ELO</span>
                      <span className="rank-record">
                        {p.wins}W–{p.losses}L ({p.winRate}%)
                      </span>
                    </div>
                  ))
                )}
              </div>
            ) : (
              <div className="ranks-list">
                {recentMatches.length === 0 ? (
                  <p className="modal-subtitle">No match history recorded yet.</p>
                ) : (
                  recentMatches.map((m) => (
                    <div key={m.id} className="ranks-row match-row">
                      <span className="rank-name">
                        {m.leftPlayerName} vs {m.rightPlayerName}
                      </span>
                      <span className="rank-elo">
                        {m.leftScore} – {m.rightScore}
                      </span>
                      <span className="rank-record">
                        {m.leftEloDelta >= 0 ? `+${m.leftEloDelta}` : m.leftEloDelta} /{" "}
                        {m.rightEloDelta >= 0 ? `+${m.rightEloDelta}` : m.rightEloDelta} ELO
                      </span>
                    </div>
                  ))
                )}
              </div>
            )}
          </section>
        </div>
      )}

      {/* Match Complete Banner */}
      {hud.matchWinner && (
        <div className="modal-backdrop">
          <section className="modal-card glass-panel" role="dialog" aria-label="Match complete">
            <div className="trophy-badge">
              <Trophy size={26} />
            </div>
            <span className="eyebrow">MATCH COMPLETE</span>
            <h2 className="modal-title">
              {hud.matchWinner === "player" ? "Victory!" : `${hud.opponentLabel} Wins`}
            </h2>
            <p className="modal-subtitle">
              Final Score {hud.score.player} – {hud.score.opponent} · Time{" "}
              {formatTimer(hud.matchSeconds)}
              {hud.eloDeltaSummary ? ` · ${hud.eloDeltaSummary}` : ""}
            </p>
            <div className="modal-actions">
              <button className="primary-btn" onClick={handleRestart}>
                <RotateCcw size={16} /> {hud.mode === "online" ? "Rematch" : "Play Again"}
              </button>
              {hud.mode === "online" && (
                <button className="secondary-btn" onClick={() => void handleLeaveOnline()}>
                  Local Practice
                </button>
              )}
            </div>
          </section>
        </div>
      )}
    </main>
  );
}
