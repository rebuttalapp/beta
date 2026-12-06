const $ = id => document.getElementById(id);
const h = (t, c, x) => { const e = document.createElement(t); if (c) e.className = c; if (x != null) e.textContent = x; return e; };
const S = { t0: 0, head: null, chunks: [], lines: [], streams: [], acs: [], rec: null, n: 0, q: Promise.resolve() };
const fmt = s => { s = Math.max(0, Math.floor(s)); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); };
const now = () => (Date.now() - S.t0) / 1000;
const setErr = m => $('err').textContent = m || '';

api.cfg().then(c => $('keynote').textContent = c.hasKey ? 'API key saved.' : 'Needed only for the Analyze button. Recording and transcription work without it.');
$('savekey').onclick = async () => { if ($('key').value.trim()) { await api.setKey($('key').value.trim()); $('key').value = ''; $('keynote').textContent = 'API key saved.'; } };
api.onStatus(m => $('status').textContent = m);

function addLine(who, text, t) {
  S.lines.push({ t, who, text });
  const f = $('feed'); f.querySelector('.empty')?.remove();
  const p = h('p'); p.appendChild(h('span', 'who' + (who === 'Them' ? ' them' : ''), fmt(t) + ' ' + who + ': '));
  p.appendChild(document.createTextNode(text)); f.appendChild(p); f.scrollTop = f.scrollHeight;
}

// Transcribe one audio source in ~7 second pieces, skipping silence
function tap(stream, who) {
  const ac = new AudioContext({ sampleRate: 16000 }); S.acs.push(ac);
  const src = ac.createMediaStreamSource(new MediaStream(stream.getAudioTracks()));
  const sp = ac.createScriptProcessor(4096, 1, 1); let buf = [], n = 0;
  src.connect(sp); sp.connect(ac.destination);
  sp.onaudioprocess = e => {
    buf.push(new Float32Array(e.inputBuffer.getChannelData(0))); n += 4096;
    if (n < 16000 * 7) return;
    const pcm = new Float32Array(n); let o = 0; buf.forEach(b => { pcm.set(b, o); o += b.length; });
    buf = []; n = 0;
    let sum = 0; for (let i = 0; i < pcm.length; i += 16) sum += pcm[i] * pcm[i];
    if (Math.sqrt(sum / (pcm.length / 16)) < 0.008) return;
    const t = now() - 7;
    S.q = S.q.then(() => api.asr(pcm).then(x => { if (x && x.length > 2 && !/^\[.*\]$|^\(.*\)$/.test(x)) addLine(who, x, t); })).catch(() => {});
  };
}

$('start').onclick = async () => {
  setErr('');
  try {
    const mic = await navigator.mediaDevices.getUserMedia({ audio: true });
    S.streams = [mic];
    let sys = null;
    try {
      sys = await navigator.mediaDevices.getDisplayMedia({ video: true, audio: true });
      sys.getVideoTracks().forEach(t => t.stop());
      if (sys.getAudioTracks().length) S.streams.push(sys); else sys = null;
    } catch { sys = null; }
    if (!sys) setErr('Desktop audio is not available on this system, so only your mic is being recorded.');
    const ac = new AudioContext(); S.acs = [ac];
    const dest = ac.createMediaStreamDestination();
    ac.createMediaStreamSource(mic).connect(dest);
    if (sys) ac.createMediaStreamSource(new MediaStream(sys.getAudioTracks())).connect(dest);
    S.t0 = Date.now(); S.head = null; S.chunks = []; S.lines = [];
    S.rec = new MediaRecorder(dest.stream, { mimeType: 'audio/webm;codecs=opus' });
    S.rec.ondataavailable = e => {
      if (!e.data.size) return;
      if (!S.head) { S.head = e.data; return; }
      S.chunks.push({ t: now(), b: e.data }); if (S.chunks.length > 900) S.chunks.shift();
    };
    S.rec.start(1000);
    tap(mic, 'You'); if (sys) tap(sys, 'Them');
    $('live').classList.add('rec'); $('status').textContent = 'Recording';
    $('start').disabled = true; $('stop').disabled = false; $('clip').disabled = false;
    $('feed').replaceChildren(h('p', 'empty', 'Listening...'));
  } catch (e) { setErr('Could not start: ' + e.message); }
};

