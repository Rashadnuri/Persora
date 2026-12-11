// End-to-end scenarios A–F, driven through the real UI in a browser (desktop and mobile viewports).
//
// LOCAL ONLY. Requires: the local test database (scripts/db/test.sh + seed-api-test.sh), and the app
// running with the test-auth double enabled (E2E_AUTH_SECRET, SUPABASE_URL on localhost, HS256
// secret). Sign-in uses /api/test-auth because no Supabase Auth server runs locally; everything
// after sign-in — every query, write and permission check — goes through the production code paths.
//
//   E2E_AUTH_SECRET=... node tests/e2e/scenarios.mjs [--mobile]
import assert from "node:assert/strict";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
let playwright;
try { playwright = require("playwright"); } catch { playwright = require(`${process.env.NODE_PATH ?? "/opt/node22/lib/node_modules"}/playwright`); }
const { chromium, devices } = playwright;

const BASE = process.env.E2E_BASE_URL ?? "http://localhost:3000";
const SECRET = process.env.E2E_AUTH_SECRET;
if (!SECRET) throw new Error("E2E_AUTH_SECRET is required");
const MOBILE = process.argv.includes("--mobile");
const RUN = String(Date.now()).slice(-8); // digits only: names stay matchable under CSS text-transform

const ORG = "10000000-0000-0000-0000-00000000000a";
const ROOM1 = "40000000-0000-0000-0000-0000000000a1";
const CHILD1 = "50000000-0000-0000-0000-0000000000a1";
const USERS = {
  a1: "owner.a@demo.test", a2: "teacher1.a@demo.test", a3: "teacher2.a@demo.test", a4: "accountant.a@demo.test",
  a6: "admissions.a@demo.test", c1: "mother.a@demo.test", c2: "grandma.a@demo.test", c3: "parent.b@demo.test",
  e1: "stranger@demo.test", f1: "platform.admin@demo.test",
};
const uid = (k) => `00000000-0000-0000-0000-0000000000${k}`;
const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Baku" }).format(new Date());

const browser = await chromium.launch();
const contextOpts = MOBILE ? { ...devices["Pixel 7"] } : { viewport: { width: 1366, height: 900 } };
const steps = [];
const step = async (name, fn) => {
  process.stdout.write(`  … ${name}`);
  await fn();
  steps.push(name);
  process.stdout.write(`\r  ✓ ${name}\n`);
};

async function as(user) {
  const ctx = await browser.newContext(contextOpts);
  if (user !== "anon") {
    const r = await ctx.request.post(`${BASE}/api/test-auth`, { headers: { "x-e2e-secret": SECRET }, data: { userId: uid(user), email: USERS[user] } });
    assert.equal(r.status(), 200, `test sign-in for ${user}`);
  }
  const page = await ctx.newPage();
  page.on("pageerror", (e) => { throw new Error(`[${user}] browser error: ${e.message}`); });
  return page;
}
const open = async (page, path) => { await page.goto(BASE + path, { waitUntil: "networkidle" }); return page.locator("body").innerText(); };
const isNotFound = async (page, path) => /Bu səhifə tapılmadı/.test(await open(page, path));
/** Submit `form` with its button and return the server's real outcome (throws on an error message). */
async function submit(form, button) {
  const before = await form.locator('[role="status"],[role="alert"]').count();
  await form.getByRole("button", { name: button, exact: typeof button === "string" }).click();
  const msg = form.locator('p[role="status"], p[role="alert"]').last();
  await msg.waitFor({ timeout: 15_000 });
  const text = await msg.innerText();
  const isError = (await msg.getAttribute("role")) === "alert";
  if (isError) throw new Error(`form error after "${button}": ${text}`);
  void before;
  return text;
}
const formWith = (scope, button) => { const root = typeof scope.page === "function" ? scope.page() : scope; return scope.locator("form").filter({ has: root.getByRole("button", { name: button, exact: typeof button === "string" }) }); };
const section = (page, text) => page.locator("section").filter({ hasText: text });
function minor(text, label) {
  const m = new RegExp(`${label.toLocaleUpperCase("az")}\\s*\\n*\\s*([\\d .,]+)\\s*₼`).exec(text.toLocaleUpperCase("az"));
  assert.ok(m, `amount for "${label}" not found`);
  const [whole, frac = "0"] = m[1].replace(/[ .]/g, "").split(",");
  return Number(whole) * 100 + Number(frac.padEnd(2, "0").slice(0, 2));
}

console.log(`E2E (${MOBILE ? "mobile" : "desktop"}) run ${RUN}`);

