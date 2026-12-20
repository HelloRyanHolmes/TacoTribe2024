import styles from "./stakingButton.module.css"

export default function StakingButton({ type, name, selected, changeButton }) {
  return (
    <button type="button" aria-pressed={selected} onClick={() => !selected && changeButton(type)}
      className={styles.button}>
      <img alt="" width="80" height="36" src={`/fast/v1/staking/${type}-up.webp`} className={styles.up} />
      <img alt="" width="80" height="36" src={`/fast/v1/staking/${type}-down.webp`} className={styles.down} />
      {name}
    </button>
  )
}
