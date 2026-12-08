import { createHash } from 'node:crypto';
import { copyFileSync, existsSync, mkdtempSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { load as parseYaml, JSON_SCHEMA } from 'js-yaml';
import path from 'node:path';
import remarkParse from 'remark-parse';
import { unified } from 'unified';

const vault = path.resolve(process.argv[2]);
const markdown = unified().use(remarkParse);
const blog = '40 Blog/';
const attachments = '90 Attachments/';
const legacyAttachments = attachments + 'Blog/';
const postDirectory = 'src/_posts';
const assetDirectory = 'src/assets/tistory';
const originalFolders = /^(00 Inbox|10 Projects|20 Knowledge|30 Courses)\//;
const extension = /\.(?:png|jpe?g|gif|webp|avif|svg|pdf|mp[34]|webm|wav)$/i;
const wiki = /(!?)\[\[([^\n]*?)\]\](?!\])/g;
const blockId = /(?:^|\s)\^([a-zA-Z0-9-]+)[ \t]*$/;
const pathKey = value => value.normalize('NFC');
const plain = node => node.value ?? node.children?.map(plain).join('') ?? '';
const escapeLabel = value => value.replace(/[\\\[\]<>|*_]/g, '\\$&');
const files = new Map();
const short = new Map();
const notes = new Map();
const sources = new Map();
const assets = new Map();
const picked = new Map();
const ignoredLinks = new Set();
const readJson = file => JSON.parse(readFileSync(file, 'utf8'));
const { posts: formerPosts } = readJson('migration/report.json');
const { posts: assignments } = readJson('migration/categories.json');
const formerAssets = readJson('migration/assets.json');
const formerByPath = new Map(formerPosts.map(post => [pathKey(assignments[post.id].vaultNote), post]));
const formerBySource = new Map(formerPosts.map(post => [post.source, post]));
const categories = readJson('src/_data/categories.json').sort((a, b) => b.vaultPath.length - a.vaultPath.length);
const localDate = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Seoul' });

function categoryFor(name) {
  const relative = name.slice(blog.length);
  return categories.find(category => relative.startsWith(category.vaultPath + '/'))?.id ?? '';
}

function destination(name, note) {
  if (name === blog + 'about.md') return { permalink: '/about/' };
  const category = categoryFor(name);
  if (note.meta.type === 'index' || path.posix.basename(name) === 'index.md') {
    return { permalink: category ? '/categories/' + category + '/' : '/' };
  }
  const sourceText = [note.body, sources.get(note.source)?.body].join('\n');
  const credit = /^- \[Tistory 원문\]\((https:\/\/myinfosub\.tistory\.com\/\d+)\)[ \t]*$/m.exec(sourceText)?.[1];
  const former = formerByPath.get(name) ?? formerBySource.get(credit);
  if (former) {
    return { former, category, permalink: former.local, file: former.date.slice(0, 10) + '-tistory-' + former.id + '.md' };
  }
  const fileDate = statSync(path.join(vault, files.get(name)));
  const date = String(note.meta.created ?? localDate.format(fileDate.birthtimeMs > 0 ? fileDate.birthtime : fileDate.mtime));
  const timestamp = new Date(date);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || Number.isNaN(timestamp.valueOf()) || timestamp.toISOString().slice(0, 10) !== date) {
    throw new Error(name + ': created 날짜는 YYYY-MM-DD여야 합니다.');
  }
  const stem = path.posix.basename(name, '.md').toLowerCase().replace(/[^\p{L}\p{M}\p{N}]+/gu, '-').replace(/^-|-$/g, '');
  const slug = [...stem].slice(0, 48).join('') || 'note';
  const id = createHash('sha256').update(name).digest('hex').slice(0, 12);
  const permalink = '/posts/' + [category, slug + '-' + id].filter(Boolean).join('/') + '/';
  return { category, date, permalink, file: date + '-obsidian-' + id + '.md' };
}

function scan(dir = '') {
  for (const entry of readdirSync(path.join(vault, dir), { withFileTypes: true })) {
    if (entry.name.startsWith('.')) continue;
    const name = path.posix.join(dir, entry.name);
    if (entry.isDirectory()) scan(name);
    if (!entry.isFile()) continue;
    const key = pathKey(name);
    if (files.has(key)) throw new Error('Duplicate Vault path: ' + key);
    files.set(key, name);
    const base = path.posix.basename(key);
    short.set(base, short.has(base) ? null : key);
  }
}

