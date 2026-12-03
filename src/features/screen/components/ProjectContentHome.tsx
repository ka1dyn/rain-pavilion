import { useModalStore } from "../stores";
import { PROJECT_GROUPS } from "../projects";
import { cn } from "@/shared/utils";
import Card from "./Card";

// 프로젝트 목록 (카드). 데스크톱 창에서는 카드를 누르면 창의 contentPath를 바꾸고,
// 휴대폰 홈 화면(mobile/MobileApp.tsx)은 onOpen으로 받아 자기 상태를 바꾼다. compact는 좁은 화면용 크기 (12-03)
export default function ProjectContentHome({
  name,
  onOpen,
  compact = false,
}: {
  name: string;
  onOpen?: (path: string) => void;
  compact?: boolean;
}) {
  const setContentPath = useModalStore((state) => state.setContentPath);
  const open = onOpen ?? ((path: string) => setContentPath(name, path));

  return (
    <div className={cn("w-full flex flex-col", compact ? "text-base gap-8" : "text-2xl gap-16")}>
      {PROJECT_GROUPS.map((group) => (
        <section key={group.id}>
          <h1 className={compact ? "text-xl font-semibold mb-4" : "text-5xl mb-10"}>
            {group.title}
          </h1>
          <div className={compact ? "flex flex-col gap-4" : "flex gap-8 flex-wrap"}>
            {group.projects.map((project) => (
              <Card
                key={project.id}
                name={project.name}
                onClick={() => open(project.content)}
                thumbnail={project.thumbnail}
                pCnt={project.members}
                compact={compact}
              >
                {project.description && (
                  <div className="flex flex-col gap-4">
                    <span className="text-muted-foreground">{project.description}</span>
                  </div>
                )}
              </Card>
            ))}
          </div>
        </section>
      ))}
    </div>
  );
}
