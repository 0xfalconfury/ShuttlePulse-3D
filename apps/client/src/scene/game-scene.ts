import * as THREE from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import {
  COURT,
  DEFAULT_PLAYER_PHYSICS,
  PHYSICS,
  awardRallyPoint,
  classifyLanding,
  computeRacketImpact,
  createInitialMatchState,
  createPlayerPhysicsState,
  createShuttleState,
  simulateShuttleStep,
  stepPlayerPhysics,
  type CollisionEvent,
  type MatchState,
  type PlayerInputMessage,
  type PlayerPhysicsConfig,
  type PlayerPhysicsState,
  type PlayerSide,
  type ServerEvent,
  type ServerSnapshot,
  type ShotType,
  type ShuttleState
} from "@shuttlepulse/shared";
import type { MultiplayerClient, WelcomePayload } from "../network/multiplayer-client";
import { MaterialLibrary } from "./material-library";
import { buildCourt, type CourtBuildResult } from "./court-builder";
import { buildStadium, type StadiumBuildResult } from "./stadium-builder";
import { createPlayerRig, type PlayerRig } from "./player-rig";
import { PlayerAnimator } from "./player-animator";
import {
  createHumanAvatar,
  loadHumanAvatarBundle,
  type HumanAvatarInstance
} from "./human-avatar";
import { createShuttleMesh, type ShuttleVisual } from "./shuttle-mesh";
import { VfxManager } from "./vfx-manager";
import { CameraController } from "./camera-controller";
import {
  DEFAULT_GAME_SETTINGS,
  type GameHudState,
  type GameSettings,
  type GraphicsQuality
} from "./types";
import { DesktopControls } from "../input/controls";

export type { GameHudState, GameSettings, GraphicsQuality };

type HudListener = (state: GameHudState) => void;

const HIT_DISTANCE = 1.42;
const POINT_RESET_DURATION_SECONDS = 2.2;

const OPPONENT_PLAYER_PHYSICS: PlayerPhysicsConfig = {
  ...DEFAULT_PLAYER_PHYSICS,
  walkSpeed: 4.45,
  sprintSpeed: 6.1,
  minZ: -(COURT.halfLength - 0.4),
  maxZ: -0.95
};

const RIGHT_SIDE_ONLINE_PHYSICS: PlayerPhysicsConfig = {
  ...DEFAULT_PLAYER_PHYSICS,
  minZ: -(COURT.halfLength - 0.4),
  maxZ: -0.95
};

interface PendingPredictedInput {
  sequence: number;
  moveX: number;
  moveZ: number;
  sprint: boolean;
  jumpPressed: boolean;
  lungePressed: boolean;
}

export class LocalGameScene {
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.PerspectiveCamera(44, 1, 0.1, 80);
  private readonly renderer: THREE.WebGLRenderer;
  private readonly pmremGenerator: THREE.PMREMGenerator;
  private readonly envRenderTarget: THREE.WebGLRenderTarget;
  private readonly materials: MaterialLibrary;
  private readonly court: CourtBuildResult;
  private readonly stadium: StadiumBuildResult;
  private readonly vfx: VfxManager;
  private readonly cameraController: CameraController;

  private readonly keyLight: THREE.DirectionalLight;
  private readonly fillLight: THREE.DirectionalLight;
  private readonly hemiLight: THREE.HemisphereLight;
  private readonly arenaLights: THREE.PointLight[] = [];

  private readonly clock = new THREE.Clock();
  private readonly controls: DesktopControls;
  private readonly player: PlayerRig;
  private readonly opponent: PlayerRig;
  private playerAvatar: HumanAvatarInstance | null = null;
  private opponentAvatar: HumanAvatarInstance | null = null;
  private readonly playerAnimator = new PlayerAnimator();
  private readonly opponentAnimator = new PlayerAnimator();
  private readonly shuttleVisual: ShuttleVisual;

  private playerPhysics: PlayerPhysicsState = createPlayerPhysicsState(0, 4.9);
  private opponentPhysics: PlayerPhysicsState = createPlayerPhysicsState(0, -4.9);

  private matchState: MatchState = createInitialMatchState("left");
  private shuttleState: ShuttleState = createShuttleState(
    { x: 0.35, y: 2.15, z: 1.3 },
    { x: 1.2, y: 3.6, z: -9.4 }
  );

  private settings: GameSettings = { ...DEFAULT_GAME_SETTINGS };
  private accumulator = 0;
  private animationFrame = 0;
  private stamina = 100;
  private isSprinting = false;
  private matchSeconds = 0;
  private isPaused = false;
  private selectedShot: ShotType = "clear";
  private chargePower = 0;
  private lastShot = "READY";
  private lastHitter: "player" | "opponent" = "player";
  private message = "Rally live — read the shuttle and move into position";
  private scoreEventSeq = 0;
  private lastScoreEvent: { side: "player" | "opponent"; id: number } | null = null;
  private pointResetTimer = 0;
  private pendingServer: "player" | "opponent" | null = null;
  private pointResetBanner: string | null = null;
  private hudPublishTimer = 0;
  private disposed = false;

  // Phase 3/4 Online Multiplayer + Client-Side Prediction & Reconciliation state
  private mode: "local" | "online" = "local";
  private onlineStatus: "offline" | "waiting" | "playing" = "offline";
  private multiplayerClient: MultiplayerClient | null = null;
  private localSide: PlayerSide = "left";
  private roomId: string | null = null;
  private playerLabel = "YOU";
  private opponentLabel = "RIVAL";
  private playerElo: number | null = null;
  private opponentElo: number | null = null;
  private eloDeltaSummary: string | null = null;
  private inputSequence = 0;
  private clientTick = 0;
  private readonly unackedInputs: PendingPredictedInput[] = [];
  private readonly remoteTargetPos = new THREE.Vector3(0, 0, -3.45);
  private readonly remoteTargetVel = new THREE.Vector3();

  // Player & opponent velocity tracking for smooth animation state selection
  private readonly playerVel = new THREE.Vector3();
  private readonly opponentVel = new THREE.Vector3();
  private readonly tempShuttleVec = new THREE.Vector3();
  private readonly tempRacketWorld = new THREE.Vector3();

  private readonly onHudUpdate: HudListener;

