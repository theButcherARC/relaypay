import React, { useMemo, useState } from 'react';
import { Upload, FileSpreadsheet, Download, AlertCircle, CheckCircle2, Hash, Coins, Tag } from 'lucide-react';
import { useDraft, validateBatch, parseCsvText, fmt } from '../lib.jsx';
import { TOKEN_SYMBOL } from '../config.js';
import { BatchActions } from './BulkPay.jsx';
import StepIndicator from '../components/StepIndicator.jsx';
import Accordion from '../components/Accordion.jsx';

const SAMPLE = `address,amount,label
0x1111111111111111111111111111111111111111,250,Design invoice
0x2222222222222222222222222222222222222222,175,Development
0x3333333333333333333333333333333333333333,100,Content work
`;

export default function CsvUpload({ startFlow }) {
  const { setRows, setSource } = useDraft();
  const [fileName, setFileName] = useState('');
  const [parsed, setParsed] = useState(null);
  const [dragOver, setDragOver] = useState(false);

  const validation = useMemo(() => (parsed ? validateBatch(parsed.rows) : null), [parsed]);

  const handleText = (name, text) => {
    setFileName(name);
    setParsed(parseCsvText(text));
  };

  const onFile = (file) => {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => handleText(file.name, String(reader.result || ''));
    reader.readAsText(file);
  };

  const downloadSample = () => {
    const blob = new Blob([SAMPLE], { type: 'text/csv' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'relaypay-template.csv';
    a.click();
    URL.revokeObjectURL(url);
  };

  const useParsed = () => {
    if (!parsed) return;
    setRows(parsed.rows);
    setSource('csv');
  };

  return (
    <div className="panel">
      <StepIndicator steps={[
        { label: 'Upload', state: 'current' },
        { label: 'Review', state: 'todo' },
        { label: 'Sign', state: 'todo' },
      ]} />
      <div className="panel-head">
        <span className="row-chip head-chip"><FileSpreadsheet size={18} /></span>
        <div>
          <h3>Import recipients from CSV</h3>
          <p>Bad rows are flagged with reasons, never silently dropped.</p>
        </div>
      </div>

      <div className="form-split">
        <div className="form-main">
          <label
            className={`upload-zone ${dragOver ? 'drag' : ''}`}
            onDragOver={(e) => { e.preventDefault(); setDragOver(true); }}
            onDragLeave={() => setDragOver(false)}
            onDrop={(e) => { e.preventDefault(); setDragOver(false); onFile(e.dataTransfer.files?.[0]); }}
          >
            <Upload size={25} />
            <b>{dragOver ? 'Drop to add' : 'Drop a CSV file here or browse'}</b>
            <span>Your file is parsed in the browser, nothing is uploaded anywhere.</span>
            <input type="file" accept=".csv,text/csv" onChange={(e) => onFile(e.target.files?.[0])} />
          </label>

          {fileName && <div className="file-chip"><FileSpreadsheet size={16} /> {fileName} <span>Parsed</span></div>}
        </div>
        <aside className="form-summary">
          <span className="form-summary-label">What you need</span>
          <ul className="form-summary-lines">
            <li><Hash size={15} /> <span><code>address</code> - the wallet that gets paid. Required.</span></li>
            <li><Coins size={15} /> <span><code>amount</code> - how much {TOKEN_SYMBOL} each wallet gets. Required.</span></li>
            <li><Tag size={15} /> <span><code>label</code> - a note for your records. Optional.</span></li>
          </ul>
          <button className="btn btn-outline btn-sm form-summary-btn" onClick={downloadSample}><Download size={15} /> Download template (.csv)</button>
          <ol className="form-steps">
            <li>Download the template, or format your own file with the same three columns.</li>
            <li>Drop the file in. Every row is checked here in your browser.</li>
            <li>Check the valid rows below, then pay, or load them into the batch draft.</li>
          </ol>
        </aside>
      </div>

      {parsed && (
        <>
          <div className="summary-chips">
            <span className="status-pill success"><CheckCircle2 size={13} /> {parsed.rows.length} valid rows</span>
            {parsed.issues.length > 0 && <span className="status-pill warn"><AlertCircle size={13} /> {parsed.issues.length} issue{parsed.issues.length === 1 ? '' : 's'} to check</span>}
            {parsed.rows.length > 0 && <span className="status-pill">Total {fmt(validation.total)} {TOKEN_SYMBOL}</span>}
          </div>
          {parsed.issues.length > 0 && (
            <div className="issues-box">
              <Accordion title={`${parsed.issues.length} issue${parsed.issues.length === 1 ? '' : 's'} to check`} defaultOpen>
                {parsed.issues.map((msg, i) => (
                  <div className="row-error" key={i}><AlertCircle size={13} /> {msg}</div>
                ))}
              </Accordion>
            </div>
          )}
          {parsed.rows.length ? (
            <>
              <div className="panel-head">
                <div>
                  <h3>Preview</h3>
                  <p>{parsed.rows.length} valid recipients · {fmt(validation.total)} {TOKEN_SYMBOL} total</p>
                </div>
                <span className="status-pill"><CheckCircle2 size={14} /> Ready</span>
              </div>
              <div className="table-wrap">
                <table>
                  <thead><tr><th>Address</th><th>Amount</th><th>Label</th></tr></thead>
                  <tbody>
                    {parsed.rows.map((r) => (
                      <tr key={r.id}>
                        <td className="mono">{r.address}</td>
                        <td>{r.amount} {TOKEN_SYMBOL}</td>
                        <td>{r.label || '-'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className="batch-actions">
                {/* .sticky-actions: display:contents on desktop, the one
                    fixed action bar on mobile (see BulkPay BatchActions). */}
                <div className="sticky-actions">
                  <span className="actions-total">Total <strong>{fmt(validation.total)} {TOKEN_SYMBOL}</strong></span>
                  <button className="btn btn-primary" onClick={() => { useParsed(); startFlow({ mode: 'pay' }, parsed.rows); }}>
                    Pay now
                  </button>
                </div>
                <span className="fine-print">Or load it into the shared batch draft and schedule it from Bulk Pay.</span>
                <button className="btn btn-outline" onClick={useParsed}>Load into batch draft</button>
              </div>
            </>
          ) : (
            <div className="alert warning" role="status"><AlertCircle size={20} /><div><b>No valid rows found</b><p>Check the file format against the template CSV above.</p></div></div>
          )}
        </>
      )}
    </div>
  );
}