$('stop').onclick = () => {
  S.rec?.state !== 'inactive' && S.rec.stop();
  S.streams.forEach(s => s.getTracks().forEach(t => t.stop())); S.acs.forEach(a => a.close());
  $('live').classList.remove('rec'); $('status').textContent = 'Session ended';
  $('start').disabled = false; $('stop').disabled = true; $('clip').disabled = true;
};

function clip() {
  if (!S.head) return;
  const end = now(), from = Math.max(0, end - +$('win').value);
  const blob = new Blob([S.head, ...S.chunks.filter(c => c.t >= from).map(c => c.b)], { type: 'audio/webm' });
  const text = S.lines.filter(l => l.t >= from).map(l => l.who + ': ' + l.text).join('\n');
  const id = ++S.n, card = h('section', 'panel clip'), title = h('h2', null, 'Clip ' + id);
  title.appendChild(h('span', 'empty', fmt(from) + ' - ' + fmt(end))); card.appendChild(title);
  const a = document.createElement('audio'); a.controls = true; a.src = URL.createObjectURL(blob); card.appendChild(a);
  const ta = document.createElement('textarea'); ta.value = text; ta.setAttribute('aria-label', 'Transcript'); card.appendChild(ta);
  const row = h('div', 'row'); row.style.marginTop = '10px';
  const topic = document.createElement('input'); topic.placeholder = 'Debate topic (optional)'; topic.setAttribute('aria-label', 'Debate topic');
  const go = h('button', null, 'Analyze'), sv = h('button', 'alt', 'Save audio');
  row.append(topic, go, sv); card.appendChild(row);
  const out = h('div', 'res'); card.appendChild(out);
  sv.onclick = async () => { const p = await api.save(await blob.arrayBuffer(), 'clip-' + Date.now() + '.webm'); sv.textContent = 'Saved to ' + p; };
  go.onclick = async () => {
    out.replaceChildren(); go.disabled = true; go.textContent = 'Analyzing...';
    try { render(out, await api.analyze({ transcript: ta.value, topic: topic.value })); }
    catch (e) { out.appendChild(h('p', 'err', e.message.replace(/^Error invoking remote method '[^']+': (Error: )?/, ''))); }
    go.disabled = false; go.textContent = 'Analyze again';
  };
  $('clips').prepend(card);
}
$('clip').onclick = clip;
document.addEventListener('keydown', e => { if (e.altKey && e.key.toLowerCase() === 'c' && !$('clip').disabled) { e.preventDefault(); clip(); } });

function list(p, t, items) { if (!items?.length) return; p.appendChild(h('h3', null, t)); const ul = h('ul'); items.forEach(i => ul.appendChild(h('li', null, String(i)))); p.appendChild(ul); }
function render(out, r) {
  out.replaceChildren(h('h3', null, 'Verdict'), h('p', null, r.verdict || ''));
  const sc = h('div', 'scores');
  Object.entries({ logic: 'Logic', evidence: 'Evidence', rebuttal: 'Rebuttals', delivery: 'Delivery' }).forEach(([k, n]) => {
    if (r.scores?.[k] != null) { const d = h('div', 'score'); d.append(h('b', null, r.scores[k] + '/10'), h('span', null, n)); sc.appendChild(d); }
  });
  out.appendChild(sc); out.appendChild(h('h3', null, 'Fallacies'));
  if (!r.fallacies?.length) out.appendChild(h('p', 'empty', 'None clearly found in this clip.'));
  (r.fallacies || []).forEach(f => { const d = h('div', 'fal'); d.append(h('b', null, (f.name || 'Fallacy') + ' - ' + (f.who || '')), h('q', null, f.quote || ''), h('div', null, f.why || ''), h('div', 'fix', f.fix || '')); out.appendChild(d); });
  list(out, 'What worked', r.strengths);
  if (r.missed?.length) { out.appendChild(h('h3', null, 'Missed chances')); r.missed.forEach(m => { const d = h('div', 'fal'); d.append(h('q', null, m.moment || ''), h('div', 'fix', m.better || '')); out.appendChild(d); }); }
  if (r.next) out.append(h('h3', null, 'Practice this next'), h('p', null, r.next));
}
