import type { Question } from './store';

// Each scene is tied to its photograph, not the position of a question in a test.
// A match only changes the highlighted sentence. It is never used for scoring.
type Sentence = [line: string, cue: RegExp, tip: string];
const photos: Record<string, Sentence[]> = {
  'photo-0.jpg': [
    [
      'In a flower shop, a woman in a green apron is arranging a bouquet of yellow flowers.',
      /arrang|bouquet|putting together/,
      '꽃을 들고 있는 모습에 초점을 맞춰 arrange a bouquet로 동작을 구체화해 보세요.',
    ],
    [
      'She’s holding the stems in one hand and adjusting a flower with the other.',
      /stems?|other hand|adjust/,
      'in one hand와 with the other를 연결하면 양손이 하는 일을 한 문장으로 말할 수 있어요.',
    ],
    [
      'There’s a pair of red scissors on the table in front of her.',
      /scissors|shears/,
      'on the table 뒤에 in front of her를 붙여 물건의 위치를 정확하게 짚어 주세요.',
    ],
    [
      'Behind her, metal buckets are filled with pink and white flowers.',
      /bucket|pink|metal/,
      'Behind her로 시선을 배경으로 옮기고 꽃 색깔로 마무리해 보세요.',
    ],
  ],
  'photo-1.jpg': [
    [
      'Two people are playing chess at a wooden table in a park.',
      /playing chess|chess game/,
      'play chess는 관사 없이 써요. 장소도 한 문장에 담아 보세요.',
    ],
    [
      'They’re sitting across from each other under the trees.',
      /across from|opposite|facing/,
      '마주 앉은 두 사람의 위치는 across from each other로 표현할 수 있어요.',
    ],
    [
      'The woman on the right is moving a white piece.',
      /mov|white piece/,
      'on the right로 누구인지 짚은 뒤 체스 말을 움직이는 동작을 말해 보세요.',
    ],
    [
      'The man is resting his chin on his hand as he watches the board.',
      /chin|resting/,
      'rest his chin on his hand는 손으로 턱을 괴는 자세를 묘사할 때 써요.',
    ],
  ],
  'photo-2.jpg': [
    [
      'In a workshop, a man wearing glasses is working on a red bicycle.',
      /working on|fix|repair/,
      '정확한 수리 작업을 모를 때는 working on a bicycle이라고 해도 자연스러워요.',
    ],
    [
      'The bike is mounted on a blue stand.',
      /stand|mounted/,
      '받침대에 고정된 상태는 be mounted on으로 표현해 보세요.',
    ],
    [
      'He’s holding the front tire with one hand and looking down at the wheel.',
      /front|tire|tyre/,
      'front tire처럼 어느 부분인지 좁혀서 설명해 보세요.',
    ],
    [
      'Several wrenches and other tools are hanging on the wall behind him.',
      /wrench|tool|wall/,
      '공구의 위치를 on the wall behind him으로 덧붙여 보세요.',
    ],
  ],
  'photo-3.jpg': [
    [
      'In an office, a woman is pointing to a bar chart on a whiteboard.',
      /point|present|explain/,
      'point to a bar chart로 손동작과 그래프의 종류를 함께 표현해 보세요.',
    ],
    [
      'She’s holding a marker in her other hand.',
      /marker|pen\b/,
      'her other hand를 쓰면 두 손이 하는 일을 구분할 수 있어요.',
    ],
    [
      'Two people are sitting at a table and looking at the chart.',
      /sitting|seated|two people/,
      '발표자에서 듣는 두 사람으로 시선을 옮겨 보세요.',
    ],
    [
      'An open laptop and two mugs are on the table in front of them.',
      /laptop|mug|cup/,
      '책상 위의 물건을 묶고 in front of them으로 위치를 알려 주세요.',
    ],
  ],
  'photo-4.jpg': [
    [
      'A woman is carrying a large cardboard box down an aisle in a warehouse.',
      /carry|holding a .*box/,
      'carry a box down an aisle로 물건과 이동 방향을 함께 말해 보세요.',
    ],
    [
      'She’s holding it with both hands and looking to her left.',
      /both hands|looking/,
      '두 손으로 들고 있는 모습은 with both hands로 표현해요.',
    ],
    [
      'Tall metal shelves line both sides of the aisle.',
      /both sides|shelves|shelving/,
      'line both sides는 양옆에 늘어선 선반을 묘사할 때 유용해요.',
    ],
    [
      'In the background, several boxes are stacked next to a yellow pallet jack.',
      /stack|yellow|pallet/,
      '상자가 쌓인 상태는 are stacked로 나타낼 수 있어요.',
    ],
  ],
  'photo-5.jpg': [
    [
      'Two men are paddling a yellow canoe on a lake.',
      /paddl|rowing/,
      '노를 젓는 동작은 paddle a canoe로 구체적으로 말해 보세요.',
    ],
    [
      'The man in front is wearing a blue life jacket, while the man behind him is wearing a red one.',
      /while|life jacket|vest/,
      'while로 앞뒤 두 사람의 구명조끼 색을 대비해 보세요.',
    ],
    ['Both men are smiling.', /smil/, '눈에 보이는 공통점은 Both men으로 짧게 정리해 보세요.'],
    [
      'Across the water, I can see rocks and a thick line of trees.',
      /rock|tree|forest/,
      'Across the water로 물 건너편의 배경을 소개해 보세요.',
    ],
  ],
  'photo-6.jpg': [
    [
      'In a bakery, a man is holding a tray of bread in front of a large oven.',
      /tray|holding|taking/,
      'a tray of bread로 빵과 쟁반을 한꺼번에 말해 보세요.',
    ],
    [
      'He’s wearing a white hat and thick oven gloves.',
      /glove|mitt|hat/,
      '장갑과 모자를 묶어서 옷차림을 보충해 보세요.',
    ],
    [
      'The rolls on the tray are golden brown.',
      /golden|brown|rolls/,
      'golden brown은 노릇하게 구워진 색을 나타내요.',
    ],
    [
      'Behind him, there are several loaves of bread on a metal rack.',
      /rack|loaves|behind/,
      '빵 여러 덩어리를 말할 때 several loaves of bread를 쓸 수 있어요.',
    ],
  ],
  'photo-7.jpg': [
    [
      'A woman is walking a brown dog along the beach.',
      /walking|walks/,
      'walk a dog는 개를 산책시키다라는 뜻이에요. along으로 경로를 덧붙이세요.',
    ],
    [
      'She’s wearing a blue shirt and holding a dark leash in one hand.',
      /leash|lead\b/,
      '목줄을 잡은 모습은 holding a leash로 말할 수 있어요.',
    ],
    [
      'The dog is a few steps ahead of her, with its tongue out.',
      /ahead|tongue/,
      'a few steps ahead of her로 사람과 개의 거리를 묘사해 보세요.',
    ],
    [
      'Behind them, small waves are breaking along the shore.',
      /wave|shore/,
      'waves are breaking으로 파도가 부서지는 모습까지 표현해 보세요.',
    ],
  ],
  'photo-8.jpg': [
    [
      'Two workers are sweeping leaves on a sidewalk near a building.',
      /sweep|clean/,
      'sweep leaves는 낙엽을 비로 쓰는 동작이에요.',
    ],
    [
      'They’re using long brooms to gather the leaves into a pile.',
      /pile|gather/,
      'gather the leaves into a pile로 한곳에 모으는 모습을 말해 보세요.',
    ],
    [
      'Both of them are wearing bright orange vests and gloves.',
      /vest|orange/,
      'Both of them으로 두 사람이 공통으로 입은 옷을 설명해 보세요.',
    ],
    [
      'A black fence runs along the left side of the sidewalk.',
      /fence|rail/,
      'runs along은 길게 이어지는 울타리나 길을 묘사하기 좋아요.',
    ],
  ],
  'photo-9.jpg': [
    [
      'In a studio, a man is speaking into a microphone at his desk.',
      /speaking|talking|recording/,
      '마이크에 대고 말할 때는 speak into a microphone이라고 해요.',
    ],
    [
      'He’s wearing headphones and gesturing with one hand.',
      /gestur|one hand/,
      '손짓은 gesturing with one hand로 묘사할 수 있어요.',
    ],
    [
      'On the screen next to him, I can see a green sound wave.',
      /green|sound wave|waveform/,
      'On the screen으로 시작해 화면에 보이는 내용을 덧붙여 보세요.',
    ],
    [
      'There’s an open notebook on the desk, right beside his coffee mug.',
      /notebook|mug|cup/,
      'right beside를 쓰면 바로 옆에 놓인 두 물건의 위치가 선명해져요.',
    ],
  ],
};

