import { type GroupBy, isClosed, matchesFilter, relativeDay, type Task, TASK_STATUSES } from "@weekboard/domain"

export interface Group {
  key: string
  label: string
  tasks: Array<Task>
}

export const visibleTasks = (all: ReadonlyArray<Task>, o: { filter: string; hideDone: boolean; blockersOnly: boolean; groupBy: GroupBy }) => {
  let list = all.filter((t) => matchesFilter(t, o.filter))
  list = o.hideDone ? list.filter((t) => !isClosed(t.status)) : list.filter((t) => t.status !== "dropped" || o.groupBy === "status")
  if (o.blockersOnly) {
    const keep = new Set<string>()
    const add = (t: Task) => {
      if (keep.has(t.id)) return
      keep.add(t.id)
      for (const id of t.deps) {
        const d = all.find((x) => x.id === id)
        if (d && !isClosed(d.status)) add(d)
      }
    }
    list.filter((t) => t.status === "blocked" || t.status === "waiting").forEach(add)
    list = all.filter((t) => keep.has(t.id))
  }
  return list
}

export const groupTasks = (list: ReadonlyArray<Task>, by: GroupBy, today: string, hideDone: boolean): Array<Group> => {
  const map = new Map<string, Group>()
  const add = (key: string, label: string, t?: Task) => {
    if (!map.has(key)) map.set(key, { key, label, tasks: [] })
    if (t) map.get(key)!.tasks.push(t)
  }
  if (by === "status") for (const s of TASK_STATUSES) if (!hideDone || !isClosed(s)) add(s, s)
  for (const t of list) {
    if (by === "project") add(t.tags[0] ?? "", t.tags[0] ?? "no project", t)
    else if (by === "person") add(t.people[0] ?? "", t.people[0] ?? "nobody", t)
    else if (by === "status") add(t.status, t.status, t)
    else if (!t.day) add("~none", "no date", t)
    else if (t.day < today && !isClosed(t.status)) add("~slipped", "slipped", t)
    else add(t.day, relativeDay(t.day, today), t)
  }
  const groups = [...map.values()]
  if (by === "project" || by === "person") groups.sort((a, b) => Number(a.key === "") - Number(b.key === "") || a.key.localeCompare(b.key))
  if (by === "day") {
    const order = (k: string) => (k === "~slipped" ? "0" : k === "~none" ? "z" : k)
    groups.sort((a, b) => order(a.key).localeCompare(order(b.key)))
  }
  return groups
}
