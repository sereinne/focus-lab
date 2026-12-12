import { useEffect, useMemo, useRef, useState, type PointerEvent } from 'react';
import { Upload } from 'lucide-react';
import type { Frame } from './store';
import type { Box, Point } from './tracking';
import { Validation } from './Validation';
import { SlopeProfile, slopeProfile } from './SlopeProfile';
import { importScan, type ScanFrame } from './importScan';
import { assess, measure } from './measureScan';
import { Contours, grid } from './Contours';

type Region = Box & { id: number; name: string };
type Mode = 'add' | 'move' | 'resize' | 'surface' | 'view';
const bounds = (box: Box) => ({ left: box.x-box.width/2, top: box.y-box.height/2 });
const style = (box: Box) => {
  const {left,top} = bounds(box);
  return {left: left*100+'%', top:top*100+'%', width: box.width*100+'%',height:box.height*100+'%'};
};
const clamp = (n: number, min = 0, max = 1) => Math.min(max, Math.max(min,n));
const rectangle = (a: Point, b: Point): Box => ({x:(a.x+b.x)/2,y:(a.y+b.y)/2,width:Math.abs(a.x-b.x),height:Math.abs(a.y-b.y)});
const mm = (n: number) => Number(n.toFixed(4));

function Photo({ frame, boxes, slope, surface, values, interval, mode, activeBox, active, commit }: {
  frame: ScanFrame; slope: boolean; boxes: (Box | null)[]; surface?: Box; values?: (number | null)[];
  interval: number; mode: Mode; activeBox?: Box; active: number; commit: (box: Box) => void;
}) {
  const [url,setUrl] = useState('');
  const [draft,setDraft] = useState<Box>();
  const drag = useRef<{ pointer: number; start: Point } | undefined>(undefined);
  useEffect(() => {
    const url = URL.createObjectURL(frame.image);
    setUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [frame.image]);
  function point(event: PointerEvent<HTMLDivElement>) {
    const rect = event.currentTarget.getBoundingClientRect();
    return {x:clamp((event.clientX-rect.left)/rect.width),y:clamp((event.clientY-rect.top)/rect.height)};
  }
  function getBox(at: Point, start: Point) {
    if (mode === 'move' && activeBox) return {...activeBox,
      x:clamp(activeBox.x+at.x-start.x,activeBox.width/2,1-activeBox.width/2),
      y:clamp(activeBox.y+at.y-start.y,activeBox.height/2,1-activeBox.height/2)};
    if (mode === 'resize' && activeBox) {
      const { left,top } = bounds(activeBox);
      return rectangle({x:left,y:top}, {x:Math.max(left+.015,at.x),y:Math.max(top+.015,at.y)});
    }
    return rectangle(start,at);
  }
  return <div className={'scan-photo '+(mode === 'view' ? '' : 'drawing')}
    onPointerDown={event => {
      if (mode === 'view' || drag.current || event.button !== 0) return;
      event.currentTarget.setPointerCapture(event.pointerId);
      drag.current = {pointer:event.pointerId,start:point(event)};
    }}
    onPointerMove={event => {
      if (drag.current?.pointer === event.pointerId) setDraft(getBox(point(event),drag.current.start));
    }}
    onPointerUp={event => {
      if (drag.current?.pointer !== event.pointerId) return;
      const box = getBox(point(event),drag.current.start);
      drag.current = undefined;
      setDraft(undefined);
      if (box.width >= .014 && box.height >= .014) commit(box);
    }}
    onLostPointerCapture={() => { drag.current = undefined; setDraft(undefined); }}>
    <img src={url || undefined} draggable={false} alt={'滑台 '+frame.position+' mm 的参考或回放照片'}/>
    {surface && <div className="scan-rect surface-rect" style={style(surface)}>{values && <Contours values={values} interval={interval}/>}</div>}
    {boxes.map((box,i) => box && <span key={i} className={'scan-rect '+(i===active ? 'active' : '')} style={style(box)}>{slope && i<5 ? "ABCDE"[i] : i+1}{slope && <i className="slope-inner"/>}</span>)}
    {draft && <span className="scan-rect draft" style={style(draft)}/>}
  </div>;
}

function Curve({ frames, values, peak, fittedPosition, onFrame }: { frames: ScanFrame[]; values: (number | null)[]; peak: number; fittedPosition?: number | null; onFrame: (i: number) => void }) {
  const min = frames[0].position, range = frames.at(-1)!.position-min || 1;
  const max = Math.max(1,...values.map(value => value ?? 0));
  const x = (i: number) => 44 + 430*(frames[i].position-min)/range;
  const y = (v: number) => 149-120*v/max;
  return <svg className="chart" viewBox="0 0 500 185" role="img" aria-label="所选区域的清晰度曲线">
    <path d="M44 24V149H474" fill="none" stroke="#8295a2"/>
    {fittedPosition != null && <line x1={44 + 430*(fittedPosition-min)/range} x2={44 + 430*(fittedPosition-min)/range} y1="24" y2="149" stroke="#a8562c" strokeDasharray="4 4"><title>拟合峰位 {mm(fittedPosition)} mm</title></line>}
    <text x="44" y="17">清晰度（拉普拉斯方差）</text>
    <text x="44" y="165">{min}</text><text x="475" y="165" textAnchor="end">{frames.at(-1)!.position} mm</text>
    <path d={values.map((v,i) => v===null ? '' : (i && values[i-1]!==null ? 'L' : 'M')+x(i)+','+y(v)).join(' ')} fill="none" stroke="#286987" strokeWidth="2"/>
    {values.map((v,i) => v!==null && <circle key={i} cx={x(i)} cy={y(v)} r={i===peak ? 5 : 3} fill={i===peak ? '#a8562c' : '#286987'} onClick={() => onFrame(i)}><title>{frames[i].position} mm · {mm(v)}</title></circle>)}
  </svg>;
}

function Workspace({ frames, name }: { frames: ScanFrame[]; name: string }) {
  const [reference,setReference] = useState(0);
  const [frame,setFrame] = useState(0);
  const [direction,setDirection] = useState(0);
  const [slope,setSlope] = useState(false);
  const [slopeReference,setSlopeReference] = useState('');
  const [regions,setRegions] = useState<Region[]>([]);
  const [surface,setSurface] = useState<Box>();
  const [active,setActive] = useState(0);
  const [mode,setMode] = useState<Mode>('view');
  const [result,setResult] = useState<Awaited<ReturnType<typeof measure>>>();
  const [zero,setZero] = useState(-1);
  const [a,setA] = useState(-1);
  const [b,setB] = useState(-1);
  const [overrides, setOverrides] = useState<Record<number, number>>({});
  const [copyStatus, setCopyStatus] = useState('');
  const [interval,setInterval] = useState('2');
  const [busy,setBusy] = useState(false);
  const [error,setError] = useState('');
  const nextId = useRef(0);
  const job = useRef<AbortController | undefined>(undefined);
  useEffect(() => () => job.current?.abort(), []);

  function edit(next: Mode) { setMode(next); setFrame(reference); }
  function commit(box: Box) {
    setResult(undefined);
    if (mode === 'surface') { setSurface(box); edit('view'); return; }
    if (mode === 'add') {
      const id = ++nextId.current;
      setRegions([...regions,{...box,id,name:'区域 '+id}]);
      setActive(regions.length);
      return;
    }
    setRegions(regions.map((region,i) => i===active ? {...region,...box} : region));
    edit('view');
  }
  async function analyze() {
    if (frames.length < 3 || new Set(frames.map(item=>item.position)).size !== frames.length) {
      setError('至少需要三张照片，且每张的滑台读数都应不同。');
      return;
    }
    const controller = new AbortController();
    job.current = controller;
    setBusy(true); setResult(undefined); setOverrides({}); setCopyStatus(''); setError(''); edit('view');
    try {
      const scan = await measure(frames,[...regions,...(surface ? grid(surface) : [])],reference,controller.signal,slope ? regions.length : 0);
      if (controller.signal.aborted) return;
      const readings = frames.map(item => item.position);
      const valid = regions.flatMap((_,i) => assess(scan.scores.map(row=>row[i]), readings).index >= 0 ? [i] : []);
      setResult(scan); setZero(valid[0] ?? -1); setA(valid[0] ?? -1); setB(valid[1] ?? -1);
    } catch (err) {
      if (!controller.signal.aborted) setError(err instanceof Error ? err.message : '分析失败。');
    } finally {
      if (!controller.signal.aborted) setBusy(false);
    }
  }
  const readings = frames.map(item => item.position);
  const assessments = result ? regions.map((_,i) => assess(result.scores.map(row=>row[i]), readings)) : [];
  const manualFrames = regions.map(region => overrides[region.id]);
  const positions = assessments.map((item,i) => manualFrames[i] === undefined ? item.position : readings[manualFrames[i]]);
  const baseline = positions[zero];
  const height = (z: number) => direction * (z - (baseline ?? 0));
  const cells = result && surface && baseline != null && direction
    ? grid(surface).map((_,i) => assess(result.scores.map(row=>row[i+regions.length]), readings)) : undefined;
  const values = cells?.map(cell => cell.position === null ? null : height(cell.position));
  const boundaryCells = cells?.filter(cell => cell.boundary).length ?? 0;
  const delta = positions[a] != null && positions[b] != null && a!==b ? mm(positions[b]! - positions[a]!) : null;
  const tentative = assessments[a]?.confidence === '低' || assessments[b]?.confidence === '低';
  const manualPair = manualFrames[a] !== undefined || manualFrames[b] !== undefined;
  const profile = slope && result ? slopeProfile(positions,direction,slopeReference,
    assessments.map((item,i)=>item.confidence==='低' || manualFrames[i]!==undefined)) : null;
  const options = positions.map((z,i) => z != null && <option key={regions[i].id} value={i}>{regions[i].name || '区域 '+(i+1)}</option>);
  const regionName = (i: number) => regions[i]?.name.trim() || '区域 '+(i+1);
  const comparison = delta === null ? '当前还没有两处可比较的峰位。' : direction
    ? `${regionName(b)}相对${regionName(a)}的轴向高度差为 ${mm(delta * direction)} mm（朝向镜头为正）。`
    : `${regionName(a)}与${regionName(b)}的轴向间距为 ${Math.abs(delta)} mm。滑台方向待确认。`;
  const conclusion = result ? [
    `测量结论｜${name}`,
    `共 ${frames.length} 帧，滑台读数 ${readings[0]}–${readings.at(-1)} mm。`,
    ...assessments.map((item,i) => {
      const selected = manualFrames[i];
      const automatic = item.position === null ? item.reason
        : `${item.boundary ? '边界最大值' : item.fitted ? '拟合' : '采样'} ${mm(item.position)} mm，峰形评分 ${item.quality}/100。${item.reason}`;
      return `${regionName(i)} · ${selected === undefined ? automatic
        : `手选 ${readings[selected]} mm。${result.scores[selected][i] === null ? '该帧跟踪失败，位置由人工判读。' : ''}自动建议：${automatic}`}`;
    }),
    (delta !== null && (tentative || manualPair) ? '暂估 · ' : '') + comparison,
    ...(profile ? [profile.message] : []),
    ...(values ? [`等高线零点为${regionName(zero)}，有效网格 ${values.filter(value => value !== null).length}/${values.length}，其中 ${boundaryCells} 个使用边界最大值。`] : []),
  ].join('\n') : '';
  const hints = {add:'在照片上拖出矩形，可以连续画多个框。尽量框住同一平面上的清楚纹理。',
    move:'在照片上拖动以平移当前区域。', resize:'将当前框的右下角拖到新的位置。',
    surface:'拖出一个大框，圈住需要生成等高线的表面。', view:'先添加测量区。要做等高线，再圈定整片表面。'};
  const contourInterval = Number(interval);
  return <div className="scan-result">
    <p className="success">已读取 {frames.length} 张照片 · {name}</p>
    <p className="small muted">滑台读数 {frames[0].position} 至 {frames.at(-1)!.position} mm</p>
    <fieldset disabled={busy} className="scan-controls">
      <label className="field">测量模式<select value={slope?'slope':'normal'} onChange={e=>{
        setSlope(e.target.value==='slope'); setResult(undefined); setOverrides({});
      }}><option value="normal">自由选区</option><option value="slope">斜面五点测量</option></select></label>
      {slope && <><p className="small">沿一条直线在硬板上等距标出 A–E，按顺序框选。前五个框依次用于剖面；外框跟踪，中心一半宽高用于测高，请把墨迹放在框中心。需要等高线时，再圈出板面。</p>
        <label className="field">尺测 E 相对 A 的轴向高差 / mm<input type="number" step="any" placeholder="E 更靠近镜头填正值" value={slopeReference} onChange={e=>setSlopeReference(e.target.value)}/></label>
        <p className="small muted">已选 {Math.min(regions.length,5)}/5 点。{regions.length<5?'下一个为 '+ 'ABCDE'[regions.length]+'。':'请核对前五个框的顺序。'}</p></>}
      <h3>1. 选参考照片和滑台方向</h3>
      <div className="form-row">
        <label className="field">选纹理清楚的一帧<select value={reference} onChange={e => {
          const i=Number(e.target.value); setReference(i); setFrame(i); setRegions([]); setActive(0); setSurface(undefined); setResult(undefined);
        }}>{frames.map((item,i)=><option value={i} key={i}>{item.position} mm</option>)}</select></label>
        <label className="field">读数增大时，手机<select value={direction} onChange={e=>setDirection(Number(e.target.value))}>
          <option value={0}>请选择方向</option><option value={1}>远离样品</option><option value={-1}>靠近样品</option>
        </select></label>
      </div>
      {regions.length>0 && <p className="small muted">切换参考照片会清空当前画框。</p>}
      <h3>2. 在照片上圈出测量区</h3>
      <div className="scan-actions">
        <button className={mode==='add'?'primary':'secondary'} onClick={()=>edit('add')}>画测量框</button>
        <button className={mode==='surface'?'primary':'secondary'} onClick={()=>edit('surface')}>{surface?'重画出图范围':'圈出等高线范围'}</button>
        {surface && <button className="text-button" onClick={()=>{setSurface(undefined);setResult(undefined);edit('view');}}>移除出图范围</button>}
      </div>
      <p className="small" aria-live="polite">{hints[mode]}</p>
      {result && <label className="field">回放取样框<select value={frame} onChange={e=>{setMode('view');setFrame(Number(e.target.value));}}>
        {frames.map((item,i)=><option value={i} key={i}>{item.position} mm</option>)}
      </select></label>}
      <Photo slope={slope} key={frame+':'+mode} frame={frames[frame]} boxes={frame===reference && (!result || mode!=='view') ? regions : result?.boxes[frame].slice(0,regions.length) ?? []}
        surface={frame===reference ? surface : undefined} values={contourInterval>0 && Number.isFinite(contourInterval) ? values : undefined}
        interval={contourInterval} mode={busy?'view':mode} active={active} activeBox={regions[active]} commit={commit}/>
      {regions.length>0 && <div className="scan-actions" aria-label="测量区">
        {regions.map((region,i)=><button key={region.id} className={active===i?'primary':'secondary'} onClick={()=>{setActive(i);edit('view');}}>{slope && i<5 ? "ABCDE"[i] : i+1}. {region.name}</button>)}
      </div>}
      {regions[active] && <div className="scan-actions">
        <label className="field">当前区域名称<input maxLength={40} value={regions[active].name} onChange={e=>{
          const name=e.target.value;setRegions(regions.map((region,i)=>i===active?{...region,name}:region));
        }}/></label>
        <button className="secondary" onClick={()=>edit('move')}>移动</button><button className="secondary" onClick={()=>edit('resize')}>缩放</button>
        <button className="text-button" onClick={()=>{setRegions(regions.filter((_,i)=>i!==active));setActive(0);setResult(undefined);edit('view');}}>删除</button>
      </div>}
    </fieldset>
    <h3>3. 开始分析</h3>
    <p className="small muted">单个框可查看曲线。两个有效框可比较高度。等高线还需要一个有效零点和滑台方向。</p>
    <button className="primary" disabled={busy || !regions.length} onClick={()=>void analyze()}>{busy?'正在跟踪并计算，请稍候…':'开始分析'}</button>
    {error && <p className="error" role="alert">{error}</p>}
    {result && <section className="scan-findings" aria-live="polite">
      <h3>4. 查看测量结果</h3>
      <p className="small muted">点上方区域按钮切换曲线；用取样框回放确认每一帧仍在测同一处纹理。</p>
      <p className="small muted">峰形评分为 0–100 分，综合两侧下降、竞争峰和有效帧比例。手选时保留自动评分作对照。</p>
      <ul>{assessments.map(({index,reason,boundary,confidence,fitted},i)=><li key={regions[i].id}>
        <strong>{regions[i].name || '区域 '+(i+1)}</strong> · {index<0 ? reason : <>
          <button className="text-button" onClick={()=>{setActive(i);setMode('view');setFrame(index);}}>{boundary ? '有效数据边界最大值' : '查看采样峰值帧'} {frames[index].position} mm</button>
          {fitted && positions[i] != null && ' · 拟合峰位 '+mm(positions[i]!)+' mm'}
          {' · 自动峰形评分 '+assessments[i].quality+'/100（'+confidence+'）'}
          {direction && baseline!=null ? ' · '+(confidence === '低' || assessments[zero]?.confidence === '低' ? '暂估' : '')+'相对高度 '+mm(height(positions[i]!))+' mm' : ''}
          {reason && <p className="small muted">{reason}</p>}
        </>}
        {manualFrames[i] !== undefined && <p className="small">采用手选峰位 {readings[manualFrames[i]]} mm</p>}
      </li>)}</ul>
      {regions[active] && <><p className="small">{regions[active].name} · 当前帧{result.boxes[frame][active] ? '已匹配' : '跟踪失败'}</p>
        <Curve frames={frames} values={result.scores.map(row=>row[active])} peak={manualFrames[active] ?? assessments[active].index} fittedPosition={manualFrames[active] === undefined && assessments[active].fitted ? positions[active] : null} onFrame={i=>{setMode('view');setFrame(i);}}/>
        <p className="small muted">点击曲线上的点可回看照片。确认后，可把当前帧用作这个区域的峰位。</p>
        <div className="scan-actions">
          <button className="secondary" onClick={()=>{setOverrides({...overrides,[regions[active].id]:frame});setCopyStatus('');}}>采用当前帧 {readings[frame]} mm</button>
          {manualFrames[active] !== undefined && <button className="text-button" onClick={()=>{
            const next = {...overrides}; delete next[regions[active].id]; setOverrides(next); setCopyStatus('');
            if (assessments[active].position === null) {
              if (zero === active) setZero(-1);
              if (a === active) setA(-1);
              if (b === active) setB(-1);
            }
          }}>恢复自动选峰</button>}
        </div></>}
      {options.some(Boolean) && <label className="field">相对高度零点<select value={zero} onChange={e=>setZero(Number(e.target.value))}><option value={-1}>选择零点</option>{options}</select></label>}
      {positions.filter(z=>z!=null).length>=2 && <>
        <div className="form-row"><label className="field">比较起点<select value={a} onChange={e=>setA(Number(e.target.value))}><option value={-1}>选择起点</option>{options}</select></label>
        <label className="field">比较终点<select value={b} onChange={e=>setB(Number(e.target.value))}><option value={-1}>选择终点</option>{options}</select></label></div>
        <p>{delta===null?'请选择两个不同区域。':(tentative || manualPair ? '暂估 · ' : '')+comparison}</p>
      </>}
      {profile && <SlopeProfile profile={profile}/>}
      <h3>5. 测量结论</h3>
      <label className="field">结论随峰位和比较区域更新<textarea readOnly rows={6} value={conclusion}/></label>
      <button className="secondary" onClick={async ()=>{
        try { await navigator.clipboard.writeText(conclusion); setCopyStatus('结论已复制。'); }
        catch { setCopyStatus('请选中上方结论并复制。'); }
      }}>复制结论</button>
      {copyStatus && <p className="small" role="status">{copyStatus}</p>}
      {surface && <><label className="field">等高距 / mm<input type="number" min=".01" step="any" value={interval} onChange={e=>setInterval(e.target.value)}/></label>
        <button className="secondary" onClick={()=>{setMode('view');setFrame(reference);}}>返回参考照片看等高线</button>
        <p className="small">{values ? '有效网格 '+values.filter(v=>v!==null).length+'/'+values.length+' · 蓝色较低，橙色较高，缺测留空。零点为 '+regions[zero].name+'。' : '等高线需要有效的零点和滑台方向。'}</p>
        {values && (boundaryCells > 0 || assessments[zero]?.boundary) && <p className="small">暂估等高线 · {boundaryCells} 个网格采用扫描边界最大值。{assessments[zero]?.boundary && '零点也采用边界最大值。'}</p>}
      </>}
    </section>}
    {tentative && <p className="small muted">垫片验证需要两个区域都拍到置信度为中或高的完整峰值。</p>}
    {delta !== null && manualPair && <p className="small muted">含手选峰的结果可写入结论。垫片验证使用自动检出的完整峰。</p>}
    <Validation measurement={delta===null || tentative || manualPair ? null : Math.abs(delta)}/>
  </div>;
}

export function ScanImport({ onImported,localFrames,localName }: { onImported:()=>void; localFrames:Frame[]; localName?:string }) {
  const local = useMemo(()=>localFrames.map(f=>({name:f.id,position:f.z,image:f.blob})).sort((a,b)=>a.position-b.position),[localFrames]);
  const [upload,setUpload] = useState<{frames:ScanFrame[];name:string}>();
  const [revision,setRevision] = useState(0);
  const [busy,setBusy] = useState(false);
  const [error,setError] = useState('');
  async function load(file: File) {
    setBusy(true);setError('');
    try {
      const frames=await importScan(file);
      setUpload({frames,name:file.name});setRevision(n=>n+1);onImported();
    } catch (err) { setError(err instanceof Error && /[\u4e00-\u9fff]/.test(err.message) ? err.message : '无法读取 ZIP，请检查照片和 positions.csv。'); }
    finally {setBusy(false);}
  }
  const frames=upload?.frames ?? local;
  return <section className="panel scan-import">
    <h2>实测序列</h2>
    <p className="small muted">打开当前实验，或导入含照片和 positions.csv 的 ZIP。</p>
    <label className="import-button"><Upload size={18}/>{busy?'正在读取…':frames.length?'更换 ZIP 文件':'选择 ZIP 文件'}
      <input aria-label="选择实验 ZIP" type="file" accept=".zip,application/zip" disabled={busy} onChange={e=>{
        const file=e.target.files?.[0];e.target.value='';if(file)void load(file);
      }}/></label>
    {upload && local.length>0 && <button className="text-button" onClick={()=>{setUpload(undefined);setRevision(n=>n+1);}}>返回当前实验</button>}
    {error && <p className="error" role="alert">{error}</p>}
    {frames.length>0 && <Workspace key={revision} frames={frames} name={upload?.name ?? localName ?? '当前实验'}/>}
  </section>;
}


