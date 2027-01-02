// One process per test file: bun's mock.module otherwise leaks between files.
const files = [...new Bun.Glob("{app,db,evals,lib,research}/**/*.test.ts").scanSync(".")];
const queue = [...files];
let failed = 0;
// Half of the processor's threads: with every file at once, slow tests run into bun's limit of 5 seconds.
await Promise.all(
  Array.from({ length: Math.ceil(navigator.hardwareConcurrency / 2) }, async () => {
    for (let file; (file = queue.shift()); ) {
      const run = Bun.spawn(["bun", "test", `./${file}`], { stdout: "pipe", stderr: "pipe" });
      const output = (await new Response(run.stdout).text()) + (await new Response(run.stderr).text());
      const ok = (await run.exited) === 0;
      console.log(ok ? `pass  ${file}` : `FAIL  ${file}\n${output}`);
      if (!ok) failed++;
    }
  }),
);
console.log(`${files.length - failed} of ${files.length} test files passed`);
process.exit(failed || !files.length ? 1 : 0);
