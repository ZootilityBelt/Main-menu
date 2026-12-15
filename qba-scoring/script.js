// ZootilityBelt QBA Scoring Tool - Steps 1, 2 & 3

let currentLanguage = 'en';
let lastDraftAction = null;
let activeTab = 'assessment';
let selectedTrendDescriptors = ['relaxed', 'curious', 'tense', 'playful'];
let selectedHistoryIds = new Set();

// In-memory caches backed by IndexedDB (storage.js)
let assessmentsCache = [];
let calibrationCache = [];
let activeCalibrationId = null;

// Record editing state
let editingRecordId = null;
let editingCreatedAt = null;

let descriptorList = DEFAULT_DESCRIPTORS.map(d => ({ ...d, edited: false }));

// Score state: descriptor.id -> number (1.0 - 10.0) | null (unscored)
const scores = {};
descriptorList.forEach(d => { scores[d.id] = null; });

function shuffleArray(arr) {
    for (let i = arr.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [arr[i], arr[j]] = [arr[j], arr[i]];
    }
    return arr;
}
shuffleArray(descriptorList);

function t(key) {
    return (TRANSLATIONS[currentLanguage] && TRANSLATIONS[currentLanguage][key]) || key;
}

function getDescriptorDisplayName(d) {
    if (d.edited) return d.name;
    return currentLanguage === 'id' ? (d.nameId || d.name) : d.name;
}

function getDescriptorShortDef(d) {
    return currentLanguage === 'id' ? (d.defId || d.defEn) : (d.defEn || d.defId);
}

function getAnchorLabel(score) {
    if (typeof score !== 'number' || isNaN(score)) return '';
    const match = SCORING_ANCHORS.find(a => score >= a.min && score <= a.max);
    if (!match) return '';
    return currentLanguage === 'id' ? match.id : match.en;
}

function getCategoryLabel(cat) {
    if (cat === 'positive') return t('catPositive');
    if (cat === 'negative') return t('catNegative');
    return t('catContext');
}

function switchTab(tab) {
    activeTab = tab;
    document.getElementById('tab-assessment').style.display = tab === 'assessment' ? 'block' : 'none';
    document.getElementById('tab-history').style.display = tab === 'history' ? 'block' : 'none';
    document.getElementById('tab-calibration').style.display = tab === 'calibration' ? 'block' : 'none';

    document.getElementById('nav-tab-assessment').classList.toggle('active', tab === 'assessment');
    document.getElementById('nav-tab-history').classList.toggle('active', tab === 'history');
    document.getElementById('nav-tab-calibration').classList.toggle('active', tab === 'calibration');

    if (tab === 'history') {
        renderHistoryTab();
    } else if (tab === 'calibration') {
        renderCalibrationTab();
    } else if (window.currentQBAData && document.getElementById('results').classList.contains('show')) {
        renderDashboard(window.currentQBAData);
    }
}

function setLanguage(lang) {
    currentLanguage = lang;
    document.getElementById('lang-en').classList.toggle('active', lang === 'en');
    document.getElementById('lang-id').classList.toggle('active', lang === 'id');
    updateUI();
}

function updateUI() {
    document.getElementById('main-title').textContent = t('appTitle');
    document.querySelector('.info-button').title = t('whatIsQBA');

    // Tabs
    document.getElementById('nav-tab-assessment').textContent = currentLanguage === 'id' ? '📋 Penilaian & Dasbor' : '📋 Assessment & Dashboard';
    document.getElementById('nav-tab-history').textContent = currentLanguage === 'id' ? '📈 Riwayat & Data' : '📈 History & Data';
    document.getElementById('nav-tab-calibration').textContent = currentLanguage === 'id' ? '🎯 Kalibrasi Pengamat' : '🎯 Assessor Calibration';

    // Protocol banner
    document.getElementById('protocolBannerTitle').textContent = t('protocolTitle') + ':';
    document.getElementById('protocolBannerText').textContent = t('protocolInstruction');

    // Metadata labels & placeholders
    document.getElementById('lbl-observer').textContent = t('observer');
    document.getElementById('observer').placeholder = t('observerPlaceholder');
    document.getElementById('lbl-obsDate').textContent = t('obsDate');
    document.getElementById('lbl-obsStartTime').textContent = t('obsStartTime');
    document.getElementById('lbl-duration').textContent = t('duration');
    document.getElementById('duration').placeholder = t('durationPlaceholder');
    document.getElementById('durationSuggestion').textContent = t('durationSuggestion');
    document.getElementById('lbl-species').textContent = t('species');
    document.getElementById('species').placeholder = t('speciesPlaceholder');
    document.getElementById('lbl-commonName').textContent = t('commonName');
    document.getElementById('commonName').placeholder = t('commonNamePlaceholder');
    document.getElementById('lbl-animalId').textContent = t('individualId');
    document.getElementById('animalId').placeholder = t('individualIdPlaceholder');
    document.getElementById('lbl-enclosure').textContent = t('enclosure');
    document.getElementById('enclosure').placeholder = t('enclosurePlaceholder');
    document.getElementById('lbl-context').textContent = t('context');
    document.getElementById('lbl-envConditions').textContent = t('envConditions');
    document.getElementById('envConditions').placeholder = t('envConditionsPlaceholder');
    document.getElementById('lbl-notes').textContent = t('notes');
    document.getElementById('notes').placeholder = t('notesPlaceholder');

    const ctx = document.getElementById('context');
    const ctxKeys = [
        'contextBaseline', 'contextPreEnrichment', 'contextPostEnrichment',
        'contextFeeding', 'contextEnrichment', 'contextVisitor',
        'contextTraining', 'contextVeterinary'
    ];
    ctxKeys.forEach((k, idx) => {
        if (ctx.options[idx]) ctx.options[idx].text = t(k);
    });

    document.getElementById('indicatorsTitle').textContent = t('indicatorsTitle');
    document.getElementById('scaleSubtitle').innerHTML = t('scaleSubtitle');
    document.getElementById('reshuffleBtn').textContent = t('reshuffleBtn');
    document.getElementById('anchorsTitle').textContent = t('anchorsTitle');
    document.getElementById('anchorsNote').textContent = t('anchorsNote');
    renderAnchorsGrid();

    document.getElementById('progressLabel').textContent = t('progressLabel');
    document.getElementById('saveDraftBtn').textContent = t('saveDraftBtn');
    document.getElementById('resetBtn').textContent = currentLanguage === 'id' ? 'Baru / Atur Ulang' : 'New / Reset Form';
    document.getElementById('submitBtn').textContent = t('submitBtn');

    // History tab UI
    document.getElementById('historyTitle').textContent = currentLanguage === 'id' ? 'Riwayat Penilaian & Manajemen Data' : 'Assessment History & Data Management';
    document.getElementById('storageNotice').textContent = currentLanguage === 'id'
        ? 'Data disimpan secara lokal di browser (IndexedDB). Penyimpanan lokal tidak disinkronkan otomatis antar perangkat—ekspor cadangan JSON secara berkala.'
        : 'Records are stored locally in your browser (IndexedDB). Browser-local storage is not automatically synchronized between devices—export JSON backups regularly.';
    document.getElementById('btnExportAllCsv').textContent = currentLanguage === 'id' ? '📊 Ekspor CSV Terfilter' : '📊 Export Filtered CSV';
    document.getElementById('btnBackupJson').textContent = t('backupJsonBtn');
    document.getElementById('lblRestoreJson').childNodes[0].textContent = (currentLanguage === 'id' ? '⬆️ Pulihkan JSON ' : '⬆️ Restore JSON ');
    document.getElementById('filterSpecies').placeholder = currentLanguage === 'id' ? 'Cari spesies...' : 'Filter by species...';
    document.getElementById('filterAnimalId').placeholder = currentLanguage === 'id' ? 'Cari ID individu...' : 'Filter by Individual ID...';
    document.getElementById('filterObserver').placeholder = currentLanguage === 'id' ? 'Cari pengamat...' : 'Filter by observer...';
    document.getElementById('clearFiltersBtn').textContent = currentLanguage === 'id' ? 'Reset Filter' : 'Clear Filters';
    document.getElementById('compareToolbarLabel').textContent = currentLanguage === 'id' ? 'Bandingkan:' : 'Compare:';
    document.getElementById('btnCompareSelected').textContent = currentLanguage === 'id' ? 'Sesi Terpilih' : 'Selected Sessions';
    document.getElementById('btnCompareEnrichment').textContent = currentLanguage === 'id' ? 'Pra vs Pasca Pengayaan' : 'Pre vs Post Enrichment';
    document.getElementById('btnCompareTime').textContent = currentLanguage === 'id' ? 'Pagi vs Sore' : 'Morning vs Afternoon';
    document.getElementById('btnCompareHusbandry').textContent = currentLanguage === 'id' ? 'Kondisi Pemeliharaan' : 'Husbandry Conditions';
    document.getElementById('btnComparePeriods').textContent = currentLanguage === 'id' ? 'Periode Pengamatan' : 'Observation Periods';
    document.getElementById('trendTitle').textContent = currentLanguage === 'id' ? 'Grafik Perubahan Deskriptor dari Waktu ke Waktu' : 'Historical Descriptor Changes Over Time';

    // Calibration tab UI
    document.getElementById('calibrationTitle').textContent = t('calibrationTitle');
    document.getElementById('calibrationIntro').textContent = t('calibrationIntro');
    document.getElementById('lbl-calMaterial').textContent = t('calSessionName');
    document.getElementById('lbl-calSpecies').textContent = t('calSpecies');
    document.getElementById('lbl-calAnimalId').textContent = t('calIndividualId');
    document.getElementById('btnCreateCalSession').textContent = t('calCreateSession');

    document.getElementById('scientificDisclaimer').innerHTML =
        `<strong>${t('disclaimerTitle')}:</strong> ${t('disclaimerMain')}`;

    document.getElementById('modalTitle').textContent = t('whatIsQBA');
    document.getElementById('qbaIntro').textContent = t('qbaIntro');
    document.getElementById('qbaImportanceTitle').textContent = t('qbaImportanceTitle');
    document.getElementById('qbaImportance').textContent = t('qbaImportance');
    document.getElementById('qbaHowTitle').textContent = t('qbaHowTitle');
    document.getElementById('qbaStep1').textContent = t('qbaStep1');
    document.getElementById('qbaStep2').textContent = t('qbaStep2');
    document.getElementById('qbaStep3').textContent = t('qbaStep3');
    document.getElementById('qbaSummary').innerHTML =
        `<strong>${currentLanguage === 'en' ? 'Summary:' : 'Ringkasan:'}</strong> ${t('qbaSummary')}`;

    renderEditingBanner();
    renderDescriptors();
    updateProgress();
    renderDraftStatus();

    if (window.currentQBAData && document.getElementById('results').classList.contains('show')) {
        renderDashboard(window.currentQBAData);
    }
    if (activeTab === 'history') renderHistoryTab();
    if (activeTab === 'calibration') renderCalibrationTab();
}

