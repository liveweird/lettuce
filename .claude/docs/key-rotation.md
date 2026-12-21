# Data encryption key rotation

How to replace `DATA_ENCRYPTION_KEY`, the key behind "Encryption at rest" in `security.md`. The
application's other secrets are simpler; see "Rotating the other secrets" at the end.

**Never just replace the key.** The old one has to travel along as `DATA_ENCRYPTION_KEY_PREVIOUS`
until the stored data is re-encrypted.

## When to rotate

- The key may have leaked: it was in a log, a ticket, a chat, or on a lost machine, or someone who
  knew it has left.
- Your security policy asks for a regular change.
- A deployment has to move off a committed demo key before it runs in production mode.

Plan a maintenance window. The application is down from the restart until the re-encryption ends.

## How it works

- New values are always encrypted with `DATA_ENCRYPTION_KEY`. Reads try it first, then
  `DATA_ENCRYPTION_KEY_PREVIOUS`.
- While the previous key is set, the boot re-encrypts every value that is not yet under the current
  key, before the application accepts traffic. Each service commits on its own, so an interrupted
  boot leaves some features under the new key and the rest under the old one. Both stay readable;
  boot again with the same two keys and the rotation continues with the remaining features.
- A row that opens with neither key stops the boot (`Key rotation stopped: …`).
- Without a previous key, the boot checks the current key against the oldest and the newest stored
  value of each encrypted column and refuses to start on a mismatch, in every mode. It is a sample:
  it catches a wrong key, not a single stray row in the middle. SSO sign-out tokens are not checked;
  they expire on their own.

## Checklist

| Step | State of the two variables | Proof before going on |
|---|---|---|
| A. Prepare the deployment | current = old | The app runs v4.26.1 or later, and its environment includes `DATA_ENCRYPTION_KEY_PREVIOUS` |
| B. Rehearse | current = old | A restored copy completed the rotation, and you know how long it took |
| 1. Back up | current = old | The dump exists, and the old key is in the escrow |
| 2. Generate | current = old | The new key is in the escrow |
| 3–4. Switch and restart | current = **new**, previous = **old** | – |
| 5. Verify | current = new, previous = old | Log line `key rotation complete`, encrypted pages open |
| 6. Retire | current = new, previous **removed** | The app starts, encrypted pages open |
| 7. Keep | – | The old key stays in the escrow until its last backup is gone |

## Preparation

Do both well before the maintenance window. Neither changes a key.

### A. Prepare the deployment

The application must run **v4.26.1 or later**: older versions stop a rotation after 10 seconds and
lack the startup check. The deployed manifest must also pass `DATA_ENCRYPTION_KEY_PREVIOUS` to the
container; without that, setting it in the Secret has no effect. Check a Kubernetes deployment:

```bash
kubectl get deployment app -o jsonpath='{.spec.template.spec.containers[0].env[*].name}' \
  | tr ' ' '\n' | grep DATA_ENCRYPTION
# DATA_ENCRYPTION_KEY
# DATA_ENCRYPTION_KEY_PREVIOUS
# DATA_ENCRYPTION_VERIFY_EXISTING
```

If `DATA_ENCRYPTION_KEY_PREVIOUS` is missing, render the current template with the digest of the
release you run, review the difference, and apply it. Never apply the template file itself.

```bash
IMAGE_REF=registry.example/organization/lettuce@sha256:<verified digest, v4.26.1 or later>
scripts/render-app-deployment.sh "$IMAGE_REF" > release-app-deployment.yaml
kubectl diff -f release-app-deployment.yaml
kubectl apply -f release-app-deployment.yaml && kubectl rollout status deployment/app
```

Read the `kubectl diff` output before applying: settings changed only in the cluster or in your own
copy, such as `MAIL_TRANSPORT`, go back to the template's values. Carry them over first. Then run the
check again.

With Compose, use the `docker-compose.yaml` of v4.26.1 or later, which passes the variable through.

### B. Rehearse on a restored backup

A rehearsal proves that the key you hold opens every row, and shows how long the outage will be.

1. Restore a recent backup into an isolated database, following `backup-and-restore.md` up to
   "Encryption and application readiness".
