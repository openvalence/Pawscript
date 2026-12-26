// stroke-overlays.js -- paw-1292: the shared stroke-window layers, filled once by app/plugins.js after its globs settle (see
// strokeOverlays there for the contract). Its own module with no imports, so LaneView can read it: importing plugins.js from a
// lane deadlocks boot (plugins.js's top-level await waits on lane.js -> LaneStack -> LaneView, which would wait on plugins.js).
export const strokeOverlays = [];
