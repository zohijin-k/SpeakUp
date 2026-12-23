import { z } from 'zod';

const save = new URLSearchParams(location.search).has('export');
const how = document.querySelector('#how')!;
const notice = document.querySelector('#notice')!;
const action = document.querySelector<HTMLButtonElement>('#action')!;
const input = document.querySelector<HTMLInputElement>('#archive')!;
const limit = 32 * 1024 * 1024;
const id = z.string().uuid();
const question = z.string().regex(/^s[1-5]q([1-9]|10|11)$/);

async function account(): Promise<string> {
  const res = await fetch('/api/auth/me', { cache: 'no-store' });
  if (!res.ok) throw Error();
  return z.string().min(1).parse((await res.json()).user.id);
}

async function setup() {
  const owner = await account();
  const { list, audio, graded, mergeHistory } = await import('./store');
  const { getActiveUser } = await import('../app-api');
  async function verifyOwner() {
    if ((await account()) !== owner || getActiveUser()?.id !== owner) throw Error();
  }
  const take = z.object({
    id, question, bytes: z.number().int().positive(), elapsed: z.number().int().positive(),
    result: graded.optional(),
    confirmed: z.object({ text: z.string(), task: graded.shape.task }).optional(),
  });
  const run = z.object({
    id, created: z.number().int().positive().max(8640000000000000), timed: z.boolean(),
    mode: z.enum(['mock', 'drill']), questions: z.array(question).min(1).max(11),
    takes: z.array(take).min(1).max(11), complete: z.boolean(), reason: z.string(),
  });
  const manifest = z.object({
    format: z.literal('SpeakUp-TOEIC-1'), owner: z.string(), runs: z.array(run).min(1),
  });
  // A bounded UTF-8 header followed by raw WebM clips in take order.
  // Blob slices avoid base64 expansion and keep long recordings out of JS strings.
  async function exportFile() {
    const rows = (await list()).filter(r => r.takes.length > 0);
    if (!rows.length) { notice.textContent = '이 계정에 저장된 토스 녹음이 없어요.'; return; }
    const header = new TextEncoder().encode(JSON.stringify(manifest.parse({
      format: 'SpeakUp-TOEIC-1', owner, runs: rows,
    })));
    if (header.length > limit) throw Error();
    const prefix = new DataView(new ArrayBuffer(4));
    prefix.setUint32(0, header.length);
    const parts: BlobPart[] = [prefix.buffer, header];
    for (const row of rows) for (const item of row.takes) {
      const clip = await audio(item.id);
      if (!clip || clip.size !== item.bytes) throw Error();
      parts.push(clip);
    }
    await verifyOwner();
    const link = document.createElement('a');
    link.href = URL.createObjectURL(new Blob(parts, { type: 'application/octet-stream' }));
    link.download = 'SpeakUp-TOEIC-' + new Date().toISOString().slice(0, 10) + '.speakup';
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 60000);
    notice.textContent = rows.length + '개 기록을 준비했어요. 저장 후 앱의 ‘기록 이전 → 토스 기록 가져오기’를 선택하세요.';
  }

  async function restore(file: File) {
    const size = new DataView(await file.slice(0, 4).arrayBuffer()).getUint32(0);
    if (size > limit || size + 4 >= file.size) throw Error();
    let offset = 4 + size;
    const data = manifest.parse(JSON.parse(await file.slice(4, offset).text()));
    if (data.owner !== owner) { notice.textContent = '내보낼 때와 같은 계정으로 로그인하세요.'; return; }
    const clips = new Map<string, Blob>();
    const runIds = new Set<string>();
    for (const row of data.runs) {
      if (runIds.has(row.id) || (row.complete && row.questions.length !== row.takes.length)) throw Error();
      runIds.add(row.id);
      for (const [i, item] of row.takes.entries()) {
        if (row.questions[i] !== item.question || clips.has(item.id) || offset + item.bytes > file.size) throw Error();
        const blob = file.slice(offset, offset + item.bytes, 'audio/webm;codecs=opus');
        if (new DataView(await blob.slice(0, 4).arrayBuffer()).getUint32(0) !== 0x1a45dfa3) throw Error();
        // WebKit can persist the entire backing File when a slice is put into
        // IndexedDB. Materialize each recording so playback starts at byte zero.
        const bytes = await blob.arrayBuffer();
        if (bytes.byteLength !== item.bytes) throw Error();
        clips.set(item.id, new Blob([bytes], { type: blob.type }));
        offset += item.bytes;
      }
    }
    if (offset !== file.size) throw Error();
    await verifyOwner();
    const added = await mergeHistory(data.runs, clips);
    notice.textContent = '가져온 기록 ' + added + '개 · 이미 있는 기록 ' + (data.runs.length - added) + '개';
  }

  how.textContent = save
    ? 'Chrome의 토스 녹음과 피드백을 한 파일로 저장해요. 이 브라우저의 기록도 그대로 남아요.'
    : 'Chrome에서 내보낸 .speakup 파일을 선택하세요. 같은 계정의 새 기록만 추가하고 기존 답변은 유지해요.';
  action.textContent = save ? '이 Mac에 기록 저장' : '파일 선택하고 가져오기';
  action.hidden = false;
  async function perform(task: () => Promise<void>) {
    action.disabled = true;
    notice.textContent = '기록을 확인하고 있어요.';
    try { await task(); }
    catch { notice.textContent = '기록을 옮기지 못했어요. 원본 파일과 저장 공간을 확인하세요. 기존 기록은 그대로예요.'; }
    finally { action.disabled = false; input.value = ''; }
  }
  action.onclick = () => save ? void perform(exportFile) : input.click();
  input.onchange = () => {
    const file = input.files?.[0];
    if (file) void perform(() => restore(file));
  };
}

setup().catch(() => {
  how.textContent = '먼저 아래 복습 기록에서 로그인하고 ‘기록 이전’ 메뉴를 다시 열어 주세요.';
});