function renderEditingBanner() {
    const banner = document.getElementById('editingBanner');
    if (!banner) return;
    if (!editingRecordId) {
        banner.style.display = 'none';
        return;
    }
    banner.style.display = 'flex';
    banner.innerHTML = `
        <span>
            ✏️ <strong>${currentLanguage === 'id' ? 'Mengedit Rekaman:' : 'Editing Record:'}</strong> ${editingRecordId}
            ${editingCreatedAt ? `<small>(${currentLanguage === 'id' ? 'Dibuat' : 'Created'}: ${new Date(editingCreatedAt).toLocaleString()})</small>` : ''}
        </span>
        <button type="button" class="btn-outline-sm" onclick="cancelEditingMode()">${currentLanguage === 'id' ? 'Buat Penilaian Baru' : 'Start New Assessment'}</button>
    `;
}

function cancelEditingMode() {
    editingRecordId = null;
    editingCreatedAt = null;
    renderEditingBanner();
}

function renderAnchorsGrid() {
    const grid = document.getElementById('anchorsGrid');
    if (!grid) return;
    grid.innerHTML = SCORING_ANCHORS.map(a => `
        <div class="anchor-pill">
            <strong>${a.min.toFixed(1)} – ${a.max.toFixed(1)}</strong>
            <span>${currentLanguage === 'id' ? a.id : a.en}</span>
        </div>
    `).join('');
}

function renderDescriptors() {
    const container = document.getElementById('descriptors');
    container.innerHTML = '';

    descriptorList.forEach((d, index) => {
        const val = scores[d.id];
        const isScored = typeof val === 'number' && !isNaN(val);
        const displayName = getDescriptorDisplayName(d);
        const displayDef = getDescriptorShortDef(d);
        const anchorText = isScored ? getAnchorLabel(val) : '';

        const div = document.createElement('div');
        div.className = `descriptor ${isScored ? 'is-scored' : 'is-unscored'}`;
        div.id = `card-${d.id}`;

        div.innerHTML = `
            <div class="descriptor-header">
                <div class="descriptor-title-group">
                    <span class="descriptor-name" id="name-display-${index}">${displayName}</span>
                    <button type="button" class="info-icon-btn" onclick="openDescriptorModal('${d.id}')" title="${t('infoTooltip')}" aria-label="${t('infoTooltip')}">i</button>
                    <span class="category-badge cat-${d.category}" onclick="openDescriptorModal('${d.id}')" style="cursor:pointer;" title="${t('categoryLabel')}">${getCategoryLabel(d.category)}</span>
                    <button type="button" class="edit-indicator-btn" onclick="editIndicatorName(${index})" title="${t('editIndicator')}">✏️</button>
                </div>
                <div style="text-align: right;">
                    <div class="descriptor-value ${isScored ? 'is-scored-val' : 'is-unscored-val'}" id="val-badge-${d.id}">
                        ${isScored ? val.toFixed(1) : t('unscored')}
                    </div>
                    <div class="anchor-label-chip" id="anchor-chip-${d.id}">${anchorText}</div>
                </div>
            </div>
            <div class="descriptor-def">${displayDef}</div>
            <div class="descriptor-controls">
                <input type="range" min="1.0" max="10.0" step="0.1"
                       value="${isScored ? val.toFixed(1) : '5.5'}"
                       id="slider-${d.id}"
                       aria-label="${displayName} slider"
                       oninput="onSliderInput('${d.id}', this.value)">
                <div class="score-num-wrap">
                    <input type="number" min="1.0" max="10.0" step="0.1"
                           class="score-num-input"
                           id="num-${d.id}"
                           placeholder="—"
                           value="${isScored ? val.toFixed(1) : ''}"
                           aria-label="${displayName} numeric score"
                           oninput="onNumericInput('${d.id}', this.value)"
                           onblur="onNumericBlur('${d.id}')">
                    <button type="button" class="clear-score-btn" id="clear-${d.id}"
                            onclick="clearDescriptorScore('${d.id}')"
                            title="${t('clearScore')}"
                            style="visibility: ${isScored ? 'visible' : 'hidden'};">✕</button>
                </div>
            </div>
            <div class="scale-labels">
                <span>1.0</span>
                <span>5.5</span>
                <span>10.0</span>
            </div>
            <div class="score-error-msg" id="err-${d.id}"></div>
        `;

        container.appendChild(div);
    });
}

function validateScoreValue(raw) {
    const trimmed = String(raw).trim();
    if (trimmed === '') return { valid: true, empty: true, value: null };

    const num = Number(trimmed);
    if (!Number.isFinite(num) || num < 1.0 || num > 10.0) {
        return { valid: false, empty: false, value: null };
    }
    const scaled = num * 10;
    if (Math.abs(Math.round(scaled) - scaled) > 1e-7) {
        return { valid: false, empty: false, value: null };
    }
    return { valid: true, empty: false, value: Math.round(scaled) / 10 };
}

