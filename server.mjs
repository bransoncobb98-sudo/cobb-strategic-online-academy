import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { fileURLToPath } from "node:url";
import { db, audit, notify, setting, setSetting } from "./db.mjs";
import { hashPassword, verifyPassword, randomToken, sha256, certificateNumber, money, esc, dateShort, dateTime, slugify } from "./security.mjs";
import { REVIEW_TITLES, REVIEW_SHORT, REVIEW_MODULES, RUBRIC, SCORE_LABELS } from "./constants.mjs";
import * as V from "./views.mjs";
import * as P from "./portal-views.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC_DIR = path.join(__dirname, "public");
const DATA_DIR = process.env.ACADEMY_DATA_DIR || path.join(__dirname, "data");
const UPLOAD_DIR = path.join(DATA_DIR, "uploads");
fs.mkdirSync(UPLOAD_DIR, { recursive: true });

const PORT = Number(process.env.PORT || 8787);
const BASE_URL = (process.env.BASE_URL || `http://localhost:${PORT}`).replace(/\/$/, "");
const PROVIDER_DEFAULT = "Cobb Strategic Leadership & Behavior Services LLC";
const PROVIDER_NUMBER_DEFAULT = "910105";
const RESEND_KEY = process.env.RESEND_API_KEY || "";
const EMAIL_FROM = process.env.RESEND_FROM || "";
const emailMode = RESEND_KEY && EMAIL_FROM ? "resend" : "console";
const showDevLinks = process.env.NODE_ENV !== "production" && emailMode === "console";
const STRIPE_SECRET_KEY = process.env.STRIPE_SECRET_KEY || "";
const STRIPE_WEBHOOK_SECRET = process.env.STRIPE_WEBHOOK_SECRET || "";
const stripeEnabled = !!STRIPE_SECRET_KEY;
const demoPayments = process.env.DEMO_PAYMENTS != null ? process.env.DEMO_PAYMENTS === "1" : process.env.NODE_ENV !== "production" && !stripeEnabled;
const MAX_UPLOAD = 8 * 1024 * 1024;
const ALLOWED_UPLOAD_EXT = new Set([".pdf", ".jpg", ".jpeg", ".png", ".gif", ".webp", ".doc", ".docx", ".txt", ".csv", ".ppt", ".pptx", ".xlsx", ".zip"]);

// ---------- generic helpers ----------

function parseCookies(header = "") {
  const out = {};
  for (const part of header.split(";")) {
    const i = part.indexOf("=");
    if (i > -1) out[part.slice(0, i).trim()] = decodeURIComponent(part.slice(i + 1).trim());
  }
  return out;
}

function getUser(req) {
  const token = parseCookies(req.headers.cookie).academy_session;
  if (!token) return null;
  return db.prepare("SELECT u.* FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token_hash = ? AND s.expires_at > datetime('now')").get(sha256(token)) || null;
}

function startSession(res, userId) {
  const token = randomToken(32);
  const expires = new Date(Date.now() + 14 * 864e5).toISOString().slice(0, 19).replace("T", " ");
  db.prepare("INSERT INTO sessions (token_hash, user_id, expires_at) VALUES (?, ?, ?)").run(sha256(token), userId, expires);
  const secure = BASE_URL.startsWith("https://") ? "; Secure" : "";
  res.setHeader("Set-Cookie", `academy_session=${token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=1209600${secure}`);
}

function endSession(req, res) {
  const token = parseCookies(req.headers.cookie).academy_session;
  if (token) db.prepare("DELETE FROM sessions WHERE token_hash = ?").run(sha256(token));
  res.setHeader("Set-Cookie", "academy_session=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0");
}

