import { formatClock } from '../clock';
import { monitor } from '../practice/dial';
import { requestDevices, deviceError } from '../practice/devices';
import { visit } from '../preferences';
import { phase, remaining } from './clock';
import { plan, preflight, type Question, type Setup } from './plan';
import { exclusive, checkpoint, draft, save, route, reviewUrl, type Run, type Answer } from './store';
import { btn, byId, esc, note, page, player, primary, settle } from './ui';

const state = (s: string) => (document.body.dataset.state = s);
const clock = (ms: number) => formatClock(Math.ceil(ms / 1000));
const cache = new Map<string, Blob>();
let cancelSound: (() => void) | undefined;
let sound: HTMLAudioElement | undefined, device: AbortController | undefined;
let timer = 0,
  started = 0,
  saving = false,
  closed = false;
function release() {
  device?.abort();
  device = undefined;
  if (sound) {
    cancelSound?.();
    cancelSound = undefined;
    sound.pause();
    URL.revokeObjectURL(sound.src);
    sound = undefined;
  }
}
for (const event of ['pagehide', 'workspaceleave'])
  window.addEventListener(event, () => {
    closed = true;
    clearInterval(timer);
    release();
  });
window.addEventListener('beforeunload', (e) => {
  if (device || saving) {
    e.preventDefault();
    e.returnValue = true;
  }
});
async function listen(q: Pick<Question, 'audio_asset'>) {
  if (device || sound) throw Error('녹음이나 재생이 끝날 때까지 기다려 주세요.');
  const src = q.audio_asset;
  if (!cache.has(src)) {
    const response = await fetch(src, { cache: 'force-cache', signal: AbortSignal.timeout(12000) });
    if (!response.ok) throw Error();
    cache.set(src, await response.blob());
  }
  if (closed || device) throw Error();
  const audio = (sound = new Audio(URL.createObjectURL(cache.get(src)!)));
  try {
    await new Promise<void>((resolve, reject) => {
      const watchdog = setTimeout(reject, 45000);
      cancelSound = () => {
        clearTimeout(watchdog);
        reject();
      };
      audio.onended = () => {
        clearTimeout(watchdog);
        resolve();
      };
      audio.onerror = () => {
        clearTimeout(watchdog);
        reject();
      };
      audio.play().catch(reject);
    });
  } catch (e) {
    cache.delete(src);
    throw e;
  } finally {
    if (sound === audio) release();
  }
}
interface Clip {
  blob: Blob;
  elapsed: number;
  interrupted?: boolean;
}
async function capture(
  run: Run | undefined,
  ready: (stop: () => void) => void,
  done: (clip: Clip) => Promise<void>,
  failure: (msg: string) => void,
) {
  const control = (device = new AbortController());
  let recorder: MediaRecorder | undefined;
  let interrupted = false,
    elapsed = 0;
  const parts: Blob[] = [];
  const stop = () => {
    if (!recorder || control.signal.aborted) return;
    elapsed = Date.now() - started;
    saving = true;
    if (recorder.state !== 'inactive') recorder.stop();
    control.abort();
  };
  const lost = () => {
    interrupted = true;
    stop();
  };
  try {
    const { mic } = await requestDevices('voice', control.signal, lost);
    recorder = new MediaRecorder(mic, { mimeType: 'audio/webm;codecs=opus', audioBitsPerSecond: 96000 });
    recorder.ondataavailable = (e) => {
      if (!e.data.size) return;
      parts.push(e.data);
      if (run)
        void checkpoint(run, parts.length, e.data, Date.now() - started).catch(() =>
          note('임시 보관 실패 · 페이지를 유지하고 녹음을 종료해 주세요.'),
        );
    };
    recorder.onerror = lost;
    recorder.onstop = async () => {
      if (!control.signal.aborted) lost();
      if (closed) return;
      release();
      saving = false;
      if (!parts.length) return failure('녹음이 비어 있습니다. 장치를 확인해 주세요.');
      await done({ blob: new Blob(parts, { type: 'audio/webm' }), elapsed, interrupted });
    };
    control.signal.addEventListener(
      'abort',
      () => {
        if (recorder?.state === 'recording') recorder.stop();
      },
      { once: true },
    );
    recorder.start(1000);
    started = Date.now();
    ready(stop);
    monitor(mic, control.signal);
  } catch (e) {
    release();
    if (!closed) failure(deviceError(e, 'voice'));
  }
}
export function check(
  sample: Pick<Question, 'audio_asset' | 'prompt'>,
  begin: () => Promise<void>,
  clip?: Clip,
) {
  state('device');
  function failure(msg: string) {
    check(sample, begin);
    note(msg);
  }
  const replay = () => {
    (byId('answer') as HTMLAudioElement | null)?.pause();
    page('장치 점검', '<h2>샘플 질문 재생 중</h2>', '', true);
    return listen(sample).then(
      () => sampleRecord(),
      () => failure('질문 음원을 재생할 수 없습니다. 다시 시도해 주세요.'),
    );
  };
  function sampleRecord() {
    page(
      '답변 연습',
      '<h2 lang="en">' +
        esc(sample.prompt) +
        '</h2><p>시험 전 연습은 분석하거나 저장하지 않습니다.</p>' +
        primary('마이크 점검 시작', () => {
          page('장치 점검', '<p>마이크 권한 확인 중</p>', '', true);
          return capture(
            undefined,
            (stop) =>
              page(
                '장치 점검',
                '<h2>연습 녹음 중</h2><div class="wave"></div>' + primary('연습 녹음 종료', stop),
                '',
                true,
              ),
            async (c) => (c.interrupted ? failure('장치 연결이 끊겼어요.') : check(sample, begin, c)),
            failure,
          );
        }),
      '',
      true,
    );
  }
  page(
    clip ? '시험 안내' : '장치 점검',
    clip
      ? '<h2>내 목소리를 재생해 확인하세요</h2><audio id="answer" controls></audio><p>첫 7문항 후 수준을 다시 선택합니다. 청취와 난이도 선택을 포함해 총 40분입니다. 문항당 두 번까지 듣고 녹음을 시작하세요. 다음으로 이동하면 답변이 확정됩니다.</p><p>실전 중 힌트와 교정은 제공되지 않습니다. 종료 후 저장한 답변을 분석하세요.</p><div class="bar">' +
          btn('다시 점검', replay) +
          primary('본시험 시작', () => {
            (byId('answer') as HTMLAudioElement).pause();
            return begin();
          }) +
          '</div>'
      : '<h2>샘플 질문을 듣고 짧게 답해 보세요</h2><p>음성만 사용합니다. 헤드폰이나 이어폰을 준비해 주세요.</p>' +
          primary('샘플 질문 듣기', replay),
    '<a class="link" href="' + route + '">나가기</a>',
    true,
  );
  void player(clip?.blob);
}

