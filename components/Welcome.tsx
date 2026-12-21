import { ArrowRight, LockKeyhole } from 'lucide-react'
import Mascot from './Mascot'

export function Brand() {
  return (
    <span className="brand">
      <svg width="37" height="39" viewBox="0 0 40 42" fill="none" aria-hidden="true">
        <g stroke="#372c18" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
          <path d="M7 33C6 14 18 2 36 3q1 12-4 19l-6 1 3 3q-7 8-22 7Z" fill="#FFD43B" />
          <path d="M3 38 26 14M13 28l1-9m-1 9 8-1" />
        </g>
      </svg>
      Course Canary
    </span>
  )
}

function Artwork({ choice }: { choice: number }) {
  return (
    <svg
      className="choiceArt"
      viewBox="0 0 84 78"
      aria-hidden="true"
      strokeWidth="2.4"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {choice === 0 ? (
        <g stroke="#2857ac">
          <path d="m10 25 8-11 46 1v45l-6 6H10Z" fill="#83bafa" />
          <rect x="16" y="15" width="51" height="46" rx="6" fill="#fff" />
          <path d="M16 30v-9q0-6 6-6h39q6 0 6 6v9Z" fill="#73b3ff" />
          <path d="M28 10v11m27-11v11" strokeWidth="4" />
          <path d="M27 40h3m9 0h3m-15 10h3m9 0h3m9-10h3" strokeWidth="4" stroke="#88b9f5" />
          <circle cx="61" cy="55" r="15" fill="#478ef0" />
          <path stroke="white" strokeWidth="3" d="M61 47v15m-6-6 6 6 6-6" />
        </g>
      ) : choice === 1 ? (
        <g stroke="#19765d">
          <g transform="rotate(-8 36 40)">
            <rect x="14" y="12" width="44" height="53" rx="5" fill="#77dcbb" />
            <rect x="19" y="12" width="39" height="49" rx="5" fill="#f4fffc" />
            <path d="M27 25h20m-20 9h15m-15 9h8" stroke="#66bfa1" strokeWidth="3" />
          </g>
          <g transform="rotate(35 57 40)">
            <rect x="50" y="10" width="14" height="48" rx="4" fill="#ffcf57" />
            <path d="M50 26h14v32l-7 12-7-12z" fill="#ffe5ac" />
            <path d="M50 25h14v32H50z" fill="#58d6ac" />
            <path d="M57 26v30m-3 9h6" strokeWidth="2" />
          </g>
        </g>
      ) : (
        <g stroke="#6c45ac">
          <g transform="rotate(8 40 39)">
            <rect x="15" y="16" width="51" height="45" rx="7" fill="#b09bee" />
          </g>
          <g transform="rotate(-7 40 40)">
            <rect x="13" y="22" width="50" height="43" rx="7" fill="#ddceff" />
            <path d="M33 33q0-3 3-2l15 10q3 2 0 4L36 55q-3 1-3-2Z" fill="#fff" />
          </g>
          <path d="m64 6 3 8 8 3-8 3-3 8-3-8-8-3 8-3Z" fill="#ffda5d" />
          <path d="M12 9v9m-5-5h10m53 39v9m-5-5h10" />
        </g>
      )}
    </svg>
  )
}

export default function Welcome({
  importFile,
  create,
  demo,
  hidden,
}: {
  importFile: () => void
  create: () => void
  demo: () => void
  hidden: boolean
}) {
  return (
    <>
      <div className="hero welcome">
        <div className="message">
          <h2>
            Welcome to
            <br />
            Course Canary!
          </h2>
          <p>Keep track of assignments, exams, and deadlines in one place.</p>
        </div>
        {!hidden && <Mascot activity="welcome" />}
      </div>
      <h2 className="startTitle">Get started</h2>
      <div className="choices">
        {[
          ['Import calendar', 'Bring in your deadlines from an .ics calendar file.'],
          ['Add manually', 'Create a course and add your first task.'],
          ['Try demo', 'Explore a sample week with fictional courses.'],
        ].map(([name, copy], i) => (
          <button key={name} className="panel choice" onClick={[importFile, create, demo][i]}>
            <Artwork choice={i} />
            <div>
              <h3>{name}</h3>
              <p>{copy}</p>
            </div>
            <ArrowRight size={20} />
          </button>
        ))}
      </div>
      <p className="local">
        <LockKeyhole size={15} /> Your data stays in this browser. No account needed.
      </p>
    </>
  )
}
