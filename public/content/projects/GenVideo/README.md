# GenVideo

Vox 스타일 종이 컷아웃 스톱모션 해설 영상을 Remotion과 Claude Code 멀티 에이전트로 만드는 파이프라인입니다.

- 영상 하나 = 브랜치 하나 (`episode/<id>`). `main`에는 공통 코드, 스크립트, 문서만 둡니다.
- 레거시(Gemini 기반 다중 프로젝트) 상태는 `legacy/gemini-v1` 태그에 있습니다.

## 시작하기
```bash
npm install
npm run dev         # Studio: main에서는 엔진 확인 화면(NO EPISODE)
npm run check       # 타입, 장면 빈틈, 금지 API
```

## 흐름
```
대본을 Claude에게 → npm run new -- <id> <대본> → npm run prep → npm run tts → npm run subs
→ 기획과 장면 제작 (Claude Code) → npm run render
```
결과물은 에피소드마다 `out/<id>/` (영상, stills), 음성은 `public/narration/<id>.wav`.
역할과 규칙은 `CLAUDE.md`, 자세한 순서는 `docs/workflow.md`에 있습니다.

## 라이선스 메모
- `public/fonts`: Pretendard, Bebas Neue, Anton, Special Elite (SIL Open Font License)
- `public/tex`: `scripts/make_textures.py`로 생성
- Remotion: 개인과 3인 이하 조직은 무료, 그 이상은 Company License 필요
