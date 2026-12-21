// Creates a demo account with sample data on a running instance.
// usage: node scripts/seed.mjs [baseUrl]   (default http://localhost:5199)
const base = (process.argv[2] ?? "http://localhost:5199").replace(/\/$/, "")
const email = `demo-${Date.now().toString(36)}@example.test`
const password = "weekboard demo password"

const signup = await fetch(`${base}/auth/password/signup`, {
  method: "POST",
  headers: { "content-type": "application/json" },
  body: JSON.stringify({ email, password, name: "Demo" })
})
if (!signup.ok) throw new Error(`sign-up failed: ${signup.status} ${await signup.text()}`)
const cookie = signup.headers.get("set-cookie").split(";")[0]

const call = async (method, path, body) => {
  const r = await fetch(base + path, { method, headers: { cookie, "content-type": "application/json" }, body: body && JSON.stringify(body) })
  if (!r.ok) throw new Error(`${method} ${path}: ${r.status} ${await r.text()}`)
  return r.status === 204 ? null : r.json()
}
const day = (n) => {
  const d = new Date()
  d.setDate(d.getDate() + n)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`
}
const today = day(0)
const task = (t) => call("POST", "/api/tasks", { today, ...t })

const dns = await task({ title: "Point the new domain at the load balancer", status: "waiting", day: day(-1), tags: ["#website"], people: ["@ops"] })
const certs = await task({ title: "Issue TLS certificates for the new domain", day: day(-2), tags: ["#website"], deps: [dns.id] })
await task({ title: "Switch the website to the new domain", day: day(1), tags: ["#website"], deps: [certs.id] })
await task({ title: "Review the pricing page copy", day: today, tags: ["#launch"], people: ["@sam"], notes: "Three plans, one sentence each. Sam wants it shorter." })
await task({
  title: "Fix the flaky checkout test",
  status: "doing",
  day: today,
  tags: ["#app"],
  notes: "Fails one run in ten, always on the payment step.\n\n- [x] Reproduce it locally\n- [x] Find the race\n- [ ] Wait for the payment event\n- [ ] Run it a hundred times"
})
await task({ title: "Call the plumber about the kitchen leak", area: "personal", status: "doing", day: today, tags: ["#home"] })
await task({ title: "Pick a birthday present", area: "personal", day: today, tags: ["#family"] })
await task({ title: "Look into a standing desk", area: "personal", tags: ["#home"] })
await task({ title: "Dentist at 14:30", area: "personal", day: day(1), tags: ["#health"] })
await task({ title: "Answer the partnership email", status: "done", day: today, tags: ["#launch"], people: ["@alex"] })
await task({ title: "Send the monthly invoices", day: day(5), tags: ["#admin"] })
await task({ title: "Renew the design tool licence", tags: ["#admin"] })
await task({ title: "Read the accessibility audit", tags: ["#app"] })
await task({ title: "Plan next quarter", day: day(11), tags: ["#admin"] })
await task({ title: "Upgrade the database to the next major", day: day(2), tags: ["#app"] })
await call("POST", "/api/notes", {
  title: "Launch sync",
  date: today,
  time: "10:00",
  text: "With Sam and Alex #launch\n\nPricing page is nearly ready, the domain switch waits on ops.\n\n! Launch on the new domain only\n! Freeze the pricing copy on Thursday\n> Draft the launch announcement ^tom\n> Send the announcement to Sam for review @sam ^+4"
})
await call("POST", "/api/views", { name: "launch blockers", groupBy: "status", filter: "", hideDone: true, blockersOnly: true })

console.log(`seeded ${base}\n  email:    ${email}\n  password: ${password}`)