// ---------------------------------------------------------------- A: discover → apply → approved
const parentName = `E2E Valideyn ${RUN}`;
const kidA = `Aysel${RUN}`;
await step("A1 stranger finds the published kindergarten and cannot open its workspace", async () => {
  const e1 = await as("e1");
  const list = await open(e1, "/bagcalar");
  assert.match(list, /bağça/i);
  assert.ok(await isNotFound(e1, `/app/${ORG}`), "non-member sees workspace");
  await e1.context().close();
});
await step("A2 parent submits an enrollment application", async () => {
  const e1 = await as("e1");
  await open(e1, "/bagcalar/demo-a-main");
  await e1.getByRole("tab", { name: "Qeydiyyat" }).click();
  const form = formWith(e1, "Göndər");
  await form.locator('[name="contactName"]').fill(parentName);
  await form.locator('[name="contactPhone"]').fill("+994501112233");
  await form.locator('[name="childFirstName"]').fill(kidA);
  await form.locator('[name="childLastName"]').fill("E2E");
  await form.locator('[name="childBirthDate"]').fill("2022-03-01");
  await form.locator('[name="consent"]').check();
  await submit(form, "Göndər");
  const apps = await open(e1, "/valideyn/muracietler");
  assert.match(apps, /Qeydiyyat/);
  await e1.context().close();
});
await step("A3 teacher cannot see admissions; admissions approves into a classroom (atomic)", async () => {
  const a2 = await as("a2");
  assert.ok(await isNotFound(a2, `/app/${ORG}/muracietler`), "teacher sees admissions");
  await a2.context().close();
  const a6 = await as("a6");
  await open(a6, `/app/${ORG}/muracietler?kind=application`);
  const card = section(a6, parentName);
  const form = formWith(card, "Qəbul et");
  await form.locator('[name="classroomId"]').selectOption(ROOM1);
  await form.locator('[name="relationship"]').selectOption("mother");
  await form.getByRole("button", { name: "Qəbul et" }).click();
  await a6.waitForURL(/\/usaqlar\/[0-9a-f-]{36}$/, { timeout: 15_000 });
  await a6.locator("h1").filter({ hasText: new RegExp(kidA, "i") }).waitFor({ timeout: 15_000 });
  await a6.context().close();
});
await step("A4 parent sees the child, notification and status; cannot see other families", async () => {
  const e1 = await as("e1");
  const home = await open(e1, "/valideyn");
  assert.match(home, new RegExp(kidA, "i"));
  assert.match(await open(e1, "/valideyn/muracietler"), /Qəbul edilib/);
  assert.ok(await isNotFound(e1, `/valideyn/usaq/${CHILD1}/davamiyyet`), "parent sees another family's child");
  await e1.context().close();
});

// ---------------------------------------------------------------- B: admin registers child + connects guardian
const kidB = `Murad${RUN}`;
let childB;
await step("B1 owner registers a child, adds a guardian and enrolls", async () => {
  const a1 = await as("a1");
  await open(a1, `/app/${ORG}/usaqlar`);
  const form = formWith(a1, "Uşağı əlavə et");
  await form.locator('[name="firstName"]').fill(kidB);
  await form.locator('[name="lastName"]').fill("E2E");
  await form.locator('[name="birthDate"]').fill("2022-05-05");
  await form.getByRole("button", { name: "Uşağı əlavə et" }).click();
  await a1.waitForURL(/\/usaqlar\/[0-9a-f-]{36}$/, { timeout: 15_000 });
  childB = a1.url().split("/").pop();
  const g = formWith(a1, "Əlavə et");
  await g.locator('[name="fullName"]').fill(`E2E Ata ${RUN}`);
  await g.locator('[name="relationship"]').selectOption("father");
  await g.locator('[name="email"]').fill(USERS.c3);
  await submit(g, "Əlavə et");
  const enroll = formWith(a1, "Qrupa yaz");
  await enroll.locator('[name="classroomId"]').selectOption(ROOM1);
  await enroll.getByRole("button", { name: "Qrupa yaz" }).click();
  // the enroll form is replaced by the active enrollment row
  await a1.getByRole("button", { name: "Bitir" }).waitFor({ timeout: 15_000 });
  await a1.context().close();
});
await step("B2 guardian invitation link is accepted by the guardian's account", async () => {
  const a1 = await as("a1");
  await open(a1, `/app/${ORG}/usaqlar/${childB}`);
  const inv = formWith(a1, "Dəvət linki yarat");
  const msg = await submit(inv, "Dəvət linki yarat");
  const link = /\/devet\?token=[0-9a-f]{64}/.exec(msg)?.[0];
  assert.ok(link, "invitation link shown");
  await a1.context().close();
  const c3 = await as("c3");
  await open(c3, link);
  await c3.getByRole("button", { name: "Qəbul et" }).click();
  await c3.waitForURL(/\/valideyn$/, { timeout: 15_000 });
  await c3.locator("main").getByText(new RegExp(kidB, "i")).first().waitFor({ timeout: 15_000 });
  assert.ok(await isNotFound(c3, `/valideyn/usaq/${CHILD1}/davamiyyet`), "linked guardian sees another family's child");
  await c3.context().close();
});

