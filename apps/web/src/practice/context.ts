import { prepareMock } from '../mock-interview';
import { scoped, getActiveUser, saveRemoteSession } from '../app-api';
import { questionCard } from './question';
import type { Interview } from '../interview';
import { createProject, getCurrentProject, getProjectById } from '../project-store';
const params = new URLSearchParams(location.search);
const projectId = params.get('projectId') || localStorage.getItem(scoped('speakup-current-project-id')) || '';
const existingId = params.get('sessionId');
let savedGoals: string[] = [];
let interview: Interview | null = null;
if (existingId) {
  const response = await fetch('/api/sessions/' + encodeURIComponent(existingId));
  if (!response.ok) {
    location.replace('create-project.html');
    throw new Error('세션 접근 불가');
  }
  const saved = await response.json();
  savedGoals = saved.focus_goals ?? [];
  interview = saved.interview ?? null;
}
export const mock = existingId && interview ? prepareMock(params, existingId, interview.questions.length) : undefined;
if (interview) {
  params.set('project', 'AI 면접');
  params.delete('situation');
  history.replaceState(history.state, '', location.pathname + '?' + params);
  if (!mock) document.getElementById('page-title')!.textContent = 'AI 면접';
}
const projectRef = params.get('project')
  ? createProject(params.get('project')!)
  : getProjectById(projectId) || getCurrentProject();
const projectName = params.get('project') || projectRef?.name || '오늘의 말하기 연습';
const typeName = params.get('type') || 'free';

const situationName =
  interview ? '' : params.get('situation') || localStorage.getItem(scoped('speakup-practice-situation')) || '';
// A link from a report lists only the goals its mode could measure. The session keeps them all.
const goals = savedGoals.length
  ? savedGoals
  : (params.get('goal') || '말 속도')
      .split(',')
      .map((item) => item.trim())
      .filter(Boolean);

const remoteSessionId =
  existingId ||
  (
    await saveRemoteSession({
      user_id: getActiveUser()!.id,
      title: projectName,
      scenario: typeName,
      situation: situationName,
      focus_goals: goals,
    })
  ).id;

if (!existingId) {
  // Reloading, or coming back from the analysis, continues this session instead of adding one.
  params.set('sessionId', remoteSessionId);
  history.replaceState(history.state, '', location.pathname + '?' + params);
}

if (projectRef) {
  localStorage.setItem(scoped('speakup-current-project-id'), projectRef.id);
  localStorage.setItem(scoped('speakup-project-name'), projectRef.name);
}

const SCENARIO_MAP: Record<string, string> = {
  presentation: 'presentation',
  interview: 'interview',
  negotiation: 'presentation',
  persuasion: 'presentation',
  casual: 'casual',
  daily: 'casual',
  phone: 'customer_service',
  online: 'presentation',
  free: 'presentation',
};

const scenario = params.get('scenario') || SCENARIO_MAP[typeName] || 'presentation';
export const context = {
  sessionId: remoteSessionId,
  projectId: projectRef?.id,
  project: projectName,
  type: typeName,
  situation: situationName,
  scenario,
  goals,
  interview,
  question: questionCard(interview, remoteSessionId),
};
export { SCENARIO_MAP };
