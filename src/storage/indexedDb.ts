import { WorkflowDocumentSchema } from '../engine/workflowStore';
import type { WorkflowDocument } from '../engine/workflowStore';

const DB_NAME = 'flowforge-studio';
const DB_VERSION = 1;
const STORE_NAME = 'drafts';
const ACTIVE_DRAFT_KEY = 'active-workflow';

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME);
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('Failed to open IndexedDB'));
  });
}

export async function saveWorkflowDraft(doc: WorkflowDocument): Promise<void> {
  if (typeof indexedDB === 'undefined') return;
  const db = await openDb();
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).put(doc, ACTIVE_DRAFT_KEY);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error('Failed to save workflow draft'));
    });
  } finally {
    db.close();
  }
}

export async function loadWorkflowDraft(): Promise<WorkflowDocument | null> {
  if (typeof indexedDB === 'undefined') return null;
  const db = await openDb();
  try {
    const raw = await new Promise<unknown>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).get(ACTIVE_DRAFT_KEY);
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error ?? new Error('Failed to load workflow draft'));
    });
    if (!raw) return null;
    const parsed = WorkflowDocumentSchema.safeParse(raw);
    return parsed.success ? parsed.data : null;
  } finally {
    db.close();
  }
}