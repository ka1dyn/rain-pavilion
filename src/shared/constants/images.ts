export const PUBLIC_IMAGES = {
  LOGO: "/images/ka1dyn_logo.webp",
  DOG: "/images/happy_dog.webp",
  BIKE: "/images/bike_rain.webp",
  CITY: "/images/city_rain.webp",
  DOG_THUMBNAIL: "images/happy_dog_thumbnail.jpg",
  BIKE_THUMBNAIL: "images/bike_rain_thumbnail.jpg",
  CITY_THUMBNAIL: "/images/city_rain_thumbnail.jpg",
  FOLDER: "/images/folder.png",
  DIVE: "/images/dive.svg", // folder.png와 같은 하늘색 전체 화면 화살표 (screen/components/DiveIcon.tsx)
  DIVE_EXIT: "/images/exit.svg",
  CLOUD: "/images/cloud.png",
} as const;

export type PUBLIC_IMAGES = typeof PUBLIC_IMAGES;