function sendHtml(res, html, status = 200, headers = {}) {
  res.writeHead(status, { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store", ...headers });
  res.end(html);
}
function sendJson(res, obj, status = 200) {
  res.writeHead(status, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" });
  res.end(JSON.stringify(obj));
}
function redirect(res, location, status = 303) {
  res.writeHead(status, { Location: location });
  res.end();
}
function withMsg(pathname, { n = "", e = "" } = {}) {
  const q = new URLSearchParams();
  if (n) q.set("n", n);
  if (e) q.set("e", e);
  const s = q.toString();
  return s ? `${pathname}?${s}` : pathname;
}
function flash(url) {
  return { notice: url.searchParams.get("n") || "", error: url.searchParams.get("e") || "" };
}
function page(res, opts, status = 200) {
  sendHtml(res, V.layout(opts), status);
}
function safeNext(value) {
  return typeof value === "string" && value.startsWith("/") && !value.startsWith("//") ? value : "";
}
function roleHome(role) {
  return role === "admin" ? "/admin" : role === "instructor" ? "/instructor" : "/dashboard";
}
function getCourseById(id) {
  return db.prepare("SELECT * FROM courses WHERE id = ?").get(id);
}
function getCourseBySlug(slug) {
  return db.prepare("SELECT * FROM courses WHERE slug = ?").get(slug);
}
function getModules(courseId) {
  return db.prepare("SELECT * FROM modules WHERE course_id = ? ORDER BY position").all(courseId);
}
function getEnrollment(userId, courseId) {
  return db.prepare("SELECT * FROM enrollments WHERE user_id = ? AND course_id = ?").get(userId, courseId);
}
function getEnrollmentById(id) {
  return db.prepare("SELECT * FROM enrollments WHERE id = ?").get(id);
}
function getLatestReview(enrollmentId, reviewNumber) {
  return db.prepare(`SELECT r.*, u.full_name AS instructor_name FROM reviews r LEFT JOIN users u ON u.id = r.instructor_id
    WHERE r.enrollment_id = ? AND r.review_number = ? ORDER BY r.round DESC LIMIT 1`).get(enrollmentId, reviewNumber);
}
function providerName() {
  return setting("provider_name", PROVIDER_DEFAULT);
}
function providerNumber() {
  return setting("provider_number", process.env.CPE_PROVIDER_NUMBER || PROVIDER_NUMBER_DEFAULT);
}

async function sendEmail(to, subject, text) {
  const stamp = new Date().toISOString();
  if (emailMode === "resend") {
    try {
      const r = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: { Authorization: `Bearer ${RESEND_KEY}`, "Content-Type": "application/json" },
        body: JSON.stringify({ from: EMAIL_FROM, to: [to], subject, text }),
      });
      const body = await r.text();
      if (!r.ok) throw new Error(`Resend ${r.status}: ${body}`);
      fs.appendFileSync(path.join(DATA_DIR, "outbox.log"), `\n[${stamp}] SENT via Resend to ${to}\nSubject: ${subject}\n\n${text}\n`);
      return { mode: "resend" };
    } catch (err) {
      console.error("Email send failed:", err.message);
      fs.appendFileSync(path.join(DATA_DIR, "outbox.log"), `\n[${stamp}] FAILED via Resend to ${to}: ${err.message}\nSubject: ${subject}\n\n${text}\n`);
      return { mode: "error" };
    }
  }
  fs.appendFileSync(path.join(DATA_DIR, "outbox.log"), `\n[${stamp}] TO: ${to}\nSubject: ${subject}\n\n${text}\n`);
  return { mode: "console" };
}

function emailToken(userId, type, hours = 24) {
  const token = randomToken(24);
  const expires = new Date(Date.now() + hours * 3600 * 1000).toISOString().slice(0, 19).replace("T", " ");
  db.prepare("INSERT INTO email_tokens (user_id, type, token_hash, expires_at) VALUES (?, ?, ?, ?)").run(userId, type, sha256(token), expires);
  return token;
}
function consumeEmailToken(token, type) {
  const row = db.prepare("SELECT * FROM email_tokens WHERE token_hash = ? AND type = ? AND used_at IS NULL AND expires_at > datetime('now')").get(sha256(token || ""), type);
  if (!row) return null;
  db.prepare("UPDATE email_tokens SET used_at = datetime('now') WHERE id = ?").run(row.id);
  return row;
}

// ---------- domain helpers ----------

function latestAttempt(enrollmentId) {
  return db.prepare("SELECT * FROM assessment_attempts WHERE enrollment_id = ? ORDER BY id DESC LIMIT 1").get(enrollmentId);
}

function buildChecklist(enrollment, course) {
  const mods = getModules(course.id);
  const items = [];
  const prof = db.prepare("SELECT COUNT(*) AS n FROM profiles WHERE enrollment_id = ?").get(enrollment.id).n;
  if (course.format === "practicum") items.push({ key: "profile", label: "Production Profile created", done: prof > 0 });
  const doneMods = mods.filter((m) => db.prepare("SELECT completed_at FROM progress WHERE enrollment_id = ? AND module_id = ?").get(enrollment.id, m.id)?.completed_at).length;
  items.push({ key: "modules", label: `All ${mods.length} modules complete`, done: mods.length > 0 && doneMods === mods.length });
  if (course.format === "practicum") {
    const entries = mods.map((m) => db.prepare("SELECT status, current_version FROM journal_entries WHERE enrollment_id = ? AND module_id = ?").get(enrollment.id, m.id));
    items.push({ key: "journal", label: "All Production Journal entries submitted", done: entries.every((e) => e && e.status === "submitted" && e.current_version > 0) });
    for (const n of [1, 2, 3]) {
      const r = getLatestReview(enrollment.id, n);
      items.push({ key: `review${n}`, label: `${REVIEW_TITLES[n]} approved`, done: r?.status === "approved" });
    }
  }
  const attempt = latestAttempt(enrollment.id);
  items.push({ key: "assessment", label: "Final assessment passed", done: !!attempt?.passed });
  const ev = db.prepare("SELECT id FROM evaluations WHERE enrollment_id = ?").get(enrollment.id);
  items.push({ key: "evaluation", label: "Course evaluation submitted", done: !!ev });
  return { items, allDone: items.every((i) => i.done), modulesDone: doneMods, totalModules: mods.length };
}

function moduleDone(enrollmentId, moduleId) {
  return !!db.prepare("SELECT completed_at FROM progress WHERE enrollment_id = ? AND module_id = ?").get(enrollmentId, moduleId)?.completed_at;
}

function reviewEligibility(enrollment, course, n) {
  const latest = getLatestReview(enrollment.id, n);
  if (latest) {
    if (latest.status === "pending" || latest.status === "in_progress") return { ok: false, reason: "Review already requested." };
    if (latest.status === "approved") return { ok: false, reason: "Review already approved." };
    if (latest.status === "revision_requested") return { ok: false, reason: "Revise requested entries and resubmit." };
  }
  const mods = getModules(course.id);
  const byPos = (pos) => mods.find((m) => m.position === pos);
  const entriesFor = (positions) => positions.map((pos) => {
    const m = byPos(pos);
    return m ? db.prepare("SELECT status, current_version FROM journal_entries WHERE enrollment_id = ? AND module_id = ?").get(enrollment.id, m.id) : null;
  });
  const submitted = (positions) => entriesFor(positions).every((e) => e && e.status === "submitted" && e.current_version > 0);
  const modulesDone = (positions) => positions.every((pos) => { const m = byPos(pos); return m && moduleDone(enrollment.id, m.id); });
  if (n === 1) {
    if (db.prepare("SELECT COUNT(*) AS n FROM profiles WHERE enrollment_id = ?").get(enrollment.id).n < 1) return { ok: false, reason: "Create your Production Profile first." };
    if (!modulesDone([1, 2])) return { ok: false, reason: "Complete Modules 1 and 2 first." };
    if (!submitted([1, 2])) return { ok: false, reason: "Submit Module 1 and 2 journal entries first." };
    return { ok: true };
  }
  if (n === 2) {
    if (getLatestReview(enrollment.id, 1)?.status !== "approved") return { ok: false, reason: "Review 1 must be approved first." };
    if (!modulesDone([3, 4, 5, 6])) return { ok: false, reason: "Complete Modules 3–6 first." };
    if (!submitted([3, 4, 5, 6])) return { ok: false, reason: "Submit Modules 3–6 journal entries first." };
    return { ok: true };
  }
  if (n === 3) {
    if (getLatestReview(enrollment.id, 2)?.status !== "approved") return { ok: false, reason: "Review 2 must be approved first." };
    if (!modulesDone([7])) return { ok: false, reason: "Complete Module 7 first." };
    if (!submitted([7])) return { ok: false, reason: "Submit the Module 7 journal entry first." };
    if (!latestAttempt(enrollment.id)?.passed) return { ok: false, reason: "Pass the final assessment first." };
    if (!db.prepare("SELECT id FROM evaluations WHERE enrollment_id = ?").get(enrollment.id)) return { ok: false, reason: "Submit the course evaluation first." };
    return { ok: true };
  }
  return { ok: false, reason: "Unknown review." };
}

function pickInstructor() {
  const instructors = db.prepare("SELECT id FROM users WHERE role = 'instructor'").all();
  if (!instructors.length) return null;
  let best = null;
  for (const i of instructors) {
    const load = db.prepare("SELECT COUNT(*) AS n FROM reviews WHERE instructor_id = ? AND status IN ('pending','in_progress')").get(i.id).n;
    if (!best || load < best.load) best = { id: i.id, load };
  }
  return best.id;
}

function maybeComplete(enrollmentId) {
  const enrollment = getEnrollmentById(enrollmentId);
  if (!enrollment || !["active"].includes(enrollment.status)) return null;
  const existing = db.prepare("SELECT * FROM completions WHERE enrollment_id = ?").get(enrollment.id);
  if (existing) return existing;
  const course = getCourseById(enrollment.course_id);
  if (!course) return null;
  const chk = buildChecklist(enrollment, course);
  if (!chk.allDone) return null;
  let num = certificateNumber();
  while (db.prepare("SELECT id FROM completions WHERE certificate_number = ?").get(num)) num = certificateNumber();
  const date = new Date().toISOString().slice(0, 10);
  const pName = providerName();
  const pNum = providerNumber();
  const info = db.prepare(`INSERT INTO completions (enrollment_id, user_id, course_id, course_title, course_version, completion_date, clock_hours, certificate_number, provider_name, provider_number, cpe_approved_at_issue)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`).run(enrollment.id, enrollment.user_id, course.id, course.title, course.version, date, course.clock_hours, num, pName, pNum, course.cpe_approved ? 1 : 0);
  db.prepare("UPDATE enrollments SET status = 'completed', completed_at = datetime('now') WHERE id = ?").run(enrollment.id);
  audit(enrollment.user_id, "course_completed", `Certificate ${num} issued for ${course.title} v${course.version} (${course.clock_hours} hours).`);
  notify(enrollment.user_id, "Course complete", `Your certificate for ${course.title} is ready. Certificate ${num}.`, `/certificates/${num}`);
  const user = db.prepare("SELECT email, full_name FROM users WHERE id = ?").get(enrollment.user_id);
  if (user) sendEmail(user.email, `Certificate issued: ${course.title}`, `Hello ${user.full_name},\n\nYour certificate for ${course.title} is ready.\nCertificate number: ${num}\nVerify at: ${BASE_URL}/certificates/${num}\n\nCobb Strategic Online Academy`);
  return db.prepare("SELECT * FROM completions WHERE enrollment_id = ?").get(enrollment.id);
}

// ---------- Stripe ----------

async function stripeFetch(pathname, options = {}) {
  const r = await fetch(`https://api.stripe.com/v1/${pathname}`, { ...options, headers: { Authorization: `Bearer ${STRIPE_SECRET_KEY}`, ...(options.headers || {}) } });
  const body = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(body.error?.message || `Stripe request failed (${r.status})`);
  return body;
}

async function createStripeCheckout(enrollment, course, user) {
  const params = new URLSearchParams();
  params.set("mode", "payment");
  params.set("success_url", `${BASE_URL}/stripe/success?session_id={CHECKOUT_SESSION_ID}`);
  params.set("cancel_url", `${BASE_URL}/courses/${course.slug}`);
  params.set("customer_email", user.email);
  params.set("client_reference_id", String(enrollment.id));
  params.set("metadata[enrollment_id]", String(enrollment.id));
  params.set("line_items[0][quantity]", "1");
  params.set("line_items[0][price_data][currency]", "usd");
  params.set("line_items[0][price_data][unit_amount]", String(enrollment.amount_cents));
  params.set("line_items[0][price_data][product_data][name]", course.title);
  return stripeFetch("checkout/sessions", { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: params });
}

function recordPayment(enrollment, provider, ref, status = "succeeded") {
  if (ref) {
    const dup = db.prepare("SELECT * FROM payments WHERE provider_ref = ?").get(ref);
    if (dup) return dup;
  }
  const info = db.prepare("INSERT INTO payments (enrollment_id, user_id, amount_cents, provider, provider_ref, status, verified_at) VALUES (?, ?, ?, ?, ?, ?, ?)")
    .run(enrollment.id, enrollment.user_id, enrollment.amount_cents, provider, ref || "", status, status === "succeeded" ? new Date().toISOString().slice(0, 19).replace("T", " ") : null);
  if (status === "succeeded" && enrollment.status === "pending_payment") {
    db.prepare("UPDATE enrollments SET status = 'active' WHERE id = ?").run(enrollment.id);
    audit(enrollment.user_id, "payment_verified", `${money(enrollment.amount_cents)} via ${provider} for enrollment ${enrollment.id}.`);
    notify(enrollment.user_id, "Payment confirmed", "Your enrollment is active. You can start your course now.", `/courses/${db.prepare("SELECT slug FROM courses WHERE id = ?").get(enrollment.course_id).slug}/learn`);
  }
  return db.prepare("SELECT * FROM payments WHERE id = ?").get(info.lastInsertRowid);
}

function verifyStripeSig(payload, header, secret) {
  if (!header || !secret) return false;
  const parts = header.split(",").map((p) => p.split("="));
  const t = parts.find((p) => p[0] === "t")?.[1];
  const sigs = parts.filter((p) => p[0] === "v1").map((p) => p[1]);
  if (!t || !sigs.length) return false;
  const expected = crypto.createHmac("sha256", secret).update(`${t}.${payload}`).digest("hex");
  if (Math.abs(Date.now() / 1000 - Number(t)) > 300) return false;
  return sigs.some((s) => s.length === expected.length && crypto.timingSafeEqual(Buffer.from(s), Buffer.from(expected)));
}

// ---------- static ----------

const STATIC_FILES = {
  "/assets/academy.css": ["academy.css", "text/css; charset=utf-8"],
  "/assets/academy.js": ["academy.js", "text/javascript; charset=utf-8"],
  "/assets/cobb-logo.svg": ["assets/cobb-logo.svg", "image/svg+xml"],
  "/assets/favicon.svg": ["assets/favicon.svg", "image/svg+xml"],
};
function serveStatic(res, pathname) {
  const entry = STATIC_FILES[pathname];
  if (!entry) return false;
  const file = path.join(PUBLIC_DIR, entry[0]);
  if (!fs.existsSync(file)) return false;
  res.writeHead(200, { "Content-Type": entry[1], "Cache-Control": "public, max-age=300" });
  fs.createReadStream(file).pipe(res);
  return true;
}

// ---------- route handlers ----------

async function handlePublic(req, res, url, user) {
  const pathname = url.pathname;
  const f = flash(url);

  if (pathname === "/") {
    const courses = db.prepare("SELECT * FROM courses WHERE published = 1 AND retired = 0 ORDER BY id").all();
    return page(res, { title: "Practical professional development for Texas educators", description: "Cobb Strategic Online Academy offers self-paced, instructor-supported professional development for Texas educators.", user, active: "/", body: V.publicHome(courses) });
  }
  if (pathname === "/about") return page(res, { title: "About the Academy", user, active: "/about", body: V.publicAbout() });
  if (pathname === "/cpe") return page(res, { title: "CPE information", user, active: "/cpe", body: V.publicCpe() });
  if (pathname === "/privacy") return page(res, { title: "Privacy Policy", description: "How Cobb Strategic Online Academy collects, uses, and protects personal information.", user, body: V.publicPrivacy() });
  if (pathname === "/terms") return page(res, { title: "Terms of Use", description: "Terms for using Cobb Strategic Online Academy.", user, body: V.publicTerms() });
  if (pathname === "/refunds") return page(res, { title: "Refund and Cancellation Policy", description: "Refund and cancellation policy for paid Academy enrollments.", user, body: V.publicRefundPolicy() });
  if (pathname === "/faq") return page(res, { title: "Frequently asked questions", user, active: "/faq", body: V.publicFaq() });
  if (pathname === "/contact") {
    if (req.method === "POST") {
      const form = Object.fromEntries(new URLSearchParams(req.rawBody || ""));
      const name = String(form.name || "").trim();
      const email = String(form.email || "").trim().toLowerCase();
      const subject = String(form.subject || "").trim();
      const message = String(form.message || "").trim();
      if (!name || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || !subject || message.length < 10) {
        return redirect(res, withMsg("/contact", { e: "Please complete every field. The message must be at least 10 characters." }));
      }
      const info = db.prepare("INSERT INTO support_requests (user_id, name, email, subject, message) VALUES (?, ?, ?, ?, ?)").run(user?.id || null, name, email, subject, message);
      audit(user?.id || null, "support_request", `#${info.lastInsertRowid}: ${subject} from ${email}`);
      const admins = db.prepare("SELECT id FROM users WHERE role = 'admin'").all();
      for (const a of admins) notify(a.id, "New support request", `${subject} from ${name} (${email})`, "/admin/support");
      const alertTo = process.env.ADMIN_NOTIFY_EMAIL || "bransoncobb@cobbllc.net";
      await sendEmail(alertTo, `Academy support request: ${subject}`, `From: ${name} <${email}>\n\n${message}\n\nRequest #${info.lastInsertRowid}`);
      return redirect(res, withMsg("/contact", { n: "Thank you. Your support request was received. We will follow up by email." }));
    }
    return page(res, { title: "Contact and support", description: "Contact Cobb Strategic Online Academy for course, enrollment, CPE, or technical support.", user, active: "/contact", notice: f.notice, error: f.error, body: V.publicContact({ user }) });
  }
  if (pathname === "/courses") {
    const courses = db.prepare("SELECT * FROM courses WHERE published = 1 AND retired = 0 ORDER BY id").all();
    return page(res, { title: "Course catalog", description: "Browse courses from Cobb Strategic Online Academy.", user, active: "/courses", body: V.publicCatalog(courses) });
  }
  const courseMatch = pathname.match(/^\/courses\/([a-z0-9-]+)$/);
  if (courseMatch) {
    const course = getCourseBySlug(courseMatch[1]);
    if (!course) return notFound(res, user);
    const modules = getModules(course.id);
    const tiers = db.prepare(`SELECT t.*, (SELECT COUNT(*) FROM enrollments e WHERE e.course_id = t.course_id AND e.tier = t.code AND e.status != 'cancelled') AS used FROM price_tiers t WHERE t.course_id = ? AND t.active = 1 ORDER BY t.sort`).all(course.id);
    const enrolled = user ? getEnrollment(user.id, course.id) : null;
    return page(res, {
      title: course.title, description: course.description, user, active: "/courses", notice: f.notice, error: f.error,
      body: V.publicCourse({ course, modules, tiers, enrolled, user, stripeEnabled, demoPayments }),
    });
  }
  if (pathname === "/login") {
    if (user) return redirect(res, roleHome(user.role));
    if (req.method === "POST") {
      const form = Object.fromEntries(new URLSearchParams(req.rawBody || ""));
      const email = String(form.email || "").trim().toLowerCase();
      const target = db.prepare("SELECT * FROM users WHERE email = ?").get(email);
      if (!target || !verifyPassword(form.password || "", target.password_hash)) {
        return redirect(res, withMsg("/login", { e: "Email or password is incorrect." }));
      }
      if (!target.email_verified) return redirect(res, withMsg("/login", { e: "Please verify your email first. Check your inbox for the verification link." }));
      startSession(res, target.id);
      audit(target.id, "login", target.email);
      return redirect(res, safeNext(form.next) || roleHome(target.role));
    }
    return page(res, { title: "Log in", user, notice: f.notice, error: f.error, body: V.loginPage({ next: safeNext(url.searchParams.get("next") || "") }) });
  }
  if (pathname === "/register") {
    if (user) return redirect(res, roleHome(user.role));
    if (req.method === "POST") {
      const form = Object.fromEntries(new URLSearchParams(req.rawBody || ""));
      const full_name = String(form.full_name || "").trim();
      const email = String(form.email || "").trim().toLowerCase();
      const password = String(form.password || "");
      if (full_name.length < 2 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return redirect(res, withMsg("/register", { e: "Enter your full name and a valid email address." }));
      if (password.length < 10) return redirect(res, withMsg("/register", { e: "Password must be at least 10 characters." }));
      if (password !== form.password2) return redirect(res, withMsg("/register", { e: "Passwords do not match." }));
      if (db.prepare("SELECT id FROM users WHERE email = ?").get(email)) return redirect(res, withMsg("/register", { e: "An account with that email already exists. Log in or reset your password." }));
      const info = db.prepare("INSERT INTO users (email, password_hash, full_name, role) VALUES (?, ?, ?, 'student')").run(email, hashPassword(password), full_name);
      const uid = Number(info.lastInsertRowid);
      const token = emailToken(uid, "verify", 48);
      const link = `${BASE_URL}/verify-email?token=${token}`;
      audit(uid, "register", email);
      const sent = await sendEmail(email, "Verify your Cobb Strategic Online Academy account", `Hello ${full_name},\n\nVerify your email address: ${link}\n\nThis link expires in 48 hours.`);
      if (showDevLinks) {
        return page(res, { title: "Verify your email", body: V.messagePage({ title: "Verify your email", heading: "One more step", message: "Email delivery is not connected in this local environment, so use this verification link now.", extra: `<p><a class="btn btn--primary btn--small" href="${link}">Verify email address</a></p>` }) });
      }
      return page(res, { title: "Check your email", body: V.messagePage({ title: "Verify your email", heading: "Check your inbox", message: "We sent a verification link to " + email + ". Open the link to activate your account, then log in." }) });
    }
    return page(res, { title: "Create an account", user, notice: f.notice, error: f.error, body: V.registerPage() });
  }
  if (pathname === "/verify-email") {
    const row = consumeEmailToken(url.searchParams.get("token"), "verify");
    if (!row) return page(res, { title: "Verification link", body: V.messagePage({ title: "Verification link", heading: "Link expired or invalid", message: "This verification link is no longer valid. Log in and request a new link, or contact support." }) }, 400);
    db.prepare("UPDATE users SET email_verified = 1, updated_at = datetime('now') WHERE id = ?").run(row.user_id);
    audit(row.user_id, "email_verified", "");
    return redirect(res, withMsg("/login", { n: "Email verified. You can log in now." }));
  }
  if (pathname === "/forgot") {
    if (req.method === "POST") {
      const form = Object.fromEntries(new URLSearchParams(req.rawBody || ""));
      const email = String(form.email || "").trim().toLowerCase();
      const target = db.prepare("SELECT * FROM users WHERE email = ?").get(email);
      const sent = { mode: "console" };
      let link = "";
      if (target) {
        const token = emailToken(target.id, "reset", 1);
        link = `${BASE_URL}/reset?token=${token}`;
        const r = await sendEmail(email, "Reset your Cobb Strategic Online Academy password", `Hello ${target.full_name},\n\nReset your password: ${link}\n\nThis link expires in 1 hour. If you did not ask for this, ignore this email.`);
        sent.mode = r.mode;
      }
      const message = "If an account exists for that email, a reset link has been sent. The link expires in one hour.";
      if (target && showDevLinks) {
        return page(res, { title: "Reset your password", body: V.messagePage({ title: "Password reset", heading: "Reset link ready", message: "Email delivery is not connected in this local environment, so use this reset link now.", extra: `<p><a class="btn btn--primary btn--small" href="${link}">Choose a new password</a></p>` }) });
      }
      return page(res, { title: "Reset your password", body: V.messagePage({ title: "Password reset", heading: "Check your email", message }) });
    }
    return page(res, { title: "Forgot password", user, body: V.forgotPage() });
  }
  if (pathname === "/reset") {
    if (req.method === "POST") {
      const form = Object.fromEntries(new URLSearchParams(req.rawBody || ""));
      if (String(form.password || "").length < 10) return redirect(res, withMsg(`/reset?token=${encodeURIComponent(form.token || "")}`, { e: "Password must be at least 10 characters." }));
      if (form.password !== form.password2) return redirect(res, withMsg(`/reset?token=${encodeURIComponent(form.token || "")}`, { e: "Passwords do not match." }));
      const row = consumeEmailToken(form.token, "reset");
      if (!row) return page(res, { title: "Reset password", body: V.messagePage({ title: "Password reset", heading: "Link expired or invalid", message: "Request a new password reset link." }) }, 400);
      db.prepare("UPDATE users SET password_hash = ?, updated_at = datetime('now') WHERE id = ?").run(hashPassword(form.password), row.user_id);
      db.prepare("DELETE FROM sessions WHERE user_id = ?").run(row.user_id);
      audit(row.user_id, "password_reset", "");
      return redirect(res, withMsg("/login", { n: "Password updated. Log in with your new password." }));
    }
    const token = url.searchParams.get("token") || "";
    const valid = db.prepare("SELECT id FROM email_tokens WHERE token_hash = ? AND type = 'reset' AND used_at IS NULL AND expires_at > datetime('now')").get(sha256(token));
    if (!valid) return page(res, { title: "Reset password", body: V.messagePage({ title: "Password reset", heading: "Link expired or invalid", message: "Request a new password reset link." }) }, 400);
    return page(res, { title: "Reset password", error: f.error, body: V.resetPage({ token }) });
  }
  if (pathname === "/logout" && req.method === "POST") {
    endSession(req, res);
    return redirect(res, withMsg("/login", { n: "You are logged out." }));
  }
  if (pathname === "/verify") {
    const number = String(url.searchParams.get("number") || "").trim().toUpperCase();
    let completion = null, error = "";
    if (number) {
      completion = db.prepare(`SELECT c.*, u.full_name FROM completions c JOIN users u ON u.id = c.user_id WHERE UPPER(c.certificate_number) = ?`).get(number);
      if (!completion) error = "No certificate was found with that number. Check the number and try again.";
    }
    return page(res, { title: "Verify a certificate", user, body: V.verifyPage({ number, completion, error }) });
  }
  const certMatch = pathname.match(/^\/certificates\/([A-Za-z0-9-]+)$/);
  if (certMatch) {
    const completion = db.prepare(`SELECT c.*, u.full_name FROM completions c JOIN users u ON u.id = c.user_id WHERE UPPER(c.certificate_number) = ?`).get(certMatch[1].toUpperCase());
    if (!completion) return notFound(res, user);
    return page(res, { title: `Certificate ${completion.certificate_number}`, user, body: V.certificatePage(completion) });
  }
  return false;
}

async function handlePortal(req, res, url, user) {
  const pathname = url.pathname;
  const f = flash(url);
  if (!user && (pathname === "/dashboard" || pathname.startsWith("/courses/") || pathname.startsWith("/learn/") || pathname.startsWith("/profile") || pathname.startsWith("/reviews/") || pathname.startsWith("/artifacts/") || pathname === "/enroll" || pathname.startsWith("/enroll/") || pathname.startsWith("/api/") || pathname.startsWith("/instructor") || pathname.startsWith("/admin"))) {
    return redirect(res, withMsg("/login", { e: "Please log in to continue.", n: "" }).replace("?", `?next=${encodeURIComponent(pathname)}&`));
  }

  // enrollment
  if (pathname === "/enroll" && req.method === "POST") {
    const form = Object.fromEntries(new URLSearchParams(req.rawBody || ""));
    const course = getCourseById(Number(form.course_id));
    if (!course || !course.published || course.retired) return redirect(res, withMsg("/courses", { e: "That course is not open for enrollment." }));
    return startEnrollment(req, res, user, course, form.tier);
  }
  if (pathname === "/enroll/pay" && req.method === "POST") {
    const form = Object.fromEntries(new URLSearchParams(req.rawBody || ""));
    const enrollment = getEnrollmentById(Number(form.enrollment_id));
    if (!enrollment || enrollment.user_id !== user.id) return redirect(res, withMsg("/dashboard", { e: "Enrollment not found." }));
    const course = getCourseById(enrollment.course_id);
    return continuePayment(req, res, user, enrollment, course);
  }
  if (pathname === "/enroll/demo-pay" && req.method === "POST") {
    const form = Object.fromEntries(new URLSearchParams(req.rawBody || ""));
    const enrollment = getEnrollmentById(Number(form.enrollment_id));
    if (!enrollment || enrollment.user_id !== user.id) return redirect(res, withMsg("/dashboard", { e: "Enrollment not found." }));
    if (!demoPayments) return redirect(res, withMsg("/dashboard", { e: "Test payments are disabled." }));
    recordPayment(enrollment, "demo", `demo-${enrollment.id}-${Date.now()}`, "succeeded");
    const course = getCourseById(enrollment.course_id);
    return redirect(res, withMsg(`/courses/${course.slug}/learn`, { n: "Test payment recorded. Enrollment is active." }));
  }
  if (pathname === "/stripe/success") {
    const sessionId = url.searchParams.get("session_id") || "";
    if (!stripeEnabled || !sessionId) return redirect(res, withMsg("/dashboard", { e: "Payment could not be verified." }));
    try {
      const session = await stripeFetch(`checkout/sessions/${encodeURIComponent(sessionId)}`);
      const enrId = Number(session.metadata?.enrollment_id || 0);
      const enrollment = enrId ? getEnrollmentById(enrId) : null;
      if (!enrollment || enrollment.user_id !== user.id || session.payment_status !== "paid") return redirect(res, withMsg("/dashboard", { e: "Payment has not been verified by Stripe yet." }));
      recordPayment(enrollment, "stripe", String(session.payment_intent || session.id), "succeeded");
      const course = getCourseById(enrollment.course_id);
      return redirect(res, withMsg(`/courses/${course.slug}/learn`, { n: "Payment verified. Enrollment is active." }));
    } catch (err) {
      console.error(err);
      return redirect(res, withMsg("/dashboard", { e: "We could not verify that payment. If you were charged, contact support." }));
    }
  }
  if (pathname === "/profile" && req.method === "POST") {
    const form = Object.fromEntries(new URLSearchParams(req.rawBody || ""));
    const course = getCourseBySlug(form.course || "");
    if (!course) return redirect(res, withMsg("/dashboard", { e: "Course not found." }));
    const enrollment = getEnrollment(user.id, course.id);
    if (!enrollment || enrollment.status !== "active") return redirect(res, withMsg(`/courses/${course.slug}/learn`, { e: "Enrollment is not active." }));
    const title = String(form.title || "").trim(), goals = String(form.goals || "").trim();
    if (!title || !goals) return redirect(res, withMsg(`/courses/${course.slug}/learn`, { e: "Production title and professional learning goals are required." }));
    const fields = ["production_type", "organization", "role", "production_dates", "stage", "departments"].map((k) => String(form[k] || "").trim());
    const pid = Number(form.profile_id || 0);
    if (pid) {
      const existing = db.prepare("SELECT * FROM profiles WHERE id = ? AND enrollment_id = ?").get(pid, enrollment.id);
      if (!existing) return redirect(res, withMsg(`/courses/${course.slug}/learn`, { e: "Profile not found." }));
      db.prepare("UPDATE profiles SET title=?, production_type=?, organization=?, role=?, production_dates=?, stage=?, departments=?, goals=?, updated_at=datetime('now') WHERE id=?").run(title, ...fields, goals, pid);
      audit(user.id, "profile_updated", `Profile ${pid} on enrollment ${enrollment.id}`);
    } else {
      db.prepare("INSERT INTO profiles (enrollment_id, title, production_type, organization, role, production_dates, stage, departments, goals) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)").run(enrollment.id, title, ...fields, goals);
      audit(user.id, "profile_created", `Production profile on enrollment ${enrollment.id}`);
    }
    return redirect(res, withMsg(`/courses/${course.slug}/learn`, { n: "Production Profile saved." }));
  }
  if (pathname === "/api/artifacts" && req.method === "POST") {
    let data;
    try { data = JSON.parse(req.rawBody || "{}"); } catch { return sendJson(res, { ok: false, error: "Invalid upload data." }, 400); }
    const enrollment = getEnrollmentById(Number(data.enrollment_id));
    if (!enrollment || enrollment.user_id !== user.id) return sendJson(res, { ok: false, error: "Enrollment not found." }, 403);
    if (enrollment.status !== "active") return sendJson(res, { ok: false, error: "Enrollment is not active." }, 403);
    const filename = path.basename(String(data.filename || "file")).replace(/[^\w.\- ()]/g, "_").slice(0, 120);
    const ext = path.extname(filename).toLowerCase();
    if (!ALLOWED_UPLOAD_EXT.has(ext)) return sendJson(res, { ok: false, error: "File type not allowed. Use PDF, image, Office, text, CSV, or ZIP." }, 400);
    let buffer;
    try { buffer = Buffer.from(String(data.data || ""), "base64"); } catch { return sendJson(res, { ok: false, error: "Invalid file data." }, 400); }
    if (!buffer.length) return sendJson(res, { ok: false, error: "File is empty." }, 400);
    if (buffer.length > MAX_UPLOAD) return sendJson(res, { ok: false, error: "File is larger than 8 MB." }, 400);
    const stored = `${randomToken(12)}${ext}`;
    fs.writeFileSync(path.join(UPLOAD_DIR, stored), buffer);
    let entryId = Number(data.journal_entry_id || 0) || null;
    if (entryId) {
      const entry = db.prepare("SELECT je.id FROM journal_entries je WHERE je.id = ? AND je.enrollment_id = ?").get(entryId, enrollment.id);
      if (!entry) entryId = null;
    }
    const info = db.prepare("INSERT INTO artifacts (enrollment_id, user_id, journal_entry_id, filename, stored_name, mime, size) VALUES (?, ?, ?, ?, ?, ?, ?)").run(enrollment.id, user.id, entryId, filename, stored, String(data.mime || "application/octet-stream").slice(0, 120), buffer.length);
    audit(user.id, "artifact_uploaded", `${filename} (${buffer.length} bytes) enrollment ${enrollment.id}`);
    return sendJson(res, { ok: true, id: Number(info.lastInsertRowid) });
  }
  const artifactMatch = pathname.match(/^\/artifacts\/(\d+)$/);
  if (artifactMatch) {
    const artifact = db.prepare("SELECT a.*, e.user_id AS owner_id, e.course_id FROM artifacts a JOIN enrollments e ON e.id = a.enrollment_id WHERE a.id = ?").get(Number(artifactMatch[1]));
    if (!artifact) return notFound(res, user);
    const allowed = artifact.owner_id === user.id || user.role === "admin" || user.role === "instructor";
    if (!allowed) return sendHtml(res, V.layout({ title: "Forbidden", user, body: `<section class="section"><div class="container narrow"><h1>Not allowed</h1><p>You cannot open this file.</p></div></section>` }), 403);
    const file = path.join(UPLOAD_DIR, artifact.stored_name);
    if (!fs.existsSync(file)) return notFound(res, user);
    res.writeHead(200, { "Content-Type": artifact.mime || "application/octet-stream", "Content-Length": artifact.size, "Content-Disposition": `attachment; filename="${artifact.filename.replace(/["\r\n]/g, "")}"`, "Cache-Control": "private, no-store" });
    fs.createReadStream(file).pipe(res);
    return;
  }

  // stripe webhook
  if (pathname === "/stripe/webhook" && req.method === "POST") {
    if (!verifyStripeSig(req.rawBody || "", req.headers["stripe-signature"], STRIPE_WEBHOOK_SECRET)) {
      return sendJson(res, { error: "Invalid signature" }, 400);
    }
    let event;
    try { event = JSON.parse(req.rawBody || "{}"); } catch { return sendJson(res, { error: "Invalid payload" }, 400); }
    if (event.type === "checkout.session.completed") {
      const session = event.data?.object || {};
      const enrId = Number(session.metadata?.enrollment_id || 0);
      const enrollment = enrId ? getEnrollmentById(enrId) : null;
      if (enrollment && session.payment_status === "paid") {
        recordPayment(enrollment, "stripe", String(session.payment_intent || session.id), "succeeded");
      }
    }
    return sendJson(res, { received: true });
  }

  // student dashboard
  if (pathname === "/dashboard") {
    const enrollments = db.prepare(`SELECT e.*, c.title, c.subtitle, c.slug, c.format,
      (SELECT COUNT(*) FROM modules m WHERE m.course_id = c.id) AS total_modules,
      (SELECT COUNT(*) FROM progress p JOIN modules m ON m.id = p.module_id WHERE p.enrollment_id = e.id AND p.completed_at IS NOT NULL) AS completed_modules,
      co.certificate_number
      FROM enrollments e JOIN courses c ON c.id = e.course_id
      LEFT JOIN completions co ON co.enrollment_id = e.id
      WHERE e.user_id = ? ORDER BY e.id DESC`).all(user.id);
    const notifications = db.prepare("SELECT * FROM notifications WHERE user_id = ? ORDER BY id DESC LIMIT 8").all(user.id);
    return page(res, { title: "My Dashboard", user, notice: f.notice, error: f.error, body: P.studentDashboard({ user, enrollments, notifications }) });
  }

  // learn home
  const learnMatch = pathname.match(/^\/courses\/([a-z0-9-]+)\/learn$/);
  if (learnMatch) {
    const course = getCourseBySlug(learnMatch[1]);
    if (!course) return notFound(res, user);
    const enrollment = getEnrollment(user.id, course.id);
    if (!enrollment) return redirect(res, withMsg(`/courses/${course.slug}`, { e: "Enroll in this course first." }));
    if (enrollment.status === "pending_payment") return redirect(res, withMsg(`/courses/${course.slug}`, { n: "Complete payment to start the course." }));
    if (enrollment.status === "cancelled") return redirect(res, withMsg(`/courses/${course.slug}`, { e: "This enrollment was cancelled. Contact support for help." }));
    const modules = getModules(course.id);
    const progressMap = {};
    for (const p of db.prepare("SELECT * FROM progress WHERE enrollment_id = ?").all(enrollment.id)) progressMap[p.module_id] = p;
    const entriesByModule = {};
    for (const e of db.prepare(`SELECT je.*, m.position FROM journal_entries je JOIN modules m ON m.id = je.module_id WHERE je.enrollment_id = ?`).all(enrollment.id)) entriesByModule[e.position] = e;
    const profiles = db.prepare("SELECT * FROM profiles WHERE enrollment_id = ? ORDER BY id DESC").all(enrollment.id);
    const reviews = db.prepare(`SELECT r.*, u.full_name AS instructor_name FROM reviews r LEFT JOIN users u ON u.id = r.instructor_id WHERE r.enrollment_id = ? ORDER BY r.review_number, r.round`).all(enrollment.id);
    const artifacts = db.prepare(`SELECT a.*, m.title AS module_title FROM artifacts a LEFT JOIN journal_entries je ON je.id = a.journal_entry_id LEFT JOIN modules m ON m.id = je.module_id WHERE a.enrollment_id = ? ORDER BY a.id DESC`).all(enrollment.id);
    const chk = buildChecklist(enrollment, course);
    const completion = db.prepare("SELECT * FROM completions WHERE enrollment_id = ?").get(enrollment.id);
    const eligibleReviews = {};
    if (course.format === "practicum") for (const n of [1, 2, 3]) eligibleReviews[n] = reviewEligibility(enrollment, course, n);
    return page(res, {
      title: `${course.title} workspace`, user, notice: f.notice, error: f.error,
      body: P.learnHome({ user, course, enrollment, modules, progressMap, entriesByModule, profiles, reviews, latestAttempt: latestAttempt(enrollment.id), evaluation: db.prepare("SELECT * FROM evaluations WHERE enrollment_id = ?").get(enrollment.id), completion, checklistItems: chk.items, artifacts, eligibleReviews }),
    });
  }

  // module page
  const moduleMatch = pathname.match(/^\/learn\/([a-z0-9-]+)\/module\/(\d+)$/);
  if (moduleMatch) {
    const course = getCourseBySlug(moduleMatch[1]);
    const pos = Number(moduleMatch[2]);
    if (!course) return notFound(res, user);
    const enrollment = getEnrollment(user.id, course.id);
    if (!enrollment || enrollment.status !== "active") return redirect(res, withMsg(`/courses/${course.slug}`, { e: "Active enrollment is required." }));
    const allModules = getModules(course.id);
    const module = allModules.find((m) => m.position === pos);
    if (!module) return notFound(res, user);
    let locked = false;
    if (pos !== 1) {
      if (course.format === "practicum") {
        if (module.required_end) locked = allModules.filter((x) => !x.required_end).some((x) => !moduleDone(enrollment.id, x.id));
        else if (!module.required_beginning) locked = !moduleDone(enrollment.id, allModules.find((x) => x.position === 1)?.id);
      } else {
        locked = !moduleDone(enrollment.id, allModules.find((x) => x.position === pos - 1)?.id);
      }
    }
    const moduleProgress = db.prepare("SELECT * FROM progress WHERE enrollment_id = ? AND module_id = ?").get(enrollment.id, module.id);
    const entry = db.prepare("SELECT * FROM journal_entries WHERE enrollment_id = ? AND module_id = ?").get(enrollment.id, module.id);
    const versions = entry ? db.prepare("SELECT * FROM journal_versions WHERE entry_id = ? ORDER BY version DESC").all(entry.id) : [];
    const artifacts = db.prepare(`SELECT a.* FROM artifacts a LEFT JOIN journal_entries je ON je.id = a.journal_entry_id WHERE a.enrollment_id = ? AND (je.module_id = ? OR a.journal_entry_id IS NULL) ORDER BY a.id DESC`).all(enrollment.id, module.id);
    const reviewNums = Object.keys(REVIEW_MODULES).filter((k) => REVIEW_MODULES[k].includes(pos));
    const reviewFeedback = db.prepare(`SELECT r.*, u.full_name AS instructor_name FROM reviews r LEFT JOIN users u ON u.id = r.instructor_id WHERE r.enrollment_id = ? AND r.review_number IN (${reviewNums.map(() => "?").join(",") || "0"}) AND r.status IN ('approved','revision_requested') ORDER BY r.review_number, r.round DESC`).all(enrollment.id, ...reviewNums.map(Number));
    return page(res, {
      title: `Module ${pos}: ${module.title}`, user, notice: f.notice, error: f.error,
      body: P.modulePage({ user, course, enrollment, module, allModules, moduleProgress, entry, versions, artifacts, reviewFeedback, locked }),
    });
  }

  const journalMatch = pathname.match(/^\/learn\/([a-z0-9-]+)\/module\/(\d+)\/journal$/);
  if (journalMatch && req.method === "POST") {
    const course = getCourseBySlug(journalMatch[1]);
    const pos = Number(journalMatch[2]);
    if (!course || course.format !== "practicum") return notFound(res, user);
    const enrollment = getEnrollment(user.id, course.id);
    if (!enrollment || enrollment.status !== "active") return redirect(res, withMsg(`/courses/${course.slug}`, { e: "Active enrollment is required." }));
    const module = getModules(course.id).find((m) => m.position === pos);
    if (!module) return notFound(res, user);
    const form = Object.fromEntries(new URLSearchParams(req.rawBody || ""));
    const fields = { context: String(form.context || "").trim(), analysis: String(form.analysis || "").trim(), application: String(form.application || "").trim(), reflection: String(form.reflection || "").trim(), future_practice: String(form.future_practice || "").trim(), evidence_note: String(form.evidence_note || "").trim() };
    const action = form.action === "submit" ? "submit" : "draft";
    let entry = db.prepare("SELECT * FROM journal_entries WHERE enrollment_id = ? AND module_id = ?").get(enrollment.id, module.id);
    if (entry && entry.status === "submitted") return redirect(res, withMsg(`/learn/${course.slug}/module/${pos}`, { e: "Submitted entries are locked. If an instructor requests a revision, editing reopens." }));
    if (action === "submit") {
      if (!fields.context || !fields.analysis || !fields.application || !fields.reflection || !fields.future_practice) {
        return redirect(res, withMsg(`/learn/${course.slug}/module/${pos}`, { e: "Complete all five journal sections before submitting." }));
      }
    } else if (!Object.values(fields).some((v) => v)) {
      return redirect(res, withMsg(`/learn/${course.slug}/module/${pos}`, { e: "Write something before saving a draft." }));
    }
    if (!entry) {
      const info = db.prepare("INSERT INTO journal_entries (enrollment_id, module_id, context, analysis, application, reflection, future_practice, evidence_note, status) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)").run(enrollment.id, module.id, fields.context, fields.analysis, fields.application, fields.reflection, fields.future_practice, fields.evidence_note, action === "submit" ? "submitted" : "draft");
      entry = db.prepare("SELECT * FROM journal_entries WHERE id = ?").get(Number(info.lastInsertRowid));
    } else {
      const nextStatus = action === "submit" ? "submitted" : entry.status === "revision_requested" ? "revision_requested" : "draft";
      db.prepare("UPDATE journal_entries SET context=?, analysis=?, application=?, reflection=?, future_practice=?, evidence_note=?, status=?, updated_at=datetime('now'), submitted_at = CASE WHEN ? = 'submitted' THEN datetime('now') ELSE submitted_at END WHERE id=?")
        .run(fields.context, fields.analysis, fields.application, fields.reflection, fields.future_practice, fields.evidence_note, nextStatus, action, entry.id);
      entry = db.prepare("SELECT * FROM journal_entries WHERE id = ?").get(entry.id);
    }
    if (action === "submit") {
      const nextVersion = (entry.current_version || 0) + 1;
      db.prepare("INSERT INTO journal_versions (entry_id, version, context, analysis, application, reflection, future_practice, evidence_note) VALUES (?, ?, ?, ?, ?, ?, ?, ?)")
        .run(entry.id, nextVersion, fields.context, fields.analysis, fields.application, fields.reflection, fields.future_practice, fields.evidence_note);
      db.prepare("UPDATE journal_entries SET current_version = ?, submitted_at = datetime('now'), updated_at = datetime('now') WHERE id = ?").run(nextVersion, entry.id);
      audit(user.id, "journal_submitted", `Enrollment ${enrollment.id} module ${pos}, version ${nextVersion}.`);
      return redirect(res, withMsg(`/learn/${course.slug}/module/${pos}`, { n: `Journal entry submitted (version ${nextVersion}).` }));
    }
    audit(user.id, "journal_draft_saved", `Enrollment ${enrollment.id} module ${pos}.`);
    return redirect(res, withMsg(`/learn/${course.slug}/module/${pos}`, { n: "Draft saved." }));
  }

  const completeMatch = pathname.match(/^\/learn\/([a-z0-9-]+)\/module\/(\d+)\/complete$/);
  if (completeMatch && req.method === "POST") {
    const course = getCourseBySlug(completeMatch[1]);
    const pos = Number(completeMatch[2]);
    if (!course) return notFound(res, user);
    const enrollment = getEnrollment(user.id, course.id);
    if (!enrollment || enrollment.status !== "active") return redirect(res, withMsg(`/courses/${course.slug}`, { e: "Active enrollment is required." }));
    const allModules = getModules(course.id);
    const module = allModules.find((m) => m.position === pos);
    if (!module) return notFound(res, user);
    const form = Object.fromEntries(new URLSearchParams(req.rawBody || ""));
    const response = String(form.activity_response || "").trim();
    if (response.length < 20) return redirect(res, withMsg(`/learn/${course.slug}/module/${pos}`, { e: "Write a short activity response (at least 20 characters)." }));
    if (pos !== 1) {
      if (course.format === "practicum") {
        if (module.required_end && allModules.filter((x) => !x.required_end).some((x) => !moduleDone(enrollment.id, x.id))) return redirect(res, withMsg(`/learn/${course.slug}/module/${pos}`, { e: "Complete Modules 1–6 before Module 7." }));
        if (!module.required_beginning && !module.required_end && !moduleDone(enrollment.id, allModules.find((x) => x.position === 1)?.id)) return redirect(res, withMsg(`/learn/${course.slug}/module/${pos}`, { e: "Complete Module 1 first." }));
      } else if (!moduleDone(enrollment.id, allModules.find((x) => x.position === pos - 1)?.id)) {
        return redirect(res, withMsg(`/learn/${course.slug}/module/${pos}`, { e: "Complete the previous module first." }));
      }
    }
    if (course.format === "practicum" && pos === 1 && db.prepare("SELECT COUNT(*) AS n FROM profiles WHERE enrollment_id = ?").get(enrollment.id).n < 1) {
      return redirect(res, withMsg(`/courses/${course.slug}/learn`, { e: "Create your Production Profile before completing Module 1." }));
    }
    const existing = db.prepare("SELECT * FROM progress WHERE enrollment_id = ? AND module_id = ?").get(enrollment.id, module.id);
    if (existing) db.prepare("UPDATE progress SET activity_response = ?, completed_at = COALESCE(completed_at, datetime('now')) WHERE id = ?").run(response, existing.id);
    else db.prepare("INSERT INTO progress (enrollment_id, module_id, activity_response, completed_at) VALUES (?, ?, ?, datetime('now'))").run(enrollment.id, module.id, response);
    audit(user.id, "module_completed", `Enrollment ${enrollment.id} module ${pos}.`);
    maybeComplete(enrollment.id);
    return redirect(res, withMsg(`/learn/${course.slug}/module/${pos}`, { n: existing?.completed_at ? "Activity response updated." : "Module complete." }));
  }

  // assessment
  const assessMatch = pathname.match(/^\/courses\/([a-z0-9-]+)\/assessment$/);
  if (assessMatch) {
    const course = getCourseBySlug(assessMatch[1]);
    if (!course) return notFound(res, user);
    const enrollment = getEnrollment(user.id, course.id);
    if (!enrollment || enrollment.status !== "active") return redirect(res, withMsg(`/courses/${course.slug}`, { e: "Active enrollment is required." }));
    const assessment = db.prepare("SELECT * FROM assessments WHERE course_id = ?").get(course.id);
    if (!assessment) return redirect(res, withMsg(`/courses/${course.slug}/learn`, { e: "This course has no assessment configured." }));
    const questions = JSON.parse(assessment.questions_json || "[]");
    if (req.method === "POST") {
      const form = Object.fromEntries(new URLSearchParams(req.rawBody || ""));
      let correct = 0;
      const answers = {};
      for (let i = 0; i < questions.length; i++) {
        const val = form[`q${i}`];
        answers[`q${i}`] = val;
        if (val !== undefined && Number(val) === questions[i].answer) correct++;
      }
      const score = questions.length ? Math.round((correct / questions.length) * 100) : 0;
      const passed = score >= assessment.passing_percent;
      db.prepare("INSERT INTO assessment_attempts (enrollment_id, user_id, score, passed, answers_json) VALUES (?, ?, ?, ?, ?)").run(enrollment.id, user.id, score, passed ? 1 : 0, JSON.stringify(answers));
      audit(user.id, "assessment_attempt", `Enrollment ${enrollment.id}: ${score}% (${passed ? "passed" : "not passed"}).`);
      maybeComplete(enrollment.id);
      return redirect(res, withMsg(`/courses/${course.slug}/assessment`, { n: `Assessment submitted: ${score}%. ${passed ? "Passed." : "Not yet passed — review the modules and try again."}` }));
    }
    return page(res, { title: "Final assessment", user, notice: f.notice, error: f.error, body: P.assessmentPage({ course, assessment, latestAttempt: latestAttempt(enrollment.id), questions }) });
  }

  // evaluation
  const evalMatch = pathname.match(/^\/courses\/([a-z0-9-]+)\/evaluation$/);
  if (evalMatch) {
    const course = getCourseBySlug(evalMatch[1]);
    if (!course) return notFound(res, user);
    const enrollment = getEnrollment(user.id, course.id);
    if (!enrollment || enrollment.status !== "active") return redirect(res, withMsg(`/courses/${course.slug}`, { e: "Active enrollment is required." }));
    const existing = db.prepare("SELECT * FROM evaluations WHERE enrollment_id = ?").get(enrollment.id);
    if (req.method === "POST") {
      const form = Object.fromEntries(new URLSearchParams(req.rawBody || ""));
      const keys = ["content", "instruction", "feedback", "application", "overall"];
      const ratings = {};
      for (const k of keys) {
        const n = Number(form[k]);
        if (!Number.isInteger(n) || n < 1 || n > 5) return redirect(res, withMsg(`/courses/${course.slug}/evaluation`, { e: "Please answer every rating question." }));
        ratings[k] = n;
      }
      if (existing) db.prepare("UPDATE evaluations SET ratings_json = ?, comments = ?, submitted_at = datetime('now') WHERE id = ?").run(JSON.stringify(ratings), String(form.comments || "").trim(), existing.id);
      else db.prepare("INSERT INTO evaluations (enrollment_id, user_id, ratings_json, comments) VALUES (?, ?, ?, ?)").run(enrollment.id, user.id, JSON.stringify(ratings), String(form.comments || "").trim());
      audit(user.id, "evaluation_submitted", `Enrollment ${enrollment.id}.`);
      maybeComplete(enrollment.id);
      return redirect(res, withMsg(`/courses/${course.slug}/learn`, { n: "Evaluation submitted. Thank you." }));
    }
    return page(res, { title: "Course evaluation", user, notice: f.notice, error: f.error, body: P.evaluationPage({ course, evaluation: existing, existing: !!existing }) });
  }

  // reviews: request / resubmit
  if (pathname === "/reviews/request" && req.method === "POST") {
    const form = Object.fromEntries(new URLSearchParams(req.rawBody || ""));
    const enrollment = getEnrollmentById(Number(form.enrollment_id));
    const n = Number(form.review_number);
    if (!enrollment || enrollment.user_id !== user.id) return redirect(res, withMsg("/dashboard", { e: "Enrollment not found." }));
    const course = getCourseById(enrollment.course_id);
    if (enrollment.status !== "active" || course.format !== "practicum" || ![1, 2, 3].includes(n)) return redirect(res, withMsg(`/courses/${course.slug}/learn`, { e: "Review request is not available." }));
    const elig = reviewEligibility(enrollment, course, n);
    if (!elig.ok) return redirect(res, withMsg(`/courses/${course.slug}/learn`, { e: elig.reason }));
    const maxRound = db.prepare("SELECT COALESCE(MAX(round), 0) AS r FROM reviews WHERE enrollment_id = ? AND review_number = ?").get(enrollment.id, n).r;
    const instructorId = pickInstructor();
    const info = db.prepare("INSERT INTO reviews (enrollment_id, instructor_id, review_number, round, status) VALUES (?, ?, ?, ?, 'pending')").run(enrollment.id, instructorId, n, maxRound + 1);
    audit(user.id, "review_requested", `Enrollment ${enrollment.id}, ${REVIEW_TITLES[n]}, round ${maxRound + 1}.`);
    notify(user.id, `${REVIEW_TITLES[n]} requested`, "Your submission is in the review queue. Target feedback time is five business days.", `/courses/${course.slug}/learn`);
    const instr = instructorId ? db.prepare("SELECT id FROM users WHERE id = ?").get(instructorId) : null;
    if (instr) notify(instr.id, "New review assigned", `${REVIEW_TITLES[n]} for enrollment ${enrollment.id} is waiting.`, `/instructor/reviews/${Number(info.lastInsertRowid)}`);
    return redirect(res, withMsg(`/courses/${course.slug}/learn`, { n: `${REVIEW_TITLES[n]} requested.` }));
  }
  if (pathname === "/reviews/resubmit" && req.method === "POST") {
    const form = Object.fromEntries(new URLSearchParams(req.rawBody || ""));
    const enrollment = getEnrollmentById(Number(form.enrollment_id));
    const n = Number(form.review_number);
    if (!enrollment || enrollment.user_id !== user.id) return redirect(res, withMsg("/dashboard", { e: "Enrollment not found." }));
    const course = getCourseById(enrollment.course_id);
    const latest = getLatestReview(enrollment.id, n);
    if (!latest || latest.status !== "revision_requested") return redirect(res, withMsg(`/courses/${course.slug}/learn`, { e: "This review is not open for resubmission." }));
    const mods = getModules(course.id);
    const ok = REVIEW_MODULES[n].every((pos) => {
      const m = mods.find((x) => x.position === pos);
      const e = m ? db.prepare("SELECT status FROM journal_entries WHERE enrollment_id = ? AND module_id = ?").get(enrollment.id, m.id) : null;
      return e && e.status === "submitted";
    });
    if (!ok) return redirect(res, withMsg(`/courses/${course.slug}/learn`, { e: "Resubmit the requested journal entries before requesting a new review round." }));
    const instructorId = latest.instructor_id || pickInstructor();
    const info = db.prepare("INSERT INTO reviews (enrollment_id, instructor_id, review_number, round, status) VALUES (?, ?, ?, ?, 'pending')").run(enrollment.id, instructorId, n, latest.round + 1);
    audit(user.id, "review_resubmitted", `Enrollment ${enrollment.id}, ${REVIEW_TITLES[n]}, round ${latest.round + 1}.`);
    if (instructorId) notify(instructorId, "Review resubmitted", `${REVIEW_TITLES[n]} for enrollment ${enrollment.id} round ${latest.round + 1} is waiting.`, `/instructor/reviews/${Number(info.lastInsertRowid)}`);
    return redirect(res, withMsg(`/courses/${course.slug}/learn`, { n: `${REVIEW_TITLES[n]} resubmitted for review.` }));
  }

  return false;
}

async function startEnrollment(req, res, user, course, tierCode) {
  if (!user) return redirect(res, withMsg(`/courses/${course.slug}`, { e: "Log in to enroll." }));
  let tier = null;
  if (course.price_cents > 0) {
    const tiers = db.prepare("SELECT * FROM price_tiers WHERE course_id = ? AND active = 1 ORDER BY sort").all(course.id);
    if (tiers.length) {
      tier = tiers.find((t) => t.code === tierCode);
      if (!tier) return redirect(res, withMsg(`/courses/${course.slug}`, { e: "Choose an enrollment option." }));
      if (tier.seats_limit) {
        const used = db.prepare("SELECT COUNT(*) AS n FROM enrollments WHERE course_id = ? AND tier = ? AND status != 'cancelled'").get(course.id, tier.code).n;
        if (used >= tier.seats_limit) return redirect(res, withMsg(`/courses/${course.slug}`, { e: "That enrollment option is full. Choose another option." }));
      }
    } else {
      tier = { code: "standard", amount_cents: course.price_cents };
    }
  }
  const amount = course.price_cents > 0 ? tier.amount_cents : 0;
  const tierName = tier ? tier.code : "free";
  let enrollment = getEnrollment(user.id, course.id);
  if (enrollment) {
    if (enrollment.status === "active" || enrollment.status === "completed") return redirect(res, withMsg(`/courses/${course.slug}/learn`, { n: "You are already enrolled." }));
    if (enrollment.status === "pending_payment") {
      db.prepare("UPDATE enrollments SET tier = ?, amount_cents = ? WHERE id = ?").run(tierName, amount, enrollment.id);
      enrollment = getEnrollmentById(enrollment.id);
      return continuePayment(req, res, user, enrollment, course);
    }
    db.prepare("UPDATE enrollments SET status = ?, tier = ?, amount_cents = ?, enrolled_at = datetime('now') WHERE id = ?").run(amount === 0 ? "active" : "pending_payment", tierName, amount, enrollment.id);
    enrollment = getEnrollmentById(enrollment.id);
  } else {
    const info = db.prepare("INSERT INTO enrollments (user_id, course_id, status, tier, amount_cents) VALUES (?, ?, ?, ?, ?)").run(user.id, course.id, amount === 0 ? "active" : "pending_payment", tierName, amount);
    enrollment = getEnrollmentById(Number(info.lastInsertRowid));
  }
  audit(user.id, "enrollment_created", `Course ${course.slug} (${tierName}, ${money(amount)}), status ${enrollment.status}.`);
  if (amount === 0) {
    notify(user.id, "Enrollment confirmed", `You are enrolled in ${course.title}.`, `/courses/${course.slug}/learn`);
    return redirect(res, withMsg(`/courses/${course.slug}/learn`, { n: "Enrollment confirmed. Welcome to the course." }));
  }
  return continuePayment(req, res, user, enrollment, course);
}

async function continuePayment(req, res, user, enrollment, course) {
  if (enrollment.amount_cents === 0) {
    db.prepare("UPDATE enrollments SET status = 'active' WHERE id = ?").run(enrollment.id);
    return redirect(res, withMsg(`/courses/${course.slug}/learn`, { n: "Enrollment is active." }));
  }
  if (stripeEnabled) {
    try {
      const session = await createStripeCheckout(enrollment, course, user);
      db.prepare("INSERT INTO payments (enrollment_id, user_id, amount_cents, provider, provider_ref, status) VALUES (?, ?, ?, 'stripe', ?, 'pending')").run(enrollment.id, user.id, enrollment.amount_cents, session.id);
      return redirect(res, session.url, 303);
    } catch (err) {
      console.error("Stripe checkout error:", err.message);
      return redirect(res, withMsg(`/courses/${course.slug}`, { e: "Online payment is temporarily unavailable. Please contact support." }));
    }
  }
  if (demoPayments) {
    recordPayment(enrollment, "demo", `demo-${enrollment.id}-${Date.now()}`, "succeeded");
    return redirect(res, withMsg(`/courses/${course.slug}/learn`, { n: "Test payment recorded. Enrollment is active. (Local test mode only.)" }));
  }
  if (!db.prepare("SELECT id FROM payments WHERE enrollment_id = ? AND status = 'pending'").get(enrollment.id)) {
    db.prepare("INSERT INTO payments (enrollment_id, user_id, amount_cents, provider, provider_ref, status) VALUES (?, ?, ?, 'manual', '', 'pending')").run(enrollment.id, user.id, enrollment.amount_cents);
  }
  notify(user.id, "Enrollment pending payment", `Your enrollment in ${course.title} is pending payment. We will email a payment link.`, `/dashboard`);
  return redirect(res, withMsg("/dashboard", { n: "Enrollment created. Payment is pending; we will email a payment link." }));
}

async function handleInstructor(req, res, url, user) {
  const pathname = url.pathname;
  const f = flash(url);
  if (!user) return redirect(res, `/login?next=${encodeURIComponent(pathname)}`);
  if (user.role !== "instructor" && user.role !== "admin") return sendHtml(res, V.layout({ title: "Forbidden", user, body: `<section class="section"><div class="container narrow"><h1>Not allowed</h1><p>Instructor access is required.</p></div></section>` }), 403);

  if (pathname === "/instructor") {
    if (user.role === "admin") return redirect(res, "/admin/reviews");
    const reviews = db.prepare(`SELECT r.*, u.full_name AS student_name, c.title AS course_title
      FROM reviews r JOIN enrollments e ON e.id = r.enrollment_id JOIN users u ON u.id = e.user_id JOIN courses c ON c.id = e.course_id
      WHERE r.instructor_id = ? OR r.instructor_id IS NULL ORDER BY CASE r.status WHEN 'pending' THEN 0 WHEN 'in_progress' THEN 1 ELSE 2 END, r.id DESC`).all(user.id);
    for (const r of reviews) r.review_title = REVIEW_TITLES[r.review_number];
    const stats = {
      pending: reviews.filter((r) => r.status === "pending" || r.status === "in_progress").length,
      completed: db.prepare("SELECT COUNT(*) AS n FROM reviews WHERE instructor_id = ? AND status IN ('approved','revision_requested')").get(user.id).n,
      workload: db.prepare("SELECT COUNT(*) AS n FROM reviews WHERE instructor_id = ? AND status IN ('pending','in_progress')").get(user.id).n,
    };
    return page(res, { title: "Instructor review queue", user, notice: f.notice, error: f.error, body: P.instructorDashboard({ user, reviews, stats }) });
  }
  const reviewMatch = pathname.match(/^\/instructor\/reviews\/(\d+)$/);
  if (reviewMatch) {
    const review = db.prepare(`SELECT r.*, u.full_name AS instructor_name FROM reviews r LEFT JOIN users u ON u.id = r.instructor_id WHERE r.id = ?`).get(Number(reviewMatch[1]));
    if (!review) return notFound(res, user);
    if (user.role !== "admin" && review.instructor_id && review.instructor_id !== user.id) return sendHtml(res, V.layout({ title: "Forbidden", user, body: `<section class="section"><div class="container narrow"><h1>Not allowed</h1><p>This review is assigned to another instructor.</p></div></section>` }), 403);
    const enrollment = getEnrollmentById(review.enrollment_id);
    const student = db.prepare("SELECT * FROM users WHERE id = ?").get(enrollment.user_id);
    const course = getCourseById(enrollment.course_id);
    const scope = REVIEW_MODULES[review.review_number] || [];
    const entries = db.prepare(`SELECT je.*, m.position AS module_position, m.title AS module_title FROM journal_entries je JOIN modules m ON m.id = je.module_id WHERE je.enrollment_id = ? AND m.position IN (${scope.map(() => "?").join(",")}) AND je.current_version > 0 ORDER BY m.position`).all(enrollment.id, ...scope);
    const profiles = db.prepare("SELECT * FROM profiles WHERE enrollment_id = ? ORDER BY id DESC").all(enrollment.id);
    const artifacts = db.prepare(`SELECT a.*, m.position AS module_position FROM artifacts a LEFT JOIN journal_entries je ON je.id = a.journal_entry_id LEFT JOIN modules m ON m.id = je.module_id WHERE a.enrollment_id = ? ORDER BY a.id DESC`).all(enrollment.id);
    const priorRounds = db.prepare("SELECT * FROM reviews WHERE enrollment_id = ? AND review_number = ? AND id != ? ORDER BY round DESC").all(enrollment.id, review.review_number, review.id);
    if (req.method === "POST") {
      if (user.role === "admin") return redirect(res, withMsg(`/admin/reviews/${review.id}`, { e: "Only instructors submit review decisions." }));
      if (review.status === "approved" || review.status === "revision_requested") return redirect(res, withMsg(`/instructor/reviews/${review.id}`, { e: "This review already has a decision." }));
      const form = Object.fromEntries(new URLSearchParams(req.rawBody || ""));
      const scores = {};
      let scoresOk = true;
      for (const r of RUBRIC) {
        const n = Number(form[r.key]);
        if (!Number.isInteger(n) || n < 1 || n > 4) scoresOk = false;
        scores[r.key] = n;
      }
      const feedback = String(form.feedback || "").trim();
      const decision = form.decision === "approve" ? "approved" : "revision_requested";
      if (!scoresOk) return redirect(res, withMsg(`/instructor/reviews/${review.id}`, { e: "Choose a score from 1 to 4 for every rubric criterion." }));
      if (feedback.length < 20) return redirect(res, withMsg(`/instructor/reviews/${review.id}`, { e: "Write written feedback of at least 20 characters." }));
      db.prepare("UPDATE reviews SET instructor_id = ?, status = ?, scores_json = ?, feedback = ?, decision_at = datetime('now') WHERE id = ?").run(user.id, decision, JSON.stringify(scores), feedback, review.id);
      if (decision === "revision_requested") {
        for (const pos of scope) {
          const m = getModules(course.id).find((x) => x.position === pos);
          if (m) db.prepare("UPDATE journal_entries SET status = 'revision_requested', updated_at = datetime('now') WHERE enrollment_id = ? AND module_id = ? AND status = 'submitted'").run(enrollment.id, m.id);
        }
        audit(user.id, "review_revision_requested", `Review ${review.id} (${REVIEW_TITLES[review.review_number]}) for enrollment ${enrollment.id}.`);
        notify(enrollment.user_id, "Revision requested", `${REVIEW_TITLES[review.review_number]} needs revision. Read the feedback, update your journal entries, and resubmit.`, `/courses/${course.slug}/learn`);
      } else {
        audit(user.id, "review_approved", `Review ${review.id} (${REVIEW_TITLES[review.review_number]}) for enrollment ${enrollment.id}.`);
        notify(enrollment.user_id, "Review approved", `${REVIEW_TITLES[review.review_number]} was approved.`, `/courses/${course.slug}/learn`);
        maybeComplete(enrollment.id);
      }
      return redirect(res, withMsg(`/instructor/reviews/${review.id}`, { n: "Review decision saved." }));
    }
    return page(res, {
      title: `Review: ${student.full_name}`, user, notice: f.notice, error: f.error,
      body: P.reviewPage({ user, review, student, course, modules: getModules(course.id), entries, profiles, artifacts, history: [], priorRounds, isAdmin: false }),
    });
  }
  return false;
}

async function handleAdmin(req, res, url, user) {
  const pathname = url.pathname;
  const f = flash(url);
  if (!user) return redirect(res, `/login?next=${encodeURIComponent(pathname)}`);
  if (user.role !== "admin") return sendHtml(res, V.layout({ title: "Forbidden", user, body: `<section class="section"><div class="container narrow"><h1>Not allowed</h1><p>Administrator access is required.</p></div></section>` }), 403);

  if (pathname === "/admin") {
    const stats = {
      users: db.prepare("SELECT COUNT(*) AS n FROM users").get().n,
      active: db.prepare("SELECT COUNT(*) AS n FROM enrollments WHERE status = 'active'").get().n,
      pending_reviews: db.prepare("SELECT COUNT(*) AS n FROM reviews WHERE status IN ('pending','in_progress')").get().n,
      completions: db.prepare("SELECT COUNT(*) AS n FROM completions").get().n,
      revenue_cents: db.prepare("SELECT COALESCE(SUM(amount_cents),0) AS n FROM payments WHERE status = 'succeeded'").get().n,
    };
    const recentAudit = db.prepare("SELECT a.*, u.full_name AS actor_name FROM audit_log a LEFT JOIN users u ON u.id = a.actor_id ORDER BY a.id DESC LIMIT 10").all();
    return page(res, { title: "Admin", user, notice: f.notice, error: f.error, body: P.adminDashboard({ stats, recentAudit }) });
  }
  if (pathname === "/admin/users") {
    const users = db.prepare("SELECT * FROM users ORDER BY id").all();
    return page(res, { title: "Users", user, notice: f.notice, error: f.error, body: P.adminUsers({ users }) });
  }
  const adminUserMatch = pathname.match(/^\/admin\/users\/(\d+)$/);
  if (adminUserMatch && req.method === "POST") {
    const target = db.prepare("SELECT * FROM users WHERE id = ?").get(Number(adminUserMatch[1]));
    if (!target) return redirect(res, withMsg("/admin/users", { e: "User not found." }));
    const form = Object.fromEntries(new URLSearchParams(req.rawBody || ""));
    if (form.action === "role") {
      const role = ["student", "instructor", "admin"].includes(form.role) ? form.role : null;
      if (!role) return redirect(res, withMsg("/admin/users", { e: "Invalid role." }));
      if (target.id === user.id && role !== "admin") return redirect(res, withMsg("/admin/users", { e: "You cannot remove your own admin role." }));
      db.prepare("UPDATE users SET role = ?, updated_at = datetime('now') WHERE id = ?").run(role, target.id);
      audit(user.id, "user_role_changed", `${target.email} -> ${role}`);
      return redirect(res, withMsg("/admin/users", { n: `${target.full_name} is now ${role}.` }));
    }
    if (form.action === "verify") {
      db.prepare("UPDATE users SET email_verified = 1, updated_at = datetime('now') WHERE id = ?").run(target.id);
      audit(user.id, "user_email_verified", target.email);
      return redirect(res, withMsg("/admin/users", { n: `${target.email} marked verified.` }));
    }
    if (form.action === "reset") {
      const token = emailToken(target.id, "reset", 1);
      const link = `${BASE_URL}/reset?token=${token}`;
      const sent = await sendEmail(target.email, "Reset your Cobb Strategic Online Academy password", `Hello ${target.full_name},\n\nReset your password: ${link}\n\nThis link expires in 1 hour.`);
      audit(user.id, "admin_password_reset_link", target.email);
      const msg = sent.mode === "console" ? "Email delivery is not connected. Reset link: " + link : `Password reset link sent to ${target.email}.`;
      return redirect(res, withMsg("/admin/users", { n: msg }));
    }
    return redirect(res, withMsg("/admin/users", { e: "Unknown action." }));
  }
  if (pathname === "/admin/courses") {
    if (req.method === "POST" && url.pathname === "/admin/courses/create") { /* handled below via create route */ }
    const courses = db.prepare("SELECT * FROM courses ORDER BY id").all();
    return page(res, { title: "Courses", user, notice: f.notice, error: f.error, body: P.adminCourses({ courses }) });
  }
  if (pathname === "/admin/courses/create" && req.method === "POST") {
    const form = Object.fromEntries(new URLSearchParams(req.rawBody || ""));
    const title = String(form.title || "").trim();
    if (!title) return redirect(res, withMsg("/admin/courses", { e: "Title is required." }));
    let slug = slugify(form.slug || title);
    if (!slug) slug = `course-${Date.now()}`;
    while (db.prepare("SELECT id FROM courses WHERE slug = ?").get(slug)) slug += "-2";
    const format = form.format === "practicum" ? "practicum" : "traditional";
    const info = db.prepare("INSERT INTO courses (slug, title, subtitle, description, format, price_cents, clock_hours, audience, published) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0)")
      .run(slug, title, String(form.subtitle || "").trim(), String(form.description || "").trim(), format, Math.max(0, Number(form.price_cents) || 0), Math.max(0, Number(form.clock_hours) || 0), String(form.audience || "").trim());
    const cid = Number(info.lastInsertRowid);
    db.prepare("INSERT INTO course_versions (course_id, version, title, notes) VALUES (?, '1.0', ?, 'Initial draft.')").run(cid, title);
    db.prepare("INSERT INTO assessments (course_id, title, questions_json, passing_percent) VALUES (?, 'Final assessment', '[]', 75)").run(cid);
    audit(user.id, "course_created", `${title} (${slug})`);
    return redirect(res, withMsg(`/admin/courses/${cid}`, { n: "Course created as a draft. Add modules and publish when ready." }));
  }
  const adminCourseMatch = pathname.match(/^\/admin\/courses\/(\d+)$/);
  if (adminCourseMatch) {
    const course = getCourseById(Number(adminCourseMatch[1]));
    if (!course) return notFound(res, user);
    if (req.method === "POST") {
      const form = Object.fromEntries(new URLSearchParams(req.rawBody || ""));
      const action = form.action || "update";
      if (action === "update") {
        const oldVersion = course.version;
        const newVersion = String(form.version || course.version).trim() || course.version;
        db.prepare("UPDATE courses SET title=?, subtitle=?, description=?, format=?, price_cents=?, clock_hours=?, version=?, audience=?, updated_at=datetime('now') WHERE id=?")
          .run(String(form.title || course.title).trim(), String(form.subtitle || "").trim(), String(form.description || "").trim(), form.format === "practicum" ? "practicum" : "traditional", Math.max(0, Number(form.price_cents) || 0), Math.max(0, Number(form.clock_hours) || 0), newVersion, String(form.audience || "").trim(), course.id);
        if (newVersion !== oldVersion) db.prepare("INSERT INTO course_versions (course_id, version, title, notes) VALUES (?, ?, ?, ?)").run(course.id, newVersion, String(form.title || course.title).trim(), "Version updated by administrator. Historical completions keep their original version.");
        audit(user.id, "course_updated", `Course ${course.slug} updated${newVersion !== oldVersion ? ` to version ${newVersion}` : ""}.`);
        return redirect(res, withMsg(`/admin/courses/${course.id}`, { n: "Course saved." }));
      }
      if (action === "publish") {
        db.prepare("UPDATE courses SET published = ?, updated_at = datetime('now') WHERE id = ?").run(course.published ? 0 : 1, course.id);
        audit(user.id, "course_publish_toggled", `${course.slug} -> ${course.published ? "unpublished" : "published"}`);
        return redirect(res, withMsg(`/admin/courses/${course.id}`, { n: course.published ? "Course unpublished." : "Course published." }));
      }
      if (action === "retire") {
        db.prepare("UPDATE courses SET retired = ?, published = CASE WHEN ? = 1 THEN 0 ELSE published END, updated_at = datetime('now') WHERE id = ?").run(course.retired ? 0 : 1, course.retired ? 0 : 1, course.id);
        audit(user.id, "course_retire_toggled", `${course.slug} -> ${course.retired ? "restored" : "retired"}`);
        return redirect(res, withMsg(`/admin/courses/${course.id}`, { n: course.retired ? "Course restored." : "Course retired. Historical records are preserved." }));
      }
      if (action === "cpe") {
        db.prepare("UPDATE courses SET cpe_approved = ?, updated_at = datetime('now') WHERE id = ?").run(course.cpe_approved ? 0 : 1, course.id);
        audit(user.id, "course_cpe_toggled", `${course.slug} CPE approved -> ${course.cpe_approved ? "no" : "yes"}`);
        return redirect(res, withMsg(`/admin/courses/${course.id}`, { n: course.cpe_approved ? "CPE approval removed." : "CPE approval recorded." }));
      }
      if (action === "add_tier") {
        const code = slugify(form.code || "");
        const label = String(form.label || "").trim();
        const amount = Math.max(0, Number(form.amount_cents) || 0);
        const seats = form.seats_limit ? Math.max(1, Number(form.seats_limit)) : null;
        if (!code || !label) return redirect(res, withMsg(`/admin/courses/${course.id}`, { e: "Tier code and label are required." }));
        if (db.prepare("SELECT id FROM price_tiers WHERE course_id = ? AND code = ?").get(course.id, code)) return redirect(res, withMsg(`/admin/courses/${course.id}`, { e: "Tier code already exists." }));
        db.prepare("INSERT INTO price_tiers (course_id, code, label, amount_cents, seats_limit, active, sort) VALUES (?, ?, ?, ?, ?, 1, ?)").run(course.id, code, label, amount, seats, db.prepare("SELECT COALESCE(MAX(sort), 0) + 1 AS n FROM price_tiers WHERE course_id = ?").get(course.id).n);
        audit(user.id, "price_tier_added", `${course.slug}: ${code} ${money(amount)}`);
        return redirect(res, withMsg(`/admin/courses/${course.id}`, { n: "Pricing tier added." }));
      }
      if (action === "add_module") {
        const title = String(form.title || "").trim();
        if (!title) return redirect(res, withMsg(`/admin/courses/${course.id}`, { e: "Module title is required." }));
        const pos = db.prepare("SELECT COALESCE(MAX(position), 0) + 1 AS n FROM modules WHERE course_id = ?").get(course.id).n;
        db.prepare("INSERT INTO modules (course_id, position, title, duration_min, content_html, activities_json) VALUES (?, ?, ?, ?, '<p>Module content coming soon.</p>', '[]')").run(course.id, pos, title, Math.max(0, Number(form.duration_min) || 0));
        audit(user.id, "module_added", `${course.slug}: module ${pos} ${title}`);
        return redirect(res, withMsg(`/admin/courses/${course.id}`, { n: "Module added." }));
      }
      return redirect(res, withMsg(`/admin/courses/${course.id}`, { e: "Unknown action." }));
    }
    const modules = getModules(course.id);
    const tiers = db.prepare("SELECT * FROM price_tiers WHERE course_id = ? ORDER BY sort").all(course.id);
    return page(res, { title: `Edit ${course.title}`, user, notice: f.notice, error: f.error, body: P.adminCourseEdit({ course, modules, tiers }) });
  }
  const adminModuleMatch = pathname.match(/^\/admin\/modules\/(\d+)$/);
  if (adminModuleMatch && req.method === "POST") {
    const module = db.prepare("SELECT * FROM modules WHERE id = ?").get(Number(adminModuleMatch[1]));
    if (!module) return notFound(res, user);
    const form = Object.fromEntries(new URLSearchParams(req.rawBody || ""));
    const title = String(form.title || module.title).trim();
    const duration = Math.max(0, Number(form.duration_min) || 0);
    const cleanHtml = String(form.content_html || "").replace(/<script[\s\S]*?<\/script>/gi, "").replace(/\son\w+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, "");
    const activities = String(form.activities || "").split("\n").map((s) => s.trim()).filter(Boolean);
    db.prepare("UPDATE modules SET title = ?, duration_min = ?, content_html = ?, activities_json = ? WHERE id = ?").run(title, duration, cleanHtml, JSON.stringify(activities), module.id);
    audit(user.id, "module_updated", `Module ${module.id} (${title})`);
    return redirect(res, withMsg(`/admin/courses/${module.course_id}`, { n: "Module saved." }));
  }
  if (pathname === "/admin/enrollments") {
    const enrollments = db.prepare(`SELECT e.*, u.full_name AS student_name, u.email, c.title AS course_title FROM enrollments e JOIN users u ON u.id = e.user_id JOIN courses c ON c.id = e.course_id ORDER BY e.id DESC`).all();
    const instructors = db.prepare("SELECT id, full_name FROM users WHERE role = 'instructor' ORDER BY full_name").all();
    return page(res, { title: "Enrollments", user, notice: f.notice, error: f.error, body: P.adminEnrollments({ enrollments, instructors }) });
  }
  const adminEnrollMatch = pathname.match(/^\/admin\/enrollments\/(\d+)$/);
  if (adminEnrollMatch && req.method === "POST") {
    const enrollment = getEnrollmentById(Number(adminEnrollMatch[1]));
    if (!enrollment) return redirect(res, withMsg("/admin/enrollments", { e: "Enrollment not found." }));
    const form = Object.fromEntries(new URLSearchParams(req.rawBody || ""));
    if (form.action === "activate") {
      db.prepare("UPDATE enrollments SET status = 'active' WHERE id = ?").run(enrollment.id);
      if (enrollment.amount_cents > 0) {
        const pending = db.prepare("SELECT * FROM payments WHERE enrollment_id = ? AND status = 'pending'").get(enrollment.id);
        if (pending) db.prepare("UPDATE payments SET status = 'succeeded', provider = 'manual', provider_ref = ?, verified_at = datetime('now') WHERE id = ?").run(`manual-${enrollment.id}-${Date.now()}`, pending.id);
        else recordPayment(enrollment, "manual", `manual-${enrollment.id}-${Date.now()}`, "succeeded");
      }
      audit(user.id, "enrollment_activated", `Enrollment ${enrollment.id} activated manually.`);
      notify(enrollment.user_id, "Enrollment active", "Your enrollment is now active.", "/dashboard");
      return redirect(res, withMsg("/admin/enrollments", { n: "Enrollment activated and payment recorded." }));
    }
    if (form.action === "cancel") {
      db.prepare("UPDATE enrollments SET status = 'cancelled' WHERE id = ?").run(enrollment.id);
      audit(user.id, "enrollment_cancelled", `Enrollment ${enrollment.id} cancelled.`);
      return redirect(res, withMsg("/admin/enrollments", { n: "Enrollment cancelled." }));
    }
    return redirect(res, withMsg("/admin/enrollments", { e: "Unknown action." }));
  }
  if (pathname === "/admin/reviews") {
    const reviews = db.prepare(`SELECT r.*, u.full_name AS student_name, c.title AS course_title, i.full_name AS instructor_name
      FROM reviews r JOIN enrollments e ON e.id = r.enrollment_id JOIN users u ON u.id = e.user_id JOIN courses c ON c.id = e.course_id LEFT JOIN users i ON i.id = r.instructor_id
      ORDER BY r.id DESC`).all();
    const instructors = db.prepare("SELECT id, full_name FROM users WHERE role = 'instructor' ORDER BY full_name").all();
    return page(res, { title: "Reviews", user, notice: f.notice, error: f.error, body: P.adminReviews({ reviews, instructors }) });
  }
  const adminReviewAssign = pathname.match(/^\/admin\/reviews\/(\d+)\/assign$/);
  if (adminReviewAssign && req.method === "POST") {
    const review = db.prepare("SELECT * FROM reviews WHERE id = ?").get(Number(adminReviewAssign[1]));
    if (!review) return redirect(res, withMsg("/admin/reviews", { e: "Review not found." }));
    const form = Object.fromEntries(new URLSearchParams(req.rawBody || ""));
    const iid = form.instructor_id ? Number(form.instructor_id) : null;
    if (iid) {
      const ins = db.prepare("SELECT id FROM users WHERE id = ? AND role = 'instructor'").get(iid);
      if (!ins) return redirect(res, withMsg("/admin/reviews", { e: "Choose an instructor." }));
    }
    db.prepare("UPDATE reviews SET instructor_id = ? WHERE id = ?").run(iid, review.id);
    audit(user.id, "review_assigned", `Review ${review.id} instructor -> ${iid || "unassigned"}`);
    return redirect(res, withMsg("/admin/reviews", { n: "Review assignment updated." }));
  }
  const adminReviewMatch = pathname.match(/^\/admin\/reviews\/(\d+)$/);
  if (adminReviewMatch) {
    const review = db.prepare("SELECT r.*, u.full_name AS instructor_name FROM reviews r LEFT JOIN users u ON u.id = r.instructor_id WHERE r.id = ?").get(Number(adminReviewMatch[1]));
    if (!review) return notFound(res, user);
    const enrollment = getEnrollmentById(review.enrollment_id);
    const student = db.prepare("SELECT * FROM users WHERE id = ?").get(enrollment.user_id);
    const course = getCourseById(enrollment.course_id);
    const scope = REVIEW_MODULES[review.review_number] || [];
    const entries = db.prepare(`SELECT je.*, m.position AS module_position, m.title AS module_title FROM journal_entries je JOIN modules m ON m.id = je.module_id WHERE je.enrollment_id = ? AND m.position IN (${scope.map(() => "?").join(",")}) AND je.current_version > 0 ORDER BY m.position`).all(enrollment.id, ...scope);
    const profiles = db.prepare("SELECT * FROM profiles WHERE enrollment_id = ? ORDER BY id DESC").all(enrollment.id);
    const artifacts = db.prepare(`SELECT a.*, m.position AS module_position FROM artifacts a LEFT JOIN journal_entries je ON je.id = a.journal_entry_id LEFT JOIN modules m ON m.id = je.module_id WHERE a.enrollment_id = ? ORDER BY a.id DESC`).all(enrollment.id);
    const priorRounds = db.prepare("SELECT * FROM reviews WHERE enrollment_id = ? AND review_number = ? AND id != ? ORDER BY round DESC").all(enrollment.id, review.review_number, review.id);
    return page(res, { title: "Review record", user, notice: f.notice, error: f.error, body: P.reviewPage({ user, review, student, course, modules: getModules(course.id), entries, profiles, artifacts, history: [], priorRounds, isAdmin: true }) });
  }
  if (pathname === "/admin/payments") {
    const payments = db.prepare(`SELECT p.*, u.full_name AS student_name, c.title AS course_title FROM payments p JOIN users u ON u.id = p.user_id JOIN enrollments e ON e.id = p.enrollment_id JOIN courses c ON c.id = e.course_id ORDER BY p.id DESC`).all();
    const totals = {
      succeeded_cents: payments.filter((p) => p.status === "succeeded").reduce((s, p) => s + p.amount_cents, 0),
      pending_cents: payments.filter((p) => p.status === "pending").reduce((s, p) => s + p.amount_cents, 0),
      count: payments.length,
    };
    return page(res, { title: "Payments", user, notice: f.notice, error: f.error, body: P.adminPayments({ payments, totals }) });
  }
  if (pathname === "/admin/completions") {
    const completions = db.prepare(`SELECT c.*, u.full_name AS student_name, u.email FROM completions c JOIN users u ON u.id = c.user_id ORDER BY c.id DESC`).all();
    const settings = { provider_name: providerName(), provider_number: providerNumber() };
    return page(res, { title: "Completions & CPE", user, notice: f.notice, error: f.error, body: P.adminCompletions({ completions, settings }) });
  }
  if (pathname === "/admin/cpe" && req.method === "POST") {
    const form = Object.fromEntries(new URLSearchParams(req.rawBody || ""));
    setSetting("provider_name", String(form.provider_name || PROVIDER_DEFAULT).trim());
    setSetting("provider_number", String(form.provider_number || PROVIDER_NUMBER_DEFAULT).trim());
    audit(user.id, "cpe_settings_updated", `Provider: ${setting("provider_name")} / ${setting("provider_number") || "(none)"}`);
    return redirect(res, withMsg("/admin/completions", { n: "CPE provider settings saved." }));
  }
  if (pathname === "/admin/support") {
    const requests = db.prepare("SELECT * FROM support_requests ORDER BY id DESC").all();
    return page(res, { title: "Support requests", user, notice: f.notice, error: f.error, body: P.adminSupport({ requests }) });
  }
  const adminSupportMatch = pathname.match(/^\/admin\/support\/(\d+)$/);
  if (adminSupportMatch && req.method === "POST") {
    const form = Object.fromEntries(new URLSearchParams(req.rawBody || ""));
    const status = form.status === "closed" ? "closed" : "open";
    db.prepare("UPDATE support_requests SET status = ? WHERE id = ?").run(status, Number(adminSupportMatch[1]));
    audit(user.id, "support_status_changed", `Request ${adminSupportMatch[1]} -> ${status}`);
    return redirect(res, withMsg("/admin/support", { n: "Support request updated." }));
  }
  if (pathname === "/admin/audit") {
    const logs = db.prepare("SELECT a.*, u.full_name AS actor_name FROM audit_log a LEFT JOIN users u ON u.id = a.actor_id ORDER BY a.id DESC LIMIT 250").all();
    return page(res, { title: "Audit log", user, notice: f.notice, error: f.error, body: P.adminAudit({ logs }) });
  }
  return false;
}

function notFound(res, user) {
  sendHtml(res, V.layout({ title: "Page not found", user, body: `<section class="section"><div class="container narrow"><p class="eyebrow">404</p><h1>Page not found.</h1><p>The page you asked for does not exist.</p><a class="btn btn--primary btn--small" href="/">Back to home</a></div></section>` }), 404);
}

async function readBody(req, limit) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > limit) throw new Error("PAYLOAD_TOO_LARGE");
    chunks.push(chunk);
  }
  return Buffer.concat(chunks).toString("utf8");
}

