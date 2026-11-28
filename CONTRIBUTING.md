# Contributing to Lean Studio

Thank you for helping improve Lean Studio. Bug reports, ideas, documentation fixes and code are all welcome.

## Ways to help

- **Report a bug** or **suggest a feature** with the issue forms. A small CSV that shows the problem helps a lot; remove anything confidential first.
- **Build a planned tool.** Catalog entries marked *Planned* (Gage R&R, Box-Cox, Tukey comparisons, stepwise regression and others) describe what they need. Comment on or open an issue first so work is not duplicated.
- **Improve the documentation** in `README.md` and `docs/`.

Please report security problems privately, as described in [SECURITY.md](SECURITY.md), not in a public issue.

## Development setup

You need Node.js 20 or later and npm.

```bash
git clone https://github.com/sertouhaytam-hub/lean-studio.git
cd lean-studio
npm install
npm run dev
```

[docs/DEVELOPMENT.md](docs/DEVELOPMENT.md) explains the architecture, how to add analysis and visual tools, and the design system.

## Making a change

1. Fork the repository and create a branch from `main` with a short descriptive name, such as `fix-capability-rounding` or `add-gage-rr`.
2. Keep each pull request focused on one change. Separate refactors from behaviour changes.
3. Before opening the pull request, run:

   ```bash
   npm run typecheck
   npm test
   npm run build
   ```

4. If you changed the interface, check it in the browser at a wide and a narrow window size, check keyboard focus, and add before-and-after screenshots to the pull request.
5. If you added, removed or upgraded a runtime dependency, run `npm run licenses` and commit the updated `THIRD_PARTY_LICENSES.md`.
6. Open the pull request and describe what changed and why. Continuous integration runs the same checks.

## Guidelines

- **Statistics**: keep calculations in `src/stats` as plain functions, and add tests with reference values from a published example or from R. Say in a comment which method or convention you follow (for example, the quartile rule).
- **Tools** return a `Report`. Explain bad input with a `StatsError` in plain language that tells the user what to change.
- **Interface**: use the design tokens in `src/styles/app.css` and the shared components in `src/components/ui.tsx` and `icons.tsx`. Don't add a UI or chart library without discussing it in an issue first.
- **Accessibility**: every control needs a visible label or an accessible name, a visible focus state and 4.5:1 text contrast. Never show a status by colour alone.
- **Text in the app**: write plain, short sentences for engineers on the shop floor. Name buttons after what they do.
- **TypeScript** runs in strict mode; avoid `any` and leave the code free of unused variables.
- **Commit messages**: a short summary in the imperative mood ("Add Gage R&R crossed"), and a body when the reason is not obvious.

## Licence

By contributing, you agree that your contributions are licensed under the project's [MIT License](LICENSE).

## Code of conduct

This project follows a [code of conduct](CODE_OF_CONDUCT.md). By taking part, you agree to uphold it.
