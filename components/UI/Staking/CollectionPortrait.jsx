import sauce from "../../../assets/sauceStake.png"

export default function CollectionPortrait({ type, name }) {
  return (
    <div className="flex h-56 w-full items-center justify-center md:h-64">
      <img key={type} alt={name} src={type === 8 ? sauce.src : `/fast/v1/staking/${type}.webp`}
        className="h-full w-full object-contain" />
    </div>
  )
}
