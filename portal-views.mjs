import { esc, money, dateShort, dateTime } from "./security.mjs";
import { REVIEW_TITLES, REVIEW_SHORT, REVIEW_MODULES, RUBRIC, SCORE_LABELS } from "./constants.mjs";

function statusPill(status) {
  const map = {
    active: ["pill--ok", "Active"], completed: ["pill--gold", "Completed"], pending_payment: ["pill--warn", "Pending payment"], cancelled: ["pill--muted", "Cancelled"],
    draft: ["pill--muted", "Draft"], submitted: ["pill--ok", "Submitted"], revision_requested: ["pill--warn", "Revision requested"],
    pending: ["pill--warn", "Pending"], in_progress: ["pill", "In progress"], approved: ["pill--ok", "Approved"], open: ["pill--warn", "Open"], closed: ["pill--muted", "Closed"],
    succeeded: ["pill--ok", "Succeeded"], refunded: ["pill--muted", "Refunded"],
  };
  const [cls, label] = map[status] || ["pill--muted", status];
  return `<span class="pill ${cls}">${esc(label)}</span>`;
}

function progressBar(percent) {
  return `<div class="progress" role="progressbar" aria-valuenow="${percent}" aria-valuemin="0" aria-valuemax="100"><span style="width:${percent}%"></span></div>`;
}

export function studentDashboard({ user, enrollments, notifications }) {
  const cards = enrollments.map((e) => {
    const percent = e.total_modules ? Math.round((e.completed_modules / e.total_modules) * 100) : 0;
    const action = e.status === "pending_payment"
      ? `<form method="post" action="/enroll/pay"><input type="hidden" name="enrollment_id" value="${e.id}"><button class="btn btn--primary btn--small" type="submit">Continue to payment</button></form>`
      : `<a class="btn btn--secondary btn--small" href="/courses/${esc(e.slug)}/learn">${e.status === "completed" ? "View course" : "Continue learning"}</a>`;
    return `<article class="card course-progress-card">
      <div class="card-top"><span class="pill">${e.format === "practicum" ? "Practicum" : "Online course"}</span>${statusPill(e.status)}</div>
      <h3>${esc(e.title)}</h3><p class="muted">${esc(e.subtitle)}</p>
      <div class="progress-row"><span>${e.completed_modules} of ${e.total_modules} modules complete</span><strong>${percent}%</strong></div>${progressBar(percent)}
      <div class="card-actions">${action}${e.certificate_number ? `<a class="btn btn--primary btn--small" href="/certificates/${esc(e.certificate_number)}">View certificate</a>` : ""}</div>
    </article>`;
  }).join("");
  const notes = notifications.length
    ? notifications.map((n) => `<li class="notice-item"><div><strong>${esc(n.title)}</strong><p>${esc(n.body)}</p>${n.link ? `<a href="${esc(n.link)}">Open</a>` : ""}</div><span class="muted small">${dateShort(n.created_at)}</span></li>`).join("")
    : `<li class="muted">No notifications yet.</li>`;
  return `
<section class="page-hero"><div class="container"><p class="eyebrow">Student portal</p><h1>Welcome, ${esc(user.full_name)}.</h1><p class="lead">Track your courses, complete learning activities, and access your completion records.</p></div></section>
<section class="section"><div class="container portal-grid">
  <div>
    <h2>Your courses</h2>
    ${cards || `<div class="card"><p>You are not enrolled in a course yet.</p><a class="btn btn--primary btn--small" href="/courses">Browse courses</a></div>`}
  </div>
  <aside>
    <div class="card"><h3>Notifications</h3><ul class="notice-list">${notes}</ul></div>
    <div class="card account-card"><h3>Account</h3><dl class="dl"><dt>Name</dt><dd>${esc(user.full_name)}</dd><dt>Email</dt><dd>${esc(user.email)}</dd><dt>Email verified</dt><dd>${user.email_verified ? "Yes" : "No"}</dd></dl></div>
  </aside>
</div></section>`;
}

function checklist(items) {
  return `<ul class="check-list">${items.map((i) => `<li class="${i.done ? "is-done" : ""}"><span class="tick-mark">${i.done ? "✓" : "○"}</span>${esc(i.label)}</li>`).join("")}</ul>`;
}

