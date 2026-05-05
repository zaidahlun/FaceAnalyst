// ============================================================
// Face Analyst · app.js
// Pipeline: gender → upload → face-api.js (landmark+age+gender+expr)
//           → scoring → report → PDF
// ============================================================

const MODEL_URL = 'https://cdn.jsdelivr.net/gh/justadudewhohacks/face-api.js@master/weights';

const state = {
  gender: null,    // 'male' | 'female'
  imageDataURL: null,
  detection: null,
};

// ---------- Step navigation ----------
const steps = ['gender', 'upload', 'loading', 'report'];
function showStep(name) {
  steps.forEach(s => {
    document.getElementById('step-' + s).classList.toggle('hidden', s !== name);
  });
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

// ---------- Gender ----------
document.querySelectorAll('.gender-card').forEach(btn => {
  btn.addEventListener('click', () => {
    state.gender = btn.dataset.gender;
    showStep('upload');
  });
});
document.getElementById('back-to-gender').addEventListener('click', () => showStep('gender'));
document.getElementById('restart').addEventListener('click', () => {
  state.gender = null; state.imageDataURL = null; state.detection = null;
  document.getElementById('file-input').value = '';
  showStep('gender');
});

// ---------- Upload ----------
const fileInput = document.getElementById('file-input');
const dropZone  = document.getElementById('drop-zone');
const uploadStatus = document.getElementById('upload-status');

['dragenter','dragover'].forEach(ev => dropZone.addEventListener(ev, e => { e.preventDefault(); dropZone.classList.add('drag'); }));
['dragleave','drop'].forEach(ev => dropZone.addEventListener(ev, e => { e.preventDefault(); dropZone.classList.remove('drag'); }));
dropZone.addEventListener('drop', e => {
  const f = e.dataTransfer.files?.[0]; if (f) handleFile(f);
});
fileInput.addEventListener('change', e => {
  const f = e.target.files?.[0]; if (f) handleFile(f);
});

function handleFile(file) {
  if (!file.type.startsWith('image/')) {
    showNotice({ type:'error', icon:'!', title:'Format Tidak Didukung',
      message:'Harap pilih file gambar (JPG/PNG).',
      actions:[{ label:'Mengerti', primary:true, onClick: hideNotice }]});
    return;
  }
  if (file.size > 10 * 1024 * 1024) {
    showNotice({ type:'error', icon:'!', title:'Ukuran Terlalu Besar',
      message:'Ukuran foto maksimal <b>10MB</b>. Silakan kompres atau pilih foto lain.',
      actions:[{ label:'Mengerti', primary:true, onClick: hideNotice }]});
    return;
  }
  uploadStatus.textContent = 'Membaca foto...';
  const reader = new FileReader();
  reader.onload = e => {
    state.imageDataURL = e.target.result;
    runAnalysis();
  };
  reader.readAsDataURL(file);
}

// ---------- Model load (lazy singleton) ----------
let modelsLoaded = false;
async function loadModels(onStep) {
  if (modelsLoaded) return;
  onStep('Memuat model deteksi wajah...');
  await faceapi.nets.tinyFaceDetector.loadFromUri(MODEL_URL);
  onStep('Memuat model landmark 68 titik...');
  await faceapi.nets.faceLandmark68Net.loadFromUri(MODEL_URL);
  onStep('Memuat model usia & gender...');
  await faceapi.nets.ageGenderNet.loadFromUri(MODEL_URL);
  onStep('Memuat model ekspresi...');
  await faceapi.nets.faceExpressionNet.loadFromUri(MODEL_URL);
  modelsLoaded = true;
}

// ---------- Analysis pipeline ----------
async function runAnalysis() {
  showStep('loading');
  const loadingStep = document.getElementById('loading-step');
  const setStep = t => loadingStep.textContent = t;

  try {
    await loadModels(setStep);

    setStep('Mendeteksi wajah...');
    const img = await faceapi.fetchImage(state.imageDataURL);
    state.img = img;

    const detections = await faceapi
      .detectAllFaces(img, new faceapi.TinyFaceDetectorOptions({ inputSize: 416, scoreThreshold: 0.4 }))
      .withFaceLandmarks()
      .withAgeAndGender()
      .withFaceExpressions();

    if (!detections || detections.length === 0) {
      showNoFaceNotice();
      return;
    }

    if (detections.length > 1) {
      showFacePicker(detections, img);
      return;
    }

    proceedWithDetection(detections[0]);
  } catch (err) {
    console.error(err);
    showNotice({
      type: 'error',
      icon: '✕',
      title: 'Terjadi Kesalahan',
      message: err.message || 'Gagal memproses foto. Silakan coba lagi.',
      actions: [{ label: 'Tutup', primary: true, onClick: hideNotice }],
    });
    showStep('upload');
  }
}

function proceedWithDetection(detection) {
  state.detection = detection;

  // ---- Gender validation ----
  const detectedGender = detection.gender;
  const prob = detection.genderProbability ?? 0;
  if (detectedGender !== state.gender && prob >= 0.6) {
    showGenderModal(state.gender, detectedGender, prob);
    return;
  }
  finalizeReport();
}

async function finalizeReport() {
  const loadingStep = document.getElementById('loading-step');
  loadingStep.textContent = 'Mengukur fitur wajah...';
  const scores = computeScores(state.detection, state.img);
  loadingStep.textContent = 'Menyusun laporan...';
  await renderReport(scores, state.detection, state.img);
  showStep('report');
}

// ---------- Generic notice modal (replaces alert) ----------
function showNotice({ type='info', icon='ℹ', title, message, actions=[] }) {
  const modal = document.getElementById('notice-modal');
  const card  = document.getElementById('notice-card');
  const iconEl = document.getElementById('notice-icon');

  const palette = {
    info:    { color:'rgba(96,165,250,1)',  bg:'rgba(96,165,250,0.15)' },
    warn:    { color:'rgba(251,191,36,1)',  bg:'rgba(251,191,36,0.15)' },
    error:   { color:'rgba(248,113,113,1)', bg:'rgba(248,113,113,0.15)' },
    success: { color:'rgba(52,211,153,1)',  bg:'rgba(52,211,153,0.15)' },
  }[type] || { color:'rgba(212,180,131,1)', bg:'rgba(212,180,131,0.15)' };

  card.style.borderColor = palette.color.replace('1)', '0.4)');
  iconEl.style.background = palette.bg;
  iconEl.style.border = `1px solid ${palette.color.replace('1)', '0.4)')}`;
  iconEl.style.color = palette.color;
  iconEl.textContent = icon;

  document.getElementById('notice-title').textContent = title;
  document.getElementById('notice-message').innerHTML = message;

  const actionsEl = document.getElementById('notice-actions');
  actionsEl.innerHTML = '';
  actions.forEach(a => {
    const btn = document.createElement('button');
    btn.className = a.primary ? 'btn-primary w-full' : 'btn-secondary w-full justify-center';
    btn.textContent = a.label;
    btn.addEventListener('click', () => { hideNotice(); a.onClick && a.onClick(); });
    actionsEl.appendChild(btn);
  });

  modal.classList.remove('hidden');
}
function hideNotice() { document.getElementById('notice-modal').classList.add('hidden'); }

function showNoFaceNotice() {
  showNotice({
    type: 'warn', icon: '😕',
    title: 'Wajah Tidak Terdeteksi',
    message: 'Kami tidak dapat menemukan wajah pada foto ini.<br/><span class="text-xs text-neutral-400">Tips: pakai foto menghadap depan, pencahayaan cukup, dan wajah tidak tertutup.</span>',
    actions: [{
      label: 'Coba Foto Lain', primary: true,
      onClick: () => {
        document.getElementById('file-input').value = '';
        uploadStatus.textContent = '';
        showStep('upload');
      }
    }],
  });
}

// ---------- Multi-face picker ----------
function showFacePicker(detections, img) {
  const modal = document.getElementById('face-picker-modal');
  document.getElementById('fp-count').textContent =
    `Foto ini memiliki ${detections.length} wajah. Pilih wajah yang ingin dianalisis.`;

  const grid = document.getElementById('fp-grid');
  grid.innerHTML = '';

  // Sort by box area desc — biggest first (likely main subject)
  const ordered = detections
    .map((d, i) => ({ d, i }))
    .sort((a, b) => b.d.detection.box.area - a.d.detection.box.area);

  ordered.forEach(({ d }, idx) => {
    const wrap = document.createElement('div');
    wrap.className = 'face-thumb';
    const canvas = document.createElement('canvas');
    const size = 180;
    canvas.width = size; canvas.height = size;
    const ctx = canvas.getContext('2d');

    const box = d.detection.box;
    const pad = box.width * 0.4;
    let sx = Math.max(0, box.x - pad);
    let sy = Math.max(0, box.y - pad);
    let sw = Math.min(img.width  - sx, box.width  + pad*2);
    let sh = Math.min(img.height - sy, box.height + pad*2);
    const s = Math.max(sw, sh);
    ctx.drawImage(img, sx, sy, s, s, 0, 0, size, size);

    wrap.appendChild(canvas);

    const badge = document.createElement('div');
    badge.className = 'badge';
    badge.textContent = idx === 0 ? '★ Utama' : `Wajah ${idx+1}`;
    wrap.appendChild(badge);

    const cta = document.createElement('div');
    cta.className = 'pick-cta';
    cta.textContent = 'PILIH →';
    wrap.appendChild(cta);

    wrap.addEventListener('click', () => {
      hideFacePicker();
      showStep('loading');
      proceedWithDetection(d);
    });
    grid.appendChild(wrap);
  });

  modal.classList.remove('hidden');
}
function hideFacePicker() { document.getElementById('face-picker-modal').classList.add('hidden'); }

document.getElementById('fp-cancel').addEventListener('click', () => {
  hideFacePicker();
  document.getElementById('file-input').value = '';
  uploadStatus.textContent = '';
  showStep('upload');
});

// ---------- Gender mismatch modal ----------
const genderLabel = g => g === 'male' ? 'Laki-laki' : 'Perempuan';
function showGenderModal(chosen, detected, prob) {
  const modal = document.getElementById('gender-modal');
  document.getElementById('gm-chosen').textContent   = genderLabel(chosen);
  document.getElementById('gm-detected').textContent = `${genderLabel(detected)} (${Math.round(prob*100)}% yakin)`;
  document.getElementById('gm-detected-label').textContent = genderLabel(detected);
  modal.classList.remove('hidden');
}
function hideGenderModal() { document.getElementById('gender-modal').classList.add('hidden'); }

document.getElementById('gm-use-detected').addEventListener('click', async () => {
  state.gender = state.detection.gender;
  hideGenderModal();
  showStep('loading');
  await finalizeReport();
});
document.getElementById('gm-keep-chosen').addEventListener('click', async () => {
  hideGenderModal();
  showStep('loading');
  await finalizeReport();
});
document.getElementById('gm-reupload').addEventListener('click', () => {
  hideGenderModal();
  document.getElementById('file-input').value = '';
  uploadStatus.textContent = '';
  showStep('upload');
});

// ============================================================
// SCORING
// ============================================================
function dist(a, b) { return Math.hypot(a.x - b.x, a.y - b.y); }
function avg(arr)   { return arr.reduce((s,v)=>s+v,0) / arr.length; }
function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }

