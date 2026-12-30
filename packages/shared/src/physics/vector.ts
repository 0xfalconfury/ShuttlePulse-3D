export interface Vector3 {
  x: number;
  y: number;
  z: number;
}

export function add(a: Vector3, b: Vector3): Vector3 {
  return { x: a.x + b.x, y: a.y + b.y, z: a.z + b.z };
}

export function scale(vector: Vector3, amount: number): Vector3 {
  return { x: vector.x * amount, y: vector.y * amount, z: vector.z * amount };
}

export function magnitude(vector: Vector3): number {
  return Math.sqrt(vector.x ** 2 + vector.y ** 2 + vector.z ** 2);
}

export function normalize(vector: Vector3): Vector3 {
  const length = magnitude(vector);
  if (length === 0) return { x: 0, y: 0, z: 0 };
  return scale(vector, 1 / length);
}

export function cloneVector(vector: Vector3): Vector3 {
  return { x: vector.x, y: vector.y, z: vector.z };
}
