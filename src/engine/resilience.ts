export interface RetryPolicy {
    maxRetries: number;
    baseDelayMs: number;
    timeoutMs: number;
    jitterMs?: number;
}

export interface RetryAttemptInfo {
    attempt: number;
    maxRetries: number;
    delayMs: number;
    error: string;
}

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

export function withTimeout<T>(
    task: () => Promise<T>,
    timeoutMs: number,
): Promise<T> {
    return new Promise<T>((resolve, reject) => {
        const timerId = setTimeout(() => {
            reject(new Error(`Timed out after ${timeoutMs}ms`));
        }, timeoutMs);

        Promise.resolve()
        .then(task)
        .then(
            (result) => {
                clearTimeout(timerId);
                resolve(result);
            },
            (err: unknown) => {
                clearTimeout(timerId);
                reject(err);
            },
        );
    }); 
}


export async function executeWithRetry<T> (
    task: () => Promise<T>,
    policy: RetryPolicy,
    onRetry?: (info: RetryAttemptInfo) => void,
): Promise<T> {
    let lastError: unknown;

    for(let attempt = 0; attempt <= policy.maxRetries; attempt++) {
        try{
            return await withTimeout(task, policy.timeoutMs);
        } catch (err) {
            lastError = err;
            const isLastAttempt = attempt === policy.maxRetries;
            if (isLastAttempt) break;

            const jitter = policy.jitterMs ? Math.floor(Math.random() * policy.jitterMs) : 0;
            const delayMs = policy.baseDelayMs * 2 ** attempt + jitter;
            const message = err instanceof Error ? err.message : 'Unknown execution error';

            onRetry?.({
                attempt: attempt + 1,
                maxRetries: policy.maxRetries,
                delayMs,
                error: message,
            });
            
            await sleep(delayMs);
        }
    }
    
    throw lastError;
}