  constructor(
    private readonly canvas: HTMLCanvasElement,
    onHudUpdate: HudListener,
    initialSettings: GameSettings = DEFAULT_GAME_SETTINGS
  ) {
    this.onHudUpdate = onHudUpdate;
    this.settings = { ...initialSettings };

    // 1. Renderer with calibrated tone mapping & soft shadows
    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      alpha: false,
      powerPreference: "high-performance"
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    // 2. Procedural indoor arena IBL environment for realistic reflections on floor & rackets
    this.pmremGenerator = new THREE.PMREMGenerator(this.renderer);
    const roomEnv = new RoomEnvironment();
    this.envRenderTarget = this.pmremGenerator.fromScene(roomEnv, 0.04);
    roomEnv.dispose();
    this.scene.environment = this.envRenderTarget.texture;
    this.scene.environmentIntensity = 0.45;
    this.scene.background = new THREE.Color(0x08131f);
    this.scene.fog = new THREE.Fog(0x08131f, 22, 44);

    // 3. Professional indoor badminton stadium lighting
    this.hemiLight = new THREE.HemisphereLight(0xe4f3ff, 0x163834, 1.35);
    this.scene.add(this.hemiLight);

    this.keyLight = new THREE.DirectionalLight(0xfff9f0, 2.25);
    this.keyLight.position.set(-4.5, 11.5, 5.5);
    this.keyLight.castShadow = true;
    this.keyLight.shadow.camera.near = 2;
    this.keyLight.shadow.camera.far = 28;
    this.keyLight.shadow.camera.left = -7.5;
    this.keyLight.shadow.camera.right = 7.5;
    this.keyLight.shadow.camera.top = 9.5;
    this.keyLight.shadow.camera.bottom = -9.5;
    this.keyLight.shadow.bias = -0.0004;
    this.keyLight.shadow.normalBias = 0.025;
    this.scene.add(this.keyLight);

    this.fillLight = new THREE.DirectionalLight(0xb8dcff, 0.85);
    this.fillLight.position.set(6.5, 9.0, -6.5);
    this.scene.add(this.fillLight);

    // Overhead stadium bank accent lights
    for (const z of [-4.5, 4.5]) {
      const bankLight = new THREE.PointLight(0xeef7ff, 14, 22, 1.6);
      bankLight.position.set(0, 8.8, z);
      this.scene.add(bankLight);
      this.arenaLights.push(bankLight);
    }

    // 4. PBR Material Library, Court, Stadium, Players, Shuttle, VFX, Camera
    this.materials = new MaterialLibrary(this.renderer.capabilities.getMaxAnisotropy());
    this.court = buildCourt(this.scene, this.materials);
    this.stadium = buildStadium(this.scene, this.materials);

    this.player = createPlayerRig(this.materials, "home");
    this.player.root.position.set(0, 0, 4.9);
    this.player.root.rotation.y = Math.PI; // Facing -Z (toward net)
    this.scene.add(this.player.root);

    this.opponent = createPlayerRig(this.materials, "away");
    this.opponent.root.position.set(0, 0, -4.9);
    this.opponent.root.rotation.y = 0; // Facing +Z (toward net)
    this.scene.add(this.opponent.root);

    // Load realistic skinned 3D human GLB avatars asynchronously and swap in smoothly
    void loadHumanAvatarBundle()
      .then((bundle) => {
        if (this.disposed) return;
        this.playerAvatar = createHumanAvatar(bundle, this.materials, "home");
        this.playerAvatar.root.position.set(
          this.playerPhysics.position.x,
          this.playerPhysics.position.y,
          this.playerPhysics.position.z
        );
        this.playerAvatar.root.rotation.y = Math.PI;
        this.scene.add(this.playerAvatar.root);
        this.player.root.visible = false;

        this.opponentAvatar = createHumanAvatar(bundle, this.materials, "away");
        this.opponentAvatar.root.position.set(
          this.opponentPhysics.position.x,
          this.opponentPhysics.position.y,
          this.opponentPhysics.position.z
        );
        this.opponentAvatar.root.rotation.y = 0;
        this.scene.add(this.opponentAvatar.root);
        this.opponent.root.visible = false;
      })
      .catch((err) => {
        console.warn("Could not load human GLB avatars, keeping procedural rigs:", err);
      });

    this.shuttleVisual = createShuttleMesh(this.materials);
    this.scene.add(this.shuttleVisual.root);

    this.vfx = new VfxManager(this.scene);
    this.cameraController = new CameraController(this.camera);

    this.controls = new DesktopControls(canvas);
    this.applySettings(this.settings);
    this.vfx.updateLandingPrediction(this.shuttleState);

    this.resize();
    window.addEventListener("resize", this.resize);
    this.publishHud();
    this.animate();
  }

  setPaused(paused: boolean): void {
    if (this.isPaused === paused) return;
    this.isPaused = paused;
    this.controls.setEnabled(!paused);
    if (!paused) {
      this.clock.getDelta(); // Discard accumulated pause delta
    }
    this.publishHud();
  }

  restartMatch(): void {
    this.matchState = createInitialMatchState("left");
    this.stamina = 100;
    this.matchSeconds = 0;
    this.lastShot = "READY";
    this.lastHitter = "player";
    this.lastScoreEvent = null;
    this.pointResetTimer = 0;
    this.pendingServer = null;
    this.pointResetBanner = null;
    this.resetPlayersForServe("player", true);
    this.vfx.clearTrail();
    this.serveShuttle("player");
    this.message = "New practice match started — good luck!";
    this.setPaused(false);
    this.publishHud();
  }

