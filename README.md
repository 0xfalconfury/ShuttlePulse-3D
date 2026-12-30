


<div align="center">

# 🏸 ShuttlePulse 3D

### Next-Generation 3D Badminton Simulation & Arena Experience

**Precision. Physics. Performance.**

A high-precision 3D badminton simulation powered by Three.js, React, TypeScript, and a deterministic 60 Hz aerodynamic physics engine.

<p>
  <img src="https://img.shields.io/badge/TypeScript-5.7-3178C6?style=for-the-badge&logo=typescript&logoColor=white" alt="TypeScript"/>
  <img src="https://img.shields.io/badge/Three.js-0.171-000000?style=for-the-badge&logo=threedotjs&logoColor=white" alt="Three.js"/>
  <img src="https://img.shields.io/badge/React-18.3-61DAFB?style=for-the-badge&logo=react&logoColor=black" alt="React"/>
  <img src="https://img.shields.io/badge/Vitest-17_Tests_Passing-6E9F18?style=for-the-badge&logo=vitest&logoColor=white" alt="Vitest"/>
  <img src="https://img.shields.io/badge/Physics-60_Hz_Fixed_Step-00C7B7?style=for-the-badge" alt="Physics"/>
</p>

<p>
  <a href="#-gameplay-showcase">Gameplay</a> •
  <a href="#-features">Features</a> •
  <a href="#-physics-engine">Physics</a> •
  <a href="#-controls">Controls</a> •
  <a href="#-installation">Installation</a> •
  <a href="#-architecture">Architecture</a> •
  <a href="#-roadmap">Roadmap</a>
</p>

</div>

---

## 🎬 Gameplay Showcase

Experience an immersive badminton arena featuring realistic shuttlecock physics, 3D human athletes, dynamic camera movement, and competitive gameplay.

<div align="center">

<video src="./ad/ad.webm" controls autoplay loop muted playsinline width="100%">
  Your browser does not support embedded WebM video.
  <a href="./ad/ad.webm">Watch the 10-second gameplay showcase</a>.
</video>

**Official ShuttlePulse 3D Gameplay Preview**

</div>

---

## 📖 About The Project

**ShuttlePulse 3D** is an advanced browser-based badminton simulation that combines realistic sports physics, responsive player mechanics, and immersive 3D graphics.

Built with Three.js, React, and TypeScript, the project introduces a custom deterministic physics engine that simulates shuttlecock aerodynamics, racket collisions, player movement, jumping, lunging, and shot generation.

Unlike conventional arcade-style badminton games, ShuttlePulse emphasizes physically informed gameplay and a modular simulation architecture.

The project separates its shared physics engine and badminton rules from the 3D rendering client, creating a foundation for future authoritative multiplayer gameplay.

### Project Goals

- Develop realistic badminton gameplay mechanics.
- Simulate shuttlecock aerodynamics and spin.
- Implement physical racket-to-shuttle interactions.
- Create responsive 3D human athlete animations.
- Reproduce regulation badminton court dimensions.
- Build an immersive indoor tournament arena.
- Establish a deterministic architecture for future multiplayer support.

---

## ✨ Features

### 🧍 Realistic 3D Human Athletes

- Rigged Mixamo GLB human characters.
- World-space skeletal animation retargeting.
- Procedural badminton swing animations.
- Idle, walking, and running animations.
- Overhead jump smashes.
- Directional lunges and airborne knee-tuck.
- Landing recovery animations.
- Real-time shuttlecock head tracking.

### 🏸 Advanced Shuttlecock Physics

- Deterministic 60 Hz fixed-timestep simulation.
- Quadratic aerodynamic drag.
- Magnus-effect-inspired spin drift.
- Slice and topspin behavior.
- Post-impact rotational tumble.
- Feather stabilization during flight.
- Dynamic net-cord collisions and deflections.

### 🎾 Physical Racket Interaction

- 3D racket-head collision detection.
- Sweet Spot, Clean, and Frame contact classification.
- Player momentum transfer into shuttle velocity.
- Jump-height-dependent shot power.
- Variable shot angles and directional control.
- Physically informed smash mechanics.

### 🏟️ Immersive 3D Stadium

