import type { ShotType } from "@shuttlepulse/shared";

export interface ControlFrame {
  forward: number;
  right: number;
  sprint: boolean;
  jumpPressed: boolean;
  lungePressed: boolean;
  shotPressed: ShotType | null;
  selectedShot: ShotType;
  aimX: number;
  power: number;
  chargePower: number;
  resetCameraPressed: boolean;
}

const SHOT_KEYS: Record<string, ShotType> = {
  "1": "clear",
  "2": "drop",
  "3": "smash",
  "4": "drive",
  "5": "netLift"
};

export class DesktopControls {
  private readonly pressedKeys = new Set<string>();
  private pendingShot: ShotType | null = null;
  private selectedShot: ShotType = "clear";
  private jumpRequested = false;
  private lungeRequested = false;
  private resetCameraRequested = false;
  private aimX = 0;
  private power = 0.78;
  private pointerDownAt: number | null = null;
  private enabled = true;

  constructor(private readonly target: HTMLElement) {
    window.addEventListener("keydown", this.handleKeyDown);
    window.addEventListener("keyup", this.handleKeyUp);
    target.addEventListener("pointermove", this.handlePointerMove);
    target.addEventListener("pointerdown", this.handlePointerDown);
    window.addEventListener("pointerup", this.handlePointerUp);
    target.addEventListener("contextmenu", this.preventContextMenu);
  }

  setEnabled(enabled: boolean): void {
    this.enabled = enabled;
    if (!enabled) {
      this.pressedKeys.clear();
      this.pendingShot = null;
      this.jumpRequested = false;
      this.lungeRequested = false;
      this.pointerDownAt = null;
    }
  }

  readFrame(): ControlFrame {
    if (!this.enabled) {
      return {
        forward: 0,
        right: 0,
        sprint: false,
        jumpPressed: false,
        lungePressed: false,
        shotPressed: null,
        selectedShot: this.selectedShot,
        aimX: this.aimX,
        power: this.power,
        chargePower: 0,
        resetCameraPressed: false
      };
    }

    const forward =
      Number(this.pressedKeys.has("w") || this.pressedKeys.has("arrowup")) -
      Number(this.pressedKeys.has("s") || this.pressedKeys.has("arrowdown"));
    const right =
      Number(this.pressedKeys.has("d") || this.pressedKeys.has("arrowright")) -
      Number(this.pressedKeys.has("a") || this.pressedKeys.has("arrowleft"));

    const chargePower =
      this.pointerDownAt !== null
        ? Math.max(0.35, Math.min(1, 0.35 + (performance.now() - this.pointerDownAt) / 900))
        : 0;

    const frame: ControlFrame = {
      forward,
      right,
      sprint: this.pressedKeys.has("shift"),
      jumpPressed: this.jumpRequested,
      lungePressed: this.lungeRequested,
      shotPressed: this.pendingShot,
      selectedShot: this.selectedShot,
      aimX: this.aimX,
      power: this.power,
      chargePower,
      resetCameraPressed: this.resetCameraRequested
    };
    this.pendingShot = null;
    this.jumpRequested = false;
    this.lungeRequested = false;
    this.resetCameraRequested = false;
    return frame;
  }

  dispose(): void {
    window.removeEventListener("keydown", this.handleKeyDown);
    window.removeEventListener("keyup", this.handleKeyUp);
    this.target.removeEventListener("pointermove", this.handlePointerMove);
    this.target.removeEventListener("pointerdown", this.handlePointerDown);
    window.removeEventListener("pointerup", this.handlePointerUp);
    this.target.removeEventListener("contextmenu", this.preventContextMenu);
  }

  private handleKeyDown = (event: KeyboardEvent): void => {
    if (!this.enabled) return;
    const key = event.key.toLowerCase();
    if (["w", "a", "s", "d", "arrowup", "arrowdown", "arrowleft", "arrowright", " "].includes(key)) {
      event.preventDefault();
    }
    this.pressedKeys.add(key);
    if (SHOT_KEYS[key]) {
      this.selectedShot = SHOT_KEYS[key];
      this.pendingShot = SHOT_KEYS[key];
    }
    if (key === " ") {
      this.jumpRequested = true;
      this.selectedShot = "smash";
      this.pendingShot = "smash";
    }
    if (key === "q") {
      this.lungeRequested = true;
    }
    if (key === "r") {
      this.resetCameraRequested = true;
    }
  };

  private handleKeyUp = (event: KeyboardEvent): void => {
    this.pressedKeys.delete(event.key.toLowerCase());
  };

  private handlePointerMove = (event: PointerEvent): void => {
    if (!this.enabled) return;
    const bounds = this.target.getBoundingClientRect();
    if (bounds.width <= 0) return;
    const normalizedX = ((event.clientX - bounds.left) / bounds.width) * 2 - 1;
    this.aimX = Math.max(-1, Math.min(1, normalizedX));
  };

  private handlePointerDown = (event: PointerEvent): void => {
    if (!this.enabled) return;
    if (event.button === 2) {
      this.lungeRequested = true;
      return;
    }
    if (event.button !== 0) return;
    this.pointerDownAt = performance.now();
    this.target.setPointerCapture(event.pointerId);
  };

  private handlePointerUp = (): void => {
    if (this.pointerDownAt === null) return;
    const heldMilliseconds = performance.now() - this.pointerDownAt;
    this.power = Math.max(0.35, Math.min(1, 0.35 + heldMilliseconds / 900));
    this.selectedShot = "drive";
    this.pendingShot = "drive";
    this.pointerDownAt = null;
  };

  private preventContextMenu = (event: Event): void => event.preventDefault();
}