export function learnHome({ user, course, enrollment, modules, progressMap, entriesByModule, profiles, reviews, latestAttempt, evaluation, completion, checklistItems, artifacts, eligibleReviews }) {
  const isPracticum = course.format === "practicum";
  const entryList = Object.values(entriesByModule);
  const percent = modules.length ? Math.round((modules.filter((m) => progressMap[m.id]?.completed_at).length / modules.length) * 100) : 0;
  const moduleRows = modules.map((m) => {
    const done = !!progressMap[m.id]?.completed_at;
    const entry = entriesByModule[m.position];
    let locked = false;
    if (m.position !== 1) {
      if (isPracticum) {
        if (m.required_end) locked = modules.filter((x) => !x.required_end).some((x) => !progressMap[x.id]?.completed_at);
        else if (!m.required_beginning) locked = !progressMap[modules.find((x) => x.position === 1)?.id]?.completed_at;
      } else {
        locked = !progressMap[modules.find((x) => x.position === m.position - 1)?.id]?.completed_at;
      }
    }
    const journalBadge = isPracticum && entry ? statusPill(entry.status) : "";
    return `<article class="module-row${done ? " is-complete" : ""}${locked ? " is-locked" : ""}">
      <span class="module-num">${m.position}</span>
      <div class="module-row-main"><h3>${esc(m.title)}</h3><p class="muted small">${m.duration_min} minutes${m.required_beginning ? " · Begin here" : ""}${m.required_end ? " · Finish here" : ""}</p><div class="module-tags">${done ? `<span class="pill pill--ok">Module complete</span>` : ""}${journalBadge}</div></div>
      <div class="module-row-action">${locked ? `<span class="muted small">Locked</span>` : `<a class="btn btn--secondary btn--small" href="/learn/${esc(course.slug)}/module/${m.position}">${done ? "Review" : "Open module"}</a>`}</div>
    </article>`;
  }).join("");

  const reviewCards = isPracticum ? [1, 2, 3].map((n) => {
    const list = reviews.filter((r) => r.review_number === n).sort((a, b) => b.round - a.round);
    const latest = list[0];
    let action = "";
    if (latest) {
      if (latest.status === "pending" || latest.status === "in_progress") action = `<span class="muted small">Submitted for review. Target feedback: 5 business days.</span>`;
      else if (latest.status === "approved") action = `<span class="pill pill--ok">Approved</span>`;
      else if (latest.status === "revision_requested") {
        const flagged = (REVIEW_MODULES[n] || []).map((pos) => entriesByModule[pos]).filter(Boolean);
        const allResubmitted = flagged.length > 0 && flagged.every((e) => e.status === "submitted");
        action = allResubmitted
          ? `<form method="post" action="/reviews/resubmit"><input type="hidden" name="enrollment_id" value="${enrollment.id}"><input type="hidden" name="review_number" value="${n}"><button class="btn btn--primary btn--small" type="submit">Resubmit for review</button></form>`
          : `<span class="muted small">Revise the requested journal entries, then resubmit.</span>`;
      }
    } else if (eligibleReviews[n]?.ok) {
      action = `<form method="post" action="/reviews/request"><input type="hidden" name="enrollment_id" value="${enrollment.id}"><input type="hidden" name="review_number" value="${n}"><button class="btn btn--primary btn--small" type="submit">Request review</button></form>`;
    } else {
      action = `<span class="muted small">${esc(eligibleReviews[n]?.reason || "Not yet available")}</span>`;
    }
    const feedback = latest?.feedback ? `<div class="feedback-box"><strong>Instructor feedback</strong><p>${esc(latest.feedback)}</p><p class="muted small">${esc(latest.instructor_name || "Instructor")} · ${dateShort(latest.decision_at)}</p></div>` : "";
    return `<article class="card review-card"><div class="card-top"><h3>${esc(REVIEW_TITLES[n])}</h3>${latest ? statusPill(latest.status) : `<span class="pill pill--muted">Not requested</span>`}</div>
      <p class="muted small">Covers Modules ${REVIEW_MODULES[n].join(", ")}.</p>${action}${feedback}</article>`;
  }).join("") : "";

  const profileSection = isPracticum ? `
    <section class="learn-section"><div class="section-row"><h2>Production Profile</h2><span class="muted small">Required before Module 1 is marked complete</span></div>
      ${profiles.map((p) => `<div class="card profile-card"><div class="section-row"><h3>${esc(p.title)}</h3><span class="pill">${esc(p.stage || "Stage not set")}</span></div><p class="muted small">${esc(p.production_type)} · ${esc(p.organization)} · ${esc(p.role)} · ${esc(p.production_dates)}</p><p><strong>Goals:</strong> ${esc(p.goals)}</p><details><summary>Edit profile</summary>${profileForm(p, course.slug)}</details></div>`).join("")}
      <details class="card" ${profiles.length ? "" : "open"}><summary><strong>${profiles.length ? "Add another production profile" : "Create your Production Profile"}</strong></summary>${profileForm({}, course.slug)}</details>
    </section>` : "";

  const artifactsList = artifacts.length ? `<ul class="file-list">${artifacts.map((a) => `<li><a href="/artifacts/${a.id}">${esc(a.filename)}</a><span class="muted small">${esc(a.module_title || "General")} · ${dateShort(a.uploaded_at)}</span></li>`).join("")}</ul>` : `<p class="muted small">No supporting documents uploaded yet.</p>`;

  const assessmentStatus = latestAttempt
    ? `${latestAttempt.passed ? "Passed" : "Not yet passed"} — ${latestAttempt.score}% on ${dateShort(latestAttempt.attempted_at)}`
    : "Not attempted";
  const evalStatus = evaluation ? `Submitted ${dateShort(evaluation.submitted_at)}` : "Not submitted";

  return `
<section class="page-hero page-hero--compact"><div class="container"><nav class="crumb"><a href="/dashboard">Dashboard</a><span>/</span><span>${esc(course.title)}</span></nav><p class="eyebrow">${course.format === "practicum" ? "Practicum" : "Course"} workspace</p><h1>${esc(course.title)}</h1><p class="lead">${esc(course.subtitle)}</p>
<div class="enrollment-strip"><span>${statusPill(enrollment.status)}</span><span>${modules.filter((m) => progressMap[m.id]?.completed_at).length} of ${modules.length} modules complete</span></div>${progressBar(percent)}</div></section>
<section class="section"><div class="container learn-layout">
  <div class="learn-main">
    ${profileSection}
    <section class="learn-section"><div class="section-row"><h2>Course modules</h2>${course.format === "practicum" ? `<span class="muted small">Module 1 first · Modules 2–6 in any order · Module 7 last</span>` : ""}</div><div class="module-list">${moduleRows}</div></section>
    ${isPracticum ? `<section class="learn-section"><div class="section-row"><h2>Instructor reviews</h2><span class="muted small">Three formal checkpoints · Rubric 1–4</span></div><div class="grid grid--3 review-grid">${reviewCards}</div></section>` : ""}
    <section class="learn-section"><div class="section-row"><h2>Final assessment and evaluation</h2></div>
      <div class="grid grid--2"><div class="card"><h3>Final assessment</h3><p>${esc(assessmentStatus)}</p><a class="btn btn--secondary btn--small" href="/courses/${esc(course.slug)}/assessment">${latestAttempt ? "View or retake assessment" : "Take final assessment"}</a></div>
      <div class="card"><h3>Course evaluation</h3><p>${esc(evalStatus)}</p><a class="btn btn--secondary btn--small" href="/courses/${esc(course.slug)}/evaluation">${evaluation ? "Update evaluation" : "Complete evaluation"}</a></div></div>
    </section>
    ${isPracticum ? `<section class="learn-section"><div class="section-row"><h2>Supporting artifacts</h2><span class="muted small">Upload documents from any module page</span></div>${artifactsList}</section>` : ""}
  </div>
  <aside class="learn-aside">
    <div class="card sticky-card"><h3>Completion checklist</h3>${checklist(checklistItems)}${completion ? `<div class="notice-box notice-box--ok"><strong>Course complete.</strong><br>Certificate ${esc(completion.certificate_number)}<br><a class="btn btn--primary btn--small" href="/certificates/${esc(completion.certificate_number)}">View certificate</a></div>` : `<p class="muted small">All requirements must be validated by the Academy before a certificate is issued.</p>`}
    </div>
    <div class="card"><h3>Need help?</h3><p class="muted small">Questions about course work or feedback? <a href="/contact">Contact support.</a></p></div>
  </aside>
</div></section>`;
}

