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
