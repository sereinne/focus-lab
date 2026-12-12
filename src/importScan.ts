import JSZip, { type JSZipObject } from 'jszip';

export type ScanFrame = { name: string; position: number; image: Blob };

function readEntry(entry: JSZipObject, limit: number): Promise<Uint8Array<ArrayBuffer>> {
  return new Promise((resolve, reject) => {
    const stream = (entry as JSZipObject & { internalStream(type: 'uint8array'): JSZip.JSZipStreamHelper<Uint8Array> }).internalStream('uint8array');
    const chunks: Uint8Array[] = [];
    let size = 0;
    stream.on('data', chunk => {
      size += chunk.length;
      if (size > limit) {
        stream.pause();
        reject(new Error('ZIP 解压后超出大小限制。'));
        return;
      }
      chunks.push(chunk);
    });
    stream.on('error', reject);
    stream.on('end', () => {
      const data = new Uint8Array(size);
      let offset = 0;
      for (const chunk of chunks) {
        data.set(chunk, offset);
        offset += chunk.length;
      }
      resolve(data);
    });
    stream.resume();
  });
}

const photoLimit = 40 * 1024 * 1024;
const zipLimit = 250 * 1024 * 1024;
const imageTypes: Record<string, string> = {
  jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png',
  webp: 'image/webp', heic: 'image/heic', heif: 'image/heif',
  gif: 'image/gif', bmp: 'image/bmp', avif: 'image/avif',
};

export async function importScan(file: File): Promise<ScanFrame[]> {
  if (file.size > zipLimit) throw new Error('ZIP 最大支持 250 MB。');
  const zip = await JSZip.loadAsync(await file.arrayBuffer());
  const manifests = Object.values(zip.files).filter(entry =>
    !entry.dir && /(^|\/)positions\.csv$/i.test(entry.name) && !entry.name.startsWith('__MACOSX/'));
  if (manifests.length !== 1) throw new Error('ZIP 内需要有且只有一份 positions.csv。');
  const manifest = manifests[0];
  const folder = manifest.name.slice(0, manifest.name.lastIndexOf('/') + 1);
  const [header, ...lines] = new TextDecoder().decode(await readEntry(manifest, 1024 * 1024))
    .trim().split(/\r?\n/).filter(line => line.trim());
  if (!/^file\s*,\s*z_mm$/i.test(header?.trim() ?? '')) throw new Error('positions.csv 表头应为 file,z_mm。');
  if (!lines.length || lines.length > 500) throw new Error('positions.csv 需要记录 1–500 张照片。');

  const names = new Set<string>();
  const frames: ScanFrame[] = [];
  let remaining = zipLimit;
  for (const [index, line] of lines.entries()) {
    const row = /^\s*(?:"((?:[^"]|"")*)"|([^,"]+))\s*,\s*([^,]+)\s*$/.exec(line);
    const name = (row?.[1]?.replace(/""/g, '"') ?? row?.[2] ?? '').trim();
    const position = Number(row?.[3]);
    if (!name || !row?.[3].trim() || !Number.isFinite(position)) {
      throw new Error(`positions.csv 第 ${index + 2} 行需要文件名和有效的毫米位置。`);
    }
    if (names.has(name)) throw new Error(`positions.csv 重复引用了 ${name}。`);
    names.add(name);
    const entry = zip.file(folder + name);
    if (!entry) throw new Error(`ZIP 内找不到照片 ${name}。`);
    const extension = name.split('.').pop()?.toLowerCase() ?? '';
    const data = await readEntry(entry, Math.min(photoLimit, remaining));
    if (!data.length) throw new Error(`照片 ${name} 是空文件。`);
    remaining -= data.length;
    frames.push({ name, position, image: new Blob([data], { type: imageTypes[extension] ?? '' }) });
  }
  return frames.sort((a, b) => a.position - b.position);
}

