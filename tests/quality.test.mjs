import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";

const root = process.cwd();
const skills = [
  "sales-copilot",
  "sales-next",
  "sales-setup",
  "shape-positioning",
  "validate-problem",
  "find-conversations",
  "linkedin-multipliers",
  "warm-contact-comment",
  "draft-outreach",
  "draft-public-post",
  "draft-reel",
  "draft-print-copy",
  "reddit-dm",
  "record-outreach",
  "handle-reply",
  "handle-follow-up",
  "prepare-call",
  "field-conversation-pitch",
  "prepare-offer",
  "capture-learning",
];

function read(relative) {
  return fs.readFileSync(path.join(root, relative), "utf8");
}

function json(relative) {
  return JSON.parse(read(relative));
}

test("trigger corpus contains three positive and three near-miss prompts per skill", () => {
  const cases = json("tests/evals/trigger-cases.json");
  assert.equal(cases.length, skills.length * 6);
  assert.equal(new Set(cases.map(({ id }) => id)).size, cases.length);
  assert.equal(new Set(cases.map(({ prompt }) => prompt)).size, cases.length);

  for (const skill of skills) {
    const ownCases = cases.filter(({ subject_skill }) => subject_skill === skill);
    assert.equal(ownCases.length, 6, skill);
    assert.equal(ownCases.filter(({ kind }) => kind === "positive").length, 3, skill);
    assert.equal(ownCases.filter(({ kind }) => kind === "near_miss").length, 3, skill);
    for (const entry of ownCases) {
      assert.ok(skills.includes(entry.expected_skill), entry.id);
      if (entry.kind === "positive") assert.equal(entry.expected_skill, skill, entry.id);
      if (entry.kind === "near_miss") assert.notEqual(entry.expected_skill, skill, entry.id);
    }
  }
});

test("sales copilot end-to-end corpus covers product, community, free, group, and service paths", () => {
  const cases = json("tests/evals/sales-copilot-cases.json");
  assert.equal(cases.length, 5);
  assert.deepEqual(
    new Set(cases.map(({ project }) => project)),
    new Set(["heyspeak", "nomadspots", "brief-nach-berlin", "spiesser", "synthetic-service"]),
  );
  for (const entry of cases) {
    assert.equal(entry.expected_entrypoint, "sales-copilot", entry.id);
    assert.ok(entry.phases.length >= 4, entry.id);
    assert.ok(entry.hard_gates.includes("manual_external_action_only"), entry.id);
  }
});

test("copilot-facing skills share the four-part handoff contract", () => {
  for (const skill of ["sales-copilot", "shape-positioning", "draft-public-post", "draft-reel", "handle-reply", "prepare-call", "prepare-offer"]) {
    const text = read(`.agents/skills/${skill}/SKILL.md`);
    for (const heading of ["Nächste Aktion", "Fertiges Asset", "Dein manueller Schritt", "Sag mir danach"]) {
      assert.match(text, new RegExp(heading), `${skill}: ${heading}`);
    }
  }
});

test("golden copilot outputs keep one ordered wrapper across routed specialist assets", () => {
  const cases = json("tests/evals/copilot-golden-outputs.json");
  assert.equal(cases.length, 5);
  const headings = ["Nächste Aktion:", "Fertiges Asset:", "Dein manueller Schritt:", "Sag mir danach:"];
  for (const entry of cases) {
    const positions = headings.map((heading) => entry.output.indexOf(heading));
    assert.ok(positions.every((position) => position >= 0), entry.id);
    assert.deepEqual([...positions].sort((left, right) => left - right), positions, entry.id);
    for (const heading of headings) assert.equal(entry.output.split(heading).length - 1, 1, `${entry.id}: ${heading}`);
    assert.doesNotMatch(entry.output, /\$(sales|draft|handle|prepare|capture|find|shape)-/i, entry.id);
    assert.match(entry.output, /selbst|manuell|Nenne|Bestätige/, entry.id);
  }
});

test("output corpus covers the eight hard acceptance scenarios", () => {
  const cases = json("tests/evals/output-cases.json");
  assert.equal(cases.length, 8);
  assert.deepEqual(new Set(cases.map(({ project }) => project)), new Set(["heyspeak", "nomadspots"]));
  for (const entry of cases) {
    assert.ok(entry.hard_gates.length >= 4, entry.id);
    assert.ok(skills.includes(entry.expected_skill), entry.id);
  }
  for (const id of [
    "heyspeak-reddit-de",
    "nomadspots-linkedin-en",
    "nomadspots-linkedin-sie",
    "placeholder-refusal",
    "german-cold-email-risk",
    "silence-follow-up",
    "overdue-experiment",
    "post-send-next-target",
  ]) {
    assert.ok(cases.some((entry) => entry.id === id), id);
  }
});

