import type { Metadata } from "next";

import { Chat } from "@/components/chat";

export const metadata: Metadata = {
  title: "Claude chat",
  description:
    "A streaming Claude-style chat using gobhi-sdk, pinned to an Anthropic model.",
};

export default function Page() {
  return (
    <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col px-4">
      <Chat />
    </main>
  );
}
