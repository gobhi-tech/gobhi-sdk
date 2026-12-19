const SUGGESTIONS = [
  "I forgot my password",
  "Can I get my money back on the yearly plan?",
  "How do I add someone to my team?",
  "Do you have a mobile app for Android?",
];

const $ = (id) => document.getElementById(id);
const question = $("question");
const run = $("run");
const errorBox = $("error");
const answer = $("answer");

question.value = SUGGESTIONS[0];

for (const text of SUGGESTIONS) {
  const chip = document.createElement("button");
  chip.textContent = text;
  chip.addEventListener("click", () => {
    question.value = text;
    ask();
  });
  $("chips").append(chip);
}

function showError(message) {
  errorBox.textContent = message ?? "";
  errorBox.hidden = !message;
}

async function ask() {
  run.disabled = true;
  run.textContent = "Looking…";
  showError(null);
  try {
    const response = await fetch("/api/run", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ question: question.value }),
    });
    const body = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(body.error ?? "The run failed.");

    if (body.article) {
      $("answer-title").textContent = body.article.title;
      $("answer-body").textContent = body.article.body;
    } else {
      $("answer-title").textContent = "No article fits";
      $("answer-body").textContent =
        "None of the help articles answer this question. Send it to a human on the support team.";
    }
    $("answer-why").textContent = body.reason
      ? `Why Gobhi chose this: ${body.reason}`
      : "";
    const counts = Object.entries(body.toolCalls);
    $("trace").textContent =
      "Gobhi tool calls: " +
      (counts.length === 0
        ? "none (the agent answered directly)"
        : counts.map(([tool, n]) => `${tool} ×${n}`).join(", "));
    answer.hidden = false;
  } catch (caught) {
    answer.hidden = true;
    showError(caught instanceof Error ? caught.message : "The run failed.");
  } finally {
    run.disabled = false;
    run.textContent = "Find the answer";
  }
}

run.addEventListener("click", ask);
question.addEventListener("keydown", (event) => {
  if (event.key === "Enter" && !run.disabled) ask();
});
