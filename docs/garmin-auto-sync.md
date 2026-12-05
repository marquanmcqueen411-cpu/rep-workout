# Garmin auto-sync (personal build)

A GitHub Action (`.github/workflows/garmin-sync.yml`, script `scripts/garmin-sync.mjs`) reads Garmin's **Personal API** twice a day
(5:17 AM and 7:17 PM Pacific) and writes `garmin.json` into the private "Rep sync" gist. Forge pulls that file after its normal
sync and merges it with the same code as the Garmin file import. Typed values always win; differences show up in Settings → Garmin → Review.
The tester build never does this (`FEATURES.garminAuto = false`).

## Repo secrets (Settings → Secrets and variables → Actions → New repository secret)

| Name | Holds | Required |
|---|---|---|
| `GARMIN_PERSONAL_API_KEY` | The key from Garmin Connect (below) | yes |
| `FORGE_GIST_TOKEN` | A GitHub token that can read and write the "Rep sync" gist. A **classic** personal access token with only the `gist` scope is preferred ("Forge Garmin sync"). A fine-grained token with Gists: Read and write also works, but it cannot list gists, so `FORGE_GIST_ID` is then required. | yes |
| `FORGE_GIST_ID` | The id of the "Rep sync" gist. Required for a fine-grained token; optional for a classic token (the job can find the gist by name). | recommended |

Use a separate token from the one on the phones so either can be revoked on its own. The token must belong to the same GitHub account that owns the "Rep sync" gist.
Fine-grained tokens do not send an `X-OAuth-Scopes` header; that absence is normal and does not mean the token has no permissions.

## Garmin Personal API key (official docs only)

Garmin documents the key only on **Garmin Connect Web**; there is no documented phone-app path.
Sources: https://developer.garmin.com/gc-developer-program/personal/personal-faq/ · https://developer.garmin.com/gc-developer-program/personal/personal-api/

1. Sign in to Garmin Connect on the web (connect.garmin.com — a phone browser works) and open the Personal API Key page, linked from Garmin's FAQ: https://connect.garmin.com/app/settings/personalApiToken
2. Choose **Create Key**, read and accept the terms.
3. Choose how long the key should last: 30 days, 90 days, 180 days or one year.
4. Choose **Create**. The key is shown **once** — copy it right away, then choose **Done**. A lost key can't be shown again: delete it and create a new one.
5. Hand it over through the secure form (never paste it in chat or commit it).

Renewal: Garmin emails about a week before the key expires. Create a new key the same way (deleting the old one revokes it and its tokens), then replace the `GARMIN_PERSONAL_API_KEY` secret. Forge shows "Garmin turned the key down" in Settings when it has expired.

## Things to know

- The repo is public, so Action logs are public. The job prints one status word (`Garmin sync ok` / the failure code) and never any Garmin data, key or token.
- GitHub switches off scheduled workflows in a public repo after 60 days without repo activity (commits, etc.). Gist writes don't count. If Settings says "Garmin hasn't synced in a while", re-enable it under the Actions tab.
- A failed run turns the Action red, and GitHub emails the repo owner.
- Garmin tokens last 24 h and have no refresh; the job exchanges the key for a fresh token on every run.
