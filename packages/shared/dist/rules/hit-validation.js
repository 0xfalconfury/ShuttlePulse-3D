function distanceBetween(a, b) {
    return Math.sqrt((a.x - b.x) ** 2 + (a.y - b.y) ** 2 + (a.z - b.z) ** 2);
}
export function validateHit(request, context) {
    if (request.side !== context.expectedSide) {
        return { accepted: false, reason: "wrong-side" };
    }
    if (Math.abs(context.serverTick - request.clientTick)
        > context.maximumTickDifference) {
        return { accepted: false, reason: "stale-tick" };
    }
    if (distanceBetween(request.racketPosition, context.playerPosition)
        > context.maximumRacketReach) {
        return { accepted: false, reason: "racket-too-far" };
    }
    if (distanceBetween(request.racketPosition, request.shuttlePosition)
        > context.maximumHitDistance) {
        return { accepted: false, reason: "shuttle-out-of-reach" };
    }
    return { accepted: true };
}
//# sourceMappingURL=hit-validation.js.map