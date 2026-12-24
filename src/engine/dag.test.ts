import { describe, expect, it } from 'vitest';
import { getExecutionOrder, getExecutionWaves } from './dag';

describe('getExecutionOrder (DAG Engine)', () => {
    it('runs connected nodes in the right order', () => {
        const nodes = [
            { id: 'trigger', label: 'Email In' },
            { id: 'ai', label: 'AI Summary'},
            { id: 'slack', label: 'Send Slack'},
        ];
        const edges = [
            { from: 'trigger', to: 'ai' },
            { from: 'ai', to: 'slack'},
        ];

        expect(getExecutionOrder(nodes, edges)).toEqual(['trigger', 'ai', 'slack']);
    });

    it('block infinite loops when nodes point back to each other', () => {
        const nodes = [
            { id: 'a', label: 'Step A'},
            { id: 'b', label: 'Step B'},
        ];
        const edges = [
            { from: 'a', to: 'b'},
            { from: 'b', to: 'a'},
        ];

        expect(() => getExecutionOrder(nodes, edges)).toThrow(/Cycle detected/); 
    });
    it('groups parallel branches into the same execution wave', () => {
        const nodes = [
            { id: 'email', label: 'Email In'},
            { id: 'ai', label: 'AI Sumarry'},
            { id: 'spam', label: 'Spam Check'},
            { id: 'save', label: 'Save Report'},
        ];
        const edges = [
            { from: 'email', to: 'ai'},
            { from: 'email', to: 'spam'},
            { from: 'ai', to: 'save'},
            { from: 'spam', to: 'save'},
        ];

        expect(getExecutionWaves(nodes, edges)).toEqual([
            ['email'],
            ['ai', 'spam'],
            ['save'],
        ]);
                
    });
});