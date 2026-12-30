export function add(a, b) {
    return { x: a.x + b.x, y: a.y + b.y, z: a.z + b.z };
}
export function scale(vector, amount) {
    return { x: vector.x * amount, y: vector.y * amount, z: vector.z * amount };
}
export function magnitude(vector) {
    return Math.sqrt(vector.x ** 2 + vector.y ** 2 + vector.z ** 2);
}
export function normalize(vector) {
    const length = magnitude(vector);
    if (length === 0)
        return { x: 0, y: 0, z: 0 };
    return scale(vector, 1 / length);
}
export function cloneVector(vector) {
    return { x: vector.x, y: vector.y, z: vector.z };
}
//# sourceMappingURL=vector.js.map