2. Start the application image from step A against that copy only, with the environment described
   there and these two keys:
   - `DATA_ENCRYPTION_KEY`: a throwaway key from `openssl rand -hex 32`, not the one you will use for
     real
   - `DATA_ENCRYPTION_KEY_PREVIOUS`: the key in use today
3. Read the result from the log:

   ```bash
   docker logs "$RESTORE_APP" 2>&1 | grep -E 'Bootstrap:|Key rotation stopped|Application started in'
   ```

   - `Bootstrap: key rotation complete` means the rotation works on your data.
   - `Application started in N seconds` is the time to plan for. Allow more in the cluster, where the
     pod may get less CPU. If it comes near 150 seconds, see "Limits" before going on.
   - `Key rotation stopped` means some rows use a third key. Solve that now, see "When startup
     refuses".
4. Clean up as `backup-and-restore.md` describes. The copy holds real personal data.

## Procedure (Kubernetes)

Complete the preparation above first.

1. **Back up** the database (`backup-and-restore.md`). Store the current key and the new one in the
   key escrow, never beside the dump.
2. **Generate the new key** into a file only you can read:

   ```bash
   umask 077
   KEYS="$(mktemp -d)"
   openssl rand -hex 32 | tr -d '\n' > "$KEYS/new"
   kubectl get secret lettuce-secrets -o jsonpath='{.data.DATA_ENCRYPTION_KEY}' | base64 -d > "$KEYS/old"
   wc -c "$KEYS/new" "$KEYS/old"   # 64 each
   ```

   Copy `$KEYS/new` to the escrow **before** going on. Losing it after step 4 loses the data.
3. **Set both keys** in one change:

   ```bash
   jq -n --rawfile new "$KEYS/new" --rawfile old "$KEYS/old" \
     '{stringData: {DATA_ENCRYPTION_KEY: $new, DATA_ENCRYPTION_KEY_PREVIOUS: $old}}' > "$KEYS/patch.json"
   kubectl patch secret lettuce-secrets --patch-file "$KEYS/patch.json"
   ```
4. **Restart.** Expect a short outage. No instance with only the old key may keep running: it cannot
   read re-encrypted rows and would write new ones under the old key. The template's single replica
   with `Recreate` guarantees that; with any other setup, scale to zero first.

   ```bash
   kubectl rollout restart deployment/app && kubectl rollout status deployment/app
   ```
5. **Verify.** The log must show `Bootstrap: key rotation complete`, after one
   `Bootstrap: re-encrypted N … row(s) at rest` line per feature that had rows to convert. Without
   the first line, the previous key did not reach the application. Then open a feedback, a 1:1 and a
   performance review.

   ```bash
   kubectl logs deployment/app | grep 'Bootstrap:'
   # Bootstrap: re-encrypted 199 feedback row(s) at rest
   # Bootstrap: re-encrypted 565 1:1 meeting row(s) at rest
   # …
   # Bootstrap: key rotation complete — all stored data is under DATA_ENCRYPTION_KEY. …
   ```
6. **Retire the old key:** remove it from the Secret, restart, and open the same pages again. This
   boot runs the startup check with the new key alone and logs no rotation lines.

   ```bash
   kubectl patch secret lettuce-secrets --type=json \
     -p '[{"op": "remove", "path": "/data/DATA_ENCRYPTION_KEY_PREVIOUS"}]'
   kubectl rollout restart deployment/app && kubectl rollout status deployment/app
   rm -r "$KEYS"
   ```
7. **Keep the old key in escrow** for as long as any backup made with it exists. To restore such a
   backup, start with the current key plus that old key as the previous one.

One previous key is supported, so finish a rotation before starting the next.

## Procedure (Docker Compose)

Complete the preparation above first. `docker-compose.yaml` passes both variables through from the shell or from a git-ignored `.env` file
beside it. A `docker-compose.override.yaml` that sets them wins over both, so check for one first.

1. Back up the database, and note the key in use. Without a `.env` or an override, that is the demo
   key in `docker-compose.yaml`.