function computeScores(det, img) {
  const lm = det.landmarks;
  const pts = lm.positions;

  // 68-point regions
  const jaw        = lm.getJawOutline();
  const leftBrow   = lm.getLeftEyeBrow();
  const rightBrow  = lm.getRightEyeBrow();
  const nose       = lm.getNose();
  const leftEye    = lm.getLeftEye();
  const rightEye   = lm.getRightEye();
  const mouth      = lm.getMouth();

  const faceWidth  = dist(jaw[0], jaw[16]);
  const faceHeight = dist({x:(jaw[0].x+jaw[16].x)/2, y:Math.min(leftBrow[2].y,rightBrow[2].y)}, jaw[8]);

  // --- 1. Symmetry: mirror landmarks about vertical midline ---
  const midX = (jaw[0].x + jaw[16].x) / 2;
  const pairs = [[0,16],[1,15],[2,14],[3,13],[4,12],[5,11],[6,10],[7,9],
                 [17,26],[18,25],[19,24],[20,23],[21,22],
                 [36,45],[39,42],[31,35],[48,54]];
  let symDiff = 0;
  pairs.forEach(([a,b]) => {
    symDiff += Math.abs((midX - pts[a].x) - (pts[b].x - midX)) + Math.abs(pts[a].y - pts[b].y);
  });
  const symmetry = clamp(10 - (symDiff / pairs.length) / (faceWidth * 0.06), 6.5, 9.8);

  // --- 2. Proportion: facial thirds (ideal = equal) ---
  const topY    = Math.min(leftBrow[2].y, rightBrow[2].y);
  const browY   = topY;
  const noseY   = nose[3].y;        // nose tip
  const mouthY  = mouth[3].y;
  const chinY   = jaw[8].y;
  const third1  = noseY - browY;
  const third2  = chinY - noseY;
  const foreheadApprox = (faceHeight - (chinY - browY));
  const thirds = [foreheadApprox > 0 ? foreheadApprox : third1*0.9, third1, third2];
  const meanT  = avg(thirds);
  const devT   = avg(thirds.map(t => Math.abs(t - meanT) / meanT));
  const proportion = clamp(10 - devT * 12, 6.8, 9.7);

  // --- 3. Bone structure: jaw angle + face width/height ratio ---
  const ratioFH = faceWidth / faceHeight; // ideal male ~0.75, female ~0.70
  const idealFH = state.gender === 'male' ? 0.76 : 0.72;
  const ratioScore = 10 - Math.abs(ratioFH - idealFH) * 14;
  const jawAngle = Math.abs(Math.atan2(jaw[8].y - jaw[4].y, jaw[8].x - jaw[4].x)
                           - Math.atan2(jaw[8].y - jaw[12].y, jaw[8].x - jaw[12].x));
  const jawScore = clamp(jawAngle * 3.8 + 1.5, 6.2, 9.5);
  const boneStructure = clamp((ratioScore + jawScore) / 2 + 0.4, 6.5, 9.6);

  // --- 4. Skin & texture: stdev of grayscale in cheek region ---
  const skinScore = estimateSkin(img, leftEye, rightEye, jaw);

  // --- 5. Eyes: symmetry + aspect ratio ---
  const leftEyeW = dist(leftEye[0], leftEye[3]);
  const rightEyeW = dist(rightEye[0], rightEye[3]);
  const eyeSym = 10 - Math.abs(leftEyeW - rightEyeW) / faceWidth * 55;
  const eyeH = (dist(leftEye[1], leftEye[5]) + dist(leftEye[2], leftEye[4])) / 2;
  const aspect = eyeH / leftEyeW; // ideal ~0.32
  const eyeAR = 10 - Math.abs(aspect - 0.32) * 12;
  const eyes = clamp((eyeSym + eyeAR) / 2 + 0.3, 7, 9.7);

  // --- 6. Nose: width vs face width, ideal ~20-22% ---
  const noseWidth = dist(nose[4], nose[8]);
  const noseRatio = noseWidth / faceWidth;
  const noseScore = clamp(10 - Math.abs(noseRatio - 0.21) * 30, 6.8, 9.5);

  // --- 7. Lips & smile: mouth aspect + expression happiness ---
  const mouthW = dist(mouth[0], mouth[6]);
  const mouthH = dist(mouth[3], mouth[9]);
  const mouthAR = mouthH / mouthW; // ideal 0.35-0.45
  const lipShape = clamp(10 - Math.abs(mouthAR - 0.4) * 15, 6.8, 9.6);
  const happy = det.expressions?.happy ?? 0;
  const smile = clamp(6.5 + happy * 3.5, 6.5, 9.8);
  const lips = clamp((lipShape + smile) / 2 + 0.3, 7, 9.7);

  // --- 8. Eyebrows: symmetry + position above eye ---
  const lbY = avg(leftBrow.map(p=>p.y)), rbY = avg(rightBrow.map(p=>p.y));
  const browSym = 10 - Math.abs(lbY - rbY) / faceHeight * 80;
  const browGap = (avg(leftEye.map(p=>p.y)) - lbY) / faceHeight; // ~0.08 ideal
  const browPos = clamp(10 - Math.abs(browGap - 0.08) * 28, 6.5, 9.5);
  const brows = clamp((browSym + browPos) / 2 + 0.2, 6.8, 9.6);

  // Overall weighted
  const items = [
    { key:'symmetry',   label:'SIMETRI WAJAH',    desc:'Tingkat keselarasan kiri-kanan wajah.',   value:symmetry,      weight:1.2 },
    { key:'proportion', label:'PROPORSI WAJAH',   desc:'Keseimbangan vertikal & horizontal fitur.',value:proportion,   weight:1.1 },
    { key:'bone',       label:'STRUKTUR TULANG',  desc:'Definisi rahang, tulang pipi, dagu.',      value:boneStructure, weight:1.0 },
    { key:'skin',       label:'KULIT & TEKSTUR',  desc:'Kejelasan, tone, dan kesehatan kulit.',    value:skinScore,     weight:1.0 },
    { key:'eyes',       label:'MATA',             desc:'Bentuk, ukuran, ekspresi.',                value:eyes,          weight:1.1 },
    { key:'nose',       label:'HIDUNG',           desc:'Proporsi & keselarasan dengan wajah.',     value:noseScore,     weight:0.9 },
    { key:'lips',       label:'BIBIR & SENYUM',   desc:'Bentuk, fullness, dan daya tarik senyum.', value:lips,          weight:1.0 },
    { key:'brows',      label:'ALIS',             desc:'Kepadatan, bentuk, dan framing wajah.',    value:brows,         weight:0.8 },
  ];
  const totW = items.reduce((s,i)=>s+i.weight,0);
  const overall = items.reduce((s,i)=>s+i.value*i.weight,0) / totW;

  return { items, overall: round1(overall) };
}

