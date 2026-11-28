import { Home } from "lucide-react";
import { useMemo } from "react";
import NavItem from "./NavItem";
import { PROJECT_GROUPS, projectIcon } from "../projects";

interface NavContentProps {
  name: string;
}

function ProjectNavContent({ name }: { name: string }) {
  return (
    <div className="flex flex-col gap-7 text-2xl p-3">
      <NavItem name={name} content={"/home"}>
        <Home className="text-blue-500" />
        Home
      </NavItem>

      {PROJECT_GROUPS.map((group) => (
        <div key={group.id} className="flex flex-col gap-3">
          <h2 className="pl-3 text-muted-foreground">{group.title}</h2>
          <div className="flex flex-col gap-2">
            {group.projects.map((project) => {
              const Icon = projectIcon(project);
              return (
                <NavItem key={project.id} name={name} content={project.content}>
                  <Icon className="shrink-0 text-blue-500" />
                  <span className="truncate">{project.name}</span>
                </NavItem>
              );
            })}
          </div>
        </div>
      ))}
    </div>
  );
}

export default function NavContent({ name }: NavContentProps) {
  const renderNavContent = useMemo(() => {
    switch (name) {
      case "projects":
        return <ProjectNavContent name={name} />;
      default:
        return null;
    }
  }, [name]);

  return <div className="mt-20">{renderNavContent}</div>;
}
