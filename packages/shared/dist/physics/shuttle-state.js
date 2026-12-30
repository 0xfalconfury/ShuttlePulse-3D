export function createShuttleState(position, velocity, options) {
    return {
        position: { ...position },
        velocity: { ...velocity },
        orientation: { ...velocity },
        angularVelocity: options?.angularVelocity
            ? { ...options.angularVelocity }
            : { x: 0, y: 0, z: 0 },
        tumbleRate: options?.tumbleRate ?? 0,
        elapsedSeconds: 0,
        tick: 0,
        isActive: true
    };
}
//# sourceMappingURL=shuttle-state.js.map