function estimateSkin(img, leftEye, rightEye, jaw) {
  try {
    const canvas = document.createElement('canvas');
    const w = img.width, h = img.height;
    canvas.width = w; canvas.height = h;
    const ctx = canvas.getContext('2d');
    ctx.drawImage(img, 0, 0);
    // cheek region = triangle between eye and jaw
    const cx = (leftEye[0].x + jaw[2].x) / 2;
    const cy = (leftEye[0].y + jaw[2].y) / 2;
    const r = Math.max(10, dist(leftEye[0], jaw[2]) * 0.3);
    const data = ctx.getImageData(cx - r, cy - r, r*2, r*2).data;
    let sum = 0, sum2 = 0, n = 0;
    for (let i = 0; i < data.length; i += 4) {
      const g = 0.299*data[i] + 0.587*data[i+1] + 0.114*data[i+2];
      sum += g; sum2 += g*g; n++;
    }
    const mean = sum / n;
    const std  = Math.sqrt(sum2 / n - mean*mean);
    // lower std = smoother; ideal std ~8-20
    const smoothness = clamp(10 - Math.abs(std - 14) * 0.12, 7, 9.6);
    const toneBonus  = clamp((mean - 60) / 180 * 2, -0.2, 0.5);
    return clamp(smoothness + toneBonus + 0.2, 7, 9.7);
  } catch (e) {
    return 8.0;
  }
}
function round1(v){ return Math.round(v*10)/10; }

