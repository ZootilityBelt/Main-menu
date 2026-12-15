// Canvas Data Visualization Module for ZootilityBelt QBA Scoring Tool (Step 2)

const QUADRANT_COLORS = {
    PC: '#10b981', // Emerald
    PA: '#3b82f6', // Blue
    NC: '#f59e0b', // Amber
    NA: '#ef4444'  // Red
};

function setupHiDPICanvas(canvas, cssHeight) {
    const dpr = window.devicePixelRatio || 1;
    const rect = canvas.getBoundingClientRect();
    const width = rect.width || canvas.parentElement?.clientWidth || 600;
    const height = cssHeight || rect.height || 380;
    canvas.style.height = height + 'px';
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    const ctx = canvas.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    return { ctx, width, height };
}

function getChartDescriptorLabel(d, lang) {
    if (d.edited) return d.name;
    return lang === 'id' ? (d.nameId || d.name) : d.name;
}

// 2. Individual Descriptor Profile (Horizontal Bar Chart, 1.0 - 10.0)
function drawHorizontalBarChart(canvasId, descriptors, scores, lang) {
    const canvas = document.getElementById(canvasId);
    if (!canvas) return;

    const rowHeight = 27;
    const topPad = 24;
    const bottomPad = 26;
    const totalHeight = topPad + descriptors.length * rowHeight + bottomPad;
    const { ctx, width, height } = setupHiDPICanvas(canvas, totalHeight);

    ctx.clearRect(0, 0, width, height);

    const isMobile = width < 480;
    const leftPad = isMobile ? 105 : 148;
    const rightPad = isMobile ? 56 : 74;
    const plotW = Math.max(70, width - leftPad - rightPad);

    const ticks = [1.0, 2.0, 4.0, 6.0, 8.0, 10.0];
    ctx.font = '11px Inter, sans-serif';
    ctx.textAlign = 'center';

    ticks.forEach(tick => {
        const x = leftPad + ((tick - 1.0) / 9.0) * plotW;
        ctx.strokeStyle = tick === 1.0 ? '#cbd5e1' : '#e2e8f0';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(x, topPad - 6);
        ctx.lineTo(x, height - bottomPad + 4);
        ctx.stroke();

        ctx.fillStyle = '#64748b';
        ctx.fillText(tick.toFixed(1), x, topPad - 10);
        ctx.fillText(tick.toFixed(1), x, height - bottomPad + 16);
    });

    const order = ['PC', 'PA', 'NC', 'NA'];
    const sorted = [...descriptors].sort((a, b) => order.indexOf(a.quadrant) - order.indexOf(b.quadrant));

    sorted.forEach((d, idx) => {
        const y = topPad + idx * rowHeight;
        const barH = 17;
        const barY = y + (rowHeight - barH) / 2;
        const score = scores[d.id];
        const isScored = typeof score === 'number' && !isNaN(score);
        const color = QUADRANT_COLORS[d.quadrant] || '#667eea';
        const label = getChartDescriptorLabel(d, lang);

        ctx.fillStyle = isScored ? '#1e293b' : '#94a3b8';
        ctx.font = isScored ? '600 11.5px Inter, sans-serif' : '400 11.5px Inter, sans-serif';
        ctx.textAlign = 'right';
        const maxChars = isMobile ? 13 : 19;
        const shortLabel = label.length > maxChars ? label.slice(0, maxChars - 1) + '…' : label;
        ctx.fillText(shortLabel, leftPad - 8, barY + barH / 2 + 4);

        ctx.fillStyle = '#f1f5f9';
        ctx.fillRect(leftPad, barY, plotW, barH);

        if (isScored) {
            const ratio = Math.max(0.03, (score - 1.0) / 9.0);
            const fillW = ratio * plotW;
            ctx.fillStyle = color;
            ctx.fillRect(leftPad, barY, fillW, barH);

            ctx.fillStyle = '#1e293b';
            ctx.font = '700 11.5px Inter, sans-serif';
            ctx.textAlign = 'left';
            ctx.fillText(score.toFixed(1), leftPad + plotW + 8, barY + barH / 2 + 4);
        } else {
            ctx.save();
            ctx.setLineDash([4, 3]);
            ctx.strokeStyle = '#cbd5e1';
            ctx.lineWidth = 1;
            ctx.strokeRect(leftPad + 0.5, barY + 0.5, plotW - 1, barH - 1);
            ctx.restore();

            ctx.fillStyle = '#94a3b8';
            ctx.font = 'italic 10.5px Inter, sans-serif';
            ctx.textAlign = 'left';
            ctx.fillText(lang === 'id' ? 'Kosong' : 'Unscored', leftPad + plotW + 8, barY + barH / 2 + 4);
        }
    });
}

