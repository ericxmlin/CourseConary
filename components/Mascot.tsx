import { basePath } from '../lib/site'
import Image from 'next/image'

export const art = {
  focus: 'focus',
  deadline: 'reminder',
  welcome: 'campus',
  review: 'help',
  complete: 'celebration',
  daily: 'planner',
} as const
export type Activity = keyof typeof art

export default function Mascot({ activity }: { activity: Activity }) {
  return (
    <span className="mascot" aria-hidden="true">
      <Image
        unoptimized
        loading="eager"
        width={448}
        height={420}
        alt=""
        src={basePath + '/mascots/' + art[activity] + '.png'}
      />
    </span>
  )
}