function applyScoreToDOM(id, value) {
    const card = document.getElementById(`card-${id}`);
    const badge = document.getElementById(`val-badge-${id}`);
    const anchorChip = document.getElementById(`anchor-chip-${id}`);
    const slider = document.getElementById(`slider-${id}`);
    const numInput = document.getElementById(`num-${id}`);
    const clearBtn = document.getElementById(`clear-${id}`);
    const errEl = document.getElementById(`err-${id}`);

    const isScored = typeof value === 'number' && !isNaN(value);

    if (card) {
        card.classList.toggle('is-scored', isScored);
        card.classList.toggle('is-unscored', !isScored);
    }
    if (badge) {
        badge.textContent = isScored ? value.toFixed(1) : t('unscored');
        badge.classList.toggle('is-scored-val', isScored);
        badge.classList.toggle('is-unscored-val', !isScored);
    }
    if (anchorChip) anchorChip.textContent = isScored ? getAnchorLabel(value) : '';
    if (slider && isScored) slider.value = value.toFixed(1);
    if (numInput) numInput.classList.remove('is-invalid');
    if (clearBtn) clearBtn.style.visibility = isScored ? 'visible' : 'hidden';
    if (errEl) errEl.textContent = '';
}

function syncLiveDashboardIfOpen() {
    if (window.currentQBAData && document.getElementById('results').classList.contains('show')) {
        window.currentQBAData.scores = { ...scores };
        renderDashboard(window.currentQBAData);
    }
}

function onSliderInput(id, rawVal) {
    const res = validateScoreValue(rawVal);
    if (!res.valid || res.empty) return;
    scores[id] = res.value;
    const numInput = document.getElementById(`num-${id}`);
    if (numInput) numInput.value = res.value.toFixed(1);
    applyScoreToDOM(id, res.value);
    updateProgress();
    syncLiveDashboardIfOpen();
}

function onNumericInput(id, rawVal) {
    const numInput = document.getElementById(`num-${id}`);
    const errEl = document.getElementById(`err-${id}`);
    const res = validateScoreValue(rawVal);

    if (!res.valid) {
        if (numInput) numInput.classList.add('is-invalid');
        if (errEl) errEl.textContent = t('validationRangeError');
        return;
    }

    if (res.empty) {
        scores[id] = null;
        applyScoreToDOM(id, null);
        updateProgress();
        syncLiveDashboardIfOpen();
        return;
    }

    scores[id] = res.value;
    applyScoreToDOM(id, res.value);
    updateProgress();
    syncLiveDashboardIfOpen();
}

function onNumericBlur(id) {
    const numInput = document.getElementById(`num-${id}`);
    if (!numInput) return;
    const res = validateScoreValue(numInput.value);
    if (res.valid && !res.empty) {
        numInput.value = res.value.toFixed(1);
    }
}

function clearDescriptorScore(id) {
    scores[id] = null;
    const numInput = document.getElementById(`num-${id}`);
    if (numInput) numInput.value = '';
    applyScoreToDOM(id, null);
    updateProgress();
    syncLiveDashboardIfOpen();
}

function updateProgress() {
    const total = descriptorList.length;
    const scoredCount = descriptorList.filter(d => typeof scores[d.id] === 'number' && !isNaN(scores[d.id])).length;
    const pct = total > 0 ? Math.round((scoredCount / total) * 100) : 0;

    const countEl = document.getElementById('progressCount');
    const fillEl = document.getElementById('progressFill');
    if (countEl) countEl.textContent = `${scoredCount} / ${total} ${t('descriptorsScored')} (${pct}%)`;
    if (fillEl) fillEl.style.width = `${pct}%`;
}

function reshuffleDescriptors() {
    shuffleArray(descriptorList);
    renderDescriptors();
}

function editIndicatorName(index) {
    const d = descriptorList[index];
    const currentName = getDescriptorDisplayName(d);
    const promptMsg = currentLanguage === 'id' ? 'Masukkan nama deskriptor:' : 'Enter descriptor name:';
    const newName = prompt(promptMsg, currentName);
    if (!newName || !newName.trim() || newName.trim() === currentName) return;

    d.name = newName.trim();
    d.edited = true;
    renderDescriptors();
    syncLiveDashboardIfOpen();
}

function openDescriptorModal(id) {
    const d = descriptorList.find(item => item.id === id);
    if (!d) return;

    document.getElementById('descModalTitle').textContent = t('modalDefTitle');
    document.getElementById('descModalBody').innerHTML = `
        <div class="desc-info-block"><label>${t('modalDefEn')}</label><p><strong>${d.name}</strong></p></div>
        <div class="desc-info-block"><label>${t('modalDefId')}</label><p><strong>${d.nameId || d.name}</strong></p></div>
        <div class="desc-info-block"><label>${t('modalOpDefId')}</label><p>${d.defId || '—'}</p></div>
        <div class="desc-info-block"><label>${t('modalOpDefEn')}</label><p>${d.defEn || '—'}</p></div>
        <div class="desc-info-block"><label>${t('modalObsGuide')}</label><p>${currentLanguage === 'id' ? (d.instructionId || d.instructionEn) : (d.instructionEn || d.instructionId)}</p></div>
        <div class="desc-info-block">
            <label>${t('modalCategory')}</label>
            <div class="cat-selector-group">
                <button type="button" class="cat-select-btn ${d.category === 'positive' ? 'active' : ''}" onclick="setDescriptorCategory('${d.id}', 'positive')">${t('catPositive')}</button>
                <button type="button" class="cat-select-btn ${d.category === 'negative' ? 'active' : ''}" onclick="setDescriptorCategory('${d.id}', 'negative')">${t('catNegative')}</button>
                <button type="button" class="cat-select-btn ${d.category === 'context-dependent' ? 'active' : ''}" onclick="setDescriptorCategory('${d.id}', 'context-dependent')">${t('catContext')}</button>
            </div>
        </div>
    `;

    document.getElementById('descriptorModal').classList.add('show');
    document.body.style.overflow = 'hidden';
}

function setDescriptorCategory(id, category) {
    const d = descriptorList.find(item => item.id === id);
    if (!d) return;
    d.category = category;
    openDescriptorModal(id);
    renderDescriptors();
    syncLiveDashboardIfOpen();
}

function closeDescriptorModal() {
    document.getElementById('descriptorModal').classList.remove('show');
    document.body.style.overflow = 'auto';
}

function collectMetadata() {
    return {
        observer: document.getElementById('observer').value.trim(),
        obsDate: document.getElementById('obsDate').value,
        obsStartTime: document.getElementById('obsStartTime').value,
        duration: document.getElementById('duration').value,
        species: document.getElementById('species').value.trim(),
        commonName: document.getElementById('commonName').value.trim(),
        animalId: document.getElementById('animalId').value.trim(),
        enclosure: document.getElementById('enclosure').value.trim(),
        context: document.getElementById('context').value,
        envConditions: document.getElementById('envConditions').value.trim(),
        notes: document.getElementById('notes').value.trim()
    };
}

function applyMetadataToForm(m) {
    document.getElementById('observer').value = m.observer || '';
    document.getElementById('obsDate').value = m.obsDate || '';
    document.getElementById('obsStartTime').value = m.obsStartTime || '';
    document.getElementById('duration').value = m.duration || '';
    document.getElementById('species').value = m.species || '';
    document.getElementById('commonName').value = m.commonName || '';
    document.getElementById('animalId').value = m.animalId || '';
    document.getElementById('enclosure').value = m.enclosure || '';
    document.getElementById('context').value = m.context || 'Baseline';
    document.getElementById('envConditions').value = m.envConditions || '';
    document.getElementById('notes').value = m.notes || '';
}

