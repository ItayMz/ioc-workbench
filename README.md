![Version](https://img.shields.io/badge/version-v1.3.0-blue)
![React](https://img.shields.io/badge/React-19-61DAFB)
![FastAPI](https://img.shields.io/badge/FastAPI-Backend-009688)
![Python](https://img.shields.io/badge/Python-3.11+-3776AB)
![License](https://img.shields.io/badge/License-MIT-yellow.svg)

# IOC Workbench

A multi-platform SOC productivity tool for parsing, normalizing, investigating, and exporting Indicators of Compromise (IOCs) across **Microsoft Defender**, **CrowdStrike Falcon**, and **IBM QRadar**.

<p align="center">
  <img src="docs/media/demo.gif" alt="IOC Workbench Demo">
</p>

---

## Highlights

- Multi-platform IOC workflows
- Microsoft Defender Advanced Hunting support
- CrowdStrike Falcon integration
- IBM QRadar export support
- React + FastAPI architecture

## Overview

IOC Workbench was built to eliminate repetitive manual work performed by SOC analysts when processing customer-provided Indicators of Compromise.

Instead of manually extracting IOCs, cleaning data, generating hunting queries and preparing platform-specific import files, IOC Workbench automates the entire workflow while keeping the analyst in control.

The application supports multiple security platforms and generates investigation queries and export files tailored to each workflow.

---

## Why IOC Workbench?

SOC analysts often receive Indicators of Compromise from customers in inconsistent formats, including emails, CSV files, spreadsheets, and copied text.

Preparing these indicators for investigation typically involves repetitive manual work such as extracting values, removing duplicates, classifying IOC types, generating hunting queries, and creating platform-specific import files.

IOC Workbench streamlines this workflow by automating these repetitive tasks while keeping analysts in control of the investigation and blocking process. The result is a faster, more consistent, and less error-prone workflow across multiple security platforms.

## Architecture Overview

IOC Workbench uses a React frontend and FastAPI backend to transform raw IOC input into platform-specific investigation queries and export files.

![IOC Workbench architecture](docs/architecture/system-overview.svg)

## Features

### IOC Processing

- Free-text IOC extraction
- CSV support
- TXT support
- XLSX support
- Automatic refanging
- IOC normalization
- Automatic IOC classification
- Duplicate removal
- Multi-file processing
- IOC accumulation across imports
- Campaign detection
- Manual campaign override

Supported IOC types:

- IPv4
- IPv6
- Domains
- URLs
- MD5
- SHA1
- SHA256
- Sender Email Addresses

---

## Microsoft Defender Workflow

![Microsoft Defender](docs/media/defender-workflow.png)

Features:

- Separate KQL generation per IOC type
- Adjustable hunting lookback
- Defender IOC CSV export
- Campaign-aware metadata
- Detection summary
- Indicator preview
- One-click query copy

---

## CrowdStrike Falcon Workflow

![CrowdStrike Falcon](docs/media/crowdstrike-workflow.png)

Features:

- Advanced Event Search query generation
- Bulk IOC Blocking CSV export
- Blocking eligibility summary
- Configurable severity
- Configurable description
- Automatic platform mapping
- QRadar companion workflow

Supported blocking:

- IPv4
- MD5
- SHA256

---

## IBM QRadar Workflow

IOC Workbench can generate QRadar-compatible CSV files containing IPv4 indicators only.

Features:

- Headerless CSV
- IPv4 filtering
- One-click export
- Investigation guidance integration

---

## Indicator Classification

![Indicator Classification](docs/media/indicator-classification.png)

Indicators are automatically:

- Extracted
- Refanged
- Classified
- Deduplicated
- Organized by IOC type

Each group supports:

- Expand / Collapse
- Copy All
- Original value display
- Refanged value display

---

## Investigation Guidance

The application provides contextual investigation recommendations.

Examples:

- Continue IP investigations in QRadar
- Continue Sender Email investigations in Mail Relay / Forcepoint
- Workflow-specific guidance based on detected IOC types


---

# Tech Stack

## Frontend

- React
- Vite
- JavaScript
- HTML
- CSS
- Vitest

## Backend

- FastAPI
- Python
- Pydantic
- Pytest

---

# Project Structure

```text
ioc-workbench/
│
├── .github/
│   └── workflows/
│       ├── ci.yml
│       ├── e2e.yml
│       └── infrastructure-guard-freshness.yml
│
├── backend/
│   ├── app/
│   │   ├── exporters/
│   │   ├── models/
│   │   ├── routes/
│   │   ├── services/
│   │   │   └── infrastructure/
│   │   │       ├── data/            # provider snapshot JSON files
│   │   │       └── freshness.py
│   │   └── main.py
│   ├── scripts/
│   │   ├── check_snapshot_freshness.py
│   │   └── refresh_infrastructure_snapshots.py
│   └── tests/
│
├── frontend/
│   ├── e2e/
│   │   └── smoke.spec.js
│   ├── src/
│   │   ├── components/
│   │   ├── services/
│   │   └── styles/
│   ├── public/
│   ├── playwright.config.js
│   └── package.json
│
├── docs/
│   ├── architecture/
│   │   └── system-overview.svg
│   └── media/
│       ├── demo.gif
│       ├── overview.png
│       ├── defender-workflow.png
│       ├── crowdstrike-workflow.png
│       └── indicator-classification.png
│
├── README.md
└── .gitignore
```

---

# Getting Started

## Prerequisites

- Python 3.11+
- Node.js
- npm

---

## Backend

```bash
python -m venv .venv or py -m venv .venv

# Windows
.venv\Scripts\activate

pip install -r backend/requirements.txt

uvicorn backend.app.main:app --reload
```

---

## Frontend

```bash
cd frontend

npm install

npm run dev
```

---

## Running Tests

### Backend

```bash
cd backend
pytest
```

### Frontend

```bash
cd frontend

npm test
npm run lint
npm run build
```

### End-to-End (Playwright)

A small smoke suite covers the core analyst workflow (paste IOCs, analyze, switch between
Defender/CrowdStrike, confirm the Best Practice expiration helper, clear) in a real Chromium
browser against the real backend. See `frontend/e2e/smoke.spec.js`.

```bash
cd frontend

# One command - starts the backend and frontend dev servers automatically if they aren't
# already running (see playwright.config.js), runs the suite, and shuts them down.
npm run test:e2e
```

The first run downloads a Chromium binary if it isn't already installed:

```bash
npx playwright install chromium
```

If you already have the backend and/or frontend running locally, `test:e2e` reuses them
instead of starting duplicates - no need to stop anything first.

---

# Continuous Integration

Three independent GitHub Actions workflows live in `.github/workflows/`:

| Workflow | File | Trigger | What it does |
|---|---|---|---|
| CI | `ci.yml` | push, pull_request | `frontend` job: `npm ci`, unit tests, lint, production build. `backend` job: install dependencies, run the full pytest suite. Runs as two independent jobs so a frontend-only or backend-only change gets a fast, isolated signal. |
| E2E | `e2e.yml` | push, pull_request | Installs both the Python and Node toolchains plus a headless Chromium browser, then runs the Playwright smoke suite (`frontend/e2e/smoke.spec.js`) against real backend + frontend dev servers. Kept as its own workflow (not merged into `ci.yml`) since it carries more setup surface (two language toolchains, a downloaded browser) than the fast unit-test signal should depend on - if it ever proves flaky it can be adjusted independently. The HTML report is uploaded as a build artifact on every run (pass or fail). |
| Infrastructure Guard Snapshot Freshness | `infrastructure-guard-freshness.yml` | weekly schedule (Mondays) + manual dispatch | See below. |

The Infrastructure Guard workflow uses `actions/checkout@v7` and
`actions/setup-python@v7`, which are the supported major releases used to remove the
Node.js 20 runner warning. These actions require no repository-specific runner configuration
beyond `ubuntu-latest` and the existing Python 3.12 setup.

---

# Infrastructure Guard Snapshot Freshness

Infrastructure Guard (`backend/app/services/infrastructure/`) flags IOCs that are actually
shared CDN/DNS/cloud infrastructure rather than dedicated malicious infrastructure, using
committed provider snapshot files (`backend/app/services/infrastructure/data/*.json`), each
carrying a `fetched_at` timestamp. Provider IP ranges change over time, so these snapshots need
periodic attention.

### Checking freshness

```bash
cd backend
python scripts/check_snapshot_freshness.py
```

Read-only - never modifies data, safe to run at any time. Reports each provider's snapshot age
and exits non-zero if any snapshot is stale (default threshold: **90 days**, chosen because
CDN/cloud provider ranges change but not rapidly - still centrally configurable via the
`INFRA_GUARD_MAX_SNAPSHOT_AGE_DAYS` environment variable, or `max_age_days` when calling the
underlying `check_snapshot_file`/`check_all_snapshots` functions in
`app/services/infrastructure/freshness.py`) or if any snapshot file is malformed/unreadable.

This check also runs automatically every Monday (and can be triggered manually) via the
`infrastructure-guard-freshness.yml` workflow, which fails the run visibly if anything is still
stale after attempting an automated refresh.

### Refreshing snapshots

Of the remaining 7 providers, exactly **4 have a real machine-readable public source** and can be
refreshed automatically; the other 3 have only human-readable documentation as their source and
must be updated by hand.

| Provider | Automated? | Source |
|---|---|---|
| Cloudflare | Yes | `cloudflare.com/ips-v4`, `cloudflare.com/ips-v6` (plain text) |
| AWS CloudFront | Yes | `ip-ranges.amazonaws.com/ip-ranges.json`, filtered to `service=CLOUDFRONT` |
| Fastly | Yes | `api.fastly.com/public-ip-list` (JSON) |
| GitHub Pages | Yes | `api.github.com/meta` (`pages` key) |
| Google Public DNS | Manual | documentation page, not an API - addresses are fixed and well-known |
| OpenDNS | Manual | documentation page, not an API |
| Quad9 | Manual | documentation page, not an API |

```bash
cd backend

# Refresh all 4 automated providers
python scripts/refresh_infrastructure_snapshots.py

# Refresh just one, or preview without writing
python scripts/refresh_infrastructure_snapshots.py --provider cloudflare
python scripts/refresh_infrastructure_snapshots.py --dry-run
```

The script never trusts an HTTP 200 alone: every downloaded payload is structurally validated
(expected fields present, at least one CIDR, every CIDR actually parses) before anything is
written, writes are atomic (temp file + rename), and a validation failure always leaves the
existing committed file untouched. It never runs automatically as part of the application
itself - only when you or the scheduled CI workflow invoke it explicitly.

The workflow supplies its ephemeral `GITHUB_TOKEN` only for the official GitHub Meta API request
used by GitHub Pages. Local refreshes remain unauthenticated unless that workflow-only
`INFRA_GUARD_GITHUB_API_TOKEN` environment variable is explicitly provided, and authenticated
requests reject redirects.
Provider failures are isolated so successful providers can still produce validated candidates;
the workflow reports partial failure and concludes unsuccessfully after candidate processing.
Candidates are reconciled in a separate clean Git worktree. Obsolete automated snapshot PRs are
closed only after their branch is verified to contain no unrelated or human-authored changes.

### Snapshot metadata and verification

Snapshot files retain `fetched_at` for data retrieval time. Static datasets may also carry
`verified_at`, which means the exact provider, service classification, and existing CIDRs were
verified against the referenced official source on that date. `verified_at` is used for static
dataset freshness; legacy static snapshots without `verified_at` fall back to `fetched_at`.
Dynamic CDN and hosting snapshots use `fetched_at` with a 14-day maximum age. Dynamic source
checks run weekly. Static datasets use a 90-day maximum age.

`INFRA_GUARD_DYNAMIC_MAX_SNAPSHOT_AGE_DAYS` overrides the dynamic 14-day limit.
`INFRA_GUARD_MAX_SNAPSHOT_AGE_DAYS` remains the static/legacy maximum-age override.
Both overrides must be positive integers. The dynamic override does not change static policy.

Midnight UTC verification timestamps are date-level provenance: `2026-12-07T00:00:00Z`
means the exact existing dataset was successfully verified on 2026-12-07. It does not claim
that verification occurred at exactly midnight.

Cloudflare CDN and Cloudflare DNS are tracked independently. Refreshing the Cloudflare CDN
service does not reset the DNS service group's freshness. The 1.1.1.1 service group requires
an explicit service-level `verified_at` after manual verification.

Static data currently verified successfully:

| Dataset | Exact existing coverage verified |
|---|---|
| Cloudflare 1.1.1.1 standard resolver | `1.1.1.1/32`, `1.0.0.1/32`, `2606:4700:4700::1111/128`, `2606:4700:4700::1001/128` |
| Google Public DNS | `8.8.8.8/32`, `8.8.4.4/32` |
| Quad9 recommended resolver | `9.9.9.9/32`, `149.112.112.112/32` |
| OpenDNS standard resolver | `208.67.222.222/32`, `208.67.220.220/32` |

The unsupported Microsoft Bing classification was removed because its existing Microsoft Learn
community Q&A source did not establish a reliable, permanent service-specific relationship.
No broad Microsoft, Azure, Bing, or Microsoft 365 ranges replace it. This removal does not imply
that `13.107.21.200` is malicious.

Unchanged dynamic data is not rewritten while it remains at least 7 days before the 14-day
expiration limit. At or beyond that renewal window, a successful source verification permits
a metadata-only renewal. Changed data always prepares a candidate update. Failed or invalid
source responses never advance timestamps.

To update one of the 4 manual-only providers, edit its JSON file directly (see the existing
files for the exact schema) and update `fetched_at` to the current UTC time.

---

# Screenshots

## Overview

![Overview](docs/media/overview.png)

---

## Microsoft Defender

![Microsoft Defender](docs/media/defender-workflow.png)

---

## CrowdStrike Falcon

![CrowdStrike](docs/media/crowdstrike-workflow.png)

---

## IOC Classification

![Classification](docs/media/indicator-classification.png)

---

# Security Notice

IOC Workbench is intended as an analyst productivity tool.

Generated outputs should always be reviewed by a security analyst before being imported into production security platforms.

No customer data is included in this repository.

---

# Roadmap

Potential future enhancements:

- Additional SIEM integrations
- Additional EDR integrations
- Threat Intelligence enrichment
- Optional MISP integration
- Saved investigation profiles
- Additional workflow integrations
- REST API documentation

---

## Current Version

**v1.3.0**

---

# License

This project is licensed under the **MIT License**.

See the [LICENSE](LICENSE) file for details.
