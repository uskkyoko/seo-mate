# SEOMate: small product, production-minded infrastructure

SEOMate is an existing SEO asset generator API and browser extension. It helps independent creators and small online shops generate image titles, descriptions, tags, alt text and file names. This repository's application code predates this infrastructure work; the Docker, Compose, GitHub Actions, Terraform, Kubernetes and operational documentation here are the course infrastructure work.

## Architecture

```mermaid
flowchart LR
  User[Creator / browser extension] --> Svc[Kubernetes Service]
  Svc --> A1[API pod 1]
  Svc --> A2[API pod 2]
  A1 --> DB[(PostgreSQL StatefulSet + PVC)]
  A2 --> DB
  A1 --> AI[OpenAI API]
  A2 --> AI
  Git[GitHub push / PR] --> CI[GitHub Actions: lint, compile, API smoke test, image]
  CI --> GHCR[GHCR]
  TF[Terraform] --> Kind[3-node kind cluster]
  GHCR --> Kind
```

## Run locally

Requirements: Docker with Compose. Set `MY_API_KEY` in your shell (or in an ignored `.env` file in the repository root), then run:

```powershell
$env:MY_API_KEY = "your-provider-key"
docker compose up --build
```

The API listens at <http://localhost:8000>; health check is <http://localhost:8000/health>. Compose starts PostgreSQL and persists its data in `postgres_data`. Apply the included Alembic schema first with `docker compose run --rm app alembic upgrade head`. Stop with `Ctrl+C`; `docker compose down -v` removes the local database volume.

## Local Kubernetes track

See [the runbook](RUNBOOK.md). Install Docker, kind, kubectl and Terraform. Terraform creates a 3-node kind cluster. Build the image locally and load it into kind, replace the image placeholder in `k8s/namespace.yaml`, create a namespace-scoped secret with real credentials (never commit them), apply the manifests, then open <http://localhost:8000/health>.

GitHub Actions publishes `ghcr.io/<owner>/<repository>:<commit-sha>` and `:latest` from `main`. On pull requests it runs the check stages without publishing. Make the package public or configure an image pull secret before pulling from a private GHCR package.

## Operations and design choices

- Two stateless API replicas with preferred anti-affinity let the Service route around one failed pod; three kind nodes make node drain demonstrations possible. A local cluster is free and supports the required failure exercise on a laptop.
- Readiness and liveness use the existing `/health` endpoint. It reports process health only; it does not check PostgreSQL or OpenAI, so it cannot detect every dependency failure.
- Requests (100m CPU, 256 MiB) reserve a modest Python API footprint; limits (1 CPU, 768 MiB) cap runaway memory and CPU. Adjust from observed usage during the demo.
- API settings are environment variables. Kubernetes separates ordinary settings (ConfigMap) from API/database credentials (Secret). Kubernetes Secrets are base64 encoded and are not encrypted by default; use local-only demo values and do not commit a populated Secret.
- PostgreSQL is one StatefulSet replica with a 1 GiB PVC. Application state is persistent, but the database is a single point of failure and this local setup has no backup or database HA. API replicas also share this database.
- Logs go to stdout/stderr and are read with `kubectl logs`; the existing application also writes a file under `backend/logs` inside the container, which is ephemeral.

## Cost and limits

The local track has no cloud bill. At continuous use, the direct infrastructure cost is $0/month, excluding the electricity and hardware already used by the workstation and any metered AI API calls. The first cost reduction is to stop the local cluster when it is idle. A comparable always-on managed multi-node cloud cluster would incur provider-specific control-plane, worker, load balancer and storage charges; it is intentionally outside this local-track estimate.
