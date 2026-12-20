import styles from "./stakingButton.module.css"

export default function StakingButton({ type, name, selected, changeButton }) {
  return (
    <button type="button" aria-pressed={selected} onClick={() => !selected && changeButton(type)}
      className={styles.button}>
      <img alt="" width="80" height="36" src={`/art/staking/${type}-up.png`} className={styles.up} />
      <img alt="" width="80" height="36" src={`/art/staking/${type}-down.png`} className={styles.down} />
      {name}
    </button>
  )
}
