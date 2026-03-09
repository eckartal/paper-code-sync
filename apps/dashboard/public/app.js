const storageKey = "paper-sync-dashboard-state";

const state = {
  apiBase: "http://127.0.0.1:4200",
  projectId: ""
};

loadSavedState();

const elements = {
  apiBase: document.getElementById("apiBase"),
  projectSelect: document.getElementById("projectSelect"),
  reloadProjects: document.getElementById("reloadProjects"),
  refreshData: document.getElementById("refreshData"),
  status: document.getElementById("status"),
  summaryCards: document.getElementById("summaryCards"),
  runsTable: document.getElementById("runsTable"),
  driftTable: document.getElementById("driftTable"),
  createProject: document.getElementById("createProject"),
  newProjectName: document.getElementById("newProjectName"),
  newRepoPath: document.getElementById("newRepoPath"),
  newFrameworks: document.getElementById("newFrameworks"),
  newWorkspace: document.getElementById("newWorkspace"),
  newFile: document.getElementById("newFile"),
  newPage: document.getElementById("newPage"),
  newBranch: document.getElementById("newBranch"),
  savePolicy: document.getElementById("savePolicy"),
  policyMinConfidence: document.getElementById("policyMinConfidence"),
  policyBlockedPaths: document.getElementById("policyBlockedPaths"),
  policyRequireVerification: document.getElementById("policyRequireVerification"),
  policyNoMainWrites: document.getElementById("policyNoMainWrites")
};

elements.apiBase.value = state.apiBase;

elements.reloadProjects.addEventListener("click", () => {
  loadProjects().catch(handleError);
});

elements.refreshData.addEventListener("click", () => {
  refreshData().catch(handleError);
});

elements.projectSelect.addEventListener("change", () => {
  state.projectId = elements.projectSelect.value;
  saveState();
  refreshData().catch(handleError);
});

elements.apiBase.addEventListener("change", () => {
  state.apiBase = normalizeBase(elements.apiBase.value);
  elements.apiBase.value = state.apiBase;
  saveState();
});

elements.createProject.addEventListener("click", () => {
  createProject().catch(handleError);
});

elements.savePolicy.addEventListener("click", () => {
  savePolicy().catch(handleError);
});

void loadProjects()
  .then(() => refreshData())
  .catch(handleError);

async function loadProjects() {
  setStatus("Loading projects...");
  const body = await request("/projects");
  const projects = body.projects ?? [];

  elements.projectSelect.innerHTML = "";
  for (const project of projects) {
    const option = document.createElement("option");
    option.value = project.id;
    option.textContent = `${project.name} (${project.id.slice(0, 10)})`;
    elements.projectSelect.appendChild(option);
  }

  if (projects.length === 0) {
    state.projectId = "";
    saveState();
    renderEmptyTables();
    setStatus("No projects yet. Create one to start.");
    return;
  }

  const selectedStillExists = projects.some((project) => project.id === state.projectId);
  if (!selectedStillExists) {
    state.projectId = projects[0].id;
  }
  elements.projectSelect.value = state.projectId;
  saveState();
  setStatus(`Loaded ${projects.length} project(s).`);
}

async function refreshData() {
  if (!state.projectId) {
    renderEmptyTables();
    return;
  }
  setStatus("Refreshing dashboard data...");
  await Promise.all([refreshSummary(), refreshRuns(), refreshDrift(), refreshPolicy()]);
  setStatus("Dashboard is up to date.");
}

