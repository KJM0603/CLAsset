// 임시 저장소에서만 스테이징한다. 실제 작업 트리와 Git 인덱스는 건드리지 않는다.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import {
  mkdtempSync,
  mkdirSync,
  readFileSync,
  writeFileSync,
  copyFileSync,
  symlinkSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const front = fileURLToPath(new URL('../', import.meta.url));
const root = resolve(front, '..');
const fixture = mkdtempSync(join(tmpdir(), 'classet-hooks-'));
const run = (command, args, expected = 0) => {
  const result = spawnSync(command, args, { cwd: fixture, encoding: 'utf8' });
  assert.equal(
    result.status,
    expected,
    `${command} ${args.join(' ')}\n${result.stdout}\n${result.stderr}`,
  );
  return result.stdout;
};
const git = (...args) => run('git', args);
const put = (path, contents) => writeFileSync(join(fixture, path), contents);
mkdirSync(join(fixture, 'Front/src'), { recursive: true });
mkdirSync(join(fixture, '.husky'), { recursive: true });
for (const name of ['package.json', 'commitlint.config.js'])
  copyFileSync(join(root, name), join(fixture, name));
for (const name of [
  'package.json',
  'eslint.config.mjs',
  '.prettierrc.json',
  '.prettierignore',
]) {
  copyFileSync(join(front, name), join(fixture, 'Front', name));
}
for (const name of ['pre-commit', 'commit-msg'])
  copyFileSync(join(root, '.husky', name), join(fixture, '.husky', name));
symlinkSync(
  join(root, 'node_modules'),
  join(fixture, 'node_modules'),
  'junction',
);
symlinkSync(
  join(front, 'node_modules'),
  join(fixture, 'Front/node_modules'),
  'junction',
);
put('.gitignore', 'node_modules/\n');
put('Front/src/sample.ts', "export const label = 'initial';\n");
git('init', '-q');
git('config', 'user.name', 'Hook verification');
git('config', 'user.email', 'hooks@example.invalid');
git('config', 'core.autocrlf', 'false');
git('add', '.');
git('commit', '--no-verify', '-qm', 'fixture baseline');
run(process.execPath, [join(root, 'node_modules/husky/bin.js')]);

put('Front/src/sample.ts', 'export const label="staged"\n');
git('add', 'Front/src/sample.ts');
put('Front/src/sample.ts', 'export const label="staged"\n// unstaged note\n');
git('commit', '-qm', 'chore(S15P21A607-29): 훅 검증');
assert.equal(
  git('show', 'HEAD:Front/src/sample.ts').trim(),
  "export const label = 'staged';",
);
assert.match(
  readFileSync(join(fixture, 'Front/src/sample.ts'), 'utf8'),
  /unstaged note/,
);

put(
  'Front/src/sample.ts',
  'const unused = 1;\nexport const label = "invalid";\n',
);
git('add', 'Front/src/sample.ts');
run('git', ['commit', '-qm', 'chore(S15P21A607-29): 실패 검사'], 1);
put('Front/src/sample.ts', "export const label = 'valid';\n");
git('add', 'Front/src/sample.ts');
run('git', ['commit', '-qm', 'invalid message'], 1);
git('commit', '-qm', 'chore(S15P21A607-29): 정상 검사');

mkdirSync(join(fixture, 'Front/local-only'), { recursive: true });
put('Front/local-only/ignored.ts', 'not valid typescript !!!');
put('team.md', 'Shared documentation\n');
git('add', 'Front/local-only/ignored.ts', 'team.md');
git('commit', '-qm', 'docs(S15P21A607-29): 제외 경로 검사');
assert.equal(
  git('show', 'HEAD:Front/local-only/ignored.ts'),
  'not valid typescript !!!',
);
process.stdout.write(
  `PASS: formatting, partial staging, lint rejection, commitlint, excluded files\nFixture retained: ${fixture}\n`,
);
