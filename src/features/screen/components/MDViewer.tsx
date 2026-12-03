import { useEffect, useState } from "react";
import Markdown from "react-markdown";
import rehypeRaw from "rehype-raw";
import rehypeSanitize, { defaultSchema } from "rehype-sanitize";
import remarkGfm from "remark-gfm";
import { cn } from "@/shared/utils";

// 마크다운 안 HTML은 rehype-raw로 살리되, GitHub에서 받아온 README(팀 저장소는 다른 사람도 고친다)가 있으니
// GitHub과 비슷한 기준으로 걸러낸다. 레이아웃에 쓰는 style·align과 <picture>는 남긴다
const schema = {
  ...defaultSchema,
  tagNames: [...(defaultSchema.tagNames ?? []), "picture", "source"],
  attributes: {
    ...defaultSchema.attributes,
    "*": [...(defaultSchema.attributes?.["*"] ?? []), "style", "align"],
    a: [...(defaultSchema.attributes?.a ?? []), "target", "rel"],
    img: [...(defaultSchema.attributes?.img ?? []), "width", "height", "loading"],
    source: ["srcSet", "media", "type"],
  },
};

export default function MDViewer({
  path,
  onReady,
  className,
}: {
  path: string;
  onReady?: () => void;
  className?: string; // 기본은 2560px 맥북 화면 크기(28px). 휴대폰 홈 화면은 작은 글씨를 넘긴다
}) {
  const [content, setContent] = useState<string>("");

  useEffect(() => {
    fetch(path)
      .then((res) => res.text())
      .then((text) => setContent(text));
  }, [path]);

  // Content render finish
  useEffect(() => {
    if (content) onReady?.();
  }, [content]);

  return (
    <div
      className={cn(
        "pt-10 pb-50 prose prose-blockquote:not-italic text-[28px] leading-relaxed",
        className,
      )}
    >
      <Markdown
        remarkPlugins={[remarkGfm]}
        rehypePlugins={[rehypeRaw, [rehypeSanitize, schema]]}
      >
        {content}
      </Markdown>
    </div>
  );
}
