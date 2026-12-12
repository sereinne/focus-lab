import type { Box } from './tracking';

export const columns = 8;
export const rows = 6;
export function grid(box: Box) {
  return Array.from({ length: columns * rows }, (_, i) => ({
    x: box.x + ((i % columns + .5) / columns - .5) * box.width,
    y: box.y + ((Math.floor(i / columns) + .5) / rows - .5) * box.height,
    width: box.width / columns, height: box.height / rows,
  }));
}

export function Contours({ values, interval }: { values: (number | null)[]; interval: number }) {
  const valid = values.filter((z): z is number => z !== null);
  if (!valid.length) return null;
  const min = Math.min(...valid), max = Math.max(...valid);
  const first = Math.ceil(min / interval);
  const levels = Array.from({ length: Math.min(60, Math.max(0, Math.floor(max / interval) - first + 1)) }, (_, i) => (first + i) * interval);
  const xy = (i: number) => [i % columns + .5, Math.floor(i / columns) + .5];
  const segments = levels.flatMap(level => values.flatMap((_, i) => {
    if (i % columns === columns - 1 || i >= columns * (rows - 1)) return [];
    const corners = [i, i + 1, i + columns, i + columns + 1];
    if (corners.some(k => values[k] === null)) return [];
    return [[corners[0], corners[1], corners[2]], [corners[1], corners[3], corners[2]]].flatMap(triangle => {
      const crossings = triangle.flatMap((a, j) => {
        const b = triangle[(j + 1) % 3];
        const za = values[a]!, zb = values[b]!;
        if ((za < level) === (zb < level)) return [];
        const t = (level - za) / (zb - za);
        return [xy(a).map((v, k) => v + t * (xy(b)[k] - v))];
      });
      return crossings.length === 2 ? [{ crossings, level }] : [];
    });
  }));
  return <svg className="contours" viewBox={'0 0 '+columns+' '+rows} preserveAspectRatio="none" aria-label="粗略等高线">
    {values.map((z, i) => z === null ? null : <rect key={i} x={i % columns} y={Math.floor(i / columns)} width="1" height="1"
      fill={'hsl('+(205 - 175 * (z-min)/(max-min || 1))+' 80% 50% / .48)'}><title>{z.toFixed(2)} mm</title></rect>)}
    {segments.map(({crossings: [a,b],level}, i) => <line key={i} x1={a[0]} y1={a[1]} x2={b[0]} y2={b[1]}
      stroke="#fff" strokeWidth="2" vectorEffect="non-scaling-stroke"><title>{level.toFixed(2)} mm</title></line>)}
    {levels.map(level => {
      const segment = segments.find(item => item.level === level);
      return segment && <text key={level} x={segment.crossings[0][0]} y={segment.crossings[0][1]} fontSize=".22" fill="#fff" stroke="#182b3d" strokeWidth=".04" paintOrder="stroke">{Number(level.toFixed(3))}</text>;
    })}
  </svg>;
}
