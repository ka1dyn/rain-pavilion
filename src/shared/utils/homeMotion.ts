// 홈 화면에서 카메라가 살아 있게 보이도록 하는 작은 움직임의 입력값.
// React 상태가 아니라 모듈 값이라 바뀌어도 다시 그리지 않는다. CameraControl이 매 프레임 읽어 부드럽게 따라간다.
//   pointer: 마우스 위치 (-1 ~ 1, 위가 +). 카메라가 아주 조금 따라 움직인다(시차).
//   focus:   "View projects"에 호버하면 1. 카메라가 맥북 쪽으로 조금 다가간다.
//   open:    "Explore"에 호버하면 1. 시야 이동이 조금 풀려 장면이 넓게 보이기 시작한다.
export const homeMotion = {
  pointer: { x: 0, y: 0 },
  focus: 0,
  open: 0,
  // 부드럽게 따라간 현재 값
  current: { x: 0, y: 0, focus: 0, open: 0 },
};

export const resetHomeMotion = () => {
  homeMotion.focus = 0;
  homeMotion.open = 0;
};
