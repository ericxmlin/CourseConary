import { notFound } from 'next/navigation'
import Mascot, { art, type Activity } from '../../components/Mascot'

export default function Studio() {
  if (process.env.NODE_ENV !== 'development') notFound()
  return (
    <div className="studio">
      {(Object.keys(art) as Activity[]).map((key) => (
        <figure key={key}>
          <Mascot activity={key} />
          <figcaption>{key}</figcaption>
        </figure>
      ))}
    </div>
  )
}
