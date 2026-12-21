import { Bell, CalendarDays, ChevronRight, ListChecks } from 'lucide-react'
import type { Task } from '../lib/types'
import { dayOf } from '../lib/time'
import Mascot from './Mascot'

export default function DemoGuide({
  tasks,
  open,
  changes,
  calendar,
}: {
  tasks: Task[]
  open: (task: Task) => void
  changes: () => void
  calendar: (day: string) => void
}) {
  const lab = tasks.find((t) => t.id === 'demo-lab')
  const exam = tasks.find((t) => t.id === 'demo-exam')
  const project = tasks.find((t) => t.id === 'demo-project')

  return (
    <div className="stack">
      <div className="guide">
        <Mascot activity="welcome" />
        <p>
          Explore a sample week. All courses in this demo are fictional and your changes stay in this
          browser.
        </p>
      </div>
      <div className="tour">
        {lab && (
          <button onClick={() => open(lab)}>
            <ListChecks />
            <span>
              <b>{lab.title}</b>Compare the deadline and late cutoff. Try marking the lab complete.
            </span>
            <ChevronRight />
          </button>
        )}
        {project && (
          <button onClick={changes}>
            <Bell />
            <span>
              <b>What changed?</b>Compare the original and new dates for {project.title}.
            </span>
            <ChevronRight />
          </button>
        )}
        {exam && (
          <button onClick={() => calendar(dayOf(exam.due))}>
            <CalendarDays />
            <span>
              <b>Find the exam room</b>Open the agenda for {exam.title} and check the time and location.
            </span>
            <ChevronRight />
          </button>
        )}
      </div>
      <p className="muted">
        Reset demo restores all seven sample tasks using today’s date. Your own courses and tasks stay
        intact.
      </p>
    </div>
  )
}
