export declare const COURT: {
    readonly length: 13.4;
    readonly halfLength: 6.7;
    readonly doublesWidth: 6.1;
    readonly singlesWidth: 5.18;
    readonly netHeightAtCenter: 1.524;
    readonly netHeightAtPosts: 1.55;
    readonly netThickness: 0.02;
    readonly serviceLineFromNet: 1.98;
    readonly shortServiceLineFromNet: 1.98;
    readonly doublesLongServiceLineInset: 0.76;
    readonly floorHeight: 0;
};
export type CourtFormat = "singles" | "doubles";
export interface CourtBounds {
    minX: number;
    maxX: number;
    minZ: number;
    maxZ: number;
}
export declare function getCourtBounds(format: CourtFormat): CourtBounds;
//# sourceMappingURL=court.d.ts.map