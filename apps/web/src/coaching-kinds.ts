// The Korean speaking menu. Every stored session type belongs to exactly one entry.
export type Kind = 'interview' | 'presentation' | 'free';

export function kindOf(type?: string | null): Kind {
  if (type === 'interview') return 'interview';
  return ['presentation', 'negotiation', 'persuasion', 'online', 'phone'].includes(type ?? '')
    ? 'presentation'
    : 'free';
}

export const kinds = {
  interview: {
    label: 'AI 면접 코칭',
    title: '어떤 면접을 준비하나요?',
    copy: '지원하는 곳과 이력서를 넣으면 AI가 맞춤 질문을 만들고, 답변의 전달력과 자세를 코칭해요.',
    example: '예) 최종 면접 1차 리허설',
    names: ['자기소개', '지원 동기', '경험 질문'],
    quick: '면접 연습',
  },
  presentation: {
    label: '발표',
    title: '어떤 발표를 준비하나요?',
    copy: '발표를 끝까지 말해 보고 전달력과 자세를 코칭받아요.',
    example: '예) 캡스톤 프로젝트 발표',
    names: ['프로젝트 발표', '수업 발표', '대회 발표'],
    quick: '발표 연습',
  },
  free: {
    label: '자유 말하기',
    title: '무엇을 이야기할까요?',
    copy: '떠오르는 주제로 편하게 말하고 전달력과 자세를 코칭받아요.',
    example: '예) 요즘 관심 있는 일',
    names: ['오늘 있었던 일', '좋아하는 일', '자유 주제'],
    quick: '자유 주제',
  },
} satisfies Record<Kind, object>;
