# `@bloodnet/web` — BloodNet Web Application

React 19 + Vite 8 + Tailwind CSS v4 operational UI for BloodNet.

## Commands

- `pnpm --filter @bloodnet/web dev`
- `pnpm --filter @bloodnet/web build`
- `pnpm --filter @bloodnet/web typecheck`
- `pnpm --filter @bloodnet/web test`

## Notes

- Communicates with `../server` exclusively via `../../packages/api-client`.
- Clearly distinguishes actual historical consumption from simulated demo/predicted data.
