import { PUBLIC_IMAGES } from "@/shared/constants/images";

// 맥북 화면 배경 목록. 데스크톱 dock(Dock.tsx)과 휴대폰 홈 화면의 배경 선택 줄(mobile/MobileHome.tsx)이 같이 쓴다
export const WALLPAPERS = [
  { id: "dog", image: PUBLIC_IMAGES.DOG, thumbnail: PUBLIC_IMAGES.DOG_THUMBNAIL },
  { id: "bike", image: PUBLIC_IMAGES.BIKE, thumbnail: PUBLIC_IMAGES.BIKE_THUMBNAIL },
  { id: "city", image: PUBLIC_IMAGES.CITY, thumbnail: PUBLIC_IMAGES.CITY_THUMBNAIL },
] as const;
