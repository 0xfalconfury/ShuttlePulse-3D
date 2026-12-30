export const COURT = {
  length: 13.4,
  halfLength: 6.7,
  doublesWidth: 6.1,
  singlesWidth: 5.18,
  netHeightAtCenter: 1.524,
  netHeightAtPosts: 1.55,
  netThickness: 0.02,
  serviceLineFromNet: 1.98,
  shortServiceLineFromNet: 1.98,
  doublesLongServiceLineInset: 0.76,
  floorHeight: 0
} as const;

export type CourtFormat = "singles" | "doubles";

export interface CourtBounds {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

export function getCourtBounds(format: CourtFormat): CourtBounds {
  const halfWidth = format === "singles"
    ? COURT.singlesWidth / 2
    : COURT.doublesWidth / 2;

  return {
    minX: -halfWidth,
    maxX: halfWidth,
    minZ: -COURT.halfLength,
    maxZ: COURT.halfLength
  };
}