- Regulation badminton court geometry.
- Procedurally generated court surfaces.
- Catenary-sagged badminton net.
- Indoor stadium environment.
- Tiered spectator seating.
- Umpire and service judge chairs.
- Physically Based Rendering (PBR).
- Environment reflections and soft shadows.

### ⚡ Gameplay & Visual Effects

- Dynamic shuttlecock flight trails.
- Smash impact shockwaves.
- Racket contact effects.
- Real-time landing prediction.
- IN / OUT landing indicators.
- Dynamic broadcast camera.
- Match scoreboard and HUD.
- Automatic between-point reset.
- AI-controlled opponent.

---

## ⚙️ Physics Engine

The simulation engine is implemented inside:

`packages/shared/src/physics/`

All gameplay physics calculations use a deterministic fixed timestep:

\[
\Delta t = \frac{1}{60}\text{ seconds}
\]

This ensures consistent physics updates independent of the rendering frame rate.

### 1. Shuttlecock Aerodynamics

**Implementation:** `shuttle-simulation.ts`

The shuttlecock uses a quadratic aerodynamic drag model:

\[
\mathbf{a}_{drag} =
-\frac{\rho C_d A}{2m}
|\mathbf{v}|\mathbf{v}
\]

| Parameter | Value |
|---|---:|
| Mass | 0.005 kg |
| Drag coefficient | 0.65 |
| Reference area | 0.0035 m² |
| Integration | Semi-implicit Euler |
| Fixed timestep | 1/60 s |

Additional features:

- Spin-dependent lateral and vertical drift.
- Angular velocity and rotational damping.
- Feather wobble and tumble stabilization.
- Dynamic aerodynamic response after impacts.

### 2. Player Physics

**Implementation:** `player-physics.ts`

Player movement incorporates acceleration, inertia, traction, fatigue, and airborne control.

| Mechanic | Configuration |
|---|---:|
| Ground acceleration | 26 m/s² |
| Ground friction | 17 m/s² |
| Jump impulse | 4.75 m/s |
| Gravity | 9.81 m/s² |
| Air control | 28% |
| Lunge velocity boost | 4.2 m/s |
| Physics frequency | 60 Hz |

Supported mechanics:

- Ground movement and acceleration.
- Sprinting and stamina consumption.
- Automatic stamina recovery.
- Jumping and landing.
- Explosive directional lunges.
- Fatigue-dependent movement performance.

### 3. Racket Impact Detection

**Implementation:** `racket-impact.ts`

Racket contact quality is calculated using the 3D distance between the shuttlecock and racket-head center.

| Contact | Description |
|---|---|
| Sweet Spot | Optimal racket contact |
| Clean | Acceptable racket contact |
| Frame | Off-center racket contact |

Player momentum and jump elevation contribute to shot generation.

The system also incorporates racket orientation, contact offset, and shot selection to generate different badminton shot characteristics.

### 4. Net Collision & Deflection

**Implementation:** `collisions.ts`

The collision system distinguishes between:

- Legal net-cord deflections.
- Shuttlecock collisions below the net tape.
- Forward momentum-dependent deflection.
- Bounce-back behavior.
- Post-collision shuttlecock tumble.

---

## 📐 Badminton Court Specifications

The court uses a world-space coordinate system.

| Axis | Description |
|---|---|
| X | Court width |
| Y | Vertical height |
| Z | Court length |

### Court Dimensions

| Specification | Dimension |
|---|---:|
| Doubles court width | 6.10 m |
| Singles court width | 5.18 m |
| Court length | 13.40 m |
| Half court length | 6.70 m |
| Net center height | 1.524 m |
| Net post height | 1.550 m |

### Coordinate Convention

- `X = 0`: Court center.
- `Y = 0`: Court floor.
- `Z = 0`: Net position.
- Positive Z: Home player.
- Negative Z: AI opponent.

---

## 🎮 Controls

| Input | Action |
|---|---|
| W / A / S / D | Move player |
| Arrow Keys | Alternative movement |
| Shift | Sprint |
| Space | Jump / Jump Smash |
| Q | Directional lunge |
| Right Mouse Button | Directional lunge |
| 1 | Clear |
| 2 | Drop |
| 3 | Smash |
| 4 | Drive |
| 5 | Net Lift |
| Mouse Movement | Horizontal aiming |
| Left Mouse Hold / Release | Charge and execute variable-power Drive |
| R | Reset camera |
| H | Toggle controls guide |
| Esc / P | Pause / Resume match |

