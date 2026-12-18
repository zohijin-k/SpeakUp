export interface Question {
  question_id: string;
  version: number;
  subtopic: string;
  topic: string;
  label: string;
  question_type: string;
  difficulty: number;
  survey_tags: string[];
  prompt: string;
  audio_asset: string;
  cluster_id: string;
  expected_communicative_tasks: string[];
  evaluation_guidelines: string;
}
export type Picked = Question & { reason: string };
export interface Setup {
  level: number;
  seed: number;
  survey: string[];
  recent: string[];
}
const shortage = '선택한 수준의 연계 문항이 부족합니다. 다른 수준을 선택해 주세요.';
export function adjusted(level: number, delta: number) {
  if (
    ![1, 2, 3, 4, 5, 6].includes(level) ||
    ![-1, 0, 1].includes(delta) ||
    level + delta < 1 ||
    level + delta > 6
  )
    throw Error('선택할 수 없는 난이도입니다.');
  return level + delta;
}
export function plan(bank: Question[], setup: Setup, first: Picked[] = [], delta = 0) {
  const { survey, recent } = setup,
    second = first.length > 0;
  const level = adjusted(setup.level, delta);
  if (second && first.length !== 7) throw Error(shortage);
  let seed = (setup.seed + (second ? 7919 : 0)) >>> 0;
  const random = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
  const result: Picked[] = [];
  function add(q: Question | undefined, reason: string) {
    if (
      !q?.prompt ||
      !q.audio_asset ||
      !q.version ||
      [...first, ...result].some((x) => x.question_id === q.question_id || x.prompt === q.prompt)
    )
      throw Error(shortage);
    result.push({ ...q, reason: reason + ' · 수준 ' + level });
  }
  if (!second)
    add(
      bank.find((q) => q.question_type === 'intro' && q.difficulty === level),
      '자기소개',
    );
  const groups = new Map<string, Question[]>();
  for (const q of bank) {
    if (q.question_type === 'intro' || first.some((f) => f.cluster_id === q.cluster_id)) continue;
    const group = groups.get(q.cluster_id) ?? [];
    group.push(q);
    groups.set(q.cluster_id, group);
  }
  const sizes = second ? (level >= 4 ? [3, 3, 2] : [3, 2]) : [3, 3];
  for (const [index, size] of sizes.entries()) {
    const surprise = second && index === sizes.length - 1;
    const candidates = [...groups.values()]
      .filter((group) => group.length >= size)
      .map((group) => {
        const matched = survey.includes(group[0].topic);
        const everyday = group[0].survey_tags[0] === '일상생활';
        const score =
          random() -
          group.filter((q) => recent.includes(q.question_id)).length * 0.24 +
          (surprise ? (everyday ? 4 : 0) + (matched ? 0 : 8) : matched ? 6 : 0);
        return { group, score, matched };
      })
      .sort((a, b) => b.score - a.score);
    if (!candidates.length) throw Error(shortage);
    const { group, matched } = candidates[0];
    groups.delete(group[0].cluster_id);
    const used = new Set([...first, ...result].map((q) => q.question_type));
    const rank = (q: Question) =>
      Math.abs(q.difficulty - level) * 1.15 +
      (recent.includes(q.question_id) ? 1.3 : 0) +
      (used.has(q.question_type) ? 0.85 : 0) +
      random() * 1.4;
    const select = (kinds: string[]) =>
      group
        .filter(
          (q) => kinds.includes(q.question_type) && !result.some((x) => x.question_id === q.question_id),
        )
        .map((q) => ({ q, score: rank(q) }))
        .sort((a, b) => a.score - b.score)[0]?.q;
    const why = surprise ? '돌발 상황' : matched ? '설문 관심 주제' : '주제 확장';
    if (surprise) {
      add(select(['ask', 'role']), why);
      add(select(level <= 2 ? ['role', 'ask'] : ['solve']), why);
    } else if (second && index === 0) {
      // Anchor the adjusted session in a different communicative task even
      // when recency and diversity would otherwise pick exactly the same set.
      const progression = [
        ['describe', 'routine', 'past'],
        ['routine', 'past', 'event'],
        ['routine', 'past', 'compare'],
        ['past', 'event', 'compare'],
        ['past', 'event', 'opinion'],
        ['event', 'compare', 'opinion'],
      ];
      for (const kind of progression[level - 1]) add(select([kind]), why);
    } else {
      add(select(['describe', 'routine', 'past']), why);
      add(select(['routine', 'past', 'event', 'compare']), why);
      add(select(index === 1 ? ['ask', 'role', 'solve'] : ['past', 'event', 'compare', 'opinion']), why);
    }
  }
  if (result.length !== sizes.reduce((a, b) => a + b, second ? 0 : 1)) throw Error(shortage);
  return result;
}
export function preflight(bank: Question[], setup: Setup) {
  const first = plan(bank, setup);
  for (const delta of [-1, 0, 1]) {
    if (setup.level + delta >= 1 && setup.level + delta <= 6) plan(bank, setup, first, delta);
  }
  return first;
}
