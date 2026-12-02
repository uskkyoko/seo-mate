# SEOMate: 7-minute class presentation

Use this as a speaking script and demo cue sheet. Replace every bracketed item with a real value or remove the claim if you do not have the evidence. Do not say a command passed until you have run it and seen the result.

## Before class: prove the demo works

### 1. Git and pull request (rubric: source control, 5 points)

- Push the infrastructure changes on a feature branch.
- Open a pull request, ask a classmate to review it, get a substantive comment, address it, then merge it.
- Save the PR URL and show the branch, review comment and merge commit. The current working tree still has uncommitted changes, so it does not yet prove this requirement.
- Keep credentials out of commits. Use GitHub Actions' `GITHUB_TOKEN` for GHCR publishing and local environment/Kubernetes secrets for the API key and database password.

### 2. CI/CD and image (rubric: containerisation 15, CI/CD 15)

From the repository root, after setting `MY_API_KEY` privately in the shell:

```powershell
$env:MY_API_KEY = "<your real API key>"
docker compose run --rm app alembic upgrade head
docker compose up --build -d
Invoke-WebRequest http://localhost:8000/health
docker compose ps
docker compose logs --tail 30 app
docker compose down
```

The Compose project loads the API key from the environment; do not paste it into slides or terminal recordings. The schema command builds the image if needed and starts the database dependency. A successful HTTP response from `/health` should contain `{"status":"ok"}`.

Check production image details:

```powershell
docker build -t seomate:local ./backend
docker image inspect seomate:local --format 'size={{.Size}} bytes user={{.Config.User}}'
```

Record the observed size and confirm the user is non-root (the expected user is `app`). The Dockerfile uses a Python slim image and a build stage; `.dockerignore` excludes local secrets and development files.

For GitHub Actions, open the repository's **Actions** page. Show both a failing run and the later passing run that fixed it, followed by the green `main` run and its image-publish job. The test job compiles Python modules and runs a pytest smoke test against `/health`; it uploads compile and pytest reports even on failure. The health check does not exercise PostgreSQL or the external model provider. The CI rubric requires a real green `main` run, which is not evidenced by the files alone.

### 3. Terraform and local cluster (rubric: IaC, 15)

From PowerShell:

```powershell
Set-Location terraform
terraform init
terraform apply
terraform plan
```

Accept the plan when prompted for `apply`. Capture the following plan output showing `No changes`. The three-node kind configuration maps host port 8000 to the Service NodePort. Terraform manages cluster create/delete through kind; Kubernetes resources are declared in `k8s/namespace.yaml`.

### 4. Kubernetes, service health and failover (rubric: availability 15, Kubernetes 15)

From the repository root:

1. Build the image and load it into kind:

   ```powershell
   docker build -t seomate:local ./backend
   kind load docker-image seomate:local --name seomate
   ```

2. In `k8s/namespace.yaml`, set the API and migration image to `seomate:local` and the API pull policy to `IfNotPresent`. Set real values in the `seomate-secrets` Secret locally; never commit those values. Apply the manifest:

   ```powershell
   kubectl apply -f k8s/namespace.yaml
   kubectl -n seomate rollout status statefulset/postgres
   kubectl -n seomate rollout status deployment/seomate
   kubectl -n seomate get pods -o wide
   kubectl -n seomate get svc,endpoints,pvc
   Invoke-WebRequest http://localhost:8000/health
   ```

   Confirm two ready API pods are on different kind nodes before the demo. The anti-affinity rule is preferred, not mandatory; if both land on one node, delete one pod and wait for scheduling before claiming node spread.

3. In terminal 1, continuously probe the Service. In terminal 2, delete one API pod:

   ```powershell
   while ($true) {
     $stamp = Get-Date -Format 'HH:mm:ss.fff'
     try {
       $r = Invoke-WebRequest http://localhost:8000/health -TimeoutSec 2
       "$stamp $($r.StatusCode)"
     } catch {
       "$stamp FAIL $($_.Exception.Message)"
     }
     Start-Sleep -Milliseconds 300
   }
   ```

   ```powershell
   kubectl -n seomate get pods -o wide
   kubectl -n seomate delete pod <one-api-pod-name>
   kubectl -n seomate get pods -o wide -w
   ```

   Stop the probe with Ctrl+C. Report the measured interruption from the timestamps: **[number of failed requests and longest gap]**. Save a screen recording or terminal capture. Do not claim zero gap if any requests failed. The surviving API replica keeps serving while Kubernetes replaces the deleted pod, assuming the database and node remain available.

5. Show logs and the runbook:

   ```powershell
   kubectl -n seomate logs deployment/seomate --all-pods=true --tail=30
   ```

### 5. Teardown (rubric: responsible operations)

When evidence is saved, stop the cluster and capture the destroy output:

```powershell
Set-Location terraform
terraform destroy
```

This deletes the local cluster and its PVC data. Do not destroy before the live demo if you still need the cluster.

## Spoken script (about 7 minutes)

### 0:00–0:40 — Product and business case

