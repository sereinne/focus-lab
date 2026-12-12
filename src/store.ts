export type Experiment = { id: string; name: string; start: number; step: number; created: number };
export type Frame = { id: string; experimentId: string; z: number; created: number; blob: Blob; source: 'camera' | 'import'; settings?: Record<string, unknown> };
const opening = new Promise<IDBDatabase>((resolve, reject) => {
  const request = indexedDB.open('focus-lab', 1);
  request.onupgradeneeded = () => {
    request.result.createObjectStore('experiments', { keyPath: 'id' });
    request.result.createObjectStore('frames', { keyPath: 'id' }).createIndex('experimentId', 'experimentId');
  };
  request.onsuccess = () => resolve(request.result);
  request.onerror = () => reject(request.error);
  request.onblocked = () => reject(new Error('请关闭其他实验页面后重试'));
});
// Attach a rejection handler before the first UI read.
void opening.catch(() => {});
export async function listExperiments(): Promise<Experiment[]> {
  const db = await opening;
  return new Promise((resolve, reject) => {
    const r = db.transaction('experiments').objectStore('experiments').getAll();
    r.onsuccess = () => resolve(r.result.sort((a: Experiment, b: Experiment) => b.created - a.created));
    r.onerror = () => reject(r.error);
  });
}
export async function listFrames(experimentId: string): Promise<Frame[]> {
  const db = await opening;
  return new Promise((resolve, reject) => {
    const r = db.transaction('frames').objectStore('frames').index('experimentId').getAll(experimentId);
    r.onsuccess = () => resolve(r.result.sort((a: Frame, b: Frame) => a.created - b.created));
    r.onerror = () => reject(r.error);
  });
}
export async function write(store: 'experiments' | 'frames', value: Experiment | Frame): Promise<void> {
  const db = await opening;
  return new Promise((resolve, reject) => {
    const tx = db.transaction(store, 'readwrite');
    tx.objectStore(store).put(value);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error ?? new Error('保存被中断'));
  });
}
export async function removeFrame(id: string): Promise<void> {
  const db = await opening;
  return new Promise((resolve, reject) => {
    const tx = db.transaction('frames', 'readwrite');
    tx.objectStore('frames').delete(id);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
  });
}
