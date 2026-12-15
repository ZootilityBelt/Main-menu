// IndexedDB Storage, Backup/Restore, CSV & PDF Export Module (Step 3)

const DB_NAME = 'ZootilityBeltQBADB';
const DB_VERSION = 1;
const STORE_ASSESSMENTS = 'assessments';
const STORE_CALIBRATION = 'calibrationSessions';

let dbInstance = null;

function openQBADB() {
    if (dbInstance) return Promise.resolve(dbInstance);
    return new Promise((resolve, reject) => {
        if (!window.indexedDB) {
            reject(new Error('IndexedDB is not supported in this browser.'));
            return;
        }
        const req = indexedDB.open(DB_NAME, DB_VERSION);
        req.onupgradeneeded = (e) => {
            const db = e.target.result;
            if (!db.objectStoreNames.contains(STORE_ASSESSMENTS)) {
                const store = db.createObjectStore(STORE_ASSESSMENTS, { keyPath: 'id' });
                store.createIndex('obsDate', 'metadata.obsDate', { unique: false });
                store.createIndex('status', 'status', { unique: false });
            }
            if (!db.objectStoreNames.contains(STORE_CALIBRATION)) {
                db.createObjectStore(STORE_CALIBRATION, { keyPath: 'sessionId' });
            }
        };
        req.onsuccess = (e) => {
            dbInstance = e.target.result;
            resolve(dbInstance);
        };
        req.onerror = (e) => reject(e.target.error);
    });
}

async function dbGetAll(storeName) {
    const db = await openQBADB();
    return new Promise((resolve, reject) => {
        const tx = db.transaction(storeName, 'readonly');
        const req = tx.objectStore(storeName).getAll();
        req.onsuccess = () => resolve(req.result || []);
        req.onerror = () => reject(req.error);
    });
}

async function dbPut(storeName, record) {
    const db = await openQBADB();
    return new Promise((resolve, reject) => {
        const tx = db.transaction(storeName, 'readwrite');
        const req = tx.objectStore(storeName).put(record);
        req.onsuccess = () => resolve(record);
        req.onerror = () => reject(req.error);
    });
}

async function dbDelete(storeName, key) {
    const db = await openQBADB();
    return new Promise((resolve, reject) => {
        const tx = db.transaction(storeName, 'readwrite');
        const req = tx.objectStore(storeName).delete(key);
        req.onsuccess = () => resolve(true);
        req.onerror = () => reject(req.error);
    });
}

// Migrate any Step 1/2 localStorage records into IndexedDB once
async function migrateLegacyLocalStorage() {
    try {
        const legacyHistoryRaw = localStorage.getItem('zootility_qba_history_v2');
        if (legacyHistoryRaw) {
            const legacyList = JSON.parse(legacyHistoryRaw);
            if (Array.isArray(legacyList)) {
                for (const item of legacyList) {
                    if (item && item.id) {
                        const normalized = {
                            ...item,
                            status: item.status || 'completed',
                            createdAt: item.createdAt || item.savedAt || new Date().toISOString(),
                            lastModifiedAt: item.lastModifiedAt || item.savedAt || new Date().toISOString()
                        };
                        await dbPut(STORE_ASSESSMENTS, normalized);
                    }
                }
            }
            localStorage.removeItem('zootility_qba_history_v2');
        }
    } catch (e) {
        console.warn('Legacy localStorage migration skipped:', e);
    }
}

function escapeCSV(val) {
    if (val === null || val === undefined) return '';
    const str = String(val);
    if (str.includes(',') || str.includes('"') || str.includes('\n') || str.includes('\r')) {
        return '"' + str.replace(/"/g, '""') + '"';
    }
    return str;
}

function triggerDownload(blob, filename) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
}