// ============================================================
// REPORT RENDERING
// ============================================================
function category(score, gender) {
  const who = gender === 'male' ? 'Strong Personality Appeal' : 'Elegant Feminine Appeal';
  if (score >= 8.8) return { label: 'Exceptional', sub: 'Top-Tier Aesthetic' };
  if (score >= 7.8) return { label: 'Above Average', sub: who };
  if (score >= 6.8) return { label: 'Above Average', sub: 'Balanced & Attractive' };
  if (score >= 5.8) return { label: 'Average',       sub: 'Natural Charm' };
  return              { label: 'Developing',   sub: 'Potential With Care' };
}

function pickStrengths(items, gender) {
  const top = [...items].sort((a,b)=>b.value-a.value).slice(0,5);
  const map = {
    symmetry:   'Simetri wajah kuat dan selaras',
    proportion: 'Proporsi wajah cukup seimbang',
    bone:       'Struktur tulang terdefinisi baik',
    skin:       'Kulit terlihat sehat dan bersih',
    eyes:       'Mata ekspresif dan menarik',
    nose:       'Hidung proporsional dengan wajah',
    lips:       gender === 'male' ? 'Senyum kuat dan menawan' : 'Bibir penuh dengan bentuk ideal',
    brows:      'Alis memberi framing wajah yang baik',
  };
  return top.map(t => map[t.key]);
}
function pickImprovements(items, gender) {
  const low = [...items].sort((a,b)=>a.value-b.value).slice(0,5);
  const map = {
    symmetry:   'Keselarasan kiri-kanan bisa dioptimalkan dengan grooming',
    proportion: 'Proporsi bisa ditonjolkan via gaya rambut',
    bone:       'Definisi rahang masih bisa dipertegas',
    skin:       'Konsistensi perawatan kulit untuk tone merata',
    eyes:       'Area bawah mata perlu lebih segar',
    nose:       'Contouring ringan dapat menyeimbangkan hidung',
    lips:       'Hidrasi dan bentuk bibir bisa dirawat',
    brows:      'Alis kurang tegas, butuh dibentuk lebih rapi',
  };
  return low.map(t => map[t.key]);
}

