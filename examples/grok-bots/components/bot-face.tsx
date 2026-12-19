"use client";

import * as React from "react";
import type { BoopFace as BoopFaceElement } from "boopface";

import { avatarById } from "@/lib/bots";

/**
 * What the bot is doing right now. Each mood is one BoopFace expression:
 *
 *   idle      resting face, blinks and glances around on its own
 *   hello     a wink when you open the bot
 *   typing    "input": you are writing a message
 *   thinking  spinning dots while the request waits for the first token
 *   tool      "wave" dots while a Gobhi tool runs
 *   replying  speaking while the answer streams in
 *   done      "success" once the reply has finished
 *   error     "failure" when the request failed
 *   stopped   a head shake when you press stop
 */
export type Mood =
  | "idle"
  | "hello"
  | "typing"
  | "thinking"
  | "tool"
  | "replying"
  | "done"
  | "error"
  | "stopped";

export const MOODS: Mood[] = [
  "idle",
  "hello",
  "typing",
  "thinking",
  "tool",
  "replying",
  "done",
  "error",
  "stopped",
];

function show(face: BoopFaceElement, mood: Mood) {
  // Waiting and speaking loop until told otherwise, so end them first.
  face.stopWaiting();
  switch (mood) {
    case "idle":
      face.reset();
      return;
    case "hello":
      void face.play("wink");
      return;
    case "typing":
      void face.play("input");
      return;
    case "thinking":
      void face.startWaiting({ variant: "spin" });
      return;
    case "tool":
      void face.startWaiting({ variant: "wave" });
      return;
    case "replying":
      void face.startSpeaking();
      return;
    case "done":
      void face.play("success");
      return;
    case "error":
      void face.play("failure");
      return;
    case "stopped":
      void face.play("shake");
      return;
  }
}

let loading: Promise<void> | undefined;

/**
 * BoopFace is served from /boopface (see scripts/copy-boopface.mjs) and loaded
 * by the browser at runtime. Its skin loader builds import() URLs on the fly,
 * which bundlers cannot follow.
 */
function loadBoopFace() {
  const url = "/boopface/boopface.js";
  loading ??= import(/* turbopackIgnore: true */ /* webpackIgnore: true */ url)
    .then(() => customElements.whenDefined("boop-face"))
    .then(() => undefined);
  return loading;
}

export function BotFace({
  avatar,
  mood = "idle",
  size = 48,
  view = "2d",
  interactive = true,
  className,
}: {
  avatar: string | undefined;
  mood?: Mood;
  size?: number;
  view?: "2d" | "3d";
  /** Eyes follow the pointer and the face reacts to touch. */
  interactive?: boolean;
  className?: string;
}) {
  const look = avatarById(avatar);
  const element = React.useRef<HTMLElement>(null);
  const [face, setFace] = React.useState<BoopFaceElement | null>(null);

  // The element is plain HTML, so settings go on as attributes.
  React.useLayoutEffect(() => {
    const target = element.current;
    if (!target) return;
    const attributes: Record<string, string | undefined> = {
      size: String(size),
      view,
      "head-shape": look.headShape,
      skin: look.skin,
      color: look.color,
      "eye-color": look.eyeColor,
      "auto-sleep": "0",
      petting: String(interactive),
      "press-squeeze": String(interactive),
      "antenna-drag": String(interactive),
    };
    for (const [name, value] of Object.entries(attributes)) {
      if (value === undefined) target.removeAttribute(name);
      else target.setAttribute(name, value);
    }
  }, [size, view, look, interactive]);

  React.useEffect(() => {
    let live = true;
    loadBoopFace().then(
      () => {
        if (live && element.current) {
          setFace(element.current as BoopFaceElement);
        }
      },
      (error) => console.error("BoopFace failed to load.", error),
    );
    return () => {
      live = false;
    };
  }, []);

  React.useEffect(() => {
    face?.setPointerFollow(interactive);
  }, [face, interactive]);

  React.useEffect(() => {
    if (face) show(face, mood);
  }, [face, mood]);

  return React.createElement("boop-face", { ref: element, className });
}
