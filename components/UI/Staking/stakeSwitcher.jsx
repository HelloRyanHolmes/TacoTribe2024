import StakingButton from '../Buttons/stakingButton'

const collections = [
  [0, 'Taco Tribe'], [3, 'Pixel Tacos'], [1, 'Doodle Tacos'], [4, 'Doodle Pixel'],
  [5, 'Baby Tacos'], [6, 'Guaco Tribe'], [7, 'Guac vs Sour'], [8, 'Taco Sauce']
]

export default function StakeSwitcher({ changeButton, button }) {
  return (
    <div className="stake-collections my-6 flex w-full flex-wrap justify-center gap-2 lg:gap-5" role="group" aria-label="Staking collections">
      {collections.map(([type, name]) => (
        <StakingButton key={type} type={type} name={name} selected={type === button} changeButton={changeButton} />
      ))}
    </div>
  )
}