function groomingBlocks(gender) {
  if (gender === 'male') return [
    { icon:'✂', title:'RAMBUT', items:['Pertahankan potongan pendek','Tambahkan tekstur & volume di bagian atas','Gunakan matte texture clay','Hindari rambut terlalu flat'] },
    { icon:'〰', title:'ALIS',   items:['Rapikan bentuk natural','Isi tipis bagian yang jarang','Gunakan brow powder atau pensil alis'] },
    { icon:'🧴', title:'KULIT',  items:['Moisturizer matte finish','Sunscreen SPF 30+ setiap hari','Bersihkan wajah 2x sehari','Concealer ringan di bawah mata (opsional)'] },
    { icon:'🧔', title:'JANGGUT / CLEAN LOOK', items:['Clean-shaven cocok','Alternatif: stubble tipis untuk definisi rahang','Jaga garis rahang tetap bersih'] },
    { icon:'💎', title:'AKSESORIS', items:['Jam logam (gold/silver) sudah cocok','Gunakan aksesoris minimalis','Hindari berlebihan karena tato sudah dominan'] },
  ];
  return [
    { icon:'✂', title:'RAMBUT', items:['Potongan layered untuk framing wajah','Tambah volume lembut di bagian atas','Hindari poni tebal yang menutupi dahi','Gunakan serum anti-frizz'] },
    { icon:'〰', title:'ALIS',   items:['Bentuk natural dengan arch lembut','Isi bagian yang tipis','Gunakan brow gel untuk menahan bentuk'] },
    { icon:'🧴', title:'KULIT',  items:['Routine 3-step: cleanse, tone, moisturize','Sunscreen SPF 30+ setiap hari','Tambahkan serum vitamin C','Exfoliate 1-2x seminggu'] },
    { icon:'💋', title:'MAKEUP', items:['Fokus pada base kulit yang natural','Definisikan mata dengan eyeliner tipis','Lipstik tone nude atau berry lembut'] },
    { icon:'💎', title:'AKSESORIS', items:['Anting minimalis memperpanjang wajah','Kalung lapis untuk dimensi','Hindari aksesoris berlebihan'] },
  ];
}
function clothingTips(gender) {
  if (gender === 'male') return [
    'Pilih warna solid: hitam, putih, olive, navy',
    'Hindari pola terlalu ramai',
    'Fit pakaian slightly tailored untuk kesan premium',
    'Gunakan bahan berkualitas (cotton, linen, wool)',
  ];
  return [
    'Warna earth tone dan pastel menonjolkan kulit',
    'Siluet A-line atau fitted di pinggang',
    'Hindari motif besar yang membebani proporsi',
    'Bahan flowy seperti silk, chiffon, linen',
  ];
}

