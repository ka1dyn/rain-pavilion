import { Book, FolderGit2, Sprout, Umbrella, type LucideIcon } from "lucide-react";
import generated from "./projects.generated.json";

// projects 창의 프로젝트 목록.
// scripts/projects.config.json에 적은 GitHub 저장소를 npm run projects:fetch가 받아
// projects.generated.json과 public/content/projects/에 남긴다 (빌드 전에 자동 실행, 결과는 커밋).

export interface Project {
  id: string;
  name: string;
  description: string;
  thumbnail: string;
  members: number;
  icon: string | null;
  category: string;
  repo: string;
  content: string; // MDViewer가 읽는 경로
}

// 설정의 icon 이름 → 목록 아이콘. 없거나 모르는 이름이면 DEFAULT_ICON
const ICONS: Record<string, LucideIcon> = {
  umbrella: Umbrella,
  book: Book,
  sprout: Sprout,
};
const DEFAULT_ICON = FolderGit2;

export const PROJECTS: Project[] = generated;

// 설정의 category → 묶음 제목. 여기 적은 순서대로 보이고, 모르는 분류는 맨 뒤에 이름 그대로 붙는다
const CATEGORIES: Record<string, string> = {
  web: "Web projects",
  ai: "AI projects",
};

export interface ProjectGroup {
  id: string;
  title: string;
  projects: Project[];
}

export const PROJECT_GROUPS: ProjectGroup[] = [
  ...new Set([...Object.keys(CATEGORIES), ...PROJECTS.map((p) => p.category)]),
]
  .map((id) => ({
    id,
    title: CATEGORIES[id] ?? id,
    projects: PROJECTS.filter((p) => p.category === id),
  }))
  .filter((g) => g.projects.length > 0);

export function projectIcon(project: Project): LucideIcon {
  return (project.icon && ICONS[project.icon]) || DEFAULT_ICON;
}
