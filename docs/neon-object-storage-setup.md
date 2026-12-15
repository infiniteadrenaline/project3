# Neon Object Storage setup for storefront media

The storefront media uploader stores files in Neon Object Storage and stores only the resulting public URL in the restaurant's `storefront_content` JSON. Postgres does not receive the video bytes.

## 1. Create the bucket

In the Neon Console, open the project used by the production database, choose the production branch, and create a bucket named for example `storefront-media`.

Set its access level to **public_read** because customer pages need to load these images, GIFs and hero videos without a signed-in customer session.

Neon Object Storage is currently documented for the `aws-us-east-1`, `aws-us-east-2`, `aws-eu-central-1`, and `aws-ap-southeast-1` regions. The project must be in a supported region.

## 2. Create storage credentials

Create a Neon Object Storage credential with both `storage:read` and `storage:write` scopes. Keep the secret private; it is only used by the server to sign short-lived upload URLs.

Copy the branch storage endpoint and the credential's access key ID and secret.

## 3. Configure bucket CORS

Browser uploads use a presigned `PUT`. Neon handles CORS preflight requests. Buckets created through the Neon CLI or `neon.ts` receive a permissive default CORS rule; check the bucket's CORS configuration if uploads from the browser are blocked.

Allow the deployed storefront origin(s), method `PUT`, and header `Content-Type`. Prefer the exact production Vercel origin (plus a local development origin if needed) rather than a wildcard. Neon supports S3 `GetBucketCors` and `PutBucketCors` operations if you need to inspect or update the rule.

## 4. Add server environment variables

Add these to Vercel for the environments that use this bucket. Do not prefix them with `NEXT_PUBLIC_`.

```dotenv
NEON_STORAGE_ENDPOINT=https://<branch-id>.storage.<cell>.<region>.aws.neon.tech
NEON_STORAGE_BUCKET=storefront-media
NEON_STORAGE_REGION=eu-central-1
NEON_STORAGE_ACCESS_KEY_ID=<Neon token ID>
NEON_STORAGE_SECRET_ACCESS_KEY=<Neon S3 secret>
```

Use the exact endpoint and region shown by Neon for the branch connected to production. Redeploy after adding the variables.

## Upload behavior

- Maximum file size accepted by the app: 100 MB.
- Supported images: JPEG, PNG, WebP and GIF.
- Supported hero videos: MP4 and WebM.
- Upload URLs expire after 10 minutes.
- Files upload directly from the browser to Neon; the Next.js server only signs the request.
- The bucket must be public-read for the returned object URL to work on customer pages.