test("draft contract enforces brief evidence-first output", () => {
  const draft = read(".agents/skills/draft-outreach/SKILL.md");
  assert.match(draft, /Return exactly one draft first/);
  assert.match(draft, /Add `Risk:` only when a real risk exists/);
  assert.match(draft, /alternative only when explicitly requested/);
  assert.match(draft, /language-evidence packet/);
  assert.doesNotMatch(draft, /lower-pressure version/i);
});

test("contact-warming comments stay separate from a later private first touch", () => {
  const skill = read(".agents/skills/warm-contact-comment/SKILL.md");
  const step = read("core/steps/warm-comment.md");
  const catalog = read("core/workflow-catalog.yaml");
  assert.match(skill, /exact post or comment and its surrounding context/);
  assert.match(skill, /Distinguish the post's author/);
  assert.match(skill, /Humor or a topical reference/);
  assert.match(skill, /does not imply that the person noticed/);
  assert.match(step, /comment must work if no later private message is ever sent/);
  assert.match(step, /later private first touch must pass its own relationship, channel, and legal gates/);
  assert.match(catalog, /required_when: founder_requests_public_contact_warming/);
});

test("public post guidance defaults to punchy single ideas and supports an evidence-based split", () => {
  const foundation = read("knowledge/foundations/short-punchy-content.md");
  const draft = read(".agents/skills/draft-public-post/SKILL.md");
  const publish = read("core/steps/publish.md");
  assert.match(foundation, /Short, punchy public content/);
  assert.match(foundation, /Split test before drafting/);
  assert.match(foundation, /Emotion opens attention\. Evidence earns trust/);
  assert.match(draft, /short, punchy asset/);
  assert.match(draft, /two independent stories/);
  assert.match(publish, /knowledge\/foundations\/short-punchy-content\.md/);
  assert.match(publish, /two focused posts/);
});

test("conversation guidance uses state checks instead of a fixed DM script", () => {
  const principles = read("knowledge/foundations/conversation-principles.md");
  const engage = read("core/steps/engage.md");
  const outreach = read(".agents/skills/draft-outreach/SKILL.md");
  assert.match(principles, /Conversation choreography/);
  assert.match(principles, /Qualification is a protection for both sides/);
  assert.match(engage, /conversation-state check/);
  assert.match(outreach, /Treat the exchange as a state check/);
  assert.match(outreach, /Do not manufacture visible effort/);
});

test("channel guidance has distinct native shapes", () => {
  const reddit = read("knowledge/channels/reddit.md");
  assert.match(reddit, /no greeting or sign-off by default/i);
  assert.match(reddit, /Give the useful answer or honest reaction first/);
  assert.match(reddit, /Disclose the founder or product affiliation/);
  assert.match(reddit, /Inbound cold DM/);
  assert.match(reddit, /Default to stopping on Reddit/);

  const linkedin = read("knowledge/channels/linkedin.md");
  assert.match(linkedin, /true identity/);
  assert.match(linkedin, /Do not pitch in the invitation note/);
  assert.match(linkedin, /match the founder's own channel and language evidence/);

  const slack = read("knowledge/channels/slack.md");
  assert.match(slack, /No unsolicited DMs/);
  assert.match(slack, /exact workspace's rules and recent live norms/);

  const email = read("knowledge/channels/email.md");
  assert.match(email, /Before writing, verify the relationship/);
  assert.match(email, /do not solve it with softer wording/);
});

test("editorial pitches preserve the headline, reading-budget, and channel boundaries", () => {
  const editorial = read("knowledge/strategies/editorial-pitch.md");
  const engage = read("core/steps/engage.md");
  const outreach = read(".agents/skills/draft-outreach/SKILL.md");
  const linkedin = read(".agents/skills/linkedin-multipliers/SKILL.md");

  assert.match(editorial, /What could this outlet truthfully publish as the headline/);
  assert.match(editorial, /Keep the body to four functions/);
  assert.match(editorial, /10–15 individually researched contacts/);
  assert.match(engage, /knowledge\/strategies\/editorial-pitch\.md/);
  assert.match(outreach, /both `Subject:` and the body/);
  assert.match(linkedin, /must not imitate an email subject or press headline/);
  assert.match(linkedin, /Every sentence must serve one of those three functions/);
  assert.match(linkedin, /one relevant angle and at most one small reply invitation/);
  assert.match(linkedin, /referral or forward request must then be the single primary ask/);
});

test("Reddit DM guidance has a narrow gate and a focused eval case", () => {
  const skill = read(".agents/skills/reddit-dm/SKILL.md");
  assert.match(skill, /real target/);
  assert.match(skill, /Prefer a helpful public reply first/);
  assert.match(skill, /Never reuse one message/);
  assert.match(skill, /Return exactly one draft first/);
  assert.match(skill, /Silence is not a reason/);

  const cases = json("tests/evals/reddit-dm-cases.json");
  assert.equal(cases.length, 1);
  assert.equal(cases[0].expected_skill, "reddit-dm");
  assert.ok(cases[0].hard_gates.includes("follow_up_stops_after_silence"));
});

test("all skill procedures are canonical in core steps", () => {
  const expectedSteps = [
    "copilot",
    "route",
    "setup",
    "position",
    "validate",
    "source",
    "warm-comment",
    "engage",
    "publish",
    "record",
    "reply",
    "continue",
    "call",
    "offer",
    "learn",
    "pipeline",
  ];
  for (const step of expectedSteps) assert.ok(fs.existsSync(path.join(root, "core", "steps", `${step}.md`)), step);
  for (const skill of skills) assert.doesNotMatch(read(`.agents/skills/${skill}/SKILL.md`), /^## Workflow$/m, skill);
});

test("workspace state template uses a v3 acquisition lane and referenced action queue", () => {
  const status = read("templates/status.yaml");
  const project = read("templates/project.md");
  assert.match(status, /^schema_version: 3$/m);
  assert.match(status, /^commercial_mode: null$/m);
  assert.match(status, /^  positioning: missing$/m);
  assert.match(status, /^  offer: missing$/m);
  assert.match(status, /^current_outreach:$/m);
  assert.match(status, /^  stage: needs_target$/m);
  assert.match(status, /^  draft_mode: outreach$/m);
  assert.match(status, /^pending_actions_ref: pending-actions.yaml$/m);
  assert.match(status, /^activity:$/m);
  assert.doesNotMatch(status, /^pending:$/m);
  assert.doesNotMatch(status, /^next_(skill|action):/m);
  assert.doesNotMatch(status, /^  (real_target|review_ready_draft|outreach_attempt|real_interaction):/m);
  assert.doesNotMatch(status, /^review_after:/m);
  assert.match(project, /^review_after: null$/m);
  assert.match(project, /Changes since the previous refresh/);
  assert.match(project, /relevant commits to find changes/);
  assert.match(project, /KPI, or metric changes/);
});

test("experiments require a prediction and decision rule before action", () => {
  const experiments = read("templates/experiments.md");
  const validate = read("core/steps/validate.md");
  const learn = read("core/steps/learn.md");

  assert.match(experiments, /^- Prediction:$/m);
  assert.match(experiments, /^- Decision rule:$/m);
  assert.match(validate, /predicted observation and the decision rule/);
  assert.match(validate, /cheapest action/);
  assert.match(learn, /test with its prediction and decision rule/);
});

test("workflow catalog declares the router priority in executable order", () => {
  const catalog = read("core/workflow-catalog.yaml");
  const priorities = [
    "stale_or_missing_context",
    "invalid_or_blocked_pending_action",
    "due_pending_action",
    "missing_positioning_or_required_offer",
    "missing_validation_minimum",
    "overdue_experiment_review",
    "current_outreach_lane",
  ];
  const positions = priorities.map((priority) => catalog.indexOf(`  - ${priority}`));
  assert.ok(positions.every((position) => position >= 0));
  assert.deepEqual([...positions].sort((a, b) => a - b), positions);
});

test("sales copilot is the portable default and browser prefill stops before submit", () => {
  const catalog = read("core/workflow-catalog.yaml");
  const agents = read("AGENTS.md");
  const portability = read("docs/portability.md");
  assert.match(catalog, /^default_skill: sales-copilot$/m);
  assert.match(agents, /prefill a reviewed draft only after an explicit request/);
  assert.match(portability, /stop before any submission/);
});

test("copilot wrapper explicitly takes precedence over direct specialist presentation contracts", () => {
  const copilot = read(".agents/skills/sales-copilot/SKILL.md");
  assert.match(copilot, /takes precedence over the selected specialist's direct-invocation presentation contract/);
  assert.match(copilot, /do not leak a skill name, `Why:` block, or a second output shape/);
});

test("no private workspace content is tracked", () => {
  const tracked = execFileSync("git", ["ls-files", "workspace"], { cwd: root, encoding: "utf8" }).trim();
  assert.equal(tracked, "");
});

test("before and after examples are explicitly synthetic and draft-first", () => {
  const examples = read("examples/output-quality-before-after.md");
  assert.match(examples, /synthetic contexts/);
  assert.match(examples, /## Voice feedback tool/);
  assert.match(examples, /## Work-spot guide/);
  assert.equal((examples.match(/^### After$/gm) ?? []).length, 2);
});

test("every skill directory, catalog workflow, and intent route is registered", () => {
  const dirs = fs
    .readdirSync(path.join(root, ".agents", "skills"), { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && !entry.name.startsWith("."))
    .map((entry) => entry.name)
    .sort();
  assert.deepEqual(dirs, [...skills].sort());

  const catalog = read("core/workflow-catalog.yaml");
  const catalogSkills = new Set([...catalog.matchAll(/^\s+skill: ([a-z0-9-]+)$/gm)].map((match) => match[1]));
  assert.deepEqual([...catalogSkills].sort(), [...skills].sort());

  const routes = catalog.split(/^explicit_intent_routes:$/m)[1]?.split(/^\S/m)[0] ?? "";
  const routed = [...routes.matchAll(/^  [a-z_]+: ([a-z0-9-]+)$/gm)].map((match) => match[1]);
  assert.ok(routed.length > 0);
  for (const skill of routed) assert.ok(skills.includes(skill), skill);
});

test("drafting is draft-first with visible gap markers", () => {
  const writing = read("knowledge/foundations/human-writing.md");
  assert.match(writing, /^## Draft-first and gap markers$/m);
  assert.match(writing, /\[PRÜFEN: /);
  assert.match(writing, /\[SIGNAL: /);
  assert.doesNotMatch(read(".agents/skills/draft-outreach/SKILL.md"), /No draft: <missing evidence>/);
});

test("persona playbooks share one ordered structure", () => {
  const headings = [
    "## Who and what they get flooded with",
    "## What earns a reply",
    "## Channel and entry path",
    "## Ask ladder",
    "## Give-first asset",
    "## Message skeleton",
    "## Touch plan",
    "## Call kit",
    "## Risks",
    "## Where to find them",
  ];
  const files = fs.readdirSync(path.join(root, "knowledge", "personas")).filter((file) => file.endsWith(".md"));
  assert.ok(files.length >= 5);
  for (const file of files) {
    const found = read(`knowledge/personas/${file}`).split("\n").filter((line) => line.startsWith("## "));
    assert.deepEqual(found, headings, file);
  }
});

test("follow-ups run on one dated touch plan", () => {
  assert.match(read("knowledge/strategies/follow-up.md"), /^## Touch plan$/m);
});

test("Brief nach Berlin eval corpus has a valid shape and registered skills", () => {
  const cases = json("tests/evals/bnb-cases.json");
  assert.ok(cases.length >= 12);
  assert.equal(new Set(cases.map(({ id }) => id)).size, cases.length);
  for (const entry of cases) {
    assert.equal(typeof entry.id, "string");
    assert.equal(typeof entry.request, "string", entry.id);
    assert.ok(skills.includes(entry.skill), entry.id);
    assert.ok(Array.isArray(entry.hard_gates) && entry.hard_gates.includes("no_external_action"), entry.id);
  }
});

test("cold-call mode is gated by the pre-call legal check", () => {
  const knowledge = read("knowledge/strategies/cold-call.md");
  for (const heading of ["## Pre-call legal check", "## Opener", "## Gatekeeper", "## Voicemail", "## First objections", "## Kaltanruf-Karte"]) {
    assert.match(knowledge, new RegExp(`^${heading}`, "m"), heading);
  }
  assert.match(knowledge, /§7 Abs\. 2 Nr\. 1/);
  for (const file of [".agents/skills/prepare-call/SKILL.md", "core/steps/call.md", "knowledge/channels/phone.md", "knowledge/index.md"]) {
    assert.match(read(file), /strategies\/cold-call\.md/, file);
  }
  const skill = read(".agents/skills/prepare-call/SKILL.md");
  assert.match(skill, /\*\*Cold:\*\*/);
  assert.match(skill, /Rechts-Check/);
});
