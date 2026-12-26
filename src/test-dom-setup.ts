// React.lazy imports are transformed on demand in each Vitest worker. The DOM
// library's default one second can expire while a cold editor chunk is loading.
// Keep the regular test timeout and assertions. Skip React setup in Node suites.
if (typeof document !== "undefined") {
  const { configure } = await import("@testing-library/react");
  configure({ asyncUtilTimeout: 3000 });
}
