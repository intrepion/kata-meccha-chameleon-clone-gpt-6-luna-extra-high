# Authored game coverage

From the repository root with Node.js 24:

```sh
npm ci --prefix coverage-tools --ignore-scripts
npm run --prefix coverage-tools report
```

The report covers all authored game runtime in `game.ts` and `movement.ts`. It includes untouched lines and branches in the denominator and does not enforce a percentage threshold. Generated JavaScript, vendored Three.js, and tests are not counted.

The fixture executes both complete runtime scripts with real vendored Three.js scene objects and ray tests. It supplies deterministic input, timing, DOM, canvas and render boundaries. It does not launch a browser or test GPU output, and it does not replace the shipped tests.
