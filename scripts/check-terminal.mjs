import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createFilesystem, resolvePath, parseCommand, completeCommand, runCommand, routeForPath } from '../src/assets/terminal.js';

const posts = JSON.parse(await readFile('_site/search.json', 'utf8'));
const categories = JSON.parse(await readFile('src/_data/categories.json', 'utf8'));
const state = createFilesystem(posts, categories);
const topics = categories.filter(category => !category.id.includes('/'));
const sample = createFilesystem([{
  title: 'OP-TEE 사용법', text: 'OP-TEE', categoryId: 'development/embedded', url: '/posts/tistory/147/',
}], categories);
assert.equal(state.files.size, posts.length);
assert.equal(runCommand('ls', state).lines.length, topics.length + 1 + posts.filter(post => !post.categoryId).length);
assert.equal(state.directories.size, categories.length);
assert.deepEqual(runCommand('ls', state).lines.slice(0,topics.length).map(line=>line.text), topics.map(c=>c.id + '/'));
assert.deepEqual(routeForPath('/', state), { cwd: '/', command: 'ls' });
assert.deepEqual(routeForPath('/categories/security/pwnable/', state), { cwd: '/security/pwnable', command: 'ls' });
assert.deepEqual(routeForPath('/posts/tistory/147/', sample), { cwd: '/development/embedded', command: 'open "/development/embedded/OP-TEE 사용법.md"' });
assert.deepEqual(routeForPath('/about/', state), { cwd: '/', command: 'open /about.txt' });
assert.equal(routeForPath('/unknown/', state), null);
for (const file of state.files.values()) {
  const route = routeForPath(file.url, state);
  assert.equal(route.cwd, '/' + file.categoryId);
  assert.deepEqual(parseCommand(route.command), ['open', file.path]);
  assert.equal(runCommand(route.command, state).location, file.url);
}
for (const category of categories) {
  const listing = runCommand('ls /' + category.id, state).lines;
  const children = categories.filter(c => c.id.startsWith(category.id + '/') && c.id.split('/').length === category.id.split('/').length + 1);
  const entries = children.length + posts.filter(post => post.categoryId === category.id).length;
  assert.equal(listing.length, entries || 1);
  if (!entries) assert.match(listing[0].text, /아직 기록/);
  for (const child of children) {
    const row = listing.find(line=>line.command===`ls /${child.id}`);
    const count = posts.filter(p=>p.categoryId===child.id || p.categoryId.startsWith(child.id + '/')).length;
    assert.equal(row.detail, `${child.name} · ${count}개의 기록`);
  }
}
const korean = createFilesystem([{ title: '소유권', categoryId: '', url: '/posts/소유권/' }], categories);
assert.equal(routeForPath('/posts/%EC%86%8C%EC%9C%A0%EA%B6%8C/', korean).command, 'open /소유권.md');
assert(runCommand('ls', korean).lines.some(line => line.command === 'open /소유권.md'));
assert.equal(completeCommand('open 소', korean).value, 'open 소유권.md ');
const special = createFilesystem(['/posts/first/', '/posts/second/'].map(url => ({
  title: '7/13 "목표"와 \'계획\'', categoryId: 'study-logs', url,
})), categories);
const specialRows = runCommand('ls /study-logs', special).lines.filter(row => row.text.endsWith('.md'));
assert.deepEqual(specialRows.map(row => row.text), ['7／13 "목표"와 \'계획\'.md', '7／13 "목표"와 \'계획\' (2).md']);
assert.deepEqual(specialRows.map(row => runCommand(row.command, special).location), ['/posts/first/', '/posts/second/']);
assert.deepEqual(parseCommand('grep "hello world" /development'), ['grep', 'hello world', '/development']);
assert.throws(() => parseCommand('grep "unclosed'), /따옴표/);
assert.equal(resolvePath('../../../../security', '/development/embedded'), '/security');
assert.equal(resolvePath('~/security/pwnable'), '/security/pwnable');
assert.equal(completeCommand('he', state).value, 'help ');
assert.equal(completeCommand('ho', state).value, 'home ');
assert.equal(completeCommand('tr', state).value, 'tree ');
assert.equal(completeCommand('cd dev', state).value, 'cd development/');
assert.equal(completeCommand('cd security/p', state).value, 'cd security/pwnable/');
assert.equal(completeCommand('cd development/e', state).value, 'cd development/embedded/');
assert.equal(completeCommand('cat /development/embedded/OP', sample).value, 'cat "/development/embedded/OP-TEE 사용법.md" ');
assert.equal(completeCommand('cat "/development/embedded/OP-TEE 사', sample).value, 'cat "/development/embedded/OP-TEE 사용법.md" ');
assert(!completeCommand('cd security/',state).candidates.some(candidate=>candidate.includes('.md')));
assert.equal(runCommand('tree /', state).lines.length, categories.length + 1);
assert.equal(runCommand('tree /security', state).lines.length, categories.filter(c=>c.id.startsWith('security/')).length + 1);
assert.throws(() => runCommand('tree /missing',state), /사용법/);
runCommand('cd development/embedded', state);
assert.equal(runCommand('pwd', state).lines[0].text, '/development/embedded');
runCommand('cd development/embedded', sample);
assert.equal(runCommand('cat tistory-147.md', sample).read.url, '/posts/tistory/147/');
assert.equal(runCommand('open "OP-TEE 사용법.md"', sample).location, '/posts/tistory/147/');
assert.equal(runCommand('open "OP-TEE 사용법.md"', sample).mode, 'rich');
const textView = runCommand('cat "OP-TEE 사용법.md"', sample);
assert.equal(textView.mode, 'text');
assert.equal(textView.lines.at(-1).command, 'open "/development/embedded/OP-TEE 사용법.md"');
assert.equal(runCommand('about', state).read.url, '/about/');
assert.equal(runCommand('cat /about.txt', state).read.url, '/about/');
assert.match(runCommand('grep OP-TEE /development', sample).lines[0].text, /^1개의/);
const grepFile = runCommand('grep OP-TEE "OP-TEE 사용법.md"', sample);
assert.equal(grepFile.lines.length, 2);
assert.equal(grepFile.lines[1].command, 'open "/development/embedded/OP-TEE 사용법.md"');
assert.match(runCommand('grep "no-such-query-9908"', state).lines[0].text, /^0개의/);
runCommand('cd ..',state);
assert.equal(state.cwd,'/development');
assert.equal(completeCommand('cd e',state).value,'cd embedded/');
runCommand('cd -', state);
assert.equal(state.cwd, '/development/embedded');
const empty = createFilesystem([], categories);
runCommand('cd security/fuzzing', empty);
assert.match(runCommand('ls', empty).lines[0].text, /아직 기록/);
assert.throws(() => runCommand('cd missing', state), /찾을 수 없습니다/);
assert.equal(state.cwd, '/development/embedded');
assert.throws(() => runCommand('cat /etc/passwd', state), /파일을 찾을 수 없습니다/);
assert.throws(() => runCommand('cat /development', state), /디렉터리입니다/);
assert.throws(() => runCommand('cat', state), /사용법/);
assert.throws(() => runCommand('<img src=x onerror=alert(1)>', state), /command not found/);
assert.equal(runCommand('clear', state).clear, true);
assert(runCommand('help', state).lines.some(line => line.command === 'ls development'));
assert.equal(runCommand('whoami', state).lines[0].text, 'guest');
state.history = ['ls', 'cd development/embedded', 'history'];
assert.match(runCommand('history', state).lines[0].text, /3  history/);
assert.throws(() => runCommand('home extra', state), /사용법: home/);
const home = runCommand('home', state);
assert.equal(home.home, true);
assert.equal(home.location, '/');
assert.equal(state.cwd, '/');
assert.equal(state.previous, '/development/embedded');
assert.deepEqual(home.lines, runCommand('ls /', state).lines);
assert.deepEqual(state.history, ['ls', 'cd development/embedded', 'history']);
assert.match(runCommand('help', state).lines[1].text, /home\s+처음 화면/);
console.log(`PASS: nested terminal paths, tree, commands, subtree search, completion, invalid input and ${state.files.size} real post mappings.`);
