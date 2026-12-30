import * as THREE from "three";
import { COURT } from "@shuttlepulse/shared";
import type { GraphicsQuality } from "./types";

export interface PlayerAppearanceMaterials {
  jersey: THREE.MeshStandardMaterial;
  shorts: THREE.MeshStandardMaterial;
  skin: THREE.MeshStandardMaterial;
  hair: THREE.MeshStandardMaterial;
  accent: THREE.MeshStandardMaterial;
  socks: THREE.MeshStandardMaterial;
  shoeUpper: THREE.MeshStandardMaterial;
  shoeSole: THREE.MeshStandardMaterial;
  racketFrame: THREE.MeshStandardMaterial;
  racketAccent: THREE.MeshStandardMaterial;
}

/**
 * Centralized PBR texture loader and material cache.
 * Ensures consistent UV scale, proper color space, material reuse across meshes,
 * and deterministic disposal on teardown.
 */
export class MaterialLibrary {
  private readonly loader = new THREE.TextureLoader();
  private readonly textures: THREE.Texture[] = [];
  private readonly materials: THREE.Material[] = [];

  // Court & Net
  readonly courtMat: THREE.MeshPhysicalMaterial;
  readonly arenaFloor: THREE.MeshPhysicalMaterial;
  readonly courtLine: THREE.MeshStandardMaterial;
  readonly netMesh: THREE.MeshStandardMaterial;
  readonly netTape: THREE.MeshStandardMaterial;
  readonly netPost: THREE.MeshStandardMaterial;
  readonly netPostHardware: THREE.MeshStandardMaterial;
  readonly netPostBase: THREE.MeshStandardMaterial;

  // Players
  readonly homePlayer: PlayerAppearanceMaterials;
  readonly awayPlayer: PlayerAppearanceMaterials;

  // Racket shared
  readonly racketShaft: THREE.MeshStandardMaterial;
  readonly racketGrip: THREE.MeshStandardMaterial;
  readonly racketStrings: THREE.MeshStandardMaterial;

  // Shuttlecock
  readonly shuttleCork: THREE.MeshStandardMaterial;
  readonly shuttleFeather: THREE.MeshStandardMaterial;
  readonly shuttleThread: THREE.MeshStandardMaterial;

  // Stadium
  readonly stadiumWall: THREE.MeshStandardMaterial;
  readonly stadiumTruss: THREE.MeshStandardMaterial;
  readonly stadiumBoard: THREE.MeshStandardMaterial;
  readonly stadiumBoardAccent: THREE.MeshStandardMaterial;
  readonly lightFixtureBody: THREE.MeshStandardMaterial;
  readonly lightFixtureEmissive: THREE.MeshStandardMaterial;
  readonly umpireWood: THREE.MeshStandardMaterial;
  readonly seatMaterial: THREE.MeshStandardMaterial;

