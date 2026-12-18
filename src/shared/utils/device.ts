// 모바일 GPU용 화질을 쓸 기기 (12-19).
// 창 크기(useCompact)가 아니라 입력 장치로 가른다: 노트북 창을 좁혀도 노트북 화질을 유지하고,
// 터치가 주 입력인 휴대폰·태블릿은 모바일 화질을 쓴다. 터치스크린 노트북은 주 입력이 마우스라 노트북 화질이다.
// 노트북에서 모바일 화질을 확인하려면 주소에 ?mobile을 붙인다.
export const IS_MOBILE =
  window.matchMedia("(hover: none) and (pointer: coarse)").matches ||
  new URLSearchParams(window.location.search).has("mobile");