function profileForm(p, slug) {
  return `<form method="post" action="/profile" class="form-stack form-stack--tight"><input type="hidden" name="course" value="${esc(slug)}"><input type="hidden" name="profile_id" value="${p.id || ""}">
    <div class="form-grid"><div class="field"><label>Production title *</label><input name="title" required value="${esc(p.title || "")}"></div>
    <div class="field"><label>Production type</label><input name="production_type" value="${esc(p.production_type || "")}" placeholder="Play, musical, one-act, etc."></div>
    <div class="field"><label>School or organization</label><input name="organization" value="${esc(p.organization || "")}"></div>
    <div class="field"><label>Your production responsibilities</label><input name="role" value="${esc(p.role || "")}" placeholder="Director, technical director, designer..."></div>
    <div class="field"><label>Production dates</label><input name="production_dates" value="${esc(p.production_dates || "")}" placeholder="Rehearsals and performances"></div>
    <div class="field"><label>Current production stage</label><select name="stage"><option value="">Choose a stage</option>${["Preproduction", "Auditions", "Rehearsals", "Technical rehearsals", "Performances", "Postproduction"].map((s) => `<option ${p.stage === s ? "selected" : ""}>${s}</option>`).join("")}</select></div>
    <div class="field field--full"><label>Departments involved</label><input name="departments" value="${esc(p.departments || "")}" placeholder="Scenic, costumes, lighting, sound, props, front of house..."></div>
    <div class="field field--full"><label>Personal professional learning goals *</label><textarea name="goals" required>${esc(p.goals || "")}</textarea></div></div>
    <button class="btn btn--primary btn--small" type="submit">${p.id ? "Save profile" : "Create profile"}</button></form>`;
}

export function modulePage({ user, course, enrollment, module, allModules, moduleProgress, entry, versions, artifacts, reviewFeedback, locked }) {
  const isPracticum = course.format === "practicum";
  const activities = JSON.parse(module.activities_json || "[]");
  const canEditEntry = !entry || entry.status === "draft" || entry.status === "revision_requested";
  const done = !!moduleProgress?.completed_at;
  const prev = allModules.find((m) => m.position === module.position - 1);
  const next = allModules.find((m) => m.position === module.position + 1);
  const backLink = `/courses/${esc(course.slug)}/learn`;

  const journalSection = isPracticum ? `
    <section class="learn-section"><div class="section-row"><h2>Production Journal — Module ${module.position}</h2>${entry ? statusPill(entry.status) : `<span class="pill pill--muted">Not started</span>`}</div>
    ${entry?.status === "revision_requested" ? `<div class="notice-box notice-box--warn"><strong>Instructor requested a revision.</strong> Update your entry and resubmit it. Your previous version stays in the history.</div>` : ""}
    ${entry?.status === "submitted" ? `<p class="muted">Submitted ${dateShort(entry.submitted_at)} · Version ${entry.current_version}. Submitted entries are locked to protect the record. If an instructor requests a revision, editing reopens.</p>` : ""}
    <form method="post" action="/learn/${esc(course.slug)}/module/${module.position}/journal" class="form-stack card journal-form">
      <div class="field"><label for="context">1. Context — What happened or what decision was made? ${entry?.status === "draft" || !entry ? "" : ""}</label><textarea id="context" name="context" ${canEditEntry ? "" : "readonly"} placeholder="Describe the situation, decision, or event.">${esc(entry?.context || "")}</textarea></div>
      <div class="field"><label for="analysis">2. Analysis — Why did it happen? ${canEditEntry ? "" : ""}</label><textarea id="analysis" name="analysis" ${canEditEntry ? "" : "readonly"} placeholder="Analyze causes, constraints, and choices.">${esc(entry?.analysis || "")}</textarea></div>
      <div class="field"><label for="application">3. Application — What action was taken, or what would you change?</label><textarea id="application" name="application" ${canEditEntry ? "" : "readonly"} placeholder="Describe what you did or would do differently.">${esc(entry?.application || "")}</textarea></div>
      <div class="field"><label for="reflection">4. Reflection — What did you learn?</label><textarea id="reflection" name="reflection" ${canEditEntry ? "" : "readonly"} placeholder="Name your professional learning.">${esc(entry?.reflection || "")}</textarea></div>
      <div class="field"><label for="future_practice">5. Future practice — How will this influence future productions?</label><textarea id="future_practice" name="future_practice" ${canEditEntry ? "" : "readonly"} placeholder="What will you carry forward?">${esc(entry?.future_practice || "")}</textarea></div>
      <div class="field"><label for="evidence_note">6. Evidence — Optional note about supporting documentation</label><textarea id="evidence_note" name="evidence_note" class="textarea-short" ${canEditEntry ? "" : "readonly"} placeholder="For example: annotated rehearsal schedule, production photos, prompt book excerpt.">${esc(entry?.evidence_note || "")}</textarea></div>
      ${canEditEntry ? `<div class="form-actions"><button class="btn btn--secondary btn--small" type="submit" name="action" value="draft">Save draft</button><button class="btn btn--primary btn--small" type="submit" name="action" value="submit">${entry?.status === "revision_requested" ? "Resubmit entry" : "Submit entry"}</button></div>` : ""}
    </form>
    <div class="card artifact-card"><h3>Supporting artifacts</h3><p class="muted small">Optional documents connected to this module: PDF, images, Word, PowerPoint, Excel, text, or CSV. Do not upload identifiable student information without documented authorization and appropriate privacy protections. Maximum 8 MB per file.</p>
      ${artifacts.length ? `<ul class="file-list">${artifacts.map((a) => `<li><a href="/artifacts/${a.id}">${esc(a.filename)}</a><span class="muted small">${Math.ceil(a.size / 1024)} KB · ${dateShort(a.uploaded_at)}</span></li>`).join("")}</ul>` : ""}
      <div class="upload-row"><input type="file" id="artifact-file" aria-label="Choose supporting document"><button class="btn btn--secondary btn--small" type="button" data-upload-artifact data-enrollment="${enrollment.id}" data-entry="${entry?.id || ""}" data-course="${esc(course.slug)}" data-module="${module.position}">Upload artifact</button><span class="muted small" id="upload-status"></span></div>
    </div>
    ${versions.length ? `<details class="card"><summary><strong>Submission history (${versions.length} ${versions.length === 1 ? "version" : "versions"})</strong></summary>${versions.map((v) => `<div class="version-box"><strong>Version ${v.version}</strong> <span class="muted small">Submitted ${dateTime(v.submitted_at)}</span><p><em>Context:</em> ${esc(v.context)}</p><p><em>Analysis:</em> ${esc(v.analysis)}</p><p><em>Application:</em> ${esc(v.application)}</p><p><em>Reflection:</em> ${esc(v.reflection)}</p><p><em>Future practice:</em> ${esc(v.future_practice)}</p></div>`).join("")}</details>` : ""}
    </section>` : "";

  const feedbackBlock = reviewFeedback.map((r) => `<div class="feedback-box"><strong>${esc(REVIEW_TITLES[r.review_number])} — ${esc(SCORE_LABELS[Object.values(JSON.parse(r.scores_json || "{}"))[0]] || r.status)}</strong><p>${esc(r.feedback)}</p><p class="muted small">${esc(r.instructor_name || "Instructor")} · ${dateShort(r.decision_at)}</p></div>`).join("");

  return `
<section class="page-hero page-hero--compact"><div class="container"><nav class="crumb"><a href="/dashboard">Dashboard</a><span>/</span><a href="${backLink}">${esc(course.title)}</a><span>/</span><span>Module ${module.position}</span></nav><p class="eyebrow">Module ${module.position} of ${allModules.length} · ${module.duration_min} minutes</p><h1>${esc(module.title)}</h1></div></section>
<section class="section"><div class="container module-layout">
  <div class="module-body">
    ${locked ? `<div class="notice-box notice-box--warn"><strong>This module is locked.</strong> Complete the required earlier modules first. <a href="${backLink}">Back to course</a></div>` : `
    <div class="card lesson-card">${module.content_html}</div>
    <section class="learn-section"><h2>Required learning activities</h2><ul class="tick-list">${activities.map((a) => `<li>${esc(a)}</li>`).join("")}</ul></section>
    ${feedbackBlock ? `<section class="learn-section"><h2>Instructor feedback</h2>${feedbackBlock}</section>` : ""}
    ${journalSection}
    <section class="learn-section card"><h2>Module activity response</h2><p class="muted small">Summarize what you did for this module's learning activities. Required to mark the module complete.</p>
      <form method="post" action="/learn/${esc(course.slug)}/module/${module.position}/complete" class="form-stack"><div class="field"><label for="activity_response">Activity response *</label><textarea id="activity_response" name="activity_response" required minlength="20" placeholder="Describe the activity you completed, the decisions you made, and what you noticed.">${esc(moduleProgress?.activity_response || "")}</textarea></div>
      <div class="form-actions">${done ? `<span class="pill pill--ok">Completed ${dateShort(moduleProgress.completed_at)}</span><button class="btn btn--secondary btn--small" type="submit">Update activity response</button>` : `<button class="btn btn--primary" type="submit">Mark module complete</button>`}</div></form>
    </section>
    <div class="module-nav">${prev ? `<a class="btn btn--secondary btn--small" href="/learn/${esc(course.slug)}/module/${prev.position}">← Previous: ${esc(prev.title)}</a>` : `<a class="btn btn--secondary btn--small" href="${backLink}">← Course overview</a>`}${next ? `<a class="btn btn--secondary btn--small" href="/learn/${esc(course.slug)}/module/${next.position}">Next: ${esc(next.title)} →</a>` : `<a class="btn btn--primary btn--small" href="${backLink}">Finish course checklist →</a>`}</div>`}
  </div>
  <aside class="learn-aside"><div class="card sticky-card"><h3>Module progress</h3><p>${done ? `<span class="pill pill--ok">Complete</span>` : `<span class="pill pill--warn">In progress</span>`}</p><p class="muted small">${isPracticum ? "Complete the Production Journal entry and activity response. Journal entries for Modules " + REVIEW_MODULES[Object.keys(REVIEW_MODULES).find((k) => REVIEW_MODULES[k].includes(module.position))].join(", ") + " are reviewed at " + REVIEW_TITLES[Object.keys(REVIEW_MODULES).find((k) => REVIEW_MODULES[k].includes(module.position))] + "." : "Complete the activity response to finish this module."}</p><a class="text-link" href="${backLink}">Course overview</a></div></aside>
</div></section>`;
}

