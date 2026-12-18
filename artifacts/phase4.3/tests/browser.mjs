import { launch } from '../../phase1.1/tests/silent.mjs';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createHash } from 'node:crypto';
export const base = 'http://127.0.0.1:15175/';
export const dir = 'artifacts/phase4.3/';
export const hash = (data) => createHash('sha256').update(data).digest('hex');
export const browser = () =>
  launch({
    args: [
      '--enable-unsafe-swiftshader',
      '--use-file-for-fake-video-capture=' + process.cwd() + '/.venv/phase2.y4m',
      '--use-file-for-fake-audio-capture=' +
        process.cwd() +
        '/artifacts/baseline-verification/evidence/K.wav',
    ],
  });

export async function setup(b, fault = '') {
  const p = await b.newPage({ viewport: { width: 1440, height: 960 } });
  const trace = { requests: [], ws: [], files: [], errors: [], models: [], writes: [] };
  p.setDefaultTimeout(40000);
  p.on('pageerror', (e) => trace.errors.push(e.message));
  await p.route('https://**/*', (r) => {
    const n = r.request().url().split('/').at(-1);
    if (n.endsWith('.task') || n.startsWith('vision_wasm_') || n === 'chart.umd.min.js') {
      if (n !== 'chart.umd.min.js') trace.models.push(n);
      if (fault === 'model' && n.includes('face_landmarker')) return r.abort();
      return r.fulfill({
        path:
          (n.endsWith('.task') || n.startsWith('chart')
            ? '.venv/'
            : 'apps/web/node_modules/@mediapipe/tasks-vision/wasm/') + n,
        headers: { 'Access-Control-Allow-Origin': '*' },
      });
    }
    return r.abort();
  });
  await p.goto(base + 'create-project.html', { waitUntil: 'networkidle' });
  await p.evaluate(async () =>
    (await import('/src/app-api.ts')).signupUser(
      crypto.randomUUID() + '@example.test',
      crypto.randomUUID(),
      'QA',
    ),
  );
  p.on('request', (r) => {
    const path = new URL(r.url()).pathname;
    if (path.endsWith('.vrm')) trace.models.push(path);
    if (r.method() !== 'GET') {
      const data = r.postDataBuffer();
      trace.requests.push({ path, bytes: data?.length, type: r.headers()['content-type'], data });
    }
  });
  p.on('websocket', (s) => {
    if (s.url().includes('/ws/')) s.on('framesent', (e) => trace.ws.push(e.payload));
  });
  await p.exposeFunction('saveAudio', (key, encoded) => {
    const bytes = Buffer.from(encoded, 'base64');
    assert.equal(hash(bytes), key);
    fs.writeFileSync('.venv/submitted-' + key + '.webm', bytes);
  });
  await p.exposeFunction('observe', (kind, meta) => trace[kind].push(meta));
  await p.addInitScript((fault) => {
    const gum = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
    const cameras = new Set(),
      render = new Set(),
      tracks = new Set();
    window.audit = { calls: [], recorders: [], exposures: 0 };
    window.snapshot = () => ({ ...audit, tracks: [...tracks].map((t) => [t.kind, t.readyState]) });
    window.testTracks = tracks;
    navigator.mediaDevices.getUserMedia = async (c) => {
      audit.calls.push(c);
      if ((fault === 'denyCamera' && c.video) || fault === 'denyMic')
        throw new DOMException('denied', 'NotAllowedError');
      const stream = await gum(c);
      if (fault === 'lost' && c.video) {
        const inCam = stream.getVideoTracks()[0];
        stream.removeTrack(inCam);
        inCam.stop();
        const canvas = document.createElement('canvas');
        const ctx = canvas.getContext('2d');
        setInterval(() => ctx.fillRect(0, 0, 300, 150), 80);
        stream.addTrack(canvas.captureStream(10).getVideoTracks()[0]);
      }
      stream.getVideoTracks().forEach((t) => cameras.add(t));
      stream.getTracks().forEach((t) => tracks.add(t));
      return stream;
    };
    const cap = HTMLCanvasElement.prototype.captureStream;
    HTMLCanvasElement.prototype.captureStream = function (...args) {
      const out = cap.apply(this, args);
      if (this.id === 'avatar')
        out.getVideoTracks().forEach((t) => {
          render.add(t);
          tracks.add(t);
        });
      return out;
    };
    window.MediaRecorder = class extends MediaRecorder {
      constructor(stream, ...args) {
        super(stream, ...args);
        const types = stream
          .getTracks()
          .map((t) =>
            t.kind === 'audio' ? 'mic' : cameras.has(t) ? 'camera' : render.has(t) ? 'avatar' : 'unknown',
          );
        audit.recorders.push(types.sort().join('+'));
        if (fault === 'encoder') throw new Error('test encoder failure');
        window.writers ??= [];
        window.writers.push(this);
      }
    };
    const testVideo = (el) => {
      if (el instanceof HTMLVideoElement && el.srcObject?.getVideoTracks().some((t) => cameras.has(t)))
        audit.exposures++;
    };
    new MutationObserver((list) => list.forEach((m) => m.addedNodes.forEach(testVideo))).observe(document, {
      childList: true,
      subtree: true,
    });
    setInterval(() => document.querySelectorAll('video').forEach(testVideo), 16);
    const inspect = async (kind, path, file) => {
      const digest = await crypto.subtle.digest('SHA-256', await file.arrayBuffer());
      const sha = Array.from(new Uint8Array(digest), (n) => n.toString(16).padStart(2, '0')).join('');
      await observe(kind, { path, size: file.size, mime: file.type, sha });
      if (kind === 'files' && file.type.startsWith('audio/')) {
        const reader = new FileReader();
        await new Promise((resolve) => {
          reader.onload = resolve;
          reader.readAsDataURL(file);
        });
        await saveAudio(sha, reader.result.split(',')[1]);
      }
    };
    const original = window.fetch;
    window.fetch = async function (input, options) {
      if (options?.body instanceof FormData)
        for (const v of options.body.values())
          if (v instanceof Blob) await inspect('files', String(input), v);
      return original.call(this, input, options);
    };
    const put = IDBObjectStore.prototype.put;
    IDBObjectStore.prototype.put = function (value, ...args) {
      if (value.blob) void inspect('writes', value.binding?.kind || 'unbound', value.blob);
      return put.call(this, value, ...args);
    };
    const stop = MediaStreamTrack.prototype.stop;
    MediaStreamTrack.prototype.stop = function () {
      stop.call(this);
      if (tracks.has(this)) sessionStorage.setItem('lastTracks', JSON.stringify(snapshot()));
    };
  }, fault);
  if (fault === 'vrm') await p.route('**/*.vrm', (r) => r.abort(), { times: 1 });
  return { p, trace };
}

export async function select(p, mode, screenshot = false) {
  await p.goto(
    base + 'practice.html?project=대중교통%20발표&goal=말%20속도,시선%20처리,침묵%20구간,필러%20표현',
  );
  await p.waitForSelector('button[data-mode]:enabled');
  assert.deepEqual(await p.evaluate(() => audit.calls), []);
  if (screenshot) await p.screenshot({ path: dir + 'screens/selection.png' });
  await p.click('button[data-mode=' + mode + ']');
}

export async function download(p, button, path) {
  const promise = p.waitForEvent('download');
  await p.click(button);
  await (await promise).saveAs(path);
  return hash(fs.readFileSync(path));
}
