// Shared multipart upload to audio-pipeline /analyze.
// Used by both the live recording flow (practice.ts) and the uploaded-video
// flow (upload-analyze.ts) — same payload shape, same response.

import type { AudioAnalysisResult } from './ws/client';

export async function uploadForAnalysis(
  blobOrFile: Blob,
  sessionId: string,
  filename = 'rec.webm',
  language = 'ko',
  attempt = 'default',
  resume = false,
): Promise<AudioAnalysisResult | null> {
  const fd = new FormData();
  // Use the file's own name if it's a File (preserves extension hint for ffmpeg).
  const name = (blobOrFile as File).name || filename;
  fd.append('attempt', attempt);
  if (!resume) fd.append('audio', blobOrFile, name);
  fd.append('session_id', sessionId);
  fd.append('language', language);
  const r = await fetch('/analyze', { method: 'POST', body: fd });
  if (r.status === 410 && resume) return uploadForAnalysis(blobOrFile, sessionId, filename, language, attempt);
  if (!r.ok) {
    const detail = await r.json().catch(() => ({}));
    console.warn('[audio] /analyze HTTP', r.status, detail);
    throw Object.assign(new Error(detail.error || '음성 분석 실패 ' + r.status), { stage: detail.stage });
  }
  return (await r.json()) as AudioAnalysisResult;
}