const interviews: Record<string, string> = {
  s1q5: 'I usually take the subway to work. It takes about thirty minutes, including the walk from my apartment to the station.',
  s1q6: 'I last took a bus on Saturday afternoon. I went downtown to meet a friend for lunch near the train station.',
  s1q7: 'I’d prefer more frequent trains because I often work late. If I miss my usual train, I sometimes have to wait twenty minutes for the next one. A shorter wait would make a much bigger difference to me than saving a little money.',
  s2q5: 'I cook about four times a week. I usually make fried rice because I can use whatever vegetables I have in the fridge.',
  s2q6: 'My mother taught me to cook when I was twelve. We started with simple dishes like scrambled eggs and vegetable soup.',
  s2q7: 'I prefer following a recipe because I’m still learning how to cook. Last week, I made a curry for the first time. The recipe told me exactly when to add each spice, so I didn’t have to guess, and it turned out really well.',
  s3q5: 'I attend online meetings twice a week. I usually use my laptop because it’s easier to share my screen that way.',
  s3q6: 'My last video call lasted about forty minutes. It was with my classmates, and we were getting ready for a group presentation.',
  s3q7: 'I’d rather keep my camera on because people can see when I have a question. For example, during a recent meeting, I raised my hand and the speaker paused to let me talk. That felt more natural than interrupting the conversation.',
  s4q5: 'I enjoy reading mystery novels. I read them almost every evening, usually for about half an hour before I go to bed.',
  s4q6: 'I usually read on the sofa in my living room. I like to read in the evening, right after dinner.',
  s4q7: 'I’d choose an electronic book for a long trip because I like to travel light. Last summer, I took three printed novels on vacation, and they filled half my backpack. With an e-reader, I can bring a whole library without the extra weight.',
  s5q5: 'I usually go running three times a week. On weekends, I sometimes go for a longer run with a friend.',
  s5q6: 'I last exercised at the gym near my apartment. I spent about forty minutes there, mostly on the treadmill.',
  s5q7: 'I prefer exercising alone because I can set my own pace. For example, when I go running after work, I sometimes need to slow down or take a short break. If I’m on my own, I don’t have to worry about holding anyone up.',
};