const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, BASE_URL);
    if (req.method === "GET" && serveStatic(res, url.pathname)) return;
    const user = getUser(req);
    if (req.method === "POST") {
      req.rawBody = await readBody(req, 20 * 1024 * 1024);
      if (url.pathname !== "/stripe/webhook") {
        const sfs = String(req.headers["sec-fetch-site"] || "");
        const origin = req.headers.origin;
        let ok = true;
        if (sfs) {
          ok = ["same-origin", "same-site", "none"].includes(sfs);
        } else if (origin) {
          try {
            const host = new URL(origin).host;
            const allowed = new Set([req.headers.host, req.headers["x-forwarded-host"], new URL(BASE_URL).host].filter(Boolean));
            ok = allowed.has(host);
          } catch { ok = false; }
        }
        if (!ok) return sendHtml(res, V.layout({ title: "Forbidden", user, body: `<section class="section"><div class="container narrow"><h1>Request blocked</h1><p>Cross-site form submissions are not allowed.</p></div></section>` }), 403);
      }
    }
    if (url.pathname === "/stripe/webhook") {
      if (req.method === "POST") return await handlePortal(req, res, url, user);
      return sendJson(res, { ok: true });
    }
    if (url.pathname === "/logout" || url.pathname === "/login" || url.pathname === "/register" || url.pathname === "/forgot" || url.pathname === "/reset" || url.pathname === "/verify-email" || url.pathname === "/verify" || url.pathname.startsWith("/certificates/") || ["/", "/about", "/cpe", "/faq", "/contact", "/courses", "/privacy", "/terms", "/refunds"].includes(url.pathname) || /^\/courses\/[a-z0-9-]+$/.test(url.pathname)) {
      const handled = await handlePublic(req, res, url, user);
      if (handled !== false) return;
    }
    if (url.pathname.startsWith("/instructor")) {
      const h = await handleInstructor(req, res, url, user);
      if (h !== false) return;
    }
    if (url.pathname.startsWith("/admin")) {
      const h = await handleAdmin(req, res, url, user);
      if (h !== false) return;
    }
    const h = await handlePortal(req, res, url, user);
    if (h !== false) return;
    notFound(res, user);
  } catch (err) {
    console.error("Request error:", err);
    if (res.headersSent) { try { res.end(); } catch {} return; }
    if (err.message === "PAYLOAD_TOO_LARGE") return sendJson(res, { ok: false, error: "Upload is too large." }, 413);
    const user = (() => { try { return getUser(req); } catch { return null; } })();
    try {
      sendHtml(res, V.layout({ title: "Server error", user, body: `<section class="section"><div class="container narrow"><p class="eyebrow">Error</p><h1>Something went wrong.</h1><p>Please try again. If the problem continues, contact the Academy.</p><a class="btn btn--primary btn--small" href="/">Back to home</a></div></section>` }), 500);
    } catch { res.writeHead(500); res.end("Server error"); }
  }
});

server.listen(PORT, "0.0.0.0", () => {
  console.log(`Cobb Strategic Online Academy running at ${BASE_URL} (port ${PORT})`);
  console.log(`Email mode: ${emailMode}; Stripe: ${stripeEnabled ? "on" : "off"}; Demo payments: ${demoPayments ? "on" : "off"}; Data: ${DATA_DIR}`);
});
