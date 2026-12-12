import { useState, type FormEvent } from 'react';

type Trial = { reference: number; source: string; measured: number };
const storageKey = 'focus-lab-validation-v1';
const format = (n: number) => Number(n.toFixed(4));

export function Validation({ measurement }: { measurement: number | null }) {
  const [trials, setTrials] = useState<Trial[]>(() => {
    try { return JSON.parse(localStorage.getItem(storageKey) ?? '[]'); } catch { return []; }
  });
  const [error, setError] = useState('');
  const levels = Array.from(new Set(trials.map(row => row.reference))).sort((a,b) => a-b);
  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (measurement === null) return;
    const form = new FormData(event.currentTarget);
    const reference = Number(form.get('reference'));
    const source = String(form.get('source')).trim();
    if (!Number.isFinite(reference) || reference <= 0 || !source) return;
    const next = [...trials, { reference, source, measured: measurement }];
    try { localStorage.setItem(storageKey, JSON.stringify(next)); setError(''); }
    catch { setError('浏览器未能保存记录，请现在导出 CSV。'); }
    setTrials(next);
  }
  function stats(reference: number) {
    const runs = trials.filter(row => row.reference === reference);
    const mean = runs.reduce((sum, row) => sum + row.measured, 0) / runs.length;
    const sd = runs.length > 1
      ? Math.sqrt(runs.reduce((sum, row) => sum + (row.measured - mean) ** 2, 0) / (runs.length - 1))
      : null;
    return { n: runs.length, bias: format(mean - reference), sd: sd === null ? null : format(sd) };
  }
  function download() {
    const csv = ['reference_mm,reference_source,measured_mm,error_mm,repeats,mean_bias_mm,sample_sd_mm',
      ...trials.map(row => {
        const summary = stats(row.reference);
        const safe = /^[=+@-]/.test(row.source) ? "'" + row.source : row.source;
        return [row.reference, '"' + safe.replaceAll('"', '""') + '"', row.measured,
          format(row.measured - row.reference), summary.n, summary.bias, summary.sd ?? ''].join(',');
      })].join('\r\n');
    const url = URL.createObjectURL(new Blob(['\ufeff', csv], { type: 'text/csv;charset=utf-8' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = 'focus-validation.csv';
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  return <details className="validation">
    <summary>垫片重复测量记录</summary>
    <p className="small muted">每档参考高度独立扫三次。每次更换序列并计算后，记录一次有效结果。</p>
    <form onSubmit={save}>
      <div className="form-row">
        <label className="field">参考厚度 / mm<input name="reference" type="number" step="any" min="0" required/></label>
        <label className="field">参考值来源<input name="source" placeholder="如卡尺或垫片标称值" required/></label>
      </div>
      <button className="secondary" disabled={measurement === null}>{measurement === null ? '等待有效测量' : `记录 ${format(measurement)} mm`}</button>
    </form>
    {error && <p role="alert" className="error">{error}</p>}
    {levels.map(reference => {
      const { n, bias, sd } = stats(reference);
      return <p key={reference} className="small">{reference} mm · {n} 次 · 平均偏差 {bias} mm · 重复标准差 {sd === null ? '待重复' : `${sd} mm`}</p>;
    })}
    {trials.length > 0 && <button className="text-button" onClick={download}>导出验证 CSV</button>}
  </details>;
}