const opinions: Record<string, string> = {
  s1q11:
    'I think cities should spend more money on public parks than on parking facilities. First, parks give people a place to exercise without paying for a gym membership. They also help neighbors get to know each other. For example, my city turned an empty lot near my apartment into a small park last year. I started walking there after dinner, and I met a group of neighbors who now walk with me every evening. A parking lot would have been convenient for drivers, but the park has made daily life better for many more people.',
  s2q11:
    'I think watching a colleague is a better way to learn a new job because you can see how an experienced person handles real problems, and you can ask questions right away. For example, when I started working at a café, I watched a coworker take orders during the morning rush. She showed me how to group similar drinks together and check each order before handing it to a customer. I tried her method the next day and made fewer mistakes. A class could teach me the rules, but watching her helped me use them at work.',
  s3q11:
    'I agree that students should put away their phones during lunch breaks. For one thing, lunch is a good time to talk to classmates. It also gives students a chance to rest their eyes after looking at screens in class. For example, my friends and I once decided to leave our phones in our bags at lunch for a week. We started talking about our weekend plans, and one friend invited us to play basketball. We kept doing it because lunch became something we looked forward to. That’s why I support phone-free lunch breaks.',
  s4q11:
    'I think durability is more important than appearance when buying furniture. A well-made piece can save money over time because you don’t have to replace it as often. It also creates less waste. For example, I bought a desk a few years ago because I loved its design. Within a year, one of the legs came loose and I had to buy another desk. My new one looks quite plain, but it has survived two moves and still feels solid. Now I always check how a piece is built before I choose a color.',
  s5q11:
    'I think employers should let workers choose when to start their workday. First, people can avoid the busiest part of the morning commute. They can also work when they feel most alert. For example, a friend of mine started going to work at seven instead of nine. Her commute became twenty minutes shorter, and she could finish her most difficult tasks before the first meeting. Teams still need time together, so I would ask everyone to be available from ten to three. That way, people could plan their mornings without making teamwork difficult.',
};

