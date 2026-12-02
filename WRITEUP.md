# SEOMate infrastructure project write-up

## Product and scope

The one-page definition is in [PRODUCT.md](PRODUCT.md). SEOMate serves independent creators and small online shops that create SEO metadata for images and pages. The current app is reused from [name the original course]. All infrastructure files in this submission were created for this assignment. Track: local multi-node kind, chosen to practice Kubernetes recovery without cloud spend.

## Implementation

Docker uses Python 3.13 slim, installs dependencies in a build stage, copies only runtime modules and prompt assets, and runs as a non-root account. `.dockerignore` omits environment files, local logs, virtual environments and Git data. Measure the final image with `docker image ls seomate` after building and record the actual size here: **[fill in measured image size]**.

Compose starts the API and PostgreSQL with persistent local volume storage. GitHub Actions runs a Ruff lint check, compiles the application modules, and runs a pytest smoke test against `/health` on pushes and pull requests. It uploads compile and pytest reports even when a check fails, then builds and pushes the image to GHCR on `main` after the checks pass, using the Actions cache. The health smoke test verifies process-level HTTP behavior; it does not exercise PostgreSQL or the external model provider.

Terraform provisions a three-node kind cluster; Kubernetes YAML defines two API replicas, Service, ConfigMap, Secret references, probes, resource requests/limits, and one PostgreSQL StatefulSet with PVC. PostgreSQL, the workstation, the external model provider, and the local network remain single points of failure. `/health` checks only that the API process responds.

## Evidence to capture from actual runs

- **CI:** link the successful green `main` run: [add GitHub Actions URL]. Also link one intentionally red run and its fixing green run: [add both URLs]. The workflow is committed, but this local workspace cannot run or publish an authenticated GitHub Actions workflow.
- **Terraform:** attach `terraform plan` output showing `No changes` after a successful apply, plus the full `terraform destroy` output: [attach terminal capture].
- **Availability:** attach recording or terminal capture of repeated requests during pod deletion or node drain. Measured interruption: [record observed duration and request results]. Do not invent a result.
- **Image:** attach actual `docker image ls` output and size: [record output].
- **Git process:** this work is in [PR #1](https://github.com/uskkyoko/seo-mate/pull/1). It still needs an actual peer review, a substantive review comment, and a merge before it satisfies the collaboration requirement.

## Cost and operations

Local infrastructure is $0/month excluding electricity and any metered model API usage; the workstation is reused. Stop the cluster when idle to reduce power use. See [RUNBOOK.md](RUNBOOK.md) for deployment, rollback, first checks, failover steps and teardown.

## Secrets and gaps

Do not commit populated Kubernetes Secrets, `.env` files, or credentials. If a credential is found in Git history, revoke/rotate it and record when that was done. The provided Secret manifest has demonstration placeholders and must be populated at deploy time. The source extension contains a Google OAuth client ID in its existing manifest; confirm whether it is intended as a public client identifier and whether it is restricted appropriately. The actual availability, green CI, red/green history, image size, plan, destroy, and pull request evidence remain to be captured by the student.
