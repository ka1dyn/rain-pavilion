import { useRef, useState } from "react";
import { ChevronLeft, X } from "lucide-react";
import MDViewer from "../MDViewer";
import ProjectContentHome from "../ProjectContentHome";
import { PROJECTS } from "../../projects";

export type MobileAppName = "about_me" | "projects";

// 12-03: 휴대폰 홈 화면(MobileHome)에서 연 앱. 전체 화면 시트로 아래에서 올라온다 (index.css의 .mobile-sheet).
// 내용은 데스크톱 창과 같은 컴포넌트(ProjectContentHome·MDViewer)를 작은 크기로 쓴다.
// projects: 카드 목록 → 카드를 누르면 README. ‹로 목록에 돌아가고 ✕로 홈 화면에 돌아간다
export default function MobileApp({
  name,
  onClose,
}: {
  name: MobileAppName;
  onClose: () => void;
}) {
  // projects에서 연 README 경로 (null이면 목록)
  const [project, setProject] = useState<string | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);

  const open = (path: string) => {
    setProject(path);
    scrollRef.current?.scrollTo({ top: 0 });
  };
  const backToList = () => {
    setProject(null);
    scrollRef.current?.scrollTo({ top: 0 });
  };

  const title =
    name === "projects" && project
      ? (PROJECTS.find((p) => p.content === project)?.name ?? name)
      : name;

  const mdClass = "md-compact pt-2 pb-16 text-[16px] prose-sm max-w-none [&_img]:max-w-full [&_table]:block [&_table]:overflow-x-auto [&_pre]:overflow-x-auto";

  return (
    <div className="mobile-sheet absolute inset-0 z-20 flex flex-col bg-white text-[#222]">
      <header className="flex shrink-0 items-center gap-1 border-b border-[#e5e5e5] bg-[#f5f5f5] px-1 pt-[env(safe-area-inset-top)]">
        {name === "projects" && project ? (
          <button
            className="flex size-11 cursor-pointer items-center justify-center rounded-full active:bg-black/5"
            onClick={backToList}
            aria-label="Back to projects"
          >
            <ChevronLeft className="size-6" />
          </button>
        ) : (
          <span className="size-11" />
        )}
        <h2 className="flex-1 truncate text-center text-[16px] font-semibold">{title}</h2>
        <button
          className="flex size-11 cursor-pointer items-center justify-center rounded-full active:bg-black/5"
          onClick={onClose}
          aria-label="Close"
        >
          <X className="size-5" />
        </button>
      </header>

      <div
        ref={scrollRef}
        className="flex-1 touch-pan-y overflow-y-auto overscroll-contain px-5 pb-[env(safe-area-inset-bottom)]"
      >
        {name === "about_me" && <MDViewer path="/content/about_me.md" className={mdClass} />}
        {name === "projects" &&
          (project ? (
            <MDViewer key={project} path={project} className={mdClass} />
          ) : (
            <div className="py-6">
              <ProjectContentHome name={name} onOpen={open} compact />
            </div>
          ))}
      </div>
    </div>
  );
}