2. Generate the new key with `openssl rand -hex 32` and store it in the escrow.
3. Put both keys in `.env` and restrict the file with `chmod 600 .env`:

   ```bash
   DATA_ENCRYPTION_KEY=<new key>
   DATA_ENCRYPTION_KEY_PREVIOUS=<old key>
   ```
4. Recreate the container. A plain `docker compose restart` keeps the old environment.

   ```bash
   docker compose up -d app
   ```
5. Verify with `docker logs lettuce-app 2>&1 | grep 'Bootstrap:'`: expect the lines shown in step 5
   above. Then open a feedback, a 1:1 and a performance review.
6. Delete the `DATA_ENCRYPTION_KEY_PREVIOUS` line from `.env`, run `docker compose up -d app` again,
   and open the same pages. `DATA_ENCRYPTION_KEY` has to stay in `.env`: without it, Compose falls
   back to the demo key and the application refuses to start.

**Any other deployment:** the same steps, with the two variables set wherever its environment comes
from.

## Rolling back

After step 4 the old key alone no longer opens the data. Roll back by rotating in the other
direction: `DATA_ENCRYPTION_KEY` = old, `DATA_ENCRYPTION_KEY_PREVIOUS` = new, restart.

## When startup refuses

- **`DATA_ENCRYPTION_KEY does not decrypt the data already stored in …`** The key was changed without
  the procedure, or it is the wrong key. Nothing is lost while the old key exists: set it as
  `DATA_ENCRYPTION_KEY_PREVIOUS` and start again, or restore the right key.
- **`Key rotation stopped: …`** Some rows were written under a third key. Find it (usually a key tried
  briefly in between) and rotate with that one as the previous key.
- **The key is lost for good.** `DATA_ENCRYPTION_VERIFY_EXISTING=false` starts the application without
  the check (in Kubernetes, a key of the `lettuce-config` ConfigMap). Every value under the lost key
  stays unreadable and keeps answering 500. A later rotation stops at those values, with no opt-out:
  delete or replace them in the database first.
- **Local development.** The Compose stack and `:server:run` have different committed demo keys, so
  each refuses a database the other has written to. Start `:server:run` with the
  `DATA_ENCRYPTION_KEY` value from `docker-compose.yaml`.

## Limits

- **Large databases.** The re-encryption must finish within the startup probe (about 150 s in the
  template). A killed boot keeps the features already finished and repeats only the one it was in.
  About 1,200 rows took 1–4 s on a laptop (2026-12). If the rehearsal (preparation step B) comes close,
  raise `startupProbe.failureThreshold` for the rotation; beyond 10 minutes, raise
  `KTOR_STARTUP_TIMEOUT_MILLIS` (600000) too.
- **A leaked key.** Rotation protects the live data only. Old backups still open with the old key, so
  delete them or treat their content as exposed.

Pinned by `KeyRotationBootTest` (whole boots over a database with data in every encrypted business
column) and the per-service rotation tests.

## Rotating the other secrets

None of these encrypts stored data, so each is replaced in one step, with no previous value. Change
the Secret entry, then run `kubectl rollout restart deployment/app`.

| Secret | How to rotate | Effect besides the restart |
|---|---|---|
| `JWT_SECRET` | New value from `openssl rand -hex 32`, restart | Everyone has to sign in again; an SSO sign-in in progress fails once |
| `POSTGRES_PASSWORD` | Change it in the database first (`\password lettuce` in `psql`), then in the Secret, then restart. Changing only the Secret does nothing to an existing database | New connections fail between the two steps |
| `SMTP_PASSWORD` | Create the new one at the mail provider, update the Secret, restart, then revoke the old one | None if the old one stays valid until the restart |
| `SSO_CLIENT_SECRET` | Add a second client secret in Okta, update the Secret, restart, test a sign-in, then remove the old one | None if both are valid during the change |
| `TEAMS_APP_SECRET` | Add a second client secret on the Entra app registration, update the Secret, restart, then delete the old one | None if both are valid during the change |
| Integration API keys | In the app: create a new client, switch the consumer to its key, revoke the old client | None if the consumer switches first |

`ADMIN_INITIAL_PASSWORD` is not a rotation tool. It applies only while the seeded administrator still
has the default password; later, change the password in the application.