// 3. Radar Chart (Assessed descriptors, 1.0 - 10.0, responsive)
function drawRadarChart(canvasId, descriptors, scores, lang) {
    const canvas = document.getElementById(canvasId);
    if (!canvas) return;

    const containerW = canvas.parentElement?.clientWidth || 480;
    const cssHeight = Math.min(480, Math.max(320, Math.round(containerW * 0.9)));
    const { ctx, width, height } = setupHiDPICanvas(canvas, cssHeight);

    ctx.clearRect(0, 0, width, height);

    const order = ['PC', 'PA', 'NC', 'NA'];
    const assessed = [...descriptors]
        .filter(d => typeof scores[d.id] === 'number' && !isNaN(scores[d.id]))
        .sort((a, b) => order.indexOf(a.quadrant) - order.indexOf(b.quadrant));

    if (assessed.length === 0) {
        ctx.fillStyle = '#64748b';
        ctx.font = '13px Inter, sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(lang === 'id' ? 'Belum ada deskriptor yang dinilai.' : 'No assessed descriptors to display.', width / 2, height / 2);
        return;
    }

    const cx = width / 2;
    const cy = height / 2;
    const labelMargin = width < 420 ? 64 : 88;
    const maxR = Math.max(55, Math.min(width, height) / 2 - labelMargin);
    const n = assessed.length;

    // Concentric rings: 2.0, 4.0, 6.0, 8.0, 10.0
    const rings = [2.0, 4.0, 6.0, 8.0, 10.0];
    rings.forEach(val => {
        const r = ((val - 1.0) / 9.0) * maxR;
        ctx.strokeStyle = val === 10.0 ? '#cbd5e1' : '#e2e8f0';
        ctx.lineWidth = val === 10.0 ? 1.5 : 1;
        ctx.beginPath();
        for (let i = 0; i < n; i++) {
            const angle = (Math.PI * 2 * i) / n - Math.PI / 2;
            const x = cx + r * Math.cos(angle);
            const y = cy + r * Math.sin(angle);
            if (i === 0) ctx.moveTo(x, y);
            else ctx.lineTo(x, y);
        }
        ctx.closePath();
        ctx.stroke();

        ctx.fillStyle = '#94a3b8';
        ctx.font = '10px Inter, sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(val.toFixed(1), cx, cy - r - 3);
    });

    const points = [];
    assessed.forEach((d, i) => {
        const angle = (Math.PI * 2 * i) / n - Math.PI / 2;
        const cosA = Math.cos(angle);
        const sinA = Math.sin(angle);
        const xEnd = cx + maxR * cosA;
        const yEnd = cy + maxR * sinA;

        ctx.strokeStyle = '#cbd5e1';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(cx, cy);
        ctx.lineTo(xEnd, yEnd);
        ctx.stroke();

        const score = scores[d.id];
        const r = Math.max(4, ((score - 1.0) / 9.0) * maxR);
        const color = QUADRANT_COLORS[d.quadrant] || '#667eea';
        points.push({ x: cx + r * cosA, y: cy + r * sinA, color });

        const labelR = maxR + (width < 420 ? 12 : 16);
        const lx = cx + labelR * cosA;
        const ly = cy + labelR * sinA;

        ctx.textAlign = Math.abs(cosA) < 0.15 ? 'center' : (cosA > 0 ? 'left' : 'right');
        ctx.textBaseline = Math.abs(sinA) < 0.15 ? 'middle' : (sinA > 0 ? 'top' : 'bottom');
        ctx.font = width < 420 ? '600 9.5px Inter, sans-serif' : '600 10.5px Inter, sans-serif';
        ctx.fillStyle = '#1e293b';

        const name = getChartDescriptorLabel(d, lang);
        const shortName = (width < 420 && name.length > 10) ? name.slice(0, 9) + '…' : name;
        ctx.fillText(`${shortName} (${score.toFixed(1)})`, lx, ly);
    });

    if (points.length >= 2) {
        ctx.save();
        ctx.fillStyle = 'rgba(102, 126, 234, 0.18)';
        ctx.strokeStyle = '#667eea';
        ctx.lineWidth = 2;
        ctx.beginPath();
        points.forEach((pt, idx) => {
            if (idx === 0) ctx.moveTo(pt.x, pt.y);
            else ctx.lineTo(pt.x, pt.y);
        });
        if (points.length >= 3) ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.restore();
    }

    points.forEach(pt => {
        ctx.fillStyle = pt.color;
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, 4.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 1.5;
        ctx.stroke();
    });
}

