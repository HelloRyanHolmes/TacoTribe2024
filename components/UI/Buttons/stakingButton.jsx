import sauceUp from "../../../assets/stakeSauceUp.png"
import sauceDown from "../../../assets/stakeSauceDown.png"

export default function StakingButton({ type, name, selected, changeButton }) {
  return (
    <button type="button" aria-pressed={selected} onClick={() => !selected && changeButton(type)}
      className="group flex w-20 flex-col items-center justify-end gap-2 rounded-lg text-xs text-black focus-visible:outline-2">
      {type === 8 ? (
        <span className="relative flex h-10 items-end">
          <img alt="" src={sauceUp.src} className={selected ? 'hidden' : 'group-hover:hidden'} />
          <img alt="" src={sauceDown.src} className={selected ? 'block' : 'hidden group-hover:block'} />
        </span>
      ) : (
        <span className={`flex h-9 w-full items-center justify-center rounded-full border-2 border-indigo-950 bg-yellow-400 transition-transform group-hover:translate-y-1 group-hover:shadow-none ${selected ? 'translate-y-1 shadow-inner ring-2 ring-red-500' : 'shadow-[0_4px_0_#e87e20,0_6px_0_#262249]'}`}>
          <img alt="" width="32" height="32" className="h-8 w-8 rounded-md object-contain" src={`/art/collections/${type}.png`} />
        </span>
      )}
      <span>{name}</span>
    </button>
  )
}
