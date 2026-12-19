// Builds compare.html from the pairs in before/ and after/. Only scenes captured at the same size in
// both folders are listed. node artifacts/phase5.2/tests/compare.mjs
import fs from 'node:fs';
const d = 'artifacts/phase5.2/';
const notes = {
  'opic-interests': '오픽 관심 주제 설정 · 설문만 내부 스크롤, 저장·선택 수·주요 버튼은 하단 고정',
  'opic-survey': '오픽 모의고사 설문 · 중복 “연습 목록” 링크 제거, 하단 고정 영역',
  'opic-survey-all': '오픽 설문 · 전체 선택 상태',
  'opic-level': '오픽 난이도 선택 · 설문 다음 단계로 분리(이전에는 같은 화면 아래쪽)',
  'opic-review': '오픽 복습 · 내 답변 → 핵심 피드백 → 교정 순서, 재시도 버튼 하단 고정',
  'opic-review-check': '오픽 복습 · 전사 확인이 필요한 답변',
  'opic-records': '오픽 기록 및 복습 · 중복 링크 제거',
  'opic-legacy-entry': '이전 방식 오픽 진입(최종 검토) · 녹음 시작 화면 대신 가장 최근 저장 답변',
  'opic-legacy-answer': '이전 방식 오픽 저장 답변(최종 검토) · 조회와 복기 전용, 새 연습은 현재 오픽 연습으로',
  'toeic-review-clean': '토익스피킹 피드백 · 고칠 점이 없는 답변(같은 문장을 두 번 보여 주지 않음)',
  'toeic-review-check': '토익스피킹 피드백 · 전사 확인이 필요한 답변',
  'toeic-review-grammar': '토익스피킹 피드백 · 문법 후보와 불확실 단어',
  'toeic-review-long': '토익스피킹 피드백 · 긴 답변',
  'toeic-transcript': '토익스피킹 전사 탭 · 불확실 단어 표시, 단어별 수치는 접힘',
  'toeic-confirm': '토익스피킹 전사 확인·수정 · 들어 볼 곳과 재생기를 입력란 위에',
  'toeic-metrics': '토익스피킹 측정 탭 · 측정값 목록과 미측정 표기',
  'toeic-compare': '토익스피킹 비교 탭 · 첫 시도와 최근 시도 나란히',
  'toeic-compare-single': '토익스피킹 비교 탭 · 답변이 하나뿐일 때',
  'toeic-mock': '토익스피킹 모의고사 안내 · 준비 시간과 답변 시간 구분',
  'toeic-drill': '토익스피킹 집중 연습 · 중복 “QUESTION n / 11” 제거',
  'toeic-last': '토익스피킹 마지막 문항 · 버튼명이 동작과 일치',
  'report-camera-coaching': '자유 연습 리포트(카메라) · 저장·내보내기 메뉴 통합, 점수 범위 표시, 추천 목표 점수 제거(최종 검토)',
  'report-camera-timeline': '자유 연습 리포트(카메라) · 그래프 축 이름과 단위',
  'report-camera-metrics': '자유 연습 리포트(카메라) · 측정 근거',
  'report-voice-coaching': '자유 연습 리포트(음성) · 음성 복기, MP4 없음',
  'report-voice-timeline': '자유 연습 리포트(음성) · 구간 분석',
  'report-voice-metrics': '자유 연습 리포트(음성) · 측정 근거',
  'report-avatar-coaching': '자유 연습 리포트(아바타) · 아바타 복기',
  'report-menu': '자유 연습 리포트 모바일 · 저장·내보내기 메뉴',
  growth: '성장 분석 · 읽기 쉬운 눈금, 단위, 비교 범위와 표본 수',
  'empty-growth': '성장 분석 빈 상태 · 변경 없음(기록이 없으면 지표 선택을 숨기는 기존 동작 확인용)',
  'free-voice': '자유 연습 음성 모드 · 대기',
  'free-voice-recording': '자유 연습 음성 모드 · 녹음 중',
  'fault-avatar-model': '아바타 추적 모델 초기화 실패 · 오류에 초록색 표시 없음',
  'fault-mic-denied': '마이크 권한 거부 · 오류에 초록색 표시 없음',
  'guest-home': '비회원 홈 · 같은 가이드로 가는 중복 링크 제거',
};
const after = new Set(fs.readdirSync(d + 'after'));
const pairs = fs
  .readdirSync(d + 'before')
  .filter((f) => after.has(f))
  .map((f) => {
    const [, scene, size] = f.match(/^(.*)-(\d+x\d+)\.jpg$/);
    return { scene, size, file: f };
  });
