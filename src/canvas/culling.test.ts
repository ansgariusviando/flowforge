import { describe, expect, it } from "vitest";
import {
    filterVisibleGraph,
    getVisibleWorldRect,
    isNodeVisible,
} from './culling';

describe('Viewport Culling (AABB Game-Engine Optimization)', () => {
  it('computes visible world bounds accounting for pan, zoom, and padding', () => {
    const rect = getVisibleWorldRect({ x: 0, y: 0, scale: 2 }, 800, 600, 0);
    expect(rect).toEqual({ minX: 0, minY: 0, maxX: 400, maxY: 300 });
  });

  it('keeps on-screen nodes and culls off-screen nodes', () => {
    const rect = { minX: 0, minY: 0, maxX: 500, maxY: 400 };
    const inside = { id: 'a', label: 'A', x: 100, y: 100 };
    const outside = { id: 'b', label: 'B', x: 1500, y: 1500 };

    expect(isNodeVisible(inside, rect)).toBe(true);
    expect(isNodeVisible(outside, rect)).toBe(false);
  });

  it('retains edges connected to at least one visible node while culling far edges', () => {
    const rect = { minX: 0, minY: 0, maxX: 500, maxY: 400 };
    const nodes = [
      { id: 'in', label: 'In', x: 50, y: 50 },
      { id: 'nearOut', label: 'Near Out', x: 900, y: 50 },
      { id: 'far1', label: 'Far 1', x: 2000, y: 2000 },
      { id: 'far2', label: 'Far 2', x: 2400, y: 2000 },
    ];
    const edges = [
      { from: 'in', to: 'nearOut' },
      { from: 'far1', to: 'far2' },
    ];

    const result = filterVisibleGraph(nodes, edges, rect);
    expect(result.visibleNodes.map((n) => n.id)).toEqual(['in']);
    expect(result.visibleEdges).toEqual([{ from: 'in', to: 'nearOut' }]);
  });
});