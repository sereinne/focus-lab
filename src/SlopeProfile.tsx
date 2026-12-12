const labels = ['A','B','C','D','E'];
const fmt = (value: number) => Number(value.toFixed(2));

export function slopeProfile(positions: (number | null)[], direction: number, reference: string, provisional: boolean[]) {
  const difference = Number(reference);
  if (positions.length < 5) return { message: '请沿坡向按 A–E 顺序框选五个等距实物标记。' };
  if (!reference.trim() || !Number.isFinite(difference)) return { message: '请输入独立测得的 E 相对 A 的轴向高差。' };
  if (!direction) return { message: '请选择滑台方向，以确定轴向高度的正负。' };
  const origin = positions[0];
  if (origin == null) return { message: 'A 点缺少峰位，暂时无法计算相对 A 的剖面。' };
  const points = labels.map((label,i) => {
    const z = positions[i];
    const measured = z == null ? null : direction * (z-origin);
    const expected = difference * i / 4;
    return {label, measured, expected, error: measured == null ? null : measured-expected,
      provisional: provisional[0] || provisional[i]};
  });
  const errors = points.slice(1).flatMap(p => p.error == null ? [] : [Math.abs(p.error)]);
  const mae = errors.length ? fmt(errors.reduce((a,b)=>a+b,0)/errors.length) : null;
  const message = '斜面剖面（以 A 为零，朝向镜头为正）。尺测 E−A 为 '+difference+' mm。'
    + points.map(p => p.label+' '+(p.measured == null ? '缺测' : fmt(p.measured)+' mm'+(p.provisional?'（暂估）':''))).join('，')+'。'
    + (mae == null ? '' : 'B–E 中有读数的 '+errors.length+'/4 点平均绝对偏差为 '+mae+' mm。');
  return {message, points};
}

export function SlopeProfile({ profile }: {profile: ReturnType<typeof slopeProfile>}) {
  const points = profile.points;
  if (!points) return <p className="small muted">{profile.message}</p>;
  const heights = points.flatMap(p=>[p.expected,p.measured ?? p.expected]);
  const low = Math.min(...heights), high = Math.max(...heights);
  const y = (z: number) => 130-100*(z-low)/(high-low || 1);
  const x = (i: number) => 48+90*i;
  return <section>
    <h3>斜面五点剖面</h3>
    <p className="small">虚线为尺测端点推算的理论高度，圆点为实测高度，橙色圆点为暂估。</p>
    <svg className="chart" viewBox="0 0 450 165" role="img" aria-label="斜面理论高度与五点实测高度对照">
      <text x="8" y="18">相对 A 的高度 / mm</text>
      <text x="4" y="38">{fmt(high)}</text><text x="4" y="135">{fmt(low)}</text>
      <line x1={x(0)} x2={x(4)} y1={y(points[0].expected)} y2={y(points[4].expected)} stroke="#777" strokeDasharray="5 4"/>
      {points.map((p,i)=><g key={p.label}><text x={x(i)} y="156" textAnchor="middle">{p.label}</text>
        {p.measured != null && <circle cx={x(i)} cy={y(p.measured)} r="5" fill={p.provisional?'#a8562c':'#286987'}/>}</g>)}
    </svg>
    <table className="slope-table"><thead><tr>{['点位','理论 / mm','实测 / mm','偏差 / mm'].map(t=><th key={t}>{t}</th>)}</tr></thead>
      <tbody>{points.map(p=><tr key={p.label}><th>{p.label}</th><td>{fmt(p.expected)}</td>
        <td>{p.measured == null?'缺测':fmt(p.measured)+(p.provisional?' *':'')}</td><td>{p.error==null?'—':fmt(p.error)}</td></tr>)}</tbody></table>
    <p className="small">{profile.message}</p>
  </section>;
}