export function assessmentPage({ course, assessment, latestAttempt, questions }) {
  const review = latestAttempt ? `<div class="notice-box ${latestAttempt.passed ? "notice-box--ok" : "notice-box--warn"}"><strong>${latestAttempt.passed ? "Passed" : "Not yet passed"} — ${latestAttempt.score}%</strong> (passing score ${assessment.passing_percent}%). Attempted ${dateShort(latestAttempt.attempted_at)}.${latestAttempt.passed ? " You may retake the assessment, but the latest attempt counts." : " Review the modules and try again."}</div>` : "";
  const qs = questions.map((q, i) => `<fieldset class="question"><legend>${i + 1}. ${esc(q.q)}</legend>${q.options.map((opt, j) => `<label class="radio-row"><input type="radio" name="q${i}" value="${j}" required><span>${esc(opt)}</span></label>`).join("")}</fieldset>`).join("");
  return `
<section class="page-hero page-hero--compact"><div class="container"><nav class="crumb"><a href="/courses/${esc(course.slug)}/learn">${esc(course.title)}</a><span>/</span><span>Final assessment</span></nav><p class="eyebrow">Final assessment</p><h1>${esc(assessment.title)}</h1><p class="lead">Answer all questions. Passing score: ${assessment.passing_percent}%.</p></div></section>
<section class="section"><div class="container narrow">${review}<form method="post" action="/courses/${esc(course.slug)}/assessment" class="card form-stack">${qs}<div class="form-actions"><button class="btn btn--primary" type="submit">Submit assessment</button><a class="btn btn--secondary" href="/courses/${esc(course.slug)}/learn">Back to course</a></div></form></div></section>`;
}

export function evaluationPage({ course, evaluation, existing }) {
  const ratings = [
    ["content", "The course content was relevant to my professional responsibilities."],
    ["instruction", "The instructional activities supported my learning."],
    ["feedback", "Instructor feedback was useful and timely."],
    ["application", "I can apply this learning to future work."],
    ["overall", "Overall, the course was a valuable professional learning experience."],
  ];
  const saved = evaluation ? JSON.parse(evaluation.ratings_json || "{}") : {};
  return `
<section class="page-hero page-hero--compact"><div class="container"><nav class="crumb"><a href="/courses/${esc(course.slug)}/learn">${esc(course.title)}</a><span>/</span><span>Course evaluation</span></nav><p class="eyebrow">Course evaluation</p><h1>Tell us about your learning.</h1><p class="lead">Your evaluation helps the Academy improve instruction and support.</p></div></section>
<section class="section"><div class="container narrow"><form method="post" action="/courses/${esc(course.slug)}/evaluation" class="card form-stack">
${ratings.map(([key, text]) => `<div class="field"><label>${esc(text)}</label><div class="rating-row">${[1, 2, 3, 4, 5].map((n) => `<label class="rating-opt"><input type="radio" name="${key}" value="${n}" ${Number(saved[key]) === n ? "checked" : ""} required><span>${n}</span></label>`).join("")}</div><span class="muted small">1 = strongly disagree · 5 = strongly agree</span></div>`).join("")}
<div class="field"><label for="comments">Comments (optional)</label><textarea id="comments" name="comments" class="textarea-short">${esc(evaluation?.comments || "")}</textarea></div>
<div class="form-actions"><button class="btn btn--primary" type="submit">${existing ? "Update evaluation" : "Submit evaluation"}</button><a class="btn btn--secondary" href="/courses/${esc(course.slug)}/learn">Back to course</a></div></form></div></section>`;
}

