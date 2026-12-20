import { DatabaseSync } from "node:sqlite";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { hashPassword } from "./security.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DATA_DIR = process.env.ACADEMY_DATA_DIR || path.join(__dirname, "data");
fs.mkdirSync(path.join(DATA_DIR, "uploads"), { recursive: true });

export const DB_PATH = process.env.ACADEMY_DB || path.join(DATA_DIR, "academy.db");
export const db = new DatabaseSync(DB_PATH);
db.exec("PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;");

db.exec(`
CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  email TEXT NOT NULL UNIQUE COLLATE NOCASE,
  password_hash TEXT NOT NULL,
  full_name TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'student' CHECK (role IN ('student','instructor','admin')),
  email_verified INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS sessions (
  token_hash TEXT PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS email_tokens (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  type TEXT NOT NULL,
  token_hash TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  used_at TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS courses (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  slug TEXT NOT NULL UNIQUE,
  title TEXT NOT NULL,
  subtitle TEXT NOT NULL DEFAULT '',
  description TEXT NOT NULL DEFAULT '',
  format TEXT NOT NULL DEFAULT 'traditional' CHECK (format IN ('traditional','practicum')),
  price_cents INTEGER NOT NULL DEFAULT 0,
  clock_hours REAL NOT NULL DEFAULT 0,
  cpe_approved INTEGER NOT NULL DEFAULT 0,
  published INTEGER NOT NULL DEFAULT 1,
  retired INTEGER NOT NULL DEFAULT 0,
  version TEXT NOT NULL DEFAULT '1.0',
  audience TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS course_versions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  course_id INTEGER NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
  version TEXT NOT NULL,
  title TEXT NOT NULL,
  notes TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS price_tiers (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  course_id INTEGER NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
  code TEXT NOT NULL,
  label TEXT NOT NULL,
  amount_cents INTEGER NOT NULL,
  seats_limit INTEGER,
  active INTEGER NOT NULL DEFAULT 1,
  sort INTEGER NOT NULL DEFAULT 0,
  UNIQUE(course_id, code)
);
CREATE TABLE IF NOT EXISTS modules (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  course_id INTEGER NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
  position INTEGER NOT NULL,
  title TEXT NOT NULL,
  duration_min INTEGER NOT NULL DEFAULT 0,
  content_html TEXT NOT NULL DEFAULT '',
  activities_json TEXT NOT NULL DEFAULT '[]',
  required_beginning INTEGER NOT NULL DEFAULT 0,
  required_end INTEGER NOT NULL DEFAULT 0,
  UNIQUE(course_id, position)
);
CREATE TABLE IF NOT EXISTS enrollments (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  course_id INTEGER NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
  status TEXT NOT NULL DEFAULT 'pending_payment' CHECK (status IN ('pending_payment','active','completed','cancelled')),
  tier TEXT NOT NULL DEFAULT 'standard',
  amount_cents INTEGER NOT NULL DEFAULT 0,
  enrolled_at TEXT NOT NULL DEFAULT (datetime('now')),
  completed_at TEXT,
  UNIQUE(user_id, course_id)
);
CREATE TABLE IF NOT EXISTS profiles (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  enrollment_id INTEGER NOT NULL REFERENCES enrollments(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  production_type TEXT NOT NULL DEFAULT '',
  organization TEXT NOT NULL DEFAULT '',
  role TEXT NOT NULL DEFAULT '',
  production_dates TEXT NOT NULL DEFAULT '',
  stage TEXT NOT NULL DEFAULT '',
  departments TEXT NOT NULL DEFAULT '',
  goals TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS progress (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  enrollment_id INTEGER NOT NULL REFERENCES enrollments(id) ON DELETE CASCADE,
  module_id INTEGER NOT NULL REFERENCES modules(id) ON DELETE CASCADE,
  activity_response TEXT NOT NULL DEFAULT '',
  completed_at TEXT,
  UNIQUE(enrollment_id, module_id)
);
CREATE TABLE IF NOT EXISTS journal_entries (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  enrollment_id INTEGER NOT NULL REFERENCES enrollments(id) ON DELETE CASCADE,
  module_id INTEGER NOT NULL REFERENCES modules(id) ON DELETE CASCADE,
  context TEXT NOT NULL DEFAULT '',
  analysis TEXT NOT NULL DEFAULT '',
  application TEXT NOT NULL DEFAULT '',
  reflection TEXT NOT NULL DEFAULT '',
  future_practice TEXT NOT NULL DEFAULT '',
  evidence_note TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','submitted','revision_requested')),
  current_version INTEGER NOT NULL DEFAULT 0,
  submitted_at TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE(enrollment_id, module_id)
);
CREATE TABLE IF NOT EXISTS journal_versions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  entry_id INTEGER NOT NULL REFERENCES journal_entries(id) ON DELETE CASCADE,
  version INTEGER NOT NULL,
  context TEXT NOT NULL,
  analysis TEXT NOT NULL,
  application TEXT NOT NULL,
  reflection TEXT NOT NULL,
  future_practice TEXT NOT NULL,
  evidence_note TEXT NOT NULL DEFAULT '',
  submitted_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS artifacts (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  enrollment_id INTEGER NOT NULL REFERENCES enrollments(id) ON DELETE CASCADE,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  journal_entry_id INTEGER REFERENCES journal_entries(id) ON DELETE SET NULL,
  filename TEXT NOT NULL,
  stored_name TEXT NOT NULL,
  mime TEXT NOT NULL DEFAULT 'application/octet-stream',
  size INTEGER NOT NULL DEFAULT 0,
  uploaded_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS reviews (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  enrollment_id INTEGER NOT NULL REFERENCES enrollments(id) ON DELETE CASCADE,
  instructor_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  review_number INTEGER NOT NULL,
  round INTEGER NOT NULL DEFAULT 1,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','in_progress','approved','revision_requested')),
  scores_json TEXT NOT NULL DEFAULT '{}',
  feedback TEXT NOT NULL DEFAULT '',
  decision_at TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE(enrollment_id, review_number, round)
);
CREATE TABLE IF NOT EXISTS assessments (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  course_id INTEGER NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
  title TEXT NOT NULL DEFAULT 'Final assessment',
  questions_json TEXT NOT NULL DEFAULT '[]',
  passing_percent INTEGER NOT NULL DEFAULT 75
);
CREATE TABLE IF NOT EXISTS assessment_attempts (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  enrollment_id INTEGER NOT NULL REFERENCES enrollments(id) ON DELETE CASCADE,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  score INTEGER NOT NULL,
  passed INTEGER NOT NULL,
  answers_json TEXT NOT NULL DEFAULT '{}',
  attempted_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS evaluations (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  enrollment_id INTEGER NOT NULL UNIQUE REFERENCES enrollments(id) ON DELETE CASCADE,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  ratings_json TEXT NOT NULL DEFAULT '{}',
  comments TEXT NOT NULL DEFAULT '',
  submitted_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS completions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  enrollment_id INTEGER NOT NULL UNIQUE REFERENCES enrollments(id) ON DELETE CASCADE,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  course_id INTEGER NOT NULL REFERENCES courses(id),
  course_title TEXT NOT NULL,
  course_version TEXT NOT NULL,
  completion_date TEXT NOT NULL,
  clock_hours REAL NOT NULL DEFAULT 0,
  certificate_number TEXT NOT NULL UNIQUE,
  provider_name TEXT NOT NULL,
  provider_number TEXT NOT NULL DEFAULT '',
  cpe_approved_at_issue INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS payments (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  enrollment_id INTEGER NOT NULL REFERENCES enrollments(id) ON DELETE CASCADE,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  amount_cents INTEGER NOT NULL,
  provider TEXT NOT NULL DEFAULT 'manual',
  provider_ref TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','succeeded','refunded')),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  verified_at TEXT
);
CREATE TABLE IF NOT EXISTS support_requests (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  name TEXT NOT NULL,
  email TEXT NOT NULL,
  subject TEXT NOT NULL,
  message TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open','closed')),
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS notifications (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  body TEXT NOT NULL DEFAULT '',
  link TEXT NOT NULL DEFAULT '',
  read_at TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS audit_log (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  actor_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  action TEXT NOT NULL,
  details TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);
`);

