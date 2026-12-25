import { describe, expect, it } from "vitest";
import {
    MAX_SCALE,
    MIN_SCALE,
    screenToWorld,
    worldToScreen,
    zoomAtPoint,

} from './viewport';

describe('Canvas Viewport Transform (World <-> Screen)', () => {
    it('converts cleanly between screen and world coordinates', () => {
        const viewport = { x: 100, y: 50, scale: 2};
        const world = screenToWorld({ x: 300, y: 150}, viewport);

        expect(world).toEqual({ x:100, y: 50});
        expect(worldToScreen(world, viewport)).toEqual({ x: 300, y: 150});
    });

    it('keeps the exact world point pinned under cursor when zooming', () => {
        const initial = { x: 40, y: 20, scale: 1};
        const cursor  = { x: 240, y: 120 };
        const worldBefore = screenToWorld(cursor, initial);

        const zoomed = zoomAtPoint(initial, cursor, 1.5);
        const worldAfter = screenToWorld(cursor, zoomed);

        expect(zoomed.scale).toBe(1.5);
        expect(worldAfter.x).toBeCloseTo(worldBefore.x, 6);
        expect(worldAfter.y).toBeCloseTo(worldBefore.y, 6);
    });

    it('clamps zoom scalae within safe min and max bounds', () => {
        const base = { x: 0, y: 0, scale: 1};
        expect(zoomAtPoint(base, { x: 0, y: 0, }, 0.01).scale).toBe(MIN_SCALE);
        expect(zoomAtPoint(base, { x: 0, y: 0 }, 99).scale).toBe(MAX_SCALE);
    });
});