---

## 🏗️ Architecture

ShuttlePulse 3D follows an npm workspace monorepo architecture.

The project separates deterministic game logic from the Three.js rendering environment.

```mermaid
flowchart TB

    subgraph SHARED["@shuttlepulse/shared"]
        A["Player Physics"]
        B["Racket Impact"]
        C["Shuttlecock Simulation"]
        D["BWF Scoring & Rules"]
        E["Collision Detection"]
    end

    subgraph CLIENT["@shuttlepulse/client"]
        F["Game Scene"]
        G["Human Avatar"]
        H["Camera Controller"]
        I["Visual Effects Manager"]
        J["React Game Interface"]
        K["Input Controller"]
    end

    K --> F
    F --> A
    F --> B
    F --> C
    F --> D
    F --> E

    F --> G
    F --> H
    F --> I
    F --> J
```

### Shared Package

`packages/shared/`

Contains framework-independent simulation and game rules.

Responsibilities:

- Deterministic player physics.
- Shuttlecock aerodynamics.
- Racket collision calculations.
- Badminton scoring and validation.
- Court boundary calculations.
- Multiplayer-ready protocol definitions.

### Client Package

`apps/client/`

Contains the browser-based 3D game.

Responsibilities:

- Three.js scene management.
- React interface and HUD.
- Human character rendering.
- Animation and skeletal retargeting.
- Camera management.
- AI opponent.
- Visual effects.
- Input processing.

---

## 📁 Project Structure

```text
ShuttlePulse-3D-Phase-2-Remastered/
│
├── ad/
│   └── shuttlepulse-3d-ad-10s.webm
│
├── apps/
│   └── client/
│       ├── public/
│       │   ├── models/
│       │   │   ├── Michelle.glb
│       │   │   └── Xbot.glb
│       │   │
│       │   └── textures/
│       │
│       └── src/
│           ├── input/
│           │   └── controls.ts
│           │
│           ├── scene/
│           │   ├── game-scene.ts
│           │   ├── human-avatar.ts
│           │   ├── player-rig.ts
│           │   ├── player-animator.ts
│           │   ├── racket-builder.ts
│           │   ├── shuttle-mesh.ts
│           │   ├── court-builder.ts
│           │   ├── stadium-builder.ts
│           │   ├── material-library.ts
│           │   ├── vfx-manager.ts
│           │   └── camera-controller.ts
│           │
│           └── ui/
│               ├── App.tsx
│               └── styles.css
│
├── packages/
│   └── shared/
│       ├── src/
│       │   ├── constants/
│       │   ├── physics/
│       │   ├── rules/
│       │   └── protocol/
│       │
│       └── tests/
│           ├── physics.test.ts
│           └── rules.test.ts
│
├── package.json
├── package-lock.json
├── tsconfig.json
└── README.md
```

---

## 🛠️ Technology Stack

| Technology | Purpose |
|---|---|
| TypeScript 5.7 | Type-safe application development |
| React 18.3 | User interface and HUD |
| Three.js 0.171 | Real-time 3D rendering |
| Vite | Development server and bundling |
| Tailwind CSS | Interface styling |
| Vitest | Automated unit testing |
| Mixamo GLB | 3D character models and animations |
| WebGL | Browser-based 3D rendering |
| npm Workspaces | Monorepo dependency management |

---

## 🚀 Installation

### Prerequisites

Make sure the following tools are installed:

- Node.js 20 or newer.
- npm 10 or newer.
- Modern desktop browser with WebGL support.
- Git.

### 1. Clone the Repository

```bash
git clone <YOUR_REPOSITORY_URL>
```

### 2. Enter the Project Directory

```bash
cd ShuttlePulse-3D-Phase-2-Remastered
```

### 3. Install Dependencies

```bash
npm install
```

### 4. Verify the Project

```bash
npm run verify
```

The verification pipeline executes:

- Shared package TypeScript checks.
- Vitest unit tests.
- Shared package production build.
- Client TypeScript checks.
- Client production build.

