import { grayFrame, track, type Box } from './tracking';
import type { ScanFrame } from './importScan';
export async function measure(frames: ScanFrame[], origins: Box[], referenceIndex: number, signal: AbortSignal, centralRegions = 0) {
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) throw new Error('浏览器无法读取图像。');
  const template = await createImageBitmap(frames[referenceIndex].image);
  const dimensions = `${template.width}×${template.height}`;
  const side = 80;
  let reference;
  try { reference = grayFrame(template, canvas, ctx); }
  finally { template.close(); }
  const scores: (number | null)[][] = [];
  const boxes: (Box | null)[][] = [];
  let previous = origins;
  const indices = [referenceIndex, ...Array.from({ length: frames.length - referenceIndex - 1 }, (_, i) => referenceIndex + i + 1),
    ...Array.from({ length: referenceIndex }, (_, i) => referenceIndex - i - 1)];
  for (const index of indices) {
    signal.throwIfAborted();
    if (index === referenceIndex - 1) previous = origins;
    const frame = frames[index];
    let bitmap: ImageBitmap;
    try { bitmap = await createImageBitmap(frame.image); }
    catch { throw new Error(`无法解码 ${frame.name}，请转换为 JPG 或 PNG。`); }
    try {
      const { width, height } = bitmap;
      const shape = `${width}×${height}`;
      if (dimensions !== shape) throw new Error('请使用同一分辨率和方向拍摄的序列。');
      const image = grayFrame(bitmap, canvas, ctx);

      canvas.width = side;
      canvas.height = side;
      const tracked = origins.map((origin, i) => track(reference, image, origin, previous[i]));
      previous = previous.map((box, i) => tracked[i] ?? box);
      boxes[index] = tracked;
      scores[index] = tracked.map((box, regionIndex) => {
        if (!box) return null;
        const fraction = regionIndex < centralRegions ? .5 : 1;
        const w = box.width * width * fraction, h = box.height * height * fraction;
        ctx.drawImage(bitmap, box.x * width - w / 2, box.y * height - h / 2, w, h, 0, 0, side, side);
        const data = ctx.getImageData(0, 0, side, side).data;
        const gray = (i: number) => 0.299 * data[i * 4] + 0.587 * data[i * 4 + 1] + 0.114 * data[i * 4 + 2];
        let sum = 0, squares = 0;
        for (let row = 1; row < side - 1; row++) {
          for (let col = 1; col < side - 1; col++) {
            const i = row * side + col;
            const lap = gray(i - 1) + gray(i + 1) + gray(i - side) + gray(i + side) - 4 * gray(i);
            sum += lap;
            squares += lap * lap;
          }
        }
        const count = (side - 2) ** 2;
        return Math.max(0, squares / count - (sum / count) ** 2);
      });
      await new Promise(resolve => setTimeout(resolve, 0));
    } finally { bitmap.close(); }
  }
  return { scores, boxes };
}

export function assess(values: (number | null)[], readings: number[]) {
  const reject = (reason: string) => ({ index: -1, position: null, fitted: false, reason, boundary: false, confidence: null, quality: null });
  const samples = values.flatMap((score, index) => score === null ? [] : [{ score, index, z: readings[index] }]);
  if (samples.length < 3) return reject('有效帧不足三张，无法判断峰位。');
  const scores = samples.map(sample => sample.score);
  const max = Math.max(...scores);
  const index = scores.indexOf(max);
  if (max <= 0 || max - Math.min(...scores) < max * .15) return reject('曲线过平，请换成纹理明显的区域或扩大扫程。');
  if (scores.filter(score => score === max).length === 1 && (index === 0 || index === scores.length - 1)) {
    const sample = samples[index];
    return { index: sample.index, position: sample.z, fitted: false, boundary: true, confidence: '低', quality: 30,
      reason: index === 0 ? '有效数据在小读数一侧未包住峰，请核对跟踪或补拍。' : '有效数据在大读数一侧未包住峰，请核对跟踪或补拍。' };
  }

  const candidates = [];
  function flank(start: number, direction: number, top: number) {
    let minimum = top;
    for (let i = start; i >= 0 && i < scores.length && scores[i] <= top; i += direction) {
      minimum = Math.min(minimum, scores[i]);
    }
    return minimum;
  }
  for (let left = 1; left < scores.length - 1; left++) {
    const top = scores[left];
    if (top <= scores[left - 1]) continue;
    let right = left;
    while (scores[right + 1] === top) right++;
    if (right < scores.length - 1 && top > scores[right + 1]) {
      const prominence = (top - Math.max(flank(left - 1, -1, top), flank(right + 1, 1, top))) / max;
      candidates.push({ index: Math.floor((left + right) / 2), prominence,
        rank: .75 * top / max + .25 * prominence, plateau: right > left });
    }
    left = right;
  }
  candidates.sort((a, b) => b.rank - a.rank || b.prominence - a.prominence);
  const [best, runnerUp] = candidates;
  if (!best) return reject('没有找到两侧都下降的峰。');
  const margin = runnerUp ? best.rank - runnerUp.rank : Infinity;
  const boundaryTie = scores[0] >= max || scores.at(-1)! >= max;
  let confidence = boundaryTie || best.plateau || best.prominence < .1 || margin < .04 ? '低'
    : best.prominence >= .25 && margin >= .1 ? '高' : '中';
  const reason = boundaryTie ? '扫描端点也达到最高值，建议补拍。'
    : best.plateau ? '连续多帧并列，取平台中间的采样帧。'
    : margin < .04 ? '有竞争峰，建议回看并核对取样框。'
    : best.prominence < .1 ? '峰两侧下降较小，建议细扫确认。' : '';
  const [left, peak, right] = samples.slice(best.index - 1, best.index + 2);
  const gap = right.index - left.index - 2;
  const leftOffset = left.z - peak.z, rightOffset = right.z - peak.z;
  const slopeLeft = (peak.score - left.score) / -leftOffset;
  const slopeRight = (right.score - peak.score) / rightOffset;
  const curvature = (slopeRight - slopeLeft) / (rightOffset - leftOffset);
  const vertex = -(slopeLeft - curvature * leftOffset) / (2 * curvature);
  const fitted = !best.plateau && curvature < 0 && vertex > leftOffset && vertex < rightOffset;
  if (gap > 1) confidence = '低';
  else if (gap === 1 && confidence === '高') confidence = '中';
  const missing = values.length - samples.length;
  const rawQuality = Math.round(45 * Math.min(1, best.prominence / .4)
    + 35 * Math.min(1, margin / .15) + 20 * samples.length / values.length);
  const [floor, ceiling] = confidence === '高' ? [80, 100] : confidence === '中' ? [50, 79] : [0, 49];
  const quality = Math.max(floor, Math.min(ceiling, rawQuality));
  return { index: peak.index, position: fitted ? peak.z + vertex : peak.z, fitted,
    boundary: false, confidence, quality, reason: reason + (missing ? `跳过 ${missing} 张跟踪失败帧。` : '')
      + (gap > 1 ? '峰附近缺帧较多，峰位仅供暂估。' : '') };
}

