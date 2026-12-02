# GPT Image for Activepieces

Create a GPT Image task and retrieve the **same task ID** through Ace Data Cloud. The Piece has two actions: **Create GPT Image task** and **Get GPT Image task**. Submission returns an ID; the image is ready only after the lookup reports `succeeded`.

**Distribution:** Install `@acedatacloud/piece-gpt-image` (this source targets `0.1.7`; check npm for the published version) as a custom Piece in your Activepieces instance. A public npm package does not automatically enter the shared Activepieces catalog. [中文指南](README.zh-CN.md)

## Install and connect

In Activepieces 0.92.2+, open **Platform Admin → Catalogue → Pieces → Install Piece → NPM Registry**. Enter `@acedatacloud/piece-gpt-image` and the published version (this release targets `0.1.7`), then install it. Search for **GPT Image** when adding a flow action. Confirm the GPT Image icon and both actions.

1. Register or sign in at [Ace Data Cloud Applications](https://platform.acedata.cloud/console/applications?utm_source=opensource&utm_medium=referral&utm_campaign=evergreen). The page prepares your **General Application** card automatically. If the card has no key, select **Create API Key** first.
2. Use the **General Application** card and confirm your account has **GPT Image** access. A General key can access the services your account is entitled to use; a service-specific key is limited to that service.
3. Click the copy button beside **API KEY** on the application card, or choose **Manage Keys → Create** to create a separate key named `Activepieces GPT Image`. Set expiry and usage limits as needed. If you restrict **Allowed APIs**, include both `/openai/images/generations` and `/openai/tasks`, then copy the key.
4. Create an Activepieces connection and enter only the API key, without `Bearer `. A `platform-...` management token is not a generation API key. Keep the key in the connection, never in a flow export. Check current [pricing](https://platform.acedata.cloud/models?utm_source=opensource&utm_medium=referral&utm_campaign=evergreen) before generation. If the General Application balance is low, click **Top Up** on that card.

## First flow

1. Add **Create GPT Image task**. The **Model** and **Quality** dropdowns read the current public image-generation API catalog. Choose an exact model, including any supported compatibility alias. The model, size, and image-count defaults remain `gpt-image-2`, `1024x1024`, and `1`. Quality is optional with no preset: leave it empty to omit the field and let the API use the selected model’s default.
2. Run creation **once** and save its `task_id`. The action uses `callback_url` to submit asynchronously and has no HTTP retry. If a timeout or 5xx occurs, inspect [request history](https://platform.acedata.cloud/console/usages?utm_source=opensource&utm_medium=referral&utm_campaign=evergreen) before submitting again: the task may already exist.
3. Add **Get GPT Image task**. Map its **Task ID** from the creation output. Query this same ID until `status=succeeded` or `failed`. Pending media is never returned as final output.
4. Open a URL from `media_urls` only after `success=true`. The lookup can alternatively use a trace ID if the original request supplied a custom trace ID and its task ID was lost. This creation action does not set a custom trace ID.

The [credential-free quickstart flow](https://raw.githubusercontent.com/AceDataCloud/GPTImageActivepieces/main/examples/gpt-image-quickstart.json) imports with both connections empty and the task-ID mapping intact. Add your own connection before running it. Its creation action has automatic retries disabled.

The validation snapshot contains 24 model IDs and eight quality values; the dropdowns read the current catalog when refreshed. DALL-E 2 quality choices are limited to `standard`; DALL-E 3 to `standard` or `hd`, with image count `1`. An explicit unsupported DALL-E quality is rejected before submission. Other models have their own limits; consult the current API descriptions. Image count is 1–10 and each successful image can incur a charge. `size` accepts `auto` or `WIDTHxHEIGHT`. A task lookup does not create or bill another image.

Catalog lookup is anonymous and sends no connection, prompt or API key. If metadata is unavailable, the dropdown shows an explicit error instead of a partial fallback list; refresh it to retry. Existing saved flows continue using their stored model IDs and explicit quality values without a catalog lookup during execution; an unsupported explicit DALL-E quality must be corrected or cleared. The quickstart leaves quality unset so changing its model does not carry a GPT-specific quality value. This Piece implements generation and task lookup; it does not yet expose an image-editing action.

Earlier validation in an isolated Activepieces CE 0.92.2 instance accepted the build archive and ran **Get GPT Image task** against an existing completed task. The flow returned `succeeded` and one final image URL. The creation action has not been used to submit a new paid image in this validation.

## Troubleshoot

| Result | Action |
| --- | --- |
| 401 or 403 | Check the API key, GPT Image access, and Allowed APIs for both paths. |
| 400 | Check the prompt, model, `WIDTHxHEIGHT` size, and image count. |
| `pending` | Wait and query the same task ID. Do not rerun creation. |
| 429 | Reduce concurrency and wait; do not automatically retry paid creation. |
| Creation timeout or 5xx | Inspect request history before another submission. |
| `failed` or missing task | Check the task or trace ID and retention window. |

The Piece sends chosen inputs and the API key only to `https://api.acedata.cloud`. It returns final media URLs and removes internal routing fields from task results. [Source](https://github.com/AceDataCloud/GPTImageActivepieces) · [Support](https://github.com/AceDataCloud/GPTImageActivepieces/issues) · dev@acedata.cloud.

Generation and task requests verify HTTPS certificates and stay on `api.acedata.cloud`. Public catalog reads use the fixed `platform.acedata.cloud` API schema endpoint without authentication, verify certificates, and do not follow redirects. Transport failures and HTTP errors are not retried automatically; inspect request history before resubmitting a creation. The Piece does not provide its own proxy setting.

## Visual setup references

![Copy a key or open Manage Keys: real redacted Ace console](docs/screenshots/get-api-key-en.png)
![Create a dedicated key: real redacted Ace console](docs/screenshots/create-api-key-en.png)
![Official Activepieces generic installation dialog](docs/screenshots/install-piece.png)

References reused on 2026-10-18; [fixed sources and limits](docs/screenshots/onboarding-source.json). The installation picture is an official generic reference, not proof this Piece is in the shared catalog. After administrator installation, search the service name, select **GPT Image** from the installed `@acedatacloud/piece-gpt-image` package, and keep the raw API key in the action connection. Source PR, immutable npm release, official shared-catalog acceptance and first use are separate stages.
