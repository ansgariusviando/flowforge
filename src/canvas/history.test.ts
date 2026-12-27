import { describe, expect, it } from 'vitest';
import { 
    canRedo,
    canUndo,
    createHistory,
    pushHistory,
    redoHistory,
    undoHistory,
} from './history';

describe('Undo/Redo History Stack', () => {
    it('tracks past, present, and future across push, undo, and redo', () => {
        let h = createHistory('v1');
        expect(canUndo(h)).toBe(false);
        expect(canRedo(h)).toBe(false);

        h = pushHistory(h, 'v2');
        h = pushHistory(h, 'v3');
        expect(h.present).toBe('v3');
        expect(canUndo(h)).toBe(true);

        h = undoHistory(h);
        expect(h.present).toBe('v2');
        expect(canRedo(h)).toBe(true);

        h = redoHistory(h);
        expect(h.present).toBe('v3');
        expect(canRedo(h)).toBe(false);
    });

    it('clears future timeline when a new edit happends after undo', () => {
        let h = createHistory('v1');
        h = pushHistory(h, 'v2');
        h = pushHistory(h, 'v3');
        h = undoHistory(h);

        h = pushHistory(h, 'v2-branch');
        expect(h.present).toBe('v2-branch');
        expect(h.future).toEqual([]);
        expect(canRedo(h)).toBe(false);
    });

    it('caps past history to maxDept to prevent unbounded memory growth', () => {
        let h = createHistory(0);
        for (let i = 1; i <= 5; i++) {
            h = pushHistory(h, i, 3);
        }
        expect(h.present).toBe(5);
        expect(h.past).toEqual([2, 3, 4]);
    });

});