  applySettings(next: GameSettings): void {
    this.settings = { ...next };
    const q = next.quality;

    const pixelRatioCap = q === "high" ? 2 : q === "medium" ? 1.5 : 1;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, pixelRatioCap));

    // Shadow quality
    const shadowSize = q === "high" ? 2048 : q === "medium" ? 1024 : 512;
    this.renderer.shadowMap.enabled = q !== "low";
    this.keyLight.castShadow = q !== "low";
    if (this.keyLight.shadow.mapSize.width !== shadowSize) {
      this.keyLight.shadow.mapSize.set(shadowSize, shadowSize);
      if (this.keyLight.shadow.map) {
        this.keyLight.shadow.map.dispose();
        this.keyLight.shadow.map = null;
      }
    }

    // Environment reflections & arena point lights
    this.scene.environment = q === "low" ? null : this.envRenderTarget.texture;
    for (const light of this.arenaLights) {
      light.visible = q !== "low";
    }

    this.materials.applyQuality(q);
    this.stadium.setQuality(q);
    this.vfx.setOptions(q, next.showFlightTrail, next.showLandingIndicator);
    this.vfx.updateLandingPrediction(this.shuttleState);
  }

  resetCamera(): void {
    const sideSign: 1 | -1 = this.mode === "online" && this.localSide === "right" ? -1 : 1;
    this.cameraController.reset(this.settings.cameraMode, this.settings.cameraFov, sideSign);
  }

  enterOnlineMatch(client: MultiplayerClient, welcome: WelcomePayload): void {
    this.mode = "online";
    this.onlineStatus = "waiting";
    this.multiplayerClient = client;
    this.localSide = welcome.side;
    this.roomId = welcome.roomId;
    this.inputSequence = 0;
    this.clientTick = 0;
    this.unackedInputs.length = 0;
    this.eloDeltaSummary = null;
    this.lastScoreEvent = null;
    this.matchSeconds = 0;
    this.setPaused(false);
    this.vfx.clearTrail();
    this.resetCamera();
    this.message = `Joined room ${welcome.roomId} — waiting for opponent...`;
    this.publishHud();
  }

  exitOnlineMatch(reason?: string): void {
    this.mode = "local";
    this.onlineStatus = "offline";
    this.multiplayerClient = null;
    this.localSide = "left";
    this.roomId = null;
    this.playerLabel = "YOU";
    this.opponentLabel = "RIVAL";
    this.playerElo = null;
    this.opponentElo = null;
    this.eloDeltaSummary = null;
    this.unackedInputs.length = 0;
    this.resetCamera();
    this.restartMatch();
    if (reason) {
      this.message = reason;
      this.publishHud();
    }
  }

  requestOnlineRematch(): void {
    if (this.mode === "online") {
      this.eloDeltaSummary = null;
      this.multiplayerClient?.requestRematch();
    } else {
      this.restartMatch();
    }
  }

  applyServerSnapshot(snapshot: ServerSnapshot): void {
    if (this.mode !== "online") return;

    this.matchState = snapshot.match;
    this.pointResetTimer = snapshot.pointResetSeconds;
    this.pointResetBanner = snapshot.pointResetBanner;
    this.lastHitter = snapshot.lastHitterSide === this.localSide ? "player" : "opponent";
    this.shuttleState = snapshot.shuttle;

    if (snapshot.players.length >= 2) {
      if (this.onlineStatus !== "playing") {
        this.onlineStatus = "playing";
        this.message = "Opponent connected — match live!";
      }
    } else {
      this.onlineStatus = "waiting";
    }

    if (this.shuttleState.isActive) {
      this.vfx.updateLandingPrediction(this.shuttleState);
    }

    const leftSnap = snapshot.players.find((p) => p.side === "left");
    const rightSnap = snapshot.players.find((p) => p.side === "right");
    const localSnap = this.localSide === "left" ? leftSnap : rightSnap;
    const remoteSnap = this.localSide === "left" ? rightSnap : leftSnap;

    if (localSnap) {
      this.playerLabel = localSnap.displayName;
      this.playerElo = localSnap.elo;
    }
    if (remoteSnap) {
      this.opponentLabel = remoteSnap.displayName;
      this.opponentElo = remoteSnap.elo;
      this.remoteTargetPos.set(remoteSnap.position.x, remoteSnap.position.y, remoteSnap.position.z);
      this.remoteTargetVel.set(remoteSnap.velocity.x, remoteSnap.velocity.y, remoteSnap.velocity.z);
    }

    // Reconcile local player prediction against server authoritative snapshot
    const reconcile = (snap: typeof leftSnap, targetIsLeft: boolean) => {
      if (!snap) return;
      const isLocal = (targetIsLeft && this.localSide === "left") || (!targetIsLeft && this.localSide === "right");
      if (!isLocal) return;

      // Drop inputs already processed by the server
      while (
        this.unackedInputs.length > 0 &&
        this.unackedInputs[0]!.sequence <= snap.lastProcessedInputSequence
      ) {
        this.unackedInputs.shift();
      }

      // Replay remaining unacknowledged inputs from authoritative state
      const physicsCfg = targetIsLeft ? DEFAULT_PLAYER_PHYSICS : RIGHT_SIDE_ONLINE_PHYSICS;
      let reconciled: PlayerPhysicsState = {
        position: { ...snap.position },
        velocity: { ...snap.velocity },
        isGrounded: snap.isGrounded,
        stamina: snap.stamina,
        isSprinting: snap.isSprinting,
        lungeTimer: snap.lungeTimer,
        lungeCooldown: 0,
        landingRecoveryTimer: 0
      };

      for (const pending of this.unackedInputs) {
        reconciled = stepPlayerPhysics(
          reconciled,
          {
            moveX: pending.moveX,
            moveZ: pending.moveZ,
            sprint: pending.sprint,
            jumpPressed: pending.jumpPressed,
            lungePressed: pending.lungePressed
          },
          physicsCfg,
          PHYSICS.fixedDeltaSeconds
        ).state;
      }

      const current = targetIsLeft ? this.playerPhysics : this.opponentPhysics;
      const errDist = Math.hypot(
        reconciled.position.x - current.position.x,
        reconciled.position.y - current.position.y,
        reconciled.position.z - current.position.z
      );
      if (errDist < 0.45) {
        // Smooth blend for tiny latency drift
        reconciled.position.x = THREE.MathUtils.lerp(current.position.x, reconciled.position.x, 0.35);
        reconciled.position.y = THREE.MathUtils.lerp(current.position.y, reconciled.position.y, 0.35);
        reconciled.position.z = THREE.MathUtils.lerp(current.position.z, reconciled.position.z, 0.35);
      }

      if (targetIsLeft) {
        this.playerPhysics = reconciled;
      } else {
        this.opponentPhysics = reconciled;
      }
      this.stamina = reconciled.stamina;
      this.isSprinting = reconciled.isSprinting;
    };

    reconcile(leftSnap, true);
    reconcile(rightSnap, false);
    this.syncPlayerTransforms();
    this.publishHud();
  }

  applyServerEvent(event: ServerEvent): void {
    if (this.mode !== "online") return;

    switch (event.type) {
      case "player-joined": {
        if (event.side !== this.localSide) {
          this.opponentLabel = event.displayName;
          this.opponentElo = event.elo;
          this.message = `${event.displayName} (${event.elo} ELO) joined the court!`;
        }
        break;
      }
      case "player-left": {
        this.message = "Opponent left the match.";
        break;
      }
      case "shot-accepted": {
        const isLeftRig = event.side === "left";
        if (isLeftRig) {
          this.playerAnimator.triggerShot(event.shot, event.isBackhand, event.isLongReach);
          this.playerAvatar?.triggerShot(event.shot, event.isBackhand, event.isLongReach);
        } else {
          this.opponentAnimator.triggerShot(event.shot, event.isBackhand, event.isLongReach);
          this.opponentAvatar?.triggerShot(event.shot, event.isBackhand, event.isLongReach);
        }
        this.tempRacketWorld.set(event.contactPoint.x, event.contactPoint.y, event.contactPoint.z);
        this.vfx.spawnRacketImpact(this.tempRacketWorld, event.shot, isLeftRig);
        if (event.shot === "smash") {
          this.cameraController.triggerImpactShake(event.side === this.localSide ? 0.11 : 0.07);
        }
        this.lastShot = event.shot.toUpperCase();
        const qualityTag =
          event.contactQuality === "sweet-spot"
            ? "SWEET SPOT"
            : event.contactQuality === "frame"
              ? "FRAME HIT"
              : "CLEAN";
        this.message = `${event.shot.toUpperCase()} (${qualityTag}) — ${event.speedKmh} km/h`;
        break;
      }
      case "net-cord": {
        this.tempRacketWorld.set(event.position.x, event.position.y, event.position.z);
        this.vfx.spawnRacketImpact(this.tempRacketWorld, "drop", true);
        this.message = event.crossedOver
          ? "NET CORD! Shuttle tumbles over the tape!"
          : "NET CORD! Deflected back off the tape!";
        break;
      }
      case "rally-ended": {
        if (event.landingPosition) {
          this.vfx.spawnFloorLanding(event.landingPosition, event.isIn ?? false);
        }
        this.vfx.clearTrail();
        const localWon = event.winner === this.localSide;
        this.scoreEventSeq += 1;
        this.lastScoreEvent = {
          side: localWon ? "player" : "opponent",
          id: this.scoreEventSeq
        };
        this.message = `${event.reason} — ${localWon ? "Point to You" : `Point to ${this.opponentLabel}`}`;
        break;
      }
      case "match-ended": {
        this.vfx.clearTrail();
        if (event.eloChanges) {
          const mine = event.eloChanges[this.localSide];
          const sign = mine.delta >= 0 ? "+" : "";
          this.playerElo = mine.newRating;
          this.eloDeltaSummary = `${sign}${mine.delta} ELO → ${mine.newRating}`;
        }
        const localWon = event.winner === this.localSide;
        this.message = localWon ? "Victory! Match recorded." : "Match complete — GG!";
        break;
      }
    }
    this.publishHud();
  }

  dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.animationFrame);
    this.controls.dispose();
    window.removeEventListener("resize", this.resize);
    this.court.dispose();
    this.stadium.dispose();
    this.player.dispose();
    this.opponent.dispose();
    this.playerAvatar?.dispose();
    this.opponentAvatar?.dispose();
    this.shuttleVisual.dispose();
    this.vfx.dispose();
    this.materials.dispose();
    this.envRenderTarget.dispose();
    this.pmremGenerator.dispose();
    this.renderer.dispose();
  }

  private resize = (): void => {
    const width = this.canvas.clientWidth || 1;
    const height = this.canvas.clientHeight || 1;
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height, false);
  };

  private animate = (): void => {
    if (this.disposed) return;
    this.animationFrame = requestAnimationFrame(this.animate);
    const frameSeconds = Math.min(this.clock.getDelta(), 0.05);

    if (!this.isPaused && !this.matchState.isComplete) {
      this.accumulator += frameSeconds;
      while (this.accumulator >= PHYSICS.fixedDeltaSeconds) {
        this.updateSimulation(PHYSICS.fixedDeltaSeconds);
        this.accumulator -= PHYSICS.fixedDeltaSeconds;
      }
      this.matchSeconds += frameSeconds;
    }

    this.updateVisuals(frameSeconds);
    this.renderer.render(this.scene, this.camera);
  };

  private syncPlayerTransforms(): void {
    this.player.root.position.set(
      this.playerPhysics.position.x,
      this.playerPhysics.position.y,
      this.playerPhysics.position.z
    );
    this.opponent.root.position.set(
      this.opponentPhysics.position.x,
      this.opponentPhysics.position.y,
      this.opponentPhysics.position.z
    );
    if (this.playerAvatar) {
      this.playerAvatar.root.position.copy(this.player.root.position);
    }
    if (this.opponentAvatar) {
      this.opponentAvatar.root.position.copy(this.opponent.root.position);
    }
    this.playerVel.set(
      this.playerPhysics.velocity.x,
      this.playerPhysics.velocity.y,
      this.playerPhysics.velocity.z
    );
    this.opponentVel.set(
      this.opponentPhysics.velocity.x,
      this.opponentPhysics.velocity.y,
      this.opponentPhysics.velocity.z
    );
  }

  private getRacketHeadPosition(isPlayer: boolean, out: THREE.Vector3): THREE.Vector3 {
    const avatar = isPlayer ? this.playerAvatar : this.opponentAvatar;
    if (avatar) {
      return avatar.getRacketHeadWorldPosition(out);
    }
    const rig = isPlayer ? this.player : this.opponent;
    return rig.getRacketHeadWorldPosition(out);
  }

  private updateSimulation(deltaSeconds: number): void {
    const input = this.controls.readFrame();
    this.selectedShot = input.selectedShot;
    this.chargePower = input.chargePower;

    if (input.resetCameraPressed) {
      this.resetCamera();
    }

    if (this.mode === "online") {
      this.updateOnlineSimulation(input, deltaSeconds);
      return;
    }

    // Between-point reset countdown: hold both players in their reset service positions
    if (this.pointResetTimer > 0) {
      this.pointResetTimer = Math.max(0, this.pointResetTimer - deltaSeconds);
      this.isSprinting = false;
      this.syncPlayerTransforms();
      if (this.pointResetTimer === 0 && this.pendingServer) {
        const nextServer = this.pendingServer;
        this.pendingServer = null;
        this.pointResetBanner = null;
        this.serveShuttle(nextServer);
        this.message =
          nextServer === "player"
            ? "Your serve — rally live!"
            : "Rival serves — get ready!";
        this.publishHud();
      }
      return;
    }

    // 1. Real player physics (acceleration, inertia, friction, jump gravity, lunge, stamina)
    const playerStep = stepPlayerPhysics(
      this.playerPhysics,
      {
        moveX: input.right,
        moveZ: -input.forward,
        sprint: input.sprint,
        jumpPressed: input.jumpPressed,
        lungePressed: input.lungePressed
      },
      DEFAULT_PLAYER_PHYSICS,
      deltaSeconds
    );
    this.playerPhysics = playerStep.state;
    this.stamina = this.playerPhysics.stamina;
    this.isSprinting = this.playerPhysics.isSprinting;

    if (playerStep.justLunged) {
      this.playerAvatar?.triggerShot("drop", false, true);
      this.playerAnimator.triggerShot("drop", false, true);
    }

    // 2. Local opponent bot AI driven through real player physics
    this.updateOpponent(deltaSeconds);
    this.syncPlayerTransforms();

    // 3. Shared deterministic shuttle physics step (drag, Magnus spin, tumble, net-cord)
    const shuttleStep = simulateShuttleStep(this.shuttleState);
    this.shuttleState = shuttleStep.state;

    const firstEvent = shuttleStep.events[0];
    if (firstEvent) {
      this.resolveRally(firstEvent);
    }

    if (input.shotPressed) {
      this.tryPlayerShot(input.shotPressed, input.aimX, input.power);
    }
  }

  private updateOpponent(deltaSeconds: number): void {
    let targetX = 0;
    let targetZ = -3.9; // Return to base center when shuttle is on player's side
    if (this.shuttleState.isActive && this.shuttleState.position.z < 0.8) {
      targetX = THREE.MathUtils.clamp(this.shuttleState.position.x, -2.55, 2.55);
      targetZ = THREE.MathUtils.clamp(this.shuttleState.position.z - 0.45, -6.15, -1.05);
    }

    const dx = targetX - this.opponentPhysics.position.x;
    const dz = targetZ - this.opponentPhysics.position.z;
    const distToTarget = Math.hypot(dx, dz);

    const moveX = distToTarget > 0.14 ? THREE.MathUtils.clamp(dx / 0.8, -1, 1) : 0;
    const moveZ = distToTarget > 0.14 ? THREE.MathUtils.clamp(dz / 0.8, -1, 1) : 0;
    const wantsSprint = distToTarget > 1.75 && this.shuttleState.position.z < 0.5;
    const wantsJump =
      this.shuttleState.isActive &&
      this.lastHitter === "player" &&
      this.opponentPhysics.isGrounded &&
      this.shuttleState.position.z < -0.5 &&
      this.shuttleState.position.y > 2.65 &&
      distToTarget < 1.1;

    const opponentStep = stepPlayerPhysics(
      this.opponentPhysics,
      {
        moveX,
        moveZ,
        sprint: wantsSprint,
        jumpPressed: wantsJump,
        lungePressed: false
      },
      OPPONENT_PLAYER_PHYSICS,
      deltaSeconds
    );
    this.opponentPhysics = opponentStep.state;

    // Bot contact & varied shot selection using real 3D racket head distance
    const distance = this.distanceToRacket(false);
    if (
      this.shuttleState.isActive &&
      this.lastHitter === "player" &&
      distance < 1.32 &&
      this.shuttleState.position.z < -0.15
    ) {
      const botShot: ShotType =
        this.shuttleState.position.y > 2.35 && this.shuttleState.position.z > -3.5
          ? "smash"
          : this.shuttleState.position.z > -2.6
            ? "netLift"
            : Math.random() < 0.28
              ? "drop"
              : Math.random() < 0.45
                ? "drive"
                : "clear";
      const aimX = THREE.MathUtils.clamp(
        -this.playerPhysics.position.x * 0.25 + (Math.random() - 0.5) * 0.7,
        -0.85,
        0.85
      );
      this.launchShot(botShot, aimX, botShot === "smash" ? 0.82 : 0.85, false);
    }
  }

  private tryPlayerShot(shot: ShotType, aimX: number, power: number): void {
    if (!this.shuttleState.isActive) {
      this.serveShuttle("player");
      this.playerAnimator.triggerShot("clear", false, false);
      this.playerAvatar?.triggerShot("clear", false, false);
      this.message = "Shuttle served — rally on";
      this.publishHud();
      return;
    }

    const dist = this.distanceToRacket(true);
    if (dist > HIT_DISTANCE) {
      // Always play a visible racket swing even on a whiff / early swing
      const relX = this.shuttleState.position.x - this.playerPhysics.position.x;
      const isBackhand = relX < -0.12;
      this.playerAnimator.triggerShot(shot, isBackhand, false);
      this.playerAvatar?.triggerShot(shot, isBackhand, false);
      if (shot !== "smash") {
        this.message = "Move closer to the shuttle to make clean contact";
        this.publishHud();
      }
      return;
    }

    this.launchShot(shot, aimX, power, true);
  }

  private distanceToRacket(isPlayer: boolean): number {
    this.getRacketHeadPosition(isPlayer, this.tempRacketWorld);
    const bodyPos = isPlayer ? this.playerPhysics.position : this.opponentPhysics.position;
    // Check both actual 3D racket head and player's reach envelope so high/low shots feel responsive
    const headDist = Math.hypot(
      this.tempRacketWorld.x - this.shuttleState.position.x,
      this.tempRacketWorld.y - this.shuttleState.position.y,
      this.tempRacketWorld.z - this.shuttleState.position.z
    );
    const reachY = bodyPos.y + 1.52;
    const bodyDist = Math.hypot(
      bodyPos.x + (isPlayer ? 0.3 : -0.3) - this.shuttleState.position.x,
      reachY - this.shuttleState.position.y,
      bodyPos.z + (isPlayer ? -0.15 : 0.15) - this.shuttleState.position.z
    );
    return Math.min(headDist, bodyDist);
  }

  private launchShot(
    shot: ShotType,
    aimX: number,
    power: number,
    isPlayerShot: boolean
  ): void {
    const hitterPhysics = isPlayerShot ? this.playerPhysics : this.opponentPhysics;
    this.getRacketHeadPosition(isPlayerShot, this.tempRacketWorld);

    const impact = computeRacketImpact({
      shot,
      aimX,
      power,
      isPlayerShot,
      racketPosition: {
        x: this.tempRacketWorld.x,
        y: this.tempRacketWorld.y,
        z: this.tempRacketWorld.z
      },
      shuttlePosition: this.shuttleState.position,
      playerVelocity: hitterPhysics.velocity,
      playerJumpHeight: hitterPhysics.position.y,
      maxReachMeters: HIT_DISTANCE
    });

    this.lastHitter = isPlayerShot ? "player" : "opponent";

    // Determine forehand vs backhand & reach for authentic animation selection
    const relX = this.shuttleState.position.x - hitterPhysics.position.x;
    const isBackhand = isPlayerShot ? relX < -0.12 : relX > 0.12;
    const reachDist = Math.hypot(relX, this.shuttleState.position.z - hitterPhysics.position.z);
    const isLongReach = reachDist > 0.68 || hitterPhysics.lungeTimer > 0;

    if (isPlayerShot) {
      this.playerAnimator.triggerShot(shot, isBackhand, isLongReach);
      this.playerAvatar?.triggerShot(shot, isBackhand, isLongReach);
    } else {
      this.opponentAnimator.triggerShot(shot, isBackhand, isLongReach);
      this.opponentAvatar?.triggerShot(shot, isBackhand, isLongReach);
    }

    this.shuttleState = createShuttleState(impact.contactPoint, impact.velocity, {
      angularVelocity: impact.spin,
      tumbleRate: impact.tumbleRate
    });

    // Trigger VFX & subtle camera punch on smash / sweet spot
    this.tempRacketWorld.set(
      impact.contactPoint.x,
      impact.contactPoint.y,
      impact.contactPoint.z
    );
    this.vfx.spawnRacketImpact(this.tempRacketWorld, shot, isPlayerShot);
    this.vfx.updateLandingPrediction(this.shuttleState);
    if (shot === "smash") {
      const shakeBoost = impact.contactQuality === "sweet-spot" ? 1.25 : 0.85;
      this.cameraController.triggerImpactShake((isPlayerShot ? 0.11 : 0.07) * shakeBoost);
    }

    const qualityTag =
      impact.contactQuality === "sweet-spot"
        ? "SWEET SPOT"
        : impact.contactQuality === "frame"
          ? "FRAME HIT"
          : "CLEAN";
    const speedKmh = Math.round(impact.speedMetersPerSecond * 3.6);
    this.lastShot = shot.toUpperCase();
    this.message = isPlayerShot
      ? `${shot.toUpperCase()} (${qualityTag}) — ${speedKmh} km/h`
      : `Rival returned with ${shot.toUpperCase()} (${speedKmh} km/h)`;
    this.publishHud();
  }

  private updateVisuals(deltaSeconds: number): void {
    // 1. Update shuttlecock mesh, realistic axial spin, and post-hit/net-cord tumble wobble
    this.shuttleVisual.root.position.set(
      this.shuttleState.position.x,
      this.shuttleState.position.y,
      this.shuttleState.position.z
    );
    const shuttleSpeed = Math.hypot(
      this.shuttleState.velocity.x,
      this.shuttleState.velocity.y,
      this.shuttleState.velocity.z
    );
    this.shuttleVisual.updateOrientation(
      this.shuttleState.orientation,
      shuttleSpeed,
      deltaSeconds,
      this.shuttleState.tumbleRate
    );

    // 2. Update skinned 3D human avatars (or procedural fallback rigs while loading)
    this.tempShuttleVec.set(
      this.shuttleState.position.x,
      this.shuttleState.position.y,
      this.shuttleState.position.z
    );

    const playerSpeed = Math.hypot(this.playerVel.x, this.playerVel.z);
    const playerShuttleDist = this.player.root.position.distanceTo(this.tempShuttleVec);
    if (this.playerAvatar) {
      this.playerAvatar.update(
        {
          localForward: -this.playerVel.z,
          localRight: this.playerVel.x,
          speed: playerSpeed,
          verticalVelocity: this.playerVel.y,
          jumpHeight: this.playerPhysics.position.y,
          isGrounded: this.playerPhysics.isGrounded,
          isSprinting: this.isSprinting,
          isLunging: this.playerPhysics.lungeTimer > 0,
          isRallyActive: this.shuttleState.isActive && !this.isPaused,
          shuttleWorldPos: this.tempShuttleVec,
          shuttleComingTowardMe: this.shuttleState.velocity.z > 0.5,
          shuttleDistance: playerShuttleDist
        },
        deltaSeconds
      );
    } else {
      this.playerAnimator.update(
        this.player,
        {
          localForward: -this.playerVel.z,
          localRight: this.playerVel.x,
          speed: playerSpeed,
          isSprinting: this.isSprinting,
          isRallyActive: this.shuttleState.isActive && !this.isPaused,
          shuttleWorldPos: this.tempShuttleVec,
          shuttleComingTowardMe: this.shuttleState.velocity.z > 0.5,
          shuttleDistance: playerShuttleDist
        },
        deltaSeconds
      );
    }

    const opponentSpeed = Math.hypot(this.opponentVel.x, this.opponentVel.z);
    const opponentShuttleDist = this.opponent.root.position.distanceTo(this.tempShuttleVec);
    if (this.opponentAvatar) {
      this.opponentAvatar.update(
        {
          localForward: this.opponentVel.z,
          localRight: -this.opponentVel.x,
          speed: opponentSpeed,
          verticalVelocity: this.opponentVel.y,
          jumpHeight: this.opponentPhysics.position.y,
          isGrounded: this.opponentPhysics.isGrounded,
          isSprinting: this.opponentPhysics.isSprinting,
          isLunging: this.opponentPhysics.lungeTimer > 0,
          isRallyActive: this.shuttleState.isActive && !this.isPaused,
          shuttleWorldPos: this.tempShuttleVec,
          shuttleComingTowardMe: this.shuttleState.velocity.z < -0.5,
          shuttleDistance: opponentShuttleDist
        },
        deltaSeconds
      );
    } else {
      this.opponentAnimator.update(
        this.opponent,
        {
          localForward: this.opponentVel.z,
          localRight: -this.opponentVel.x,
          speed: opponentSpeed,
          isSprinting: opponentSpeed > 4.2,
          isRallyActive: this.shuttleState.isActive && !this.isPaused,
          shuttleWorldPos: this.tempShuttleVec,
          shuttleComingTowardMe: this.shuttleState.velocity.z < -0.5,
          shuttleDistance: opponentShuttleDist
        },
        deltaSeconds
      );
    }

    // 3. Update VFX & dynamic camera
    this.vfx.update(this.shuttleState, this.camera.position, deltaSeconds);
    const camFollowTarget =
      this.mode === "online" && this.localSide === "right"
        ? this.opponent.root.position
        : this.player.root.position;
    const camSideSign: 1 | -1 =
      this.mode === "online" && this.localSide === "right" ? -1 : 1;
    this.cameraController.update(
      camFollowTarget,
      this.tempShuttleVec,
      this.shuttleState.isActive,
      this.settings,
      deltaSeconds,
      camSideSign
    );

    // 4. Throttled HUD refresh (~20Hz) for smooth stamina, power charge, and match timer
    this.hudPublishTimer += deltaSeconds;
    if (this.hudPublishTimer >= 0.05) {
      this.hudPublishTimer = 0;
      this.publishHud();
    }
  }

  private resolveRally(event: CollisionEvent): void {
    if (event.type === "net-cord") {
      // Live net-cord tape deflection! Rally continues with tumbling shuttle.
      this.tempRacketWorld.set(event.position.x, event.position.y, event.position.z);
      this.vfx.spawnRacketImpact(this.tempRacketWorld, "drop", this.lastHitter === "player");
      this.vfx.updateLandingPrediction(this.shuttleState);
      this.message = event.crossedOver
        ? "NET CORD! Shuttle tumbles over the tape!"
        : "NET CORD! Deflected back off the tape!";
      this.publishHud();
      return;
    }

    const landing =
      event.type === "floor" ? classifyLanding(event.position, "singles") : null;

    if (event.type === "floor") {
      this.vfx.spawnFloorLanding(event.position, landing?.isIn ?? false);
    }

    const playerWon =
      event.type === "net" || (landing && !landing.isIn)
        ? this.lastHitter === "opponent"
        : event.position.z < 0;

    const winnerSide = playerWon ? "left" : "right";
    this.matchState = awardRallyPoint(this.matchState, winnerSide);

    this.scoreEventSeq += 1;
    this.lastScoreEvent = {
      side: playerWon ? "player" : "opponent",
      id: this.scoreEventSeq
    };

    if (this.matchState.isComplete) {
      this.message =
        this.matchState.winner === "left"
          ? "Match point converted — You win!"
          : "Match complete — Rival takes the game";
      this.vfx.clearTrail();
      this.publishHud();
      return;
    }

    const reason =
      event.type === "net"
        ? "Net fault"
        : landing && !landing.isIn
          ? "Shuttle OUT"
          : "Shuttle IN";
    const nextServer: "player" | "opponent" = playerWon ? "player" : "opponent";
    const banner = `${reason.toUpperCase()} · ${playerWon ? "POINT TO YOU" : "POINT TO RIVAL"}`;
    this.message = `${reason} — ${playerWon ? "Point to You" : "Point to Rival"} (resetting…)`;

    this.beginPointReset(nextServer, banner);
    this.publishHud();
  }

  private getServicePositions(server: "player" | "opponent"): {
    playerX: number;
    playerZ: number;
    opponentX: number;
    opponentZ: number;
  } {
    const serverScore =
      server === "player" ? this.matchState.scores.left : this.matchState.scores.right;
    const isEven = serverScore % 2 === 0;
    // BWF singles rule: even score serves from right box, odd from left box
    // Near player faces -Z (right = +X), far opponent faces +Z (right = -X)
    const serverRightX = server === "player" ? 0.9 : -0.9;
    const serverX = isEven ? serverRightX : -serverRightX;
    const receiverX = -serverX;

    if (server === "player") {
      return {
        playerX: serverX,
        playerZ: 3.45,
        opponentX: receiverX,
        opponentZ: -3.75
      };
    }
    return {
      playerX: receiverX,
      playerZ: 3.75,
      opponentX: serverX,
      opponentZ: -3.45
    };
  }

  private resetPlayersForServe(server: "player" | "opponent", fullStamina = false): void {
    const pos = this.getServicePositions(server);
    const nextPlayerStamina = fullStamina
      ? 100
      : Math.min(100, this.playerPhysics.stamina + 25);
    const nextOpponentStamina = fullStamina
      ? 100
      : Math.min(100, this.opponentPhysics.stamina + 25);

    this.playerPhysics = {
      ...createPlayerPhysicsState(pos.playerX, pos.playerZ),
      stamina: nextPlayerStamina
    };
    this.opponentPhysics = {
      ...createPlayerPhysicsState(pos.opponentX, pos.opponentZ),
      stamina: nextOpponentStamina
    };
    this.stamina = this.playerPhysics.stamina;
    this.isSprinting = false;
    this.syncPlayerTransforms();
  }

  private beginPointReset(nextServer: "player" | "opponent", banner: string): void {
    this.pointResetTimer = POINT_RESET_DURATION_SECONDS;
    this.pendingServer = nextServer;
    this.pointResetBanner = banner;
    this.resetPlayersForServe(nextServer, false);
    this.vfx.clearTrail();

    // Hold shuttle visibly at the server's ready position while countdown runs
    const serverPos =
      nextServer === "player" ? this.playerPhysics.position : this.opponentPhysics.position;
    this.shuttleState = {
      ...createShuttleState(
        {
          x: serverPos.x + (nextServer === "player" ? 0.28 : -0.28),
          y: 1.35,
          z: serverPos.z + (nextServer === "player" ? -0.35 : 0.35)
        },
        { x: 0, y: 0, z: nextServer === "player" ? -1 : 1 }
      ),
      isActive: false
    };
  }

  private serveShuttle(server: "player" | "opponent"): void {
    this.vfx.clearTrail();
    const serverPos =
      server === "player" ? this.playerPhysics.position : this.opponentPhysics.position;
    const receiverPos =
      server === "player" ? this.opponentPhysics.position : this.playerPhysics.position;
    const lateralAim = THREE.MathUtils.clamp((receiverPos.x - serverPos.x) * 0.52, -1.6, 1.6);

    if (server === "player") {
      this.lastHitter = "player";
      this.playerAnimator.triggerShot("clear", false, false);
      this.playerAvatar?.triggerShot("clear", false, false);
      this.shuttleState = createShuttleState(
        { x: serverPos.x + 0.25, y: 1.95, z: serverPos.z - 0.35 },
        { x: lateralAim, y: 3.75, z: -9.4 }
      );
    } else {
      this.lastHitter = "opponent";
      this.opponentAnimator.triggerShot("clear", false, false);
      this.opponentAvatar?.triggerShot("clear", false, false);
      this.shuttleState = createShuttleState(
        { x: serverPos.x - 0.25, y: 1.95, z: serverPos.z + 0.35 },
        { x: lateralAim, y: 3.85, z: 9.2 }
      );
    }
    this.vfx.updateLandingPrediction(this.shuttleState);
  }

  private updateOnlineSimulation(
    input: ReturnType<DesktopControls["readFrame"]>,
    deltaSeconds: number
  ): void {
    this.clientTick += 1;
    const isLeft = this.localSide === "left";
    const sideSign = isLeft ? 1 : -1;
    const moveX = input.right * sideSign;
    const moveZ = -input.forward * sideSign;

    // 1. Send sequenced input to Colyseus authoritative server
    this.inputSequence += 1;
    const msg: PlayerInputMessage = {
      sequence: this.inputSequence,
      clientTick: this.clientTick,
      movement: { forward: input.forward, right: input.right },
      aimDirection: { x: input.aimX, y: 0, z: -sideSign },
      aimX: input.aimX,
      power: input.power,
      sprint: input.sprint,
      jumpPressed: input.jumpPressed,
      lungePressed: input.lungePressed,
      shot: input.shotPressed
    };
    this.multiplayerClient?.sendInput(msg);

    // 2. Client-side prediction for local player (zero-latency responsiveness)
    if (this.pointResetTimer <= 0 && this.onlineStatus === "playing") {
      this.unackedInputs.push({
        sequence: this.inputSequence,
        moveX,
        moveZ,
        sprint: input.sprint,
        jumpPressed: input.jumpPressed,
        lungePressed: input.lungePressed
      });
      if (this.unackedInputs.length > 90) {
        this.unackedInputs.shift();
      }

      const localCfg = isLeft ? DEFAULT_PLAYER_PHYSICS : RIGHT_SIDE_ONLINE_PHYSICS;
      const currentLocal = isLeft ? this.playerPhysics : this.opponentPhysics;
      const stepped = stepPlayerPhysics(
        currentLocal,
        {
          moveX,
          moveZ,
          sprint: input.sprint,
          jumpPressed: input.jumpPressed,
          lungePressed: input.lungePressed
        },
        localCfg,
        deltaSeconds
      );
      if (isLeft) {
        this.playerPhysics = stepped.state;
      } else {
        this.opponentPhysics = stepped.state;
      }
      this.stamina = stepped.state.stamina;
      this.isSprinting = stepped.state.isSprinting;

      // Immediate local swing visual feedback when pressing shot key
      if (input.shotPressed) {
        if (isLeft) {
          this.playerAnimator.triggerShot(input.shotPressed, false, false);
          this.playerAvatar?.triggerShot(input.shotPressed, false, false);
        } else {
          this.opponentAnimator.triggerShot(input.shotPressed, false, false);
          this.opponentAvatar?.triggerShot(input.shotPressed, false, false);
        }
      }
    }

    // 3. Smoothly interpolate remote opponent toward latest server snapshot
    const remoteState = isLeft ? this.opponentPhysics : this.playerPhysics;
    remoteState.position.x = THREE.MathUtils.damp(
      remoteState.position.x,
      this.remoteTargetPos.x,
      14,
      deltaSeconds
    );
    remoteState.position.y = THREE.MathUtils.damp(
      remoteState.position.y,
      this.remoteTargetPos.y,
      14,
      deltaSeconds
    );
    remoteState.position.z = THREE.MathUtils.damp(
      remoteState.position.z,
      this.remoteTargetPos.z,
      14,
      deltaSeconds
    );
    remoteState.velocity.x = this.remoteTargetVel.x;
    remoteState.velocity.y = this.remoteTargetVel.y;
    remoteState.velocity.z = this.remoteTargetVel.z;

    // 4. Local shuttle extrapolation between 20 Hz server snapshots for silky 60 FPS flight
    if (this.shuttleState.isActive) {
      const extrapolated = simulateShuttleStep(this.shuttleState);
      if (extrapolated.events.length === 0) {
        this.shuttleState = extrapolated.state;
      }
    }

    this.syncPlayerTransforms();
  }

  private publishHud(): void {
    const isRightLocal = this.mode === "online" && this.localSide === "right";
    const playerScore = isRightLocal ? this.matchState.scores.right : this.matchState.scores.left;
    const opponentScore = isRightLocal ? this.matchState.scores.left : this.matchState.scores.right;
    const localServing = this.matchState.servingSide === (isRightLocal ? "right" : "left");
    const localWon =
      this.matchState.winner === null
        ? null
        : this.matchState.winner === (isRightLocal ? "right" : "left")
          ? "player"
          : "opponent";

    this.onHudUpdate({
      score: {
        player: playerScore,
        opponent: opponentScore
      },
      rally: this.matchState.rallyCount + 1,
      stamina: Math.round(this.stamina),
      isSprinting: this.isSprinting,
      shotName: this.lastShot,
      selectedShot: this.selectedShot,
      chargePower: this.chargePower,
      serving: localServing ? "player" : "opponent",
      matchSeconds: Math.floor(this.matchSeconds),
      isPaused: this.isPaused,
      matchWinner: localWon,
      message: this.message,
      lastScoreEvent: this.lastScoreEvent,
      pointResetSeconds: this.pointResetTimer,
      pointResetBanner: this.pointResetBanner,
      mode: this.mode,
      onlineStatus: this.onlineStatus,
      roomId: this.roomId,
      localSide: this.localSide,
      playerLabel: this.playerLabel,
      opponentLabel: this.opponentLabel,
      playerElo: this.playerElo,
      opponentElo: this.opponentElo,
      eloDeltaSummary: this.eloDeltaSummary
    });
  }
}
