// Fetch Vrund's public pull requests to repositories he does not own and write data/prs.json.
// Kept: open and merged PRs. Dropped: closed-unmerged PRs, open PRs in archived repos, and anything private.
// Token: GITHUB_TOKEN (set by Actions) or GH_TOKEN; unauthenticated works too, at a lower rate limit.
import fs from "node:fs";

const USER = "Vrund4591";
const token = process.env.GITHUB_TOKEN || process.env.GH_TOKEN;
const headers = { Accept: "application/vnd.github+json", "User-Agent": "profile-sheet-generator" };
if (token) headers.Authorization = `Bearer ${token}`;

const q = encodeURIComponent(`is:pr author:${USER} -user:${USER} is:public`);
const res = await fetch(`https://api.github.com/search/issues?q=${q}&per_page=100&sort=created&order=desc`, { headers });
if (!res.ok) {
  console.error(`GitHub search failed: ${res.status} ${await res.text()}`);
  process.exit(1);
}
const { items } = await res.json();

// An open PR in an archived repo can never merge, so it is not "in review".
const archived = new Map();
async function isArchived(repo) {
  if (!archived.has(repo)) {
    const r = await fetch(`https://api.github.com/repos/${repo}`, { headers });
    archived.set(repo, r.ok ? (await r.json()).archived === true : false);
  }
  return archived.get(repo);
}

const all = items
  .map((it) => {
    const repo = it.repository_url.split("/").slice(-2).join("/");
    const merged = it.pull_request?.merged_at ?? null;
    return {
      repo,
      number: it.number,
      title: it.title,
      url: it.html_url,
      state: merged ? "merged" : it.state === "open" ? "open" : "closed",
      opened: it.created_at.slice(0, 10),
      merged: merged ? merged.slice(0, 10) : null,
    };
  })
  .filter((p) => p.state !== "closed");

const prs = [];
for (const p of all) if (p.state === "merged" || !(await isArchived(p.repo))) prs.push(p);
// oldest first, so revision letters stay stable as new PRs arrive
prs.sort((a, b) => a.opened.localeCompare(b.opened) || a.number - b.number);

fs.writeFileSync("data/prs.json", JSON.stringify(prs, null, 2) + "\n");
console.log(`data/prs.json: ${prs.length} PRs (${prs.filter((p) => p.state === "merged").length} merged)`);
