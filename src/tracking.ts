export type Point = { x: number; y: number };

export type Box = Point & { width: number; height: number };
export type Gray = { width: number; height: number; data: Float32Array; color: Uint8ClampedArray };
const offsets = Array.from({ length: 225 }, (_, i) => ({
  x: (i % 15 - 7) / 15, y: (Math.floor(i / 15) - 7) / 15,
}));

export function grayFrame(bitmap: ImageBitmap, canvas: HTMLCanvasElement, ctx: CanvasRenderingContext2D): Gray {
  const ratio = Math.min(1, 480 / Math.max(bitmap.width, bitmap.height));
  const width = canvas.width = Math.max(1, Math.round(bitmap.width * ratio));
  const height = canvas.height = Math.max(1, Math.round(bitmap.height * ratio));
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(bitmap, 0, 0, width, height);
  const rgba = ctx.getImageData(0, 0, width, height).data;
  const data = Float32Array.from({ length: width * height }, (_, i) =>
    .299 * rgba[4 * i] + .587 * rgba[4 * i + 1] + .114 * rgba[4 * i + 2]);
  // Match the broad ink pattern across focus settings. Focus scores use the original bitmap.
  const horizontal = new Float32Array(data.length);
  const smooth = new Float32Array(data.length);
  const weights = [1, 4, 6, 4, 1];
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      for (let k = -2; k <= 2; k++) {
        horizontal[y * width + x] += weights[k + 2] * data[y * width + Math.max(0, Math.min(width - 1, x + k))] / 16;
      }
    }
  }
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      for (let k = -2; k <= 2; k++) {
        smooth[y * width + x] += weights[k + 2] * horizontal[Math.max(0, Math.min(height - 1, y + k)) * width + x] / 16;
      }
    }
  }
  return { width, height, data: smooth, color: rgba };
}

function sampleIndices(image: Gray, box: Box) {
  return offsets.map(offset =>
    Math.round((box.y + offset.y * box.height) * (image.height - 1)) * image.width
    + Math.round((box.x + offset.x * box.width) * (image.width - 1))
  );
}

export function track(reference: Gray, image: Gray, box: Box, previous: Box): Box | null {
  const referenceIndices = sampleIndices(reference, box);
  const template = referenceIndices.map(i => reference.data[i]);
  const color = (frame: Gray, i: number) => [frame.color[i*4] - frame.color[i*4+1], frame.color[i*4+2] - frame.color[i*4+1]];
  const chroma = referenceIndices.map(i => color(reference,i));
  const edges = template.map((v,i) => i % 15 ? v - template[i-1] : 0);
  const edgeEnergy = edges.reduce((sum,v) => sum + v*v,0);
  const mean = template.reduce((sum, value) => sum + value, 0) / template.length;
  const centered = template.map(value => value - mean);
  const energy = centered.reduce((sum, value) => sum + value * value, 0);
  if (energy / template.length < 16) return null;

  let best = previous;
  let bestScore = -Infinity;
  function search(center: Box, radius: number, stride: number, scales: number[]) {
    for (const scale of scales) {
      for (let dy = -radius; dy <= radius; dy += stride) {
        for (let dx = -radius; dx <= radius; dx += stride) {
          const candidate = { x: center.x + dx / image.width, y: center.y + dy / image.height,
            width: center.width * scale, height: center.height * scale };
          const { x, y, width, height } = candidate;
          if (x - width / 2 < 0 || x + width / 2 > 1 || y - height / 2 < 0 || y + height / 2 > 1) continue;
          const indices = sampleIndices(image, candidate);
          const values = indices.map(i=>image.data[i]);
          let sum = 0, squares = 0, dot = 0;
          for (let i = 0; i < values.length; i++) {
            sum += values[i];
            squares += values[i] ** 2;
            dot += values[i] * centered[i];
          }
          const variance = squares - sum ** 2 / values.length;
          const correlation = variance > 0 ? dot / Math.sqrt(variance * energy) : -Infinity;
          if (correlation < .6 || correlation + .06 < bestScore) continue;
          let edgeDot = 0, edgeSquares = 0, colorError = 0;
          for (let i = 0; i < values.length; i++) {
            const edge = i % 15 ? values[i] - values[i-1] : 0;
            edgeDot += edge * edges[i];
            edgeSquares += edge * edge;
            if (i % 4 === 0) {
              const [rg,bg] = color(image,indices[i]);
              colorError += Math.abs(rg-chroma[i][0]) + Math.abs(bg-chroma[i][1]);
            }
          }
          const edgeSimilarity = edgeEnergy && edgeSquares ? edgeDot / Math.sqrt(edgeEnergy*edgeSquares) : 0;
          const score = .94 * correlation + .06 * edgeSimilarity - Math.min(.12,colorError / 18000);
          if (score > bestScore) { best = candidate; bestScore = score; }
        }
      }
    }
  }
  search(previous, 16, 2, [.88, .94, 1, 1.06, 1.12]);
  search(best, 3, 1, [.96, 1, 1.04]);
  return bestScore >= .65 ? best : null;
}

