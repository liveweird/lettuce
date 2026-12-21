# Data encryption key rotation

How to replace `DATA_ENCRYPTION_KEY`, the key behind "Encryption at rest" in `security.md`. It covers
only that key: `JWT_SECRET` has no previous-key fallback, and changing it signs everyone out.

**Never just replace the key.** The old one has to travel along as `DATA_ENCRYPTION_KEY_PREVIOUS`
until the stored data is re-encrypted.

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

## Procedure (Kubernetes)

Prerequisite: the deployed manifest passes `DATA_ENCRYPTION_KEY_PREVIOUS` to the container.
`k8s/templates/app-deployment.yaml` does so since this runbook exists. For an older deployment,
render and apply the current template first; otherwise the Secret entry has no effect.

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

**Other deployments:** the same steps, with the two variables set wherever the environment comes
from. `docker-compose.yaml` passes both through from the shell or `.env`.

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
  About 1,200 rows took 1–4 s on a laptop (2026-12). If a rehearsal on a restored copy comes close,
  raise `startupProbe.failureThreshold` for the rotation; beyond 10 minutes, raise
  `KTOR_STARTUP_TIMEOUT_MILLIS` (600000) too.
- **A leaked key.** Rotation protects the live data only. Old backups still open with the old key, so
  delete them or treat their content as exposed.

Pinned by `KeyRotationBootTest` (whole boots over a database with data in every encrypted business
column) and the per-service rotation tests.