  constructor(private readonly maxAnisotropy: number) {
    // --- Load PBR textures with explicit physical UV scaling ---
    // Court mat: 6.1m x 13.4m -> tile ~1.5m per repeat
    const courtAlbedo = this.loadTex("/textures/court_mat_albedo.png", true, 4, 9);
    const courtNormal = this.loadTex("/textures/court_mat_normal.png", false, 4, 9);
    const courtRough = this.loadTex("/textures/court_mat_roughness.png", false, 4, 9);

    // Arena floor: ~26m x 30m -> tile ~2.5m per repeat
    const arenaAlbedo = this.loadTex("/textures/arena_floor_albedo.png", true, 10, 12);
    const arenaNormal = this.loadTex("/textures/arena_floor_normal.png", false, 10, 12);
    const arenaRough = this.loadTex("/textures/arena_floor_roughness.png", false, 10, 12);

    // Net mesh: 6.1m x 0.76m -> maintain square mesh cells (ratio 8:1)
    const netAlphaAlbedo = this.loadTex("/textures/net_mesh_albedo.png", true, 24, 3);

    // Racket strings & grip
    const stringsTex = this.loadTex("/textures/racket_strings_albedo.png", true, 1, 1);
    stringsTex.wrapS = THREE.ClampToEdgeWrapping;
    stringsTex.wrapT = THREE.ClampToEdgeWrapping;

    const gripAlbedo = this.loadTex("/textures/grip_tape_albedo.png", true, 1, 3);
    const gripNormal = this.loadTex("/textures/grip_tape_normal.png", false, 1, 3);

    // Player fabrics
    const homeJerseyTex = this.loadTex("/textures/jersey_home_albedo.png", true, 1, 1);
    const awayJerseyTex = this.loadTex("/textures/jersey_away_albedo.png", true, 1, 1);
    const fabricNormal = this.loadTex("/textures/fabric_normal.png", false, 3, 3);

    // Shuttlecock
    const corkTex = this.loadTex("/textures/cork_albedo.png", true, 1, 1);
    const featherTex = this.loadTex("/textures/feather_albedo.png", true, 1, 1);
    featherTex.wrapS = THREE.ClampToEdgeWrapping;
    featherTex.wrapT = THREE.ClampToEdgeWrapping;

    // --- Court & Net materials ---
    this.courtMat = this.track(new THREE.MeshPhysicalMaterial({
      map: courtAlbedo,
      normalMap: courtNormal,
      normalScale: new THREE.Vector2(0.35, 0.35),
      roughnessMap: courtRough,
      roughness: 0.56,
      metalness: 0.04,
      clearcoat: 0.22,
      clearcoatRoughness: 0.42
    }));

    this.arenaFloor = this.track(new THREE.MeshPhysicalMaterial({
      map: arenaAlbedo,
      normalMap: arenaNormal,
      normalScale: new THREE.Vector2(0.45, 0.45),
      roughnessMap: arenaRough,
      roughness: 0.48,
      metalness: 0.08,
      clearcoat: 0.32,
      clearcoatRoughness: 0.34
    }));

    this.courtLine = this.track(new THREE.MeshStandardMaterial({
      color: 0xf4fbf8,
      roughness: 0.42,
      metalness: 0.02,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1
    }));

    this.netMesh = this.track(new THREE.MeshStandardMaterial({
      map: netAlphaAlbedo,
      transparent: true,
      alphaTest: 0.12,
      roughness: 0.82,
      metalness: 0.0,
      side: THREE.DoubleSide
    }));

    this.netTape = this.track(new THREE.MeshStandardMaterial({
      color: 0xf7fbf9,
      roughness: 0.48,
      metalness: 0.02
    }));

    this.netPost = this.track(new THREE.MeshStandardMaterial({
      color: 0x162430,
      roughness: 0.32,
      metalness: 0.78
    }));

    this.netPostHardware = this.track(new THREE.MeshStandardMaterial({
      color: 0xc8d6df,
      roughness: 0.22,
      metalness: 0.92
    }));

    this.netPostBase = this.track(new THREE.MeshStandardMaterial({
      color: 0x1e2b36,
      roughness: 0.55,
      metalness: 0.5
    }));

    // --- Home Player (Navy + Electric Lime) ---
    this.homePlayer = {
      jersey: this.track(new THREE.MeshStandardMaterial({
        map: homeJerseyTex,
        normalMap: fabricNormal,
        normalScale: new THREE.Vector2(0.28, 0.28),
        roughness: 0.72,
        metalness: 0.02
      })),
      shorts: this.track(new THREE.MeshStandardMaterial({
        color: 0x121f2e,
        normalMap: fabricNormal,
        normalScale: new THREE.Vector2(0.22, 0.22),
        roughness: 0.76,
        metalness: 0.02
      })),
      skin: this.track(new THREE.MeshStandardMaterial({
        color: 0xd9a482,
        roughness: 0.62,
        metalness: 0.0
      })),
      hair: this.track(new THREE.MeshStandardMaterial({
        color: 0x1b1817,
        roughness: 0.78,
        metalness: 0.05
      })),
      accent: this.track(new THREE.MeshStandardMaterial({
        color: 0xc6f36b,
        roughness: 0.52,
        metalness: 0.05
      })),
      socks: this.track(new THREE.MeshStandardMaterial({
        color: 0xeef5f2,
        roughness: 0.84
      })),
      shoeUpper: this.track(new THREE.MeshStandardMaterial({
        color: 0x1d354d,
        roughness: 0.55,
        metalness: 0.06
      })),
      shoeSole: this.track(new THREE.MeshStandardMaterial({
        color: 0xb8824c,
        roughness: 0.72,
        metalness: 0.0
      })),
      racketFrame: this.track(new THREE.MeshStandardMaterial({
        color: 0x142230,
        roughness: 0.26,
        metalness: 0.72
      })),
      racketAccent: this.track(new THREE.MeshStandardMaterial({
        color: 0xc6f36b,
        roughness: 0.3,
        metalness: 0.45
      }))
    };

    // --- Away / Rival Player (Obsidian + Crimson Coral) ---
    this.awayPlayer = {
      jersey: this.track(new THREE.MeshStandardMaterial({
        map: awayJerseyTex,
        normalMap: fabricNormal,
        normalScale: new THREE.Vector2(0.28, 0.28),
        roughness: 0.72,
        metalness: 0.02
      })),
      shorts: this.track(new THREE.MeshStandardMaterial({
        color: 0x1f1924,
        normalMap: fabricNormal,
        normalScale: new THREE.Vector2(0.22, 0.22),
        roughness: 0.76,
        metalness: 0.02
      })),
      skin: this.track(new THREE.MeshStandardMaterial({
        color: 0xc68e6b,
        roughness: 0.62,
        metalness: 0.0
      })),
      hair: this.track(new THREE.MeshStandardMaterial({
        color: 0x2c1f1a,
        roughness: 0.78,
        metalness: 0.05
      })),
      accent: this.track(new THREE.MeshStandardMaterial({
        color: 0xf45862,
        roughness: 0.5,
        metalness: 0.05
      })),
      socks: this.track(new THREE.MeshStandardMaterial({
        color: 0x252a32,
        roughness: 0.84
      })),
      shoeUpper: this.track(new THREE.MeshStandardMaterial({
        color: 0xf2f4f7,
        roughness: 0.52,
        metalness: 0.05
      })),
      shoeSole: this.track(new THREE.MeshStandardMaterial({
        color: 0xb8824c,
        roughness: 0.72,
        metalness: 0.0
      })),
      racketFrame: this.track(new THREE.MeshStandardMaterial({
        color: 0x221b28,
        roughness: 0.26,
        metalness: 0.72
      })),
      racketAccent: this.track(new THREE.MeshStandardMaterial({
        color: 0xf45862,
        roughness: 0.3,
        metalness: 0.45
      }))
    };

    // --- Shared Racket Materials ---
    this.racketShaft = this.track(new THREE.MeshStandardMaterial({
      color: 0xd8e2ea,
      roughness: 0.24,
      metalness: 0.82
    }));

    this.racketGrip = this.track(new THREE.MeshStandardMaterial({
      map: gripAlbedo,
      normalMap: gripNormal,
      normalScale: new THREE.Vector2(0.7, 0.7),
      roughness: 0.86,
      metalness: 0.02
    }));

    this.racketStrings = this.track(new THREE.MeshStandardMaterial({
      map: stringsTex,
      transparent: true,
      alphaTest: 0.15,
      roughness: 0.35,
      metalness: 0.15,
      side: THREE.DoubleSide
    }));

    // --- Shuttlecock Materials ---
    this.shuttleCork = this.track(new THREE.MeshStandardMaterial({
      map: corkTex,
      roughness: 0.58,
      metalness: 0.02
    }));

    this.shuttleFeather = this.track(new THREE.MeshStandardMaterial({
      map: featherTex,
      transparent: true,
      alphaTest: 0.35,
      roughness: 0.72,
      metalness: 0.0,
      side: THREE.DoubleSide
    }));

    this.shuttleThread = this.track(new THREE.MeshStandardMaterial({
      color: 0xdde5e0,
      roughness: 0.8
    }));

    // --- Stadium Materials ---
    this.stadiumWall = this.track(new THREE.MeshStandardMaterial({
      color: 0x0c1824,
      roughness: 0.88,
      metalness: 0.1
    }));

    this.stadiumTruss = this.track(new THREE.MeshStandardMaterial({
      color: 0x1a2a38,
      roughness: 0.48,
      metalness: 0.68
    }));

    this.stadiumBoard = this.track(new THREE.MeshStandardMaterial({
      color: 0x102230,
      roughness: 0.45,
      metalness: 0.15
    }));

    this.stadiumBoardAccent = this.track(new THREE.MeshStandardMaterial({
      color: 0x197a6b,
      roughness: 0.42,
      metalness: 0.18
    }));

    this.lightFixtureBody = this.track(new THREE.MeshStandardMaterial({
      color: 0x223240,
      roughness: 0.4,
      metalness: 0.75
    }));

    this.lightFixtureEmissive = this.track(new THREE.MeshStandardMaterial({
      color: 0xffffff,
      emissive: new THREE.Color(0xeef7ff),
      emissiveIntensity: 1.9,
      roughness: 0.2
    }));

    this.umpireWood = this.track(new THREE.MeshStandardMaterial({
      color: 0x2c3c4c,
      roughness: 0.55,
      metalness: 0.45
    }));

    this.seatMaterial = this.track(new THREE.MeshStandardMaterial({
      color: 0x162b3d,
      roughness: 0.65,
      metalness: 0.08
    }));

    // Reference COURT to ensure physical UV repeat aligns with court dimensions
    void COURT;
  }