export function setting(key, fallback = "") {
  const row = db.prepare("SELECT value FROM settings WHERE key = ?").get(key);
  return row ? row.value : fallback;
}

export function setSetting(key, value) {
  db.prepare("INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value").run(key, String(value));
}

export function audit(actorId, action, details = "") {
  db.prepare("INSERT INTO audit_log (actor_id, action, details) VALUES (?, ?, ?)").run(actorId || null, action, String(details).slice(0, 2000));
}

export function notify(userId, title, body = "", link = "") {
  if (!userId) return;
  db.prepare("INSERT INTO notifications (user_id, title, body, link) VALUES (?, ?, ?, ?)").run(userId, title, body, link);
}

const MODULE_CONTENT = {
  1: `<p>A theatrical production is a learning environment before it is a performance. In this module you will define the educational purpose of your production, name your artistic and instructional goals, and set a professional learning focus for the course.</p>
<h3>Focus areas</h3><ul><li>The educational purpose of theatrical production.</li><li>Artistic and instructional goals.</li><li>Director responsibilities and professional growth.</li><li>Reflective practice as a habit.</li></ul>
<h3>Guiding questions</h3><p>What should students learn from this production that they cannot learn elsewhere? Which of your decisions are artistic, which are instructional, and which are both? Where do you want to grow as a director this cycle?</p>
<p><strong>For this module:</strong> create your Production Profile, write your Module 1 Production Journal entry, and record a short activity response below.</p>`,
  2: `<p>Strong productions begin with clear vision and honest planning. This module examines script analysis, artistic vision, scheduling, budgeting, constraints, and risk identification.</p>
<h3>Focus areas</h3><ul><li>Script and production analysis.</li><li>Articulating an artistic vision.</li><li>Rehearsal and production scheduling.</li><li>Budgeting and resource limits.</li><li>Constraints and risk identification.</li></ul>
<h3>Guiding questions</h3><p>What does the script demand of your students and your program? Which constraints are fixed, and which can be redesigned? What risks would you rather find now than at tech week?</p>
<p><strong>For this module:</strong> analyze your current or most recent production plan, identify one planning constraint and one improvement strategy in your Module 2 Journal entry, and record a short activity response.</p>`,
  3: `<p>Design is a collaborative act. This module looks at scenic, costume, lighting, sound, props, and projection choices, and at how departments communicate and share creative responsibility with students.</p>
<h3>Focus areas</h3><ul><li>Scenic, costume, lighting, sound, props, and projection design.</li><li>Design collaboration and communication across departments.</li><li>Student creative responsibility.</li><li>Decision-making when time and money are limited.</li></ul>
<h3>Guiding questions</h3><p>Where did design decisions support the story and the students? Where did communication break down? How can students own more of the creative process without losing the production's coherence?</p>
<p><strong>For this module:</strong> complete a design decision analysis and collaboration evaluation in your Module 3 Journal entry, then record a short activity response.</p>`,
  4: `<p>Rehearsals are classrooms. This module focuses on rehearsal planning, classroom management, student leadership, differentiation and accessibility, and clear communication and accountability.</p>
<h3>Focus areas</h3><ul><li>Rehearsal structure and pacing.</li><li>Classroom management in a rehearsal setting.</li><li>Building student leaders and stage managers.</li><li>Differentiation and accessibility.</li><li>Communication and accountability systems.</li></ul>
<h3>Guiding questions</h3><p>Does your rehearsal plan protect the learning of every student? How do you respond when students are absent, anxious, or disengaged? Who is carrying the production's leadership load besides you?</p>
<p><strong>For this module:</strong> evaluate your rehearsal structure and analyze one instructional challenge in your Module 4 Journal entry, then record a short activity response.</p>`,
  5: `<p>Technical theatre is where decisions meet reality. This module covers technical preparation, safety and risk management, technical rehearsals, cueing and coordination, and decision-making under pressure.</p>
<h3>Focus areas</h3><ul><li>Technical preparation and schedules.</li><li>Safety and risk management.</li><li>Technical rehearsals.</li><li>Cueing and production coordination.</li><li>Problem-solving and documentation of decisions.</li></ul>
<h3>Guiding questions</h3><p>What technical systems are most fragile in your program? Which safety practices are routine and which need attention? How do you make and record decisions when time is short?</p>
<p><strong>For this module:</strong> analyze one technical challenge, evaluate at least two possible solutions, and document your decision-making in your Module 5 Journal entry, then record a short activity response.</p>`,
  6: `<p>Performance readiness depends on operational systems. This module examines backstage and front-of-house coordination, student responsibilities, communication systems, and production documentation.</p>
<h3>Focus areas</h3><ul><li>Performance readiness and run-throughs.</li><li>Backstage and front-of-house coordination.</li><li>Student roles and responsibilities.</li><li>Communication systems.</li><li>Production documentation.</li></ul>
<h3>Guiding questions</h3><p>What systems keep a performance night calm? Where does information get lost? What documentation would help the next production run more smoothly?</p>
<p><strong>For this module:</strong> evaluate your operational systems and write a production improvement strategy in your Module 6 Journal entry, then record a short activity response.</p>`,
  7: `<p>Professional learning becomes durable when it is named and reflected upon. This final module asks you to evaluate outcomes against your goals, identify strengths and challenges, and build a future improvement plan.</p>
<h3>Focus areas</h3><ul><li>Production outcomes and evidence.</li><li>Artistic and instructional goals revisited.</li><li>Strengths and challenges.</li><li>Professional growth and future improvement.</li></ul>
<h3>Guiding questions</h3><p>What did you intend, what happened, and what explains the difference? What are three professional takeaways you will carry forward? What will you change in your next production?</p>
<p><strong>For this module:</strong> complete the Final Production Reflection in your Module 7 Journal entry, record your activity response, complete the final assessment and course evaluation, then request Review 3.</p>`,
};