export function instructorDashboard({ user, reviews, stats }) {
  const rows = reviews.map((r) => `<tr>
    <td><a href="/instructor/reviews/${r.id}">${esc(r.review_title)}</a><br><span class="muted small">Round ${r.round} · ${esc(r.student_name)}</span></td>
    <td>${esc(r.course_title)}</td><td>${statusPill(r.status)}</td><td>${dateShort(r.created_at)}</td><td><a class="btn btn--secondary btn--small" href="/instructor/reviews/${r.id}">Open review</a></td></tr>`).join("");
  return `
<section class="page-hero page-hero--compact"><div class="container"><p class="eyebrow">Instructor portal</p><h1>Review queue</h1><p class="lead">Welcome, ${esc(user.full_name)}. Score submissions with the 1–4 rubric and give written feedback. Target turnaround: five business days.</p></div></section>
<section class="section"><div class="container">
  <div class="stat-grid"><div class="stat"><strong>${stats.pending}</strong><span>Pending reviews</span></div><div class="stat"><strong>${stats.completed}</strong><span>Completed reviews</span></div><div class="stat"><strong>${stats.workload}</strong><span>Your open reviews</span></div></div>
  <div class="card table-card"><h2>Review assignments</h2>${reviews.length ? `<div class="table-wrap"><table class="table"><thead><tr><th>Review</th><th>Course</th><th>Status</th><th>Requested</th><th></th></tr></thead><tbody>${rows}</tbody></table></div>` : `<p class="muted">No reviews in your queue yet.</p>`}</div>
</div></section>`;
}

export function reviewPage({ user, review, student, course, modules, entries, profiles, artifacts, history, priorRounds, isAdmin = false }) {
  const scores = JSON.parse(review.scores_json || "{}");
  const decided = review.status === "approved" || review.status === "revision_requested";
  const scope = REVIEW_MODULES[review.review_number] || [];
  const scopedEntries = entries.filter((e) => scope.includes(e.module_position));
  const scopedArtifacts = artifacts.filter((a) => a.module_position === null || scope.includes(a.module_position));
  const entryBlocks = scopedEntries.map((e) => `<div class="journal-view"><div class="section-row"><h3>Module ${e.module_position}: ${esc(e.module_title)}</h3><div>${statusPill(e.status)} <span class="muted small">Version ${e.current_version}</span></div></div>
    <p><strong>Context:</strong> ${esc(e.context)}</p><p><strong>Analysis:</strong> ${esc(e.analysis)}</p><p><strong>Application:</strong> ${esc(e.application)}</p><p><strong>Reflection:</strong> ${esc(e.reflection)}</p><p><strong>Future practice:</strong> ${esc(e.future_practice)}</p>${e.evidence_note ? `<p><strong>Evidence note:</strong> ${esc(e.evidence_note)}</p>` : ""}</div>`).join("");
  const profileBlock = profiles.length ? profiles.map((p) => `<div class="card"><h3>${esc(p.title)}</h3><p class="muted small">${esc(p.production_type)} · ${esc(p.organization)} · ${esc(p.role)} · ${esc(p.dates)} · ${esc(p.stage)}</p><p><strong>Departments:</strong> ${esc(p.departments)}</p><p><strong>Professional learning goals:</strong> ${esc(p.goals)}</p></div>`).join("") : `<p class="muted">No production profile recorded.</p>`;
  const artifactBlock = scopedArtifacts.length ? `<ul class="file-list">${scopedArtifacts.map((a) => `<li><a href="/artifacts/${a.id}">${esc(a.filename)}</a><span class="muted small">Module ${a.module_position || "general"} · ${Math.ceil(a.size / 1024)} KB</span></li>`).join("")}</ul>` : `<p class="muted">No artifacts uploaded for this review.</p>`;
  const formBlock = isAdmin ? "" : `<form method="post" action="/instructor/reviews/${review.id}" class="card form-stack">
    <h2>Rubric and feedback</h2><p class="muted small">Evaluate the participant's professional analysis and growth, not the artistic quality of the production. Scores: 4 Exemplary · 3 Proficient · 2 Developing · 1 Incomplete. A score of 1 or 2 should include constructive feedback and an opportunity to revise.</p>
    <div class="form-grid">${RUBRIC.map((r) => `<div class="field"><label>${esc(r.label)} *</label><select name="${r.key}" required><option value="">Choose a score</option>${[4, 3, 2, 1].map((n) => `<option value="${n}" ${Number(scores[r.key]) === n ? "selected" : ""}>${n} — ${SCORE_LABELS[n]}</option>`).join("")}</select></div>`).join("")}</div>
    <div class="field"><label for="feedback">Written feedback *</label><textarea id="feedback" name="feedback" required minlength="20">${esc(review.feedback || "")}</textarea></div>
    <div class="form-actions"><button class="btn btn--primary" type="submit" name="decision" value="approve">Approve</button><button class="btn btn--secondary" type="submit" name="decision" value="revise">Request revision</button></div></form>`;
  const decidedBlock = decided ? `<div class="card"><h2>Decision</h2><p>${statusPill(review.status)} ${statusPill(review.status)} on ${dateShort(review.decision_at)} by ${esc(review.instructor_name || "Instructor")}</p><ul class="tick-list">${RUBRIC.map((r) => `<li>${esc(r.label)}: ${scores[r.key] ? `${scores[r.key]} — ${SCORE_LABELS[scores[r.key]]}` : "—"}</li>`).join("")}</ul><p><strong>Feedback:</strong> ${esc(review.feedback)}</p></div>` : "";
  const historyBlock = priorRounds.length ? `<div class="card"><h2>Previous review rounds</h2>${priorRounds.map((r) => `<div class="version-box"><strong>Round ${r.round}</strong> ${statusPill(r.status)} <span class="muted small">${dateShort(r.decision_at || r.created_at)}</span><p>${esc(r.feedback || "No feedback recorded.")}</p></div>`).join("")}</div>` : "";
  return `
<section class="page-hero page-hero--compact"><div class="container"><nav class="crumb"><a href="${isAdmin ? "/admin/reviews" : "/instructor"}">${isAdmin ? "Admin reviews" : "Instructor queue"}</a><span>/</span><span>Review</span></nav><p class="eyebrow">${esc(REVIEW_TITLES[review.review_number])} · Round ${review.round}</p><h1>${esc(student.full_name)}</h1><p class="lead">${esc(course.title)} · ${esc(student.email)}</p><div class="enrollment-strip">${statusPill(review.status)}<span>Requested ${dateShort(review.created_at)}</span>${review.instructor_name ? `<span>Reviewer: ${esc(review.instructor_name)}</span>` : `<span>Unassigned</span>`}</div></div></section>
<section class="section"><div class="container detail-layout"><div class="detail-main">
  <h2>Production Profile</h2>${profileBlock}
  <h2>Production Journal</h2>${entryBlocks || `<p class="muted">No journal entries.</p>`}
  <h2>Supporting artifacts</h2>${artifactBlock}
  ${decidedBlock}${formBlock}${historyBlock}
</div><aside><div class="card sticky-card"><h3>Review scope</h3><p class="muted small">This review covers Modules ${scope.join(", ")}. The rubric is about professional analysis and growth, not artistic quality.</p><a class="btn btn--secondary btn--small" href="${isAdmin ? "/admin/reviews" : "/instructor"}">Back to queue</a></div></aside></div></section>`;
}