// ---------------------------------------------------------------- C: attendance + daily report
const summary = `E2E günün xülasəsi ${RUN}`;
await step("C1 teacher records check-in and check-out; other-room teacher cannot", async () => {
  const a3 = await as("a3");
  const t = await open(a3, `/app/${ORG}/davamiyyet?qrup=${ROOM1}&tarix=${today}`);
  assert.doesNotMatch(t, /Child One/, "teacher of room 2 sees room 1 roster");
  await a3.context().close();
  const a2 = await as("a2");
  await open(a2, `/app/${ORG}/davamiyyet?qrup=${ROOM1}&tarix=${today}`);
  await a2.locator(`select[name="status:${CHILD1}"]`).selectOption("present");
  await submit(a2.locator("#attendance-form"), "Davamiyyəti saxla");
  await open(a2, `/app/${ORG}/davamiyyet?qrup=${ROOM1}&tarix=${today}`);
  const row = a2.locator("tr").filter({ hasText: "Child One" });
  if (await row.getByRole("button", { name: "Çıxış" }).count()) {
    await row.getByRole("button", { name: "Çıxış" }).click();
    await a2.waitForLoadState("networkidle");
  }
  await a2.context().close();
});
await step("C2 teacher publishes a daily report", async () => {
  const a2 = await as("a2");
  await open(a2, `/app/${ORG}/gundelik?qrup=${ROOM1}&tarix=${today}`);
  const card = section(a2, "DEMO Child One");
  const form = card.locator("form");
  await form.locator('[name="mood"]').selectOption("good");
  await form.locator('[name="summary"]').fill(summary);
  if (await form.locator('[name="publish"]').count()) await form.locator('[name="publish"]').check();
  await submit(form, /Saxla|Düzəlişi saxla/);
  await a2.context().close();
});
await step("C3 linked parents see attendance and the report; notifications arrive", async () => {
  const c1 = await as("c1");
  assert.match(await open(c1, `/valideyn/usaq/${CHILD1}/davamiyyet`), /Gəlib/);
  assert.match(await open(c1, `/valideyn/usaq/${CHILD1}/gundelik`), new RegExp(summary));
  assert.match(await open(c1, "/valideyn/bildirisler"), /oxunmamış/);
  await c1.context().close();
  const c3 = await as("c3");
  assert.ok(await isNotFound(c3, `/valideyn/usaq/${CHILD1}/gundelik`), "unrelated parent sees the report");
  await c3.context().close();
});

// ---------------------------------------------------------------- D + E: invoice, partial cash, balances
let before;
await step("E0 parent reads the current balance", async () => {
  const c1 = await as("c1");
  before = minor(await open(c1, `/valideyn/usaq/${CHILD1}/maliyye`), "Qalıq borc");
  await c1.context().close();
});
await step("D1 accountant issues a 400 AZN invoice and records a 150 AZN cash payment", async () => {
  const a2 = await as("a2");
  assert.ok(await isNotFound(a2, `/app/${ORG}/maliyye`), "teacher sees finance");
  await a2.context().close();
  const a4 = await as("a4");
  await open(a4, `/app/${ORG}/maliyye`);
  const inv = formWith(a4, "Hesab yarat");
  await inv.locator('[name="childId"]').selectOption(CHILD1);
  await inv.locator('[name="description"]').fill(`E2E təhsil haqqı ${RUN}`);
  await inv.locator('[name="amount"]').fill("400");
  await inv.locator('[name="dueDate"]').fill("2027-01-10");
  const issued = await submit(inv, "Hesab yarat");
  const number = /Hesab (\S+) təqdim/.exec(issued)?.[1];
  assert.ok(number, "invoice number assigned on issue");
  await open(a4, `/app/${ORG}/maliyye?tab=odenisler`);
  const pay = formWith(a4, "Qeydə al");
  await pay.locator('[name="childId"]').selectOption(CHILD1);
  const opt = pay.locator('[name="invoiceId"] option').filter({ hasText: number });
  await pay.locator('[name="invoiceId"]').selectOption(await opt.getAttribute("value"));
  await pay.locator('[name="amount"]').fill("150");
  assert.match(await submit(pay, "Qeydə al"), /Qəbz/);
  await a4.context().close();
});
await step("E1 parent with finance access sees the balance rise by exactly 250 AZN; others cannot see it", async () => {
  const c1 = await as("c1");
  const after = minor(await open(c1, `/valideyn/usaq/${CHILD1}/maliyye`), "Qalıq borc");
  assert.equal(after - before, 25_000, `balance delta ${after - before}`);
  await c1.context().close();
  const c2 = await as("c2");
  const t = await open(c2, `/valideyn/usaq/${CHILD1}/maliyye`);
  assert.ok(/Bu səhifə tapılmadı|icazə/i.test(t) && !/QALIQ BORC\s*\n*\s*[1-9]/.test(t.toLocaleUpperCase("az")), "guardian without finance access sees balance");
  await c2.context().close();
});