function renderDraftStatus() {
    const statusEl = document.getElementById('draftStatus');
    if (!statusEl) return;
    if (!lastDraftAction) {
        statusEl.textContent = '';
        return;
    }
    if (lastDraftAction.type === 'saved') {
        statusEl.textContent = `${t('draftSavedMsg')} (${lastDraftAction.time})`;
    } else if (lastDraftAction.type === 'loaded') {
        const msg = currentLanguage === 'id' ? 'Draf dimuat' : 'Draft loaded';
        statusEl.textContent = `${msg} (${lastDraftAction.time})`;
    }
}

function generateUniqueId() {
    return 'qba_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6);
}

async function saveDraft() {
    const nowISO = new Date().toISOString();
    const categories = {};
    descriptorList.forEach(d => { categories[d.id] = d.category; });

    const id = editingRecordId || generateUniqueId();
    const createdAt = editingCreatedAt || nowISO;

    const draftRecord = {
        id,
        status: 'draft',
        createdAt,
        lastModifiedAt: nowISO,
        metadata: collectMetadata(),
        scores: { ...scores },
        categories
    };

    try {
        await dbPut(STORE_ASSESSMENTS, draftRecord);
        editingRecordId = id;
        editingCreatedAt = createdAt;
        await refreshCaches();
        renderEditingBanner();
        lastDraftAction = { type: 'saved', time: new Date().toLocaleString() };
        renderDraftStatus();
    } catch (e) {
        console.error('Failed to save draft to IndexedDB:', e);
    }
}

function resetForm() {
    const msg = currentLanguage === 'id'
        ? 'Yakin ingin memulai penilaian baru? Isian yang belum disimpan akan dihapus.'
        : 'Start a new assessment? Unsaved form entries will be cleared.';
    if (!confirm(msg)) return;

    editingRecordId = null;
    editingCreatedAt = null;
    renderEditingBanner();

    applyMetadataToForm({ obsDate: new Date().toISOString().slice(0, 10), context: 'Baseline' });
    descriptorList.forEach(d => { scores[d.id] = null; });
    renderDescriptors();
    updateProgress();

    lastDraftAction = null;
    renderDraftStatus();
    document.getElementById('capture-area').style.display = 'none';
    document.getElementById('summary').classList.remove('show');
    document.getElementById('results').classList.remove('show');
    window.currentQBAData = null;
}

async function submitQBA() {
    const invalidInputs = document.querySelectorAll('.score-num-input.is-invalid');
    if (invalidInputs.length > 0) {
        alert(t('validationRangeError'));
        invalidInputs[0].focus();
        return;
    }

    const meta = collectMetadata();
    const durationNum = Number(meta.duration);

    if (!meta.observer || !meta.obsDate || !meta.obsStartTime || !meta.species || !meta.animalId || !Number.isFinite(durationNum) || durationNum <= 0) {
        alert(t('validationMetaError'));
        return;
    }

    const scoredDescriptors = descriptorList.filter(d => typeof scores[d.id] === 'number' && !isNaN(scores[d.id]));
    if (scoredDescriptors.length === 0) {
        alert(currentLanguage === 'id'
            ? 'Mohon beri skor minimal satu deskriptor sebelum mengirim.'
            : 'Please score at least one descriptor before submitting.');
        return;
    }

    if (scoredDescriptors.length < descriptorList.length) {
        const msg = currentLanguage === 'id'
            ? `${descriptorList.length - scoredDescriptors.length} deskriptor belum diberi skor. Deskriptor kosong tidak akan dihitung sebagai nol dan akan dikecualikan dari rata-rata. Lanjutkan simpan sebagai Selesai?`
            : `${descriptorList.length - scoredDescriptors.length} descriptors are still unscored. Unscored descriptors will NOT be treated as zero and will be excluded from averages. Save as Completed?`;
        if (!confirm(msg)) return;
    }

    const nowISO = new Date().toISOString();
    const categories = {};
    descriptorList.forEach(d => { categories[d.id] = d.category; });

    const id = editingRecordId || generateUniqueId();
    const createdAt = editingCreatedAt || nowISO;

    const record = {
        id,
        status: 'completed',
        createdAt,
        lastModifiedAt: nowISO,
        metadata: {
            ...meta,
            duration: durationNum
        },
        scores: { ...scores },
        categories
    };

    await dbPut(STORE_ASSESSMENTS, record);
    editingRecordId = id;
    editingCreatedAt = createdAt;
    await refreshCaches();
    renderEditingBanner();

    window.currentQBAData = record;
    renderDashboard(record);
    document.getElementById('capture-area').scrollIntoView({ behavior: 'smooth', block: 'nearest' });
}

function computeSummaryStats(scoreMap, customCategories = null) {
    const cats = { positive: [], negative: [], contextDependent: [] };
    const quads = { PC: [], PA: [], NC: [], NA: [] };
    let scoredCount = 0;

    descriptorList.forEach(d => {
        const sc = scoreMap[d.id];
        if (typeof sc !== 'number' || isNaN(sc)) return;
        scoredCount++;

        const cat = (customCategories && customCategories[d.id]) || d.category;
        if (cat === 'positive') cats.positive.push(sc);
        else if (cat === 'negative') cats.negative.push(sc);
        else cats.contextDependent.push(sc);

        if (d.quadrant && quads[d.quadrant]) quads[d.quadrant].push(sc);
    });

    const mean = (arr) => arr.length > 0 ? arr.reduce((a, b) => a + b, 0) / arr.length : null;

    return {
        scoredCount,
        totalCount: descriptorList.length,
        positive: { avg: mean(cats.positive), count: cats.positive.length },
        negative: { avg: mean(cats.negative), count: cats.negative.length },
        contextDependent: { avg: mean(cats.contextDependent), count: cats.contextDependent.length },
        quadrants: {
            PC: { avg: mean(quads.PC), count: quads.PC.length },
            PA: { avg: mean(quads.PA), count: quads.PA.length },
            NC: { avg: mean(quads.NC), count: quads.NC.length },
            NA: { avg: mean(quads.NA), count: quads.NA.length }
        }
    };
}

function generateAutomaticInterpretation(scoreMap, stats) {
    const scoredItems = descriptorList
        .map(d => ({ d, score: scoreMap[d.id] }))
        .filter(item => typeof item.score === 'number' && !isNaN(item.score))
        .sort((a, b) => b.score - a.score);

    if (scoredItems.length === 0) {
        return currentLanguage === 'id' ? 'Belum ada skor deskriptor untuk dirangkum.' : 'No descriptor scores recorded yet.';
    }

    const topCount = scoredItems.length <= 3 ? 1 : 2;
    const topItems = scoredItems.slice(0, topCount);
    const topIds = new Set(topItems.map(i => i.d.id));
    const remaining = scoredItems.filter(i => !topIds.has(i.d.id));
    const bottomCount = remaining.length <= 2 ? Math.min(1, remaining.length) : 2;
    const bottomItems = remaining.slice(-bottomCount).reverse();

    const fmtList = (items) => items.map(i => `${getDescriptorDisplayName(i.d)} (${i.score.toFixed(1)})`).join(currentLanguage === 'id' ? ' dan ' : ' and ');

    if (currentLanguage === 'id') {
        let text = `Selama periode pengamatan, hewan menunjukkan ekspresi paling menonjol pada ${fmtList(topItems)}. `;
        if (bottomItems.length > 0) {
            text += `Sebaliknya, ekspresi paling rendah tercatat pada ${fmtList(bottomItems)}. `;
        }
        const catParts = [];
        if (stats.positive.count > 0) catParts.push(`deskriptor positif rata-rata ${stats.positive.avg.toFixed(1)} (n=${stats.positive.count})`);
        if (stats.negative.count > 0) catParts.push(`deskriptor negatif rata-rata ${stats.negative.avg.toFixed(1)} (n=${stats.negative.count})`);
        if (stats.contextDependent.count > 0) catParts.push(`deskriptor bergantung konteks rata-rata ${stats.contextDependent.avg.toFixed(1)} (n=${stats.contextDependent.count})`);
        if (catParts.length > 0) text += `Secara ringkas: ${catParts.join('; ')}. `;
        text += 'Ringkasan ini bersifat deskriptif dan perlu ditafsirkan bersama konteks pengamatan serta indikator kesejahteraan lainnya.';
        return text;
    }

    let text = `During this observation period, the animal demonstrated the strongest expressive qualities for ${fmtList(topItems)}. `;
    if (bottomItems.length > 0) {
        text += `Comparatively lower scores were recorded for ${fmtList(bottomItems)}. `;
    }
    const catParts = [];
    if (stats.positive.count > 0) catParts.push(`positive descriptors averaged ${stats.positive.avg.toFixed(1)} (n=${stats.positive.count})`);
    if (stats.negative.count > 0) catParts.push(`negative descriptors averaged ${stats.negative.avg.toFixed(1)} (n=${stats.negative.count})`);
    if (stats.contextDependent.count > 0) catParts.push(`context-dependent descriptors averaged ${stats.contextDependent.avg.toFixed(1)} (n=${stats.contextDependent.count})`);
    if (catParts.length > 0) text += `Descriptive category averages: ${catParts.join('; ')}. `;
    text += 'These observations reflect expressive demeanour during the session and should be interpreted alongside contextual and other welfare indicators.';
    return text;
}

