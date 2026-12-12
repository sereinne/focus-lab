import { useEffect, useRef, useState } from 'react';
import { Camera, CameraOff, SlidersHorizontal, Check, Upload, RefreshCw } from 'lucide-react';
import type { Experiment, Frame } from './store';
type Caps = Record<string, any>;
export function Capture({ experiment, frames, retake, onSave, onCancel }: { experiment: Experiment; frames: Frame[]; retake?: Frame; onSave: (frame: Frame) => Promise<void>; onCancel: () => void }) {
  const [position, setPosition] = useState(String(retake?.z ?? (frames.length ? Number((frames[frames.length - 1].z + experiment.step).toFixed(6)) : experiment.start)));
  const [confirmed, setConfirmed] = useState(false);
  const [status, setStatus] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [active, setActive] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [caps, setCaps] = useState<Caps>({});
  const [settings, setSettings] = useState<Caps>({});
  const stream = useRef<MediaStream | null>(null);
  const video = useRef<HTMLVideoElement>(null);
  const alive = useRef(true);
  const operation = useRef(false);
  const stop = () => { stream.current?.getTracks().forEach(t => t.stop()); stream.current = null; setActive(false); };
  useEffect(() => { alive.current = true; return () => { alive.current = false; stream.current?.getTracks().forEach(t => t.stop()); }; }, []);
  useEffect(() => {
    const pause = () => { if (document.hidden) stop(); };
    document.addEventListener('visibilitychange', pause);
    return () => document.removeEventListener('visibilitychange', pause);
  }, []);
  async function start() {
    if (operation.current) return;
    operation.current = true; setBusy(true); setError('');
    try {
      if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia) throw new Error('相机需要 HTTPS 或本机 localhost。当前地址可用于导入照片。');
      const s = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1440 } }, audio: false });
      if (!alive.current) { s.getTracks().forEach(t => t.stop()); return; }
      stream.current = s;
      const track = s.getVideoTracks()[0];
      setCaps(track.getCapabilities?.() ?? {}); setSettings(track.getSettings());
      track.onended = () => { if (alive.current) { setActive(false); setError('相机已断开，请重新开启。'); } };
      video.current!.srcObject = s;
      await video.current!.play();
      if (alive.current) setActive(true);
    } catch (e) {
      stop();
      const ex = e as DOMException;
      setError(ex.name === 'NotAllowedError' ? '相机权限被拒绝。请在浏览器网站设置中允许相机，或导入已拍摄的照片。' : ex.name === 'NotFoundError' ? '没有找到可用相机，请导入照片。' : ex.name === 'NotReadableError' ? '相机正被其他应用占用，请关闭后重试。' : ex.message);
    } finally { operation.current = false; if (alive.current) setBusy(false); }
  }
  async function apply(name: string, value: string | number) {
    const track = stream.current?.getVideoTracks()[0];
    if (!track || operation.current) return;
    operation.current = true; setBusy(true); setError('');
    try {
      await track.applyConstraints({ advanced: [{ [name]: value }] } as MediaTrackConstraints);
      setSettings(track.getSettings()); setStatus('参数已提交，请检查画面及设备回报值。');
    } catch { setError('设备未能应用此参数。请保留当前设置或使用锁焦相机拍摄后导入。'); }
    finally { operation.current = false; setBusy(false); }
  }
  async function save(blob: Blob, source: Frame['source']) {
    const z = Number(position);
    if (!confirmed || position.trim() === '' || !Number.isFinite(z)) throw new Error('请填写并确认实际位移读数。');
    const frame: Frame = { id: retake?.id ?? crypto.randomUUID(), experimentId: experiment.id, z, created: retake?.created ?? Date.now(), blob, source, settings: source === 'camera' ? { ...stream.current?.getVideoTracks()[0].getSettings() } : undefined };
    await onSave(frame);
    if (alive.current) { setPosition(String(Number((z + experiment.step).toFixed(6)))); setConfirmed(false); setStatus(`已保存 · ${z.toFixed(3)} mm`); }
  }
  async function capture(file?: File) {
    if (operation.current) return;
    operation.current = true; setBusy(true); setError(''); setStatus('');
    try {
      let blob: Blob;
      if (file) {
        if (file.size > 40 * 1024 * 1024) throw new Error('单张图片请控制在 40 MB 以内。');
        const bitmap = await createImageBitmap(file); bitmap.close(); blob = file;
      } else {
        const v = video.current!;
        if (!active || v.readyState < 2 || !v.videoWidth) throw new Error('相机画面尚未准备好，请稍后重试。');
        const canvas = document.createElement('canvas'); canvas.width = v.videoWidth; canvas.height = v.videoHeight;
        canvas.getContext('2d')!.drawImage(v, 0, 0);
        blob = await new Promise<Blob>((resolve, reject) => canvas.toBlob(b => b ? resolve(b) : reject(new Error('生成照片失败，请重拍。')), 'image/png'));
      }
      await save(blob, file ? 'import' : 'camera');
    } catch (e) { setError((e as Error).message || '保存失败，请检查浏览器存储空间后重试。'); }
    finally { operation.current = false; if (alive.current) setBusy(false); }
  }
  const valid = confirmed && position.trim() !== '' && Number.isFinite(Number(position));
  return <div className="capture-layout">
    <section className="viewfinder">
      <div className="viewfinder-top"><span className="live"><i className={active ? 'on' : ''}/>{active ? '相机已连接' : '等待开启相机'}</span><span>轴向扫描 / Z</span></div>
      <video ref={video} muted playsInline className={active ? '' : 'hidden-video'}/>
      {!active && <div className="camera-placeholder"><div className="lens"><Camera size={36} strokeWidth={1.2}/></div><h2>把细节留在焦点里</h2><p>固定手机与光照，沿光轴移动样品。</p><button className="primary" onClick={start} disabled={busy}><Camera size={18}/>{busy ? '正在连接…' : '开启后置相机'}</button></div>}
      <div className="crosshair" aria-hidden="true"/>
      <div className="viewfinder-bottom"><span>FRAME {String(frames.length + 1).padStart(3, '0')}</span><span>{active ? `${settings.width ?? '—'} × ${settings.height ?? '—'}` : '预览画面'}</span></div>
    </section>
    <aside className="capture-controls">
      <div className="section-label">{retake ? 'RETAKE / 替换原帧' : 'CAPTURE / 逐帧采集'}</div>
      <h2>{retake ? '重新拍摄这一帧' : '确认位置，记录一帧'}</h2>
      <p className="muted">下一位置由步长提示，请以位移台的实际读数为准。远离镜头为正。</p>
      <label className="field">滑台读数<div className="unit-input"><input aria-label="滑台读数" type="number" step="any" value={position} disabled={busy} onChange={e => { setPosition(e.target.value); setConfirmed(false); }}/><span>mm</span></div></label>
      <div className="step-note"><span>计划步长</span><strong>{experiment.step} mm</strong></div>
      <label className="confirm"><input type="checkbox" checked={confirmed} disabled={busy} onChange={e => setConfirmed(e.target.checked)}/><span>已核对位移读数，样品已停稳</span></label>
      <button className="shutter" disabled={!active || !valid || busy} onClick={() => capture()}><span className="shutter-dot"/>{busy ? '处理中…' : retake ? '拍摄并替换' : '拍摄并保存'}</button>
      <label className={`import-button ${!valid || busy ? 'disabled' : ''}`}><Upload size={17}/>导入一张已拍摄照片<input aria-label="导入照片" type="file" accept="image/*" disabled={!valid || busy} onChange={e => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void capture(f); }}/></label>
      {status && <p className="success" role="status"><Check size={16}/>{status}</p>}{error && <p className="error" role="alert">{error}</p>}
      {retake && <button className="text-button" onClick={onCancel} disabled={busy}>取消重拍</button>}
      <button className="settings-toggle" onClick={() => setSettingsOpen(!settingsOpen)} aria-expanded={settingsOpen}><SlidersHorizontal size={17}/>相机参数<span>{settingsOpen ? '−' : '+'}</span></button>
      {settingsOpen && <div className="camera-settings"><p className="small muted">网页保存当前视频画面的 PNG，尺寸见预览。设备支持与回报值以此处为准。</p>{!active && <p>开启相机后检测能力。</p>}{active && <>
        {['focusMode', 'exposureMode', 'whiteBalanceMode'].map((key, i) => <label className="field" key={key}>{['对焦模式', '曝光模式', '白平衡模式'][i]}{Array.isArray(caps[key]) && caps[key].length ? <select disabled={busy} value={settings[key] ?? ''} onChange={e => apply(key, e.target.value)}><option value="" disabled>设备未回报</option>{caps[key].map((v: string) => <option value={v} key={v}>{({ continuous: '连续自动', manual: '手动', 'single-shot': '单次自动', none: '无自动控制' } as Caps)[v] ?? v}</option>)}</select> : <span className="unsupported">浏览器未提供此控制</span>}</label>)}
        {['focusDistance', 'exposureTime'].map(key => caps[key] && settings[key === 'focusDistance' ? 'focusMode' : 'exposureMode'] === 'manual' && <label className="field" key={key}>{key === 'focusDistance' ? '对焦距离（设备单位）' : '曝光时间（设备单位）'}<input type="range" aria-label={key} min={caps[key].min} max={caps[key].max} step={caps[key].step || 'any'} defaultValue={settings[key] ?? caps[key].min} disabled={busy} onPointerUp={e => apply(key, Number(e.currentTarget.value))} onKeyUp={e => apply(key, Number(e.currentTarget.value))}/><span className="small">设备回报 {settings[key] ?? '未知'}</span></label>)}
        <p className="small muted">请确认焦点与曝光在扫描中稳定。如果无法锁定，可用支持锁焦的相机应用拍摄后逐张导入。</p>
        <button className="secondary" onClick={stop} disabled={busy}><CameraOff size={16}/>关闭相机</button>
      </>}</div>}
      <div className="tip"><RefreshCw size={17}/><p>始终沿同一方向进给，停稳后拍摄。切换页面会释放相机。</p></div>
    </aside>
  </div>;
}
