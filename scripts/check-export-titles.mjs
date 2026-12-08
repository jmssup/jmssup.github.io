import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { load as parseYaml, JSON_SCHEMA } from 'js-yaml';

const temporary = mkdtempSync(path.join(tmpdir(), 'blog-title-check-'));
const write = (file, body) => {
  const target = path.join(temporary, file);
  mkdirSync(path.dirname(target), { recursive: true });
  writeFileSync(target, body);
};
const cases = [
  { name: 'OS 개요', heading: '%% 비공개 메모 %%\n# OS 개요', title: 'OS 개요', id: 54, formerTitle: '운영체제 개요' },
  { name: '제목 없는 공개본', heading: '', title: '기존 Tistory 제목', id: 55, formerTitle: '기존 Tistory 제목' },
  { name: '신규 글', heading: '# 새 **공개** 제목', title: '새 공개 제목' },
  { name: '원문 제목 사용', heading: '', title: '원문 제목' },
];

try {
  const posts = cases.filter(note => note.id).map(note => ({
    id: note.id, title: note.formerTitle, date: '2025-08-10T21:51:03+09:00',
    source: 'https://myinfosub.tistory.com/' + note.id,
    local: '/posts/tistory/' + note.id + '/', originalCategory: 'Security/System',
  }));
  write('migration/report.json', JSON.stringify({ posts }));
  write('migration/categories.json', JSON.stringify({ posts: Object.fromEntries(posts.map(post => [post.id, {
    // The renamed note must still match its Tistory source, despite the old path.
    vaultNote: '40 Blog/CS/System/' + (post.id === 54 ? '운영체제 개요' : '제목 없는 공개본') + '.md',
  }])) }));
  write('migration/assets.json', '{}');
  write('src/_data/categories.json', JSON.stringify([{ id: 'cs/system', vaultPath: 'CS/System' }]));
  mkdirSync(path.join(temporary, 'src/assets'), { recursive: true });
  for (const note of cases) {
    const publicPath = '40 Blog/CS/System/' + note.name;
    const sourcePath = '20 Knowledge/CS/System/' + note.name;
    note.body = '# 원문 제목\n\n본문은 그대로 유지합니다.\n' +
      (note.id ? '\n- [Tistory 원문](https://myinfosub.tistory.com/' + note.id + ')\n' : '');
    write(publicPath + '.md', '---\ncreated: 2026-12-08\nstatus: complete\npublish: ' +
      JSON.stringify('[[' + sourcePath + ']]') + '\n---\n' + note.heading + '\n\n![[' + sourcePath + ']]\n');
    write(sourcePath + '.md', '---\npublish: ' + JSON.stringify('[[' + publicPath + ']]') + '\n---\n' + note.body);
  }
  write('40 Blog/CS/System/파일명 제목.md', '---\ncreated: 2026-12-08\n---\n일반 본문입니다.\n');

  execFileSync(process.execPath, [fileURLToPath(new URL('./export-blog.mjs', import.meta.url)), temporary], {
    cwd: temporary, encoding: 'utf8',
  });
  const exported = readdirSync(path.join(temporary, 'src/_posts')).map(file => {
    const text = readFileSync(path.join(temporary, 'src/_posts', file), 'utf8');
    const header = /^---\n([\s\S]*?)\n---\n\n/.exec(text);
    return { meta: parseYaml(header[1], { schema: JSON_SCHEMA }), body: text.slice(header[0].length) };
  });
  assert.equal(exported.length, cases.length + 1);
  for (const note of cases) {
    const actual = exported.find(post => post.meta.title === note.title);
    assert(actual, 'Wrong exported title: ' + note.name);
    assert.equal(actual.meta.category, 'cs/system');
    assert.equal(actual.body, note.heading ? note.body : note.body.replace(/^# 원문 제목\n\n/, ''));
    if (note.id) {
      const former = posts.find(post => post.id === note.id);
      assert.equal(actual.meta.date, former.date);
      assert.equal(actual.meta.permalink, former.local);
      assert.equal(actual.meta.source, former.source);
      assert.equal(actual.meta.originalCategory, former.originalCategory);
    } else assert.equal(actual.meta.date, '2026-12-08');
  }
  assert(exported.some(post => post.meta.title === '파일명 제목'));
  console.log('PASS: public H1 overrides legacy titles; embedded H1, filename fallbacks, article bodies and original metadata are preserved.');
} finally {
  rmSync(temporary, { recursive: true, force: true });
}
