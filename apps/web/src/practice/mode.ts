export const modes = {
  camera: { label: '카메라', media: 'original', analysis: 'original' },
  avatar: { label: '아바타', media: 'avatar', analysis: 'audio' },
  voice: { label: '음성', media: 'audio', analysis: 'audio' },
} as const;
export type Mode = keyof typeof modes;
export type MediaKind = (typeof modes)[Mode]['media'];
export type PracticeState =
  | 'prepare'
  | 'permission'
  | 'initializing'
  | 'ready'
  | 'starting'
  | 'recording'
  | 'paused'
  | 'stopping'
  | 'saving'
  | 'analysis'
  | 'error';

export function chooseMode(preferred?: string | null): Promise<Mode> {
  const picker = document.getElementById('mode-picker')!;
  if (preferred && Object.hasOwn(modes, preferred)) {
    const choice = picker.querySelector<HTMLButtonElement>(`[data-mode="${preferred}"]`)!;
    choice.classList.add('preferred');
    choice.setAttribute('aria-description', '기본 모드');
    picker.querySelector('button')!.before(choice);
  }
  return new Promise((resolve) => {
    for (const button of picker.querySelectorAll<HTMLButtonElement>('button[data-mode]')) {
      button.disabled = false;
      if (button.dataset.mode === preferred) button.focus({ preventScroll: true });
      button.onclick = () => {
        const mode = button.dataset.mode as Mode;
        if (!Object.hasOwn(modes, mode) || picker.hidden) return;
        picker.hidden = true;
        for (const other of picker.querySelectorAll('button')) {
          other.disabled = true;
          other.onclick = null;
        }
        resolve(mode);
      };
    }
  });
}

export function measuredGoals(mode: Mode, goals: string[]) {
  if (mode !== 'voice') return goals;
  const speech = goals.filter((goal) => !['시선 처리', '자세', '표정', '제스처', '자신감'].includes(goal));
  return speech.length ? speech : ['말 속도', '필러 표현', '침묵 구간'];
}