export function adminDashboard({ stats, recentAudit }) {
  return `
<section class="page-hero page-hero--compact"><div class="container"><p class="eyebrow">Administrator portal</p><h1>Academy administration</h1><p class="lead">Manage courses, enrollments, reviews, payments, completions, and CPE records.</p></div></section>
<section class="section"><div class="container">
  <div class="stat-grid"><div class="stat"><strong>${stats.users}</strong><span>Users</span></div><div class="stat"><strong>${stats.active}</strong><span>Active enrollments</span></div><div class="stat"><strong>${stats.pending_reviews}</strong><span>Pending reviews</span></div><div class="stat"><strong>${stats.completions}</strong><span>Completions</span></div><div class="stat"><strong>${money(stats.revenue_cents)}</strong><span>Verified revenue</span></div></div>
  <div class="admin-nav"><a href="/admin/users">Users</a><a href="/admin/courses">Courses</a><a href="/admin/enrollments">Enrollments</a><a href="/admin/reviews">Reviews</a><a href="/admin/payments">Payments</a><a href="/admin/completions">Completions &amp; CPE</a><a href="/admin/support">Support</a><a href="/admin/audit">Audit log</a></div>
  <div class="card"><h2>Recent activity</h2><div class="table-wrap"><table class="table"><thead><tr><th>When</th><th>Actor</th><th>Action</th><th>Details</th></tr></thead><tbody>${recentAudit.map((a) => `<tr><td>${dateTime(a.created_at)}</td><td>${esc(a.actor_name || "System")}</td><td>${esc(a.action)}</td><td>${esc(a.details)}</td></tr>`).join("")}</tbody></table></div></div>
</div></section>`;
}

export function adminNav(active) {
  const items = [["/admin", "Overview"], ["/admin/users", "Users"], ["/admin/courses", "Courses"], ["/admin/enrollments", "Enrollments"], ["/admin/reviews", "Reviews"], ["/admin/payments", "Payments"], ["/admin/completions", "Completions & CPE"], ["/admin/support", "Support"], ["/admin/audit", "Audit log"]];
  return `<div class="admin-nav">${items.map(([href, label]) => `<a class="${active === href ? "is-active" : ""}" href="${href}">${label}</a>`).join("")}</div>`;
}

export function adminUsers({ users }) {
  return `<section class="section"><div class="container"><p class="eyebrow">Admin</p><h1>Users</h1>${adminNav("/admin/users")}
  <div class="card table-card"><div class="table-wrap"><table class="table"><thead><tr><th>Name</th><th>Email</th><th>Role</th><th>Verified</th><th>Joined</th><th>Update</th></tr></thead><tbody>${users.map((u) => `<tr><td>${esc(u.full_name)}</td><td>${esc(u.email)}</td><td><form method="post" action="/admin/users/${u.id}" class="inline-form"><input type="hidden" name="action" value="role"><select name="role"><option ${u.role === "student" ? "selected" : ""}>student</option><option ${u.role === "instructor" ? "selected" : ""}>instructor</option><option ${u.role === "admin" ? "selected" : ""}>admin</option></select><button class="btn btn--secondary btn--small" type="submit">Save</button></form></td><td>${u.email_verified ? "Yes" : `<form method="post" action="/admin/users/${u.id}" class="inline-form"><input type="hidden" name="action" value="verify"><button class="btn btn--secondary btn--small" type="submit">Verify</button></form>`}</td><td>${dateShort(u.created_at)}</td><td><form method="post" action="/admin/users/${u.id}" class="inline-form"><input type="hidden" name="action" value="reset"><button class="btn btn--secondary btn--small" type="submit">Send reset link</button></form></td></tr>`).join("")}</tbody></table></div></div></div></section>`;
}

export function adminCourses({ courses }) {
  return `<section class="section"><div class="container"><p class="eyebrow">Admin</p><h1>Courses</h1>${adminNav("/admin/courses")}
  <div class="card"><h2>Create a course</h2><form method="post" action="/admin/courses/create" class="form-grid form-grid--3"><div class="field"><label>Title *</label><input name="title" required></div><div class="field"><label>Slug</label><input name="slug" placeholder="auto from title"></div><div class="field"><label>Format</label><select name="format"><option value="traditional">Traditional online course</option><option value="practicum">Production-based practicum</option></select></div><div class="field"><label>Price (cents)</label><input name="price_cents" type="number" value="0" min="0"></div><div class="field"><label>Clock-hours</label><input name="clock_hours" type="number" step="0.5" value="0" min="0"></div><div class="field"><label>Audience</label><input name="audience"></div><div class="field field--full"><label>Subtitle</label><input name="subtitle"></div><div class="field field--full"><label>Description</label><textarea name="description" class="textarea-short"></textarea></div><div class="field field--full"><button class="btn btn--primary btn--small" type="submit">Create course</button></div></form></div>
  <div class="card table-card"><div class="table-wrap"><table class="table"><thead><tr><th>Course</th><th>Format</th><th>Price</th><th>Hours</th><th>Status</th><th>CPE</th><th></th></tr></thead><tbody>${courses.map((c) => `<tr><td><strong>${esc(c.title)}</strong><br><span class="muted small">${esc(c.slug)} · v${esc(c.version)}</span></td><td>${esc(c.format)}</td><td>${c.price_cents ? money(c.price_cents) : "Free"}</td><td>${c.clock_hours}</td><td>${c.retired ? `<span class="pill pill--muted">Retired</span>` : c.published ? `<span class="pill pill--ok">Published</span>` : `<span class="pill pill--warn">Draft</span>`}</td><td>${c.cpe_approved ? `<span class="pill pill--ok">Approved</span>` : `<span class="pill pill--muted">Not approved</span>`}</td><td><a class="btn btn--secondary btn--small" href="/admin/courses/${c.id}">Edit</a></td></tr>`).join("")}</tbody></table></div></div></div></section>`;
}

