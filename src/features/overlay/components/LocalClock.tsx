import { useEffect, useState } from "react";

// 보는 사람의 지금 시각 (HH:MM). 30초마다 맞춘다.
const now = () =>
  new Date().toLocaleTimeString([], {
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });

export default function LocalClock() {
  const [time, setTime] = useState(now);

  useEffect(() => {
    const id = setInterval(() => setTime(now()), 30_000);
    return () => clearInterval(id);
  }, []);

  return <time>{time}</time>;
}
