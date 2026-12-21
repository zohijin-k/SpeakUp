import { continueMock } from './mock-interview';
import { checkAnswer, spokenText } from './answer-review';
import { uploadForAnalysis } from './audio-upload';
import { modes } from './practice/mode';
import { touchProject } from './project-store';
import type { ComprehensiveReport } from './review/types';
import {
  clearPendingAnalysis,
  getPendingAnalysis,
  sessionMedia,
  clearPendingMedia,
  getCompletedSession,
  saveCompletedSession,
  type Stage,
  setPendingAnalysis,
} from './session-store';

import { getActiveUser, saveRemoteSession } from './app-api';
import { createAggregatorClient, finalizeSession, type AudioAnalysisResult } from './ws/client';

type StepState = 'is-pending' | 'is-current' | 'is-complete';
type Phase = 'video' | 'audio' | 'content' | 'done';

const noteEl = document.querySelector('.loading-note') as HTMLParagraphElement | null;
const stepsEl = document.getElementById('steps') as HTMLDivElement | null;
const headingText = document.querySelector('.page-heading p') as HTMLParagraphElement | null;

const stepDefs = [
  { title: '영상 분석 중', detail: '시선 · 표정 · 움직임 확인' },
  { title: '음성 분석', detail: '말 속도 · 침묵 구간 분석' },
  { title: '종합 평가', detail: '측정 근거와 연습 제안 확인' },
];

const items = stepDefs.map((step) => {
  const row = document.createElement('div');
  row.className = 'loading-step';
  row.innerHTML = `
    <div class="step-state" aria-hidden="true">○</div>
    <div class="loading-copy">
      <strong>${step.title}</strong>
      <p>${step.detail}</p>
    </div>
  `;
  stepsEl?.appendChild(row);
  return row;
});

function setStepState(index: number, state: StepState) {
  const row = items[index];
  if (!row) return;
  row.classList.remove('is-pending', 'is-current', 'is-complete');
  row.classList.add(state);
  const indicator = row.querySelector('.step-state');
  if (!indicator) return;
  if (state === 'is-complete') indicator.textContent = '✓';
  else if (state === 'is-current') indicator.textContent = '●';
  else indicator.textContent = '○';
}

function showPhase(phase: Phase, source: 'live' | 'upload') {
  if (source === 'live') {
    setStepState(0, 'is-complete');
    if (phase === 'audio') {
      setStepState(1, 'is-current');
      setStepState(2, 'is-pending');
      return;
    }
    if (phase === 'content' || phase === 'done') {
      setStepState(1, 'is-complete');
      setStepState(2, phase === 'done' ? 'is-complete' : 'is-current');
      return;
    }
  }

  if (phase === 'video') {
    setStepState(0, 'is-current');
    setStepState(1, 'is-pending');
    setStepState(2, 'is-pending');
  } else if (phase === 'audio') {
    setStepState(0, 'is-complete');
    setStepState(1, 'is-current');
    setStepState(2, 'is-pending');
  } else if (phase === 'content') {
    setStepState(0, 'is-complete');
    setStepState(1, 'is-complete');
    setStepState(2, 'is-current');
  } else {
    setStepState(0, 'is-complete');
    setStepState(1, 'is-complete');
    setStepState(2, 'is-complete');
  }
}

function setStatus(message: string) {
  if (headingText) headingText.textContent = message;
}

function redirectToReport(sessionId: string) {
  const next = new URL('report.html', location.href);
  next.searchParams.set('session', sessionId);
  location.href = next.toString();
}

