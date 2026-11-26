
# AGENTS.md

## 1. Project Goal

Build a Weather-Aware Truck Routing application
using React and Django.

Prioritize correctness, clarity, maintainability,
verification, and usability over development speed.

Total project expenditure must remain $0.

## 2. Culture of Work

All human-approved specifications are located in docs/.

The coding agent MUST follow these specifications.

Do not independently modify project requirements,
architectural decisions, risk rules, acceptance
criteria, or approved technologies.

When specifications conflict or are ambiguous,
report the issue and request human approval.

## 3. Session Start

Before modifying any code:

1. Read AGENTS.md.
2. Read PROGRESS.md.
3. Read DECISIONS.md.
4. Read feature_list.json.
5. Inspect the current Git status.
6. Run the established baseline verification.
7. Read documentation relevant to the active feature.
8. Present an implementation plan for human approval.

## 4. Scope Management

WIP = 1.

Work on exactly one approved feature at a time.

Do not implement unrelated features.
Do not refactor unrelated modules.
Do not introduce unapproved dependencies.
Do not modify the scope without approval.

## 5. Hard Constraints

- Use the approved technology stack.
- Never activate paid API services.
- Never commit credentials or secrets.
- Never expose private API keys to the frontend.
- Never silently change weather risk thresholds.
- Never classify missing weather data as Low risk.
- Never recommend a route containing No Travel
  conditions, according to the approved policy.
- Never fabricate successful test results.
- Never delete or weaken tests to achieve a pass.
- Never mark a feature as passing without evidence.
- Never execute destructive commands without approval.
- Never commit or push changes without human approval.

## 6. Topic Documentation

Read the relevant documents before implementation:

- docs/Architecture.md
  When modifying application structure.

- docs/Rules.md
  Before writing or modifying code.

- docs/Technical_Requirements.md
  When using APIs or adding dependencies.

- docs/Functional_Requirements.md
  When implementing functionality.

- docs/Non_Functional_Requirements.md
  When addressing performance, security, or cost.

- docs/API_Contract.md
  When creating or modifying API interfaces.

- docs/Risk_Engine.md
  When implementing weather or recommendation logic.

- docs/Testing_Standards.md
  When writing tests or verifying features.

- docs/UI_Design.md
  When modifying frontend functionality.

## 7. Verification

Use the human-approved project commands.

Planned commands:

- make setup
- make up
- make lint
- make test
- make build
- make e2e
- make verify

Do not claim verification if the command was not
executed successfully.

Report unavailable or failing checks explicitly.

## 8. Session End

Before completing a session:

1. Execute relevant feature tests.
2. Execute the required regression checks.
3. Inspect the Git diff.
4. Remove temporary debugging code.
5. Update PROGRESS.md.
6. Report any new architectural decisions for approval.
7. Report changed files and verification evidence.
8. Report remaining blockers.
9. Stop and request human review.

Do not begin the next feature until approved.