const PPL_ACTIVITIES = [
  ["Create or update your Production Profile with the details of the production you will use for this course.", "Write a Module 1 Production Journal entry that names your artistic and instructional goals and your professional growth focus."],
  ["Analyze your current or most recent production plan, including schedule, budget, and constraints.", "Write a Module 2 Production Journal entry with one planning improvement strategy."],
  ["Analyze one design decision and how departments collaborated.", "Write a Module 3 Production Journal entry with one communication improvement strategy."],
  ["Evaluate your rehearsal structure and identify one instructional leadership challenge.", "Write a Module 4 Production Journal entry with one leadership improvement strategy."],
  ["Analyze one technical challenge, evaluate two possible solutions, and document the decision.", "Write a Module 5 Production Journal entry."],
  ["Evaluate your production operations, backstage and front-of-house communication, and documentation.", "Write a Module 6 Production Journal entry with one production improvement strategy."],
  ["Complete the Final Production Reflection with goal comparison, three takeaways, and a future improvement plan.", "Write a Module 7 Production Journal entry."],
];

function seedCourse(course) {
  const info = db.prepare(`INSERT INTO courses (slug, title, subtitle, description, format, price_cents, clock_hours, cpe_approved, published, version, audience)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`).run(course.slug, course.title, course.subtitle, course.description, course.format, course.price_cents, course.clock_hours, course.cpe_approved ? 1 : 0, 1, course.version, course.audience);
  const courseId = Number(info.lastInsertRowid);
  db.prepare("INSERT INTO course_versions (course_id, version, title, notes) VALUES (?, ?, ?, ?)").run(courseId, course.version, course.title, "Initial published version.");
  for (const tier of course.tiers || []) {
    db.prepare("INSERT INTO price_tiers (course_id, code, label, amount_cents, seats_limit, active, sort) VALUES (?, ?, ?, ?, ?, 1, ?)")
      .run(courseId, tier.code, tier.label, tier.amount_cents, tier.limit ?? null, tier.sort ?? 0);
  }
  for (const mod of course.modules) {
    db.prepare(`INSERT INTO modules (course_id, position, title, duration_min, content_html, activities_json, required_beginning, required_end)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)`).run(courseId, mod.position, mod.title, mod.duration, mod.content, JSON.stringify(mod.activities), mod.beginning ? 1 : 0, mod.end ? 1 : 0);
  }
  db.prepare("INSERT INTO assessments (course_id, title, questions_json, passing_percent) VALUES (?, ?, ?, ?)")
    .run(courseId, "Final assessment", JSON.stringify(course.assessment), course.passing_percent ?? 75);
  return courseId;
}