async function refreshSummary() {
  const dashboard = await request(`/projects/${state.projectId}/dashboard`);
  const cards = [
    { label: "Total Runs", value: dashboard.sync.totalRuns },
    { label: "Awaiting Approval", value: dashboard.sync.awaitingApprovalRuns },
    { label: "Blocked Runs", value: dashboard.sync.blockedRuns },
    { label: "Open Drift Issues", value: dashboard.drift.openIssues },
    { label: "High Drift Issues", value: dashboard.drift.highSeverityOpen },
    { label: "Approval Rate", value: formatPercent(dashboard.approvals.approvalRate) },
    { label: "Avg Confidence", value: dashboard.sync.avgChangeConfidence.toFixed(2) }
  ];

  elements.summaryCards.innerHTML = cards
    .map((card) => `<article class="card"><span>${escapeHtml(card.label)}</span><strong>${escapeHtml(String(card.value))}</strong></article>`)
    .join("");
}

async function refreshRuns() {
  const body = await request(`/projects/${state.projectId}/sync-runs`);
  const runs = body.syncRuns ?? [];
  if (runs.length === 0) {
    elements.runsTable.innerHTML = "<tr><td colspan='6'>No sync runs yet.</td></tr>";
    return;
  }

  elements.runsTable.innerHTML = runs
    .slice()
    .reverse()
    .map((run) => {
      const blockedReasons = (run.blockedReasons ?? []).join("; ");
      return `
        <tr>
          <td title="${escapeHtml(run.id)}">${escapeHtml(run.id.slice(0, 12))}</td>
          <td>${escapeHtml(run.direction)}</td>
          <td>${escapeHtml(run.status)}</td>
          <td>${run.proposedChanges.length}</td>
          <td>${escapeHtml(run.createdBy)}</td>
          <td>
            <div class="actions-inline">
              <button data-action="eval" data-run-id="${escapeHtml(run.id)}" class="secondary">Evaluate</button>
              <button data-action="approve" data-run-id="${escapeHtml(run.id)}">Approve</button>
              <button data-action="reject" data-run-id="${escapeHtml(run.id)}" class="warn">Reject</button>
            </div>
            ${blockedReasons ? `<div>${escapeHtml(blockedReasons)}</div>` : ""}
          </td>
        </tr>
      `;
    })
    .join("");

  elements.runsTable.querySelectorAll("button[data-action]").forEach((button) => {
    button.addEventListener("click", async () => {
      const runId = button.getAttribute("data-run-id");
      const action = button.getAttribute("data-action");
      if (!runId || !action) return;
      if (action === "eval") {
        await evaluateRun(runId);
        return;
      }
      if (action === "approve") {
        await approveRun(runId);
        return;
      }
      if (action === "reject") {
        await rejectRun(runId);
      }
    });
  });
}

async function refreshDrift() {
  const body = await request(`/projects/${state.projectId}/drift-issues`);
  const issues = body.driftIssues ?? [];
  if (issues.length === 0) {
    elements.driftTable.innerHTML = "<tr><td colspan='5'>No drift issues.</td></tr>";
    return;
  }

  elements.driftTable.innerHTML = issues
    .map(
      (issue) => `
      <tr>
        <td title="${escapeHtml(issue.id)}">${escapeHtml(issue.id.slice(0, 12))}</td>
        <td>${escapeHtml(issue.type)}</td>
        <td>${escapeHtml(issue.severity)}</td>
        <td>${escapeHtml(issue.description)}</td>
        <td>${issue.resolvedAt ? "yes" : "no"}</td>
      </tr>
    `
    )
    .join("");
}

async function refreshPolicy() {
  const body = await request(`/projects/${state.projectId}/policy`);
  const policy = body.policy;

  elements.policyMinConfidence.value = String(policy.minConfidenceToApply);
  elements.policyBlockedPaths.value = (policy.blockedPathPatterns ?? []).join(", ");
  elements.policyRequireVerification.checked = Boolean(policy.requireVerificationForApply);
  elements.policyNoMainWrites.checked = Boolean(policy.disallowDirectMainWrites);
}

async function savePolicy() {
  if (!state.projectId) return;
  const payload = {
    minConfidenceToApply: Number(elements.policyMinConfidence.value),
    blockedPathPatterns: splitCsv(elements.policyBlockedPaths.value),
    requireVerificationForApply: elements.policyRequireVerification.checked,
    disallowDirectMainWrites: elements.policyNoMainWrites.checked
  };

  await request(`/projects/${state.projectId}/policy`, {
    method: "PUT",
    body: JSON.stringify(payload)
  });
  setStatus("Policy saved.");
  await refreshData();
}

