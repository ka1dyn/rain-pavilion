import { cn } from "@/shared/utils";

interface CardProps {
  name: string;
  thumbnail: string;
  pCnt: number;
  onClick: () => void;
  compact?: boolean; // 좁은 화면(휴대폰 홈 화면): 폭을 꽉 채우고, 썸네일은 16:9, 호버로 뜨지 않는다
  children?: React.ReactNode;
}

export default function Card({
  thumbnail,
  name,
  pCnt,
  onClick,
  compact = false,
  children,
}: CardProps) {
  return (
    <button
      type="button"
      className={cn(
        "flex flex-col text-left rounded-xl shadow-md overflow-hidden cursor-pointer relative border bg-white",
        compact
          ? "w-full active:scale-[0.98] transition-transform duration-150"
          : "w-110 h-140 hover:-translate-y-2 hover:shadow-xl transition-all duration-200 ease-out",
      )}
      onClick={onClick}
    >
      <div
        className={cn(
          "w-full overflow-hidden flex items-center",
          compact ? "aspect-video" : "h-70 mb-2",
        )}
      >
        <img src={thumbnail} className={compact ? "w-full h-full object-cover" : "w-full"} />
      </div>

      <div className={cn("flex flex-col", compact ? "px-4 pt-3 pb-12" : "px-4 py-4")}>
        <div className={cn("font-semibold", compact ? "mb-2" : "mb-5")}>{name}</div>
        <div className="">{children}</div>
      </div>

      <div
        className={cn(
          "absolute text-muted-foreground font-light bg-accent/50 rounded-xl",
          compact ? "bottom-3 right-3 px-2 py-1 text-sm" : "bottom-4 right-4 px-3 py-2",
        )}
      >
        {pCnt}인 개발
      </div>
    </button>
  );
}