function renderDashboard(data) {
    const captureArea = document.getElementById('capture-area');
    captureArea.style.display = 'block';

    const stats = computeSummaryStats(data.scores, data.categories || null);
    const m = data.metadata || {};

    const summaryDiv = document.getElementById('summary');
    summaryDiv.innerHTML = `
        <h3>${t('dashboardTitle')} <span class="status-pill ${data.status || 'completed'}">${data.status || 'completed'}</span></h3>
        <div class="dashboard-meta-grid">
            <div class="dash-meta-card"><div class="lbl">${t('species')}</div><div class="val">${m.species}${m.commonName ? ` (${m.commonName})` : ''}</div></div>
            <div class="dash-meta-card"><div class="lbl">${t('individualId')}</div><div class="val">${m.animalId}</div></div>
            <div class="dash-meta-card"><div class="lbl">${t('observer')}</div><div class="val">${m.observer}</div></div>
            <div class="dash-meta-card"><div class="lbl">${t('obsDate')} / ${t('duration')}</div><div class="val">${m.obsDate} (${m.duration} min)</div></div>
            <div class="dash-meta-card"><div class="lbl">${t('context')}</div><div class="val">${m.context}</div></div>
            <div class="dash-meta-card"><div class="lbl">${currentLanguage === 'id' ? 'Deskriptor Dinilai' : 'Completed Descriptors'}</div><div class="val">${stats.scoredCount} / ${stats.totalCount}</div></div>
        </div>
    `;
    summaryDiv.classList.add('show');

    const fmtCat = (c) => c.count > 0 ? c.avg.toFixed(1) : '—';
    const interpText = generateAutomaticInterpretation(data.scores, stats);

    const resultsDiv = document.getElementById('results');
    resultsDiv.innerHTML = `
        <h3>${t('catSummaryTitle')}</h3>
        <div class="cat-summary-grid">
            <div class="cat-summary-card pos">
                <div class="cat-summary-title">${t('catPositive')}</div>
                <div class="cat-summary-val">${fmtCat(stats.positive)}</div>
                <div class="cat-summary-n">n = ${stats.positive.count} ${stats.positive.count === 0 ? `(${t('noValidScores')})` : ''}</div>
            </div>
            <div class="cat-summary-card neg">
                <div class="cat-summary-title">${t('catNegative')}</div>
                <div class="cat-summary-val">${fmtCat(stats.negative)}</div>
                <div class="cat-summary-n">n = ${stats.negative.count} ${stats.negative.count === 0 ? `(${t('noValidScores')})` : ''}</div>
            </div>
            <div class="cat-summary-card ctx">
                <div class="cat-summary-title">${t('catContext')}</div>
                <div class="cat-summary-val">${fmtCat(stats.contextDependent)}</div>
                <div class="cat-summary-n">n = ${stats.contextDependent.count} ${stats.contextDependent.count === 0 ? `(${t('noValidScores')})` : ''}</div>
            </div>
        </div>
        <div class="cat-disclaimer">${t('catSummaryDisclaimer')}</div>

        <div class="interp-box">
            <h4>${t('autoInterpTitle')}</h4>
            <p>${interpText}</p>
        </div>

        <div class="dashboard-charts-grid">
            <div class="chart-card">
                <h4>${t('chartBarTitle')}</h4>
                <canvas id="barChartCanvas"></canvas>
            </div>
            <div class="chart-card">
                <h4>${t('chartRadarTitle')}</h4>
                <canvas id="radarChartCanvas"></canvas>
            </div>
            <div class="chart-card">
                <h4>${t('quadrantTitle')}</h4>
                <canvas id="quadrantCanvas"></canvas>
                <div class="method-box">
                    <strong>${t('quadrantMethodTitle')}:</strong> ${t('quadrantMethodText')}
                </div>
            </div>
        </div>

        <div class="dashboard-export-bar">
            <button type="button" class="download-btn" onclick="exportCurrentCSV()">${t('exportCsvBtn')}</button>
            <button type="button" class="download-btn" style="background:#0f766e;" onclick="exportCurrentPDF()">${t('exportPdfBtn')}</button>
            <button type="button" class="download-btn" style="background:#475569;" onclick="downloadResults()">${t('exportJpegBtn')}</button>
        </div>
    `;
    resultsDiv.classList.add('show');

    setTimeout(() => {
        drawHorizontalBarChart('barChartCanvas', descriptorList, data.scores, currentLanguage);
        drawRadarChart('radarChartCanvas', descriptorList, data.scores, currentLanguage);
        drawQuadrantPlot('quadrantCanvas', descriptorList, data.scores, stats.quadrants, currentLanguage);
    }, 60);
}

function exportCurrentCSV() {
    if (!window.currentQBAData) return;
    const m = window.currentQBAData.metadata || {};
    exportAssessmentsCSV([window.currentQBAData], descriptorList, computeSummaryStats, `QBA_${(m.animalId || 'record').replace(/[^a-z0-9_-]/gi, '_')}`);
}

function exportCurrentPDF() {
    if (!window.currentQBAData) return;
    const stats = computeSummaryStats(window.currentQBAData.scores, window.currentQBAData.categories || null);
    const interp = generateAutomaticInterpretation(window.currentQBAData.scores, stats);
    exportAssessmentPDFReport(window.currentQBAData, descriptorList, stats, interp, currentLanguage);
}

// History & Data Management
function getFilteredHistory() {
    const sp = (document.getElementById('filterSpecies')?.value || '').trim().toLowerCase();
    const aid = (document.getElementById('filterAnimalId')?.value || '').trim().toLowerCase();
    const dt = (document.getElementById('filterDate')?.value || '').trim();
    const obs = (document.getElementById('filterObserver')?.value || '').trim().toLowerCase();
    const st = document.getElementById('filterStatus')?.value || 'all';

    return [...assessmentsCache]
        .sort((a, b) => (b.lastModifiedAt || b.createdAt || '').localeCompare(a.lastModifiedAt || a.createdAt || ''))
        .filter(item => {
            const m = item.metadata || {};
            if (st !== 'all' && (item.status || 'completed') !== st) return false;
            if (sp && !(m.species || '').toLowerCase().includes(sp) && !(m.commonName || '').toLowerCase().includes(sp)) return false;
            if (aid && !(m.animalId || '').toLowerCase().includes(aid)) return false;
            if (dt && m.obsDate !== dt) return false;
            if (obs && !(m.observer || '').toLowerCase().includes(obs)) return false;
            return true;
        });
}