export async function start(bank: Question[], setup: Setup, practice?: Question, remember = false) {
  const questions = practice ? [{ ...practice, reason: '직접 선택' }] : preflight(bank, setup);
  if (!remember) for (const q of questions) q.reason = q.reason.replace('설문 관심 주제', '개인화 구성');
  const run: Run = {
    ...setup,
    survey: remember ? setup.survey : [],
    questions,
    id: crypto.randomUUID(),
    created: Date.now(),
    rev: 0,
    mock: !practice,
    answers: [],
    plays: 0,
  };
  await save(run, {});
  visit('opic');
  history.replaceState(null, '', reviewUrl(run, 0));
  await resume(run, bank, setup.survey);
}
export async function resume(run: Run, bank: Question[], survey = run.survey) {
  return exclusive(run, () => conduct(run, bank, survey), true);
}
async function conduct(run: Run, bank: Question[], survey: string[]) {
  let busy = false,
    ending = '',
    stopRecording: (() => void) | undefined;
  let reveal = !run.mock,
    help = false;
  const expired = () => run.mock && !remaining(run.created);
  const current = () => run.questions[run.answers.length];
  const time = () =>
    run.mock
      ? '<time id="left">' + clock(remaining(run.created)) + '</time>'
      : '<a class="link" href="' + route + '">연습 목록</a>';
  function render(content: string) {
    const n = run.answers.length;
    page(
      run.mock
        ? '세션 ' +
            (n < 7 ? '1' : '2') +
            ' · ' +
            (n + 1) +
            '번' +
            (run.delta != null ? ' / ' + run.questions.length : '')
        : '오픽 연습',
      content,
      time(),
      true,
    );
  }
  async function commit(clip?: Clip, skip = false) {
    if (busy) return;
    busy = saving = true;
    state('commit');
    render('<p>답변 저장 중</p>');
    try {
      const answers = run.answers.slice();
      if (clip || skip) {
        const a: Answer = {
          id: crypto.randomUUID(),
          plays: run.plays,
          created: Date.now(),
          elapsed: clip?.elapsed ?? 0,
          skipped: skip,
          interrupted: clip?.interrupted,
        };
        answers.push(a);
      }
      const complete = answers.length === run.questions.length && (!run.mock || run.delta != null);
      const end = expired() ? '시간 만료' : ending || (complete ? '완료' : '');
      await save(run, { answers, plays: 0, end }, clip?.blob);
    } catch {
      busy = false;
      state('error');
      render(
        '<h2>저장하지 못했습니다</h2><p>페이지를 닫지 말고 저장 공간과 다른 탭을 확인하세요.</p>' +
          primary('저장 재시도', () => commit(clip, skip)),
      );
      return;
    }
    busy = saving = false;
    if (run.end) {
      clearInterval(timer);
      release();
      closed = true;
      location.replace(run.answers.length ? reviewUrl(run, 0) : route + '&records');
    } else {
      advance();
      if (!closed) settle();
      if (clip?.interrupted) note('장치 연결이 끊겨 직전 답변을 가능한 구간까지 보존했습니다.');
    }
  }
  function finish(reason: string) {
    ending = reason;
    if (stopRecording) {
      stopRecording();
      stopRecording = undefined;
      return;
    }
    if (device) {
      release();
      busy = false;
    }
    if (sound) release();
    if (!busy && !saving) void commit();
  }
  function tick() {
    if (byId('left')) byId('left').textContent = clock(remaining(run.created));
    if (byId('elapsed')) byId('elapsed').textContent = formatClock((Date.now() - started) / 1000);
    if (expired() && !ending) finish('시간 만료');
  }
  const end = () =>
    run.mock
      ? btn(
          '조기 종료',
          () => {
            if (confirm('현재까지 답변을 보관하고 시험을 마칠까요?')) finish('조기 종료');
          },
          'link',
        )
      : '';
  async function play() {
    if (busy || device || expired() || (run.mock && run.plays >= 2)) return;
    busy = true;
    state('playback');
    render('<span class="kicker">SpeakUp · Riley</span><h2>질문 재생 중</h2>');
    const plays = run.plays;
    try {
      // Reserve a listen before audio starts, including across reloads.
      await save(run, { plays: plays + 1 });
      if (!ending) await listen(current());
      busy = false;
      advance();
    } catch {
      if (!ending && run.plays > plays) await save(run, { plays }).catch(() => {});
      busy = false;
      advance();
      note('질문을 재생하지 못했습니다. 연결과 저장 공간을 확인해 주세요.');
    }
  }
  function record() {
    if (busy || device || sound || expired()) return;
    busy = true;
    state('permission');
    render('<p>마이크 확인 중</p>');
    return capture(
      run,
      (stop) => {
        state('recording');
        stopRecording = stop;
        render(
          '<span class="kicker">● 녹음 중</span><time id="elapsed">00:00</time><div class="wave"></div>' +
            (!run.mock && reveal ? '<p lang="en">' + esc(current().prompt) + '</p>' : '') +
            primary(run.mock ? '답변 저장 후 다음' : '녹음 종료', stop) +
            end(),
        );
      },
      async (clip) => {
        stopRecording = undefined;
        busy = false;
        await commit(clip);
      },
      (msg) => {
        if (ending && (closed || saving)) return;
        stopRecording = undefined;
        busy = false;
        advance();
        note(msg);
      },
    );
  }
  function advance() {
    if (closed) return;
    if (ending || expired()) return finish(ending || '시간 만료');
    const n = run.answers.length;
    if (run.mock && phase(run.created, n, run.questions.length, run.delta != null) === 'adjust') {
      state('adjust');
      page(
        '난이도 재조정',
        '<h2>두 번째 세션을 선택하세요</h2><p>첫 세션 수준 ' +
          run.level +
          ' · 남은 시간에 이어서 진행합니다.</p><div class="bar">' +
          [-1, 0, 1]
            .map((d) => {
              const l = run.level + d;
              if (l < 1 || l > 6) return '';
              return btn(['더 쉽게', '비슷하게', '더 어렵게'][d + 1] + ' · ' + l, async () => {
                if (busy || expired()) return;
                const more = plan(bank, { ...run, survey }, run.questions, d);
                if (!run.survey.length)
                  for (const q of more) q.reason = q.reason.replace('설문 관심 주제', '개인화 구성');
                busy = true;
                try {
                  await save(run, { delta: d, questions: [...run.questions, ...more] });
                } finally {
                  busy = false;
                  advance();
                }
              });
            })
            .join('') +
          '</div>' +
          end(),
        time(),
        true,
      );
      return;
    }
    state('ready');
    const q = current();
    render(
      (run.mock
        ? '<span class="kicker">SpeakUp · Riley</span><h2>' +
          (run.plays ? '질문 청취 완료' : '질문을 들어 보세요') +
          '</h2><p>청취 ' +
          run.plays +
          ' / 2 · 남은 재청취 ' +
          (run.plays >= 2 ? 0 : 1) +
          '회</p>'
        : '<span class="kicker">' +
          esc(q.topic) +
          ' · ' +
          esc(q.label) +
          ' · 수준 ' +
          q.difficulty +
          '</span>' +
          (reveal
            ? '<h2 class="prompt" lang="en">' + esc(q.prompt) + '</h2>'
            : '<h2>질문을 듣고 답해 보세요</h2>') +
          '<div class="bar">' +
          btn(
            reveal ? '질문 가리기' : '질문 보기',
            () => {
              reveal = !reveal;
              advance();
            },
            'link',
          ) +
          btn(
            help ? '힌트 닫기' : '힌트 보기',
            () => {
              help = !help;
              advance();
            },
            'link',
          ) +
          '</div>' +
          (help
            ? '<p>' +
              esc(q.evaluation_guidelines) +
              '<br>' +
              esc(q.expected_communicative_tasks.join(' · ')) +
              '</p>'
            : '')) +
        '<div class="bar">' +
        (!run.mock || run.plays < 2 ? btn(run.plays ? '다시 듣기' : '질문 듣기', play) : '') +
        (!run.mock || run.plays ? primary('답변 녹음 시작', record) : '') +
        '</div>' +
        (run.mock
          ? '<div class="bar">' +
            btn('무응답으로 이동', () => commit(undefined, true), 'link') +
            end() +
            '</div>'
          : '<p>시간 제한 없이 말한 뒤 직접 종료하세요.</p>'),
    );
  }
  const saved = await draft(run);
  timer = window.setInterval(tick, 200);
  if (saved) await commit({ ...saved, interrupted: true });
  else advance();
}
