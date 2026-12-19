import type { Metadata } from "next";

import { BotsApp } from "@/components/bots-app";

export const metadata: Metadata = {
  title: "Grok bots",
  description:
    "Make several Grok bots, each with its own persona and memory, using gobhi-sdk.",
};

export default function Page() {
  return <BotsApp />;
}
