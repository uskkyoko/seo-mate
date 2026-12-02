# SEOMate runbook

## Deploy

1. Install Docker, kind, kubectl and Terraform. From `terraform/`, run `terraform init` then `terraform apply`; approve the local cluster creation. A second `terraform plan` should report no changes.
2. In the repository root, set `MY_API_KEY` and `POSTGRES_PASSWORD` in your shell. Build and load the image: `docker build -t seomate:local ./backend` then `kind load docker-image seomate:local --name seomate`.
3. Change the Deployment image in `k8s/namespace.yaml` to `seomate:local` and set its pull policy to `IfNotPresent`. Replace the example secret values with your runtime values without saving the populated manifest. Apply with `kubectl apply -f k8s/namespace.yaml`.
4. Check `kubectl -n seomate get pods,svc,pvc`, then open `http://localhost:8000/health`.

For Compose development from the repository root, use `docker compose --env-file backend/.env run --rm app alembic upgrade head`, then `docker compose --env-file backend/.env up --build`. This passes the backend environment file to Compose without copying it into the image.

## Roll back

Use `kubectl -n seomate rollout history deployment/seomate`, then `kubectl -n seomate rollout undo deployment/seomate`. Confirm with `kubectl -n seomate rollout status deployment/seomate` and repeat the health request.

## First checks when service fails

1. `kubectl -n seomate get pods,svc,endpoints,pvc` — scheduling, readiness and endpoint availability.
2. `kubectl -n seomate describe pod <pod>` and `kubectl -n seomate logs deployment/seomate --all-pods=true` — probe failures, image errors and application logs.
3. `kubectl -n seomate get events --sort-by=.lastTimestamp` and inspect PostgreSQL pod/PVC; check that required Secret keys exist and the database is reachable.

## Failover demonstration

In one terminal, repeatedly request `/health` and record timestamps/status; in another, delete an API pod (`kubectl -n seomate delete pod <api-pod>`) or drain one worker (`kubectl drain <kind-worker-name> --ignore-daemonsets --delete-emptydir-data`). Show requests continue, record any gap, and restore the node with `kubectl uncordon <kind-worker-name>`. Capture terminal output or a recording. Do not claim zero interruption without measuring it.

## Teardown

From `terraform/`, run `terraform destroy` and save the complete output. This removes the local kind cluster and its local persistent data.