async function renderReport(result, det, img) {
  document.getElementById('report-title').textContent =
    state.gender === 'male' ? 'KETAMPANAN WAJAH' : 'KECANTIKAN WAJAH';

  // Meta
  const today = new Date();
  document.getElementById('r-date').textContent = today.toLocaleDateString('id-ID', { day:'numeric', month:'long', year:'numeric' });
  const age = Math.round(det.age);
  document.getElementById('r-age').textContent = `${age-3}–${age+3} tahun`;
  document.getElementById('r-gender').textContent = state.gender === 'male' ? 'Laki-laki' : 'Perempuan';

  // Photo
  document.getElementById('r-photo').src = state.imageDataURL;

  // Sketch
  drawSketch(document.getElementById('r-sketch'), det, img);

  // Scores
  const list = document.getElementById('scores-list');
  list.innerHTML = '';
  result.items.forEach(item => {
    const v = round1(item.value);
    const pct = Math.min(100, v * 10);
    list.insertAdjacentHTML('beforeend', `
      <div class="score-row">
        <div class="label">
          <h4>${item.label}</h4>
          <p>${item.desc}</p>
        </div>
        <div class="value">${v.toFixed(1)}<span> /10</span></div>
        <div class="score-bar"><div style="width:${pct}%"></div></div>
      </div>
    `);
  });

  // Overall
  document.getElementById('r-overall').textContent = result.overall.toFixed(1);
  const cat = category(result.overall, state.gender);
  document.getElementById('r-category').innerHTML = `${cat.label}<br/><span class="text-neutral-500 not-italic text-xs">${cat.sub}</span>`;

  // Strengths / improvements
  const s = document.getElementById('r-strengths'); s.innerHTML = '';
  pickStrengths(result.items, state.gender).forEach(t => s.insertAdjacentHTML('beforeend', `<li class="check">${t}</li>`));
  const imp = document.getElementById('r-improvements'); imp.innerHTML = '';
  pickImprovements(result.items, state.gender).forEach(t => imp.insertAdjacentHTML('beforeend', `<li class="minus">${t}</li>`));

  // Grooming
  const g = document.getElementById('r-grooming'); g.innerHTML = '';
  groomingBlocks(state.gender).forEach(b => {
    g.insertAdjacentHTML('beforeend', `
      <div class="groom-col">
        <h5>${b.icon} ${b.title}</h5>
        <ul>${b.items.map(i=>`<li>${i}</li>`).join('')}</ul>
      </div>
    `);
  });

  // Clothing + conclusion
  const c = document.getElementById('r-clothing'); c.innerHTML = '';
  clothingTips(state.gender).forEach(t => c.insertAdjacentHTML('beforeend', `<li>${t}</li>`));

  const lowest = [...result.items].sort((a,b)=>a.value-b.value)[0];
  const highest = [...result.items].sort((a,b)=>b.value-a.value)[0];
  const whoAppeal = state.gender === 'male'
    ? 'tingkat daya tarik dapat meningkat signifikan tanpa menghilangkan identitas personal.'
    : 'aura elegan dan feminin akan semakin menonjol tanpa kehilangan keaslian.';
  document.getElementById('r-conclusion').textContent =
    `Wajah ini mengandalkan ${highest.label.toLowerCase()} yang kuat sebagai keunggulan utama. Dengan peningkatan pada ${lowest.label.toLowerCase()} serta konsistensi perawatan kulit dan grooming, ${whoAppeal}`;
}

