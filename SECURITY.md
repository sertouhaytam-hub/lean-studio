# Security policy

## Reporting a vulnerability

Please do not report security problems in public issues.

Report them privately through GitHub instead: open the repository's **Security** tab and choose **Report a vulnerability** ([direct link](https://github.com/sertouhaytam-hub/lean-studio/security/advisories/new)). Include what you found, how to reproduce it, and what an attacker could do with it.

You should get a first reply within a week. Fixes are released as soon as they are ready, and reporters are credited unless they prefer not to be.

## Supported versions

Security fixes go into the latest release and the `main` branch. Please update to the latest version before reporting.

## How Lean Studio handles data

Lean Studio is a static web app with no backend. Knowing where data goes helps you judge the risks:

- **Projects** are saved in the browser's local storage on your computer. Anyone who can use your browser profile can read them, and clearing site data deletes them. Export project files to back them up.
- **AI requests** are sent only when you ask an agent, and go straight from your browser to the model you chose: Anthropic's API for Claude, or a server on your own computer for a local model. The drawer shows what will be sent first. Text from your project is passed to models as data, not as instructions, and model suggestions change nothing until you press **Apply**.
- **API keys** are kept in memory and forgotten when the tab closes, unless you choose to remember them on this computer; they are then stored in the browser's local storage in plain text. Use a key with a spending limit, and do not remember it on a shared computer.
- **Never build a key into the app.** Lean Studio calls Anthropic directly from the browser, which suits personal use with your own key. If you host Lean Studio for other people, do not add a shared key to the code or to a build; each user should enter their own, or you should run a server-side proxy that keeps the key secret.
- **Saved visuals** are stored as SVG markup and displayed through image elements, so scripts inside them never run.
- **Local model servers** must allow Lean Studio's address (CORS). Allow only the addresses you use, not every origin.