// 5. Improved Quadrant Visualization (Arousal x Expressive Quality + Centroid)
function drawQuadrantPlot(canvasId, descriptors, scores, quadrantStats, lang) {
    const canvas = document.getElementById(canvasId);
    if (!canvas) return;

    const containerW = canvas.parentElement?.clientWidth || 500;
    const cssHeight = Math.min(460, Math.max(260, Math.round(containerW * 0.9)));
    const { ctx, width, height } = setupHiDPICanvas(canvas, cssHeight);

    ctx.clearRect(0, 0, width, height);

    const padding = width < 400 ? 38 : 56;
    const plotW = width - 2 * padding;
    const plotH = height - 2 * padding;
    const cx = width / 2;
    const cy = height / 2;
    const radius = Math.min(plotW, plotH) / 2;

    // Quadrant tinting
    const rects = [
        { x: cx - radius, y: cy - radius, w: radius, h: radius, color: 'rgba(16, 185, 129, 0.05)' },
        { x: cx, y: cy - radius, w: radius, h: radius, color: 'rgba(59, 130, 246, 0.05)' },
        { x: cx - radius, y: cy, w: radius, h: radius, color: 'rgba(245, 158, 11, 0.05)' },
        { x: cx, y: cy, w: radius, h: radius, color: 'rgba(239, 68, 68, 0.05)' }
    ];
    rects.forEach(r => {
        ctx.fillStyle = r.color;
        ctx.fillRect(r.x, r.y, r.w, r.h);
    });

    // Gridlines
    ctx.strokeStyle = '#e2e8f0';
    ctx.lineWidth = 1;
    [-0.5, 0.5].forEach(step => {
        ctx.beginPath();
        ctx.moveTo(cx + step * radius, cy - radius);
        ctx.lineTo(cx + step * radius, cy + radius);
        ctx.moveTo(cx - radius, cy + step * radius);
        ctx.lineTo(cx + radius, cy + step * radius);
        ctx.stroke();
    });

    // Axes
    ctx.strokeStyle = '#94a3b8';
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.moveTo(cx - radius, cy);
    ctx.lineTo(cx + radius, cy);
    ctx.moveTo(cx, cy - radius);
    ctx.lineTo(cx, cy + radius);
    ctx.stroke();

    // Outer boundary
    ctx.strokeStyle = '#cbd5e1';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(cx, cy, radius, 0, Math.PI * 2);
    ctx.stroke();

    // Axis labels
    ctx.fillStyle = '#475569';
    ctx.font = width < 400 ? '600 10px Inter, sans-serif' : '600 11.5px Inter, sans-serif';
    ctx.textAlign = 'center';
    const xAxisText = lang === 'id'
        ? 'Arousal: RENDAH (Tenang) ← → TINGGI (Aktif)'
        : 'Arousal: LOW (Calm) ← → HIGH (Active)';
    const yAxisText = lang === 'id'
        ? 'Kualitas Ekspresif: Negatif ← → Positif'
        : 'Expressive Quality: Negative ← → Positive';
    ctx.fillText(xAxisText, cx, height - 12);

    ctx.save();
    ctx.translate(14, cy);
    ctx.rotate(-Math.PI / 2);
    ctx.fillText(yAxisText, 0, 0);
    ctx.restore();

    // Quadrant labels + averages placed in outer corners to avoid descriptor overlap
    const qLabels = [
        { key: 'PC', title: lang === 'id' ? 'Positif Tenang' : 'Positive Calm', x: cx - radius * 0.72, y: cy - radius * 0.95, color: QUADRANT_COLORS.PC },
        { key: 'PA', title: lang === 'id' ? 'Positif Aktif' : 'Positive Active', x: cx + radius * 0.72, y: cy - radius * 0.95, color: QUADRANT_COLORS.PA },
        { key: 'NC', title: lang === 'id' ? 'Negatif Tenang' : 'Negative Calm', x: cx - radius * 0.72, y: cy + radius * 0.88, color: QUADRANT_COLORS.NC },
        { key: 'NA', title: lang === 'id' ? 'Negatif Aktif' : 'Negative Active', x: cx + radius * 0.72, y: cy + radius * 0.88, color: QUADRANT_COLORS.NA }
    ];

    qLabels.forEach(ql => {
        const stat = quadrantStats[ql.key];
        const avgText = stat && stat.count > 0 ? `${stat.avg.toFixed(1)} (n=${stat.count})` : '— (n=0)';
        ctx.textAlign = 'center';
        ctx.fillStyle = ql.color;
        ctx.font = width < 400 ? '700 10px Inter, sans-serif' : '700 11.5px Inter, sans-serif';
        ctx.fillText(`${ql.key}: ${avgText}`, ql.x, ql.y);
        ctx.font = width < 400 ? '500 9px Inter, sans-serif' : '500 10px Inter, sans-serif';
        ctx.fillText(ql.title, ql.x, ql.y + 13);
    });

    // Individual scored descriptors & weighted centroid
    let weightSum = 0;
    let wx = 0;
    let wy = 0;

    descriptors.forEach(d => {
        const score = scores[d.id];
        if (typeof score !== 'number' || isNaN(score) || !d.pos) return;

        const px = cx + d.pos.x * radius;
        const py = cy - d.pos.y * radius;
        const dotR = 3.5 + ((score - 1.0) / 9.0) * 7;
        const color = QUADRANT_COLORS[d.quadrant] || '#64748b';

        wx += d.pos.x * score;
        wy += d.pos.y * score;
        weightSum += score;

        ctx.fillStyle = color;
        ctx.beginPath();
        ctx.arc(px, py, dotR, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 1.5;
        ctx.stroke();

        ctx.fillStyle = '#1e293b';
        ctx.font = width < 400 ? '600 9.5px Inter, sans-serif' : '600 10.5px Inter, sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(`${getChartDescriptorLabel(d, lang)} (${score.toFixed(1)})`, px, py - dotR - 4);
    });

    if (weightSum > 0) {
        const centX = cx + (wx / weightSum) * radius;
        const centY = cy - (wy / weightSum) * radius;

        ctx.save();
        ctx.fillStyle = '#1e1b4b';
        ctx.strokeStyle = '#fbbf24';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(centX, centY, 8.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = '#fbbf24';
        ctx.font = 'bold 11px Inter, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('★', centX, centY + 0.5);
        ctx.restore();
    }
}

// 7. Historical Line Chart (Changes in individual descriptors over time)
function drawHistoryTrendChart(canvasId, sessions, descriptorIds, descriptors, lang) {
    const canvas = document.getElementById(canvasId);
    if (!canvas) return;

    const { ctx, width, height } = setupHiDPICanvas(canvas, 310);
    ctx.clearRect(0, 0, width, height);

    if (!sessions || sessions.length === 0 || !descriptorIds || descriptorIds.length === 0) {
        ctx.fillStyle = '#64748b';
        ctx.font = '13px Inter, sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(lang === 'id' ? 'Pilih sesi atau deskriptor untuk melihat grafik tren.' : 'Select sessions and descriptors to view trend chart.', width / 2, height / 2);
        return;
    }

    const padL = 44;
    const padR = 24;
    const padT = 26;
    const padB = 56;
    const plotW = Math.max(80, width - padL - padR);
    const plotH = Math.max(80, height - padT - padB);

    [1.0, 2.5, 4.0, 5.5, 7.0, 8.5, 10.0].forEach(val => {
        const y = padT + plotH - ((val - 1.0) / 9.0) * plotH;
        ctx.strokeStyle = '#e2e8f0';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(padL, y);
        ctx.lineTo(padL + plotW, y);
        ctx.stroke();

        ctx.fillStyle = '#64748b';
        ctx.font = '10.5px Inter, sans-serif';
        ctx.textAlign = 'right';
        ctx.fillText(val.toFixed(1), padL - 8, y + 3.5);
    });

    const n = sessions.length;
    const getX = (i) => n === 1 ? padL + plotW / 2 : padL + (i / (n - 1)) * plotW;

    sessions.forEach((s, i) => {
        const x = getX(i);
        ctx.fillStyle = '#334155';
        ctx.font = '600 10px Inter, sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(`${s.metadata.obsDate || ''} ${s.metadata.obsStartTime || ''}`.trim(), x, height - padB + 16);
        ctx.fillStyle = '#64748b';
        ctx.font = '400 9.5px Inter, sans-serif';
        ctx.fillText(s.metadata.context || '', x, height - padB + 30);
    });

    const palette = ['#4f46e5', '#10b981', '#ef4444', '#f59e0b', '#06b6d4', '#8b5cf6'];

    descriptorIds.forEach((descId, sIdx) => {
        const color = palette[sIdx % palette.length];
        const pts = sessions.map((s, i) => {
            const val = s.scores ? s.scores[descId] : null;
            if (typeof val !== 'number' || isNaN(val)) return null;
            return {
                x: getX(i),
                y: padT + plotH - ((val - 1.0) / 9.0) * plotH,
                val
            };
        });

        ctx.strokeStyle = color;
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        let started = false;
        pts.forEach(pt => {
            if (!pt) {
                started = false;
                return;
            }
            if (!started) {
                ctx.moveTo(pt.x, pt.y);
                started = true;
            } else {
                ctx.lineTo(pt.x, pt.y);
            }
        });
        ctx.stroke();

        pts.forEach(pt => {
            if (!pt) return;
            ctx.fillStyle = color;
            ctx.beginPath();
            ctx.arc(pt.x, pt.y, 4.5, 0, Math.PI * 2);
            ctx.fill();
            ctx.strokeStyle = '#ffffff';
            ctx.lineWidth = 1.5;
            ctx.stroke();

            ctx.fillStyle = '#1e293b';
            ctx.font = '700 10px Inter, sans-serif';
            ctx.textAlign = 'center';
            ctx.fillText(pt.val.toFixed(1), pt.x, pt.y - 8);
        });
    });
}
