# Single sign-on through the stub identity provider

- **Spec**: [tests/sso.spec.ts](../tests/sso.spec.ts)
- **Actors**: fresh SSO identities, fresh password accounts, and the seeded administrator
- **Owns** (exclusive server-side state): its marker-named throwaway accounts; each is deleted
- **Since**: opt-in OIDC SSO

*These scenarios run only through `npm run test:sso`. That command owns a disposable development
stack with `e2e/compose.sso.yaml`; the ordinary suite skips the file. Because that stack is torn
down with `down -v` afterwards, residue left behind by a scenario that fails midway (throwaway
accounts, stub-provider sessions) is inert: it never reaches the shared dev database.*

## Scenario: a new email signs in through SSO onto its deep link, without a password

1. A visitor opens the protected Goals deep link and chooses **Sign in with Okta**.
2. They enter a fresh identity at the test provider and continue.
   - *Expected*: Lettuce creates the account, restores Goals, and offers no password-change action.
3. After provider-aware logout, the administrator opens the account details, finds it marked **SSO**, and deletes it.

## Scenario: an SSO sign-in links to a password account and password fallback still works

1. The administrator creates a regular account, then its matching email signs in with Okta.
   - *Expected*: the existing account is linked and still offers **Change password**.
2. After logout, the generated password still signs the account in.
3. The administrator sees its **SSO** marker on the account details and deletes it.

## Scenario: an administrator unlinks a passwordless SSO account and its next SSO sign-in links it again

1. A fresh identity signs in once, creating a passwordless SSO account.
2. The administrator chooses **Unlink SSO identity** and confirms the passwordless warning.
   - *Expected*: the SSO controls disappear while the passwordless warning made the consequence clear before confirmation.
3. The same identity signs in through Okta again.
   - *Expected*: email matching links the account again; the administrator sees the SSO marker and deletes it.

## Scenario: provider logout ends the remembered provider session

1. A fresh identity signs in, then only Lettuce's local browser session is cleared.
2. **Sign in with Okta** completes silently, proving the provider session remains.
3. The user logs out through Lettuce, opens the protected Goals deep link, and chooses Okta again.
   - *Expected*: the provider asks for an identity again; cancelling returns a clear message to `/login`.
4. The user retries sign-in and reaches the original Goals deep link.
5. The administrator deletes the throwaway account.

## Scenario: accounts with an additional role or Lettuce MFA are refused SSO

1. The administrator creates two password accounts, grants one the Admin role and enables Lettuce MFA on the other.
2. Each matching identity attempts **Sign in with Okta**.
   - *Expected*: both return to `/login` with the not-allowed message and no Lettuce session.
3. The administrator removes both throwaway accounts through the API cleanup path.

## Not covered here (and why)

- A real Okta tenant: deployment discovery, credentials, HTTPS, and tenant policy remain a manual integration check.
- Broken signatures, nonce/state/PKCE failures, expired codes, code replay, and unlink authorization conflicts: server protocol tests can exercise these deterministically without weakening the happy-path stub.