async function approveRun(syncRunId) {
  await request(`/sync-runs/${syncRunId}/approve`, {
    method: "POST",
    body: JSON.stringify({
      actor: "dashboard",
      decision: "approved"
    })
  });
  setStatus(`Run ${syncRunId} approved.`);
  await refreshData();
}

async function rejectRun(syncRunId) {
  const comment = window.prompt("Rejection reason", "Rejected from dashboard");
  if (!comment) return;
  await request(`/sync-runs/${syncRunId}/approve`, {
    method: "POST",
    body: JSON.stringify({
      actor: "dashboard",
      decision: "rejected",
      comment
    })
  });
  setStatus(`Run ${syncRunId} rejected.`);
  await refreshData();
}

async function evaluateRun(syncRunId) {
  const body = await request(`/sync-runs/${syncRunId}/policy-evaluation`);
  if (body.evaluation.allowed) {
    window.alert("Policy evaluation: allowed");
    return;
  }
  window.alert(`Policy evaluation blocked:\n${(body.evaluation.reasons ?? []).join("\n")}`);
}

async function createProject() {
  const payload = {
    name: elements.newProjectName.value.trim(),
    paperWorkspaceId: elements.newWorkspace.value.trim(),
    paperFileId: elements.newFile.value.trim(),
    paperPageId: elements.newPage.value.trim(),
    repoPath: elements.newRepoPath.value.trim(),
    frameworks: splitCsv(elements.newFrameworks.value),
    defaultBranch: elements.newBranch.value.trim() || "main"
  };

  if (!payload.name || !payload.repoPath || payload.frameworks.length === 0) {
    throw new Error("Name, repo path, and frameworks are required.");
  }

  await request("/projects", {
    method: "POST",
    body: JSON.stringify(payload)
  });
  setStatus("Project created.");
  await loadProjects();
  await refreshData();
}

async function request(path, init = {}) {
  const response = await fetch(`${state.apiBase}${path}`, {
    ...init,
    headers: {
      "content-type": "application/json",
      ...(init.headers ?? {})
    }
  });

  const body = await response.json().catch(() => ({}));
  if (!response.ok) {
    const message = body?.error ? JSON.stringify(body.error) : `HTTP ${response.status}`;
    throw new Error(message);
  }
  return body;
}

function renderEmptyTables() {
  elements.summaryCards.innerHTML = "";
  elements.runsTable.innerHTML = "<tr><td colspan='6'>No project selected.</td></tr>";
  elements.driftTable.innerHTML = "<tr><td colspan='5'>No project selected.</td></tr>";
}

function splitCsv(raw) {
  return raw
    .split(",")
    .map((value) => value.trim())
    .filter(Boolean);
}

function setStatus(message) {
  elements.status.textContent = message;
}

function handleError(error) {
  const message = error instanceof Error ? error.message : String(error);
  setStatus(`Error: ${message}`);
  console.error(error);
}

function formatPercent(value) {
  return `${Math.round(Number(value || 0) * 100)}%`;
}

function normalizeBase(value) {
  return value.trim().replace(/\/+$/, "");
}

function escapeHtml(value) {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function saveState() {
  localStorage.setItem(storageKey, JSON.stringify(state));
}

function loadSavedState() {
  const raw = localStorage.getItem(storageKey);
  if (!raw) return;
  try {
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === "object") {
      if (typeof parsed.apiBase === "string") {
        state.apiBase = normalizeBase(parsed.apiBase);
      }
      if (typeof parsed.projectId === "string") {
        state.projectId = parsed.projectId;
      }
    }
  } catch {
    localStorage.removeItem(storageKey);
  }
}
