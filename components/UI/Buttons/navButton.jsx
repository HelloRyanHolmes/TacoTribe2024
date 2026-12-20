import Link from "next/link"
import Image from "next/image"

export default function NavButton({ upImage, downImage, selected, link }) {
  const internal = link.startsWith("/")
  const label = link === "/" ? "Taco Tribe" : internal ? link.slice(1) : "Home"
  const artwork = <>
    {!selected && <Image width={200} height={80} src={upImage} alt="" className="w-20 group-hover:hidden" />}
    <Image width={200} height={80} src={downImage} alt=""
      className={selected ? "w-20" : "w-20 hidden group-hover:block"} />
  </>
  if (!internal) return <a href={link} aria-label={label} className="group">{artwork}</a>
  return <Link href={selected ? "/" : link} prefetch={false} className="group"
    aria-label={selected ? "Return to Taco Tribe" : label}>{artwork}</Link>
}
