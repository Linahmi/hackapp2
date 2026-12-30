// One process per test file: bun's mock.module otherwise leaks between files.
const files = [...new Bun.Glob("{app,db,evals,lib,research}/**/*.test.ts").scanSync(".")];
const failed = (
  await Promise.all(
    files.map(async (file) => {
      const run = Bun.spawn(["bun", "test", `./${file}`], { stdout: "pipe", stderr: "pipe" });
      const output = (await new Response(run.stdout).text()) + (await new Response(run.stderr).text());
      const ok = (await run.exited) === 0;
      console.log(ok ? `pass  ${file}` : `FAIL  ${file}\n${output}`);
      return !ok;
    }),
  )
).filter(Boolean).length;
console.log(`${files.length - failed} of ${files.length} test files passed`);
process.exit(failed || !files.length ? 1 : 0);