async function run() {
  const pending = getPendingAnalysis();
  if (!pending) {
    const query = new URLSearchParams(location.search);
    const id = query.get('attempt') || query.get('session');
    if (id && getCompletedSession(id)) {
      location.replace('report.html?session=' + encodeURIComponent(id));
      return;
    }
    document.querySelector('h1')!.textContent = '진행 중인 분석이 없어요';
    setStatus('저장된 답변과 리포트는 학습 기록에서 확인하세요.');
    stepsEl!.hidden = true;
    const link = document.createElement('a');
    link.className = 'btn btn-primary';
    link.href = 'dashboard.html';
    link.textContent = '학습 기록으로';
    noteEl?.replaceChildren(link);
    return;
  }
  if (pending.mode && Object.hasOwn(modes, pending.mode)) {
    document.querySelector('#analysis-mode')!.textContent =
      modes[pending.mode].label + ' 모드 · AI 코칭 준비 중';
    items[0].hidden = pending.mode === 'voice';
    items[0].querySelector('strong')!.textContent = '비언어 신호 수집 단계';
  }
  const stages = (pending.stages ??= {});
  let stage: Stage = 'media';
  function mark(key: Stage, status: 'running' | 'complete' | 'failed' | 'withheld', error?: string) {
    stage = key;
    stages[key] = { status, error };
    setPendingAnalysis(pending!);
  }

  // The analysis server keeps a running attempt in memory only. If it restarted, the transcript and
  // measurements are still here: open the same attempt again instead of repeating the same error.
  async function finalize(audio: AudioAnalysisResult | null | undefined, retry = false, prepare = false) {
    const { sessionId, attempt, scenario, goal, mode, source } = pending!;
    try {
      return await finalizeSession(sessionId, audio, '', attempt, retry, prepare);
    } catch (e) {
      if (!(e instanceof Error) || e.message !== 'attempt expired' || !pending!.audio) throw e;
      if (source === 'upload') {
        pending!.visionComplete = false;
        setPendingAnalysis(pending!);
        throw new Error('분석 서버가 다시 시작되었습니다. 다시 시도하면 영상 신호부터 다시 측정합니다.');
      }
      // Live camera signals cannot be measured again. Keep the report that already holds them.
      if (!prepare && mode !== 'voice') throw e;
      const client = createAggregatorClient();
      await client.start(sessionId, scenario, goal, attempt, mode);
      client.close();
      return finalizeSession(sessionId, pending!.audio, '', attempt, retry, prepare);
    }
  }

  try {
    const media = await sessionMedia(pending, 'replay');
    if (!media) throw new Error('저장된 연습 파일을 확인할 수 없습니다.');
    mark('media', 'complete');
    const file = new File([media.blob], media.filename, { type: media.mimeType });
    let report = pending.report;
    // Only visual sampling differs. Both paths use the same evidence and retry contract.
    if (pending.source === 'upload' && !report && !pending.visionComplete) {
      stage = 'signals';
      showPhase('video', 'upload');
      const { collectUploadedVision } = await import('./upload-analyze');
      const { createLandmarkers } = await import('./mediapipe/landmarkers');
      await collectUploadedVision(file, {
        attempt: pending.attempt,
        sessionId: pending.sessionId,
        scenario: pending.scenario,
        focusGoals: pending.goal,
        landmarkers: await createLandmarkers(),
        aggregator: createAggregatorClient(),
        setStatus,
        onPhaseChange: (phase) => showPhase(phase, 'upload'),
      });
      pending.visionComplete = true;
      setPendingAnalysis(pending);
    }
    if (
      !report ||
      !stages.ai ||
      stages.ai.status === 'running' ||
      (stages.ai?.status === 'failed' && stages.save?.status !== 'failed')
    ) {
      if (!pending.audio) {
        showPhase('audio', pending.source);
        setStatus('음성을 전사하고 구간별 신호를 분석하고 있어요.');
        const resume = Boolean(stages.stt);
        mark(stages.stt?.status === 'complete' ? 'signals' : 'stt', 'running');
        const input = await sessionMedia(pending, 'analysis');
        if (!input) throw new Error('분석 파일의 모드와 세션을 확인해 주세요.');
        pending.audio =
          (await uploadForAnalysis(
            input.blob,
            pending.sessionId,
            input.filename,
            'ko',
            pending.attempt,
            resume,
          )) ?? undefined;
        if (!pending.audio) throw new Error('전사 결과 없음');
        mark('stt', 'complete');
        mark('signals', 'complete');
      }
      showPhase('content', pending.source);
      setStatus('규칙 분석과 AI 종합 평가를 진행하고 있어요.');
      type Result = {
        report: ComprehensiveReport;
        ai_status: string;
        reason?: string;
        events: import('./session-store').CompletedSession['events'];
      };
      if (stages.rules?.status !== 'complete') {
        mark('rules', 'running');
        const rules = (await finalize(pending.audio, false, true)) as Result;
        if (!rules?.report) throw new Error('정량 분석 결과 없음');
        pending.report = rules.report;
        pending.events = rules.events;
        if (rules.ai_status === 'withheld') mark('ai', 'withheld', rules.reason);
        mark('rules', 'complete');
      }
      if (stages.ai?.status !== 'withheld') {
        setStatus('정량 분석 완료 · AI 종합 평가 중');
        const retry = stages.ai?.status === 'failed';
        mark('ai', 'running');
        try {
          const result = (await finalize(null, retry)) as Result;
          if (result.ai_status === 'withheld') {
            pending.report = result.report;
            mark('ai', 'withheld', result.reason);
          } else if (result.ai_status !== 'complete' || !result.report?.overall_summary) {
            throw new Error(result.reason || 'AI 응답 검증 실패');
          } else {
            pending.report = result.report;
            mark('ai', 'complete');
          }
        } catch (e) {
          mark('ai', 'failed', e instanceof Error ? e.message : 'AI 연결 실패');
        }
      }
      report = pending.report;
    }
    if (!report) throw new Error('저장할 리포트가 없습니다.');
    showPhase('done', pending.source);
    setStatus('리포트를 저장하고 있어요.');
    mark('save', 'running');
    const user = getActiveUser()!;
    const partial = stages.ai?.status === 'failed';
    await saveRemoteSession({
      id: pending.sessionId,
      user_id: user.id,
      title: pending.project,
      scenario: pending.type,
      situation: pending.situation || pending.project,
      focus_goals: pending.sessionGoals ?? pending.goal,
      source: pending.source,
      status: partial || stages.ai?.status === 'withheld' ? 'quantitative' : 'completed',
      last_report: { ...report, mode: pending.mode, ai_status: stages.ai?.status, attempt: pending.attempt },
    });
    const { audio, analysisAudioId, sessionGoals, ...session } = pending;
    const previous = getCompletedSession(pending.attempt ?? pending.sessionId);
    const completed: import('./session-store').CompletedSession = {
      ...session, report, answer: previous?.answer, stages: { ...stages, save: { status: 'complete' } },
    };
    saveCompletedSession(completed);
    try { touchProject(pending.projectId); } catch { /* The report is already saved. */ }
    if (partial) mark('save', 'complete');
    else {
      clearPendingAnalysis();
      if (pending.mode === 'avatar' && analysisAudioId) {
        // A cleanup failure must not resurrect a completed attempt.
        try {
          if (await sessionMedia(pending, 'analysis')) await clearPendingMedia(analysisAudioId);
        } catch {
          /* IndexedDB unavailable */
        }
      }
    }
    if (completed.mock && completed.question && !previous?.answer) {
      const id = completed.attempt ?? completed.sessionId;
      setStatus('답변을 확인하고 다음 질문을 준비하고 있어요.');
      const link = document.createElement('a');
      link.className = 'btn btn-primary';
      link.href = 'report.html?session=' + encodeURIComponent(id);
      link.textContent = '전달력 리포트 먼저 보기';
      noteEl?.replaceChildren(link);
      try {
        const text = spokenText(completed);
        const review = await checkAnswer(completed, text);
        const latest = getCompletedSession(id);
        if (latest?.question && latest.sessionId === completed.sessionId && !latest.answer &&
            latest.question.text === completed.question.text && spokenText(latest) === text) {
          latest.answer = { text, review };
          if (latest.mock && latest.question.index + 1 === latest.question.total &&
              (latest.question.follow || !review.follow_up)) latest.mock.end = true;
          saveCompletedSession(latest);
        }
      } catch { /* Retry from the report without repeating the recording. */ }
    }
    const next = !previous && continueMock(completed);
    if (next) location.replace(next);
    else redirectToReport(pending.attempt ?? pending.sessionId);
  } catch (error) {
    const quota = error instanceof DOMException && error.name === 'QuotaExceededError';
    const detail = quota ? '브라우저 저장 공간이 부족해요. 필요한 자료를 내려받고 공간을 확보한 뒤 다시 시도해 주세요.'
      : error instanceof Error ? error.message : '분석 실패';
    if ((error as { stage?: string }).stage === 'signals') {
      mark('stt', 'complete');
      stage = 'signals';
    }
    try {
      mark(stage, 'failed', detail);
    } catch {
      /* browser quota */
    }
    document.querySelector('h1')!.textContent = '분석이 멈췄어요';
    document.querySelector('.loading-step.is-current')?.classList.add('failed');
    setStatus('아래 내용을 확인한 뒤 다시 시도하세요.');
    if (noteEl) {
      const reason = document.createElement('span');
      reason.textContent = detail;
      noteEl.replaceChildren(reason);
      const button = document.createElement('button');
      button.className = 'btn btn-primary';
      button.textContent = '다시 시도';
      button.onclick = () => location.reload();
      noteEl.append(button);
      if (quota) {
        const download = (label: string, filename: string, data: Blob) => {
          const link = document.createElement('a');
          link.textContent = label;
          link.className = 'link';
          link.download = filename;
          link.href = URL.createObjectURL(data);
          noteEl.append(link);
        };
        if (pending.report) download('리포트 내보내기', 'speakup-report.json',
          new Blob([JSON.stringify(pending.report)], { type: 'application/json' }));
        const media = await sessionMedia(pending, 'replay').catch(() => null);
        if (media) download('녹음 내려받기', media.filename, media.blob);
      }
      // With a report the recording belongs to it. Without one, this is the only way to drop it.
      if (!getCompletedSession(pending.attempt ?? pending.sessionId)) {
        const discard = document.createElement('button');
        discard.className = 'link';
        discard.textContent = '이 녹음 지우기';
        discard.onclick = async () => {
          if (!confirm('이 녹음을 지울까요? 되돌릴 수 없습니다.')) return;
          for (const id of [pending.mediaId, pending.analysisAudioId]) if (id) await clearPendingMedia(id);
          clearPendingAnalysis();
          location.replace('dashboard.html');
        };
        noteEl.append(discard);
      }
    }
  }
}

if (navigator.locks)
  void navigator.locks.request(new URLSearchParams(location.search).get('attempt') || 'analysis', run);
else void run();