const reading: Record<string, string> = {
  s1q1: 'Starting this Saturday, / visitors can borrow musical instruments / as well as books.',
  s1q2: 'Passengers traveling to Vancouver this afternoon / should proceed to the east end of the terminal.',
  s2q1: 'Looking for a fresh way / to spend your Sunday morning?',
  s2q2: 'This is a reminder / that our building will undergo a safety inspection / on Thursday.',
  s3q1: 'Thank you for joining / our evening tour of the science museum.',
  s3q2: 'Heavy rain has slowed traffic / on the coastal highway, / especially near the tunnel.',
  s4q1: 'We are closed on Mondays, / but you can leave a message / at any time.',
  s4q2: 'Volunteers will meet at the entrance to Maple Park / and work in small groups along the river.',
  s5q1: 'Attention, / members of the community sports center.',
  s5q2: "Before we announce the winners / of this year's design competition, / we would like to thank everyone / who submitted a project.",
};

function schedule(q: Question) {
  if (!q.sheet || q.sheet.rows.length !== 4) return;
  const { title, date, venue, rows } = q.sheet;
  const [, [time, event], [firstTime, first], [lastTime, last]] = rows;
  switch (q.number) {
    case 8:
      return {
        line: `The ${title} will take place on ${date} at ${venue}.`,
        tip: '날짜 앞에는 on, 장소 앞에는 at을 써서 두 정보를 한 번에 답하세요.',
      };
    case 9:
      return {
        line: `No, actually, ${event} starts at ${time}.`,
        tip: '잘못된 시간을 반복할 필요 없이 No, actually로 시작해 정확한 시간을 말하세요.',
      };
    case 10:
      return {
        line: `There are two options in the afternoon. The first is ${first} at ${firstTime}, followed by ${last} at ${lastTime}.`,
        tip: '행사와 시간을 한 쌍씩 말하고 followed by로 두 번째 일정을 연결하세요.',
      };
  }
}

// Model answers are independent study material. A transcript selects a cue,
// but examples never become learner text, scoring evidence or stored edits.
export function recommendation(q: Question, text: string) {
  if (q.kind === 'photo') {
    const scene = q.image && photos[q.image];
    if (!scene) return;
    const target = scene.find(([, cue]) => !cue.test(text.toLowerCase())) ?? scene[1];
    return { line: target[0], tip: target[2], full: scene.map(([line]) => line) };
  }
  if (q.kind === 'read') {
    const line = reading[q.id];
    if (line && q.prompt.includes(line.replaceAll(' / ', ' ')))
      return { line, tip: '빗금에서 의미를 나누고, 각 구절 안의 단어는 자연스럽게 이어 읽어 보세요.' };
  }
  if (q.kind === 'schedule') return schedule(q);
  if (q.kind === 'interview' && interviews[q.id])
    return {
      line: interviews[q.id],
      tip:
        q.number === 7
          ? '선택과 이유를 먼저 말하고, 실제로 겪은 일을 예로 들어 보세요.'
          : '두 가지 질문에 한 문장씩 답해 보세요. 예시의 내용은 본인 경험에 맞게 바꾸세요.',
    };
  if (q.kind === 'opinion' && opinions[q.id])
    return {
      line: opinions[q.id],
      tip: '의견을 먼저 정하고 이유와 구체적인 사례를 붙여 보세요. 마지막에는 사례를 처음 의견과 연결하세요.',
    };
}
