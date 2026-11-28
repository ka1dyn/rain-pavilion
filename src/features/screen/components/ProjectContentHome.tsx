import { useModalStore } from "../stores";
import { PROJECT_GROUPS } from "../projects";
import Card from "./Card";

export default function ProjectContentHome({ name }: { name: string }) {
  const setContentPath = useModalStore((state) => state.setContentPath);

  return (
    <div className="w-full text-2xl flex flex-col gap-16">
      {PROJECT_GROUPS.map((group) => (
        <section key={group.id}>
          <h1 className="text-5xl mb-10">{group.title}</h1>
          <div className="flex gap-8 flex-wrap">
            {group.projects.map((project) => (
              <Card
                key={project.id}
                name={project.name}
                onClick={() => setContentPath(name, project.content)}
                thumbnail={project.thumbnail}
                pCnt={project.members}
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