function resolveFile(mention, from, allowShort = true) {
  const name = pathKey(mention);
  const locations = name.startsWith('/') ? [name.slice(1)] : name.startsWith('.')
    ? [path.posix.join(path.posix.dirname(from), name)]
    : [name, path.posix.join(path.posix.dirname(from), name)];
  for (const candidate of locations) {
    if (files.has(candidate)) return candidate;
    if (files.has(candidate + '.md')) return candidate + '.md';
  }
  if (allowShort && !name.includes('/')) return short.get(name) || short.get(name + '.md');
}

function readNote(name) {
  const raw = readFileSync(path.join(vault, files.get(name)), 'utf8').replace(/\r\n/g, '\n');
  const header = /^---\n([\s\S]*?)\n---(?:\n|$)/.exec(raw);
  if (!header) return { meta: {}, body: raw };
  return { meta: parseYaml(header[1], { schema: JSON_SCHEMA }) ?? {}, body: raw.slice(header[0].length) };
}

function linkedNote(value, from) {
  const match = typeof value === 'string' && /^\[\[([^\]|#]+)(?:\|[^\]]+)?\]\]$/.exec(value);
  if (!match) throw new Error(from + ': publish 속성에 노트 위키링크가 필요합니다.');
  const target = resolveFile(match[1], from);
  if (!target?.endsWith('.md')) throw new Error(from + ': publish 링크를 찾을 수 없습니다.');
  return target;
}

function decode(value) {
  try { return decodeURIComponent(value); } catch { return value; }
}

const encodePath = value => value.split('/').map(part => encodeURIComponent(part).replace(/[()]/g, char => char === '(' ? '%28' : '%29')).join('/');
const headingId = value => value.toLowerCase().replace(/[^\p{L}\p{M}\p{N}\p{Pc}\- \t]/gu, '').replace(/[ \t]/g, '-');

function visit(node, fn) {
  fn(node);
  for (const child of node.children ?? []) visit(child, fn);
}

function editsToText(body, edits) {
  for (const { start, end, value } of edits.sort((a, b) => b.start - a.start)) {
    body = body.slice(0, start) + value + body.slice(end);
  }
  return body;
}

function offset(node) {
  return [node.position.start.offset, node.position.end.offset];
}

function removeComments(body) {
  const protectedRanges = [];
  visit(markdown.parse(body), node => {
    if (node.type === 'code' || node.type === 'inlineCode') protectedRanges.push(offset(node));
  });
  const edits = [];
  for (const match of body.matchAll(/%%/g)) {
    if (protectedRanges.some(([start, end]) => match.index >= start && match.index < end) && !edits.at(-1)?.open) continue;
    if (edits.at(-1)?.open) {
      edits.at(-1).end = match.index + 2;
      edits.at(-1).open = false;
    } else {
      edits.push({ start: match.index, end: body.length, value: '', open: true });
    }
  }
  return editsToText(body, edits);
}

function selectSection(body, fragment, from) {
  if (!fragment) return body;
  const nodes = markdown.parse(body).children;
  if (fragment[0] === '^') {
    const matches = [];
    for (const [index, node] of nodes.entries()) {
      if (node.type === 'code') continue;
      const [start, end] = offset(node);
      const value = body.slice(start, end);
      if (blockId.exec(value)?.[1] !== fragment.slice(1)) continue;
      const preceding = value.replace(blockId, '').trimEnd();
      matches.push(preceding || (index ? body.slice(...offset(nodes[index - 1])) : ''));
    }
    if (matches.length === 1 && matches[0]) return matches[0];
  } else {
    const titles = fragment.split('#').map(heading => pathKey(heading.trim()));
    const stack = [];
    const matches = [];
    for (const [index, node] of nodes.entries()) {
      if (node.type !== 'heading') continue;
      while (stack.at(-1)?.depth >= node.depth) stack.pop();
      stack.push({ depth: node.depth, title: pathKey(plain(node).trim()) });
      if (stack.slice(-titles.length).map(part => part.title).join('#') === titles.join('#')) matches.push(index);
    }
    if (matches.length === 1) {
      const index = matches[0];
      const next = nodes.slice(index + 1).find(node => node.type === 'heading' && node.depth <= nodes[index].depth);
      return body.slice(offset(nodes[index])[0], next ? offset(next)[0] : body.length);
    }
  }
  throw new Error(from + ': 절 또는 블록을 하나로 특정할 수 없습니다: ' + fragment);
}

function assetLink(target, page) {
  if ((!target.startsWith(attachments) && !target.startsWith(blog)) || !extension.test(target)) {
    throw new Error(page + ': 첨부는 ' + attachments + ' 또는 ' + blog + ' 아래에 두세요: ' + target);
  }
  const legacy = target.startsWith(legacyAttachments);
  const folder = legacy ? legacyAttachments : target.startsWith(attachments) ? attachments : blog;
  const relative = target.slice(folder.length);
  const output = legacy && Object.hasOwn(formerAssets, relative) ? formerAssets[relative] : relative;
  if (!assets.has(target) && [...assets.values()].includes(output)) {
    throw new Error(page + ': 첨부 주소가 겹칩니다: ' + output);
  }
  assets.set(target, output);
  return '/assets/tistory/' + encodePath(output);
}

function exportTarget(mention, fragment, label, embed, from, page) {
  const target = mention ? resolveFile(mention, from) : from;
  if (target && !target.endsWith('.md')) {
    const url = assetLink(target, page);
    return (embed && !/\.(?:pdf|mp[34]|webm|wav)$/i.test(target) ? '!' : '') +
      '[' + escapeLabel(label || path.posix.basename(target)) + '](' + url + (fragment ? '#' + encodeURIComponent(fragment) : '') + ')';
  }
  if (embed) {
    const source = notes.get(page).source;
    if (!target || !originalFolders.test(target) || (source && target !== source)) {
      throw new Error(page + ': 공개본에서 원문으로 직접 연결한 노트만 불러올 수 있습니다: ' + mention);
    }
    const original = sources.get(target) ?? readNote(target);
    return '\n\n' + render(selectSection(removeComments(original.body), fragment, target), target, page).trim() + '\n\n';
  }
  const publicPage = notes.has(target) ? target : picked.get(target);
  const display = escapeLabel(label || path.posix.basename((mention || fragment).replace(/\.md$/, '')));
  if (!publicPage) {
    ignoredLinks.add(from + ' -> ' + mention);
    return display;
  }
  const id = fragment.startsWith('^') ? fragment.slice(1) : headingId(fragment.split('#').at(-1));
  const anchor = id ? '#' + encodeURIComponent(id) : '';
  const url = (!mention && publicPage === page ? '' : encodePath(notes.get(publicPage).permalink)) + anchor;
  return '[' + display + '](' + url + ')';
}

function render(body, from, page, allowEmbed = false) {
  const edits = [];
  const protectedRanges = [];
  visit(markdown.parse(body), node => {
    if (['code', 'inlineCode', 'html', 'link', 'image', 'definition'].includes(node.type)) {
      const [start, end] = offset(node);
      protectedRanges.push([start, end]);
      if (!['link', 'image', 'definition'].includes(node.type) || /^[a-z][a-z0-9+.-]*:|^\/\//i.test(node.url)) return;
      if (node.type === 'definition') throw new Error(from + ': 로컬 참고 링크를 인라인 링크로 작성하세요: ' + node.url);
      if (node.type === 'link' && !node.url) return;
      const separator = node.url.indexOf('#');
      const mention = decode(separator < 0 ? node.url : node.url.slice(0, separator));
      const fragment = separator < 0 ? '' : decode(node.url.slice(separator + 1));
      if (node.type === 'image' && !resolveFile(mention, from)) throw new Error(from + ': 이미지를 찾을 수 없습니다: ' + mention);
      edits.push({ start, end, value: exportTarget(mention, fragment, node.alt ?? plain(node), node.type === 'image', from, page) });
    }
  });
  for (const match of body.matchAll(wiki)) {
    const start = match.index;
    const end = start + match[0].length;
    if (protectedRanges.some(([a, b]) => start < b && end > a)) continue;
    const [target, ...labels] = match[2].replace(/\\\|/g, '|').split('|');
    const [mention, ...fragments] = target.trim().split('#');
    if (match[1] && !allowEmbed && !extension.test(mention)) {
      throw new Error(from + ': 원문에 중첩된 노트 임베드는 공개본으로 옮겨 주세요: ' + mention);
    }
    const value = exportTarget(mention, fragments.join('#'), labels.join('|'), Boolean(match[1]), from, page);
    edits.push({ start, end, value });
  }
  for (const match of body.matchAll(/(?:^[ \t]*|[ \t]+)\^([a-zA-Z0-9-]+)[ \t]*$/gm)) {
    if (protectedRanges.some(([a, b]) => match.index >= a && match.index < b)) continue;
    edits.push({ start: match.index, end: match.index + match[0].length, value: '<span id="' + match[1] + '"></span>' });
  }
  return editsToText(body, edits);
}

readdirSync(path.join(vault, blog));
scan();
for (const name of [...files.keys()].sort()) {
  if (!name.startsWith(blog) || !name.endsWith('.md')) continue;
  const note = readNote(name);
  if (note.meta.status != null && note.meta.status !== 'complete') continue;
  notes.set(name, note);
  if (!note.meta.publish) continue;
  const source = linkedNote(note.meta.publish, name);
  if (!originalFolders.test(source)) {
    throw new Error(name + ': 원문은 Inbox·Projects·Knowledge·Courses에 있어야 합니다.');
  }
  const original = readNote(source);
  if (linkedNote(original.meta.publish, source) !== name) throw new Error(name + ': 원문과 공개본의 publish 링크가 일치하지 않습니다.');
  if (sources.has(source)) throw new Error(name + ': 이 원문은 다른 공개본에 연결되어 있습니다.');
  sources.set(source, original);
  picked.set(source, name);
  note.source = source;
}
const urls = new Set();
for (const [name, note] of notes) {
  Object.assign(note, destination(name, note));
  if (!note.file) continue;
  if (urls.has(note.permalink)) throw new Error('같은 주소를 사용하는 공개 글이 있습니다: ' + name);
  urls.add(note.permalink);
}

mkdirSync('.cache', { recursive: true });
const lock = '.cache/blog-export.lock';
mkdirSync(lock);
const temporary = mkdtempSync(path.join(lock, 'snapshot-'));
function prepare(name) {
  const file = path.join(temporary, name);
  mkdirSync(path.dirname(file), { recursive: true });
  return file;
}

let keepBackup = false;
try {
  for (const directory of [postDirectory, assetDirectory]) mkdirSync(path.join(temporary, directory), { recursive: true });
  for (const [name, note] of notes) {
    if (!note.file) continue;
    const publicBody = removeComments(note.body);
    const publicFirst = markdown.parse(publicBody).children[0];
    const body = render(publicBody, name, name, true).trim();
    const nodes = markdown.parse(body).children;
    const first = nodes[0];
    const title = first?.type === 'heading' && first.depth === 1 ? plain(first) : path.posix.basename(name, '.md');
    const article = first?.type === 'heading' && first.depth === 1 ? body.slice(offset(first)[1]).trimStart() : body;
    const fields = {
      title: publicFirst?.type === 'heading' && publicFirst.depth === 1 ? title : note.former?.title ?? title,
      date: note.former?.date ?? note.date,
      category: note.category,
      permalink: note.permalink,
      description: plain(nodes.find(node => node.type === 'paragraph') ?? {}).replace(/\s+/g, ' ').trim().slice(0, 155),
      ...(note.former ? { source: note.former.source, originalCategory: note.former.originalCategory } : {}),
    };
    const frontmatter = Object.entries(fields).map(([key, value]) => key + ': ' + JSON.stringify(value)).join('\n');
    writeFileSync(prepare(path.join(postDirectory, note.file)), '---\n' + frontmatter + '\n---\n\n' + article + '\n');
  }
  for (const [source, target] of assets) copyFileSync(path.join(vault, files.get(source)), prepare(path.join(assetDirectory, target)));

  const moves = [postDirectory, assetDirectory].map((directory, index) => ({
    directory, backup: path.join(temporary, 'previous-' + index), installed: false,
  }));
  try {
    for (const move of moves) {
      if (existsSync(move.directory)) renameSync(move.directory, move.backup);
      renameSync(path.join(temporary, move.directory), move.directory);
      move.installed = true;
    }
  } catch (error) {
    keepBackup = true;
    for (const move of moves.reverse()) {
      if (move.installed) rmSync(move.directory, { recursive: true });
      if (existsSync(move.backup)) renameSync(move.backup, move.directory);
    }
    keepBackup = false;
    throw error;
  }
} finally {
  if (!keepBackup) rmSync(lock, { recursive: true, force: true });
}
console.log('Exported ' + urls.size + ' posts and ' + assets.size + ' attachments for Jekyll.');
if (ignoredLinks.size) console.log('Rendered ' + ignoredLinks.size + ' links without a public target as plain text.');
