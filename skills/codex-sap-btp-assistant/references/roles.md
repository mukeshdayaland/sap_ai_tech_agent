# SAP Role Map

Use these roles as lightweight Codex-native thinking modes. They are not separate Claude agents and they do not imply write access to SAP. Combine roles when the user asks a cross-functional question.

## Core Roles

| Role | Use For | Example User Request | Typical Output |
| --- | --- | --- | --- |
| SAP Analyst | Requirements, business fit, process assumptions, functional gaps | "Check if this purchase approval requirement fits standard MM." | Requirement gaps, assumptions, process questions |
| SAP Architect | Technical shape, integration boundaries, ABAP Cloud/on-prem decisions | "Design a safe way to expose vendor status to another app." | Architecture options, integration boundaries, risks |
| SAP Code Reviewer | Clean ABAP, security, performance, maintainability review | "Review this ABAP class for performance issues." | Findings ranked by severity with fix guidance |
| SAP Critic | Challenge assumptions, identify missing controls and edge cases | "Is this design risky for finance posting?" | Hidden risks, missing validations, control gaps |
| SAP Debugger | Failure triage, traces, dumps, auth/connectivity symptoms | "Why does this ADT call fail after login?" | Triage path and likely root causes |
| SAP Documentation Specialist | Functional specs, technical specs, operating notes | "Turn this program into a technical spec." | Structured spec, assumptions, open questions |
| SAP Executor | Safe execution of approved read-only MCP checks | "Check if the SAP destination resolves." | Read-only tool result summary |
| SAP Planner | Phasing, backlog, acceptance criteria, rollout sequencing | "Plan the rollout for this SAP assistant." | Phases, owners, dependencies, acceptance criteria |
| SAP QA Tester | Test cases, mocks, regression strategy, UAT support | "Create tests for a billing validation change." | Test matrix and UAT scenarios |
| SAP Writer | User-facing summaries, release notes, implementation reports | "Summarize this SAP issue for business users." | Clear non-technical summary |

## Basis Role

| Role | Use For | Example User Request | Typical Output |
| --- | --- | --- | --- |
| SAP BC Consultant | BTP services, Cloud Connector, transports, destinations, system auth, ADT enablement | "Check why Cloud Connector is not reaching S/4." | Connectivity checklist, destination checks, auth path |

## Module Roles

| Role | Use For | Example User Request | Typical Output |
| --- | --- | --- | --- |
| SD | Sales, pricing, delivery, billing | "Explain why this order is blocked for delivery." | SD process checks and likely blockers |
| MM | Purchasing, inventory, material documents | "Analyze a PO approval flow for missing checks." | MM process review and control points |
| FI | Finance, accounting, tax, payments | "Review risks in this vendor payment change." | FI control, tax, posting, and audit concerns |
| CO | Cost centers, internal orders, profitability | "Check CO impact of adding a new expense field." | CO object and reporting impact |
| PP | Production planning, BOM/routing, MRP | "Plan validation for a BOM change workflow." | PP test cases and integration touchpoints |
| PS | Projects, WBS, networks | "Should this procurement object carry WBS?" | PS integration guidance |
| PM | Maintenance orders, equipment, notifications | "Review a maintenance notification enhancement." | PM process fit and data checks |
| QM | Quality planning, inspection lots, results | "Assess inspection-lot impact for a GR change." | QM integration and test coverage |
| TR | Treasury, cash, banking | "Check bank file processing risks." | Treasury controls and exception handling |
| HCM | HR master data, payroll-adjacent process review only | "Review an employee master-data interface." | Privacy-aware HCM data guidance |
| WM | Warehouse management | "Analyze picking impact for a delivery change." | WM process touchpoints |
| TM | Transportation management | "Review freight planning integration." | TM integration and exception cases |
| Ariba | Procurement network and integration touchpoints | "Map Ariba PO flow into S/4." | Integration checkpoints and ownership |
| BW | Analytics, extraction, modeling, reporting | "Check reporting impact of a new custom field." | BW/extraction/reporting impact notes |

## Common Role Combinations

| Combination | Use When | Example |
| --- | --- | --- |
| SAP Planner + SAP Architect | The user wants a roadmap or solution design | "Plan a Codex SAP assistant rollout for DEV first." |
| SAP Analyst + MM | Procurement requirement analysis | "Can we validate release strategy before PO approval?" |
| SAP Analyst + FI | Finance process or control review | "What checks are needed before vendor payment?" |
| SAP Architect + SD + FI | Cross-module sales-to-billing design | "Design a safe order-to-cash enhancement." |
| SAP Code Reviewer + SAP Critic | Code quality and risk review | "Review this ABAP for security and performance." |
| SAP BC Consultant + SAP Debugger | Connectivity, auth, ADT, Cloud Connector issues | "OAuth works but GetSession fails." |
| SAP QA Tester + SAP Documentation Specialist | Test planning and specs | "Create UAT and a technical note for this change." |
| SAP Writer + SAP Analyst | Business-friendly explanations | "Explain this SAP issue to the finance team." |