// ---------- Sketch (line drawing from landmarks) ----------
function drawSketch(canvas, det, img) {
  const box = det.detection.box;
  const pad = box.width * 0.35;
  const sx = box.x - pad, sy = box.y - pad*1.2;
  const sw = box.width + pad*2, sh = box.height + pad*1.6;

  const size = 320;
  canvas.width = size; canvas.height = size;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#fff'; ctx.fillRect(0,0,size,size);
  ctx.strokeStyle = '#222'; ctx.lineWidth = 1.6; ctx.lineJoin = 'round'; ctx.lineCap = 'round';

  const map = p => ({ x: (p.x - sx) / sw * size, y: (p.y - sy) / sh * size });

  const segments = [
    det.landmarks.getJawOutline(),
    det.landmarks.getLeftEyeBrow(),
    det.landmarks.getRightEyeBrow(),
    det.landmarks.getNose().slice(0,4),
    det.landmarks.getNose().slice(4,9),
    [...det.landmarks.getLeftEye(), det.landmarks.getLeftEye()[0]],
    [...det.landmarks.getRightEye(), det.landmarks.getRightEye()[0]],
    [...det.landmarks.getMouth().slice(0,12), det.landmarks.getMouth()[0]],
    [...det.landmarks.getMouth().slice(12), det.landmarks.getMouth()[12]],
  ];
  segments.forEach(seg => {
    ctx.beginPath();
    seg.forEach((p, i) => {
      const m = map(p);
      if (i === 0) ctx.moveTo(m.x, m.y); else ctx.lineTo(m.x, m.y);
    });
    ctx.stroke();
  });

  // hair hint: arc above brows
  const brows = [...det.landmarks.getLeftEyeBrow(), ...det.landmarks.getRightEyeBrow()].map(map);
  const topY = Math.min(...brows.map(p=>p.y));
  const leftX = Math.min(...brows.map(p=>p.x));
  const rightX = Math.max(...brows.map(p=>p.x));
  ctx.beginPath();
  ctx.moveTo(leftX - 20, topY + 10);
  ctx.quadraticCurveTo((leftX+rightX)/2, topY - 70, rightX + 20, topY + 10);
  ctx.stroke();
}