function clearHistoryFilters() {
    document.getElementById('filterSpecies').value = '';
    document.getElementById('filterAnimalId').value = '';
    document.getElementById('filterDate').value = '';
    document.getElementById('filterObserver').value = '';
    document.getElementById('filterStatus').value = 'all';
    renderHistoryTab();
}

function toggleHistorySelect(id, checked) {
    if (checked) selectedHistoryIds.add(id);
    else selectedHistoryIds.delete(id);
}

function loadHistorySession(id) {
    const item = assessmentsCache.find(x => x.id === id);
    if (!item) return;

    editingRecordId = item.id;
    editingCreatedAt = item.createdAt;
    renderEditingBanner();

    applyMetadataToForm(item.metadata || {});
    if (item.categories) {
        descriptorList.forEach(d => {
            if (item.categories[d.id]) d.category = item.categories[d.id];
        });
    }
    descriptorList.forEach(d => {
        const v = item.scores ? item.scores[d.id] : null;
        scores[d.id] = (typeof v === 'number' && !isNaN(v)) ? v : null;
    });

    window.currentQBAData = { ...item };
    switchTab('assessment');
    renderDescriptors();
    updateProgress();
    renderDashboard(window.currentQBAData);
}

function duplicateTemplate(id) {
    const item = assessmentsCache.find(x => x.id === id);
    if (!item) return;

    editingRecordId = null;
    editingCreatedAt = null;
    renderEditingBanner();

    const m = item.metadata || {};
    applyMetadataToForm({
        observer: m.observer || '',
        obsDate: new Date().toISOString().slice(0, 10),
        obsStartTime: '',
        duration: m.duration || '',
        species: m.species || '',
        commonName: m.commonName || '',
        animalId: m.animalId || '',
        enclosure: m.enclosure || '',
        context: m.context || 'Baseline',
        envConditions: '',
        notes: ''
    });

    descriptorList.forEach(d => { scores[d.id] = null; });
    switchTab('assessment');
    renderDescriptors();
    updateProgress();
    document.getElementById('capture-area').style.display = 'none';
    window.currentQBAData = null;
}

async function deleteHistorySession(id) {
    const msg = currentLanguage === 'id' ? 'Hapus rekaman penilaian ini secara permanen?' : 'Permanently delete this assessment record?';
    if (!confirm(msg)) return;
    await dbDelete(STORE_ASSESSMENTS, id);
    selectedHistoryIds.delete(id);
    if (editingRecordId === id) cancelEditingMode();
    await refreshCaches();
    renderHistoryTab();
}

function renderHistoryTab() {
    const filtered = getFilteredHistory();
    const listEl = document.getElementById('historyList');

    if (filtered.length === 0) {
        listEl.innerHTML = `<div class="note">${t('noHistoryMsg')}</div>`;
    } else {
        listEl.innerHTML = filtered.map(item => {
            const m = item.metadata || {};
            const st = item.status || 'completed';
            const scoredCount = Object.values(item.scores || {}).filter(v => typeof v === 'number' && !isNaN(v)).length;
            const checked = selectedHistoryIds.has(item.id) ? 'checked' : '';
            const modDate = item.lastModifiedAt ? new Date(item.lastModifiedAt).toLocaleString() : '';
            return `
                <div class="history-item">
                    <div class="history-item-left">
                        <input type="checkbox" ${checked} onchange="toggleHistorySelect('${item.id}', this.checked)" aria-label="Select session">
                        <div>
                            <div class="history-item-title">
                                ${m.species || '—'} — ${m.animalId || '—'} (${m.context || 'Baseline'})
                                <span class="status-pill ${st}">${st}</span>
                            </div>
                            <div class="history-item-meta">
                                ${m.obsDate || ''} ${m.obsStartTime || ''} | ${m.duration || '?'} min | ${m.observer || '—'} | ${scoredCount}/${descriptorList.length} scored
                                ${modDate ? `<br><small>ID: ${item.id} • Modified: ${modDate}</small>` : ''}
                            </div>
                        </div>
                    </div>
                    <div class="history-item-actions">
                        <button type="button" class="btn-outline-sm" onclick="loadHistorySession('${item.id}')">${currentLanguage === 'id' ? 'Edit / Lihat' : 'Edit / View'}</button>
                        <button type="button" class="btn-outline-sm" onclick="duplicateTemplate('${item.id}')">${currentLanguage === 'id' ? 'Duplikasi Templat' : 'Duplicate Template'}</button>
                        <button type="button" class="btn-outline-sm" style="color:#dc2626; border-color:#fca5a5;" onclick="deleteHistorySession('${item.id}')">${t('deleteBtn')}</button>
                    </div>
                </div>
            `;
        }).join('');
    }

    const selectorEl = document.getElementById('trendDescriptorSelector');
    selectorEl.innerHTML = descriptorList.map(d => {
        const active = selectedTrendDescriptors.includes(d.id) ? 'active' : '';
        return `<button type="button" class="trend-chip ${active}" onclick="toggleTrendDescriptor('${d.id}')">${getDescriptorDisplayName(d)}</button>`;
    }).join('');

    const chrono = [...filtered].sort((a, b) => {
        const da = `${a.metadata?.obsDate || ''} ${a.metadata?.obsStartTime || ''}`;
        const db = `${b.metadata?.obsDate || ''} ${b.metadata?.obsStartTime || ''}`;
        return da.localeCompare(db);
    });

    setTimeout(() => {
        drawHistoryTrendChart('historyTrendCanvas', chrono, selectedTrendDescriptors, descriptorList, currentLanguage);
    }, 40);
}

function toggleTrendDescriptor(id) {
    if (selectedTrendDescriptors.includes(id)) {
        if (selectedTrendDescriptors.length > 1) {
            selectedTrendDescriptors = selectedTrendDescriptors.filter(x => x !== id);
        }
    } else {
        if (selectedTrendDescriptors.length >= 6) selectedTrendDescriptors.shift();
        selectedTrendDescriptors.push(id);
    }
    renderHistoryTab();
}

function handleExportFilteredCSV() {
    const filtered = getFilteredHistory();
    if (filtered.length === 0) {
        alert(currentLanguage === 'id' ? 'Tidak ada rekaman untuk diekspor.' : 'No matching records to export.');
        return;
    }
    exportAssessmentsCSV(filtered, descriptorList, computeSummaryStats, 'QBA_History_Export');
}

async function handleExportJSONBackup() {
    const res = await exportCompleteJSONBackup();
    alert(currentLanguage === 'id'
        ? `Cadangan JSON diekspor (${res.assessmentsCount} penilaian, ${res.calibrationCount} sesi kalibrasi).`
        : `JSON backup exported (${res.assessmentsCount} assessments, ${res.calibrationCount} calibration sessions).`);
}

