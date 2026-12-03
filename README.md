# Online Notepad

A plain-text notepad built with TypeScript and Vite. Drafts auto-save to IndexedDB in the current browser. Use **Download .txt** to keep a copy outside the browser.

## Development

Use Node.js 22.12+ in the 22.x series or a newer supported release.

```sh
npm ci
npm run dev
```

## Deployment

Run `npm run build`, then upload the contents of `dist/` to the aaPanel site's document root. OpenLiteSpeed serves the files over HTTPS.

## License

MIT
