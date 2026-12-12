import { useEffect, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, Plus, Camera, Layers, ChartNoAxesCombined, Download, X, Trash2, RefreshCw, Check, Aperture, FolderOpen, FlaskConical, ChevronRight } from 'lucide-react';
import JSZip from 'jszip';
import { Capture } from './Capture';
import { ScanImport } from './ScanImport';
import { listExperiments, listFrames, write, removeFrame, type Experiment, type Frame } from './store';
function Photo({ frame, className = '' }: { frame: Frame; className?: string }) {
  const [url, setUrl] = useState('');
  useEffect(() => { const u = URL.createObjectURL(frame.blob); setUrl(u); return () => URL.revokeObjectURL(u); }, [frame.blob]);
  return <img className={className} src={url || undefined} alt={`轴向位置 ${frame.z} 毫米的图像`}/>;
}
function Terrain({ compact = false }: { compact?: boolean }) {
  return <svg className={`terrain ${compact ? 'compact' : ''}`} viewBox="0 0 600 330" role="img" aria-label="模拟表面形貌的等高线插画"><defs><radialGradient id="terrain-glow"><stop stopColor="#609b9b" stopOpacity=".35"/><stop offset="1" stopColor="#10283e" stopOpacity="0"/></radialGradient></defs><ellipse cx="320" cy="175" rx="250" ry="160" fill="url(#terrain-glow)"/>{Array.from({ length: 19 }, (_, j) => { const points = Array.from({ length: 100 }, (_, i) => { const a = i / 99 * Math.PI * 2; const r = 20 + j * 9; return `${300 + Math.cos(a) * r * 1.4 + Math.sin(a * 3) * j * 1.5},${168 + Math.sin(a) * r * .65 + Math.cos(a * 2) * j * 1.4}`; }).join(' '); return <polyline key={j} points={points} fill="none" stroke={j % 5 === 0 ? '#e4a36c' : '#749aa4'} strokeWidth={j % 5 === 0 ? 1.4 : .6} opacity={.9 - j * .025}/>; })}<path d="M60 230H540M300 28V305" stroke="#749aa4" opacity=".25" strokeDasharray="4 7"/><circle cx="300" cy="168" r="4" fill="#e4a36c"/><text x="492" y="256" fill="#8aa6b5" fontSize="11" fontFamily="monospace">Z / FOCUS</text></svg>;
}
function Analysis() {
  const [z, setZ] = useState(2);
  const curve = (center: number) => Array.from({ length: 81 }, (_, i) => { const x = i / 20; return `${48 + x * 110},${216 - 154 * Math.exp(-(((x - center) / .48) ** 2))}`; }).join(' ');
  return <div className="analysis"><div className="demo-banner"><FlaskConical size={19}/><div><strong>示例数据 · 模拟焦点序列</strong><p>以下图表用于理解工作流程。你的照片尚未进行形貌重建。</p></div></div><div className="analysis-grid"><section className="panel"><div className="section-label">01 / 清晰度曲线</div><h2>找到每个区域的焦点</h2><svg viewBox="0 0 530 265" className="chart" role="img" aria-label="示例曲线的低台面峰位为1毫米，高台面峰位为3毫米"><path d="M48 30V216H488" fill="none" stroke="#bcc6ce"/>{[0,1,2,3,4].map(v => <g key={v}><path d={`M${48+v*110} 30V216`} stroke="#e3e7e8"/><text x={48+v*110} y="241" textAnchor="middle">{v}</text></g>)}<polyline points={curve(1)} fill="none" stroke="#386f8a" strokeWidth="3"/><polyline points={curve(3)} fill="none" stroke="#b76637" strokeWidth="3"/><path d={`M${48+z*110} 27V216`} stroke="#1c2e40" strokeDasharray="4 4"/><text x="55" y="18">归一化清晰度</text><text x="465" y="262">z / mm</text></svg><div className="legend"><span><i/>低台面 · 1.00 mm</span><span><i/>高台面 · 3.00 mm</span></div><label className="field">查看扫描位置 <strong>{z.toFixed(2)} mm</strong><input type="range" min="0" max="4" step="0.05" value={z} onChange={e => setZ(Number(e.target.value))}/></label></section><section className="panel"><div className="section-label">02 / 高度与剖面</div><h2>从一组照片到表面形貌</h2><div className="heightmap"><Terrain compact/><span>合成形貌示意</span></div><div className="metric-row"><div><small>示例台阶高度</small><strong>2.00 <em>mm</em></strong></div><div><small>示例扫描范围</small><strong>0–4 <em>mm</em></strong></div></div><svg viewBox="0 0 400 90" className="profile" role="img" aria-label="合成形貌剖面示意，横坐标为像素"><path d="M20 65H380" stroke="#d1d7db"/><path d="M20 64C70 64 85 62 112 29S157 18 180 43S220 61 245 45S289 34 320 53S357 64 380 64" fill="none" stroke="#b76637" strokeWidth="2"/><text x="22" y="86">剖面示意</text><text x="317" y="86">横向 / px</text></svg></section></div><div className="workflow"><div><span>01</span><strong>采集</strong><p>图像 + 实际毫米位置</p></div><ChevronRight/><div><span>02</span><strong>分析</strong><p>局部清晰度 + 峰位筛选</p></div><ChevronRight/><div><span>03</span><strong>重建</strong><p>高度图 + 剖面 + 缺测区域</p></div></div></div>;
}
function AnalysisWorkspace({ frames, name }: { frames: Frame[]; name?: string }) {
  const [showDemo, setShowDemo] = useState(false);
  return <>
    <ScanImport localFrames={frames} localName={name} onImported={() => setShowDemo(false)}/>
    <button className="secondary demo-toggle" aria-expanded={showDemo} onClick={() => setShowDemo(!showDemo)}>
      {showDemo ? '收起示例图表' : '查看示例图表'}
    </button>
    {showDemo && <Analysis/>}
  </>;
}
export default function App() {
  const [experiments, setExperiments] = useState<Experiment[]>([]);
  const [experiment, setExperiment] = useState<Experiment>();
  const [frames, setFrames] = useState<Frame[]>([]);
  const [page, setPage] = useState<'home'|'capture'|'sequence'|'analysis'>('home');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [creating, setCreating] = useState(false);
  const [busy, setBusy] = useState(false);
  const [retake, setRetake] = useState<Frame>();
  const [selected, setSelected] = useState<Frame>();
  const [editPosition, setEditPosition] = useState('');
  const [deleteConfirm, setDeleteConfirm] = useState(false);
  const createDialog = useRef<HTMLDialogElement>(null);
  const photoDialog = useRef<HTMLDialogElement>(null);
  const lock = useRef(false);
  const currentView = useRef({ experimentId: experiment?.id, page });
  currentView.current = { experimentId: experiment?.id, page };
  async function load() { setLoading(true); setError(''); try { setExperiments(await listExperiments()); } catch { setError('无法读取本地实验，请检查浏览器是否允许存储，再刷新重试。'); } finally { setLoading(false); } }
  useEffect(() => { void load(); }, []);
  useEffect(() => { if (creating) createDialog.current?.showModal(); else createDialog.current?.close(); }, [creating]);
  useEffect(() => { if (selected) { setEditPosition(String(selected.z)); setDeleteConfirm(false); photoDialog.current?.showModal(); } else photoDialog.current?.close(); }, [selected]);
  async function open(exp: Experiment) {
    if (lock.current) return; lock.current = true; setBusy(true); setError('');
    try { const f = await listFrames(exp.id); setFrames(f); setExperiment(exp); setRetake(undefined); setPage('capture'); }
    catch { setError('读取实验失败，请重试。'); } finally { lock.current = false; setBusy(false); }
  }
  async function create(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault(); if (lock.current) return;
    const data = new FormData(event.currentTarget);
    const name = String(data.get('name')).trim(); const start = Number(data.get('start')); const step = Number(data.get('step'));
    if (!name || !Number.isFinite(start) || !Number.isFinite(step) || step === 0) { setError('请填写样件名称、有限的起点及非零步长。'); return; }
    lock.current = true; setBusy(true); setError('');
    try { const exp = { id: crypto.randomUUID(), name, start, step, created: Date.now() }; await write('experiments', exp); setExperiments(prev => [exp, ...prev]); setExperiment(exp); setFrames([]); setRetake(undefined); setCreating(false); setPage('capture'); }
    catch { setError('实验保存失败，请检查浏览器存储权限或空间。'); } finally { lock.current = false; setBusy(false); }
  }
  async function save(frame: Frame) {
    try { await write('frames', frame); } catch { throw new Error('照片未保存。请检查浏览器存储空间或权限，然后重试。'); }
    if (currentView.current.experimentId !== frame.experimentId) return;
    setFrames(prev => { const found = prev.some(f => f.id === frame.id); return found ? prev.map(f => f.id === frame.id ? frame : f) : [...prev, frame]; });
    if (retake && currentView.current.page === 'capture') { setRetake(undefined); setPage('sequence'); setNotice('已替换原帧，保留原序号。'); }
  }
  async function updateFrame(deleting = false) {
    if (!selected || lock.current) return;
    const z = Number(editPosition);
    if (!deleting && (!editPosition.trim() || !Number.isFinite(z))) { setError('请输入有效的位置读数。'); return; }
    lock.current = true; setBusy(true); setError('');
    try { if (deleting) { await removeFrame(selected.id); setFrames(prev => prev.filter(f => f.id !== selected.id)); } else { const f = { ...selected, z }; await write('frames', f); setFrames(prev => prev.map(p => p.id === f.id ? f : p)); } setSelected(undefined); setNotice(deleting ? '已删除这一帧。' : '位置已更新。'); }
    catch { setError('更新失败，原始记录仍保留，请重试。'); } finally { lock.current = false; setBusy(false); }
  }
  async function exportFrames() {
    if (!experiment || !frames.length || lock.current) return;
    lock.current = true; setBusy(true); setError('');
    try {
      const zip = new JSZip(); const rows = ['file,z_mm'];
      frames.forEach((f, i) => { const type = f.blob.type; const ext = type === 'image/jpeg' ? 'jpg' : type === 'image/webp' ? 'webp' : type === 'image/png' ? 'png' : type === 'image/heic' ? 'heic' : 'img'; const name = `f${String(i).padStart(3,'0')}.${ext}`; zip.file(name, f.blob); rows.push(`${name},${f.z}`); });
      zip.file('positions.csv', rows.join('\r\n'));
      zip.file('experiment.json', JSON.stringify({ ...experiment, exported: new Date().toISOString(), frames: frames.map(({ blob, ...f }) => ({ ...f, mime: blob.type, bytes: blob.size })) }, null, 2));
      const blob = await zip.generateAsync({ type: 'blob', compression: 'STORE' }); const url = URL.createObjectURL(blob); const a = document.createElement('a'); a.href = url; a.download = `focus-lab-${experiment.id.slice(0,8)}.zip`; a.click(); setTimeout(() => URL.revokeObjectURL(url), 60000); setNotice('已生成 ZIP，请查看浏览器下载。');
    } catch { setError('导出失败，照片仍保存在本机，请稍后重试。'); } finally { lock.current = false; setBusy(false); }
  }
  const go = (p: typeof page) => { setPage(p); setRetake(undefined); setNotice(''); setError(''); };
  return <div className="app"><header className="topbar"><button className="brand" onClick={() => go('home')} aria-label="返回实验首页"><Aperture size={27} strokeWidth={1.5}/><span>焦点之间<small>FOCUS LAB</small></span></button><div className="header-right"><span className="local-dot"/>本机实验空间<span className="version">BETA 01</span></div></header>
    <main>{page === 'home' ? <>
      <section className="hero"><div className="hero-copy"><div className="eyebrow">SHAPE FROM FOCUS / 光学实验工作台</div><h1>一帧一帧，<br/>看见表面的起伏。</h1><p>固定焦点，移动样品。<br/>让每一次清晰，都成为有位置的记录。</p><div className="hero-actions"><button className="primary" onClick={() => { setError(''); setCreating(true); }} disabled={loading}><Plus size={19}/>新建实验</button><button className="hero-link" onClick={() => go('analysis')}>探索示例<ArrowRight size={17}/></button></div></div><div className="hero-art"><Terrain/><div className="art-caption"><span>FOCAL LANDSCAPE</span><span>形貌示意 / 合成模型</span></div></div></section>
      <div className="home-grid"><section className="experiments"><div className="section-heading"><div><div className="section-label">WORKSPACE</div><h2>我的实验 <span className="count">{experiments.length.toString().padStart(2,'0')}</span></h2></div><span className="small muted">保存在当前浏览器</span></div>{loading ? <p className="empty">正在读取实验…</p> : experiments.length ? <div className="experiment-list">{experiments.map(exp => <button className="experiment-row" key={exp.id} onClick={() => open(exp)} disabled={busy}><div className="sample-icon"><Layers size={22}/></div><div><strong>{exp.name}</strong><span>{new Date(exp.created).toLocaleDateString('zh-CN')} · 步长 {exp.step} mm</span></div><ArrowRight size={20}/></button>)}</div> : <div className="empty-state"><FolderOpen size={30} strokeWidth={1.2}/><h3>从第一组焦点序列开始</h3><p>准备好样件与位移台后，新建实验。<br/>每一帧图像都会和毫米读数一起保存。</p></div>}</section><aside className="start-guide"><div className="section-label">BEFORE YOU START</div><h3>拍摄前的三个小检查</h3>{['手机固定，样品沿光轴移动','焦点、曝光与光照保持稳定','核对实际位移，停稳后拍摄'].map((s,i) => <div className="check-row" key={s}><span>{String(i+1).padStart(2,'0')}</span>{s}</div>)}<p>浏览器数据可能被清理。实验完成后，记得导出原始图像与位置表。</p></aside></div>
    </> : <><div className="workspace-heading"><button className="back" onClick={() => go('home')} aria-label="返回首页"><ArrowLeft size={19}/></button><div><div className="section-label">{page === 'analysis' ? 'EXPLORER / 原理预览' : 'EXPERIMENT / 实验记录'}</div><h1>{page === 'analysis' ? '从焦点，到形貌' : experiment?.name}</h1></div>{experiment && page !== 'analysis' && <span className="frame-count">{frames.length} 帧已保存</span>}</div><nav className="tabs" aria-label="实验页面"><button disabled={!experiment} className={page === 'capture' ? 'selected' : ''} onClick={() => go('capture')}><Camera size={18}/>采集</button><button disabled={!experiment} className={page === 'sequence' ? 'selected' : ''} onClick={() => go('sequence')}><Layers size={18}/>序列{frames.length > 0 && <small>{frames.length}</small>}</button><button className={page === 'analysis' ? 'selected' : ''} onClick={() => go('analysis')}><ChartNoAxesCombined size={18}/>测量分析</button></nav>
    {page === 'capture' && experiment && <Capture key={`${experiment.id}-${retake?.id ?? 'new'}`} experiment={experiment} frames={frames} retake={retake} onSave={save} onCancel={() => { setRetake(undefined); setPage('sequence'); }}/>}
    {page === 'sequence' && <section className="sequence"><div className="section-heading"><div><h2>焦点序列</h2><p className="muted small">按采集顺序排列，点击照片检查细节与实际位置。</p></div><button className="secondary" disabled={!frames.length || busy} onClick={exportFrames}><Download size={17}/>{busy ? '处理中…' : '导出 ZIP'}</button></div>{frames.length ? <div className="frame-grid">{frames.map((f,i) => <button className="frame-card" key={f.id} onClick={() => setSelected(f)}><Photo frame={f}/><div><span>F{String(i).padStart(3,'0')}</span><strong>{f.z.toFixed(3)} <small>mm</small></strong></div><p>{f.source === 'camera' ? '网页相机' : '导入照片'}</p></button>)}</div> : <div className="empty-state"><Layers size={32}/><h3>还没有采集图像</h3><p>拍摄或导入第一帧后，在这里检查。</p><button className="primary" onClick={() => go('capture')}>开始采集<ArrowRight size={16}/></button></div>}</section>}
    {page === 'analysis' && <AnalysisWorkspace key={experiment?.id} frames={frames} name={experiment?.name}/>}</>}
    {error && !creating && !selected && <div role="alert" className="error global-message">{error}{page === 'home' && <button className="text-button" onClick={load}>重新读取</button>}</div>}{notice && <div role="status" className="success global-message"><Check size={16}/>{notice}</div>}
    <footer><span>FOCUS LAB · 现代光学测量原理与技术 A</span><span>图像留在本机 · 建议及时导出</span></footer></main>
    <dialog ref={createDialog} onCancel={e => { if (busy) e.preventDefault(); else setCreating(false); }} onClose={() => setCreating(false)}><form onSubmit={create}><div className="dialog-heading"><div><div className="section-label">NEW EXPERIMENT</div><h2>开始一次新的观察</h2></div><button type="button" className="icon-button" aria-label="关闭新建实验" disabled={busy} onClick={() => setCreating(false)}><X/></button></div><label className="field">样件名称<input name="name" placeholder="例如，哑光浮雕 · 第一次扫描" maxLength={80} required autoFocus/></label><div className="form-row"><label className="field">扫描起点 / mm<input name="start" type="number" step="any" defaultValue="0" required/></label><label className="field">计划步长 / mm<input name="step" type="number" step="any" defaultValue="0.2" required/></label></div><p className="muted small">步长可填正数或负数，用于提示下一读数。每帧保存前请核对滑台。</p>{error && <p className="error" role="alert">{error}</p>}<button className="primary full" disabled={busy}>{busy ? '正在创建…' : '创建并进入采集'}<ArrowRight size={18}/></button></form></dialog>
    <dialog ref={photoDialog} className="photo-dialog" onCancel={e => { if (busy) e.preventDefault(); else setSelected(undefined); }} onClose={() => setSelected(undefined)}>{selected && <><div className="dialog-heading"><h2>检查这一帧</h2><button className="icon-button" aria-label="关闭照片" onClick={() => setSelected(undefined)} disabled={busy}><X/></button></div><div className="photo-view"><Photo frame={selected}/></div><p className="small muted">原图可在图片区域滚动查看。导出的图像保持采集尺寸。</p><label className="field">滑台读数 / mm<input type="number" step="any" value={editPosition} onChange={e => setEditPosition(e.target.value)} disabled={busy}/></label>{error && <p className="error" role="alert">{error}</p>}<div className="photo-actions"><button className="primary" disabled={busy} onClick={() => updateFrame()}><Check size={17}/>保存位置</button><button className="secondary" disabled={busy} onClick={() => { setRetake(selected); setSelected(undefined); setPage('capture'); }}><RefreshCw size={17}/>重拍</button><button className="icon-button danger" disabled={busy} aria-label="删除这一帧" onClick={() => setDeleteConfirm(true)}><Trash2 size={18}/></button></div>{deleteConfirm && <div className="delete-confirm"><p>删除后将移除这张照片及其位置记录。</p><button className="danger" disabled={busy} onClick={() => updateFrame(true)}>确认删除</button><button className="text-button" disabled={busy} onClick={() => setDeleteConfirm(false)}>保留照片</button></div>}</>}</dialog>
  </div>;
}