const scenes = [...new Set(pairs.map((p) => p.scene))].sort(
  (a, b) => Object.keys(notes).indexOf(a) - Object.keys(notes).indexOf(b),
);
const missing = scenes.filter((s) => !notes[s]);
if (missing.length) throw Error('no caption for ' + missing.join(', '));
const data = scenes.map((scene) => ({
  scene,
  note: notes[scene],
  sizes: pairs.filter((p) => p.scene === scene).map((p) => p.size),
}));
fs.writeFileSync(
  d + 'compare.html',
  `<!doctype html>
<html lang="ko">
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width,initial-scale=1" />
<title>SpeakUp · Phase 5.2 화면 비교</title>
<style>
  * { box-sizing: border-box; }
  body { font: 16px/1.5 'Apple SD Gothic Neo', system-ui, sans-serif; color: #16233a; background: #f5f7fa; margin: 0; padding: clamp(12px, 3vw, 40px); }
  header, nav, main, footer { max-width: 1800px; margin: auto; }
  h1 { font-size: 24px; letter-spacing: -0.04em; margin: 0 0 4px; }
  p { margin: 0; color: #56657b; }
  nav { display: flex; gap: 10px; flex-wrap: wrap; align-items: center; margin-block: 16px; }
  select, button { min-height: 44px; font: inherit; color: inherit; background: white; border: 1px solid #dce3ef; border-radius: 11px; padding: 8px 14px; max-width: 100%; }
  button { cursor: pointer; }
  button[aria-pressed='true'] { background: #215bd6; color: white; border-color: transparent; }
  main { display: grid; grid-template-columns: 1fr 1fr; gap: 16px; align-items: start; }
  main.phone { grid-template-columns: repeat(2, minmax(0, 390px)); justify-content: center; }
  figure { margin: 0; min-width: 0; }
  figcaption { font-weight: 600; margin-bottom: 6px; }
  figcaption b { color: #215bd6; }
  img { display: block; width: 100%; height: auto; border: 1px solid #dce3ef; border-radius: 10px; background: white; }
  footer { margin-top: 16px; font-size: 14px; color: #56657b; }
  @media (max-width: 800px) { main:not(.phone) { grid-template-columns: 1fr; } }
</style>
<header>
  <h1>SpeakUp · Phase 5.2 화면 비교</h1>
  <p id="note"></p>
</header>
<nav>
  <button id="prev" aria-label="이전 화면">←</button>
  <select id="scene" aria-label="화면"></select>
  <button id="next" aria-label="다음 화면">→</button>
  <span id="sizes"></span>
</nav>
<main>
  <figure><figcaption>변경 전 · <span>Frontend V1 (b6305f3)</span></figcaption><img id="before" alt="변경 전 화면" /></figure>
  <figure><figcaption><b>변경 후</b> · Phase 5.2</figcaption><img id="after" alt="변경 후 화면" /></figure>
</main>
<footer>같은 계정 자료와 같은 창 크기에서 캡처했다. 왼쪽과 오른쪽은 항상 같은 해상도다. 가상 장치와 음소거 환경, 임시 QA 스택에서 만든 화면이다.</footer>
<script>
  const data = ${JSON.stringify(data)};
  const scene = document.getElementById('scene');
  const sizes = document.getElementById('sizes');
  let size = '';
  data.forEach((d, i) => scene.add(new Option(i + 1 + ' / ' + data.length + ' · ' + d.note, d.scene)));
  function draw() {
    const d = data[scene.selectedIndex];
    if (!d.sizes.includes(size)) size = d.sizes[0];
    document.getElementById('note').textContent = d.note;
    sizes.replaceChildren(
      ...d.sizes.map((s) => {
        const b = document.createElement('button');
        b.textContent = s.replace('x', ' × ');
        b.setAttribute('aria-pressed', String(s === size));
        b.onclick = () => {
          size = s;
          draw();
        };
        return b;
      }),
    );
    document.querySelector('main').classList.toggle('phone', Number(size.split('x')[0]) < 700);
    for (const side of ['before', 'after']) document.getElementById(side).src = side + '/' + d.scene + '-' + size + '.jpg';
    history.replaceState(null, '', '#' + d.scene + '/' + size);
  }
  const [wanted, wantedSize] = decodeURIComponent(location.hash.slice(1)).split('/');
  scene.selectedIndex = Math.max(0, data.findIndex((d) => d.scene === wanted));
  size = wantedSize || '';
  scene.onchange = draw;
  document.getElementById('prev').onclick = () => {
    scene.selectedIndex = (scene.selectedIndex + data.length - 1) % data.length;
    draw();
  };
  document.getElementById('next').onclick = () => {
    scene.selectedIndex = (scene.selectedIndex + 1) % data.length;
    draw();
  };
  draw();
</script>
</html>
`,
);
console.log('compare.html', data.length, 'scenes', pairs.length, 'pairs');
