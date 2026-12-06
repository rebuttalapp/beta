const { app, BrowserWindow, ipcMain, session, desktopCapturer } = require('electron');
const path = require('path'), fs = require('fs');
let win, asr;
const cfgFile = () => path.join(app.getPath('userData'), 'config.json');
const readCfg = () => { try { return JSON.parse(fs.readFileSync(cfgFile(), 'utf8')); } catch { return {}; } };

app.whenReady().then(() => {
  // Lets the app capture everything you hear (Discord, Roblox, etc.)
  session.defaultSession.setDisplayMediaRequestHandler(async (req, cb) => {
    const s = await desktopCapturer.getSources({ types: ['screen'] });
    cb({ video: s[0], audio: 'loopback' });
  });
  win = new BrowserWindow({ width: 980, height: 840, webPreferences: { preload: path.join(__dirname, 'preload.js') } });
  win.loadFile('index.html');
});
app.on('window-all-closed', () => app.quit());

ipcMain.handle('cfg:get', () => ({ hasKey: !!readCfg().key }));
ipcMain.handle('cfg:set', (e, key) => { fs.writeFileSync(cfgFile(), JSON.stringify({ key })); return true; });

// Local speech-to-text (Whisper). Downloads the model once, then works offline.
ipcMain.handle('asr', async (e, pcm) => {
  if (!asr) {
    const { pipeline } = await import('@huggingface/transformers');
    win.webContents.send('asr:status', 'Downloading speech model (first run only)...');
    asr = await pipeline('automatic-speech-recognition', 'Xenova/whisper-base.en');
    win.webContents.send('asr:status', 'Speech model ready');
  }
  const out = await asr(new Float32Array(pcm), { chunk_length_s: 30 });
  return out.text.trim();
});

ipcMain.handle('save', (e, buf, name) => {
  const d = path.join(app.getPath('documents'), 'Rebuttal');
  fs.mkdirSync(d, { recursive: true });
  const f = path.join(d, name);
  fs.writeFileSync(f, Buffer.from(buf));
  return f;
});

ipcMain.handle('analyze', async (e, { transcript, topic }) => {
  const key = readCfg().key;
  if (!key) throw new Error('Add your Anthropic API key first.');
  const prompt = `You are a sharp, fair debate coach. Analyze this transcript of an informal voice-chat debate. "You" is the person asking for feedback. The transcript is auto-generated, so ignore small transcription errors. Quote exact words, and name fallacies only when really present (say so if none). Topic: ${topic || 'not given'}.

Transcript:
${transcript}

Return ONLY JSON: {"verdict":"2-3 sentences on how You did","scores":{"logic":0-10,"evidence":0-10,"rebuttal":0-10,"delivery":0-10},"fallacies":[{"who":"You or Them","quote":"exact words","name":"fallacy","why":"one sentence","fix":"what to say instead or how to call it out"}],"strengths":["..."],"missed":[{"moment":"what was said","better":"a stronger response"}],"next":"the one thing to practice"}`;
  const r = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-api-key': key, 'anthropic-version': '2023-06-01' },
    body: JSON.stringify({ model: 'claude-sonnet-5-5', max_tokens: 2000, messages: [{ role: 'user', content: prompt }] })
  });
  const j = await r.json();
  if (!r.ok) throw new Error(j.error?.message || 'API error');
  return JSON.parse(j.content.map(c => c.text || '').join('').replace(/```json|```/g, '').trim());
});
