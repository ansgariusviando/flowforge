import { z } from 'zod';

export const EmailPayLoadSchema = z.object({
    from: z.string().min(1),
    subject: z.string().min(1),
    body: z.string().min(1),
});

export const AiSummaryOutputSchema = z.object({
    summary: z.string().min(5),
    riskScore: z.number().min(0).max(100),
    requiresApproval: z.boolean(), 
});

export type EmailPayLoad = z.infer<typeof EmailPayLoadSchema>;
export type AiSummaryOutput = z.infer<typeof AiSummaryOutputSchema>;

export class SchemaValidationError extends Error {
    readonly issues: string[];

    constructor(nodeId: string, issues: string[]) {
        super(`Schema contract failed at "${nodeId}": ${issues.join(';')}`);
        this.name = 'SchemaValidationError';
        this.issues = issues;
    }
}

export function validateNodeOutput<T>(
    nodeId: string,
    schema: z.ZodType<T>,
    data: unknown,
): T {
    const result = schema.safeParse(data);
    if (!result.success) {
        const issues = result.error.issues.map((issue) => {
            const path = issue.path.length > 0 ? issue.path.join('.') : 'root';
            return `${path}: ${issue.message}`;
        });
        throw new SchemaValidationError(nodeId, issues);
    }
    return result.data;
}