export function adminCourseEdit({ course, modules, tiers }) {
  return `<section class="section"><div class="container"><p class="eyebrow">Admin · Courses</p><h1>Edit: ${esc(course.title)}</h1>${adminNav("/admin/courses")}
  <div class="card"><h2>Course details</h2><form method="post" action="/admin/courses/${course.id}" class="form-grid">
    <input type="hidden" name="action" value="update">
    <div class="field"><label>Title *</label><input name="title" required value="${esc(course.title)}"></div><div class="field"><label>Subtitle</label><input name="subtitle" value="${esc(course.subtitle)}"></div>
    <div class="field"><label>Format</label><select name="format"><option value="traditional" ${course.format === "traditional" ? "selected" : ""}>Traditional</option><option value="practicum" ${course.format === "practicum" ? "selected" : ""}>Practicum</option></select></div>
    <div class="field"><label>Standard price (cents)</label><input name="price_cents" type="number" min="0" value="${course.price_cents}"></div><div class="field"><label>Clock-hours</label><input name="clock_hours" type="number" step="0.5" min="0" value="${course.clock_hours}"></div><div class="field"><label>Version</label><input name="version" value="${esc(course.version)}"></div>
    <div class="field field--full"><label>Audience</label><input name="audience" value="${esc(course.audience)}"></div><div class="field field--full"><label>Description</label><textarea name="description">${esc(course.description)}</textarea></div>
    <div class="field field--full"><button class="btn btn--primary btn--small" type="submit">Save course</button></div></form>
    <div class="form-actions status-actions"><form method="post" action="/admin/courses/${course.id}" class="inline-form"><input type="hidden" name="action" value="publish"><button class="btn btn--secondary btn--small" type="submit">${course.published ? "Unpublish" : "Publish"}</button></form><form method="post" action="/admin/courses/${course.id}" class="inline-form"><input type="hidden" name="action" value="retire"><button class="btn btn--secondary btn--small" type="submit">${course.retired ? "Restore" : "Retire"}</button></form><form method="post" action="/admin/courses/${course.id}" class="inline-form"><input type="hidden" name="action" value="cpe"><button class="btn btn--secondary btn--small" type="submit">${course.cpe_approved ? "Mark CPE not approved" : "Mark CPE approved"}</button></form></div>
    <p class="muted small">Retiring a course hides it from the catalog and new enrollment. Historical completion records and certificates stay intact.</p></div>
  <div class="card"><h2>Pricing tiers</h2>${tiers.length ? `<table class="table"><thead><tr><th>Label</th><th>Price</th><th>Seat limit</th><th>Active</th></tr></thead><tbody>${tiers.map((t) => `<tr><td>${esc(t.label)} (${esc(t.code)})</td><td>${money(t.amount_cents)}</td><td>${t.seats_limit || "None"}</td><td>${t.active ? "Yes" : "No"}</td></tr>`).join("")}</tbody></table>` : `<p class="muted">No pricing tiers. Free or single standard price.</p>`}<form method="post" action="/admin/courses/${course.id}" class="form-grid form-grid--3 form-spaced"><input type="hidden" name="action" value="add_tier"><div class="field"><label>Tier code</label><input name="code" required placeholder="e.g. spring"></div><div class="field"><label>Label</label><input name="label" required placeholder="Spring cohort"></div><div class="field"><label>Price (cents)</label><input name="amount_cents" type="number" min="0" required></div><div class="field"><label>Seat limit (optional)</label><input name="seats_limit" type="number" min="1"></div><div class="field"><label>&nbsp;</label><button class="btn btn--secondary btn--small" type="submit">Add tier</button></div></form></div>
  <div class="card"><h2>Modules</h2>${modules.map((m) => `<details class="module-edit"><summary><strong>Module ${m.position}: ${esc(m.title)}</strong> <span class="muted small">${m.duration_min} min</span></summary><form method="post" action="/admin/modules/${m.id}" class="form-stack"><input type="hidden" name="course_id" value="${course.id}"><div class="form-grid"><div class="field"><label>Title</label><input name="title" value="${esc(m.title)}" required></div><div class="field"><label>Duration (minutes)</label><input name="duration_min" type="number" min="0" value="${m.duration_min}"></div></div><div class="field"><label>Content (HTML allowed: p, h3, ul, li, strong, em)</label><textarea name="content_html" class="textarea-tall">${esc(m.content_html)}</textarea></div><div class="field"><label>Required activities (one per line)</label><textarea name="activities">${esc(JSON.parse(m.activities_json || "[]").join("\n"))}</textarea></div><button class="btn btn--primary btn--small" type="submit">Save module</button></form></details>`).join("")}
  <form method="post" action="/admin/courses/${course.id}" class="form-grid form-grid--3 form-spaced"><input type="hidden" name="action" value="add_module"><div class="field"><label>New module title</label><input name="title" required></div><div class="field"><label>Duration (min)</label><input name="duration_min" type="number" min="0" value="30"></div><div class="field"><label>&nbsp;</label><button class="btn btn--secondary btn--small" type="submit">Add module</button></div></form></div>
  </div></section>`;
}

export function adminEnrollments({ enrollments, instructors }) {
  return `<section class="section"><div class="container"><p class="eyebrow">Admin</p><h1>Enrollments</h1>${adminNav("/admin/enrollments")}
  <div class="card table-card"><div class="table-wrap"><table class="table"><thead><tr><th>Student</th><th>Course</th><th>Tier</th><th>Amount</th><th>Status</th><th>Enrolled</th><th>Actions</th></tr></thead><tbody>${enrollments.map((e) => `<tr><td>${esc(e.student_name)}<br><span class="muted small">${esc(e.email)}</span></td><td>${esc(e.course_title)}</td><td>${esc(e.tier)}</td><td>${money(e.amount_cents)}</td><td>${statusPill(e.status)}</td><td>${dateShort(e.enrolled_at)}</td><td><div class="inline-actions">${e.status === "pending_payment" ? `<form method="post" action="/admin/enrollments/${e.id}" class="inline-form"><input type="hidden" name="action" value="activate"><button class="btn btn--secondary btn--small" type="submit">Mark paid &amp; activate</button></form>` : ""}${e.status !== "cancelled" ? `<form method="post" action="/admin/enrollments/${e.id}" class="inline-form"><input type="hidden" name="action" value="cancel"><button class="btn btn--secondary btn--small" type="submit">Cancel</button></form>` : ""}</div></td></tr>`).join("")}</tbody></table></div></div></div></section>`;
}

