import { codeToHtml } from "shiki";

type Props = {
  children: string;
  lang?: string;
};

export default async function CodeBlock({ children, lang = "typescript" }: Props) {
  const html = await codeToHtml(children.trim(), {
    lang,
    themes: {
      light: "github-light",
      dark:  "dark-plus",
    },
    defaultColor: false, // let CSS drive light/dark via .shiki span colors
  });

  return (
    <div
      className="my-4 rounded-[8px] border border-neutral-200 dark:border-neutral-800 overflow-x-auto text-xs leading-relaxed [&_.shiki]:p-4 [&_.shiki]:rounded-[8px] [&_.shiki]:text-xs [&_.shiki]:leading-relaxed [&_.shiki]:font-mono"
      dangerouslySetInnerHTML={{ __html: html }}
    />
  );
}