“Hi, my project is SEOMate, a small SEO asset generator for independent creators and small online shops. A user sends image or page details and gets back metadata such as a title, description, tags and alt text. The existing app stores user credits and generated history. If it is unavailable for an hour, customers lose time preparing listings and may lose trust in the service. I reused the application from **[name the original course]**; the infrastructure work shown today is the new work for this course.”

### 0:40–1:30 — Architecture and choices

“Here is the request path: the browser extension calls the API Service, which routes to either of two stateless API pods. Both use PostgreSQL for persistent account and generation data and call the external model provider when generating content. I chose the local track: Terraform creates a three-node kind cluster, which costs no cloud compute and lets me demonstrate recovery. The database is one replica on one PVC, so the design does not hide its single point of failure.”

### 1:30–2:20 — Git and CI/CD

“Changes are developed on a feature branch and reviewed through this pull request. Here is the review comment and merge. On each push and pull request, GitHub Actions runs lint, compilation, and a pytest smoke test for `/health`; only a push to `main` publishes the container to GHCR. The image build waits for the checks and uses the Actions cache. Here is the red run, the change that fixed it, and the green `main` run: **[show actual run links]**. The smoke test checks the HTTP health response, not PostgreSQL or the external AI provider.”

### 2:20–3:10 — Container and local run

“The Dockerfile uses Python slim and a build stage, copies only the runtime code and prompts, and runs as the non-root `app` user. Configuration comes from environment variables. Compose starts the API and PostgreSQL locally, and PostgreSQL data is kept in a named volume. The measured image is **[actual size]**. I can show the live health response and the application logs here.”

### 3:10–4:05 — Terraform and Kubernetes setup

“Terraform creates the kind cluster from the checked-in cluster configuration. This second plan shows `No changes`, which is my idempotency check. Kubernetes manifests define a two-replica API Deployment, ClusterIP/NodePort Service, ConfigMap, secret references, probes and resource requests/limits. PostgreSQL is a StatefulSet with a persistent volume claim. The health endpoint checks whether the API process responds; it does not check the model provider or database.”

### 4:05–5:40 — Availability demonstration

“Both API pods are ready and scheduled on **[node names from `kubectl get pods -o wide`]**. I am sending a health request every 300 milliseconds. Now I delete one API pod. The Service should continue routing to the other ready replica while Kubernetes starts a replacement. The measured result was **[failed request count] failures, longest gap [duration]**. Here are the timestamps and the recreated pod. This demonstrates API-pod failure recovery; it does not demonstrate database high availability.”

### 5:40–6:30 — Operations and limits

“The runbook includes deployment, rollback, and the first checks I would make: pod readiness and service endpoints, pod description and logs, then recent events and the database volume. Remaining single points of failure are PostgreSQL, the local host and its network, and the external model provider. A production deployment would need database backups and failover, stronger secret management, and monitoring beyond process health.”

### 6:30–7:00 — Cost and close

“The local infrastructure has no cloud charge; the estimate is zero dollars a month excluding workstation electricity and metered model API usage. I would first stop the cluster when it is idle. Finally, here is the Terraform destroy output confirming teardown. That is SEOMate from source change through image publication, deployment, failure demonstration and cleanup.”

## Rubric evidence checklist

| Rubric area | Show in the talk | Evidence still needed |
| --- | --- | --- |
| Product and architecture (10) | Product, users, outage impact, entities, diagram | Fill in original course in `PRODUCT.md` |
| Source control (5) | Branch, reviewed PR, real comment, merge | PR URL and actual review |
| Containerisation (15) | Dockerfile, non-root user, Compose, image size | Successful build and measured size |
| CI/CD (15, required to pass) | Red then green `main` run, artifact and GHCR image | Actual Actions run URLs; green on main |
| IaC (15) | Terraform config, second `No changes` plan, destroy | Actual terminal output |
| High availability (15) | Two pods on separate nodes, continuous probe during deletion | Timed failover recording and measured gap |
| Kubernetes (15) | Deployment, Service, ConfigMap/Secret, probes, PVC, logs | Successful rollout and health response |
| Operations/docs/presentation (10) | Runbook, rollback, SPOFs, cost, teardown | Demo notes and evidence attachments |

## Troubleshooting notes

- If Compose cannot build, check Docker is running and that `backend/.dockerignore` and `backend/Dockerfile` are present.
- If the API exits immediately, check `MY_API_KEY` and `DATABASE_URL` are set; check PostgreSQL is healthy before running Alembic.
- If Kubernetes pods are in `ImagePullBackOff`, confirm both manifest image references match the image loaded into kind and set `imagePullPolicy: IfNotPresent`.
- If pods are in `Pending`, inspect `kubectl -n seomate describe pod <pod>` and `kubectl -n seomate get events --sort-by=.lastTimestamp`; the local cluster must have enough memory and its storage provisioner must create the PVC.
- If health checks fail, inspect pod logs, events and Service endpoints. Do not interpret `/health` success as proof that PostgreSQL or the external AI service is healthy.
