# Rebuttal

Clips your debates (mic + desktop audio), transcribes both sides locally, and coaches you on fallacies.

## Run it
1. Install Node.js (nodejs.org, LTS).
2. In this folder: `npm install` then `npm start`.
3. Paste an Anthropic API key in the app (only needed for the Analyze button).

## Make an installer you can share
`npm run build` -> installer appears in `dist/` (.exe on Windows, .dmg on Mac).

Desktop audio capture works on Windows. Mac support is best-effort (macOS 13+).
Clips save to Documents/Rebuttal.
