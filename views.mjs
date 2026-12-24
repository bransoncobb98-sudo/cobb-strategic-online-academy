import { esc, money } from "./security.mjs";

export const PROVIDER = "Cobb Strategic Leadership & Behavior Services LLC";
export const PROVIDER_NUMBER = "910105";
const POLICY_UPDATED = "December 24, 2026";

export function layout({ title, description = "", user = null, body, notice = "", error = "", active = "" }) {
  const portalLink = user ? (user.role === "admin" ? "/admin" : user.role === "instructor" ? "/instructor" : "/dashboard") : "/login";
  const portalLabel = user ? (user.role === "admin" ? "Admin" : user.role === "instructor" ? "Instructor" : "My Dashboard") : "Log in";
  const nav = [
    ["/", "Home"],
    ["/courses", "Courses"],
    ["/about", "About"],
    ["/cpe", "CPE"],
    ["/faq", "FAQ"],
    ["/contact", "Contact"],
  ];
  const links = nav.map(([href, label]) => `<a class="nav-link${active === href ? " is-active" : ""}" href="${href}">${label}</a>`).join("");
  const authArea = user
    ? `<div class="nav-user"><a class="btn btn--small btn--primary" href="${portalLink}">${portalLabel}</a><span class="nav-name">${esc(user.full_name)}</span><form method="post" action="/logout" class="inline-form"><button class="link-btn" type="submit">Log out</button></form></div>`
    : `<div class="nav-user"><a class="nav-link" href="/login">Log in</a><a class="btn btn--small btn--primary" href="/register">Create account</a></div>`;
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>${esc(title)} | Cobb Strategic Online Academy</title>
<meta name="description" content="${esc(description)}">
<link rel="icon" href="/assets/favicon.svg" type="image/svg+xml">
<link rel="stylesheet" href="/assets/academy.css">
</head>
<body>
<a class="skip-link" href="#main">Skip to content</a>
<header class="site-header">
  <div class="container header-inner">
    <a class="brand" href="/" aria-label="Cobb Strategic Online Academy home">
      <img class="brand-logo" src="/assets/cobb-logo.svg" alt="Cobb Strategic logo" width="970" height="628">
      <span class="brand-text"><span class="brand-parent">Cobb Strategic</span><span class="brand-name">Online Academy</span></span>
    </a>
    <button class="nav-toggle" type="button" aria-label="Open navigation" aria-expanded="false" aria-controls="site-nav"><span></span></button>
    <nav class="site-nav" id="site-nav" aria-label="Main navigation">
      ${links}
      <div class="nav-mobile-auth">${authArea}</div>
    </nav>
    <div class="nav-desktop-auth">${authArea}</div>
  </div>
</header>
${notice ? `<div class="flash flash--ok" role="status"><div class="container">${esc(notice)}</div></div>` : ""}
${error ? `<div class="flash flash--error" role="alert"><div class="container">${esc(error)}</div></div>` : ""}
<main id="main">${body}</main>
<footer class="site-footer">
  <div class="container footer-grid">
    <div>
      <div class="footer-brand"><img src="/assets/cobb-logo.svg" alt="Cobb Strategic logo" width="970" height="628"><span>Cobb Strategic Online Academy</span></div>
      <p>Practical, reflective, instructor-supported professional development for Texas educators. A program of ${PROVIDER}.</p>
    </div>
    <div><h3>Academy</h3><ul><li><a href="/courses">Course catalog</a></li><li><a href="/about">About the Academy</a></li><li><a href="/cpe">CPE information</a></li><li><a href="/faq">FAQ</a></li></ul></div>
    <div><h3>Support</h3><ul><li><a href="/contact">Contact and support</a></li><li><a href="/verify">Verify a certificate</a></li><li><a href="/login">Student login</a></li><li><a href="https://www.cobbllc.net/">cobbllc.net</a></li></ul></div>
    <div><h3>Parent organization</h3><p>${PROVIDER}<br>Based in Texas: in-person across Texas, virtual anywhere.</p></div>
  </div>
  <div class="container footer-bottom"><p>&copy; ${new Date().getFullYear()} ${PROVIDER}. All rights reserved.</p><nav class="footer-legal" aria-label="Policies"><a href="/privacy">Privacy Policy</a><a href="/terms">Terms of Use</a><a href="/refunds">Refund and Cancellation Policy</a></nav><p>Lead Strategically. Transform Intentionally.</p></div>
</footer>
<script src="/assets/academy.js" defer></script>
</body>
</html>`;
}

function courseCard(c) {
  const price = c.price_cents > 0 ? money(c.price_cents) : "Free";
  return `<article class="card course-card">
    <div class="card-top"><span class="pill">${c.format === "practicum" ? "Practicum" : "Online course"}</span><span class="pill pill--gold">${c.cpe_approved ? `${c.clock_hours} CPE hrs` : c.clock_hours > 0 ? `${c.clock_hours} clock-hrs (proposed)` : "Orientation"}</span></div>
    <h3>${esc(c.title)}</h3>
    <p class="muted">${esc(c.subtitle)}</p>
    <div class="course-meta"><span>${c.format === "practicum" ? "Instructor-supported" : "Self-paced"}</span><span>${price}</span></div>
    <a class="btn btn--secondary btn--small" href="/courses/${esc(c.slug)}">View course</a>
  </article>`;
}

export function publicHome(courses) {
  const featured = courses.find((c) => c.slug === "production-practice-lab") || courses[0];
  return `
<section class="hero">
  <div class="container hero-grid">
    <div>
      <p class="eyebrow">Texas educator professional development</p>
      <h1>Professional learning that changes what you <span class="accent">do</span>.</h1>
      <p class="lead">Cobb Strategic Online Academy offers practical, self-paced, instructor-supported courses for Texas educators. Start with theatre and fine arts, and grow from there.</p>
      <div class="hero-actions"><a class="btn btn--primary" href="/courses${featured ? "/" + featured.slug : ""}">Explore The Production Practice Lab</a><a class="btn btn--secondary" href="/courses">Browse courses</a></div>
      <p class="hero-note">A program of ${PROVIDER}, a Texas Education Agency-approved Continuing Professional Education (CPE) provider (#910105).</p>
    </div>
    <div class="hero-card">
      <p class="eyebrow eyebrow--light">Flagship practicum</p>
      <h2>The Production Practice Lab</h2>
      <p>A reflective professional learning experience for theatre educators. Seven flexible modules. A persistent Production Journal. Three instructor-reviewed checkpoints.</p>
      <ul class="check-list check-list--light"><li>Connect learning to a real production</li><li>Instructor feedback on your work</li><li>Proposed 6 instructional clock-hours</li><li>Founding cohort: $49</li></ul>
      <a class="btn btn--light" href="/courses/production-practice-lab">See the course</a>
    </div>
  </div>
</section>
<section class="trust-strip"><div class="container trust-grid">
  <div><strong>Self-paced</strong><span>Start at any stage of your production</span></div>
  <div><strong>Instructor-supported</strong><span>Three formal review checkpoints</span></div>
  <div><strong>Applied learning</strong><span>Document growth on real work</span></div>
  <div><strong>CPE documentation</strong><span>Completion records and certificates</span></div>
</div></section>
<section class="section">
  <div class="container">
    <div class="section-head"><p class="eyebrow">Why the Academy</p><h2>Learning should not end when the video ends.</h2><p>Traditional online PD often stops at a recorded presentation and a quiz. The Academy asks educators to examine current practice, apply new strategies, evaluate results, and plan what comes next.</p></div>
    <div class="grid grid--3">
      <div class="card"><div class="num">01</div><h3>Relevant to your real work</h3><p>Course activities connect directly to your classroom, program, and production responsibilities.</p></div>
      <div class="card"><div class="num">02</div><h3>Reflection with feedback</h3><p>Write, submit, and revise. Instructors respond with rubric-based feedback and clear next steps.</p></div>
      <div class="card"><div class="num">03</div><h3>Documented growth</h3><p>Completion is validated against course requirements before certificates and CPE records are issued.</p></div>
    </div>
  </div>
</section>
<section class="section section--cream">
  <div class="container">
    <div class="section-head"><p class="eyebrow">Who it is for</p><h2>Built first for Texas fine arts educators.</h2><p>The initial audience is Texas classroom teachers, especially theatre, technical theatre, visual arts, music, dance, and elective educators. The Academy will expand to more educator topics over time.</p></div>
    <div class="grid grid--4 audience-grid">
      <div class="mini-card"><h3>Theatre directors</h3><p>Strengthen production planning, rehearsal leadership, and reflection.</p></div>
      <div class="mini-card"><h3>Technical directors</h3><p>Examine technical preparation, safety, and decision-making under pressure.</p></div>
      <div class="mini-card"><h3>Stage managers</h3><p>Build communication, documentation, and production coordination practices.</p></div>
      <div class="mini-card"><h3>Fine arts teachers</h3><p>Apply a reflective professional learning model to your own program.</p></div>
    </div>
  </div>
</section>
<section class="section">
  <div class="container">
    <div class="section-head"><p class="eyebrow">Course catalog</p><h2>Start with the flagship practicum.</h2></div>
    <div class="grid grid--2">${courses.map(courseCard).join("")}</div>
  </div>
</section>
<section class="cta-band">
  <div class="container cta-inner">
    <div><h2>Ready to connect professional learning to your production?</h2><p>Join the founding cohort of The Production Practice Lab, or start with the free orientation course.</p></div>
    <div class="cta-actions"><a class="btn btn--light" href="/courses/production-practice-lab">View the Lab</a><a class="btn btn--outline-light" href="/register">Create an account</a></div>
  </div>
</section>`;
}

export function publicAbout() {
  return `
<section class="page-hero"><div class="container"><p class="eyebrow">About the Academy</p><h1>A different approach to online professional development.</h1><p class="lead">Cobb Strategic Online Academy is an online professional development platform operated by ${PROVIDER}, a Texas Education Agency-approved Continuing Professional Education (CPE) provider (#910105).</p></div></section>
<section class="section"><div class="container narrow prose">
  <h2>Our mission</h2>
  <p>Meaningful professional development should influence what educators actually do. Learning should not end when an educator finishes a video or a quiz. It should help educators examine current practices, apply new strategies, evaluate results, and identify areas for continued growth.</p>
  <h2>Instructional philosophy</h2>
  <ul class="tick-list">
    <li>Relevant to actual educator responsibilities.</li>
    <li>Connected to applicable professional standards.</li>
    <li>Flexible enough to accommodate educators' schedules.</li>
    <li>Designed around meaningful learning activities.</li>
    <li>Supported by appropriate instructor feedback.</li>
    <li>Documented through measurable learning outcomes.</li>
  </ul>
  <h2>Two course formats</h2>
  <p><strong>Traditional online courses</strong> include instructional modules, videos or presentations, reading materials, downloadable resources, knowledge checks, final assessments, course evaluations, and completion documentation.</p>
  <p><strong>Production-based practicums</strong> connect structured professional learning with an educator's real responsibilities. Participants set a professional learning focus, apply concepts in their setting, keep a structured Production Journal, receive instructor feedback, revise work when needed, and complete a final reflection and assessment.</p>
  <h2>Who we serve</h2>
  <p>The initial audience is Texas classroom teachers, particularly educators in fine arts and elective disciplines: theatre, technical theatre, visual arts, music, dance, and enrichment programs. The flagship course focuses on theatre educators and directors.</p>
  <h2>Parent organization</h2>
  <p>${PROVIDER} provides leadership development, behavior consulting, and practical training for schools, non-profits, private industry, and individual leaders. Learn more at <a href="https://www.cobbllc.net/">cobbllc.net</a>.</p>
  <h2>CPE provider status</h2>
  <p>${PROVIDER} is approved by the Texas Education Agency as a Continuing Professional Education (CPE) provider, provider #910105. Course-level CPE eligibility and clock-hours are shown on each course page. The Production Practice Lab is proposed for 6 instructional clock-hours and is marked pending until the Academy records its course approval.</p>
</div></section>`;
}

export function publicCatalog(courses) {
  return `
<section class="page-hero"><div class="container"><p class="eyebrow">Course catalog</p><h1>Courses for real educator practice.</h1><p class="lead">Self-paced online courses and production-based practicums. New courses will be added in fine arts and elective education.</p></div></section>
<section class="section"><div class="container"><div class="grid grid--2">${courses.map(courseCard).join("")}</div>
<p class="muted catalog-note">More courses are planned, including Stage Management Lab, Technical Design Lab, Scenic Production Lab, and Directing and Production Leadership Lab. <a href="/contact">Tell us what you want to see.</a></p></div></section>`;
}

export function publicCourse({ course, modules, tiers, enrolled, user, stripeEnabled, demoPayments }) {
  const objectives = course.slug === "production-practice-lab" ? [
    "Evaluate the artistic, instructional, and organizational goals of a theatrical production.",
    "Analyze how production planning and collaboration influence production effectiveness.",
    "Apply strategies for managing rehearsals, technical preparation, and production operations.",
    "Evaluate problem-solving and decision-making practices during production.",
    "Analyze the relationship between production responsibilities and student learning.",
    "Develop strategies for improving future production processes through structured reflection.",
  ] : [];
  const totalMin = modules.reduce((sum, m) => sum + m.duration_min, 0);
  const tierRows = tiers.map((t) => {
    const used = t.used || 0;
    const full = t.seats_limit && used >= t.seats_limit;
    return `<tr><td>${esc(t.label)}</td><td>${money(t.amount_cents)}</td><td>${t.seats_limit ? `${Math.max(0, t.seats_limit - used)} of ${t.seats_limit} left` : "Open"}</td></tr>`;
  }).join("");
  let enrollArea = "";
  if (!course.published || course.retired) {
    enrollArea = `<div class="notice-box">This course is not open for enrollment right now.</div>`;
  } else if (course.price_cents === 0) {
    enrollArea = user
      ? enrolled ? `<a class="btn btn--primary" href="/courses/${esc(course.slug)}/learn">Go to course</a>` : `<form method="post" action="/enroll"><input type="hidden" name="course_id" value="${course.id}"><button class="btn btn--primary" type="submit">Enroll free</button></form>`
      : `<a class="btn btn--primary" href="/login?next=/courses/${esc(course.slug)}">Log in to enroll</a><a class="btn btn--secondary" href="/register">Create an account</a>`;
  } else if (enrolled) {
    enrollArea = enrolled.status === "pending_payment"
      ? `<div class="notice-box">Your enrollment is pending payment.${stripeEnabled ? " Return to checkout or refresh this page." : ""}</div><a class="btn btn--secondary" href="/dashboard">View dashboard</a>`
      : `<a class="btn btn--primary" href="/courses/${esc(course.slug)}/learn">Go to course</a>`;
  } else if (!user) {
    enrollArea = `<a class="btn btn--primary" href="/login?next=/courses/${esc(course.slug)}">Log in to enroll</a><a class="btn btn--secondary" href="/register">Create an account</a>`;
  } else if (tiers.length) {
    enrollArea = `<form method="post" action="/enroll" class="enroll-form"><input type="hidden" name="course_id" value="${course.id}"><label for="tier">Choose your enrollment price</label><select id="tier" name="tier">${tiers.map((t) => { const full = t.seats_limit && (t.used || 0) >= t.seats_limit; return `<option value="${esc(t.code)}" ${full ? "disabled" : ""}>${esc(t.label)} — ${money(t.amount_cents)}${full ? " (full)" : ""}</option>`; }).join("")}</select><button class="btn btn--primary" type="submit">Enroll${stripeEnabled ? " and pay" : ""}</button>${!stripeEnabled && !demoPayments ? '<p class="muted small">Online card payment is not connected yet. We will email you a payment link, or an administrator can activate your enrollment.</p>' : ""}${demoPayments && !stripeEnabled ? '<p class="muted small">Test mode: payment is simulated for local testing only.</p>' : ""}</form>`;
  } else {
    enrollArea = `<form method="post" action="/enroll"><input type="hidden" name="course_id" value="${course.id}"><button class="btn btn--primary" type="submit">Enroll</button></form>`;
  }
  const moduleList = modules.map((m) => `<li><span class="module-num">${m.position}</span><div><strong>${esc(m.title)}</strong><span>${m.duration_min} minutes${m.required_beginning ? " · Begin here" : ""}${m.required_end ? " · Finish here" : ""}</span></div></li>`).join("");
  return `
<section class="page-hero"><div class="container"><nav class="crumb"><a href="/">Home</a><span>/</span><a href="/courses">Courses</a><span>/</span><span>${esc(course.title)}</span></nav><p class="eyebrow">${course.format === "practicum" ? "Production-based practicum" : "Online course"}</p><h1>${esc(course.title)}</h1><p class="lead">${esc(course.subtitle)}</p><div class="hero-actions"><span class="pill">${course.price_cents ? money(course.price_cents) : "Free"}</span><span class="pill">${course.clock_hours} instructional clock-hours ${course.cpe_approved ? "" : "(proposed)"}</span><span class="pill">Self-paced</span>${course.format === "practicum" ? '<span class="pill">Instructor-supported</span>' : ""}</div></div></section>
<section class="section"><div class="container detail-layout">
  <div class="detail-main">
    <h2>Overview</h2><p>${esc(course.description)}</p>
    <p><strong>Audience:</strong> ${esc(course.audience || "Texas educators")}</p>
    ${course.cpe_approved ? `<p class="pill pill--gold">Approved for ${course.clock_hours} CPE clock-hours.</p>` : course.clock_hours > 0 ? `<p class="muted"><em>CPE note: ${course.clock_hours} instructional clock-hours is a proposed allocation. Final clock-hour eligibility is pending validation against current Texas CPE rules. You will receive a completion certificate and a record of completed hours; CPE credit is awarded only when the course is approved.</em></p>` : `<p class="muted"><em>This orientation course is not a CPE-bearing course.</em></p>`}
    ${objectives.length ? `<h2>Learning objectives</h2><ul class="tick-list">${objectives.map((o) => `<li>${esc(o)}</li>`).join("")}</ul>` : ""}
    <h2>${modules.length} instructional modules</h2><p class="muted">${course.format === "practicum" ? "Begin with Module 1. Modules 2–6 may be completed in any order. Finish with Module 7. All required activities must still be completed." : "Complete the modules in order at your own pace."} Total: ${totalMin} minutes.</p>
    <ol class="module-list">${moduleList}</ol>
    ${course.format === "practicum" ? `
    <h2>The Production Journal</h2><p>The signature feature of the Lab. Each participant establishes a Production Profile and keeps a persistent journal throughout the course. Every entry records context, analysis, application, reflection, future practice, and optional evidence.</p>
    <div class="grid grid--2"><div class="mini-card"><h3>Versioned submissions</h3><p>Save drafts, submit completed entries, and revise returned work. Previous submissions are preserved.</p></div><div class="mini-card"><h3>Three instructor reviews</h3><p>Production Planning, Production Application, and Final Professional Reflection. Rubric scores 1–4 with written feedback. Target turnaround: five business days.</p></div></div>
    <h2>Completion requirements</h2><ul class="tick-list"><li>Production Profile and all seven modules complete.</li><li>All required learning activities and journal entries submitted.</li><li>Three approved instructor reviews and any required revisions.</li><li>Final assessment passed and course evaluation submitted.</li><li>Completion validated by the Academy before the certificate is issued.</li></ul>` : `<h2>Completion requirements</h2><ul class="tick-list"><li>All modules complete.</li><li>Final assessment passed.</li><li>Course evaluation submitted.</li></ul>`}
  </div>
  <aside class="detail-aside">
    <div class="card enroll-card">
      <h2>Enrollment</h2>
      ${enrolled ? `<p class="pill pill--gold">${enrolled.status === "completed" ? "Completed" : enrolled.status === "pending_payment" ? "Pending payment" : "Enrolled"}</p>` : ""}
      <div class="enroll-actions">${enrollArea}</div>
      <p class="muted small">By enrolling, you agree to our <a href="/terms">Terms of Use</a>, <a href="/privacy">Privacy Policy</a>, and <a href="/refunds">Refund and Cancellation Policy</a>.</p>
      ${tierRows ? `<h3>Individual pricing</h3><table class="table table--compact"><thead><tr><th>Category</th><th>Price</th><th>Status</th></tr></thead><tbody>${tierRows}</tbody></table><p class="muted small">Founding cohort is limited to 15 participants. Returning participant price: $69.</p>` : ""}
      ${course.slug === "production-practice-lab" ? `<h3>Group and district pricing</h3><table class="table table--compact"><thead><tr><th>Educators</th><th>Total</th><th>Each</th></tr></thead><tbody><tr><td>1</td><td>$89</td><td>$89</td></tr><tr><td>5</td><td>$375</td><td>$75</td></tr><tr><td>10</td><td>$650</td><td>$65</td></tr><tr><td>25</td><td>$1,375</td><td>$55</td></tr></tbody></table><p class="muted small">Group pricing assumes the same instructor review requirements for every participant. For purchase orders and group enrollment, <a href="/contact">contact the Academy</a>.</p>` : ""}
      <p class="muted small">Service area: online, self-paced, instructor-supported. The Academy is based in Texas.</p>
    </div>
  </aside>
</div></section>`;
}

export function publicCpe() {
  return `
<section class="page-hero"><div class="container"><p class="eyebrow">CPE information</p><h1>CPE credit and records, handled carefully.</h1><p class="lead">${PROVIDER} is a Texas Education Agency-approved Continuing Professional Education (CPE) provider (#910105). The Academy verifies every completion requirement before it issues a certificate.</p></div></section>
<section class="section"><div class="container narrow prose">
  <div class="notice-box"><strong>Current status:</strong> ${PROVIDER} is an approved Texas Education Agency Continuing Professional Education (CPE) provider (#910105). The Production Practice Lab is proposed for 6 instructional clock-hours. Course eligibility, clock-hour calculations, and documentation procedures are being validated against current Texas CPE rules before course-level CPE credit is offered. Completion certificates issued before course approval record completed clock-hours but do not claim CPE credit.</div>
  <h2>What a completion document includes</h2>
  <ul class="tick-list"><li>Provider name and Texas CPE provider number (#910105).</li><li>Educator's legal name and course title.</li><li>Course identification and version.</li><li>Completion date and creditable clock-hours.</li><li>Activity content description.</li><li>Unique certificate identification number and verification information.</li></ul>
  <h2>How completion is verified</h2>
  <p>Before a certificate is generated, the Academy checks that the participant completed every required module and learning activity, submitted all journal entries and required artifacts, received approved instructor reviews, passed the final assessment, and submitted the course evaluation. The server validates these requirements; the browser cannot grant completion.</p>
  <h2>Recordkeeping</h2>
  <p>The Academy keeps enrollment information, course title and version, course content and objectives, activity dates, creditable clock-hours, assessment results, required submissions, instructor review records, completion dates, and certificate details. Provider records are retained to meet the applicable Texas CPE seven-year retention requirement.</p>
  <h2>Verify a certificate</h2>
  <form class="inline-search" method="get" action="/verify"><label for="number">Certificate number</label><input id="number" name="number" placeholder="CSOA-2026-XXXXXXXX" required><button class="btn btn--primary btn--small" type="submit">Verify</button></form>
</div></section>`;
}

export function publicFaq() {
  const items = [
    ["Who is the Academy for?", "The initial audience is Texas classroom teachers, especially theatre and fine arts educators. The flagship course serves theatre directors, technical directors, production directors, stage managers, designers, and theatre educators."],
    ["Is the Academy a CPE provider?", `Yes. ${PROVIDER} is a Texas Education Agency-approved Continuing Professional Education (CPE) provider (#910105). Each course's CPE eligibility and clock-hours are validated before course-level CPE credit is offered. The Production Practice Lab is proposed for 6 clock-hours and is pending validation.`],
    ["How long do I have to finish a course?", "Courses are self-paced with a flexible timeline. You may enroll at any stage of your production, including preproduction, rehearsals, performances, or postproduction. If your production has already closed, use existing documentation and retrospective analysis."],
    ["Can I complete modules in any order?", "In The Production Practice Lab, begin with Module 1. Modules 2–6 may be completed in any order. Finish with Module 7. All required activities must still be completed."],
    ["How does instructor feedback work?", "The Lab requires three formal instructor reviews: Production Planning, Production Application, and Final Professional Reflection. Each uses a 1–4 rubric and written feedback. The target turnaround is five business days. Submissions scored Developing or Incomplete receive feedback and a chance to revise."],
    ["Are you judging my production's artistic quality?", "No. Instructors evaluate your professional analysis, application, reflection, and future practice. They are not scoring whether the production itself was artistically successful."],
    ["What is your privacy guidance for uploads?", "Upload only what you need to document your learning. Do not upload identifiable student information unless there is a documented, authorized need and appropriate privacy protections are in place."],
    ["How do payments work?", "Individual enrollment uses per-course pricing. Paid enrollment becomes active only after payment is verified by the server. Group and district purchases can be arranged through the contact page."],
    ["Can I get a refund or support?", "Paid enrollment is covered by our Refund and Cancellation Policy. For support or a refund request, contact the Academy through the support page. A support request record is created so your question is not lost."],
  ];
  return `
<section class="page-hero"><div class="container"><p class="eyebrow">Frequently asked questions</p><h1>Questions educators ask.</h1></div></section>
<section class="section"><div class="container narrow">${items.map(([q, a]) => `<details class="faq"><summary>${esc(q)}</summary><p>${esc(a)}</p></details>`).join("")}<p class="muted">Still have a question? <a href="/contact">Contact the Academy.</a></p></div></section>`;
}

function policyHero(eyebrow, title, lead) {
  return `<section class="page-hero"><div class="container"><p class="eyebrow">${eyebrow}</p><h1>${title}</h1><p class="lead">${lead}</p></div></section>`;
}

export function publicPrivacy() {
  return `
${policyHero("Privacy Policy", "Your privacy matters.", `How ${PROVIDER} collects, uses, and protects personal information for Cobb Strategic Online Academy.`)}
<section class="section"><div class="container narrow prose">
  <p class="muted small">Effective date: ${POLICY_UPDATED}</p>
  <p>The Academy is operated by ${PROVIDER}, an approved Texas Education Agency Continuing Professional Education (CPE) provider (#910105). This policy covers the Academy website, student and instructor portals, and related services.</p>
  <h2>Information we collect</h2>
  <ul class="tick-list">
    <li><strong>Account information:</strong> your full name, email address, password (stored only as a secure hash), account role, and email verification status.</li>
    <li><strong>Enrollment and payment records:</strong> course, price tier, amount, enrollment and payment status, and payment provider reference. Card payments are processed by Stripe. We do not receive or store full card numbers.</li>
    <li><strong>Coursework:</strong> Production Profiles, Production Journal entries and versions, supporting artifacts, activity responses, assessment answers and results, course evaluations, instructor review scores and feedback, completion records, and certificates.</li>
    <li><strong>Support requests:</strong> the name, email, subject, and message you send through the contact page or by email.</li>
    <li><strong>Technical data:</strong> a session cookie used to keep you logged in, and limited server logs needed to operate and secure the site.</li>
  </ul>
  <h2>How we use information</h2>
  <p>We use personal information to provide courses and instructor feedback, verify completion requirements, issue and verify certificates, keep CPE and completion records, process payments, send transactional emails (account verification, password reset, review notices, certificate notices, support replies), answer support requests, secure the site, and meet legal and recordkeeping duties.</p>
  <h2>Cookies and no Google tools</h2>
  <p>The Academy uses one session cookie, <span class="mono">academy_session</span>, to keep signed-in users logged in. We do not use advertising cookies, third-party tracking cookies, or Google products.</p>
  <h2>How we share information</h2>
  <ul class="tick-list">
    <li><strong>Service providers:</strong> Render (hosting and persistent storage), Stripe (payment processing), and Resend (transactional email), as needed to run the Academy.</li>
    <li><strong>Academy staff:</strong> instructors and administrators view only the information needed for enrollment, review, completion, payment, and support tasks.</li>
    <li><strong>Certificate verification:</strong> the public verification page shows the participant's name, course title, completion date, clock-hours and CPE status, provider name and number, certificate number, and course version to verify a certificate.</li>
    <li><strong>Legal and safety:</strong> information may be disclosed when required by law, or to protect the rights, safety, and security of the Academy, its users, or others.</li>
  </ul>
  <p>We do not sell personal information.</p>
  <h2>Uploads and student information</h2>
  <p>Supporting artifacts are stored in a private folder and are available only to the participant, their instructors, and administrators. Upload only what you need to document your learning. Do not upload identifiable student information unless there is a documented, authorized need and appropriate privacy protections are in place.</p>
  <h2>Retention</h2>
  <p>We keep account, enrollment, coursework, payment, completion, and certificate records while your account is active and as needed to provide the service. Completion and CPE records are kept for at least seven years after completion, as required for Texas CPE records. Backup copies may remain until overwritten. We may keep information longer when required by law or for payment, audit, or dispute needs.</p>
  <h2>Security</h2>
  <p>Passwords are stored as secure hashes. Uploaded files are kept outside the public web folder. Access is limited by role and login checks, and production traffic uses HTTPS. No online system is completely secure, so protect your password and contact us right away if you think your account was accessed without permission.</p>
  <h2>Your choices</h2>
  <p>You may ask to review, correct, export, or delete your personal information by using the <a href="/contact">Contact and Support</a> page or emailing <a href="mailto:bransoncobb@cobbllc.net">bransoncobb@cobbllc.net</a>. We may need to verify your identity. Some records cannot be deleted immediately because CPE, payment, or other legal records must be kept.</p>
  <h2>Educators, not students</h2>
  <p>The Academy is for educators and related professionals. It is not directed to students under 18. Do not create accounts for students or upload student education records unless you have documented authorization and follow applicable privacy laws.</p>
  <h2>Changes and contact</h2>
  <p>We may update this policy. The effective date at the top shows the latest version. Questions can go to the <a href="/contact">Contact and Support</a> page or <a href="mailto:bransoncobb@cobbllc.net">bransoncobb@cobbllc.net</a>.</p>
</div></section>`;
}

export function publicTerms() {
  return `
${policyHero("Terms of Use", "Clear terms for using the Academy.", `The rules for accounts, enrollment, coursework, and certificates at Cobb Strategic Online Academy.`)}
<section class="section"><div class="container narrow prose">
  <p class="muted small">Effective date: ${POLICY_UPDATED}</p>
  <p>These Terms of Use apply to Cobb Strategic Online Academy, operated by ${PROVIDER}.</p>
  <h2>Acceptance of these terms</h2>
  <p>By creating an account, enrolling in a course, or using the Academy, you agree to these Terms of Use, our <a href="/privacy">Privacy Policy</a>, and our <a href="/refunds">Refund and Cancellation Policy</a>. If you do not agree, do not use the Academy.</p>
  <h2>Eligibility and your account</h2>
  <p>The Academy is for educators and related professionals who are at least 18 years old. Provide accurate information, including your legal name, because it appears on your completion certificate. Keep your password private. You are responsible for activity under your account. Tell us right away about unauthorized use.</p>
  <h2>Enrollment and payment</h2>
  <ul class="tick-list">
    <li>Prices, seat limits, and group pricing are shown on each course page. Founding cohort seats are limited to 15 participants.</li>
    <li>Individual card payments are processed by Stripe. Group and district purchases may be handled by written quote, invoice, or purchase order.</li>
    <li>A paid enrollment becomes active only after the Academy verifies payment. Unpaid enrollments do not give access to paid course content and may be cancelled if payment is not completed.</li>
    <li>Each enrollment covers one participant. Group pricing covers one enrollment for each listed participant.</li>
  </ul>
  <h2>Course access and completion</h2>
  <p>Courses are self-paced. Instructor review turnarounds shown on the site are targets, not guarantees. You must complete every required activity, journal entry, review, assessment, and evaluation. The Academy verifies completion on the server before it issues a certificate. Assessment retakes are allowed under the course rules. Certificates can be checked on the public verification page.</p>
  <h2>CPE credit</h2>
  <p>${PROVIDER} is an approved Texas Education Agency Continuing Professional Education (CPE) provider (#910105). Each course page lists the course's CPE status and clock-hours. The Production Practice Lab is proposed for 6 instructional clock-hours and is marked pending until course approval is recorded. Certificates record the CPE status at the time of issue. Your school district or certifying authority decides whether to accept a course for CPE credit or certificate renewal.</p>
  <h2>Acceptable use</h2>
  <p>Do not use the Academy for unlawful purposes, try to access another person's account or data, interfere with the site, share your account, submit another person's work as your own, remove ownership notices, resell course access, or upload unlawful, harmful, or unauthorized material. Do not upload identifiable student information unless you have documented authorization and follow applicable privacy laws. The Academy may remove content or suspend an account that violates these rules.</p>
  <h2>Your work and course materials</h2>
  <p>You keep ownership of your Production Profile, journal entries, artifacts, and other work you create. You give the Academy permission to store, review, evaluate, and keep that work to provide the course, issue certificates, and meet CPE and legal recordkeeping rules. The course content, site design, rubrics, and materials provided by the Academy belong to ${PROVIDER}. You may use them for your personal, non-commercial learning during your enrollment. Do not copy or share them for other purposes.</p>
  <h2>Third-party services</h2>
  <p>Payments are handled by Stripe, email delivery by Resend, and hosting by Render. Those services have their own terms and privacy policies. The Academy is not responsible for their independent acts or outages.</p>
  <h2>Changes and availability</h2>
  <p>We may correct errors, update courses, or change site features. We may suspend access for maintenance, security, or violations of these terms. If we cancel a course, the <a href="/refunds">Refund and Cancellation Policy</a> applies.</p>
  <h2>Disclaimers and limits</h2>
  <p>The Academy provides educational content and records. It does not promise a specific job, certificate renewal result, or other outcome. Except as required by law, the site and courses are provided "as is" and "as available." To the extent allowed by law, ${PROVIDER} is not liable for indirect, incidental, or consequential damages from use of the Academy. Nothing in these terms limits rights you have under Texas or federal law.</p>
  <h2>Governing law and contact</h2>
  <p>These terms are governed by the laws of the State of Texas, without regard to conflict-of-law rules. Questions can go to the <a href="/contact">Contact and Support</a> page or <a href="mailto:bransoncobb@cobbllc.net">bransoncobb@cobbllc.net</a>.</p>
</div></section>`;
}

export function publicRefundPolicy() {
  return `
${policyHero("Refund and Cancellation Policy", "Fair refund and cancellation rules.", `How refunds, cancellations, and group purchases work at Cobb Strategic Online Academy.`)}
<section class="section"><div class="container narrow prose">
  <p class="muted small">Effective date: ${POLICY_UPDATED}</p>
  <p>This policy covers paid enrollments in Cobb Strategic Online Academy courses, unless a separate written quote or purchase order says otherwise.</p>
  <h2>Before you pay</h2>
  <p>A pending enrollment does not give access to paid course content. You may ask to cancel a pending enrollment at no cost. Unpaid enrollments may be cancelled after a reasonable time.</p>
  <h2>Full refunds</h2>
  <p>You may request a full refund within 14 calendar days of payment if you have not started the course. For this policy, the course starts when you submit your first journal entry, activity response, or assessment attempt, or request your first instructor review.</p>
  <h2>After the course starts</h2>
  <p>Fees are generally non-refundable after the course starts. The Academy may still approve a refund when there is a billing error, duplicate charge, technical problem that blocks access, extenuating circumstances, or a course cancellation. Requests are reviewed case by case.</p>
  <h2>Completed courses and certificates</h2>
  <p>Fees are not refundable after a certificate is issued, except for billing errors or duplicate charges. If a refund is approved for an enrollment, the Academy cancels the enrollment and ends course access. The Academy does not issue a completion certificate for a refunded or cancelled enrollment.</p>
  <h2>Group and purchase-order purchases</h2>
  <p>Group and district purchases follow any written quote or purchase order. If there is no written term, this policy applies to each participant enrollment. Contact the Academy to change a participant on a group roster or to cancel a seat before the course starts.</p>
  <h2>Academy cancellations</h2>
  <p>If the Academy cancels a course or cannot provide access, you may ask for a full refund of the amount paid for that enrollment or choose another course of equal value.</p>
  <h2>How to request a refund or cancellation</h2>
  <p>Use the <a href="/contact">Contact and Support</a> page and choose "Enrollment or payment", or email <a href="mailto:bransoncobb@cobbllc.net">bransoncobb@cobbllc.net</a>. Include your name, account email, course, payment date, and any receipt or transaction number. We target a reply within two business days.</p>
  <h2>How refunds are paid</h2>
  <p>Approved refunds go to the original payment method. Card processors may take 5 to 10 business days to show the refund. Purchase-order refunds are handled according to the written agreement. Please contact us before starting a card chargeback so we can fix the problem quickly.</p>
  <h2>Changes and contact</h2>
  <p>We may update this policy. A purchase follows the policy in effect on the purchase date. Questions can go to the <a href="/contact">Contact and Support</a> page or <a href="mailto:bransoncobb@cobbllc.net">bransoncobb@cobbllc.net</a>.</p>
</div></section>`;
}

export function publicContact({ notice = "", error = "", user = null } = {}) {
  return `
<section class="page-hero"><div class="container"><p class="eyebrow">Contact and support</p><h1>We are here to help.</h1><p class="lead">Ask about a course, enrollment, group pricing, CPE documentation, or technical support. We will follow up by email.</p></div></section>
<section class="section"><div class="container contact-layout">
  <div class="card">
    <h2>Send a support request</h2>
    <form method="post" action="/contact" class="form-stack">
      <div class="field"><label for="c-name">Name *</label><input id="c-name" name="name" required value="${esc(user ? user.full_name : "")}"></div>
      <div class="field"><label for="c-email">Email *</label><input id="c-email" name="email" type="email" required value="${esc(user ? user.email : "")}"></div>
      <div class="field"><label for="c-subject">Subject *</label><select id="c-subject" name="subject" required><option value="">Choose a subject</option><option>Course question</option><option>Enrollment or payment</option><option>Group or district purchase</option><option>CPE documentation</option><option>Technical support</option><option>Other</option></select></div>
      <div class="field"><label for="c-message">Message *</label><textarea id="c-message" name="message" required></textarea></div>
      <button class="btn btn--primary" type="submit">Send support request</button>
    </form>
  </div>
  <aside class="card aside-card">
    <h3>Academy support</h3><p>Support requests are recorded in the Academy system. Email notifications go to the Academy administrator and to you when an email service is connected.</p>
    <h3>Group and district purchases</h3><p>For five or more educators, purchase orders, or district completion reports, send a short note with your group size and timeline.</p>
    <h3>Response target</h3><p>Support requests are answered in the order received, normally within two business days.</p>
    <h3>Parent organization</h3><p><a href="https://www.cobbllc.net/">Cobb Strategic Leadership &amp; Behavior Services</a></p>
  </aside>
</div></section>`;
}

export function loginPage({ next = "", notice = "", error = "" } = {}) {
  return `
<section class="auth-section"><div class="auth-card card">
  <p class="eyebrow">Welcome back</p><h1>Log in</h1>
  <form method="post" action="/login" class="form-stack">
    <input type="hidden" name="next" value="${esc(next)}">
    <div class="field"><label for="email">Email</label><input id="email" name="email" type="email" autocomplete="email" required></div>
    <div class="field"><label for="password">Password</label><input id="password" name="password" type="password" autocomplete="current-password" required></div>
    <button class="btn btn--primary" type="submit">Log in</button>
  </form>
  <p class="auth-links"><a href="/forgot">Forgot your password?</a> · New here? <a href="/register">Create an account</a></p>
</div></section>`;
}

export function registerPage() {
  return `
<section class="auth-section"><div class="auth-card card">
  <p class="eyebrow">Join the Academy</p><h1>Create your account</h1>
  <p class="muted">Use your legal name. It appears on your completion certificate.</p>
  <form method="post" action="/register" class="form-stack">
    <div class="field"><label for="full_name">Full name *</label><input id="full_name" name="full_name" autocomplete="name" required></div>
    <div class="field"><label for="email">Email *</label><input id="email" name="email" type="email" autocomplete="email" required></div>
    <div class="field"><label for="password">Password * <span class="optional">at least 10 characters</span></label><input id="password" name="password" type="password" autocomplete="new-password" minlength="10" required></div>
    <div class="field"><label for="password2">Confirm password *</label><input id="password2" name="password2" type="password" autocomplete="new-password" minlength="10" required></div>
    <button class="btn btn--primary" type="submit">Create account</button>
  </form>
  <p class="muted small">By creating an account, you agree to our <a href="/terms">Terms of Use</a> and <a href="/privacy">Privacy Policy</a>.</p>
  <p class="auth-links">Already have an account? <a href="/login">Log in</a></p>
</div></section>`;
}

export function messagePage({ title, message, heading = "Check your email", extra = "" }) {
  return `
<section class="auth-section"><div class="auth-card card"><p class="eyebrow">${esc(title)}</p><h1>${esc(heading)}</h1><p>${esc(message)}</p>${extra}<p class="auth-links"><a href="/login">Back to login</a></p></div></section>`;
}

export function forgotPage() {
  return `
<section class="auth-section"><div class="auth-card card"><p class="eyebrow">Account help</p><h1>Reset your password</h1><p class="muted">Enter your account email. If an account exists, we will send a reset link.</p>
<form method="post" action="/forgot" class="form-stack"><div class="field"><label for="email">Email</label><input id="email" name="email" type="email" required></div><button class="btn btn--primary" type="submit">Send reset link</button></form>
<p class="auth-links"><a href="/login">Back to login</a></p></div></section>`;
}

export function resetPage({ token, error = "" }) {
  return `
<section class="auth-section"><div class="auth-card card"><p class="eyebrow">Account help</p><h1>Choose a new password</h1>
<form method="post" action="/reset" class="form-stack"><input type="hidden" name="token" value="${esc(token)}">
<div class="field"><label for="password">New password * <span class="optional">at least 10 characters</span></label><input id="password" name="password" type="password" minlength="10" required></div>
<div class="field"><label for="password2">Confirm password *</label><input id="password2" name="password2" type="password" minlength="10" required></div>
<button class="btn btn--primary" type="submit">Update password</button></form></div></section>`;
}

export function verifyPage({ number = "", completion = null, error = "" } = {}) {
  let result = "";
  if (completion) {
    result = `<div class="card verification-card"><p class="pill pill--gold">Verified record</p><h2>${esc(completion.course_title)}</h2><dl class="dl"><dt>Participant</dt><dd>${esc(completion.full_name)}</dd><dt>Completion date</dt><dd>${esc(completion.completion_date)}</dd><dt>Clock-hours</dt><dd>${esc(completion.clock_hours)}${completion.cpe_approved_at_issue ? " CPE clock-hours" : " clock-hours (course CPE approval pending at issue)"}</dd><dt>Provider</dt><dd>${esc(completion.provider_name)}${completion.provider_number ? " · Provider #" + esc(completion.provider_number) : ""}</dd><dt>Certificate number</dt><dd>${esc(completion.certificate_number)}</dd><dt>Course version</dt><dd>${esc(completion.course_version)}</dd></dl><a class="btn btn--secondary btn--small" href="/certificates/${esc(completion.certificate_number)}">View printable certificate</a></div>`;
  } else if (error) {
    result = `<div class="notice-box notice-box--error">${esc(error)}</div>`;
  }
  return `
<section class="page-hero"><div class="container"><p class="eyebrow">Certificate verification</p><h1>Verify an Academy certificate.</h1><p class="lead">Enter the certificate number printed on a Cobb Strategic Online Academy completion document.</p></div></section>
<section class="section"><div class="container narrow"><form class="inline-search" method="get" action="/verify"><label for="number">Certificate number</label><input id="number" name="number" value="${esc(number)}" placeholder="CSOA-2026-XXXXXXXX" required><button class="btn btn--primary btn--small" type="submit">Verify</button></form>${result}</div></section>`;
}

export function certificatePage(completion) {
  const cpeLine = completion.cpe_approved_at_issue
    ? `${completion.clock_hours} CPE clock-hours`
    : `${completion.clock_hours} clock-hours (CPE eligibility for this course was pending at the time of issue)`;
  return `
<section class="certificate-page"><div class="certificate">
  <p class="cert-provider">${esc(completion.provider_name)}</p>
  <p class="cert-small">Texas CPE Provider #${esc(String(completion.provider_number || PROVIDER_NUMBER).replace(/^#/, ""))}</p>
  <h1>Certificate of Completion</h1>
  <p class="cert-small">This certifies that</p>
  <p class="cert-name">${esc(completion.full_name)}</p>
  <p class="cert-small">successfully completed</p>
  <p class="cert-course">${esc(completion.course_title)}</p>
  <p class="cert-meta">Course version ${esc(completion.course_version)} · Completed ${esc(completion.completion_date)}</p>
  <p class="cert-hours">${esc(cpeLine)}</p>
  <p class="cert-desc">${completion.course_title === "The Production Practice Lab" ? "A production-based professional development practicum for theatre educators covering production as a learning environment, planning, design collaboration, rehearsal leadership, technical integration, operations, and professional reflection." : "Professional learning completed through Cobb Strategic Online Academy."}</p>
  <div class="cert-footer"><div><span>Certificate number</span><strong>${esc(completion.certificate_number)}</strong></div><div><span>Completion date</span><strong>${esc(completion.completion_date)}</strong></div><div><span>Verify at</span><strong>/verify</strong></div></div>
  <p class="cert-note">Verify this certificate at academy.cobbllc.net/verify using the certificate number above.</p>
</div>
<div class="certificate-actions no-print"><button class="btn btn--primary" type="button" onclick="window.print()">Print or save as PDF</button><a class="btn btn--secondary" href="/verify?number=${encodeURIComponent(completion.certificate_number)}">Verification record</a></div></section>`;
}
