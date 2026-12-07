/**
 * Deploy the 四象限 site to GitHub Pages through the REST API.
 * Token comes from GH_TOKEN; the repository is created if it does not exist.
 */
import { readFileSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const TOKEN = process.env.GH_TOKEN;
const REPO_NAME = process.env.GH_REPO || 'four-quadrant';
const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..');
const API = 'https://api.github.com';

if (!TOKEN) {
  console.error('missing GH_TOKEN');
  process.exit(2);
}

const headers = {
  Authorization: `Bearer ${TOKEN}`,
  Accept: 'application/vnd.github+json',
  'X-GitHub-Api-Version': '2022-11-28',
  'User-Agent': 'fourquad-deploy'
};

async function api(method, urlPath, body) {
  const res = await fetch(API + urlPath, {
    method,
    headers: { ...headers, ...(body ? { 'Content-Type': 'application/json' } : {}) },
    body: body ? JSON.stringify(body) : undefined
  });
  const text = await res.text();
  let data = null;
  try { data = text ? JSON.parse(text) : null; } catch { data = { raw: text }; }
  return { status: res.status, data };
}

function walk(dir, base = '') {
  const out = [];
  for (const name of readdirSync(dir)) {
    if (name === '.preview' || name === 'node_modules' || name.startsWith('.')) continue;
    const full = path.join(dir, name);
    const rel = base ? base + '/' + name : name;
    const st = statSync(full);
    if (st.isDirectory()) out.push(...walk(full, rel));
    else out.push({ rel, full, size: st.size });
  }
  return out;
}

async function main() {
  const me = await api('GET', '/user');
  if (me.status !== 200) {
    console.error('token rejected:', me.status, me.data && me.data.message);
    process.exit(3);
  }
  const login = me.data.login;
  console.log('token owner:', login);

  let repo = await api('GET', `/repos/${login}/${REPO_NAME}`);
  if (repo.status === 404) {
    console.log('repo not found, creating…');
    const created = await api('POST', '/user/repos', {
      name: REPO_NAME,
      private: false,
      auto_init: false,
      description: '四象限 · 时间管理 — 一个用艾森豪威尔矩阵管理待办的手机网页'
    });
    if (created.status >= 300) {
      console.error('could not create repo:', created.status, created.data && created.data.message);
      const list = await api('GET', '/user/repos?per_page=100&sort=updated');
      if (list.status === 200) {
        console.log('repos this token can see:');
        list.data.forEach((r) => console.log('  -', r.full_name, r.private ? '(private)' : ''));
      }
      process.exit(4);
    }
    repo = created;
  } else if (repo.status !== 200) {
    console.error('repo lookup failed:', repo.status, repo.data && repo.data.message);
    process.exit(4);
  }

  const full = `${login}/${REPO_NAME}`;
  const branch = repo.data.default_branch || 'main';
  console.log('repo:', full, 'branch:', branch, 'private:', repo.data.private);

  if (repo.data.private) {
    console.log('WARNING: repo is private — GitHub Pages needs a paid plan for private repos.');
  }

  const files = walk(ROOT).filter((f) => !/\.(zip)$/i.test(f.rel));
  console.log('files to upload:', files.length);

  let okCount = 0;
  for (const file of files) {
    const buf = readFileSync(file.full);
    const content = buf.toString('base64');
    // find existing file (for updates we need its blob sha)
    const existing = await api('GET', `/repos/${full}/contents/${encodeURI(file.rel)}?ref=${branch}`);
    const payload = {
      message: `四象限 · 时间管理 — 上传 ${file.rel}`,
      content,
      branch,
      committer: { name: login, email: `${login}@users.noreply.github.com` }
    };
    if (existing.status === 200 && existing.data && existing.data.sha) payload.sha = existing.data.sha;

    const put = await api('PUT', `/repos/${full}/contents/${encodeURI(file.rel)}`, payload);
    if (put.status === 200 || put.status === 201) {
      okCount++;
      console.log(`  ${existing.status === 200 ? 'updated' : 'created'}  ${file.rel} (${file.size}B)`);
    } else {
      console.error(`  FAILED ${file.rel}: ${put.status} ${put.data && put.data.message}`);
    }
  }
  console.log(`uploaded ${okCount}/${files.length}`);

  // enable GitHub Pages
  const pages = await api('POST', `/repos/${full}/pages`, {
    source: { branch, path: '/' },
    build_type: 'legacy'
  });
  if (pages.status === 201) console.log('Pages enabled');
  else if (pages.status === 409) console.log('Pages already enabled');
  else console.log('Pages enable response:', pages.status, pages.data && pages.data.message);

  // wait for the first build
  let url = `https://${login.toLowerCase()}.github.io/${REPO_NAME}/`;
  for (let i = 0; i < 30; i++) {
    const st = await api('GET', `/repos/${full}/pages`);
    if (st.status === 200) {
      url = st.data.html_url || url;
      const status = st.data.status;
      console.log(`build status: ${status || 'unknown'}`);
      if (status === 'built') break;
    } else {
      console.log('pages status check:', st.status);
    }
    await new Promise((r) => setTimeout(r, 4000));
  }

  console.log('PAGES_URL=' + url);
}

main().catch((err) => {
  console.error('deploy crashed:', err.message);
  process.exit(1);
});
