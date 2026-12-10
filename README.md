# Online Notepad

A plain-text notepad built with TypeScript and Vite. Drafts auto-save to IndexedDB in the current browser. Use **Download .txt** or **Download PDF** to keep a copy outside the browser.

## Development

Use Node.js 22.12+ in the 22.x series or a newer supported release.

```sh
npm ci
npm run dev
```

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