export function seed() {
  if (db.prepare("SELECT COUNT(*) AS n FROM users").get().n === 0) {
    const adminEmail = (process.env.ADMIN_EMAIL || "admin@academy.local").toLowerCase();
    const adminPassword = process.env.ADMIN_PASSWORD || "AcademyAdmin!2026";
    const instructorEmail = (process.env.INSTRUCTOR_EMAIL || "instructor@academy.local").toLowerCase();
    const instructorPassword = process.env.INSTRUCTOR_PASSWORD || "AcademyInstruct!2026";
    const studentEmail = (process.env.STUDENT_EMAIL || "student@academy.local").toLowerCase();
    const studentPassword = process.env.STUDENT_PASSWORD || "AcademyStudent!2026";
    const ins = db.prepare("INSERT INTO users (email, password_hash, full_name, role, email_verified) VALUES (?, ?, ?, ?, 1)");
    ins.run(adminEmail, hashPassword(adminPassword), "Academy Administrator", "admin");
    ins.run(instructorEmail, hashPassword(instructorPassword), "Dr. Amanda Cobb", "instructor");
    ins.run(studentEmail, hashPassword(studentPassword), "Demo Student", "student");
    audit(null, "seed_users", "Initial admin, instructor, and demo student accounts created.");
  }

  if (db.prepare("SELECT COUNT(*) AS n FROM courses").get().n === 0) {
    seedCourse({
      slug: "production-practice-lab",
      title: "The Production Practice Lab",
      subtitle: "A Reflective Professional Learning Experience for Theatre Educators",
      description: "A production-based professional development practicum for theatre educators. Connect professional learning to an actual production through seven flexible modules, a persistent Production Journal, supporting artifacts, and three instructor-reviewed checkpoints.",
      format: "practicum",
      price_cents: 8900,
      clock_hours: 6,
      cpe_approved: 0,
      version: "1.0",
      audience: "Theatre directors, technical directors, production directors, stage managers, designers, and theatre educators.",
      tiers: [
        { code: "founding", label: "Founding pilot cohort", amount_cents: 4900, limit: 15, sort: 1 },
        { code: "early", label: "Early-bird registration", amount_cents: 6900, sort: 2 },
        { code: "standard", label: "Standard enrollment", amount_cents: 8900, sort: 3 },
        { code: "late", label: "Late enrollment", amount_cents: 9900, sort: 4 },
      ],
      modules: [1, 2, 3, 4, 5, 6, 7].map((n) => ({
        position: n,
        title: ["The Production as a Learning Environment", "Production Vision and Planning", "Design, Collaboration, and Communication", "Rehearsal and Instructional Leadership", "Technical Integration and Problem-Solving", "Production Operations and Execution", "Evaluation and Professional Reflection"][n - 1],
        duration: [40, 50, 55, 55, 65, 45, 50][n - 1],
        content: MODULE_CONTENT[n],
        activities: PPL_ACTIVITIES[n - 1],
        beginning: n === 1,
        end: n === 7,
      })),
      passing_percent: 75,
      assessment: [
        { q: "What distinguishes a production-based practicum from a traditional recorded webinar?", options: ["It replaces all instructional content", "It connects structured learning to the educator's actual production responsibilities", "It removes the need for instructor feedback", "It requires no documentation"], answer: 1 },
        { q: "Which statement best describes the instructor's role in evaluating Production Journal submissions?", options: ["Judging whether the production was artistically successful", "Scoring students' acting ability", "Evaluating professional analysis, application, reflection, and future practice", "Rewriting the participant's journal entry"], answer: 2 },
        { q: "Which module must be completed first in The Production Practice Lab?", options: ["Module 7", "Module 1", "Module 4", "Any module may be first"], answer: 1 },
        { q: "In the rubric, a score of 2 is described as:", options: ["Exemplary", "Proficient", "Developing", "Incomplete"], answer: 2 },
        { q: "What should a participant do when a production has already closed before they enroll?", options: ["Fabricate new production activities", "Wait until the next production", "Use existing production documentation and retrospective analysis", "Skip the journal requirements"], answer: 2 },
        { q: "Which is a required element of a Production Journal entry?", options: ["Box office revenue only", "Context, analysis, application, reflection, and future practice", "A letter of recommendation", "A student roster with identifying information"], answer: 1 },
        { q: "How many formal instructor reviews are required in the proposed course?", options: ["One", "Two", "Three", "Five"], answer: 2 },
        { q: "What is the recommended instructor feedback turnaround target?", options: ["Same day", "Two hours", "Five business days", "Thirty days"], answer: 2 },
      ],
    });

    seedCourse({
      slug: "orientation-reflective-practice",
      title: "Academy Orientation: Reflective Practice Foundations",
      subtitle: "A free orientation to professional learning at Cobb Strategic Online Academy",
      description: "A short, free orientation course for testing the student experience. This demonstration course is not a CPE-bearing course.",
      format: "traditional",
      price_cents: 0,
      clock_hours: 0,
      cpe_approved: 0,
      version: "1.0",
      audience: "All educators exploring the Academy.",
      tiers: [],
      passing_percent: 70,
      modules: [
        {
          position: 1,
          title: "Welcome to the Academy",
          duration: 15,
          beginning: true,
          end: false,
          activities: ["Read the orientation overview.", "Write a short reflection on one professional practice you want to strengthen."],
          content: `<p>Welcome to Cobb Strategic Online Academy. This orientation introduces the Academy's approach to professional learning: practical application, reflection on real practice, and documented growth.</p><p>This demonstration course is for orientation only. It is not a CPE-bearing course.</p><p><strong>For this module:</strong> record an activity response about one practice you want to strengthen this year.</p>`,
        },
        {
          position: 2,
          title: "Reflection, Documentation, and Your Next Step",
          duration: 20,
          beginning: false,
          end: true,
          activities: ["Review the Production Practice Lab course page.", "Complete the orientation assessment."],
          content: `<p>Reflective practice asks three simple questions: What did I intend? What happened? What will I do next?</p><p>In practicum courses, you document your answers in a versioned journal and receive instructor feedback at three checkpoints.</p><p><strong>For this module:</strong> record your activity response, then complete the final assessment.</p>`,
        },
      ],
      assessment: [
        { q: "What is the purpose of a demonstration orientation course?", options: ["To award CPE credit", "To test the platform and learn how the Academy works", "To replace instructor review", "To enroll in a district package"], answer: 1 },
        { q: "Which of these is one of the three reflective practice questions?", options: ["Who paid for the tickets?", "What will I do next?", "How many seats were sold?", "What did the audience think of the lighting?"], answer: 1 },
        { q: "In a practicum course, journal submissions are:", options: ["Deleted after each review", "Versioned and kept as a record", "Public for all students to read", "Written only by the instructor"], answer: 1 },
      ],
    });
    audit(null, "seed_courses", "Seeded The Production Practice Lab and free orientation course.");
  }
}

seed();
