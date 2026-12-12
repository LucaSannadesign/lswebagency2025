# Search Console weekly monitoring

The workflow runs each Monday at 07:17 UTC (08:17 CET / 09:17 CEST) and on manual dispatch from main. It compares the latest two seven-day periods ending four days before execution, reads web search performance by site and page, and inspects every current sitemap URL. URL Inspection describes Google's indexed version, not a live test. Search Analytics is not a complete URL inventory. Missing API rows are not proof of zero clicks or non-indexing.

## One-time Google Cloud configuration (administrator)

Use a dedicated service account with no broad project roles and no service account keys. Enable the Search Console API, IAM Credentials API, Security Token Service API and IAM API in a Google Cloud project you control.

1. Create a service account such as gsc-monitor.
2. Create a dedicated workload identity pool and GitHub OIDC provider. Issuer: https://token.actions.githubusercontent.com. Attribute mapping: google.subject=assertion.sub, attribute.repository_id=assertion.repository_id.
3. Restrict the provider with this CEL condition (numeric IDs verified from GitHub):

       assertion.repository_owner_id == '21361752' &&
       assertion.repository_id == '929468027' &&
       assertion.ref == 'refs/heads/main' &&
       assertion.workflow_ref == 'LucaSannadesign/lswebagency2025/.github/workflows/gsc-weekly.yml@refs/heads/main' &&
       (assertion.event_name == 'schedule' || assertion.event_name == 'workflow_dispatch')

4. On the dedicated service account only, grant roles/iam.workloadIdentityUser to principalSet://iam.googleapis.com/projects/PROJECT_NUMBER/locations/global/workloadIdentityPools/POOL_ID/attribute.repository_id/929468027. Substitute the actual numeric project number and pool ID.
5. In Google Search Console, select the actual site property, then Settings > Users and permissions. Add the service-account email with Restricted permission first. If an endpoint is denied, verify the permission requirements before considering Full permission; do not grant Owner automatically. The workflow requests only webmasters.readonly.

Official references:
- https://docs.cloud.google.com/iam/docs/workload-identity-federation-with-deployment-pipelines
- https://developers.google.com/webmaster-tools/v1/how-tos/authorizing
- https://developers.google.com/webmaster-tools/v1/urlInspection.index/inspect

## GitHub configuration

In Settings > Secrets and variables > Actions > Variables, configure:
- GSC_WIF_PROVIDER: full resource name projects/PROJECT_NUMBER/locations/global/workloadIdentityPools/POOL_ID/providers/PROVIDER_ID.
- GSC_SERVICE_ACCOUNT: dedicated service account email.
- GSC_SITE: https://www.lswebagency.com/ (default) or sc-domain:lswebagency.com if that is the property actually granted.
- GSC_REPORT_CERT_PEM: public PEM certificate generated as below.

These are configuration values, not Google private keys or access tokens. Do not paste any private key, password, token or credential JSON into GitHub variables, chats, commits or logs.

## Private reports

This repository is public. Only an encrypted CMS artifact is uploaded, never plaintext metrics or inspection results. Generate a recipient certificate locally; the private key must remain under your control, ideally encrypted with a passphrase and backed up securely:

    umask 077
    openssl req -x509 -newkey rsa:3072 -sha256 -days 365 -subj '/CN=LS Web Agency GSC reports/' -keyout gsc-report-private.pem -out gsc-report-public.pem

Copy ONLY gsc-report-public.pem into GSC_REPORT_CERT_PEM. Keep both files outside the repository. Before expiry generate a replacement and keep old keys securely until old reports are no longer needed.

After configuration, run the workflow manually from main. Check both jobs, download the encrypted artifact and extract the ZIP. Decrypt locally:

    openssl cms -decrypt -binary -inform DER -in gsc-report.cms -recip gsc-report-public.pem -inkey gsc-report-private.pem -out gsc-report.json

Protect the decrypted JSON. Artifacts are retained 30 days. A missing configuration or denied access fails the collection job. Partial inspection results are identified in the encrypted report. Offline tests use only synthetic data and temporary keys. Until a real authenticated run succeeds, Google reporting is not operational. The existing technical SEO monitor remains independent.