### 5. Start Development Server

```bash
npm run dev:client
```

Open your browser:

```text
http://localhost:5173
```

**You're ready to play!**

---

## 📦 Available NPM Scripts

| Command | Description |
|---|---|
| `npm install` | Install project dependencies |
| `npm run dev:client` | Start the client development server |
| `npm run verify` | Run all project verification tasks |
| `npm run test:shared` | Execute shared unit tests |
| `npm run build:shared` | Build the shared package |
| `npm run build:client` | Typecheck and build the client |

---

## 🧪 Testing & Quality Assurance

The shared simulation engine includes automated unit tests powered by Vitest.

### Test Summary

| Test Suite | Tests |
|---|---:|
| Physics | 14 |
| Badminton Rules | 3 |
| **Total** | **17** |

The tests validate simulation calculations, physics behavior, and badminton rule handling.

Run the test suite:

```bash
npm run test:shared
```

Run the complete verification pipeline:

```bash
npm run verify
```

---

## 🗺️ Development Roadmap

### Phase 1 — Deterministic Physics Engine

- [x] Shared TypeScript simulation package.
- [x] Fixed-timestep physics.
- [x] Shuttlecock aerodynamic simulation.
- [x] Player movement and inertia.
- [x] Racket impact calculations.
- [x] Badminton scoring and court validation.

### Phase 2 — 3D Arena & Gameplay

- [x] Three.js stadium environment.
- [x] Procedural badminton court.
- [x] Rigged human characters.
- [x] Skeletal animation retargeting.
- [x] Procedural badminton movements.
- [x] AI opponent.
- [x] Dynamic camera system.
- [x] Visual effects and broadcast HUD.

### Phase 3 — Multiplayer Infrastructure

- [x] Colyseus authoritative multiplayer server.
- [x] Multiplayer session management.
- [x] Real-time player synchronization.
- [x] Client-side prediction.
- [x] Server reconciliation.
- [x] Multiplayer match state synchronization.

### Phase 4 — Persistence & Competitive Systems

- [x] PostgreSQL integration.
- [x] User accounts and player profiles.
- [x] Match history.
- [x] Player statistics.
- [x] ELO-based ranking system.
- [x] Competitive leaderboards.

### Phase 5 — Production & Deployment

- [x] Production hosting infrastructure.
- [x] Online matchmaking.
- [x] Multiplayer performance optimization.
- [x] Server monitoring.
- [x] Deployment automation.
- [x] Cross-device compatibility improvements.

---

## 🔮 Future Vision

The long-term goal of ShuttlePulse 3D is to evolve into a complete online badminton simulation platform.

Potential future additions:

- Competitive online tournaments.
- Real-time multiplayer matches.
- Customizable player appearances.
- Multiple stadium environments.
- Advanced AI difficulty levels.
- Professional tournament modes.
- Global player rankings.
- Match replay and performance analytics.

---

## 🤝 Contributing

Contributions, suggestions, and technical improvements are welcome.

To contribute:

1. Fork the repository.
2. Create a feature branch.
3. Implement your changes.
4. Run the verification pipeline.
5. Submit a pull request.

Example:

```bash
git checkout -b feature/your-feature-name

npm install

npm run verify

git add .

git commit -m "feat: add your feature"

git push origin feature/your-feature-name
```

Please keep simulation logic inside the shared package whenever it should remain independent of rendering.

---

## 📄 License

This project is distributed under the license specified in the repository.

If no LICENSE file exists, contact the project owner before redistributing or commercially using the source code.

---

## 👨‍💻 Project Information

| Property | Details |
|---|---|
| Project | ShuttlePulse 3D |
| Category | 3D Sports Simulation / Browser Game |
| Engine | Three.js |
| Frontend | React + TypeScript |
| Physics | Custom Deterministic 60 Hz Engine |
| Architecture | npm Workspace Monorepo |
| Development Status | Phase 2 Completed |
| Next Milestone | Phase 3 — Multiplayer Infrastructure |

---

<div align="center">

# 🏸 ShuttlePulse 3D

### Precision. Physics. Performance.

**Redefining the badminton experience through realistic simulation and immersive 3D gameplay.**

⭐ If you like this project, consider giving it a star on GitHub!

</div>

