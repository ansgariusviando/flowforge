export interface HistoryState<T> {
    past: T[];
    present: T;
    future: T[];
}

export const DEFAULT_MAX_HISTORY = 50;

export function createHistory<T>(initial: T): HistoryState<T> {
    return { past: [], present: initial, future: [] };
}

export function pushHistory<T>(
   history: HistoryState<T>,
   next: T,
   maxDepth = DEFAULT_MAX_HISTORY, 
): HistoryState<T> {
    const nextPast = [...history.past, history.present].slice(-maxDepth);
    return {
        past: nextPast,
        present: next,
        future: [],
    };
}

export function undoHistory <T> (history: HistoryState<T>): HistoryState<T> {
    if (history.past.length === 0) return history;
    const previous = history.past[history.past.length -1];
    return {
        past: history.past.slice(0, -1),
        present: previous,
        future: [history.present, ...history.future],
    };
}

export function redoHistory<T>(history: HistoryState<T>): HistoryState<T> {
    if (history.future.length === 0) return history;
    const [next, ...restFuture] = history.future;
    return {
        past: [...history.past, history.present],
        present: next,
        future: restFuture,
    };
}

export function canUndo<T>(history: HistoryState<T>): boolean {
    return history.past.length > 0;
}

export function canRedo<T>(history: HistoryState<T>): boolean {
    return history.future.length > 0;
}

