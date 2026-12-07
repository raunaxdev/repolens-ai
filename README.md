# RepoLens AI

Repository intelligence for public GitHub repositories. RepoLens indexes a bounded set of source and configuration files, resolves local imports, answers questions with file citations, and reviews GitHub pull request diffs.

## Requirements

- Node.js 20+
- A Google Gemini API key for summaries, repository Q&A, and pull request audits
- Optional GitHub personal access token to increase API rate limits

## Run locally

```powershell
npm install
Copy-Item .env.example .env.local
npm run dev
```

Set `GEMINI_API_KEY` and, optionally, `GITHUB_TOKEN` in `.env.local`. These variables are only read by server routes and must not use a `NEXT_PUBLIC_` prefix. Restart the Next.js server after configuration. Open [http://localhost:3000](http://localhost:3000).

## Features

- **Repository analysis:** Validates public GitHub URLs, fetches metadata and the repository tree, then indexes up to 25 relevant files.
- **Architecture graph:** Resolves relative imports among indexed files and displays the dependency graph with file details.
- **Grounded Q&A:** Ranks the indexed file context for a question and returns Gemini output with validated citations.
- **PR auditor:** Accepts a public GitHub pull request URL or raw git diff and reports breaking changes, security risks, and fixes.

All three AI workflows use `gemini-3.8-flash` with `gemini-3.5-flash-lite` as a request-error fallback. Both requests retain the workflow's structured JSON output schema.

The app does not persist analyzed source files. Repository context stays in the browser between requests and is sent to Gemini when AI analysis is requested. See the [Privacy Policy](/privacy), [Terms of Use](/terms), and [Documentation](/docs).

## Validation

```powershell
npm run lint
npm run build
```