export function adminReviews({ reviews, instructors }) {
  return `<section class="section"><div class="container"><p class="eyebrow">Admin</p><h1>Reviews</h1>${adminNav("/admin/reviews")}
  <div class="card table-card"><div class="table-wrap"><table class="table"><thead><tr><th>Review</th><th>Student</th><th>Round</th><th>Status</th><th>Instructor</th><th>Assign</th><th></th></tr></thead><tbody>${reviews.map((r) => `<tr><td>${esc(REVIEW_TITLES[r.review_number])}</td><td>${esc(r.student_name)}<br><span class="muted small">${esc(r.course_title)}</span></td><td>${r.round}</td><td>${statusPill(r.status)}</td><td>${esc(r.instructor_name || "Unassigned")}</td><td><form method="post" action="/admin/reviews/${r.id}/assign" class="inline-form"><select name="instructor_id"><option value="">Unassigned</option>${instructors.map((i) => `<option value="${i.id}" ${r.instructor_id === i.id ? "selected" : ""}>${esc(i.full_name)}</option>`).join("")}</select><button class="btn btn--secondary btn--small" type="submit">Save</button></form></td><td><a class="btn btn--secondary btn--small" href="/admin/reviews/${r.id}">View</a></td></tr>`).join("")}</tbody></table></div></div></div></section>`;
}

export function adminPayments({ payments, totals }) {
  return `<section class="section"><div class="container"><p class="eyebrow">Admin</p><h1>Payments</h1>${adminNav("/admin/payments")}
  <div class="stat-grid"><div class="stat"><strong>${money(totals.succeeded_cents)}</strong><span>Verified payments</span></div><div class="stat"><strong>${money(totals.pending_cents)}</strong><span>Pending payments</span></div><div class="stat"><strong>${totals.count}</strong><span>Transactions</span></div></div>
  <div class="card table-card"><div class="table-wrap"><table class="table"><thead><tr><th>When</th><th>Student</th><th>Course</th><th>Amount</th><th>Provider</th><th>Reference</th><th>Status</th></tr></thead><tbody>${payments.map((p) => `<tr><td>${dateTime(p.created_at)}</td><td>${esc(p.student_name)}</td><td>${esc(p.course_title)}</td><td>${money(p.amount_cents)}</td><td>${esc(p.provider)}</td><td><span class="mono">${esc(p.provider_ref || "—")}</span></td><td>${statusPill(p.status)}</td></tr>`).join("")}</tbody></table></div></div></div></section>`;
}

export function adminCompletions({ completions, settings }) {
  return `<section class="section"><div class="container"><p class="eyebrow">Admin · CPE compliance</p><h1>Completions &amp; CPE records</h1>${adminNav("/admin/completions")}
  <div class="card"><h2>CPE provider settings</h2><form method="post" action="/admin/cpe" class="form-grid"><div class="field"><label>Provider name</label><input name="provider_name" value="${esc(settings.provider_name)}"></div><div class="field"><label>Provider number</label><input name="provider_number" value="${esc(settings.provider_number)}" placeholder="Assigned TEA CPE provider number"></div><div class="field field--full"><button class="btn btn--primary btn--small" type="submit">Save provider settings</button></div></form><p class="muted small">Provider number is printed on new certificates once assigned. Existing certificates keep the provider number recorded at issue.</p></div>
  <div class="card table-card"><h2>Completion records (${completions.length})</h2><div class="table-wrap"><table class="table"><thead><tr><th>Certificate</th><th>Participant</th><th>Course / version</th><th>Completed</th><th>Hours</th><th>CPE at issue</th><th></th></tr></thead><tbody>${completions.map((c) => `<tr><td><span class="mono">${esc(c.certificate_number)}</span></td><td>${esc(c.student_name)}<br><span class="muted small">${esc(c.email)}</span></td><td>${esc(c.course_title)}<br><span class="muted small">v${esc(c.course_version)}</span></td><td>${esc(c.completion_date)}</td><td>${c.clock_hours}</td><td>${c.cpe_approved_at_issue ? `<span class="pill pill--ok">Approved</span>` : `<span class="pill pill--warn">Pending validation</span>`}</td><td><a class="btn btn--secondary btn--small" href="/certificates/${esc(c.certificate_number)}">Certificate</a></td></tr>`).join("")}</tbody></table></div>
  <p class="muted small">Retain provider records for at least seven years in line with Texas CPE requirements. Records preserve historical course versions after a course is retired.</p></div></div></section>`;
}

export function adminSupport({ requests }) {
  return `<section class="section"><div class="container"><p class="eyebrow">Admin</p><h1>Support requests</h1>${adminNav("/admin/support")}
  <div class="card table-card"><div class="table-wrap"><table class="table"><thead><tr><th>When</th><th>From</th><th>Subject</th><th>Message</th><th>Status</th><th></th></tr></thead><tbody>${requests.map((r) => `<tr><td>${dateTime(r.created_at)}</td><td>${esc(r.name)}<br><span class="muted small">${esc(r.email)}</span></td><td>${esc(r.subject)}</td><td>${esc(r.message)}</td><td>${statusPill(r.status)}</td><td><form method="post" action="/admin/support/${r.id}" class="inline-form"><input type="hidden" name="status" value="${r.status === "open" ? "closed" : "open"}"><button class="btn btn--secondary btn--small" type="submit">${r.status === "open" ? "Close" : "Reopen"}</button></form></td></tr>`).join("")}</tbody></table></div></div></div></section>`;
}

export function adminAudit({ logs }) {
  return `<section class="section"><div class="container"><p class="eyebrow">Admin</p><h1>Audit log</h1>${adminNav("/admin/audit")}
  <div class="card table-card"><div class="table-wrap"><table class="table"><thead><tr><th>When</th><th>Actor</th><th>Action</th><th>Details</th></tr></thead><tbody>${logs.map((a) => `<tr><td>${dateTime(a.created_at)}</td><td>${esc(a.actor_name || "System")}</td><td>${esc(a.action)}</td><td>${esc(a.details)}</td></tr>`).join("")}</tbody></table></div></div></div></section>`;
}

export function adminReviewWrapper(...args) {
  return reviewPage(...args);
}