// ---------------------------------------------------------------- F: platform approval makes a kindergarten public
const orgName = `E2E Bağça ${RUN}`;
const slug = `e2e-${RUN}`;
let newOrg;
await step("F1 a user registers a kindergarten, fills its profile and submits verification", async () => {
  const e1 = await as("e1");
  await open(e1, "/qosul");
  const f = formWith(e1, "Təşkilatı yarat");
  await f.locator('[name="displayName"]').fill(orgName);
  await f.locator('[name="slug"]').fill(slug);
  await f.locator('[name="branchName"]').fill("Mərkəz filialı");
  await f.getByRole("button", { name: "Təşkilatı yarat" }).click();
  await e1.waitForURL(/\/app\/[0-9a-f-]{36}\/ayarlar$/, { timeout: 15_000 });
  newOrg = e1.url().split("/")[4];
  await open(e1, `/app/${newOrg}/profil`);
  const p = formWith(e1, "Profil yarat");
  await p.locator('[name="name"]').fill(orgName);
  await p.locator('[name="slug"]').fill(slug);
  await p.locator('[name="headline"]').fill("Montessori yanaşmalı kiçik ailə bağçası");
  await p.locator('[name="contactPhone"]').fill("+994501234567");
  await p.getByRole("button", { name: "Profil yarat" }).click();
  // success: the listing exists and can be sent for review; failure: the form shows an alert
  const ok = e1.getByRole("button", { name: "Yoxlamaya göndər" });
  await Promise.race([ok.waitFor({ timeout: 15_000 }), e1.locator('form p[role="alert"]').waitFor({ timeout: 15_000 }).then(async () => {
    throw new Error("listing form error: " + (await e1.locator('form p[role="alert"]').first().innerText()));
  })]);
  await e1.getByRole("button", { name: "Yoxlamaya göndər" }).click();
  await e1.waitForLoadState("networkidle");
  await open(e1, `/app/${newOrg}/ayarlar`);
  const v = formWith(e1, "Yoxlamaya göndər");
  await v.locator('[name="legalName"]').fill(`${orgName} MMC`);
  await v.locator('[name="taxId"]').fill("1234567890");
  await v.locator('[name="contactPerson"]').fill("E2E Sahib");
  await v.locator('[name="address"]').fill("Bakı, Nərimanov r., test küç. 1");
  await v.locator('[name="confirm"]').check();
  await v.getByRole("button", { name: "Yoxlamaya göndər" }).click();
  await e1.getByText("Sorğunuz baxılır. Nəticə").waitFor({ timeout: 15_000 });
  await e1.context().close();
  const anon = await as("anon");
  assert.ok(await isNotFound(anon, `/bagcalar/${slug}`), "unapproved kindergarten is public");
  await anon.context().close();
});
await step("F2 non-admin cannot reach the console; platform admin approves; profile becomes public", async () => {
  const a1 = await as("a1");
  assert.ok(await isNotFound(a1, "/admin/yoxlama"), "org owner reaches platform console");
  await a1.context().close();
  const f1 = await as("f1");
  await open(f1, "/admin/yoxlama");
  const form = formWith(section(f1, orgName), "Qərarı qeyd et");
  await form.locator('[name="decision"]').selectOption("approved");
  await form.getByRole("button", { name: "Qərarı qeyd et" }).click();
  // a decided request leaves the pending queue
  await section(f1, orgName).waitFor({ state: "detached", timeout: 15_000 });
  await f1.context().close();
  const anon = await as("anon");
  assert.match(await open(anon, `/bagcalar/${slug}`), new RegExp(orgName));
  assert.match(await open(anon, `/bagcalar?q=${encodeURIComponent(orgName)}`), new RegExp(orgName));
  await anon.context().close();
});
await step("F3 suspension removes the kindergarten from public view", async () => {
  const f1 = await as("f1");
  await open(f1, `/admin/teskilatlar?q=${encodeURIComponent(slug)}`);
  const row = f1.locator("tr").filter({ hasText: slug });
  const form = row.locator("form");
  await form.locator('[name="status"]').selectOption("suspended");
  await form.locator('[name="reason"]').fill("E2E sınaq dayandırması");
  await submit(form, "Tətbiq et");
  await f1.context().close();
  const anon = await as("anon");
  assert.ok(await isNotFound(anon, `/bagcalar/${slug}`), "suspended kindergarten still public");
  await anon.context().close();
});

await browser.close();
console.log(`\n${steps.length} steps passed (${MOBILE ? "mobile" : "desktop"}).`);
