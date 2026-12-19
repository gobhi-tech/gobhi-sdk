"use client";

import type { Components } from "react-markdown";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";

import {
  CodeBlock,
  CodeBlockContent,
} from "@/components/ui/code-block";

const components: Components = {
  a: ({ children, href }) => (
    <a
      href={href}
      className="underline underline-offset-4"
      target="_blank"
      rel="noreferrer"
    >
      {children}
    </a>
  ),
  p: ({ children }) => <p className="my-2 first:mt-0 last:mb-0">{children}</p>,
  ul: ({ children }) => (
    <ul className="my-2 list-disc space-y-1 pl-5">{children}</ul>
  ),
  ol: ({ children }) => (
    <ol className="my-2 list-decimal space-y-1 pl-5">{children}</ol>
  ),
  pre: ({ children }) => <>{children}</>,
  code: ({ className, children }) => {
    const text = String(children).replace(/\n$/, "");
    const block = Boolean(className) || text.includes("\n");
    if (!block) {
      return (
        <code className="rounded bg-muted px-1 py-0.5 font-mono text-[0.85em]">
          {children}
        </code>
      );
    }
    return (
      <CodeBlock className="my-3">
        <CodeBlockContent wrap>{text}</CodeBlockContent>
      </CodeBlock>
    );
  },
};

export function Markdown({ children }: { children: string }) {
  return (
    <div className="min-w-0 text-sm leading-6">
      <ReactMarkdown remarkPlugins={[remarkGfm]} components={components}>
        {children}
      </ReactMarkdown>
    </div>
  );
}