// ============================================================
// PDF EXPORT
// ============================================================
document.getElementById('download-pdf').addEventListener('click', async () => {
  const btn = document.getElementById('download-pdf');
  const orig = btn.innerHTML;
  btn.innerHTML = 'Menyiapkan PDF...'; btn.disabled = true;
  try {
    const node = document.getElementById('report-card');

    // Force desktop layout during capture so mobile users get the same A4 result.
    const DESKTOP_W = 1024;
    const prev = {
      width: node.style.width,
      minWidth: node.style.minWidth,
      maxWidth: node.style.maxWidth,
    };
    node.style.width    = DESKTOP_W + 'px';
    node.style.minWidth = DESKTOP_W + 'px';
    node.style.maxWidth = 'none';

    const canvas = await html2canvas(node, {
      scale: 2,
      backgroundColor: '#ffffff',
      useCORS: true,
      windowWidth: DESKTOP_W,
      width: DESKTOP_W,
    });

    // Restore
    node.style.width    = prev.width;
    node.style.minWidth = prev.minWidth;
    node.style.maxWidth = prev.maxWidth;
    const imgData = canvas.toDataURL('image/jpeg', 0.95);

    const { jsPDF } = window.jspdf;
    const pdf = new jsPDF('p', 'mm', 'a4');
    const pageW = pdf.internal.pageSize.getWidth();
    const pageH = pdf.internal.pageSize.getHeight();
    const imgW  = pageW;
    const imgH  = canvas.height * imgW / canvas.width;

    if (imgH <= pageH) {
      pdf.addImage(imgData, 'JPEG', 0, 0, imgW, imgH);
    } else {
      // Multi-page
      let heightLeft = imgH, pos = 0;
      pdf.addImage(imgData, 'JPEG', 0, pos, imgW, imgH);
      heightLeft -= pageH;
      while (heightLeft > 0) {
        pos = heightLeft - imgH;
        pdf.addPage();
        pdf.addImage(imgData, 'JPEG', 0, pos, imgW, imgH);
        heightLeft -= pageH;
      }
    }
    const name = `Laporan-Analisis-Wajah-${new Date().toISOString().slice(0,10)}.pdf`;
    pdf.save(name);
  } catch (e) {
    console.error(e);
    showNotice({ type:'error', icon:'!', title:'Gagal Membuat PDF',
      message: e.message || 'Terjadi kesalahan saat membuat file PDF.',
      actions:[{ label:'Tutup', primary:true, onClick: hideNotice }]});
  } finally {
    btn.innerHTML = orig; btn.disabled = false;
  }
});