// Tidy statistical CSV export (1 row per assessment; suitable for Excel, R, SPSS)
function exportAssessmentsCSV(assessments, descriptors, computeStatsFn, filenamePrefix = 'QBA_Export') {
    if (!assessments || assessments.length === 0) return;

    const orderedDescriptors = [...DEFAULT_DESCRIPTORS]; // consistent column order across exports
    const header = [
        'assessment_id',
        'status',
        'created_at',
        'last_modified_at',
        'species',
        'common_name',
        'individual_group_id',
        'enclosure_location',
        'observer',
        'obs_date',
        'obs_start_time',
        'duration_min',
        'context',
        'env_conditions',
        'positive_avg',
        'positive_n',
        'negative_avg',
        'negative_n',
        'context_dependent_avg',
        'context_dependent_n',
        ...orderedDescriptors.map(d => `score_${d.id}`),
        'notes'
    ];

    const rows = [header];

    assessments.forEach(a => {
        const m = a.metadata || {};
        const stats = computeStatsFn(a.scores || {}, a.categories || null);
        const descriptorCells = orderedDescriptors.map(d => {
            const v = a.scores ? a.scores[d.id] : null;
            return (typeof v === 'number' && !isNaN(v)) ? v.toFixed(1) : '';
        });

        rows.push([
            a.id || '',
            a.status || 'completed',
            a.createdAt || '',
            a.lastModifiedAt || '',
            m.species || '',
            m.commonName || '',
            m.animalId || '',
            m.enclosure || '',
            m.observer || '',
            m.obsDate || '',
            m.obsStartTime || '',
            m.duration !== undefined && m.duration !== '' ? Number(m.duration).toFixed(1) : '',
            m.context || '',
            m.envConditions || '',
            stats.positive.count > 0 ? stats.positive.avg.toFixed(1) : '',
            stats.positive.count,
            stats.negative.count > 0 ? stats.negative.avg.toFixed(1) : '',
            stats.negative.count,
            stats.contextDependent.count > 0 ? stats.contextDependent.avg.toFixed(1) : '',
            stats.contextDependent.count,
            ...descriptorCells,
            m.notes || ''
        ]);
    });

    const csvContent = '\uFEFF' + rows.map(r => r.map(escapeCSV).join(',')).join('\r\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    triggerDownload(blob, `${filenamePrefix}_${new Date().toISOString().slice(0, 10)}.csv`);
}

// Complete JSON Backup Export
async function exportCompleteJSONBackup() {
    const assessments = await dbGetAll(STORE_ASSESSMENTS);
    const calibrationSessions = await dbGetAll(STORE_CALIBRATION);

    const payload = {
        app: 'ZootilityBelt QBA Scoring Tool',
        schemaVersion: '3.0',
        exportedAt: new Date().toISOString(),
        assessments,
        calibrationSessions
    };

    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    triggerDownload(blob, `QBA_Database_Backup_${new Date().toISOString().slice(0, 10)}.json`);
    return { assessmentsCount: assessments.length, calibrationCount: calibrationSessions.length };
}

// Validate Imported JSON Backup
function validateImportedBackup(parsed) {
    if (!parsed || typeof parsed !== 'object') {
        return { valid: false, error: 'Invalid JSON object.' };
    }
    if (!Array.isArray(parsed.assessments)) {
        return { valid: false, error: 'Missing "assessments" array in backup file.' };
    }

    for (let i = 0; i < parsed.assessments.length; i++) {
        const a = parsed.assessments[i];
        if (!a || typeof a !== 'object' || !a.id || !a.metadata || !a.scores) {
            return { valid: false, error: `Invalid assessment record at index ${i}.` };
        }
        for (const [k, v] of Object.entries(a.scores)) {
            if (v !== null && v !== undefined) {
                if (typeof v !== 'number' || !Number.isFinite(v) || v < 1.0 || v > 10.0) {
                    return { valid: false, error: `Invalid score (${v}) for "${k}" in assessment ${a.id}.` };
                }
            }
        }
    }

    const calSessions = Array.isArray(parsed.calibrationSessions) ? parsed.calibrationSessions : [];
    for (let i = 0; i < calSessions.length; i++) {
        const c = calSessions[i];
        if (!c || !c.sessionId || !Array.isArray(c.raters)) {
            return { valid: false, error: `Invalid calibration session at index ${i}.` };
        }
    }

    return { valid: true, assessments: parsed.assessments, calibrationSessions: calSessions };
}

// Professional PDF Assessment Report (Print-ready window)
function exportAssessmentPDFReport(assessment, descriptors, stats, interpretationText, lang) {
    const m = assessment.metadata || {};
    const barImg = document.getElementById('barChartCanvas')?.toDataURL('image/png') || '';
    const radarImg = document.getElementById('radarChartCanvas')?.toDataURL('image/png') || '';
    const quadImg = document.getElementById('quadrantCanvas')?.toDataURL('image/png') || '';

    const fmtCat = (c) => c.count > 0 ? `${c.avg.toFixed(1)} (n=${c.count})` : `— (n=0)`;

    const rowsHtml = [...descriptors]
        .sort((a, b) => a.quadrant.localeCompare(b.quadrant))
        .map(d => {
            const sc = assessment.scores ? assessment.scores[d.id] : null;
            const scText = (typeof sc === 'number' && !isNaN(sc)) ? sc.toFixed(1) : '—';
            const cat = (assessment.categories && assessment.categories[d.id]) || d.category;
            const defText = lang === 'id' ? (d.defId || d.defEn) : (d.defEn || d.defId);
            return `
                <tr>
                    <td><strong>${d.name}</strong><br><small style="color:#64748b;">${d.nameId || ''}</small></td>
                    <td>${d.quadrant}</td>
                    <td>${cat}</td>
                    <td style="font-weight:700; text-align:right;">${scText}</td>
                    <td style="font-size:11px; color:#475569;">${defText}</td>
                </tr>
            `;
        }).join('');

    const win = window.open('', '_blank', 'width=980,height=850');
    if (!win) {
        alert('Pop-up blocked. Please allow pop-ups to generate the PDF report.');
        return;
    }

    const logoUrl = new URL('../qba.png', window.location.href).href;

    win.document.write(`<!DOCTYPE html>
<html>
<head>
<meta charset="UTF-8">
<title>ZootilityBelt QBA Report - ${m.animalId || ''} (${m.obsDate || ''})</title>
<style>
    body { font-family: 'Inter', Arial, sans-serif; color: #1e293b; margin: 24px; line-height: 1.45; }
    .brand-header { display: flex; justify-content: space-between; align-items: center; border-bottom: 3px solid #667eea; padding-bottom: 12px; margin-bottom: 16px; }
    .brand-left { display: flex; align-items: center; gap: 12px; }
    .brand-left img { width: 46px; height: 46px; border-radius: 10px; }
    h1 { font-size: 19px; margin: 0; color: #1a1a2e; }
    .sub { font-size: 11.5px; color: #64748b; margin-top: 2px; }
    h2 { font-size: 13.5px; margin: 18px 0 8px 0; border-bottom: 1.5px solid #e2e8f0; padding-bottom: 4px; color: #334155; text-transform: uppercase; letter-spacing: 0.03em; }
    .meta-table { width: 100%; border-collapse: collapse; font-size: 12px; }
    .meta-table td { padding: 5px 8px; border: 1px solid #e2e8f0; }
    .meta-table td.lbl { background: #f8fafc; font-weight: 600; width: 18%; color: #475569; }
    .summary-grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 10px; margin-bottom: 10px; }
    .card { border: 1px solid #cbd5e1; border-radius: 6px; padding: 10px; background: #f8fafc; font-size: 12px; }
    .card strong { display: block; font-size: 16px; margin-top: 3px; color: #1e293b; }
    .interp { background: #f8faff; border-left: 4px solid #4f46e5; padding: 10px 12px; font-size: 12.5px; border-radius: 4px; }
    .charts-two { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; margin-top: 10px; page-break-inside: avoid; }
    .chart-box { border: 1px solid #e2e8f0; border-radius: 6px; padding: 8px; text-align: center; background: #ffffff; }
    .chart-box img { max-width: 100%; height: auto; }
    table.scores { width: 100%; border-collapse: collapse; font-size: 11.5px; margin-top: 8px; }
    table.scores th, table.scores td { border: 1px solid #e2e8f0; padding: 5px 7px; text-align: left; vertical-align: top; }
    table.scores th { background: #f1f5f9; font-weight: 600; }
    .disclaimer { margin-top: 16px; padding: 10px 12px; background: #f8fafc; border-left: 4px solid #667eea; font-size: 11px; color: #475569; }
    .print-btn { padding: 8px 16px; background: #667eea; color: #fff; border: none; border-radius: 6px; cursor: pointer; font-weight: 600; }
    @media print { body { margin: 10mm; } .no-print { display: none; } }
</style>
</head>
<body>
    <div class="brand-header">
        <div class="brand-left">
            <img src="${logoUrl}" alt="ZootilityBelt QBA">
            <div>
                <h1>ZootilityBelt — Qualitative Behaviour Assessment (QBA) Report</h1>
                <div class="sub">ID: ${assessment.id} | Status: ${assessment.status || 'completed'} | Created: ${assessment.createdAt || ''} | Modified: ${assessment.lastModifiedAt || ''}</div>
            </div>
        </div>
        <button class="no-print print-btn" onclick="window.print()">Print / Save PDF</button>
    </div>

    <h2>Observation Metadata</h2>
    <table class="meta-table">
        <tr><td class="lbl">Species</td><td>${m.species || '—'} ${m.commonName ? `(${m.commonName})` : ''}</td><td class="lbl">Individual / Group ID</td><td>${m.animalId || '—'}</td></tr>
        <tr><td class="lbl">Observer</td><td>${m.observer || '—'}</td><td class="lbl">Date & Start Time</td><td>${m.obsDate || '—'} ${m.obsStartTime || ''}</td></tr>
        <tr><td class="lbl">Duration</td><td>${m.duration || '—'} min</td><td class="lbl">Enclosure / Location</td><td>${m.enclosure || '—'}</td></tr>
        <tr><td class="lbl">Context</td><td>${m.context || '—'}</td><td class="lbl">Env. Conditions</td><td>${m.envConditions || '—'}</td></tr>
        <tr><td class="lbl">Observer Notes</td><td colspan="3">${m.notes || '—'}</td></tr>
    </table>

    <h2>Category Descriptive Summaries (Not Overall Welfare Scores)</h2>
    <div class="summary-grid">
        <div class="card">Positive Descriptors<strong>${fmtCat(stats.positive)}</strong></div>
        <div class="card">Negative Descriptors<strong>${fmtCat(stats.negative)}</strong></div>
        <div class="card">Context-dependent Descriptors<strong>${fmtCat(stats.contextDependent)}</strong></div>
    </div>

    <h2>Automatic Descriptive Interpretation</h2>
    <div class="interp">${interpretationText}</div>

    <h2>Visualizations</h2>
    <div class="charts-two">
        ${barImg ? `<div class="chart-box"><div style="font-size:11px;font-weight:600;margin-bottom:4px;">Individual Descriptor Profile (1.0–10.0)</div><img src="${barImg}"></div>` : ''}
        ${radarImg ? `<div class="chart-box"><div style="font-size:11px;font-weight:600;margin-bottom:4px;">Expressive Radar Profile (1.0–10.0)</div><img src="${radarImg}"></div>` : ''}
    </div>
    ${quadImg ? `<div class="chart-box" style="margin-top:10px; page-break-inside:avoid;"><div style="font-size:11px;font-weight:600;margin-bottom:4px;">Quadrant Visualization (Arousal × Expressive Quality)</div><img src="${quadImg}" style="max-height:330px;"></div>` : ''}

    <h2>Descriptor Scores (Scale 1.0–10.0)</h2>
    <table class="scores">
        <thead><tr><th>Descriptor</th><th>Quad</th><th>Category</th><th style="text-align:right;">Score</th><th>Operational Definition</th></tr></thead>
        <tbody>${rowsHtml}</tbody>
    </table>

    <div class="disclaimer">
        <strong>Scientific Note:</strong> Qualitative Behaviour Assessment evaluates the overall expressive quality and demeanour of an animal during a defined observation period. Scores represent the intensity of individual expressive descriptors and should be interpreted alongside other animal welfare indicators. QBA is not a standalone diagnostic tool or a complete measurement of animal welfare.
    </div>
</body>
</html>`);
    win.document.close();
}

// Calibration Exports (CSV + ICC/Kendall's W-ready JSON)
function exportCalibrationCSV(session, descriptors) {
    const raterNames = session.raters.map(r => r.assessorName);
    const rows = [
        ['ZootilityBelt QBA Assessor Calibration Report'],
        ['Session ID', session.sessionId],
        ['Material / Video Reference', session.materialRef],
        ['Species', session.species],
        ['Individual / Group ID', session.animalId],
        ['Context', session.context || ''],
        ['Created At', session.createdAt],
        ['Methodological Note', 'Descriptive metrics only (mean, SD, range). Not statistically validated inter-observer reliability (e.g., ICC or Kendall W).'],
        [],
        ['Descriptor ID', 'Descriptor (EN)', ...raterNames, 'n', 'Mean', 'SD', 'Min', 'Max', 'Range']
    ];

    descriptors.forEach(d => {
        const vals = session.raters
            .map(r => r.scores[d.id])
            .filter(v => typeof v === 'number' && !isNaN(v));
        const raterCells = session.raters.map(r => {
            const v = r.scores[d.id];
            return (typeof v === 'number' && !isNaN(v)) ? v.toFixed(1) : '';
        });

        let meanStr = '', sdStr = '', minStr = '', maxStr = '', rangeStr = '';
        if (vals.length > 0) {
            const mean = vals.reduce((a, b) => a + b, 0) / vals.length;
            const variance = vals.reduce((a, b) => a + Math.pow(b - mean, 2), 0) / vals.length;
            const sd = Math.sqrt(variance);
            const min = Math.min(...vals);
            const max = Math.max(...vals);
            meanStr = mean.toFixed(1);
            sdStr = sd.toFixed(1);
            minStr = min.toFixed(1);
            maxStr = max.toFixed(1);
            rangeStr = (max - min).toFixed(1);
        }

        rows.push([d.id, d.name, ...raterCells, vals.length, meanStr, sdStr, minStr, maxStr, rangeStr]);
    });

    const csvContent = '\uFEFF' + rows.map(r => r.map(escapeCSV).join(',')).join('\r\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    triggerDownload(blob, `QBA_Calibration_${session.sessionId}.csv`);
}

function exportCalibrationJSON(session) {
    const payload = {
        schema: 'zootility-qba-calibration-icc-ready-v1',
        exportedAt: new Date().toISOString(),
        note: 'Data structure prepared for future ICC or Kendall W inter-observer reliability analysis.',
        session
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    triggerDownload(blob, `QBA_Calibration_${session.sessionId}.json`);
}
