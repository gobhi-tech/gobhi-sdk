import type { Metadata } from "next";

import { Chat } from "@/components/chat";

export const metadata: Metadata = {
  title: "Gobhi chat",
  description:
    "A streaming chat example using gobhi-sdk and shadcn AI Elements.",
};

export default function Page() {
  return (
    <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col px-4">
      <Chat />
    </main>
  );
}
