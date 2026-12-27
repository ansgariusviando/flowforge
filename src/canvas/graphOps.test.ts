import { describe, expect, it } from 'vitest';
import { connectEdge, disconnectEdge, removeNodeAndEdges } from './graphOps';

describe('Graph Mutation Ops (Connect / Disconnect / Remove)', () => {
  it('connects two distinct nodes and prevents self-loops or duplicates', () => {
    const start = [{ from: 'a', to: 'b' }];

    expect(connectEdge(start, 'a', 'a')).toEqual(start);
    expect(connectEdge(start, 'a', 'b')).toEqual(start);
    expect(connectEdge(start, 'b', 'c')).toEqual([
      { from: 'a', to: 'b' },
      { from: 'b', to: 'c' },
    ]);
  });

  it('disconnects only the targeted edge', () => {
    const edges = [
      { from: 'a', to: 'b' },
      { from: 'b', to: 'c' },
    ];
    expect(disconnectEdge(edges, 'a', 'b')).toEqual([{ from: 'b', to: 'c' }]);
  });

  it('removes a node along with all connected edges', () => {
    const nodes = [
      { id: 'a', label: 'A', x: 0, y: 0 },
      { id: 'b', label: 'B', x: 100, y: 0 },
    ];
    const edges = [
      { from: 'a', to: 'b' },
      { from: 'b', to: 'c' },
    ];

    const result = removeNodeAndEdges(nodes, edges, 'b');
    expect(result.nodes.map((n) => n.id)).toEqual(['a']);
    expect(result.edges).toEqual([]);
  });
});