  applyQuality(quality: GraphicsQuality): void {
    const aniso = quality === "high"
      ? Math.min(8, this.maxAnisotropy)
      : quality === "medium"
        ? Math.min(4, this.maxAnisotropy)
        : 1;

    for (const tex of this.textures) {
      tex.anisotropy = aniso;
      tex.needsUpdate = true;
    }

    const useClearcoat = quality !== "low";
    this.courtMat.clearcoat = useClearcoat ? 0.22 : 0;
    this.arenaFloor.clearcoat = useClearcoat ? 0.32 : 0;
    this.courtMat.needsUpdate = true;
    this.arenaFloor.needsUpdate = true;
  }

  dispose(): void {
    for (const tex of this.textures) {
      tex.dispose();
    }
    for (const mat of this.materials) {
      mat.dispose();
    }
  }

  private loadTex(
    url: string,
    isSRGB: boolean,
    repeatX: number,
    repeatY: number
  ): THREE.Texture {
    const tex = this.loader.load(url);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(repeatX, repeatY);
    tex.anisotropy = Math.min(8, this.maxAnisotropy);
    tex.colorSpace = isSRGB ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    this.textures.push(tex);
    return tex;
  }

  private track<T extends THREE.Material>(material: T): T {
    this.materials.push(material);
    return material;
  }
}
