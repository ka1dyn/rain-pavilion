import { useEffect, useState } from "react";

// 맥북 화면 상단 바의 시계 (데스크톱 Home.tsx, 휴대폰 mobile/MobileHome.tsx)
export function useClock() {
  const [time, setTime] = useState(new Date());
  useEffect(() => {
    const timer = setInterval(() => setTime(new Date()), 1000);
    return () => clearInterval(timer);
  }, []);
  return time;
}

// 12월 3일 (수) 오후 4:05
export function formatClock(date: Date) {
  const dayList = ["일", "월", "화", "수", "목", "금", "토"];
  const month = date.getMonth() + 1;
  const day = date.getDate();
  const week = dayList[date.getDay()];
  const ampm = date.getHours() >= 12 ? "오후" : "오전";
  const hours = date.getHours() % 12 || 12;
  const minutes = String(date.getMinutes()).padStart(2, "0");

  return `${month}월 ${day}일 (${week}) ${ampm} ${hours}:${minutes}`;
}
