# Online Notepad

A plain-text notepad built with TypeScript and Vite. Drafts auto-save to IndexedDB in the current browser. Use **Download .txt** or **Download PDF** to keep a copy outside the browser.

## Development

Use Node.js 22.12+ in the 22.x series or a newer supported release.

```sh
npm ci
npm run dev
```

## Languages

- English uses the existing URLs. Each JSON file in `locales/` adds a language prefix, such as `/es/word-counter/`. Localized directories contain static `index.html` files. OpenLiteSpeed should serve directory indexes before any fallback rewrite.
- To add a language, copy `locales/es.json` to a language code such as `locales/it.json`. Set `language` to its native name, `flag` to a lowercase two-letter country code, and translate the values. Keep keys and page paths intact. Restart Vite after editing the catalogs.
- `messages` contains browser messages used by `t()`. `content` maps English template text and attributes to translations. Keep keys in sync with source edits. `pages` holds localized articles and guides. Each section starts with a heading followed by paragraphs. Tool metadata comes from the translated tool heading and introduction.
- Register new HTML entries in `vite.config.js` and add each page to all catalogs. Blog directories are discovered automatically.
- `npm run build` generates the language menu, canonical URLs, reciprocal hreflang links, manifests and `dist/sitemap.xml`. It checks translated interface strings, internal routes and language tags. Use `npm run preview` to inspect the production build.

## Deployment

GitHub Actions builds and deploys pushes to `main` to `/www/wwwroot/onlinenotepad.click/`. The workflow uploads assets first, publishes `index.html` last, and verifies the public HTTPS response. Older assets stay available to browsers with cached HTML.

1. On the server, grant a dedicated SSH user write access to the document root and its existing deployment files. Install `rsync` and add the deployment key's public half to that user's `authorized_keys`.
2. In the GitHub repository, open **Settings → Secrets and variables → Actions**. Set these repository values.

   | Kind | Name | Value |
   | --- | --- | --- |
   | Variable | `DEPLOY_HOST` | Origin SSH hostname or IPv4 address |
   | Variable | `DEPLOY_USER` | Server deployment username |
   | Variable | `DEPLOY_PORT` | SSH port, defaults to `22` |
   | Secret | `DEPLOY_SSH_KEY` | Dedicated unencrypted SSH private key |
   | Secret | `DEPLOY_KNOWN_HOSTS` | Verified SSH server public host key in OpenSSH known_hosts format |

   Confirm the host key from the server console. Use `hostname algorithm public-key` for port 22 or `[hostname]:port algorithm public-key` for a custom port, replacing `hostname` with the exact value of `DEPLOY_HOST`.
3. Push to `main` and check **Actions → Deploy to production**. You can also run the workflow manually from `main`.

## License

MIT

## Optional cloud notes on OpenLiteSpeed and aaPanel

- The build copies `server/notes.php` to `dist/notes.php`. Use PHP 8.1+ with PDO SQLite, HTTPS and a PHP handler for this site. Route POST requests to `/notes.php` unchanged. Exclude this endpoint from page caches. Allow 4 MiB request bodies at the web server, PHP and proxy.
- Create a private directory outside the web root, writable only by the site's PHP user (mode 0700). The default for this site's document root is `/www/wwwroot/.onlinenotepad-private`. Override with the PHP environment variable `NOTEPAD_DATA_DIR`. Include just that directory in this site's aaPanel open_basedir allowlist alongside the existing paths. Keep the directory outside rsync deployments.
- The database and schema initialize on first use. Schedule `php /www/wwwroot/onlinenotepad.click/notes.php purge` hourly in aaPanel under the PHP user with the same directory setting and PHP version. Expiry is enforced on every read and write. New uploads also remove expired records.
- The PHP endpoint stores encrypted content, hashed access tokens, revisions, expiry dates and hourly rate counters. The edit link contains a bearer token and a decryption secret. Owner deletion requires an additional token kept by the originating browser. Losing the browser data loses that control. Snapshots expire after 1 hour, 1 day or 7 days. Cloud documents expire after 90 days without edits.
- Each cloud document is independent of the original local draft. While open, clients poll for revisions and merge concurrent Yjs edits. Wait for Synced before closing. An offline client retries while open and can save a local copy. Only local notes are included in JSON backups.
- Defaults are 4 MiB per encrypted request, 1 GiB total payload storage, 120 creations and 256 MiB uploaded per source IP per hour. Monitor disk use including SQLite WAL overhead. Configure trusted client IP handling if behind a proxy. This SQLite backend targets a single server.
- For local development, Vite proxies `/notes.php` to a PHP server on `127.0.0.1:4183` serving the `server` directory. Set `NOTEPAD_DATA_DIR` to a private temporary directory. The browser suite (`npm test`) uses an isolated SQLite database and requires PHP with PDO SQLite and Playwright Chromium.