function handleImportJSONBackup(event) {
    const file = event.target.files[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = async (e) => {
        try {
            const parsed = JSON.parse(e.target.result);
            const validation = validateImportedBackup(parsed);
            if (!validation.valid) {
                alert('Import failed: ' + validation.error);
                return;
            }

            const existingIds = new Set(assessmentsCache.map(a => a.id));
            const duplicates = validation.assessments.filter(a => existingIds.has(a.id));

            let overwriteDuplicates = false;
            if (duplicates.length > 0) {
                const msg = currentLanguage === 'id'
                    ? `Ditemukan ${duplicates.length} ID penilaian yang sudah ada. Klik OK untuk menimpa rekaman yang ada, atau Batal untuk melewati duplikat dan hanya mengimpor rekaman baru.`
                    : `Found ${duplicates.length} assessment ID(s) that already exist. Click OK to overwrite existing records, or Cancel to skip duplicates and import only new records.`;
                overwriteDuplicates = confirm(msg);
            }

            let importedCount = 0;
            for (const a of validation.assessments) {
                if (!existingIds.has(a.id) || overwriteDuplicates) {
                    await dbPut(STORE_ASSESSMENTS, a);
                    importedCount++;
                }
            }

            for (const c of validation.calibrationSessions) {
                await dbPut(STORE_CALIBRATION, c);
            }

            await refreshCaches();
            renderHistoryTab();
            alert(currentLanguage === 'id'
                ? `Berhasil mengimpor ${importedCount} penilaian dan ${validation.calibrationSessions.length} sesi kalibrasi.`
                : `Successfully imported ${importedCount} assessment(s) and ${validation.calibrationSessions.length} calibration session(s).`);
        } catch (err) {
            alert('Invalid JSON file: ' + err.message);
        } finally {
            event.target.value = '';
        }
    };
    reader.readAsText(file);
}

function compareSelectedSessions() {
    const sessions = assessmentsCache.filter(x => selectedHistoryIds.has(x.id));
    if (sessions.length < 2) {
        alert(currentLanguage === 'id' ? 'Pilih minimal 2 sesi untuk dibandingkan.' : 'Please select at least 2 sessions to compare.');
        return;
    }
    renderComparisonTable(sessions, currentLanguage === 'id' ? 'Perbandingan Sesi Terpilih' : 'Selected Sessions Comparison');
}

function compareByPreset(preset) {
    const filtered = getFilteredHistory();
    let sessions = [];
    let title = '';

    if (preset === 'enrichment') {
        title = currentLanguage === 'id' ? 'Perbandingan Pra vs Pasca Pengayaan' : 'Pre-Enrichment vs Post-Enrichment Comparison';
        sessions = filtered.filter(s => ['Pre-Enrichment', 'Post-Enrichment', 'Enrichment'].includes(s.metadata?.context));
    } else if (preset === 'timeofday') {
        title = currentLanguage === 'id' ? 'Perbandingan Pagi (<12:00) vs Sore (≥12:00)' : 'Morning (<12:00) vs Afternoon (≥12:00) Comparison';
        const morning = filtered.find(s => (s.metadata?.obsStartTime || '12:00') < '12:00');
        const afternoon = filtered.find(s => (s.metadata?.obsStartTime || '00:00') >= '12:00');
        sessions = [morning, afternoon].filter(Boolean);
    } else if (preset === 'husbandry') {
        title = currentLanguage === 'id' ? 'Perbandingan Kondisi Pemeliharaan / Konteks' : 'Husbandry Conditions / Context Comparison';
        const seen = new Set();
        sessions = filtered.filter(s => {
            const c = s.metadata?.context || 'Baseline';
            if (seen.has(c)) return false;
            seen.add(c);
            return true;
        });
    } else if (preset === 'periods') {
        title = currentLanguage === 'id' ? 'Perbandingan Periode Pengamatan' : 'Observation Periods Comparison';
        sessions = filtered.slice(0, 4);
    }

    if (sessions.length < 2) {
        alert(currentLanguage === 'id' ? 'Dibutuhkan minimal 2 sesi yang sesuai.' : 'At least 2 matching sessions are required.');
        return;
    }
    renderComparisonTable(sessions, title);
}

function renderComparisonTable(sessions, title) {
    const panel = document.getElementById('comparisonOutput');
    panel.style.display = 'block';

    const matchingDescriptors = descriptorList.filter(d => {
        const count = sessions.filter(s => typeof s.scores?.[d.id] === 'number' && !isNaN(s.scores[d.id])).length;
        return count >= 2;
    });

    const headers = sessions.map(s => {
        const m = s.metadata || {};
        return `<th>${m.obsDate || ''} ${m.obsStartTime || ''}<br><small>${m.context || ''} • ${m.animalId || ''}</small></th>`;
    }).join('');

    const rows = matchingDescriptors.map(d => {
        const vals = sessions.map(s => {
            const v = s.scores?.[d.id];
            return (typeof v === 'number' && !isNaN(v)) ? v : null;
        });
        const validNums = vals.filter(v => v !== null);
        const diff = validNums.length >= 2 ? (Math.max(...validNums) - Math.min(...validNums)).toFixed(1) : '—';
        const cells = vals.map(v => `<td>${v !== null ? `<strong>${v.toFixed(1)}</strong>` : '—'}</td>`).join('');
        return `<tr><td><strong>${getDescriptorDisplayName(d)}</strong></td>${cells}<td>${diff}</td></tr>`;
    }).join('');

    panel.innerHTML = `
        <div style="display:flex; justify-content:space-between; align-items:center;">
            <h4 style="margin:0;">${title}</h4>
            <button type="button" class="btn-outline-sm" onclick="document.getElementById('comparisonOutput').style.display='none'">✕</button>
        </div>
        ${matchingDescriptors.length === 0
            ? `<p class="field-hint">${currentLanguage === 'id' ? 'Tidak ada deskriptor yang sama-sama dinilai.' : 'No matching scored descriptors found across compared sessions.'}</p>`
            : `<table class="comparison-table">
                <thead><tr><th>${currentLanguage === 'id' ? 'Deskriptor' : 'Descriptor'}</th>${headers}<th>${currentLanguage === 'id' ? 'Rentang' : 'Diff'}</th></tr></thead>
                <tbody>${rows}</tbody>
               </table>`
        }
    `;
    panel.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
}

// Tab 3: Assessor Calibration Module
async function createCalibrationSession() {
    const materialRef = document.getElementById('calMaterialRef').value.trim();
    const species = document.getElementById('calSpecies').value.trim();
    const animalId = document.getElementById('calAnimalId').value.trim();

    if (!materialRef || !species || !animalId) {
        alert(currentLanguage === 'id'
            ? 'Mohon isi Referensi Materi, Spesies, dan ID Individu.'
            : 'Please fill in Material Reference, Species, and Individual ID.');
        return;
    }

    const session = {
        sessionId: 'cal_' + Date.now(),
        materialRef,
        species,
        animalId,
        createdAt: new Date().toISOString(),
        raters: []
    };

    await dbPut(STORE_CALIBRATION, session);
    activeCalibrationId = session.sessionId;
    document.getElementById('calMaterialRef').value = '';
    await refreshCaches();
    renderCalibrationTab();
}

function selectCalibrationSession(sessionId) {
    activeCalibrationId = sessionId;
    renderCalibrationTab();
}

async function addCalibrationRaterFromForm() {
    const session = calibrationCache.find(c => c.sessionId === activeCalibrationId);
    if (!session) return;

    const assessorName = document.getElementById('calAssessorInput').value.trim() || document.getElementById('observer').value.trim();
    if (!assessorName) {
        alert(currentLanguage === 'id' ? 'Masukkan nama pengamat terlebih dahulu.' : 'Please enter an assessor name.');
        return;
    }

    const scoredCount = descriptorList.filter(d => typeof scores[d.id] === 'number' && !isNaN(scores[d.id])).length;
    if (scoredCount === 0) {
        alert(currentLanguage === 'id'
            ? 'Beri skor pada tab Penilaian terlebih dahulu sebelum merekam entri pengamat.'
            : 'Please enter descriptor scores on the Assessment tab first before recording an assessor entry.');
        return;
    }

    const existingIdx = session.raters.findIndex(r => r.assessorName.toLowerCase() === assessorName.toLowerCase());
    if (existingIdx >= 0) {
        const msg = currentLanguage === 'id'
            ? `Pengamat "${assessorName}" sudah ada di sesi ini. Timpa skornya?`
            : `Assessor "${assessorName}" already exists in this session. Overwrite their scores?`;
        if (!confirm(msg)) return;
        session.raters[existingIdx].scores = { ...scores };
        session.raters[existingIdx].timestamp = new Date().toISOString();
    } else {
        session.raters.push({
            raterId: 'rater_' + Date.now(),
            assessorName,
            timestamp: new Date().toISOString(),
            scores: { ...scores }
        });
    }

    await dbPut(STORE_CALIBRATION, session);
    document.getElementById('calAssessorInput').value = '';
    await refreshCaches();
    renderCalibrationTab();
}

async function deleteCalibrationSession(sessionId) {
    if (!confirm(currentLanguage === 'id' ? 'Hapus sesi kalibrasi ini?' : 'Delete this calibration session?')) return;
    await dbDelete(STORE_CALIBRATION, sessionId);
    if (activeCalibrationId === sessionId) activeCalibrationId = null;
    await refreshCaches();
    renderCalibrationTab();
}

function renderCalibrationTab() {
    const ws = document.getElementById('calibrationWorkspace');
    if (calibrationCache.length === 0) {
        ws.innerHTML = `<div class="note">${t('calNoSessions')}</div>`;
        return;
    }

    if (!activeCalibrationId || !calibrationCache.some(c => c.sessionId === activeCalibrationId)) {
        activeCalibrationId = calibrationCache[0].sessionId;
    }

    const session = calibrationCache.find(c => c.sessionId === activeCalibrationId);
    const options = calibrationCache.map(c =>
        `<option value="${c.sessionId}" ${c.sessionId === activeCalibrationId ? 'selected' : ''}>${c.materialRef} — ${c.species} (${c.animalId}) [${c.raters.length} assessors]</option>`
    ).join('');

    const raterHeaders = session.raters.map(r => `<th>${r.assessorName}</th>`).join('');

    const matrixRows = descriptorList.map(d => {
        const vals = session.raters.map(r => r.scores[d.id]).filter(v => typeof v === 'number' && !isNaN(v));
        const raterCells = session.raters.map(r => {
            const v = r.scores[d.id];
            return `<td>${(typeof v === 'number' && !isNaN(v)) ? v.toFixed(1) : '—'}</td>`;
        }).join('');

        let meanStr = '—', sdStr = '—', rangeStr = '—', spreadHtml = '—';
        if (vals.length > 0) {
            const mean = vals.reduce((a, b) => a + b, 0) / vals.length;
            const variance = vals.reduce((a, b) => a + Math.pow(b - mean, 2), 0) / vals.length;
            const sd = Math.sqrt(variance);
            const min = Math.min(...vals);
            const max = Math.max(...vals);
            const range = max - min;
            meanStr = mean.toFixed(1);
            sdStr = sd.toFixed(1);
            rangeStr = `${min.toFixed(1)}–${max.toFixed(1)} (${range.toFixed(1)})`;

            const leftPct = ((min - 1.0) / 9.0) * 100;
            const widthPct = Math.max(3, ((max - min) / 9.0) * 100);
            const meanPct = ((mean - 1.0) / 9.0) * 100;
            spreadHtml = `
                <div class="cal-spread-track" title="Min ${min.toFixed(1)} | Mean ${mean.toFixed(1)} | Max ${max.toFixed(1)}">
                    <div class="cal-spread-range" style="left:${leftPct}%; width:${widthPct}%;"></div>
                    <div class="cal-spread-mean" style="left:${meanPct}%;"></div>
                </div>
            `;
        }

        return `<tr>
            <td><strong>${getDescriptorDisplayName(d)}</strong></td>
            ${raterCells}
            <td>${vals.length}</td>
            <td><strong>${meanStr}</strong></td>
            <td>${sdStr}</td>
            <td>${rangeStr}</td>
            <td>${spreadHtml}</td>
        </tr>`;
    }).join('');

    ws.innerHTML = `
        <div class="cal-session-bar">
            <select onchange="selectCalibrationSession(this.value)" style="max-width:420px;">${options}</select>
            <div style="display:flex; gap:8px; flex-wrap:wrap;">
                <button type="button" class="btn-outline-sm" onclick="exportCalibrationCSV(calibrationCache.find(c=>c.sessionId==='${session.sessionId}'), descriptorList)">${t('calExportCsv')}</button>
                <button type="button" class="btn-outline-sm" onclick="exportCalibrationJSON(calibrationCache.find(c=>c.sessionId==='${session.sessionId}'))">${t('calExportJson')}</button>
                <button type="button" class="btn-outline-sm" style="color:#dc2626; border-color:#fca5a5;" onclick="deleteCalibrationSession('${session.sessionId}')">${t('deleteBtn')}</button>
            </div>
        </div>

        <div class="cal-session-bar" style="background:#eef2ff; border-color:#c7d2fe;">
            <input type="text" id="calAssessorInput" placeholder="${currentLanguage === 'id' ? 'Nama Pengamat (mis. Keeper Budi)' : 'Assessor Name (e.g., Keeper Alex)'}" style="max-width:280px;">
            <button type="button" class="btn-primary" style="padding:10px 16px;" onclick="addCalibrationRaterFromForm()">${t('calAddRater')}</button>
        </div>

        <div class="cal-matrix-wrap">
            ${session.raters.length === 0
                ? `<p class="field-hint">${currentLanguage === 'id' ? 'Belum ada entri pengamat. Beri skor pada tab Penilaian lalu klik tombol di atas.' : 'No assessor entries yet. Score descriptors on the Assessment tab and click the button above.'}</p>`
                : `<table class="comparison-table">
                    <thead>
                        <tr>
                            <th>Descriptor</th>
                            ${raterHeaders}
                            <th>n</th>
                            <th>Mean</th>
                            <th>SD</th>
                            <th>Min–Max (Range)</th>
                            <th>Visual Spread (1.0–10.0)</th>
                        </tr>
                    </thead>
                    <tbody>${matrixRows}</tbody>
                   </table>`
            }
        </div>
    `;
}

window.addEventListener('resize', () => {
    if (activeTab === 'assessment' && window.currentQBAData && document.getElementById('results').classList.contains('show')) {
        renderDashboard(window.currentQBAData);
    } else if (activeTab === 'history') {
        renderHistoryTab();
    }
});

function downloadResults() {
    const captureArea = document.getElementById('capture-area');
    const btns = document.querySelector('.dashboard-export-bar');
    if (btns) btns.style.display = 'none';

    html2canvas(captureArea, { scale: 2, backgroundColor: '#f8fafc' }).then(canvas => {
        if (btns) btns.style.display = 'flex';
        const m = window.currentQBAData.metadata;
        const link = document.createElement('a');
        link.download = `QBA_${m.species || 'species'}_${m.animalId || 'id'}_${m.obsDate || new Date().toISOString().split('T')[0]}.jpeg`;
        link.href = canvas.toDataURL('image/jpeg', 0.9);
        link.click();
    }).catch(err => {
        console.error('Error generating JPEG:', err);
        if (btns) btns.style.display = 'flex';
        alert('Failed to generate image. Please try again.');
    });
}

function showQBAInfo() {
    document.getElementById('qbaModal').classList.add('show');
    document.body.style.overflow = 'hidden';
}

function closeQBAInfo() {
    document.getElementById('qbaModal').classList.remove('show');
    document.body.style.overflow = 'auto';
}

document.getElementById('qbaModal').addEventListener('click', function (e) {
    if (e.target === this) closeQBAInfo();
});

document.getElementById('descriptorModal').addEventListener('click', function (e) {
    if (e.target === this) closeDescriptorModal();
});

async function refreshCaches() {
    try {
        assessmentsCache = await dbGetAll(STORE_ASSESSMENTS);
        calibrationCache = await dbGetAll(STORE_CALIBRATION);
    } catch (e) {
        console.error('Failed to refresh IndexedDB caches:', e);
    }
}

// Initialize on load
(async function init() {
    const dateInput = document.getElementById('obsDate');
    if (dateInput && !dateInput.value) {
        dateInput.value = new Date().toISOString().slice(0, 10);
    }
    try {
        await openQBADB();
        await migrateLegacyLocalStorage();
        await refreshCaches();
    } catch (e) {
        console.error('IndexedDB initialization error:', e);
    }
    updateUI();
})();
