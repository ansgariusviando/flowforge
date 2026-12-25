
export interface Viewport {
    x: number;
    y: number;
    scale: number;
}

export interface Point {
    x: number;
    y: number;
}

export const MIN_SCALE = 0.35;
export const MAX_SCALE = 2.5;

export function clampScale(scale: number): number {
    return Math.min(MAX_SCALE, Math.max(MIN_SCALE, scale));
}

export function screenToWorld(screen: Point, viewport: Viewport): Point {
    return {
        x: (screen.x - viewport.x) / viewport.scale,
        y: (screen.y - viewport.y) / viewport.scale,
    };
}

export function worldToScreen(world: Point, viewport: Viewport): Point {
    return {
        x: world.x * viewport.scale + viewport.x,
        y: world.y * viewport.scale + viewport.y,
    };
}

export function zoomAtPoint (
    viewport: Viewport,
    cursorScreen: Point,
    zoomFactor: number,
): Viewport {
    const nextScale = clampScale(viewport.scale * zoomFactor);
    const worldUnderCursor = screenToWorld(cursorScreen, viewport);

    return {
        scale: nextScale,
        x: cursorScreen.x - worldUnderCursor.x * nextScale,
        y: cursorScreen.y - worldUnderCursor.y * nextScale,
    };

}