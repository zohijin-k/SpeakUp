# SpeakUp 아바타

모델 파일에는 [VRM Public License 1.0](https://vrm.dev/licenses/1.0/)과 파일별 설정이 적용됩니다. 생성 스크립트에는 저장소의 MIT 라이선스가 적용됩니다.

- **기본 모델 `cat.vrm`** · SpeakUp이 AI의 도움을 받아 Three.js로 제작한 SpeakUp Cat입니다. 개인은 비영리 목적으로 아바타를 사용하고 원본을 재배포할 수 있습니다. 출처 표시가 필요하며 모델 수정과 상업적 이용은 허용하지 않습니다.
- **선택 모델 `default.vrm`** · © 2022 pixiv Inc. [VRM1_Constraint_Twist_Sample v1.0.1](https://github.com/vrm-c/vrm-specification/tree/master/samples/VRM1_Constraint_Twist_Sample) 원본입니다. 파일명만 변경했습니다. 누구나 사용할 수 있고 원본 및 수정본 재배포가 허용됩니다. 반사회적 행위와 혐오 표현 용도는 금지됩니다.
- `date-suit.vrm`은 별도 설치용 예약 경로입니다. 이 저장소에는 해당 모델을 포함하지 않습니다.

연습 화면 주소에 `style=default` 쿼리 매개변수를 추가하면 pixiv 샘플을 사용합니다. 모델을 불러오지 못하면 설정을 중단하고 실제 카메라 영상으로 전환하지 않습니다.

고양이 모델을 다시 만들려면 `apps/web`에서 `npm ci` 후 `node scripts/cat.mjs`를 실행하세요. 기존 `public/avatars/cat.vrm`을 교체합니다.

[아바타와 영어 학습 자료의 출처 및 이용 조건](https://github.com/zohijin-k/SpeakUp/blob/main/THIRD_PARTY_NOTICES.md)

출처 표기 예시 — [SpeakUp Cat](https://github.com/zohijin-k/SpeakUp/tree/main/apps/web/public/avatars) · SpeakUp · [VRM Public License 1.0](https://vrm.dev/licenses/1.0/)
