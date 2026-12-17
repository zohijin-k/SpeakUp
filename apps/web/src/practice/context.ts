import { scoped, getActiveUser, saveRemoteSession } from '../app-api';
import { createProject, getCurrentProject, getProjectById } from '../project-store';
const params = new URLSearchParams(location.search);
const projectId = params.get('projectId') || localStorage.getItem(scoped('speakup-current-project-id')) || '';
const existingId = params.get('sessionId');
if (existingId && !(await fetch('/api/sessions/' + encodeURIComponent(existingId))).ok) {
  location.replace('create-project.html');
  throw new Error('세션 접근 불가');
}
const projectRef = params.get('project')
  ? createProject(params.get('project')!)
  : getProjectById(projectId) || getCurrentProject();
const projectName = params.get('project') || projectRef?.name || '오늘의 말하기 연습';
const typeName = params.get('type') || 'free';

const situationName =
  params.get('situation') || localStorage.getItem(scoped('speakup-practice-situation')) || '';
const goals = (params.get('goal') || '말 속도')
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
};
export { SCENARIO_MAP };
